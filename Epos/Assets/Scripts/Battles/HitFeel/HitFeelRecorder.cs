using System.Collections.Generic;

using UnityEngine;

using Battles.Simulation;

namespace Battles.HitFeel
{
    /// <summary>궁극기 · 연계기 적중 하나.</summary>
    public struct HitFeelStrike
    {
        public int Tick;
        public int SourceId;
        public int TargetId;
        /// <summary>깎인 HP.</summary>
        public int Damage;
        /// <summary>맞은 순간 맞은 기사의 자리.</summary>
        public Vector2 Position;
        /// <summary>연계(호응)로 맞았나 — 호응 기사가 따라 친 것, 또는 호응으로 넓힌 궁극기.</summary>
        public bool IsCombo;
        /// <summary>호응 기사가 따라 친 것인가(때린 쪽이 궁극기를 쓴 기사가 아니다).</summary>
        public bool IsFollowUp;
        /// <summary>따라 친 것이면 그 조준점(호응 기사는 멀리 서 있어도 된다) — 아니면 비어 있다(때린 기사의 자리에서 민다).</summary>
        public Vector2? Center;
    }

    /// <summary>
    /// 전투 이벤트에서 «궁극기 · 연계기 적중»만 골라 모은다(순수 계산 — 이벤트를 읽기만 한다). 기본 공격 · 강공격 · 액티브는 모으지 않는다(🔵 타격감은 궁극기 · 연계기 적중에만).
    /// 이벤트 차례(BattleSimulation): 궁극기 타격(UltHit) … → 호응(Combo) → 따라 찍기면 호응 기사의 타격(UltHit) …. 넓히기는 타격이 먼저 오고 호응이 뒤따른다.
    /// </summary>
    public sealed class HitFeelRecorder
    {
        private readonly List<HitFeelStrike> _strikes = new List<HitFeelStrike>(16);
        private readonly Dictionary<int, Vector2> _followers = new Dictionary<int, Vector2>(4);   // 이번 틱에 따라 찍는 기사 → 조준점
        private int _tick = 0;

        /// <summary>지난 Clear 뒤로 모인 적중(일어난 차례).</summary>
        public IReadOnlyList<HitFeelStrike> Strikes => _strikes;

        public void Clear() => _strikes.Clear();

        public void Record(BattleEvent battleEvent)
        {
            if (battleEvent.Tick != _tick)
            {
                _tick = battleEvent.Tick;
                _followers.Clear();
            }

            switch (battleEvent.Kind)
            {
                case BattleEventKind.UltHit:
                    bool isFollowUp = _followers.TryGetValue(battleEvent.SourceId, out Vector2 aim);
                    _strikes.Add(new HitFeelStrike
                    {
                        Tick = battleEvent.Tick,
                        SourceId = battleEvent.SourceId,
                        TargetId = battleEvent.TargetId,
                        Damage = battleEvent.Value,
                        Position = battleEvent.Position,
                        IsCombo = isFollowUp,
                        IsFollowUp = isFollowUp,
                        Center = isFollowUp ? aim : (Vector2?)null,
                    });
                    return;

                case BattleEventKind.Combo:
                    if (battleEvent.Value == (int)ComboAction.Follow)
                        _followers[battleEvent.SourceId] = battleEvent.Position;
                    else
                        MarkWidened(battleEvent.TargetId, battleEvent.Tick);
                    return;
            }
        }

        // 넓히기: 같은 틱에 궁극기를 쓴 기사가 먼저 친 것들이 연계다.
        private void MarkWidened(int casterId, int tick)
        {
            for (int i = 0; i < _strikes.Count; i++)
            {
                var strike = _strikes[i];
                if (strike.Tick != tick || strike.SourceId != casterId)
                    continue;

                strike.IsCombo = true;
                _strikes[i] = strike;
            }
        }
    }

    /// <summary>
    /// 큰 순간의 몫 — 한 판에 몇 번까지만 연계 · 결정타의 세기를 쓴다(재미 기준 «큰 순간은 한 판에 1~3번만 크게»). 다 쓰면 궁극기 세기로 낮춘다.
    /// 결정타 몫 하나는 남겨 둔다. 바로 이어진 적중은 같은 장면으로 센다.
    /// </summary>
    public sealed class BigMomentBudget
    {
        /// <summary>⚑ 한 판의 큰 순간(결정타 포함).</summary>
        public const int MaxPerBattle = 3;
        /// <summary>⚑ 이 시간(초) 안에 이어지면 같은 장면.</summary>
        public const float SameSceneSec = 0.7f;

        private readonly int _sameSceneTicks;
        private int _used = 0;
        private int _lastTick = -1;
        private bool _lastAllowed = false;

        public BigMomentBudget(int ticksPerSecond)
        {
            _sameSceneTicks = Mathf.RoundToInt(SameSceneSec * Mathf.Max(1, ticksPerSecond));
        }

        public void Reset()
        {
            _used = 0;
            _lastTick = -1;
            _lastAllowed = false;
        }

        /// <summary>이 틱의 연계 적중을 크게 보여도 되나(되면 몫을 하나 쓴다).</summary>
        public bool TryTakeCombo(int tick)
        {
            if (_lastTick >= 0 && tick - _lastTick <= _sameSceneTicks)
            {
                _lastTick = tick;
                return _lastAllowed;
            }

            _lastTick = tick;
            _lastAllowed = _used < MaxPerBattle - 1;   // 하나는 결정타 몫
            if (_lastAllowed)
                _used++;
            return _lastAllowed;
        }
    }
}

using System.Collections.Generic;
using Battles.Simulation;
using UnityEngine;

namespace Battles.Speech
{
    /// <summary>말풍선 하나를 띄우라는 지시(표현이 그린다).</summary>
    public readonly struct SpeechCommand
    {
        public int UnitId { get; }
        public string Text { get; }
        public SpeechForm Form { get; }
        /// <summary>이 틱에 사라진다.</summary>
        public int EndTick { get; }
        /// <summary>자리를 내주려고 지운 다른 기사의 말풍선(없으면 NoId).</summary>
        public int EvictedUnitId { get; }

        public SpeechCommand(int unitId, string text, SpeechForm form, int endTick, int evictedUnitId)
        {
            UnitId = unitId;
            Text = text;
            Form = form;
            EndTick = endTick;
            EvictedUnitId = evictedUnitId;
        }
    }

    /// <summary>
    /// 까닭 말풍선의 차례 · 상한을 지킨다(«판단이 읽히게 한 장» 시험 A ⚑ — 표현 전용 · 시뮬을 모른다). 시간은 시뮬 틱(같은 판 → 같은 말풍선).
    /// - 🔵 우리 기사만 말한다(제제 2026-11-22) — 적 · 성향이 빈 유닛은 말하지 않는다.
    /// - 🔵 바뀔 때만 띄우는 까닭 말풍선은 2~3초(제제 2026-11-28 · 값 ⚑ 2.5초).
    /// - 한 화면에 동시에 둘까지 — 셋째가 오면 세기가 낮은 쪽을 버린다(기다리게 하지 않는다 · 같은 세기면 새것을 버린다).
    /// - 같은 기사는 4초에 한 번(물러섬은 위험한 순간이라 끼어든다 ⚑). 기사마다 말풍선은 하나 — 새것이 앞것을 갈음한다.
    /// - 같은 기사 · 같은 문구는 한 판에 두 번까지 · 세 벌을 차례로 돌려 쓴다(난수 없음) · 두 기사가 같은 문구를 동시에 띄우지 않는다.
    /// ⚑ 아직 없는 것: «판단이 1초 안에 되돌아오면 띄우지 않는다»(띄우기를 1초 미뤄야 해 반응이 늦어진다 — 시험 뒤에 정한다).
    /// 틱이 거꾸로 가면(다시 하기) 처음부터 센다.
    /// </summary>
    public sealed class ReasonSpeechDirector
    {
        public const int MaxVisible = 2;
        public const int MaxUsesPerLine = 2;
        public const float ShowSec = 2.5f;
        public const float UnitGapSec = 4f;

        private struct Active
        {
            public int UnitId;
            public string Text;
            public int Priority;
            public int StartTick;
            public int EndTick;
        }

        private readonly int _showTicks;
        private readonly int _unitGapTicks;
        private readonly List<Active> _active = new List<Active>(MaxVisible + 1);
        private readonly Dictionary<int, int> _lastShowTick = new Dictionary<int, int>();
        private readonly Dictionary<(int, string), int> _uses = new Dictionary<(int, string), int>();
        private readonly Dictionary<(int, SpeechTrigger), int> _rotation = new Dictionary<(int, SpeechTrigger), int>();
        private int _lastTick = -1;

        public ReasonSpeechDirector(int ticksPerSecond)
        {
            ticksPerSecond = Mathf.Max(1, ticksPerSecond);
            _showTicks = Mathf.Max(1, Mathf.RoundToInt(ShowSec * ticksPerSecond));
            _unitGapTicks = Mathf.Max(0, Mathf.RoundToInt(UnitGapSec * ticksPerSecond));
        }

        /// <summary>지금 떠 있는 말풍선 수(시험 · 표현 확인용).</summary>
        public int VisibleCount => _active.Count;

        /// <summary>
        /// 판단이 바뀐 순간 하나를 받아 말풍선을 띄울지 정한다. 띄우면 true 와 지시를 돌려준다.
        /// team · disposition 은 말하는 유닛의 것.
        /// </summary>
        public bool TryStart(int tick, int unitId, BattleTeam team, BattleDisposition disposition, SpeechTrigger trigger, out SpeechCommand command)
        {
            command = default;
            Advance(tick);

            if (team != BattleTeam.Ally || disposition == BattleDisposition.None || trigger == SpeechTrigger.None)
                return false;

            bool cutsIn = trigger == SpeechTrigger.Retreat;
            if (!cutsIn && _lastShowTick.TryGetValue(unitId, out int last) && tick - last < _unitGapTicks)
                return false;

            var lines = ReasonSpeechTable.Lines(disposition, trigger);
            if (!TryPickLine(unitId, trigger, lines, out int lineIndex))
                return false;

            int priority = ReasonSpeechTable.PriorityOf(trigger);

            // 기사마다 하나: 제 말풍선은 갈음한다(자리를 세지 않는다).
            RemoveUnit(unitId);

            int evictedUnitId = BattleUnit.NoId;
            if (_active.Count >= MaxVisible)
            {
                int lowest = LowestPriorityIndex();
                if (priority <= _active[lowest].Priority)
                    return false;

                evictedUnitId = _active[lowest].UnitId;
                _active.RemoveAt(lowest);
            }

            string text = lines[lineIndex];
            _active.Add(new Active { UnitId = unitId, Text = text, Priority = priority, StartTick = tick, EndTick = tick + _showTicks });
            _uses[(unitId, text)] = UsesOf(unitId, text) + 1;
            _rotation[(unitId, trigger)] = lineIndex + 1;
            _lastShowTick[unitId] = tick;

            command = new SpeechCommand(unitId, text, ReasonSpeechTable.FormOf(trigger), tick + _showTicks, evictedUnitId);
            return true;
        }

        /// <summary>그 기사의 말풍선을 지운다(쓰러짐 등). 떠 있지 않으면 아무 일도 하지 않는다.</summary>
        public void Remove(int unitId)
        {
            RemoveUnit(unitId);
        }

        /// <summary>판을 처음부터(다시 하기).</summary>
        public void Reset()
        {
            _active.Clear();
            _lastShowTick.Clear();
            _uses.Clear();
            _rotation.Clear();
            _lastTick = -1;
        }

        // 시간을 tick 으로 옮긴다: 거꾸로 가면 새 판 · 끝난 말풍선은 지운다.
        private void Advance(int tick)
        {
            if (tick < _lastTick)
                Reset();

            _lastTick = tick;
            for (int i = _active.Count - 1; i >= 0; i--)
            {
                if (_active[i].EndTick <= tick)
                    _active.RemoveAt(i);
            }
        }

        // 지난번 다음 벌부터 차례로: 두 번 쓴 문구 · 다른 기사가 지금 띄운 문구는 건너뛴다.
        private bool TryPickLine(int unitId, SpeechTrigger trigger, IReadOnlyList<string> lines, out int lineIndex)
        {
            lineIndex = -1;
            if (lines.Count == 0)
                return false;

            int start = _rotation.TryGetValue((unitId, trigger), out int next) ? next : 0;
            for (int k = 0; k < lines.Count; k++)
            {
                int index = (start + k) % lines.Count;
                string text = lines[index];
                if (UsesOf(unitId, text) >= MaxUsesPerLine || IsShownByOther(unitId, text))
                    continue;

                lineIndex = index;
                return true;
            }

            return false;
        }

        private int UsesOf(int unitId, string text)
        {
            return _uses.TryGetValue((unitId, text), out int uses) ? uses : 0;
        }

        private bool IsShownByOther(int unitId, string text)
        {
            for (int i = 0; i < _active.Count; i++)
            {
                if (_active[i].UnitId != unitId && _active[i].Text == text)
                    return true;
            }

            return false;
        }

        // 세기가 가장 낮은 것(같으면 먼저 뜬 것).
        private int LowestPriorityIndex()
        {
            int lowest = 0;
            for (int i = 1; i < _active.Count; i++)
            {
                var a = _active[i];
                var b = _active[lowest];
                if (a.Priority < b.Priority || (a.Priority == b.Priority && a.StartTick < b.StartTick))
                    lowest = i;
            }

            return lowest;
        }

        private void RemoveUnit(int unitId)
        {
            for (int i = _active.Count - 1; i >= 0; i--)
            {
                if (_active[i].UnitId == unitId)
                    _active.RemoveAt(i);
            }
        }
    }
}

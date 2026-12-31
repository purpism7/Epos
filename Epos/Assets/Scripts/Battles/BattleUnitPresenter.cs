using UnityEngine;

using Battles.Simulation;
using Characters;

namespace Battles
{
    /// <summary>
    /// 시뮬 유닛 하나를 캐릭터 그림에 옮기는 얇은 표현 어댑터. 시뮬을 읽기만 하고 바꾸지 않는다.
    /// - 프레임마다: 위치(시뮬 x, y · z 는 그대로) · 그리기 순서(y) · 바라보는 쪽(CharacterAnimator.Face).
    /// - 머리 위 HP 바(BattleHpBar) · 강공격 예고 · 막기 · 대시 표현(BattleDefenseVisuals)을 맞춘다.
    /// - 강공격 준비(Charging) · 막기(Blocking) · 대시(Dashing)는 서기 그림으로 보인다(막는 모션 · 대시 모션은 아직 없음 — 아트).
    /// - 전투 불능이 되면 쓰러짐 그림 뒤 DownFadeDelaySec 가 지나 DownFadeSec 동안 흐려져 전장에서 빠진다(🔵 전투 상태 규칙 1-1). 시간은 시뮬 틱으로 센다.
    /// - 행동 그림(Idle · Run · Skill01 · Death)은 하는 일이 바뀔 때만 ActionController 에 알린다. 쓰러진 뒤에는 방향을 바꾸지 않는다.
    ///   공격은 새 휘두르기가 시작될 때마다(AttackSerial 이 바뀔 때) 처음부터 다시 튼다.
    /// - 한 프레임에 틱이 여럿 돌아도 마지막 상태만 보여 준다(보간 없음).
    /// - 쫓기 → 서기는 서기가 ChaseToIdleHoldTicks 틱 내리 이어진 뒤에야 바꾼다(움직이는 표적 앞 사거리 경계에서 시뮬이 쫓기 · 서기를
    ///   틱마다 번갈아 내도 달리기 · 대기 그림이 프레임마다 처음부터 다시 틀리지 않게). 이어진 틱 수는 BattleManager 가 틱마다 부르는
    ///   ObserveTick 이 센다(한 프레임에 틱이 여럿 돌아도 틱 단위로 센다). 시뮬 규칙은 건드리지 않는다.
    /// </summary>
    public sealed class BattleUnitPresenter
    {
        // 쫓다가 선 뒤 대기 그림으로 바꾸기까지 서기가 내리 이어져야 하는 틱 수(⚑ 6 = 0.1초 · 60틱/초). 그사이 다시 쫓으면 달리기를 끊지 않고 잇는다.
        private const int ChaseToIdleHoldTicks = 6;

        // 전투 불능 뒤 흐려지기 시작까지(⚑ 1초 — 쓰러짐 그림 0.6초 + 쓰러진 모습을 잠깐 보여 줌) · 흐려지는 시간(⚑ 0.5초).
        private const float DownFadeDelaySec = 1f;
        private const float DownFadeSec = 0.5f;

        private readonly Character _character = null;
        private readonly int _ticksPerSecond = 1;
        private readonly int _downFadeDelayTicks = 0;
        private readonly int _downFadeTicks = 1;

        // 머리 위 HP 바. 편을 알아야 색을 정하므로 첫 Present 에서 만든다.
        private BattleHpBar _hpBar = null;

        // 강공격 예고 · 막기 · 대시 표현. 첫 틱(또는 첫 Present)에서 만든다.
        private BattleDefenseVisuals _defenseVisuals = null;

        // 마지막 두 틱의 자리 — 그림은 이 둘 사이를 이어 그린다(틱은 1/60초 · 프레임은 그보다 잦거나 드물어, 틱 자리를 그대로 옮기면 멈췄다 뛰었다 하며 여러 개로 보였다 — 12-20).
        private Vector2 _previousTickPosition = Vector2.zero;
        private Vector2 _lastTickPosition = Vector2.zero;
        private bool _hasPreviousTickPosition = false;

        // 마지막으로 그림에 반영한 상태. 같으면 다시 알리지 않는다.
        private bool _hasShownActivity = false;
        private BattleUnitActivity _shownActivity = BattleUnitActivity.Idle;
        private int _shownAttackSerial = 0;
        private int _shownSkillSerial = 0;

        // 시뮬이 서기(Idle)를 내리 이어 온 틱 수(ChaseToIdleHoldTicks 에서 멈춘다). ObserveTick 이 틱마다 센다.
        private int _consecutiveIdleTicks = 0;

        // 지난 Present 뒤로 쫓은 틱이 있었는가(그 뒤 서기만 이어졌을 때만 유지). 프레임에 틱이 여럿 돌 때 가운데 틱의 쫓기를 놓치지 않게.
        private bool _chasedSincePresent = false;

        // 전투 불능이 된 뒤 지난 틱 수(흐려짐이 끝나면 멈춘다) · 마지막으로 그림에 반영한 흐려짐(0 = 다 보임 · 1 = 다 사라짐).
        private int _downTicks = 0;
        private float _shownDownFade = 0f;

        /// <param name="ticksPerSecond">시뮬의 1초 틱 수(흐려짐 시간을 틱으로 바꾼다).</param>
        public BattleUnitPresenter(Character character, int ticksPerSecond)
        {
            _character = character;

            ticksPerSecond = Mathf.Max(1, ticksPerSecond);
            _ticksPerSecond = ticksPerSecond;
            _downFadeDelayTicks = Mathf.RoundToInt(DownFadeDelaySec * ticksPerSecond);
            _downFadeTicks = Mathf.Max(1, Mathf.RoundToInt(DownFadeSec * ticksPerSecond));
        }

        /// <summary>
        /// 다시 하기(새 판): 보여 준 상태를 잊고 쓰러짐 표현을 걷는다. 다음 Present 가 새 유닛 상태로 그림을 처음부터 고른다.
        /// HP 바는 Present 가 새 HP 를 보고 다시 켜고 채운다.
        /// </summary>
        public void ResetForNewBattle()
        {
            _hasShownActivity = false;
            _shownActivity = BattleUnitActivity.Idle;
            _shownAttackSerial = 0;
            _shownSkillSerial = 0;
            _consecutiveIdleTicks = 0;
            _chasedSincePresent = false;
            _downTicks = 0;
            _shownDownFade = 0f;
            _hasPreviousTickPosition = false;
            _defenseVisuals?.Reset();

            // 캐릭터가 파괴됐으면(유니티 null) 건너뛴다.
            if (_character != null)
                _character.CharacterAnimator?.ClearDownVisuals();
        }

        /// <summary>시뮬 틱이 하나 끝날 때마다 부른다(그림은 바꾸지 않고 틱 단위 상태만 센다).</summary>
        public void ObserveTick(BattleUnit unit)
        {
            if (unit == null)
                return;

            // 이 틱 직전의 자리(= 앞 틱이 끝난 자리) — 첫 틱이면 지금 자리.
            _previousTickPosition = _hasPreviousTickPosition ? _lastTickPosition : unit.Position;
            _lastTickPosition = unit.Position;
            _hasPreviousTickPosition = true;

            if (unit.IsDown)
                _downTicks = Mathf.Min(_downTicks + 1, _downFadeDelayTicks + _downFadeTicks);

            // 대시의 출발 자리 · 달린 쪽 · 먼지의 나이는 틱 단위로 센다.
            if (_character != null)
            {
                _defenseVisuals ??= new BattleDefenseVisuals(_character, _ticksPerSecond);
                _defenseVisuals.ObserveTick(unit);
            }

            _consecutiveIdleTicks = unit.Activity == BattleUnitActivity.Idle
                ? Mathf.Min(_consecutiveIdleTicks + 1, ChaseToIdleHoldTicks)
                : 0;

            // 이번 프레임에 쫓은 틱이 있었는지(뒤에 서기만 이어지면 유지 · 다른 일을 하면 지운다).
            if (unit.Activity == BattleUnitActivity.Chasing)
                _chasedSincePresent = true;
            else if (unit.Activity != BattleUnitActivity.Idle)
                _chasedSincePresent = false;
        }

        /// <summary>
        /// 프레임마다 마지막 틱의 상태를 그림에 옮긴다. currentTick = 시뮬의 마지막 틱(강공격 예고가 차오르는 정도) · target = 지금 표적(없으면 null).
        /// tickFraction = 다음 틱까지 흐른 몫(0~1) — 자리는 앞 틱과 마지막 틱 사이를 이만큼 이어 그린다(1 = 마지막 틱 자리 그대로 · 그림이 한 틱 늦게 따라간다).
        /// hush = 궁극기 · 연계기가 맞는 순간의 조용함(0~1) — 강공격 예고 원을 흐리게 한다.
        /// </summary>
        public void Present(BattleUnit unit, int currentTick, BattleUnit target = null, float tickFraction = 1f, float hush = 0f)
        {
            // 캐릭터가 파괴됐으면(유니티 null) 아무것도 하지 않는다.
            if (unit == null || _character == null)
                return;

            var transform = _character.Transform;
            if (transform == null)
                return;

            Vector2 position = _hasPreviousTickPosition && _lastTickPosition == unit.Position
                ? Vector2.Lerp(_previousTickPosition, unit.Position, Mathf.Clamp01(tickFraction))
                : unit.Position;
            transform.position = new Vector3(position.x, position.y, transform.position.z);
            _character.SetSortingOrder(position.y);

            _hpBar ??= new BattleHpBar(_character, unit.Team);
            _hpBar.Present(unit);

            _defenseVisuals ??= new BattleDefenseVisuals(_character, _ticksPerSecond);
            _defenseVisuals.Present(unit, currentTick, target, hush);

            // 그림을 먼저 고른다(새 그림은 이 쪽을 보고 한 번만 튼다). 그 뒤 바뀐 방향만 반영한다(같으면 아무 일 없음).
            // 쓰러진 뒤에는 방향을 바꾸지 않는다(쓰러진 그림이 뒤집히지 않게).
            ShowActivity(unit);
            if (unit.Activity != BattleUnitActivity.Down)
                _character.CharacterAnimator?.Face(unit.LookDirection);
            else
                PresentDownFade();

            _chasedSincePresent = false;
        }

        // 쓰러진 뒤 잠깐 두었다가 흐려져 전장에서 빠진다. 흐려짐이 바뀐 프레임에만 색을 고친다.
        private void PresentDownFade()
        {
            float fade = Mathf.Clamp01((float)(_downTicks - _downFadeDelayTicks) / _downFadeTicks);
            if (fade <= 0f || fade == _shownDownFade)
                return;

            _shownDownFade = fade;
            _character.CharacterAnimator?.SetDownFade(fade);
        }

        private void ShowActivity(BattleUnit unit)
        {
            var actionController = _character.ActionController;
            if (actionController == null)
                return;

            var activity = unit.Activity;

            // 한 프레임에 틱이 여럿 돌 때(예: 30fps = 2틱) 마지막 틱만 서기여도 그 프레임에 쫓았다면 쫓기로 본다
            // (그렇지 않으면 움직이는 동안 대기 그림이 보인다). 서기가 내리 ChaseToIdleHoldTicks 넘게 이어졌으면 서기 그대로.
            if (activity == BattleUnitActivity.Idle && _chasedSincePresent && _consecutiveIdleTicks < ChaseToIdleHoldTicks)
                activity = BattleUnitActivity.Chasing;

            bool isNewActivity = !_hasShownActivity || activity != _shownActivity;

            // 액티브 스킬: 서서 쓴 스킬은 공격 그림을 한 번 튼다(스킬 모션이 생기기 전까지 ⚑ — 스킬은 휘두르는 중이 아닐 때만 쓴다).
            // 다음 프레임의 서기는 공격 그림이 끝날 때까지 기다린다(TryShowIdle).
            if (unit.SkillSerial != _shownSkillSerial)
            {
                _shownSkillSerial = unit.SkillSerial;
                if (activity == BattleUnitActivity.Idle)
                {
                    actionController.ShowAttack(unit.LookDirection);
                    _hasShownActivity = true;
                    _shownActivity = BattleUnitActivity.Attacking;
                    _shownAttackSerial = unit.AttackSerial;
                    return;
                }
            }

            switch (activity)
            {
                case BattleUnitActivity.Attacking:
                    if (isNewActivity || unit.AttackSerial != _shownAttackSerial)
                        actionController.ShowAttack(unit.LookDirection);
                    break;

                case BattleUnitActivity.Moving:
                case BattleUnitActivity.Retreating:
                    // 물러섬은 걷기 그림으로 달아난다(물러서는 모션이 생기기 전까지 ⚑).
                    if (isNewActivity)
                        actionController.ShowMove(unit.LookDirection);
                    break;

                case BattleUnitActivity.Chasing:
                    if (isNewActivity)
                        actionController.ShowChase(unit.LookDirection);
                    break;

                case BattleUnitActivity.Down:
                    // 휘두르기 그림을 기다리지 않는다. 전투 불능은 되돌릴 수 없으므로 한 번만 튼다.
                    if (isNewActivity)
                        actionController.ShowDown();
                    break;

                case BattleUnitActivity.Blocking:
                case BattleUnitActivity.Dashing:
                    // 막기 · 대시는 휘두르기 그림을 기다리지 않고 끊는다(기다리면 막는 동안 · 미끄러지는 동안 칼을 휘두른다).
                    // 막는 모션 · 대시 모션이 생기기 전까지는 대기 그림(⚑ — 모션은 아트가 정할 자리).
                    if (isNewActivity)
                        actionController.ShowIdleNow();
                    break;

                default:
                    // Idle · Charging. 공격 그림이 아직 도는 중이면 바꾸지 않고 보여 준 것으로 적지도 않는다 → 다음 프레임에 다시 시도한다.
                    if (isNewActivity)
                    {
                        // 쫓다가 섰으면 서기가 내리 이어질 때까지 달리기를 둔다(그사이 다시 쫓으면 달리기를 그대로 잇는다).
                        if (activity == BattleUnitActivity.Idle && _hasShownActivity && _shownActivity == BattleUnitActivity.Chasing &&
                            _consecutiveIdleTicks < ChaseToIdleHoldTicks)
                            return;

                        if (!actionController.TryShowIdle())
                            return;
                    }
                    break;
            }

            _hasShownActivity = true;
            _shownActivity = activity;
            _shownAttackSerial = unit.AttackSerial;
        }
    }
}

using System.Collections.Generic;
using UnityEngine;

namespace Battles.Simulation
{
    /// <summary>
    /// 전투 시뮬레이션의 순수한 중심. 표현(그림 · 스파인 · Transform · 시간 · 씬)을 모르고, 고정 간격 한 걸음(틱)씩만 나아간다.
    /// - 유니티에서 쓰는 것은 Vector2 · Mathf 뿐이다(UnityEngine.CoreModule 만으로 컴파일된다).
    /// - 같은 규칙 · 같은 등록(편 · 자리 · 능력치, 순서까지) · 같은 틱별 이동 입력 → 같은 결과(같은 빌드 · 플랫폼).
    ///   지금은 난수를 쓰는 규칙이 없어 시드를 받지 않는다. 처음 난수가 필요해지면 시드 난수 하나를 생성자로 주입한다.
    /// - 유닛 번호 = 등록 순서(0, 1, 2 …). 유닛은 지우지 않는다(HP 0 = 전투 불능). 모든 순회는 번호 오름차순.
    /// - 이벤트는 틱 안에서 내보내지 않고 모아 두었다가, Tick() 이 끝난 뒤 EventCount · GetEvent 로 읽어 간다(다음 Tick() 이 비운다).
    ///
    /// 한 틱의 순서(바꾸지 않는다):
    ///   ① 판단 — 끝난 휘두르기를 끝내고 표적을 고른다. 틱 시작 때의 상태만 읽는다.
    ///   ①′ 대응 — 모두의 ①이 끝난 뒤, 자기를 노린 강공격을 보고 막기 · 대시를 고른다(자기만 바꾼다 → 등록 순서에 기대지 않는다).
    ///      대시한 유닛은 대시가 끝난 뒤에도 그 강공격이 맞거나 끊길 때까지 서서 공격자를 본다(다시 걸어 들어가지 않는다).
    ///   ② 계획 — 이동 · 추격 · 휘두르기(기본 · 강공격) 시작을 정한다. 틱 시작 때의 위치를 읽는다.
    ///   ③ 이동 — ②에서 정한 만큼 한꺼번에 옮긴다(앞 번호가 옮긴 자리를 뒷 번호가 보지 않는다 → 결과가 등록 순서에 기대지 않는다).
    ///      이어서 겹침 풀기 — 서 있는 두 유닛이 두 몸 반경의 합보다 가까우면 밀어낸다. 모든 쌍의 몫을 옮긴 자리로 재서 모은 뒤 한꺼번에 더한다.
    ///   ④ 타격 — 맞는 때가 된 휘두르기의 피해(강공격은 거리를 다시 재고 막기 · 패링을 본다). 전투 불능 표시는 ⑤에서 하므로 같은 틱의 타격은 동시다.
    ///   ⑤ 불능 — HP 0 이 된 유닛을 전투 불능으로 표시하고 알린다.
    /// 강공격을 하는 유닛이 없으면 ①′는 아무것도 하지 않는다(강공격 없는 판의 기록은 강공격을 넣기 전과 같다).
    /// 성향이 있는 유닛은 ①에서 판단 6단계(DispositionJudge — 물러섬 · 성향 기울인 표적 점수 · 의도 이유)를 쓴다. 판단 규칙을 주지 않았거나
    /// 성향이 빈 유닛은 옛 규칙(targetSelector) 그대로다(성향 없는 판의 기록은 성향을 넣기 전과 같다).
    /// </summary>
    public sealed class BattleSimulation
    {
        // 틱 수/초 상한(초 → 틱 변환이 int 를 넘치지 않게).
        private const int MaxTicksPerSecond = 1000;

        // 쫓아가기는 사거리보다 이만큼(표적이 나를 쫓아오는 중이 아니면 + 표적의 1틱 이동 거리) 안쪽까지 다가가 멈춘다
        // (실수 오차로 사거리 바로 바깥에 멈춰 휘두르지 못하는 일 · 서 있는 표적 앞 경계에서 쫓기와 서기가 번갈아 떨리는 일을 막는다).
        // 움직이는 표적 앞에서는 쫓기 · 서기가 틱마다 번갈아 나올 수 있다 — 그림이 떨리지 않게 하는 것은 표현(BattleUnitPresenter)의 몫이다.
        private const float ChaseStopInset = 0.05f;

        // 겹침 풀기(⚑ 0.8 — 걸음 한 장 1-6): 한 틱에 겹친 길이의 이만큼을 민다(한 번에 다 풀지 않아 떨리지 않게).
        private const float OverlapPushRatio = 0.8f;
        // 두 유닛이 거의 같은 자리면 방향을 잴 수 없으므로 번호로 정한다(작은 번호가 -x 쪽).
        private const float MinOverlapDistance = 0.0001f;

        // 천분율의 1(패링 누적 셈).
        private const int PermilleOne = 1000;

        // 한 틱의 이벤트는 보통 이보다 훨씬 적다. 넘으면 목록이 한 번 늘어난 뒤 그 크기를 계속 쓴다.
        private const int InitialEventCapacity = 64;

        private readonly List<BattleUnit> _units = new List<BattleUnit>();
        private readonly List<BattleEvent> _events = new List<BattleEvent>(InitialEventCapacity);
        private readonly ITargetSelector _targetSelector = null;
        private readonly int _decisionTicks = 1;

        // 강공격 · 대응 규칙(틱으로 바꾼 값).
        private readonly HeavyAttackRules _heavyRules = default;
        private readonly int _reactTicks = 0;
        private readonly int _blockCooldownTicks = 1;
        private readonly int _dashCooldownTicks = 1;
        private readonly int _dashTicks = 1;
        private readonly int _parryStaggerTicks = 0;
        // «HP 가 낮다» 문턱의 천분율(정수로 견준다 — 실수 곱이면 딱 30% 인 기사가 최대 HP 에 따라 낮음이 되기도 하고 안 되기도 한다).
        private readonly int _lowHpPermille = 0;
        private readonly float _parryDamageScale = 0f;

        // 강공격을 하는 유닛이 하나라도 있는가(없으면 ①′를 건너뛴다).
        private bool _hasHeavyAttacker = false;

        // 성향 판단(없으면 성향을 쓰지 않는다) · 물러섬 길이 · 쿨(틱).
        private readonly DispositionJudge _judge = null;
        private readonly int _retreatTicks = 1;
        private readonly int _retreatCooldownTicks = 0;

        public int TicksPerSecond { get; }

        /// <summary>마지막으로 끝난 틱 번호. 아직 돌지 않았으면 0, 첫 Tick() 이 1번 틱이다.</summary>
        public int CurrentTick { get; private set; } = 0;

        /// <summary>모든 유닛(번호 오름차순 = 칸 번호). 전투 불능 유닛도 빠지지 않는다.</summary>
        public IReadOnlyList<BattleUnit> Units => _units;
        public int UnitCount => _units.Count;

        /// <summary>마지막 Tick() 에서 생긴 이벤트 수. GetEvent(0 ~ EventCount-1) 로 생긴 순서대로 읽는다.</summary>
        public int EventCount => _events.Count;

        /// <param name="rules">전투 규칙. 잘못된 값은 고쳐 쓴다(틱 수/초 1 ~ 1000, 판단 주기 최소 1틱).</param>
        /// <param name="targetSelector">표적 고르기. null 이면 가장 가까운 적(NearestEnemySelector).</param>
        public BattleSimulation(BattleRules rules, ITargetSelector targetSelector)
            : this(rules, targetSelector, HeavyAttackRules.Default)
        {
        }

        /// <param name="heavyRules">강공격과 막기 · 대시 · 패링 규칙. 잘못된 값은 고쳐 쓴다(쿨 · 대시 길이 최소 1틱 · 비율은 0 이상).</param>
        public BattleSimulation(BattleRules rules, ITargetSelector targetSelector, HeavyAttackRules heavyRules)
            : this(rules, targetSelector, heavyRules, null)
        {
        }

        /// <param name="judgementRules">성향 판단 규칙. null 이면 성향을 쓰지 않는다(모든 유닛이 targetSelector 로 고른다).</param>
        public BattleSimulation(BattleRules rules, ITargetSelector targetSelector, HeavyAttackRules heavyRules, JudgementRules judgementRules)
        {
            TicksPerSecond = Mathf.Clamp(rules.TicksPerSecond, 1, MaxTicksPerSecond);
            _decisionTicks = Mathf.Max(1, BattleUnit.SecondsToTicks(rules.DecisionSec, TicksPerSecond));
            _targetSelector = targetSelector ?? new NearestEnemySelector();

            _heavyRules = heavyRules;
            _reactTicks = BattleUnit.SecondsToTicks(heavyRules.ReactSec, TicksPerSecond);
            _blockCooldownTicks = Mathf.Max(1, BattleUnit.SecondsToTicks(heavyRules.BlockCooldownSec, TicksPerSecond));
            _dashCooldownTicks = Mathf.Max(1, BattleUnit.SecondsToTicks(heavyRules.DashCooldownSec, TicksPerSecond));
            // 대시는 대응 문턱 안에 끝나게 줄인다(문턱보다 길면 맞는 순간까지 다 가지 못하고 거리를 조용히 덜 간다).
            _dashTicks = Mathf.Clamp(BattleUnit.SecondsToTicks(heavyRules.DashSec, TicksPerSecond), 1, Mathf.Max(1, _reactTicks));
            _parryStaggerTicks = BattleUnit.SecondsToTicks(heavyRules.ParryStaggerSec, TicksPerSecond);
            _lowHpPermille = DefenseMath.ToPermille(FiniteOrZero(heavyRules.LowHpRatio));
            _parryDamageScale = Mathf.Max(0f, FiniteOrZero(heavyRules.ParryDamageScale));

            if (judgementRules != null)
            {
                _judge = new DispositionJudge(judgementRules);
                _retreatTicks = Mathf.Max(1, BattleUnit.SecondsToTicks(judgementRules.Retreat.DurationSec, TicksPerSecond));
                _retreatCooldownTicks = BattleUnit.SecondsToTicks(judgementRules.Retreat.CooldownSec, TicksPerSecond);
            }
        }

        /// <summary>
        /// 유닛을 넣고 번호를 돌려준다(0부터 넣은 순서 = Units 의 칸 번호). 능력치는 이때 한 번 읽어 틱 단위로 고정한다.
        /// 다음 틱에 바로 표적을 고른다. 위치가 NaN · 무한대면 (0, 0).
        /// </summary>
        public int AddUnit(BattleTeam team, Vector2 position, BattleUnitStats stats)
        {
            int unitId = _units.Count;
            var safePosition = IsFinite(position) ? position : Vector2.zero;

            var unit = new BattleUnit(unitId, team, safePosition, stats, TicksPerSecond, CurrentTick, _heavyRules);
            _units.Add(unit);
            _hasHeavyAttacker |= unit.HasHeavyAttack;
            return unitId;
        }

        public bool TryGetUnit(int unitId, out BattleUnit unit)
        {
            if ((uint)unitId < (uint)_units.Count)
            {
                unit = _units[unitId];
                return true;
            }

            unit = null;
            return false;
        }

        /// <summary>마지막 Tick() 의 index 번째 이벤트(생긴 순서).</summary>
        public BattleEvent GetEvent(int index)
        {
            return _events[index];
        }

        /// <summary>
        /// 이동 입력(키 축). 바꿀 때까지 유지된다. 0 이 아니면 그 유닛은 공격하지 않고 이 쪽으로 움직이고, 0 이면 자동 기본 공격으로 돌아간다.
        /// NaN · 무한대 · 길이 0.01 미만은 0, 길이가 1 을 넘으면 1 로 줄인다. 없는 번호는 무시한다. 전투 불능 유닛은 입력을 받아도 움직이지 않는다.
        /// </summary>
        public void SetMoveInput(int unitId, Vector2 moveAxis)
        {
            if (TryGetUnit(unitId, out var unit))
                unit.MoveInput = SanitizeMoveInput(moveAxis);
        }

        /// <summary>한 틱 나아간다. 이 틱의 이벤트는 돌아온 뒤 EventCount · GetEvent 로 읽는다.</summary>
        public void Tick()
        {
            _events.Clear();
            CurrentTick++;

            int now = CurrentTick;
            int count = _units.Count;

            for (int i = 0; i < count; i++)
                DecideTarget(_units[i], now);

            if (_hasHeavyAttacker)
            {
                for (int i = 0; i < count; i++)
                    ReactToThreat(_units[i], now);
            }

            for (int i = 0; i < count; i++)
                PlanAction(_units[i], now);

            for (int i = 0; i < count; i++)
                ApplyMovement(_units[i]);

            ResolveOverlaps();

            for (int i = 0; i < count; i++)
                ResolveHit(_units[i], now);

            for (int i = 0; i < count; i++)
                ResolveDown(_units[i], now);
        }

        // ① 판단: 판단 차례(주기 · 표적 잃음)에만 표적을 고른다. 자기 휘두르기 · 표적 · 판단 틱만 바꾼다.
        private void DecideTarget(BattleUnit unit, int now)
        {
            if (unit.IsDown)
                return;

            // 동작 길이가 다 지난 휘두르기는 여기서 끝낸다 → 연달아 휘두를 때(간격 = 동작 길이)도 판단 차례를 놓치지 않는다.
            EndSwingIfFinished(unit, now);

            // 받아쳐져 굳은 동안은 아무것도 하지 않는다(표적도 그대로).
            if (unit.IsStaggered(now))
                return;

            // 이동 입력이 있으면 공격하지 않는다(움직이면 멈춤 · 막기 · 대시도 끊는다). 손을 뗀 틱에 바로 다시 고르도록 판단 차례를 지금으로 당겨 둔다.
            if (unit.HasMoveInput)
            {
                CancelSwing(unit);
                EndBlock(unit);
                EndDash(unit, now);
                EndEvade(unit);
                EndRetreat(unit, now);
                ChangeTarget(unit, BattleUnit.NoId, now);
                unit.DecideAtTick = now;
                return;
            }

            if (!unit.CanAttack)
            {
                ChangeTarget(unit, BattleUnit.NoId, now);
                return;
            }

            // 물러서는 동안은 판단하지 않는다. 시간이 다 되면 끝내고 바로 다시 판단한다.
            if (unit.IsRetreating)
            {
                if (now < unit.RetreatEndTick)
                    return;

                EndRetreat(unit, now);
                unit.DecideAtTick = now;
            }

            // 막기 · 대시(피한 뒤 서 있는 동안 포함) 동안은 표적을 그대로 둔다(끝난 뒤 판단 차례가 지났으면 바로 고른다).
            if (unit.IsBlocking || unit.IsEvading || unit.IsDashing(now))
                return;

            bool targetLost = unit.TargetId != BattleUnit.NoId && !IsValidTarget(unit, unit.TargetId);

            // 휘두르는 중에는 표적을 바꾸지 않는다(표적을 잃었을 때만 끊는다).
            if (unit.IsSwinging && !targetLost)
                return;

            // 다시 고르는 틱 사이에는 기억해 둔 표적을 믿는다.
            if (!targetLost && now < unit.DecideAtTick)
                return;

            // 표적을 잃은 휘두르기는 끊는다(피해 전이면 간격을 돌려받는다).
            CancelSwing(unit);

            if (UsesJudgement(unit))
            {
                DecideByDisposition(unit, now);
                return;
            }

            int selectedId = _targetSelector.SelectTarget(unit, _units);
            if (!IsValidTarget(unit, selectedId))
                selectedId = BattleUnit.NoId;   // 바꿔 끼운 고르기가 잘못 골라도 안전하게.

            unit.DecideAtTick = now + _decisionTicks;
            ChangeTarget(unit, selectedId, now);
        }

        // ① 판단(성향): 물러설 때면 물러서고, 아니면 성향의 구역 · 진형 안에서 표적과 이유를 고르거나, 고를 적이 없으면 갈 곳(칸 · 곁 · 뒤)으로 간다.
        private void DecideByDisposition(BattleUnit unit, int now)
        {
            unit.DecideAtTick = now + _decisionTicks;

            var decision = _judge.Decide(unit, _units, now);
            unit.GuardFront = decision.GuardFront;
            unit.WardId = decision.WardId;

            switch (decision.Action)
            {
                case JudgementAction.Retreat:
                    StartRetreat(unit, now);
                    return;

                case JudgementAction.Stay:
                    unit.StayMode = decision.Stay;
                    ChangeIntent(unit, BattleUnit.NoId, decision.Reason, now);
                    return;
            }

            int selectedId = decision.TargetId;
            var reason = decision.Reason;
            if (!IsValidTarget(unit, selectedId))
            {
                selectedId = BattleUnit.NoId;
                reason = IntentReason.Nearest;
            }

            unit.StayMode = StayMode.None;
            ChangeIntent(unit, selectedId, reason, now);
        }

        // 물러섬 시작: 물러설 자리를 정하고 알린 뒤 표적을 놓는다(Intent 이유 = 물러섬).
        private void StartRetreat(BattleUnit unit, int now)
        {
            unit.IsRetreating = true;
            unit.RetreatStartTick = now;
            unit.RetreatEndTick = now + _retreatTicks;
            unit.RetreatPoint = _judge.RetreatPoint(unit, _units, now);
            unit.StayMode = StayMode.None;
            _events.Add(new BattleEvent(BattleEventKind.RetreatStart, now, unit.Id, BattleUnit.NoId, 0, unit.Position));
            ChangeIntent(unit, BattleUnit.NoId, IntentReason.Retreat, now);
        }

        // 물러섬 끝(시간이 다 됨 · 이동 입력): 쿨은 끝난 때부터 센다. 물러서는 중이 아니면 아무것도 하지 않는다.
        private void EndRetreat(BattleUnit unit, int now)
        {
            if (!unit.IsRetreating)
                return;

            unit.IsRetreating = false;
            unit.RetreatEndTick = now;
            unit.NextRetreatTick = now + _retreatCooldownTicks;
            _events.Add(new BattleEvent(BattleEventKind.RetreatEnd, now, unit.Id, BattleUnit.NoId, 0, unit.Position));
        }

        private bool UsesJudgement(BattleUnit unit)
        {
            return _judge != null && unit.Disposition != BattleDisposition.None;
        }

        // ①′ 대응: 자기를 노린 강공격이 맞기까지 ReactSec 안으로 들어오면 막기 · 대시 · 버팀 가운데 고른다(DefenseMath.Choose).
        // 모두의 ①이 끝난 뒤라 다른 유닛의 휘두르기 상태는 이 틱 동안 바뀌지 않는다. 자기 상태만 바꾼다.
        private void ReactToThreat(BattleUnit unit, int now)
        {
            if (unit.IsDown)
                return;

            // 막던 · 피하던 강공격이 맞았거나 끊겼으면 막기 · 피하기를 끝낸다.
            // ⚑ 막기 · 대시 쿨은 시작할 때 쓴 것으로 친다 — 공격자가 맞기 전에 끊어도 돌려받지 않는다(공격자는 강공격 간격을 돌려받는다).
            if (unit.IsBlocking && !IsLiveThreat(unit.BlockThreatId, unit.BlockThreatSerial, unit.Id))
                EndBlock(unit);

            if (unit.IsEvading && !IsLiveThreat(unit.EvadeThreatId, unit.EvadeThreatSerial, unit.Id))
                EndEvade(unit);

            // 대응할 수 없는 때: 직접 조작 중 · 굳음 · 이미 막거나 피하는 중 · 자기 강공격을 준비하는 중(경직 ⚑) · 막기도 대시도 못 하는 유닛.
            // ⚑ 막기 · 피하기는 그 강공격 하나에만 건다 — 다른 공격자의 강공격이 같이 오면 그것은 그대로 맞는다.
            if (unit.HasMoveInput || unit.IsStaggered(now) || unit.IsBlocking || unit.IsEvading || unit.IsDashing(now) ||
                (unit.IsSwinging && unit.IsHeavySwing))
                return;

            bool hasBlockSkill = unit.GuardArt >= _heavyRules.BlockMinGuardArt;
            bool hasDashSkill = unit.Passive == BattlePassive.Dash;
            if (!hasBlockSkill && !hasDashSkill)
                return;

            if (!TryFindThreat(unit, now, out var attacker))
                return;

            bool isLowHp = (long)unit.Hp * 1000 < (long)unit.MaxHp * _lowHpPermille;
            var choice = DefenseMath.Choose(
                canBlock: hasBlockSkill && now >= unit.NextBlockTick,
                canDash: hasDashSkill && now >= unit.NextDashTick,
                isLowHp, unit.GuardArt, unit.Nimble);

            // 버팀이면 아직 대응한 것으로 적지 않는다 — 쿨이 끝나면 맞기 전에 다시 고를 수 있다.
            if (choice == DefenseChoice.Endure)
                return;

            unit.RespondedThreatId = attacker.Id;
            unit.RespondedThreatSerial = attacker.AttackSerial;

            // 하던 기본 공격은 끊는다(피해 전이면 간격을 돌려받는다).
            CancelSwing(unit);

            if (choice == DefenseChoice.Block)
            {
                unit.BlockThreatId = attacker.Id;
                unit.BlockThreatSerial = attacker.AttackSerial;
                unit.NextBlockTick = now + _blockCooldownTicks;
                _events.Add(new BattleEvent(BattleEventKind.Block, now, unit.Id, attacker.Id, 0, unit.Position));
                return;
            }

            // 대시: 공격자에게서 멀어지는 쪽으로 DashTicks 동안 고르게. 같은 자리면 자기 진영 쪽(아군 왼쪽 · 적 오른쪽).
            // 대시가 끝난 뒤에도 이 강공격이 맞거나 끊길 때까지는 서서 공격자를 본다(EvadeThreat — 쫓아 다시 들어가지 않게).
            // ⚑ 대시 중에도 몸은 밀고 밀린다(뒤에 동료 · 적 몸이 붙어 있으면 덜 간다 — 통에서도 민첩 18 이 맞은 것의 약 35% 가 몸에 밀린 것).
            Vector2 away = unit.Position - attacker.Position;
            float awayLength = away.magnitude;
            Vector2 direction = awayLength * awayLength > BattleUnit.MinDirectionSqrLength
                ? away / awayLength
                : (unit.Team == BattleTeam.Ally ? Vector2.left : Vector2.right);

            unit.EvadeThreatId = attacker.Id;
            unit.EvadeThreatSerial = attacker.AttackSerial;
            unit.DashStepPerTick = direction * (unit.DashDistance / _dashTicks);
            unit.DashEndTick = now + _dashTicks;
            unit.NextDashTick = now + _dashCooldownTicks;
            _events.Add(new BattleEvent(BattleEventKind.Dash, now, unit.Id, attacker.Id, 0, unit.Position));
        }

        // 자기를 노린 강공격 가운데 맞기까지 ReactSec 안으로 들어왔고 지금 닿는 거리 안인 것(이미 밖이면 막기 · 대시 쿨을 쓰지 않는다).
        // 이미 대응한 강공격은 빼고(같은 위협에 두 번 대응하지 않는다 · 다음 위협을 가리지 않는다), 여럿이면 먼저 맞는 것(같으면 번호가 작은 공격자).
        private bool TryFindThreat(BattleUnit unit, int now, out BattleUnit threat)
        {
            threat = null;
            int bestRemaining = int.MaxValue;

            for (int i = 0; i < _units.Count; i++)
            {
                var attacker = _units[i];
                if (attacker == unit || attacker.IsDown || attacker.TargetId != unit.Id)
                    continue;

                int hitTick = attacker.HeavyHitTick;
                if (hitTick == BattleUnit.NoTick)
                    continue;

                int remaining = hitTick - now;
                if (remaining < 0 || remaining > _reactTicks || remaining >= bestRemaining)
                    continue;

                if (unit.RespondedThreatId == attacker.Id && unit.RespondedThreatSerial == attacker.AttackSerial)
                    continue;

                if ((unit.Position - attacker.Position).sqrMagnitude > attacker.HeavyReach * attacker.HeavyReach)
                    continue;

                bestRemaining = remaining;
                threat = attacker;
            }

            return threat != null;
        }

        // 공격자가 아직 그 강공격(휘두르기 번호)으로 targetId 를 노리고 있고 맞기 전인가.
        private bool IsLiveThreat(int attackerId, int attackSerial, int targetId)
        {
            return TryGetUnit(attackerId, out var attacker) && !attacker.IsDown && attacker.AttackSerial == attackSerial &&
                   attacker.TargetId == targetId && attacker.HeavyHitTick != BattleUnit.NoTick;
        }

        // ② 계획: 이번 틱에 할 일을 정한다. 위치는 틱 시작 때 값을 읽고, 옮기는 것은 ③에서 한꺼번에 한다.
        private void PlanAction(BattleUnit unit, int now)
        {
            unit.PlannedStep = Vector2.zero;

            if (unit.IsDown)
                return;

            // 받아쳐져 굳은 동안은 서 있는다(이동 입력도 받지 않는다).
            if (unit.IsStaggered(now))
            {
                unit.Activity = BattleUnitActivity.Idle;
                return;
            }

            // 이동 입력이 이긴다: 직접 움직이고 휘두르지 않는다.
            if (unit.HasMoveInput)
            {
                unit.PlannedStep = unit.MoveInput * unit.MoveSpeedPerTick;
                unit.LookToward(unit.MoveInput);
                unit.Activity = BattleUnitActivity.Moving;
                return;
            }

            // 대시 중이면 정한 쪽으로 나아간다(바라보는 쪽은 그대로 — 뒤로 빠지는 걸음).
            if (unit.IsDashing(now))
            {
                unit.PlannedStep = unit.DashStepPerTick;
                unit.Activity = BattleUnitActivity.Dashing;
                return;
            }

            // 대시를 마치고 피하는 중이면 서서 공격자를 본다(그 강공격이 맞거나 끊길 때까지 — 다시 걸어 들어가지 않는다).
            if (unit.IsEvading)
            {
                if (TryGetUnit(unit.EvadeThreatId, out var evadedAttacker))
                    unit.LookToward(evadedAttacker.Position - unit.Position);

                unit.Activity = BattleUnitActivity.Idle;
                return;
            }

            // 막는 중이면 서서 공격자를 본다.
            if (unit.IsBlocking)
            {
                if (TryGetUnit(unit.BlockThreatId, out var blockedAttacker))
                    unit.LookToward(blockedAttacker.Position - unit.Position);

                unit.Activity = BattleUnitActivity.Blocking;
                return;
            }

            // 물러서는 중이면 물러설 자리로 달린다(그 쪽을 본다). 닿으면 서서 기다린다.
            if (unit.IsRetreating)
            {
                Vector2 toPoint = unit.RetreatPoint - unit.Position;
                float pointDistance = toPoint.magnitude;
                if (unit.MoveSpeedPerTick <= 0f || pointDistance <= ChaseStopInset)
                {
                    unit.Activity = BattleUnitActivity.Idle;
                    return;
                }

                unit.PlannedStep = toPoint * (Mathf.Min(unit.MoveSpeedPerTick, pointDistance) / pointDistance);
                unit.LookToward(toPoint);
                unit.Activity = BattleUnitActivity.Retreating;
                return;
            }

            // 갈 곳(칸 · 곁 · 뒤)으로 가는 중이면 그리로 걷는다. 갈 곳은 틱마다 다시 잰다(진형 · 아군 · 적을 따라 옮긴다). 닿으면 적 진영 쪽을 보고 선다.
            if (unit.StayMode != StayMode.None && _judge != null)
            {
                Vector2 toStay = _judge.StayPoint(unit, unit.StayMode, unit.WardId, _units, now) - unit.Position;
                float stayDistance = toStay.magnitude;
                if (unit.MoveSpeedPerTick <= 0f || stayDistance <= _judge.Rules.Zones.ArriveDistance)
                {
                    unit.LookToward(new Vector2(unit.Team == BattleTeam.Ally ? 1f : -1f, 0f));
                    unit.Activity = BattleUnitActivity.Idle;
                    return;
                }

                unit.PlannedStep = toStay * (Mathf.Min(unit.MoveSpeedPerTick, stayDistance) / stayDistance);
                unit.LookToward(toStay);
                unit.Activity = BattleUnitActivity.Moving;
                return;
            }

            bool hasTarget = TryGetValidTarget(unit, out var target);

            // 휘두르는 중이면 서서 표적을 본다(표적을 잃은 휘두르기는 ①에서 끊겼다).
            // 강공격은 맞기 직전(기본 공격의 «피해 시점»만큼 앞)까지 준비(Charging) — 그림이 맞는 때에 맞춰 휘두르게.
            if (unit.IsSwinging)
            {
                if (hasTarget)
                    unit.LookToward(target.Position - unit.Position);

                unit.Activity = unit.IsHeavySwing && now < unit.SwingStartTick + unit.HeavyHitTicks - unit.AttackHitTicks
                    ? BattleUnitActivity.Charging
                    : BattleUnitActivity.Attacking;
                return;
            }

            if (!hasTarget)
            {
                unit.Activity = BattleUnitActivity.Idle;
                return;
            }

            Vector2 toTarget = target.Position - unit.Position;
            float distance = toTarget.magnitude;
            unit.LookToward(toTarget);

            if (distance <= unit.AttackRange)
            {
                if (now >= unit.NextAttackTick)
                    StartSwing(unit, now);
                else
                    unit.Activity = BattleUnitActivity.Idle;   // 사거리 안에서 다음 휘두르기를 기다린다(표적을 본다).

                return;
            }

            if (unit.MoveSpeedPerTick <= 0f)
            {
                unit.Activity = BattleUnitActivity.Idle;       // 움직일 수 없으면 제자리에서 표적을 보며 기다린다.
                return;
            }

            // 사거리보다 ChaseStopInset 만큼 안쪽까지 다가가되, 표적이 이번 틱에 움직일 수 있는 거리(표적의 고정 능력치)만큼 더 들어간다.
            // 표적은 ③에서 같이 움직이므로, 이것이 없으면 0.05/틱보다 빨리 달아나는 표적을 더 빠른 쪽이 영원히 사거리 바로 바깥에서 쫓기만 한다.
            // 서 있는 표적에게는 그만큼 더 깊이 설 뿐이다.
            // 표적이 나를 쫓아오는 중이면(나를 겨눔 · 이동 입력 없음) 더하지 않는다 — 둘이 서로 더 들어가면 빠르고 사거리가 짧을 때
            // 매 틱 서로의 자리로 건너뛰기만 하고 영원히 휘두르지 못한다. ①에서 모두의 표적 · 입력이 정해진 뒤라 등록 순서에 기대지 않는다.
            // 표적이 틱 시작 때 있던 자리는 넘어가지 않는다(사거리가 아주 짧을 때). 그래서 한 틱에 사거리보다 멀리 달아나는 표적
            // (속도 > 사거리 × 틱 수/초, 예: 사거리 0.1 · 6 이상/초)은 잡지 못한다 ⚑.
            // distance > AttackRange >= 0.1 이라 나눗셈은 안전하다.
            bool isTargetClosingIn = target.TargetId == unit.Id && !target.HasMoveInput;
            float targetLead = isTargetClosingIn ? 0f : target.MoveSpeedPerTick;
            float stepLength = Mathf.Min(unit.MoveSpeedPerTick, distance - unit.AttackRange + ChaseStopInset + targetLead);
            stepLength = Mathf.Min(stepLength, distance);
            unit.PlannedStep = toTarget * (stepLength / distance);
            unit.Activity = BattleUnitActivity.Chasing;
        }

        // ③ 이동: 모두 한꺼번에 옮긴다.
        private static void ApplyMovement(BattleUnit unit)
        {
            unit.Position += unit.PlannedStep;
            unit.PlannedStep = Vector2.zero;
        }

        // ③ 뒤 겹침 풀기(걸음 한 장 1-6): 같은 편 쌍 먼저 → 상대 편 쌍, 번호 순으로 몫을 모은 뒤 한꺼번에 더한다.
        // 몫은 모두 옮긴 뒤의 자리로 재므로 쌍을 도는 순서가 자리에 기대지 않는다(순서는 실수 덧셈 순서만 정한다).
        private void ResolveOverlaps()
        {
            AccumulateOverlapPushes(sameTeam: true);
            AccumulateOverlapPushes(sameTeam: false);

            for (int i = 0; i < _units.Count; i++)
            {
                var unit = _units[i];
                unit.Position += unit.OverlapPush;
                unit.OverlapPush = Vector2.zero;
            }
        }

        // 겹친 길이 × OverlapPushRatio 를 두 무게의 비로 나눠 민다(무거운 쪽이 덜 밀린다).
        private void AccumulateOverlapPushes(bool sameTeam)
        {
            int count = _units.Count;
            for (int i = 0; i < count; i++)
            {
                var a = _units[i];
                if (!CanOverlapPush(a))
                    continue;

                for (int j = i + 1; j < count; j++)
                {
                    var b = _units[j];
                    if (!CanOverlapPush(b) || (a.Team == b.Team) != sameTeam)
                        continue;

                    float contactDistance = a.BodyRadius + b.BodyRadius;
                    Vector2 aToB = b.Position - a.Position;
                    float sqrDistance = aToB.sqrMagnitude;
                    if (sqrDistance >= contactDistance * contactDistance)
                        continue;

                    float distance = Mathf.Sqrt(sqrDistance);
                    Vector2 normal = distance > MinOverlapDistance ? aToB / distance : Vector2.right;
                    float push = (contactDistance - distance) * OverlapPushRatio;
                    float totalMass = a.Mass + b.Mass;

                    a.OverlapPush -= normal * (push * b.Mass / totalMass);
                    b.OverlapPush += normal * (push * a.Mass / totalMass);
                }
            }
        }

        // 전투 불능 유닛은 쓰러져 있으므로 밀지도 밀리지도 않는다(⚑). 몸 반경 0 도 따지지 않는다.
        private static bool CanOverlapPush(BattleUnit unit)
        {
            return !unit.IsDown && unit.BodyRadius > 0f;
        }

        // ④ 타격: 맞는 때가 된 휘두르기의 피해. 불능 표시는 ⑤에서 하므로 이 틱에 먼저 0 이 된 표적도 맞는다(동시 타격).
        // 기본 공격은 휘두르기가 시작되면 맞는 때에 거리를 다시 재지 않는다(휘두른 공격은 들어간다 ⚑). 강공격은 다시 잰다(피할 수 있게).
        private void ResolveHit(BattleUnit unit, int now)
        {
            if (!unit.IsSwinging || unit.HasHitThisSwing)
                return;

            if (now < unit.SwingStartTick + unit.SwingHitTicks)
                return;

            unit.HasHitThisSwing = true;

            // 휘두르는 동안 표적은 바뀌지 않고 표적을 잃은 휘두르기는 ①에서 끊기므로 보통 늘 겨눌 수 있다(지키는 검사).
            if (!TryGetValidTarget(unit, out var target))
                return;

            if (unit.IsHeavySwing)
            {
                ResolveHeavyHit(unit, target, now);
                return;
            }

            int removedHp = Mathf.Min(unit.AttackDamage, target.Hp);
            target.Hp -= removedHp;
            if (removedHp > 0)
                target.LastAttackerId = unit.Id;

            _events.Add(new BattleEvent(BattleEventKind.Hit, now, unit.Id, target.Id, removedHp, target.Position));
        }

        // 강공격의 맞는 순간: 닿는 거리 밖이면 빗나감 · 이 강공격을 막는 중이면 막은 피해(패링 패시브면 받아치기를 함께 건다).
        // 바꾸는 것: 표적의 HP · 패링 셈 · (받아치면) 공격자 자신의 굳음 — 다른 공격자의 ④가 읽는 값이 아니다(같은 표적의 같은 틱 막기는 하나뿐).
        private void ResolveHeavyHit(BattleUnit attacker, BattleUnit target, int now)
        {
            if ((target.Position - attacker.Position).sqrMagnitude > attacker.HeavyReach * attacker.HeavyReach)
            {
                _events.Add(new BattleEvent(BattleEventKind.Evaded, now, target.Id, attacker.Id, 0, target.Position));
                return;
            }

            bool isBlocked = target.BlockThreatId == attacker.Id && target.BlockThreatSerial == attacker.AttackSerial;
            bool isParried = isBlocked && target.Passive == BattlePassive.Parry && target.GuardArt >= _heavyRules.BlockMinGuardArt &&
                             TryParry(target);

            // 반올림은 0.5 를 올린다(통과 같게 ⚑). 패링은 보통 막기보다 아프지 않다(배율이 더 크게 들어와도 막기 배율로 자른다).
            int damage = attacker.HeavyDamage;
            if (isParried)
                damage = DefenseMath.RoundHalfUp(damage * Mathf.Min(_parryDamageScale, target.BlockDamageScale));
            else if (isBlocked)
                damage = DefenseMath.RoundHalfUp(damage * target.BlockDamageScale);

            int removedHp = Mathf.Min(Mathf.Max(0, damage), target.Hp);
            target.Hp -= removedHp;
            if (removedHp > 0)
                target.LastAttackerId = attacker.Id;

            _events.Add(new BattleEvent(BattleEventKind.Hit, now, attacker.Id, target.Id, removedHp, target.Position));

            if (isParried)
            {
                // 받아쳐진 쪽은 강공격 뒤 굳음이 ParryStagger 만큼 길어진다(그동안 움직이거나 휘두르지 않는다).
                attacker.StaggerEndTick = attacker.SwingStartTick + attacker.HeavyDurationTicks + _parryStaggerTicks;
                attacker.NextAttackTick = Mathf.Max(attacker.NextAttackTick, attacker.StaggerEndTick);
                _events.Add(new BattleEvent(BattleEventKind.Parried, now, target.Id, attacker.Id, removedHp, target.Position));
            }
            else if (isBlocked)
            {
                _events.Add(new BattleEvent(BattleEventKind.Guarded, now, target.Id, attacker.Id, removedHp, target.Position));
            }
        }

        // 패링의 누적 셈(운 없음 · 천분율 정수): 성공률을 더해 1000 이상이면 성공하고 1000 을 뺀다.
        // 시도 = 막은 강공격이 닿는 거리 안에서 실제로 맞은 때만(빗나감 · 끊김 · 대시는 세지 않는다).
        private static bool TryParry(BattleUnit unit)
        {
            unit.ParryCharge += unit.ParryChancePermille;
            if (unit.ParryCharge < PermilleOne)
                return false;

            unit.ParryCharge -= PermilleOne;
            return true;
        }

        // ⑤ 불능: HP 0 이면 전투 불능. 지우지 않고 자리에 남긴다.
        private void ResolveDown(BattleUnit unit, int now)
        {
            if (unit.IsDown || unit.Hp > 0)
                return;

            unit.IsDown = true;
            unit.IsSwinging = false;
            unit.TargetId = BattleUnit.NoId;
            unit.Activity = BattleUnitActivity.Down;
            EndBlock(unit);
            EndDash(unit, now);
            EndEvade(unit);
            unit.IsRetreating = false;
            unit.StayMode = StayMode.None;

            _events.Add(new BattleEvent(BattleEventKind.Down, now, unit.LastAttackerId, unit.Id, 0, unit.Position));
        }

        private static void EndSwingIfFinished(BattleUnit unit, int now)
        {
            if (unit.IsSwinging && now >= unit.SwingStartTick + unit.SwingDurationTicks)
                unit.IsSwinging = false;
        }

        // 휘두르기를 시작한다. 강공격 간격이 찼으면 기본 공격 대신 강공격(예고 → 맞는 때 → 뒤 굳음)을 시작하고 알린다.
        private void StartSwing(BattleUnit unit, int now)
        {
            bool isHeavy = unit.HasHeavyAttack && now >= unit.NextHeavyTick;

            unit.IsSwinging = true;
            unit.IsHeavySwing = isHeavy;
            unit.SwingStartTick = now;
            unit.HasHitThisSwing = false;
            unit.AttackSerial++;

            if (!isHeavy)
            {
                unit.NextAttackTick = now + unit.AttackIntervalTicks;
                unit.Activity = BattleUnitActivity.Attacking;
                return;
            }

            // 강공격이 끝나기 전에는 다음 휘두르기를 시작하지 않는다.
            unit.NextAttackTick = now + Mathf.Max(unit.AttackIntervalTicks, unit.HeavyDurationTicks);
            unit.NextHeavyTick = now + unit.HeavyAttackCooldownTicks;
            unit.Activity = unit.HeavyHitTicks > unit.AttackHitTicks ? BattleUnitActivity.Charging : BattleUnitActivity.Attacking;
            _events.Add(new BattleEvent(BattleEventKind.HeavyStart, now, unit.Id, unit.TargetId, unit.HeavyHitTicks, unit.Position));
        }

        // 휘두르기를 끊는다. 피해가 들어가기 전이면 간격(강공격이면 강공격 간격도)을 돌려준다(헛손질로 다음 휘두르기가 늦어지지 않게).
        // 피해가 들어간 뒤면 간격은 그대로다(움직였다 멈추기로 공격 간격을 줄일 수 없게).
        private static void CancelSwing(BattleUnit unit)
        {
            if (!unit.IsSwinging)
                return;

            unit.IsSwinging = false;

            if (!unit.HasHitThisSwing)
            {
                unit.NextAttackTick = unit.SwingStartTick;
                if (unit.IsHeavySwing)
                    unit.NextHeavyTick = unit.SwingStartTick;
            }
        }

        private static void EndBlock(BattleUnit unit)
        {
            unit.BlockThreatId = BattleUnit.NoId;
        }

        private static void EndDash(BattleUnit unit, int now)
        {
            if (unit.IsDashing(now))
                unit.DashEndTick = now;
        }

        private static void EndEvade(BattleUnit unit)
        {
            unit.EvadeThreatId = BattleUnit.NoId;
        }

        private void ChangeTarget(BattleUnit unit, int targetId, int now)
        {
            unit.StayMode = StayMode.None;
            ChangeIntent(unit, targetId, IntentReason.Nearest, now);
        }

        // 표적이나 이유가 바뀔 때만 알린다(성향이 없는 유닛은 이유가 늘 Nearest = 0 이라 표적이 바뀔 때만).
        private void ChangeIntent(BattleUnit unit, int targetId, IntentReason reason, int now)
        {
            if (unit.TargetId == targetId && unit.IntentReason == reason)
                return;

            unit.TargetId = targetId;
            unit.IntentReason = reason;
            _events.Add(new BattleEvent(BattleEventKind.Intent, now, unit.Id, targetId, (int)reason, unit.Position));
        }

        private bool TryGetValidTarget(BattleUnit unit, out BattleUnit target)
        {
            if (TryGetUnit(unit.TargetId, out target) && unit.CanTarget(target))
                return true;

            target = null;
            return false;
        }

        private bool IsValidTarget(BattleUnit unit, int targetId)
        {
            return TryGetUnit(targetId, out var target) && unit.CanTarget(target);
        }

        private static Vector2 SanitizeMoveInput(Vector2 moveAxis)
        {
            float sqrLength = moveAxis.x * moveAxis.x + moveAxis.y * moveAxis.y;

            // 0 · NaN 은 비교가 거짓이라 함께 걸러진다. 무한대도 입력 없음으로 본다.
            if (!(sqrLength > BattleUnit.MinDirectionSqrLength) || float.IsInfinity(sqrLength))
                return Vector2.zero;

            return sqrLength > 1f ? moveAxis / Mathf.Sqrt(sqrLength) : moveAxis;
        }

        private static float FiniteOrZero(float value)
        {
            return float.IsNaN(value) || float.IsInfinity(value) ? 0f : value;
        }

        private static bool IsFinite(Vector2 value)
        {
            return !float.IsNaN(value.x) && !float.IsInfinity(value.x)
                && !float.IsNaN(value.y) && !float.IsInfinity(value.y);
        }
    }
}

using System.Collections.Generic;
using NUnit.Framework;
using UnityEngine;

using Battles.Simulation;

namespace Battles.Tests
{
    /// <summary>
    /// 성향 · 판단(판단 명세 2 · 3단계) 시험. 손 계산은 명세 ⑤의 시험 케이스를 그대로 옮겼다(±0.05 — 명세의 반올림).
    /// 판 시험은 허수아비(공격 0 · 속도 0) 적을 세워 판단만 본다.
    /// </summary>
    public sealed class DispositionJudgementTests
    {
        private const float Tolerance = 0.05f;
        private const int TicksPerSecond = 60;

        private static readonly BattleRules Rules = new BattleRules(TicksPerSecond, 0.4f);
        private static readonly JudgementRules Judgement = JudgementRules.CreateDefault(TargetScoreRules.Default);

        // ── 손 계산(명세 ⑤) — 축 값을 1단계 출력으로 준다 ──

        [Test]
        public void Case1_Duel_PrefersStrongEnemy()
        {
            // A: 거리 4 · hp 100% · 강함 1.0 / B: 거리 2 · hp 50% · 강함 0.5 — 결투 선호 A 60.6 > B 50.0 · 성향 없으면 A 53.3 < B 70.0.
            var a = Axes(dist: 0.8f, strength: 1f);
            var b = Axes(dist: 0.9f, hpLack: 0.5f, strength: 0.5f);

            Assert.AreEqual(60.6f, Judgement.Score(BattleDisposition.Duel, a), Tolerance);
            Assert.AreEqual(50.0f, Judgement.Score(BattleDisposition.Duel, b), Tolerance);
            Assert.AreEqual(53.3f, Judgement.Score(BattleDisposition.None, a), Tolerance);
            Assert.AreEqual(70.0f, Judgement.Score(BattleDisposition.None, b), Tolerance);
        }

        [Test]
        public void Case2_Protect_WeightsAllyThreat()
        {
            // 보호 우선(축 가중만 — 곁 / 앞줄은 아래 판 시험): A = (0.6 × 0.75 + 1.5 × 0.925) ÷ 2.6 = 70.7.
            Assert.AreEqual(2.6f, Judgement.WeightSum(BattleDisposition.Protect), 0.0001f);
            Assert.AreEqual(70.7f, Judgement.Score(BattleDisposition.Protect, Axes(dist: 0.75f, allyThreat: 0.925f)), Tolerance);
        }

        [Test]
        public void Case3_Rearguard_PrefersRangedInReach()
        {
            Assert.AreEqual(42.9f, Judgement.Score(BattleDisposition.Rearguard, Axes(dist: 0.9f)), Tolerance);
            Assert.AreEqual(69.0f, Judgement.Score(BattleDisposition.Rearguard, Axes(dist: 0.85f, ranged: 1f)), Tolerance);
        }

        [Test]
        public void Case4_Breakthrough_PrefersBackline()
        {
            Assert.AreEqual(14.2f, Judgement.Score(BattleDisposition.Breakthrough, Axes(dist: 0.85f)), Tolerance);
            Assert.AreEqual(73.3f, Judgement.Score(BattleDisposition.Breakthrough, Axes(dist: 0.65f, depth: 1f)), Tolerance);
        }

        [Test]
        public void Case6_Aoe_PrefersCluster()
        {
            Assert.AreEqual(48.1f, Judgement.Score(BattleDisposition.Aoe, Axes(dist: 0.9f, cluster: 1f / 3f)), Tolerance);
            Assert.AreEqual(74.1f, Judgement.Score(BattleDisposition.Aoe, Axes(dist: 0.8f, cluster: 1f)), Tolerance);
        }

        [Test]
        public void Case10_Pursuit_PrefersFleeingWounded()
        {
            // A 31.1(지금 표적) · B 76.3 > 31.1 + 여유 5 → 바꾼다.
            float a = Judgement.Score(BattleDisposition.Pursuit, Axes(dist: 0.95f, hpLack: 0.1f, keep: 1f));
            float b = Judgement.Score(BattleDisposition.Pursuit, Axes(dist: 0.75f, hpLack: 0.7f, fleeing: 1f));

            Assert.AreEqual(4.6f, Judgement.WeightSum(BattleDisposition.Pursuit), 0.0001f);
            Assert.AreEqual(31.1f, a, Tolerance);
            Assert.AreEqual(76.3f, b, Tolerance);
            Assert.Greater(b, a + Judgement.SwitchMargin);
        }

        [Test]
        public void RetreatThresholds_FollowDisposition()
        {
            // 🔵 누구나 물러섬(기본 0.15) · 위험 회피 0.35 · 후퇴 거부 0(물러서지 않음).
            Assert.AreEqual(150, Judgement.RetreatHpPermille(BattleDisposition.Duel));
            Assert.AreEqual(350, Judgement.RetreatHpPermille(BattleDisposition.Evasive));
            Assert.AreEqual(0, Judgement.RetreatHpPermille(BattleDisposition.NoRetreat));
        }

        // ── 판(시뮬) ──

        [Test]
        public void Duel_InBattle_PicksStrongFarEnemy_WithReason()
        {
            // 명세 ⑤-1 을 판에 세움: A(#1) 거리 4 · 최대 HP 200 / B(#2) 거리 2 · 최대 HP 100 · HP 50%.
            var simulation = NewSimulation(Judgement);
            int knightId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.Duel));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(4f, 0f), Dummy(200));
            int weakId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(100));
            Unit(simulation, weakId).Hp = 50;

            var judge = new DispositionJudge(Judgement);
            var knight = Unit(simulation, knightId);
            Assert.AreEqual(60.6f, judge.Score(knight, Unit(simulation, 1), simulation.Units, 1), Tolerance);
            Assert.AreEqual(50.0f, judge.Score(knight, Unit(simulation, 2), simulation.Units, 1), Tolerance);

            simulation.Tick();

            Assert.AreEqual(1, knight.TargetId);
            Assert.AreEqual(IntentReason.Duel, knight.IntentReason);
            AssertIntent(simulation, knightId, 1, IntentReason.Duel);
        }

        [Test]
        public void NoDisposition_KeepsOldRule()
        {
            // 같은 판에 성향이 없으면 옛 규칙(B 70.0) · 이유 0.
            var simulation = NewSimulation(Judgement);
            int knightId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.None));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(4f, 0f), Dummy(200));
            Unit(simulation, simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(100))).Hp = 50;

            simulation.Tick();

            Assert.AreEqual(2, Unit(simulation, knightId).TargetId);
            AssertIntent(simulation, knightId, 2, IntentReason.Nearest);
        }

        [Test]
        public void WithoutJudgementRules_DispositionIsIgnored()
        {
            var simulation = NewSimulation(null);
            int knightId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.Duel));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(4f, 0f), Dummy(200));
            Unit(simulation, simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(100))).Hp = 50;
            Unit(simulation, knightId).Hp = 5;

            simulation.Tick();

            var knight = Unit(simulation, knightId);
            Assert.AreEqual(2, knight.TargetId);
            Assert.IsFalse(knight.IsRetreating);
            AssertIntent(simulation, knightId, 2, IntentReason.Nearest);
        }

        [Test]
        public void Evasive_LowHp_Retreats_ThenCoolsDown()
        {
            // 명세 ⑤-5: 위험 회피 · HP 30% < 0.35 · 맞붙은 적 → 물러섬. 2초 뒤 끝 · 쿨 6초 동안은 다시 물러서지 않는다.
            var simulation = NewSimulation(Judgement);
            int knightId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.Evasive));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(100000));
            var knight = Unit(simulation, knightId);
            knight.Hp = 30;

            simulation.Tick();

            Assert.IsTrue(HasEvent(simulation, BattleEventKind.RetreatStart, knightId));
            AssertIntent(simulation, knightId, BattleUnit.NoId, IntentReason.Retreat);
            Assert.IsTrue(knight.IsRetreating);
            // 혼자인 아군은 자기 진영 쪽(−x)으로 5.3.
            Assert.AreEqual(-5.3f, knight.RetreatPoint.x, 0.0001f);
            Assert.AreEqual(0f, knight.RetreatPoint.y, 0.0001f);

            simulation.Tick();
            Assert.AreEqual(BattleUnitActivity.Retreating, knight.Activity);
            Assert.Less(knight.Position.x, 0f);

            int retreatTicks = 2 * TicksPerSecond;
            int endTick = 1 + retreatTicks;
            int cooldownEnd = endTick + 6 * TicksPerSecond;
            bool ended = false;
            int restartTick = -1;
            while (simulation.CurrentTick < cooldownEnd + TicksPerSecond)
            {
                simulation.Tick();
                if (HasEvent(simulation, BattleEventKind.RetreatEnd, knightId))
                {
                    Assert.AreEqual(endTick, simulation.CurrentTick, "물러섬은 2초 뒤에 끝난다.");
                    ended = true;
                }

                if (restartTick < 0 && HasEvent(simulation, BattleEventKind.RetreatStart, knightId))
                    restartTick = simulation.CurrentTick;
            }

            Assert.IsTrue(ended);
            Assert.GreaterOrEqual(restartTick, cooldownEnd, "쿨 6초 동안은 다시 물러서지 않는다.");
        }

        [TestCase(BattleDisposition.Evasive, 40, false)]   // 0.40 ≥ 0.35
        [TestCase(BattleDisposition.Duel, 30, false)]      // 0.30 ≥ 기본 0.15
        [TestCase(BattleDisposition.Duel, 10, true)]       // 0.10 < 0.15
        [TestCase(BattleDisposition.NoRetreat, 5, false)]  // 후퇴 거부
        public void RetreatDecision_FollowsThreshold(BattleDisposition disposition, int hp, bool expected)
        {
            var simulation = NewSimulation(Judgement);
            int knightId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(disposition));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(100));
            Unit(simulation, knightId).Hp = hp;

            simulation.Tick();

            Assert.AreEqual(expected, HasEvent(simulation, BattleEventKind.RetreatStart, knightId));
        }

        [Test]
        public void Retreat_NeedsThreat()
        {
            // 적이 위협 거리(2.7) 밖이고 맞붙지도 않았으면 HP 가 낮아도 물러서지 않는다.
            var simulation = NewSimulation(Judgement);
            int knightId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.Evasive));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(10f, 0f), Dummy(100));
            Unit(simulation, knightId).Hp = 10;

            simulation.Tick();

            Assert.IsFalse(HasEvent(simulation, BattleEventKind.RetreatStart, knightId));
            Assert.AreEqual(1, Unit(simulation, knightId).TargetId);
        }

        [Test]
        public void RetreatPoint_StaysBehindAllies()
        {
            // 아군 무리 가운데(−2, 2)보다 3.5 뒤 · 그 y — 혼자 물러설 자리(−5.3)보다 더 뒤(−5.5)를 고른다.
            var simulation = NewSimulation(Judgement);
            int knightId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.Evasive));
            simulation.AddUnit(BattleTeam.Ally, new Vector2(-2f, 2f), Dummy(100));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(100));
            var knight = Unit(simulation, knightId);
            knight.Hp = 10;

            simulation.Tick();

            Assert.IsTrue(knight.IsRetreating);
            Assert.AreEqual(-5.5f, knight.RetreatPoint.x, 0.0001f);
            Assert.AreEqual(2f, knight.RetreatPoint.y, 0.0001f);
        }

        [Test]
        public void RetreatSeenByOthers_OnlyFromNextTick()
        {
            // 같은 틱에 앞 번호가 시작한 물러섬을 뒷 번호가 보지 않는다(등록 순서에 기대지 않게).
            var unit = Unit(NewSimulationWith(Knight(BattleDisposition.Evasive)), 0);
            unit.RetreatStartTick = 10;
            unit.RetreatEndTick = 130;

            Assert.IsFalse(unit.WasRetreatingAtTickStart(10));
            Assert.IsTrue(unit.WasRetreatingAtTickStart(11));
            Assert.IsTrue(unit.WasRetreatingAtTickStart(130));
            Assert.IsFalse(unit.WasRetreatingAtTickStart(131));
        }

        [Test]
        public void Disposition_DoesNotChangeStats()
        {
            // 명세 ⑤-18 금지선: 성향만 바꾼 두 기사의 능력치가 같다.
            var duel = Unit(NewSimulationWith(Knight(BattleDisposition.Duel)), 0);
            var pursuit = Unit(NewSimulationWith(Knight(BattleDisposition.Pursuit)), 0);

            Assert.AreEqual(duel.MaxHp, pursuit.MaxHp);
            Assert.AreEqual(duel.AttackDamage, pursuit.AttackDamage);
            Assert.AreEqual(duel.AttackRange, pursuit.AttackRange);
            Assert.AreEqual(duel.MoveSpeedPerTick, pursuit.MoveSpeedPerTick);
            Assert.AreEqual(duel.AttackIntervalTicks, pursuit.AttackIntervalTicks);
            Assert.AreEqual(duel.GuardArt, pursuit.GuardArt);
            Assert.AreEqual(duel.Nimble, pursuit.Nimble);
        }

        [Test]
        public void MirrorWithDispositions_StaysSymmetric()
        {
            // 거울 판에 줄마다 같은 성향(위험 회피 · 결투 선호 · 추격 집착): 마주 선 둘은 같은 틱에 쓰러진다(판단이 등록 순서에 기대지 않는다).
            var dispositions = new[] { BattleDisposition.Evasive, BattleDisposition.Duel, BattleDisposition.Pursuit };
            var rows = new[] { 3f, 0f, -3f };
            var units = new List<BattleScenario.Unit>();
            foreach (var team in new[] { BattleTeam.Ally, BattleTeam.Enemy })
            {
                for (int i = 0; i < rows.Length; i++)
                {
                    var stats = new BattleUnitStats(338, 14, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, disposition: dispositions[i]);
                    units.Add(new BattleScenario.Unit(team, new Vector2(team == BattleTeam.Ally ? -6f : 6f, rows[i]), stats));
                }
            }

            var scenario = new BattleScenario("MirrorDispositions", Rules, units);
            var first = BattleRegressionRunner.Run(scenario, 60 * 120, Judgement);
            var second = BattleRegressionRunner.Run(scenario, 60 * 120, Judgement);

            Assert.AreEqual(first.TraceHash, second.TraceHash, "같은 입력 → 같은 기록");
            Assert.AreEqual(BattleOutcome.Draw, first.Outcome);
            var downTicks = new Dictionary<int, int>();
            foreach (var down in first.Downs)
                downTicks[down.UnitId] = down.Tick;

            for (int i = 0; i < rows.Length; i++)
                Assert.AreEqual(downTicks[i], downTicks[i + rows.Length], $"줄 {i}: 마주 선 둘이 다른 틱에 쓰러졌다");
        }

        // ── 구역 · 진형(판단 명세 2-10 · 2-11) — 명세 케이스의 꼴을 유니티 거리로 다시 세웠다(라인 고수 3.5 · 위협 4.5 · 막이 1.8 · 돕기 7.1 · 맞붙음 2.6) ──

        [Test]
        public void Case11_HoldLine_SlotAdvances_WhenNoContact()
        {
            // 나(라인 고수) 처음 자리 (−5, 0) · 적 A (0, 0) · 아무도 맞붙지 않음 → 칸 = (−5, 0) + 0.9 → (−4.1, 0) · A 와 4.1 > 3.5 → 칸으로 간다.
            var simulation = NewSimulation(Judgement);
            int knightId = simulation.AddUnit(BattleTeam.Ally, new Vector2(-5f, 0f), Knight(BattleDisposition.HoldLine));
            int enemyId = simulation.AddUnit(BattleTeam.Enemy, Vector2.zero, Dummy(100));
            var judge = new DispositionJudge(Judgement);
            var knight = Unit(simulation, knightId);

            var decision = judge.Decide(knight, simulation.Units, 1);
            Assert.AreEqual(JudgementAction.Stay, decision.Action);
            Assert.AreEqual(StayMode.Hold, decision.Stay);
            Assert.AreEqual(IntentReason.Hold, decision.Reason);
            AssertPoint(new Vector2(-4.1f, 0f), judge.StayPoint(knight, StayMode.Hold, BattleUnit.NoId, simulation.Units, 1));

            // 칸에 닿으면 칸이 또 0.9 나아가 (−3.2, 0) · A 와 3.2 ≤ 3.5 → A 를 친다.
            knight.Position = new Vector2(-4.1f, 0f);
            decision = judge.Decide(knight, simulation.Units, 1);
            Assert.AreEqual(JudgementAction.Engage, decision.Action);
            Assert.AreEqual(enemyId, decision.TargetId);
            Assert.AreEqual(IntentReason.Nearest, decision.Reason);
        }

        [Test]
        public void HoldLine_InBattle_WalksForward_ThenFights()
        {
            // 🔵 «상대를 기다리지 않는다»: 처음엔 칸으로 걸어 나가고(서 있지 않음), 칸이 적에 닿으면 친다.
            var simulation = NewSimulation(Judgement);
            int knightId = simulation.AddUnit(BattleTeam.Ally, new Vector2(-5f, 0f), Knight(BattleDisposition.HoldLine));
            int enemyId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(5f, 0f), Dummy(100000));
            var knight = Unit(simulation, knightId);

            simulation.Tick();
            AssertIntent(simulation, knightId, BattleUnit.NoId, IntentReason.Hold);
            Assert.AreEqual(StayMode.Hold, knight.StayMode);
            Assert.AreEqual(BattleUnitActivity.Moving, knight.Activity);
            Assert.Greater(knight.Position.x, -5f);

            for (int i = 0; i < 3 * TicksPerSecond; i++)
                simulation.Tick();

            Assert.AreEqual(enemyId, knight.TargetId);
            Assert.AreEqual(StayMode.None, knight.StayMode);
            Assert.Less(Unit(simulation, enemyId).Hp, 100000, "칸이 닿은 뒤에는 친다.");
        }

        [Test]
        public void Case21_HoldLine_HelpsNeighbour()
        {
            // 나 (−6, 0) · 아군 B 처음 (−6, 3) → 지금 (−1, 2) · 적 A (1, 2) — B 와 2.0 → 맞붙음 → 나아감 없음.
            // 이동량 ((0, 0) + (5, −1)) ÷ 2 = (2.5, −0.5) → 칸 (−3.5, −0.5) · A 와 5.15 > 3.5 → 구역 빔 · 5.15 ≤ 7.1 · B 와 맞붙음 → 돕기 A.
            var simulation = NewSimulation(Judgement);
            int knightId = simulation.AddUnit(BattleTeam.Ally, new Vector2(-6f, 0f), Knight(BattleDisposition.HoldLine));
            int allyId = simulation.AddUnit(BattleTeam.Ally, new Vector2(-6f, 3f), Dummy(100));
            int enemyId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(1f, 2f), Dummy(100));
            Unit(simulation, allyId).Position = new Vector2(-1f, 2f);
            var judge = new DispositionJudge(Judgement);
            var knight = Unit(simulation, knightId);

            AssertPoint(new Vector2(-3.5f, -0.5f), judge.SlotOf(knight, simulation.Units));
            var decision = judge.Decide(knight, simulation.Units, 1);
            Assert.AreEqual(JudgementAction.Engage, decision.Action);
            Assert.AreEqual(enemyId, decision.TargetId);
            Assert.AreEqual(IntentReason.Help, decision.Reason);

            // B 가 (−1, 5.5)면 A 와 4.03 > 2.6 → 아무도 맞붙지 않음 → 돕기 없음 · 칸 (−3.5, 1.25)을 A 쪽으로 0.9 → A 와 3.66 > 3.5 → 칸으로 간다.
            Unit(simulation, allyId).Position = new Vector2(-1f, 5.5f);
            decision = judge.Decide(knight, simulation.Units, 1);
            Assert.AreEqual(JudgementAction.Stay, decision.Action);
            Assert.AreEqual(StayMode.Hold, decision.Stay);
        }

        [Test]
        public void HoldLine_CountersEngagedEnemy_OutsideZone()
        {
            // 칸 둘레 밖이어도 나와 맞붙은 적은 친다(반격 — 이유 Counter).
            // 나 처음 (−6, 0) → 지금 (−6, −9) · 아군 (−6, 3) 그대로 → 이동량 (0, −4.5) → 칸 (−6, −4.5) · 적 A (−6, −11) — 칸과 6.5 > 3.5 · 나와 2.0(맞붙음).
            var simulation = NewSimulation(Judgement);
            int knightId = simulation.AddUnit(BattleTeam.Ally, new Vector2(-6f, 0f), Knight(BattleDisposition.HoldLine));
            simulation.AddUnit(BattleTeam.Ally, new Vector2(-6f, 3f), Dummy(100));
            int enemyId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(-6f, -11f), Dummy(100));
            var knight = Unit(simulation, knightId);
            knight.Position = new Vector2(-6f, -9f);

            var decision = new DispositionJudge(Judgement).Decide(knight, simulation.Units, 1);
            Assert.AreEqual(enemyId, decision.TargetId);
            Assert.AreEqual(IntentReason.Counter, decision.Reason);
        }

        [Test]
        public void Case23_Protect_NoThreat_FightsInFront()
        {
            // 나 (0, 0) · 지킬 아군 W (0, 10) HP 50% · 지난 상태 = 곁 · 적 A (0, 3.5) — W 와 6.5 / 적 B (2.7, 0) — 나와 2.7(맞붙지 않음).
            // 위협 4.5 + 막이 1.8 = 6.3 안에 적 없음 → 앞줄 · A 58.0 > B 47.8 · 가장 가까운 B 보다 allyThreat 로 앞섬 → 이유 Protect.
            var setup = ProtectSetup(new Vector2(0f, 3.5f));
            setup.Knight.GuardFront = false;

            var decision = setup.Judge.Decide(setup.Knight, setup.Simulation.Units, 1);
            Assert.AreEqual(JudgementAction.Engage, decision.Action);
            Assert.AreEqual(setup.EnemyA, decision.TargetId);
            Assert.AreEqual(IntentReason.Protect, decision.Reason);
            Assert.IsTrue(decision.GuardFront);
            Assert.AreEqual(setup.WardId, decision.WardId);
            Assert.AreEqual(58.0f, setup.Judge.Score(setup.Knight, Unit(setup.Simulation, setup.EnemyA), setup.Simulation.Units, 1), Tolerance);
            Assert.AreEqual(47.8f, setup.Judge.Score(setup.Knight, Unit(setup.Simulation, setup.EnemyB), setup.Simulation.Units, 1), Tolerance);
        }

        [Test]
        public void Case24_Protect_Hysteresis()
        {
            // A 를 W 와 5.5(4.5 < 5.5 ≤ 6.3)에: ㉠ 지난 상태 앞줄 → 앞줄 그대로 · A 를 친다 ㉡ 지난 상태 곁 → 곁 그대로 · 위협 없음 → 곁으로 간다.
            var setup = ProtectSetup(new Vector2(0f, 4.5f));

            setup.Knight.GuardFront = true;
            var front = setup.Judge.Decide(setup.Knight, setup.Simulation.Units, 1);
            Assert.AreEqual(JudgementAction.Engage, front.Action);
            Assert.AreEqual(setup.EnemyA, front.TargetId);
            Assert.AreEqual(IntentReason.Protect, front.Reason);
            Assert.IsTrue(front.GuardFront);

            setup.Knight.GuardFront = false;
            var side = setup.Judge.Decide(setup.Knight, setup.Simulation.Units, 1);
            Assert.AreEqual(JudgementAction.Stay, side.Action);
            Assert.AreEqual(StayMode.Guard, side.Stay);
            Assert.AreEqual(IntentReason.Guard, side.Reason);
            Assert.IsFalse(side.GuardFront);
            // 곁 = W 에서 W 에게 가장 가까운 적(A) 쪽으로 2.7 → (0, 7.3).
            AssertPoint(new Vector2(0f, 7.3f), setup.Judge.StayPoint(setup.Knight, StayMode.Guard, setup.WardId, setup.Simulation.Units, 1));

            // ㉢ A 가 W 와 4.0(≤ 4.5) → 어느 상태든 곁 · 위협 A 를 친다.
            Unit(setup.Simulation, setup.EnemyA).Position = new Vector2(0f, 6f);
            foreach (bool previous in new[] { true, false })
            {
                setup.Knight.GuardFront = previous;
                var threatened = setup.Judge.Decide(setup.Knight, setup.Simulation.Units, 1);
                Assert.AreEqual(setup.EnemyA, threatened.TargetId);
                Assert.AreEqual(IntentReason.Protect, threatened.Reason);
                Assert.IsFalse(threatened.GuardFront);
            }
        }

        [Test]
        public void Protect_OnGuard_CountersEngagedEnemy()
        {
            // 곁을 지키는 중에 나와 맞붙은 적(B (2, 0))은 위협이 아니어도 친다(반격 — 이유 Counter · 곁 그대로).
            var setup = ProtectSetup(new Vector2(0f, 4.5f));
            Unit(setup.Simulation, setup.EnemyB).Position = new Vector2(2f, 0f);
            setup.Knight.GuardFront = false;

            var decision = setup.Judge.Decide(setup.Knight, setup.Simulation.Units, 1);
            Assert.AreEqual(setup.EnemyB, decision.TargetId);
            Assert.AreEqual(IntentReason.Counter, decision.Reason);
            Assert.IsFalse(decision.GuardFront);
        }

        [Test]
        public void Rearguard_StaysBehindFrontAlly()
        {
            // 나 (−6, 0) · 앞 아군 F (−2, 1) · 적 A (4, 0) — 나와 10 > 4.5 → F 보다 2.7 뒤 (−4.7, 1)로 간다.
            var simulation = NewSimulation(Judgement);
            int knightId = simulation.AddUnit(BattleTeam.Ally, new Vector2(-6f, 0f), Knight(BattleDisposition.Rearguard));
            int frontId = simulation.AddUnit(BattleTeam.Ally, new Vector2(-2f, 1f), Dummy(100));
            int enemyId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(4f, 0f), Dummy(100));
            var judge = new DispositionJudge(Judgement);
            var knight = Unit(simulation, knightId);

            var decision = judge.Decide(knight, simulation.Units, 1);
            Assert.AreEqual(JudgementAction.Stay, decision.Action);
            Assert.AreEqual(StayMode.Rear, decision.Stay);
            Assert.AreEqual(IntentReason.Hold, decision.Reason);
            AssertPoint(new Vector2(-4.7f, 1f), judge.StayPoint(knight, StayMode.Rear, BattleUnit.NoId, simulation.Units, 1));

            // 적이 4.5 안에 오면 친다.
            Unit(simulation, enemyId).Position = new Vector2(-2f, 0f);
            decision = judge.Decide(knight, simulation.Units, 1);
            Assert.AreEqual(enemyId, decision.TargetId);

            // 앞에 설 아군이 쓰러지면 구역을 풀고 먼 적도 친다.
            Unit(simulation, enemyId).Position = new Vector2(4f, 0f);
            Unit(simulation, frontId).IsDown = true;
            decision = judge.Decide(knight, simulation.Units, 1);
            Assert.AreEqual(JudgementAction.Engage, decision.Action);
            Assert.AreEqual(enemyId, decision.TargetId);
        }

        [Test]
        public void MirrorWithZoneDispositions_StaysSymmetric()
        {
            // 거울 판에 줄마다 라인 고수 · 보호 우선 · 후방 유지: 마주 선 둘은 같은 틱에 쓰러진다(구역 · 진형 판단이 등록 순서에 기대지 않는다).
            var dispositions = new[] { BattleDisposition.HoldLine, BattleDisposition.Protect, BattleDisposition.Rearguard };
            var rows = new[] { 3f, 0f, -3f };
            var units = new List<BattleScenario.Unit>();
            foreach (var team in new[] { BattleTeam.Ally, BattleTeam.Enemy })
            {
                for (int i = 0; i < rows.Length; i++)
                {
                    var stats = new BattleUnitStats(338, 14, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, disposition: dispositions[i]);
                    units.Add(new BattleScenario.Unit(team, new Vector2(team == BattleTeam.Ally ? -8f : 8f, rows[i]), stats));
                }
            }

            var scenario = new BattleScenario("MirrorZoneDispositions", Rules, units);
            var first = BattleRegressionRunner.Run(scenario, 60 * 120, Judgement);
            var second = BattleRegressionRunner.Run(scenario, 60 * 120, Judgement);

            Assert.AreEqual(first.TraceHash, second.TraceHash, "같은 입력 → 같은 기록");
            Assert.AreEqual(BattleOutcome.Draw, first.Outcome);
            var downTicks = new Dictionary<int, int>();
            foreach (var down in first.Downs)
                downTicks[down.UnitId] = down.Tick;

            for (int i = 0; i < rows.Length; i++)
                Assert.AreEqual(downTicks[i], downTicks[i + rows.Length], $"줄 {i}: 마주 선 둘이 다른 틱에 쓰러졌다");
        }

        // ── 도움 ──

        private sealed class ProtectFixture
        {
            public BattleSimulation Simulation;
            public DispositionJudge Judge;
            public BattleUnit Knight;
            public int WardId;
            public int EnemyA;
            public int EnemyB;
        }

        // 보호 우선 판: 나 (0, 0) · 지킬 아군 W (0, 10) HP 50% · 적 A(자리를 받음) · 적 B (2.7, 0).
        private static ProtectFixture ProtectSetup(Vector2 enemyA)
        {
            var simulation = NewSimulation(Judgement);
            int knightId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.Protect));
            int wardId = simulation.AddUnit(BattleTeam.Ally, new Vector2(0f, 10f), Dummy(100));
            Unit(simulation, wardId).Hp = 50;
            int a = simulation.AddUnit(BattleTeam.Enemy, enemyA, Dummy(100));
            int b = simulation.AddUnit(BattleTeam.Enemy, new Vector2(2.7f, 0f), Dummy(100));
            return new ProtectFixture
            {
                Simulation = simulation,
                Judge = new DispositionJudge(Judgement),
                Knight = Unit(simulation, knightId),
                WardId = wardId,
                EnemyA = a,
                EnemyB = b,
            };
        }

        private static void AssertPoint(Vector2 expected, Vector2 actual)
        {
            Assert.AreEqual(expected.x, actual.x, 0.01f, "x");
            Assert.AreEqual(expected.y, actual.y, 0.01f, "y");
        }

        // ── 거리 두기(원거리 유닛 — KiteRules.Default: 사거리 5 이상 · 시작 3 · 멈춤 5 · 한 번 2 · 후방 유지 사거리 × 0.6 → × 0.9) ──

        [Test]
        public void Kite_RangedUnit_StepsBackFromCloseEnemy_ThenShoots()
        {
            // 적이 2 앞(< 3) → 반대 쪽으로 2(= min(한 번 2, 멈춤 5 − 2)) 물러선 뒤 쏜다. 물러서는 동안은 쏘지 않는다.
            var simulation = NewSimulation(Judgement);
            int rangedId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Ranged(BattleDisposition.None));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(100));
            var ranged = Unit(simulation, rangedId);

            for (int tick = 0; tick < 20; tick++)
                simulation.Tick();

            Assert.AreEqual(0, ranged.AttackSerial, "물러서는 동안 쏘지 않는다");
            Assert.Less(ranged.Position.x, -1f, "반대 쪽으로 물러선다");

            for (int tick = 0; tick < 40; tick++)
                simulation.Tick();

            Assert.AreEqual(-2f, ranged.Position.x, 0.06f, "한 번에 2 까지");
            Assert.AreEqual(0f, ranged.Position.y, 0.01f);
            Assert.Greater(ranged.AttackSerial, 0, "물러선 뒤 사거리 안이라 쏜다");
        }

        [Test]
        public void Kite_MeleeUnit_NeverStepsBack()
        {
            var simulation = NewSimulation(Judgement);
            int knightId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.None));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(1000));
            var knight = Unit(simulation, knightId);

            float minX = 0f;
            for (int tick = 0; tick < 60; tick++)
            {
                simulation.Tick();
                minX = Mathf.Min(minX, knight.Position.x);
            }

            Assert.GreaterOrEqual(minX, -0.01f, "사거리 2.5 는 원거리가 아니다");
            Assert.Greater(knight.AttackSerial, 0);
        }

        [Test]
        public void Kite_Rearguard_StartsAtShareOfRange()
        {
            // 적이 4.5 앞: 성향 없음은 시작 거리 3 밖이라 그대로 · 후방 유지는 사거리 9 × 0.6 = 5.4 안이라 물러선다.
            Assert.GreaterOrEqual(MinXWithEnemyAt(BattleDisposition.None, 4.5f), -0.01f);
            Assert.Less(MinXWithEnemyAt(BattleDisposition.Rearguard, 4.5f), -1.9f);
        }

        private static float MinXWithEnemyAt(BattleDisposition disposition, float enemyX)
        {
            var simulation = NewSimulation(Judgement);
            int rangedId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Ranged(disposition));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(enemyX, 0f), Dummy(1000));
            var ranged = Unit(simulation, rangedId);

            float minX = 0f;
            for (int tick = 0; tick < 40; tick++)
            {
                simulation.Tick();
                minX = Mathf.Min(minX, ranged.Position.x);
            }

            return minX;
        }

        // ── 액티브 스킬(ActiveSkillRules.Default: 첫 사용 4초 · 순번마다 0.7초) ──

        [Test]
        public void ActiveSkill_FirstUseAfterDelay_ThenEveryCooldown()
        {
            // 간격 6초 · 피해 8: 첫 사용은 240틱 뒤(휘두르는 중이면 그 뒤 첫 틱) · 다음은 360틱 뒤. 기본 공격과 따로 깎는다.
            var simulation = NewSimulation(Judgement);
            int userId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, SkillKnight());
            int dummyId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(10000));

            var skillTicks = new List<int>();
            for (int tick = 0; tick < 700; tick++)
            {
                simulation.Tick();
                for (int i = 0; i < simulation.EventCount; i++)
                {
                    var battleEvent = simulation.GetEvent(i);
                    if (battleEvent.Kind != BattleEventKind.Skill)
                        continue;

                    Assert.AreEqual(userId, battleEvent.SourceId);
                    Assert.AreEqual(dummyId, battleEvent.TargetId);
                    Assert.AreEqual(8, battleEvent.Value);
                    skillTicks.Add(battleEvent.Tick);
                }
            }

            Assert.AreEqual(2, skillTicks.Count, "700틱 안에 두 번");
            Assert.That(skillTicks[0], Is.InRange(240, 255), "첫 사용 4초 뒤(휘두르는 중이면 끝난 뒤)");
            Assert.That(skillTicks[1] - skillTicks[0], Is.InRange(360, 375), "간격 6초");
        }

        [Test]
        public void ActiveSkill_TeamSlotsStaggerFirstUse_NoSkillWithoutJudgement()
        {
            // 같은 편 둘째 스킬 유닛은 0.7초(42틱) 늦게 · 스킬 없는 유닛은 순번에 들지 않는다 · 적 편은 따로 센다.
            var simulation = NewSimulation(Judgement);
            int first = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, SkillKnight());
            simulation.AddUnit(BattleTeam.Ally, new Vector2(0f, 3f), Knight(BattleDisposition.None));
            int second = simulation.AddUnit(BattleTeam.Ally, new Vector2(0f, -3f), SkillKnight());
            int enemy = simulation.AddUnit(BattleTeam.Enemy, new Vector2(5f, 0f), SkillKnight());

            Assert.AreEqual(240, Unit(simulation, first).NextSkillTick);
            Assert.AreEqual(282, Unit(simulation, second).NextSkillTick);
            Assert.AreEqual(240, Unit(simulation, enemy).NextSkillTick);

            // 판단 규칙이 없는 판(옛 규칙)은 스킬을 쓰지 않는다.
            var oldRules = NewSimulation(null);
            oldRules.AddUnit(BattleTeam.Ally, Vector2.zero, SkillKnight());
            oldRules.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(10000));
            for (int tick = 0; tick < 400; tick++)
            {
                oldRules.Tick();
                Assert.IsFalse(HasEvent(oldRules, BattleEventKind.Skill, 0));
            }
        }

        // ── 밀어내기 · 궁극기 · 호응 ──

        [Test]
        public void Skill_Knockback_PushesTargetAwayOverShortTime()
        {
            // 방패 치기 1.2: 맞은 허수아비가 쓴 유닛의 반대쪽으로 0.2초(12틱)에 걸쳐 1.2 밀린다.
            var simulation = NewSimulation(Judgement);
            simulation.AddUnit(BattleTeam.Ally, Vector2.zero,
                new BattleUnitStats(100, 10, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, skillCooldownSec: 6f, skillDamage: 8, skillKnockback: 1.2f));
            int dummyId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(10000));

            int skillTick = -1;
            for (int tick = 0; tick < 300 && skillTick < 0; tick++)
            {
                simulation.Tick();
                if (HasEvent(simulation, BattleEventKind.Skill, 0))
                    skillTick = simulation.CurrentTick;
            }

            Assert.Greater(skillTick, 0, "스킬을 썼다");
            float before = Unit(simulation, dummyId).Position.x;
            for (int tick = 0; tick < 15; tick++)
                simulation.Tick();

            Assert.AreEqual(before + 1.2f, Unit(simulation, dummyId).Position.x, 0.01f, "1.2 밀림");
        }

        [Test]
        public void Ultimate_Smash_TelegraphsLeapsAndHitsAroundAim()
        {
            // 첫 사용 0 · 예고 60틱(뒤 30틱은 뛰어듦) · 반지름 4 · 피해 30 · 밀림 3.
            var simulation = NewSimulation(UltJudgement());
            int caster = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Smasher());
            int aimed = simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 0f), Dummy(1000));
            int inside = simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 3f), Dummy(1000));
            int outside = simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 6f), Dummy(1000));

            simulation.Tick();
            var start = FindEvent(simulation, BattleEventKind.UltStart, caster);
            Assert.AreEqual(aimed, start.TargetId, "가장 가까운 지금 표적");
            Assert.AreEqual(60, start.Value, "예고 60틱");
            AssertPoint(new Vector2(8f, 0f), start.Position);

            Vector2 standAt = Unit(simulation, caster).Position;
            for (int tick = 0; tick < 29; tick++)
                simulation.Tick();
            AssertPoint(standAt, Unit(simulation, caster).Position);   // 예고 앞쪽은 제자리

            var hits = new Dictionary<int, int>();
            int fireTick = -1;
            for (int tick = 0; tick < 40 && fireTick < 0; tick++)
            {
                simulation.Tick();
                for (int i = 0; i < simulation.EventCount; i++)
                {
                    var battleEvent = simulation.GetEvent(i);
                    if (battleEvent.Kind == BattleEventKind.UltFire)
                    {
                        fireTick = battleEvent.Tick;
                        Assert.AreEqual(2, battleEvent.Value, "둘레 안 둘");
                    }
                    else if (battleEvent.Kind == BattleEventKind.UltHit)
                        hits[battleEvent.TargetId] = battleEvent.Value;
                }
            }

            Assert.AreEqual(61, fireTick, "시작 틱 + 60");
            Assert.AreEqual(30, hits[aimed]);
            Assert.AreEqual(30, hits[inside]);
            Assert.IsFalse(hits.ContainsKey(outside), "둘레 밖은 맞지 않는다");
            Assert.That(Unit(simulation, caster).Position.x, Is.InRange(6.5f, 7.6f), "조준점 바로 앞에 내려앉았다");

            for (int tick = 0; tick < 20; tick++)
                simulation.Tick();
            Assert.AreEqual(6f, Unit(simulation, inside).Position.y, 0.05f, "조준점에서 바깥으로 3 밀림");
            Assert.LessOrEqual(Unit(simulation, aimed).Hp, 1000 - 30, "내려앉은 뒤엔 기본 공격도 이어진다");
        }

        [Test]
        public void Ultimate_Charge_HitsPathOnce_EndImpact_ThenRecovers()
        {
            // 돌진: 길 반폭 1.5 · 피해 26 · 끝 둘레 3.5 · 피해 12. 표적은 길에서 한 번 + 끝 둘레에서 한 번.
            var simulation = NewSimulation(UltJudgement());
            int caster = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Charger());
            int aimed = simulation.AddUnit(BattleTeam.Enemy, new Vector2(6f, 0f), Dummy(1000));
            int side = simulation.AddUnit(BattleTeam.Enemy, new Vector2(6f, 2.5f), Dummy(1000));

            var damageByTarget = new Dictionary<int, List<int>>();
            int fireTick = -1;
            for (int tick = 0; tick < 120; tick++)
            {
                simulation.Tick();
                for (int i = 0; i < simulation.EventCount; i++)
                {
                    var battleEvent = simulation.GetEvent(i);
                    if (battleEvent.Kind == BattleEventKind.UltFire && battleEvent.SourceId == caster)
                    {
                        fireTick = battleEvent.Tick;
                        Assert.AreEqual(0, battleEvent.Value);
                    }
                    else if (battleEvent.Kind == BattleEventKind.UltHit && battleEvent.SourceId == caster)
                    {
                        if (!damageByTarget.TryGetValue(battleEvent.TargetId, out var list))
                            damageByTarget[battleEvent.TargetId] = list = new List<int>();
                        list.Add(battleEvent.Value);
                    }
                }
            }

            Assert.AreEqual(61, fireTick);
            CollectionAssert.AreEqual(new[] { 26, 12 }, damageByTarget[aimed], "길 한 번 · 끝 둘레 한 번");
            CollectionAssert.AreEqual(new[] { 12 }, damageByTarget[side], "길 밖 · 끝 둘레 안");
            Assert.Greater(Unit(simulation, caster).Position.x, 4.5f, "조준점까지 달렸다");
        }

        [Test]
        public void Ultimate_Blast_StaysAndHitsAroundAim()
        {
            var simulation = NewSimulation(UltJudgement());
            int caster = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Blaster());
            int aimed = simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 0f), Dummy(1000));
            int inside = simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 4f), Dummy(1000));
            int outside = simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 6f), Dummy(1000));

            var hits = new List<int>();
            int fireTick = -1;
            Vector2 standAt = Vector2.zero;
            for (int tick = 0; tick < 61; tick++)
            {
                simulation.Tick();
                if (tick == 0)
                    standAt = Unit(simulation, caster).Position;
                for (int i = 0; i < simulation.EventCount; i++)
                {
                    var battleEvent = simulation.GetEvent(i);
                    if (battleEvent.Kind == BattleEventKind.UltFire)
                    {
                        fireTick = battleEvent.Tick;
                        Assert.AreEqual(2, battleEvent.Value);
                    }
                    else if (battleEvent.Kind == BattleEventKind.UltHit)
                        hits.Add(battleEvent.TargetId);
                }
            }

            Assert.AreEqual(61, fireTick);
            CollectionAssert.AreEqual(new[] { aimed, inside }, hits, "둘레 안만 · 번호 순");
            Assert.AreEqual(1000, Unit(simulation, outside).Hp);
            AssertPoint(standAt, Unit(simulation, caster).Position);   // 뛰어들지 않는다
        }

        [Test]
        public void Ultimate_BrokenByHeavyAttack_StaggersAndRechargesCooldown()
        {
            // 예고 2초(120틱) · 끊긴 뒤 굳음 0.5초(30틱) · 쿨 5초. 적의 강공격이 예고 중에 맞는다.
            BattleSimulation Run(float breakStaggerSec, out int brokenTick, out int fireCount)
            {
                var simulation = NewSimulation(BreakJudgement(breakStaggerSec));
                simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Blaster());
                simulation.AddUnit(BattleTeam.Enemy, new Vector2(3f, 0f),
                    new BattleUnitStats(1000, 5, 3.5f, 0f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, heavyAttackCooldownSec: 0.1f));
                brokenTick = -1;
                fireCount = 0;
                for (int tick = 0; tick < 200; tick++)
                {
                    simulation.Tick();
                    if (HasEvent(simulation, BattleEventKind.UltFire, 0))
                        fireCount++;
                    if (!HasEvent(simulation, BattleEventKind.UltBroken, 1))
                        continue;

                    Assert.AreEqual(-1, brokenTick, "한 번만 끊긴다");
                    brokenTick = simulation.CurrentTick;
                    var broken = FindEvent(simulation, BattleEventKind.UltBroken, 1);
                    Assert.AreEqual(0, broken.TargetId);
                    Assert.AreEqual(30, broken.Value, "굳음 30틱");
                    Assert.IsTrue(HasEvent(simulation, BattleEventKind.Hit, 1), "강공격이 맞은 틱");
                    Assert.IsFalse(Unit(simulation, 0).IsUltTelegraphing);
                    Assert.IsTrue(Unit(simulation, 0).IsStaggered(brokenTick + 30));
                    Assert.IsFalse(Unit(simulation, 0).IsStaggered(brokenTick + 31));
                    Assert.AreEqual(brokenTick + 300, Unit(simulation, 0).NextUltTick, "쿨은 쓴 것과 같게 다시 찬다");
                }

                return simulation;
            }

            Run(0.5f, out int tickBroken, out int fired);
            Assert.Greater(tickBroken, 0, "끊겼다");
            Assert.AreEqual(0, fired, "끊긴 궁극기는 터지지 않는다");

            // 굳음 0 = 끊을 수 없다(옛 규칙 그대로).
            Run(0f, out int neverBroken, out int firedWithoutBreak);
            Assert.AreEqual(-1, neverBroken);
            Assert.AreEqual(1, firedWithoutBreak);
        }

        [Test]
        public void Ultimate_BrokenByUltimate_ButNotByBasicSkillOrSameTickFire()
        {
            // 늦게 예고를 시작한 적이 먼저 터진 궁극기에 맞아 끊긴다.
            var late = NewSimulation(BreakJudgement(0.5f));
            late.AddUnit(BattleTeam.Ally, Vector2.zero, Blaster());
            late.AddUnit(BattleTeam.Enemy, new Vector2(8f, 0f), Blaster());
            Unit(late, 1).NextUltTick = 60;
            bool wasBroken = false;
            for (int tick = 0; tick < 200; tick++)
            {
                late.Tick();
                Assert.IsFalse(HasEvent(late, BattleEventKind.UltFire, 1), "끊겨서 터지지 않는다");
                wasBroken |= HasEvent(late, BattleEventKind.UltBroken, 0);
            }

            Assert.IsTrue(wasBroken);

            // 같은 틱에 터지는 둘은 서로 끊지 못한다. 그때까지 오간 기본 공격 · 액티브 스킬도 끊지 못한다.
            var both = NewSimulation(BreakJudgement(0.5f));
            both.AddUnit(BattleTeam.Ally, Vector2.zero, Blaster());
            both.AddUnit(BattleTeam.Enemy, new Vector2(8f, 0f), Blaster());
            both.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f),
                new BattleUnitStats(1000, 1, 2.5f, 0f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, skillCooldownSec: 0.5f, skillDamage: 1));
            int fires = 0;
            for (int tick = 0; tick < 121; tick++)
            {
                both.Tick();
                Assert.IsFalse(HasEvent(both, BattleEventKind.UltBroken, 0) || HasEvent(both, BattleEventKind.UltBroken, 1) ||
                               HasEvent(both, BattleEventKind.UltBroken, 2));
                fires += (HasEvent(both, BattleEventKind.UltFire, 0) ? 1 : 0) + (HasEvent(both, BattleEventKind.UltFire, 1) ? 1 : 0);
            }

            Assert.AreEqual(2, fires);
            Assert.Less(Unit(both, 0).Hp, 1000 - 24, "기본 공격 · 액티브도 맞았다");
        }

        // ── 궁극기 예고에서 비켜서기(위협 점수 한 장 3-1 · 4절) ──

        [TestCase(18, false, false, true)]    // 15 이상 = 옆 동료를 노린 것도
        [TestCase(15, false, false, true)]
        [TestCase(14, false, false, false)]   // 5~14 = 나를 노렸거나 곧 터질 때
        [TestCase(14, true, false, true)]
        [TestCase(5, false, true, true)]
        [TestCase(4, true, false, false)]     // 4 이하 = 둘 다일 때만
        [TestCase(4, false, true, false)]
        [TestCase(1, true, true, true)]
        public void Judgment_DecidesWhichThreatCounts(int judgment, bool isAimedAtMe, bool isConcrete, bool expected)
        {
            Assert.AreEqual(expected, MentalMath.CountsThreat(judgment, isAimedAtMe, isConcrete));
        }

        [TestCase(18, true, false)]
        [TestCase(4, true, true)]
        [TestCase(18, false, true)]   // 규칙을 주지 않으면 넣기 전과 같다
        public void UltimateDodge_Bystander_StepsOutOnlyWithHighJudgment(int judgment, bool isEnabled, bool isHit)
        {
            // 예고 2초 · 반지름 4.5. 가장자리에서 1 안쪽에서 싸우던 기사: 몸이 다 빠져나오게 1.2 밖(5.7)까지 나간다.
            var simulation = NewSimulation(UltJudgement(dodge: isEnabled ? UltimateDodgeRules.Default : UltimateDodgeRules.Off, telegraphSec: 2f));
            int caster = simulation.AddUnit(BattleTeam.Enemy, Vector2.zero, Blaster());
            int aimed = simulation.AddUnit(BattleTeam.Ally, new Vector2(8f, 0f), Dummy(1000));
            int bystander = simulation.AddUnit(BattleTeam.Ally, new Vector2(8f, 3.5f), Fighter(judgment));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 5f), Dummy(100000));

            simulation.Tick();
            Assert.AreEqual(aimed, FindEvent(simulation, BattleEventKind.UltStart, caster).TargetId);

            var unit = Unit(simulation, bystander);
            int serialWhenOut = -1;
            while (!HasEvent(simulation, BattleEventKind.UltFire, caster))
            {
                int serial = unit.AttackSerial;
                simulation.Tick();
                Assert.Less(simulation.CurrentTick, 200);
                if (unit.IsEscapingUltimate)
                    Assert.AreEqual(serial, unit.AttackSerial, "나가는 동안은 새로 휘두르지 않는다");
                else if (unit.IsDodgingUltimate && serialWhenOut < 0)
                    serialWhenOut = serial;
            }

            Assert.Less(Unit(simulation, aimed).Hp, 1000, "노린 허수아비는 맞는다");
            Assert.AreEqual(isHit, unit.Hp < unit.MaxHp);
            AssertPoint(new Vector2(8f, isHit ? 3.5f : 5.7f), unit.Position);
            Assert.AreEqual(!isHit, HasEvent(simulation, BattleEventKind.UltDodged, bystander), "맞지 않은 기사만 비켜섰다고 알린다");
            if (!isHit)
                Assert.Greater(unit.AttackSerial, serialWhenOut, "밖에 나온 뒤에는 터지기 전이라도 하던 싸움을 잇는다");

            simulation.Tick();
            Assert.IsFalse(unit.IsDodgingUltimate, "끝난 궁극기는 잊는다");
        }

        [Test]
        public void UltimateDodge_HitByWidenedCombo_IsNotReportedAsDodged()
        {
            // 원(4.5) 밖 5.7 까지 나갔어도 넓히기 호응(×1.5 = 6.75)에 맞으면 비켜선 것이 아니다.
            var simulation = NewSimulation(UltJudgement(ComboRules.Default, UltimateDodgeRules.Default, telegraphSec: 2f));
            int caster = simulation.AddUnit(BattleTeam.Enemy, Vector2.zero, Blaster());
            int partner = simulation.AddUnit(BattleTeam.Enemy, new Vector2(0f, 1f), Dummy(1000));
            simulation.AddUnit(BattleTeam.Ally, new Vector2(8f, 0f), Dummy(1000));
            var unit = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, new Vector2(8f, 3.5f), Fighter(20)));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 5f), Dummy(100000));
            simulation.AddBond(caster, partner, specialFromId: caster, specialWidens: true);

            while (!HasEvent(simulation, BattleEventKind.UltFire, caster))
            {
                simulation.Tick();
                Assert.Less(simulation.CurrentTick, 200);
            }

            Assert.IsTrue(unit.IsDodgingUltimate);
            Assert.Less(unit.Hp, unit.MaxHp);
            Assert.IsFalse(HasEvent(simulation, BattleEventKind.UltDodged, unit.Id));
        }

        [Test]
        public void UltimateDodge_CannotWalkOutInTime_KeepsFighting()
        {
            // 한가운데라 4.875 를 나가야 하는데 예고는 1초뿐이다 → 헛걸음하지 않고 그대로 싸운다.
            var simulation = NewSimulation(UltJudgement(dodge: UltimateDodgeRules.Default));
            int caster = simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 0f), Blaster());
            var unit = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Fighter(20)));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(0f, 1f), Dummy(100000));

            for (int tick = 0; tick < 61; tick++)
            {
                simulation.Tick();
                Assert.IsFalse(unit.IsDodgingUltimate);
            }

            Assert.IsTrue(HasEvent(simulation, BattleEventKind.UltFire, caster));
            AssertPoint(Vector2.zero, unit.Position);
            Assert.Less(unit.Hp, unit.MaxHp);
        }

        [TestCase(BattleTeam.Ally, -5.7f)]
        [TestCase(BattleTeam.Enemy, 5.7f)]
        public void UltimateDodge_AimedAtCenter_StepsBackToOwnSide(BattleTeam team, float expectedX)
        {
            // 예고 2초면 한가운데에서도 나간다. 쪽을 가릴 수 없으니 자기 진영 쪽(두 편이 거울).
            var enemyTeam = team == BattleTeam.Ally ? BattleTeam.Enemy : BattleTeam.Ally;
            var simulation = NewSimulation(BreakJudgement(0f, dodge: UltimateDodgeRules.Default));
            var unit = Unit(simulation, simulation.AddUnit(team, Vector2.zero, Fighter(20)));
            int caster = simulation.AddUnit(enemyTeam, new Vector2(-2f * expectedX, 0f), Blaster());
            simulation.AddUnit(enemyTeam, new Vector2(0f, 1f), Dummy(100000));

            float farthest = 0f;
            for (int tick = 0; tick < 121; tick++)
            {
                simulation.Tick();
                farthest = Mathf.Max(farthest, Mathf.Abs(unit.Position.x));
                Assert.GreaterOrEqual(unit.Position.x * expectedX, 0f, "자기 진영 쪽으로만");
            }

            Assert.IsTrue(HasEvent(simulation, BattleEventKind.UltFire, caster));
            Assert.AreEqual(5.7f, farthest, 0.01f);
            Assert.AreEqual(unit.MaxHp, unit.Hp);
        }

        [Test]
        public void UltimateDodge_Charge_StepsAside_AndStaysOutUntilChargeEnds()
        {
            // 돌진의 끝 둘레 3.5 를 벗어나 위로 비켜선 뒤, 싸우던 상대가 범위 안에 있어도 돌진이 끝나기 전에는 돌아가지 않는다.
            var simulation = NewSimulation(BreakJudgement(0f, dodge: UltimateDodgeRules.Default));
            int caster = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Charger());
            var unit = Unit(simulation, simulation.AddUnit(BattleTeam.Enemy, new Vector2(6f, 0f), Fighter(20)));
            simulation.AddUnit(BattleTeam.Ally, new Vector2(6f, 1f), Dummy(100000));

            bool wasOut = false;
            bool wasCharging = false;
            int dodgedCount = 0;
            int endTick = -1;
            for (int tick = 0; tick < 200 && endTick < 0; tick++)
            {
                simulation.Tick();
                dodgedCount += HasEvent(simulation, BattleEventKind.UltDodged, unit.Id) ? 1 : 0;
                Assert.IsFalse(HasEvent(simulation, BattleEventKind.UltHit, caster), "길에서도 끝에서도 맞지 않는다");
                wasCharging |= HasEvent(simulation, BattleEventKind.UltFire, caster);
                if (wasOut && !unit.IsDodgingUltimate)
                    endTick = simulation.CurrentTick;

                wasOut |= unit.IsDodgingUltimate && !unit.IsEscapingUltimate && unit.Position.y > 3.5f;
                if (wasOut && endTick < 0)
                    Assert.Greater(unit.Position.y, 3.5f, "끝날 때까지 다시 들어가지 않는다");
            }

            Assert.IsTrue(wasCharging);
            Assert.AreEqual(1, dodgedCount, "비켜섬은 돌진이 끝날 때 한 번만 알린다");
            Assert.Greater(endTick, 121, "예고가 끝나도 돌진이 끝날 때까지");
            for (int tick = 0; tick < 30; tick++)
                simulation.Tick();
            Assert.Less(unit.Position.y, 3.5f, "끝나면 싸우던 상대에게 돌아간다");
        }

        [Test]
        public void Ultimate_AoeDisposition_WaitsForClusterThenGivesUpWaiting()
        {
            // 둘 이상 모일 때까지 기다리고(최대 2초), 다른 성향은 바로 쓴다.
            int StartTick(BattleDisposition disposition, Vector2 second)
            {
                var simulation = NewSimulation(BreakJudgement(0f, clusterMinTargets: 2, clusterWaitSec: 2f));
                simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Blaster().WithDisposition(disposition));
                simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 0f), Dummy(100000));
                simulation.AddUnit(BattleTeam.Enemy, second, Dummy(100000));
                for (int tick = 0; tick < 300; tick++)
                {
                    simulation.Tick();
                    if (HasEvent(simulation, BattleEventKind.UltStart, 0))
                        return simulation.CurrentTick;
                }

                return -1;
            }

            Assert.AreEqual(1, StartTick(BattleDisposition.Aoe, new Vector2(8f, 3f)), "이미 모여 있으면 바로");
            Assert.AreEqual(120, StartTick(BattleDisposition.Aoe, new Vector2(8f, 9f)), "흩어져 있으면 2초 기다렸다가 쓴다");
            Assert.AreEqual(1, StartTick(BattleDisposition.Duel, new Vector2(8f, 9f)), "다른 성향은 기다리지 않는다");
        }

        [Test]
        public void Combo_SpecialWidenFirst_ThenFollow_OnlyNearBondedAllies()
        {
            var simulation = NewSimulation(UltJudgement(ComboRules.Default));
            int caster = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Smasher());
            int aimed = simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 0f), Dummy(1000));
            int wideOnly = simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 5f), Dummy(1000));   // 반지름 4 밖 · 넓힌 6 안
            int widener = simulation.AddUnit(BattleTeam.Ally, new Vector2(5f, 2f), Dummy(100));
            int follower = simulation.AddUnit(BattleTeam.Ally, new Vector2(5f, -2f), Dummy(100));
            int farAway = simulation.AddUnit(BattleTeam.Ally, new Vector2(-20f, 0f), Dummy(100));
            simulation.AddUnit(BattleTeam.Ally, new Vector2(5f, 3f), Dummy(100));   // 짝 없음
            simulation.AddBond(caster, follower);
            simulation.AddBond(caster, widener, 0f, caster, true);
            simulation.AddBond(caster, farAway);

            var order = new List<int>();
            var actions = new List<int>();
            var hits = new List<(int source, int target, int value)>();
            for (int tick = 0; tick < 70; tick++)
            {
                simulation.Tick();
                for (int i = 0; i < simulation.EventCount; i++)
                {
                    var battleEvent = simulation.GetEvent(i);
                    if (battleEvent.Kind == BattleEventKind.Combo)
                    {
                        Assert.AreEqual(caster, battleEvent.TargetId);
                        order.Add(battleEvent.SourceId);
                        actions.Add(battleEvent.Value);
                    }
                    else if (battleEvent.Kind == BattleEventKind.UltHit)
                        hits.Add((battleEvent.SourceId, battleEvent.TargetId, battleEvent.Value));
                }
            }

            CollectionAssert.AreEqual(new[] { widener, follower }, order, "특화 먼저 · 멀거나 짝 없으면 호응 없음");
            CollectionAssert.AreEqual(new[] { (int)ComboAction.Widen, (int)ComboAction.Follow }, actions);
            Assert.IsTrue(hits.Contains((caster, wideOnly, 30)), "넓힌 범위");
            Assert.IsTrue(hits.Contains((follower, aimed, 15)), "따라 찍기 0.5배");
            Assert.IsFalse(hits.Exists(h => h.source == follower && h.target == wideOnly), "따라 찍기는 원래 반지름");
            Assert.IsFalse(hits.Exists(h => h.source == widener), "넓히기 기사는 치지 않는다");

            // 호응을 끄면 넓히지도 따라 찍지도 않는다.
            var off = NewSimulation(UltJudgement(ComboRules.Off));
            off.AddUnit(BattleTeam.Ally, Vector2.zero, Smasher());
            off.AddUnit(BattleTeam.Enemy, new Vector2(8f, 0f), Dummy(1000));
            int offWide = off.AddUnit(BattleTeam.Enemy, new Vector2(8f, 5f), Dummy(1000));
            int offWidener = off.AddUnit(BattleTeam.Ally, new Vector2(5f, 2f), Dummy(100));
            off.AddBond(0, offWidener, 0f, 0, true);
            for (int tick = 0; tick < 70; tick++)
            {
                off.Tick();
                Assert.IsFalse(HasEvent(off, BattleEventKind.Combo, offWidener));
            }

            Assert.AreEqual(1000, Unit(off, offWide).Hp);
        }

        [Test]
        public void Ultimate_SavesActiveOnlyWhenUltimateIsAboutToBeUsed()
        {
            var stats = new BattleUnitStats(100, 10, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, skillCooldownSec: 6f, skillDamage: 8,
                ultimate: new UltimateSpec(UltimateKind.Smash, 30, 4f, 3f));

            // ① 궁극기가 곧 풀리고(5초 · 아낌 문턱 1.5초) 쓸 상대(뒤쪽 8칸)가 있으면, 4초에 준비된 액티브를 궁극기를 쓸 때까지 아낀다.
            var lateUlt = new JudgementRules(TargetScoreRules.Default, 3.5f, 3, 3.5f, 0.1f, RetreatRules.Default,
                JudgementRules.DefaultTilts, JudgementRules.DefaultRetreatHp, ZoneRules.Default,
                ultimate: new UltimateRules(true, 5f, 1f, 0.5f, 5f, 2.5f, 15f, 30f, 0.25f, 0.2f, 1.5f), combo: ComboRules.Off);
            var saving = NewSimulation(lateUlt);
            saving.AddUnit(BattleTeam.Ally, Vector2.zero, stats);
            saving.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(10000));
            saving.AddUnit(BattleTeam.Enemy, new Vector2(-8f, 0f), Dummy(10000));
            bool sawSaving = false;
            int ultStartTick = -1;
            for (int tick = 0; tick < 400 && ultStartTick < 0; tick++)
            {
                saving.Tick();
                Assert.IsFalse(HasEvent(saving, BattleEventKind.Skill, 0), "궁극기 전에는 아낀다");
                sawSaving |= Unit(saving, 0).IsSavingSkill;
                if (HasEvent(saving, BattleEventKind.UltStart, 0))
                    ultStartTick = saving.CurrentTick;
            }

            Assert.Greater(ultStartTick, 0, "궁극기를 쓴다");
            Assert.IsTrue(sawSaving, "아끼는 중이 보인다");

            // 같은 자리 · 궁극기 규칙을 끄면 4초에 바로 쓴다(①이 아낀 것이 맞다는 대조).
            var noUlt = NewSimulation(new JudgementRules(TargetScoreRules.Default, 3.5f, 3, 3.5f, 0.1f, RetreatRules.Default,
                JudgementRules.DefaultTilts, JudgementRules.DefaultRetreatHp, ZoneRules.Default, ultimate: UltimateRules.Off));
            noUlt.AddUnit(BattleTeam.Ally, Vector2.zero, stats);
            noUlt.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(10000));
            noUlt.AddUnit(BattleTeam.Enemy, new Vector2(-8f, 0f), Dummy(10000));
            int skillTick = -1;
            for (int tick = 0; tick < 400 && skillTick < 0; tick++)
            {
                noUlt.Tick();
                if (HasEvent(noUlt, BattleEventKind.Skill, 0))
                    skillTick = noUlt.CurrentTick;
            }

            Assert.Greater(skillTick, 0);
            Assert.Less(skillTick, ultStartTick, "아끼지 않으면 궁극기보다 먼저 쓴다");

            // ② 궁극기가 풀렸어도 쓸 상대가 없으면(붙은 표적은 최소 거리 2.5 안) 끝없이 아끼지 않고 액티브를 쓴다.
            var noTarget = NewSimulation(UltJudgement());
            noTarget.AddUnit(BattleTeam.Ally, Vector2.zero, stats);
            noTarget.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(10000));
            bool usedSkill = false;
            for (int tick = 0; tick < 400; tick++)
            {
                noTarget.Tick();
                usedSkill |= HasEvent(noTarget, BattleEventKind.Skill, 0);
                Assert.IsFalse(HasEvent(noTarget, BattleEventKind.UltStart, 0), "붙은 표적엔 쓰지 않는다");
                Assert.IsFalse(Unit(noTarget, 0).IsSavingSkill);
            }

            Assert.IsTrue(usedSkill);

            // 판단 규칙이 없는 판(옛 규칙)은 궁극기를 쓰지 않는다.
            var oldRules = NewSimulation(null);
            oldRules.AddUnit(BattleTeam.Ally, Vector2.zero, Smasher());
            oldRules.AddUnit(BattleTeam.Enemy, new Vector2(8f, 0f), Dummy(1000));
            for (int tick = 0; tick < 400; tick++)
            {
                oldRules.Tick();
                Assert.IsFalse(HasEvent(oldRules, BattleEventKind.UltStart, 0));
            }
        }

        [Test]
        public void SavingMark_BridgesSwings_AndEndsWithTheUltimate()
        {
            // 위 아낌 시험 ①과 같은 자리: 4초에 액티브가 준비되고 5초의 궁극기를 위해 아낀다 — 그 사이 기본 공격을 휘두른다.
            var stats = new BattleUnitStats(100, 10, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, skillCooldownSec: 6f, skillDamage: 8,
                ultimate: new UltimateSpec(UltimateKind.Smash, 30, 4f, 3f));
            var simulation = NewSimulation(new JudgementRules(TargetScoreRules.Default, 3.5f, 3, 3.5f, 0.1f, RetreatRules.Default,
                JudgementRules.DefaultTilts, JudgementRules.DefaultRetreatHp, ZoneRules.Default,
                ultimate: new UltimateRules(true, 5f, 1f, 0.5f, 5f, 2.5f, 15f, 30f, 0.25f, 0.2f, 1.5f), combo: ComboRules.Off));
            simulation.AddUnit(BattleTeam.Ally, Vector2.zero, stats);
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(10000));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(-8f, 0f), Dummy(10000));

            const int appearTicks = 12;
            const int holdTicks = 48;
            var state = new SavingMarkState();
            int rawSwitches = 0, shownSwitches = 0;
            bool wasSaving = false, wasShown = false;
            for (int tick = 0; tick < 400 && !HasEvent(simulation, BattleEventKind.UltStart, 0); tick++)
            {
                simulation.Tick();
                bool isSaving = Unit(simulation, 0).IsSavingSkill;
                bool isShown = state.Advance(Unit(simulation, 0), simulation.CurrentTick, appearTicks, holdTicks);
                rawSwitches += isSaving != wasSaving ? 1 : 0;
                shownSwitches += isShown != wasShown ? 1 : 0;
                wasSaving = isSaving;
                wasShown = isShown;
            }

            Assert.IsTrue(HasEvent(simulation, BattleEventKind.UltStart, 0), "궁극기를 쓴다");
            Assert.Greater(rawSwitches, 2, "시뮬의 값은 휘두를 때마다 꺼졌다 켜진다");
            Assert.AreEqual(2, shownSwitches, "표식은 한 번 켜졌다가 궁극기를 시작할 때 한 번 꺼진다");
            Assert.IsFalse(wasShown);
        }

        [Test]
        public void DangerPair_LinksWeakestAllyToNearestThreat_OrNothing()
        {
            var simulation = DangerField();
            var pair = new DangerPair();
            for (int enemyId = 2; enemyId < 5; enemyId++)
                Unit(simulation, enemyId).TargetId = 1;
            pair.Advance(simulation.Units, 0, 30);
            Assert.IsFalse(pair.Exists, "아무도 다치지 않았다");

            // 체력은 몫으로 견준다: #0 50/100 · #1 90/200 → #1. 노리는 적 셋 가운데 가장 가까운 #2.
            Unit(simulation, 0).Hp = 50;
            Unit(simulation, 1).Hp = 90;
            AssertPair(1, 2, pair, simulation, 1);

            Unit(simulation, 2).IsRetreating = true;
            AssertPair(1, 3, pair, simulation, 2);

            // 가장 약한 기사를 아무도 노리지 않으면 없다 — 다른 기사가 쫓기고 있어도.
            for (int enemyId = 2; enemyId < 5; enemyId++)
                Unit(simulation, enemyId).TargetId = 0;
            AssertPair(BattleUnit.NoId, BattleUnit.NoId, pair, simulation, 3);
        }

        [Test]
        public void DangerPair_DoesNotFlicker_ButDropsWhatIsNoLongerTrue()
        {
            var simulation = DangerField();
            var pair = new DangerPair();
            Unit(simulation, 1).Hp = 90;
            Unit(simulation, 2).TargetId = 0;
            Unit(simulation, 3).TargetId = 1;
            Unit(simulation, 4).TargetId = 1;
            AssertPair(1, 3, pair, simulation, 100);

            Unit(simulation, 4).Position = Unit(simulation, 1).Position;
            AssertPair(1, 3, pair, simulation, 200, "다른 적이 더 가까이 와도 노리던 적 그대로");
            Unit(simulation, 3).TargetId = 0;
            AssertPair(1, 4, pair, simulation, 201, "노리기를 그치면 바로 다음 적");

            Unit(simulation, 0).Hp = 10;
            AssertPair(1, 4, pair, simulation, 230, "막 띄운 쌍은 잠깐 지킨다");
            AssertPair(0, 2, pair, simulation, 231, "그 뒤에는 더 약한 기사로");

            Unit(simulation, 0).IsDown = true;
            AssertPair(1, 4, pair, simulation, 232, "쓰러지면 기다리지 않는다");

            // 다시 하기: 틱이 처음으로 돌아가고 모두 가득 찬 체력이다.
            Unit(simulation, 0).IsDown = false;
            Unit(simulation, 0).Hp = 100;
            Unit(simulation, 1).Hp = 200;
            AssertPair(BattleUnit.NoId, BattleUnit.NoId, pair, simulation, 1);
        }

        [Test]
        public void SkillSlotState_ChargesThenReadyThenCastingThenEmptyAgain()
        {
            var stats = new BattleUnitStats(100, 10, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, skillCooldownSec: 6f, skillDamage: 8,
                ultimate: new UltimateSpec(UltimateKind.Smash, 30, 4f, 3f));
            var simulation = NewSimulation(Judgement);
            simulation.AddUnit(BattleTeam.Ally, Vector2.zero, stats);
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(10000));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(-8f, 0f), Dummy(10000));

            // 첫 사용 대기(액티브 4초 · 궁극기 5초)도 쿨처럼 빈 고리에서 차오른다.
            AssertSlot(SkillSlotKind.Cooling, 0f, SkillSlotState.OfSkill(Unit(simulation, 0), simulation.CurrentTick));
            AssertSlot(SkillSlotKind.Cooling, 0f, SkillSlotState.OfUltimate(Unit(simulation, 0), simulation.CurrentTick));
            for (int tick = 0; tick < 2 * TicksPerSecond; tick++)
                simulation.Tick();
            AssertSlot(SkillSlotKind.Cooling, 0.5f, SkillSlotState.OfSkill(Unit(simulation, 0), simulation.CurrentTick));
            AssertSlot(SkillSlotKind.Cooling, 0.4f, SkillSlotState.OfUltimate(Unit(simulation, 0), simulation.CurrentTick));

            TickUntil(simulation, BattleEventKind.UltStart, 0);
            AssertSlot(SkillSlotKind.Ready, 1f, SkillSlotState.OfSkill(Unit(simulation, 0), simulation.CurrentTick));
            AssertSlot(SkillSlotKind.Casting, 1f, SkillSlotState.OfUltimate(Unit(simulation, 0), simulation.CurrentTick));

            TickUntil(simulation, BattleEventKind.UltFire, 0);
            AssertSlot(SkillSlotKind.Cooling, 0f, SkillSlotState.OfUltimate(Unit(simulation, 0), simulation.CurrentTick));

            TickUntil(simulation, BattleEventKind.Skill, 0);
            AssertSlot(SkillSlotKind.Cooling, 0f, SkillSlotState.OfSkill(Unit(simulation, 0), simulation.CurrentTick));
        }

        [Test]
        public void SkillSlotState_NoneWhenNotUsed_DownWhenFallen()
        {
            var stats = new BattleUnitStats(5, 10, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, skillCooldownSec: 6f, skillDamage: 8,
                ultimate: new UltimateSpec(UltimateKind.Smash, 30, 4f, 3f));

            // 스킬이 없는 유닛 · 스킬을 쓰지 않는 판(판단 규칙 없음)은 칸을 그리지 않는다.
            var oldRules = NewSimulation(null);
            oldRules.AddUnit(BattleTeam.Ally, Vector2.zero, stats);
            oldRules.AddUnit(BattleTeam.Enemy, new Vector2(8f, 0f), Dummy(1000));
            for (int unitId = 0; unitId < 2; unitId++)
            {
                AssertSlot(SkillSlotKind.None, 0f, SkillSlotState.OfSkill(Unit(oldRules, unitId), oldRules.CurrentTick));
                AssertSlot(SkillSlotKind.None, 0f, SkillSlotState.OfUltimate(Unit(oldRules, unitId), oldRules.CurrentTick));
            }

            var simulation = NewSimulation(Judgement);
            simulation.AddUnit(BattleTeam.Ally, Vector2.zero, stats);
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Knight(BattleDisposition.None));
            for (int tick = 0; tick < 2 * TicksPerSecond; tick++)
                simulation.Tick();
            Assert.IsTrue(Unit(simulation, 0).IsDown);
            AssertSlot(SkillSlotKind.Down, 0f, SkillSlotState.OfSkill(Unit(simulation, 0), simulation.CurrentTick));
            AssertSlot(SkillSlotKind.Down, 0f, SkillSlotState.OfUltimate(Unit(simulation, 0), simulation.CurrentTick));
        }

        // ── 팀 방침(TeamPolicyRules.Default: 쿨 6초 · 유연형 함께 치기 +0.4 · 공격형 깊이 +0.8 · 반경 +1.3 · 물러섬 −0.05 / 방어형 아군 위협 +0.4 · 반경 −1.8 · 물러섬 +0.1) ──

        [Test]
        public void Policy_AddsToWeightsRetreatAndRadius_NoneAddsNothing()
        {
            for (int d = 0; d < JudgementRules.DispositionCount; d++)
            {
                var disposition = (BattleDisposition)d;
                for (int a = 0; a < JudgementRules.AxisCount; a++)
                {
                    var axis = (JudgementAxis)a;
                    float own = Judgement.Weight(disposition, axis);
                    Assert.AreEqual(own, Judgement.Weight(disposition, axis, TeamPolicy.None));
                    Assert.AreEqual(own + (axis == JudgementAxis.AllyTarget ? 0.4f : 0f), Judgement.Weight(disposition, axis, TeamPolicy.Flexible), 0.0001f);
                    Assert.AreEqual(own + (axis == JudgementAxis.Depth ? 0.8f : 0f), Judgement.Weight(disposition, axis, TeamPolicy.Offensive), 0.0001f);
                    Assert.AreEqual(own + (axis == JudgementAxis.AllyThreat ? 0.4f : 0f), Judgement.Weight(disposition, axis, TeamPolicy.Defensive), 0.0001f);
                }

                Assert.AreEqual(Judgement.WeightSum(disposition) + 0.4f, Judgement.WeightSum(disposition, TeamPolicy.Defensive), 0.0001f);
            }

            Assert.AreEqual(150, Judgement.RetreatHpPermille(BattleDisposition.Duel, TeamPolicy.Flexible));
            Assert.AreEqual(100, Judgement.RetreatHpPermille(BattleDisposition.Duel, TeamPolicy.Offensive));
            Assert.AreEqual(250, Judgement.RetreatHpPermille(BattleDisposition.Duel, TeamPolicy.Defensive));
            Assert.AreEqual(300, Judgement.RetreatHpPermille(BattleDisposition.Evasive, TeamPolicy.Offensive));
            Assert.AreEqual(450, Judgement.RetreatHpPermille(BattleDisposition.Evasive, TeamPolicy.Defensive));
            Assert.AreEqual(0, Judgement.RetreatHpPermille(BattleDisposition.NoRetreat, TeamPolicy.Defensive), "후퇴 거부는 방침과 상관없이 버틴다");
            Assert.AreEqual(0, Judgement.RetreatHpPermille(BattleDisposition.None, TeamPolicy.Defensive), "성향이 빈 유닛은 방침이 있어도 물러서지 않는다");

            Assert.AreEqual(3.5f, Judgement.ZoneRadius(3.5f, TeamPolicy.Flexible));
            Assert.AreEqual(4.8f, Judgement.ZoneRadius(3.5f, TeamPolicy.Offensive), 0.0001f);
            Assert.AreEqual(1.7f, Judgement.ZoneRadius(3.5f, TeamPolicy.Defensive), 0.0001f);
            Assert.AreEqual(0f, Judgement.ZoneRadius(1f, TeamPolicy.Defensive), "0 아래로는 내려가지 않는다");
        }

        [Test]
        public void Policy_WidensOrNarrowsHoldLineZone()
        {
            // 혼자 선 라인 고수 (−6, 0) → 칸 (−5.1, 0). 적이 칸에서 4.5: 유연형(3.5)은 지키고 공격형(4.8)은 친다 · 3.0: 유연형은 치고 방어형(1.7)은 지킨다.
            Assert.AreEqual(JudgementAction.Stay, DecideHoldLine(TeamPolicy.Flexible, -0.6f).Action);
            Assert.AreEqual(JudgementAction.Engage, DecideHoldLine(TeamPolicy.Offensive, -0.6f).Action);
            Assert.AreEqual(JudgementAction.Engage, DecideHoldLine(TeamPolicy.Flexible, -2.1f).Action);
            Assert.AreEqual(JudgementAction.Stay, DecideHoldLine(TeamPolicy.Defensive, -2.1f).Action);
        }

        [Test]
        public void Policy_MovesRetreatThreshold()
        {
            // HP 20%: 유연형(15%) · 공격형(10%)은 버티고 방어형(25%)은 물러선다.
            Assert.AreEqual(JudgementAction.Engage, DecideWounded(TeamPolicy.Flexible).Action);
            Assert.AreEqual(JudgementAction.Engage, DecideWounded(TeamPolicy.Offensive).Action);
            Assert.AreEqual(JudgementAction.Retreat, DecideWounded(TeamPolicy.Defensive).Action);
        }

        [Test]
        public void Policy_ChangeInBattle_RejudgesNextTick_AnnouncesEachStandingAlly_AndCoolsDown()
        {
            // 성향이 빈 기사 (0, 0) · 다친 아군 (0, 14) · A (0, 13) = 아군을 위협 · B (0, −12) = 더 가까움.
            // 유연형: B 0.40 > A 0.35 · 방어형: A 0.35 + 0.4 × 0.95 = 0.73 > B 0.40 + 0.4 × 0 + 표적 유지 0.2 = 0.60(÷ 1.9 → 38.4 대 31.6 — 바꾸는 문턱 5를 넘음).
            var simulation = NewSimulation(Judgement);
            simulation.SetStartPolicy(BattleTeam.Ally, TeamPolicy.Flexible);
            int knightId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.None));
            int wardId = simulation.AddUnit(BattleTeam.Ally, new Vector2(0f, 14f), Dummy(100));
            Unit(simulation, wardId).Hp = 50;
            int threatId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(0f, 13f), Dummy(100));
            int nearId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(0f, -12f), Dummy(100));

            simulation.Tick();
            Assert.AreEqual(nearId, Unit(simulation, knightId).TargetId);
            Assert.IsFalse(simulation.TryChangePolicy(BattleTeam.Ally, TeamPolicy.Flexible), "같은 방침");
            Assert.IsFalse(simulation.TryChangePolicy(BattleTeam.Ally, TeamPolicy.None), "방침 없음으로는 바꾸지 않는다");
            Assert.AreEqual(0, simulation.GetPolicyCooldownLeft(BattleTeam.Ally));

            Assert.IsTrue(simulation.TryChangePolicy(BattleTeam.Ally, TeamPolicy.Defensive));
            Assert.AreEqual(TeamPolicy.Defensive, simulation.GetPolicy(BattleTeam.Ally));
            Assert.AreEqual(TeamPolicy.None, simulation.GetPolicy(BattleTeam.Enemy), "상대 편은 그대로");
            Assert.AreEqual(6 * TicksPerSecond, simulation.GetPolicyCooldownLeft(BattleTeam.Ally));

            simulation.Tick();
            Assert.AreEqual((int)TeamPolicy.Defensive, FindEvent(simulation, BattleEventKind.PolicyChanged, knightId).Value);
            Assert.IsTrue(HasEvent(simulation, BattleEventKind.PolicyChanged, wardId));
            Assert.IsFalse(HasEvent(simulation, BattleEventKind.PolicyChanged, threatId));
            Assert.AreEqual(threatId, Unit(simulation, knightId).TargetId, "판단 주기를 기다리지 않고 다음 틱에 다시 고른다");
            Assert.AreEqual(IntentReason.Protect, Unit(simulation, knightId).IntentReason);

            for (int i = 1; i < 6 * TicksPerSecond; i++)
            {
                Assert.IsFalse(simulation.TryChangePolicy(BattleTeam.Ally, TeamPolicy.Offensive), "쿨이 덜 끝남");
                simulation.Tick();
                Assert.IsFalse(HasEvent(simulation, BattleEventKind.PolicyChanged, knightId), "한 번만 알린다");
            }

            Assert.AreEqual(0, simulation.GetPolicyCooldownLeft(BattleTeam.Ally));
            Assert.IsTrue(simulation.TryChangePolicy(BattleTeam.Ally, TeamPolicy.Offensive));
        }

        [Test]
        public void Policy_Offensive_SwitchesFromNearEnemyToDeepEnemy()
        {
            // 가까운 적 (4, 0) · 뒤쪽 적 (8, 0). 유연형: 0.80 > 0.60 · 공격형: 뒤쪽 0.60 + 깊이 0.8 = 1.40 > 가까운 0.80 + 표적 유지 0.2 = 1.00.
            var simulation = NewSimulation(Judgement);
            int knightId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.None));
            int nearId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(4f, 0f), Dummy(100));
            int deepId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 0f), Dummy(100));

            simulation.Tick();
            Assert.AreEqual(nearId, Unit(simulation, knightId).TargetId);

            Assert.IsTrue(simulation.TryChangePolicy(BattleTeam.Ally, TeamPolicy.Offensive));
            simulation.Tick();
            Assert.AreEqual(deepId, Unit(simulation, knightId).TargetId);
            Assert.AreEqual(IntentReason.Backline, Unit(simulation, knightId).IntentReason);
        }

        [Test]
        public void Policy_Flexible_JoinsEnemyTeammateAlreadyTargets()
        {
            // 나 (0, 0) · 가까운 적 (4, 0) 0.80 · 동료가 겨눈 적 (0, 7) 0.65. 방침 없음: 가까운 적 · 유연형: 0.65 + 0.4 = 1.05 > 0.80.
            var simulation = NewSimulation(Judgement);
            var self = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.None)));
            var mate = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, new Vector2(0f, 9f), Knight(BattleDisposition.None)));
            var near = Unit(simulation, simulation.AddUnit(BattleTeam.Enemy, new Vector2(4f, 0f), Dummy(100)));
            var shared = Unit(simulation, simulation.AddUnit(BattleTeam.Enemy, new Vector2(0f, 7f), Dummy(100)));
            var judge = new DispositionJudge(Judgement);
            mate.TargetIdAtTickStart = shared.Id;

            Assert.AreEqual(near.Id, judge.Decide(self, simulation.Units, 1).TargetId, "방침이 없으면 가까운 적");

            self.Policy = TeamPolicy.Flexible;
            var decision = judge.Decide(self, simulation.Units, 1);
            Assert.AreEqual(shared.Id, decision.TargetId);
            Assert.AreEqual(IntentReason.Together, decision.Reason);

            // 쓰러진 동료 · 적이 겨눈 것 · 자기가 겨누던 것은 세지 않는다.
            mate.IsDown = true;
            near.TargetIdAtTickStart = shared.Id;
            self.TargetIdAtTickStart = shared.Id;
            Assert.AreEqual(near.Id, judge.Decide(self, simulation.Units, 1).TargetId);
        }

        [Test]
        public void Policy_Defensive_RanksEnemyHittingWeakAllyFirst()
        {
            // 나 (0, 0) · 다친 아군 (5, 0) · 사격 (0, 6): 아군과 7.81(사거리 9 안) · 가까운 적 (5, −3): 아군과 3(사거리 2.5 밖).
            // 가까운 적 = 0.708 + 0.4 × 0.85 = 1.048 · 사격 = 아군을 안 겨누면 0.70 + 0.4 × 0.61 = 0.944 · 겨누면 0.70 + 0.4 × 1 = 1.10.
            var simulation = NewSimulation(Judgement);
            simulation.SetStartPolicy(BattleTeam.Ally, TeamPolicy.Defensive);
            var self = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.None)));
            var ward = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, new Vector2(5f, 0f), Dummy(100)));
            var shooter = Unit(simulation, simulation.AddUnit(BattleTeam.Enemy, new Vector2(0f, 6f), Ranged(BattleDisposition.None)));
            var near = Unit(simulation, simulation.AddUnit(BattleTeam.Enemy, new Vector2(5f, -3f), Dummy(100)));
            ward.Hp = 50;
            var judge = new DispositionJudge(Judgement);

            shooter.TargetIdAtTickStart = self.Id;
            Assert.AreEqual(near.Id, judge.Decide(self, simulation.Units, 1).TargetId);

            shooter.TargetIdAtTickStart = ward.Id;
            var decision = judge.Decide(self, simulation.Units, 1);
            Assert.AreEqual(shooter.Id, decision.TargetId);
            Assert.AreEqual(IntentReason.Protect, decision.Reason);

            // 겨누기만 하고 공격이 닿지 않는 적은 거리로 잰다.
            float nearScore = judge.Score(self, near, simulation.Units, 1);
            near.TargetIdAtTickStart = ward.Id;
            Assert.AreEqual(nearScore, judge.Score(self, near, simulation.Units, 1));

            // 방어형이 아니면 보호 우선 성향도 거리로만 잰다.
            var guard = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.Protect)));
            guard.Policy = TeamPolicy.Flexible;
            float hittingScore = judge.Score(guard, shooter, simulation.Units, 1);
            shooter.TargetIdAtTickStart = self.Id;
            Assert.AreEqual(hittingScore, judge.Score(guard, shooter, simulation.Units, 1));
        }

        [Test]
        public void Policy_Defensive_CountsRangedAllyAsWeaker()
        {
            // 나 (0, 0) · 근접 아군 (0, 8) HP 60% · 원거리 아군 (0, −8) HP 100% → 방어형은 1.0 × 0.5 = 0.5 로 재어 원거리 아군을 지킨다. 적은 아군마다 1 거리에 하나씩.
            var simulation = NewSimulation(Judgement);
            var self = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.None)));
            var melee = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, new Vector2(0f, 8f), Dummy(100)));
            simulation.AddUnit(BattleTeam.Ally, new Vector2(0f, -8f), Ranged(BattleDisposition.None));
            int nearMeleeId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(0f, 7f), Dummy(100));
            int nearRangedId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(0f, -7f), Dummy(100));
            var guard = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.Protect)));
            var judge = new DispositionJudge(Judgement);
            self.Policy = TeamPolicy.Defensive;
            guard.Policy = TeamPolicy.Defensive;
            melee.Hp = 60;

            Assert.AreEqual(nearRangedId, judge.Decide(self, simulation.Units, 1).TargetId);
            Assert.AreEqual(nearRangedId, judge.Decide(guard, simulation.Units, 1).TargetId, "보호 우선이 지킬 아군도 같은 규칙으로 고른다");

            melee.Hp = 40;
            Assert.AreEqual(nearMeleeId, judge.Decide(self, simulation.Units, 1).TargetId, "근접 아군이 훨씬 더 다쳤으면 그를 지킨다");

            // 방어형이 아니면 HP 비 그대로 잰다.
            melee.Hp = 60;
            guard.Policy = TeamPolicy.Flexible;
            Assert.AreEqual(nearMeleeId, judge.Decide(guard, simulation.Units, 1).TargetId);
        }

        [Test]
        public void TargetIdAtTickStart_KeepsLastTickTargetDuringTick()
        {
            var simulation = NewSimulation(Judgement);
            int knightId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.None));
            int enemyId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(4f, 0f), Dummy(100));

            simulation.Tick();
            Assert.AreEqual(enemyId, Unit(simulation, knightId).TargetId);
            Assert.AreEqual(BattleUnit.NoId, Unit(simulation, knightId).TargetIdAtTickStart, "이 틱에 고른 표적은 아직 보이지 않는다");

            simulation.Tick();
            Assert.AreEqual(enemyId, Unit(simulation, knightId).TargetIdAtTickStart);
        }

        [Test]
        public void Policy_StartPolicy_HasNoCooldownOrEvent_AndOnlyBeforeFirstTick()
        {
            var simulation = NewSimulation(Judgement);
            simulation.SetStartPolicy(BattleTeam.Ally, TeamPolicy.Offensive);
            int knightId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.Duel));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(4f, 0f), Dummy(100));
            Assert.AreEqual(TeamPolicy.Offensive, Unit(simulation, knightId).Policy, "나중에 넣은 유닛도 팀 방침을 따른다");

            simulation.Tick();
            Assert.IsFalse(HasEvent(simulation, BattleEventKind.PolicyChanged, knightId));
            Assert.AreEqual(0, simulation.GetPolicyCooldownLeft(BattleTeam.Ally));

            simulation.SetStartPolicy(BattleTeam.Ally, TeamPolicy.Defensive);
            Assert.AreEqual(TeamPolicy.Offensive, simulation.GetPolicy(BattleTeam.Ally), "판이 돈 뒤에는 처음 방침을 못 바꾼다");

            // 판단 규칙이 없는 판(옛 규칙)에는 방침이 없다.
            var oldRules = NewSimulation(null);
            oldRules.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.None));
            Assert.IsFalse(oldRules.TryChangePolicy(BattleTeam.Ally, TeamPolicy.Offensive));
        }

        // ── 정신 능력치(정신 능력치 걸 자리 명세 1절 대담성 · 3′절 승부욕) ──

        // 나 (0, 0) · 외톨이 A (0, 8) = 60 ÷ 1.5 = 40.0 · 뭉친 둘 B (6, 0) · C (6, 1) = B 70 ÷ 1.5 = 46.7. 깎는 몫 = 30 × 1 × (20 − 대담성) ÷ 20.
        [TestCase(20, false, IntentReason.Nearest)]
        [TestCase(16, false, IntentReason.Nearest)]   // 46.7 − 6.0 = 40.7
        [TestCase(15, true, IntentReason.Wary)]       // 46.7 − 7.5 = 39.2
        [TestCase(1, true, IntentReason.Wary)]
        public void Boldness_Low_AvoidsCrowd(int boldness, bool picksLone, IntentReason reason)
        {
            var simulation = NewSimulation(Judgement);
            var self = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Mind(BattleDisposition.None, boldness: boldness)));
            int loneId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(0f, 8f), Dummy(100));
            int crowdId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(6f, 0f), Dummy(100));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(6f, 1f), Dummy(100));

            var judge = new DispositionJudge(Judgement);
            Assert.AreEqual(46.7f - 1.5f * (20 - boldness), judge.Score(self, Unit(simulation, crowdId), simulation.Units, 1), Tolerance);
            Assert.AreEqual(40f, judge.Score(self, Unit(simulation, loneId), simulation.Units, 1), Tolerance, "외톨이는 깎지 않는다");

            var decision = judge.Decide(self, simulation.Units, 1);
            Assert.AreEqual(picksLone ? loneId : crowdId, decision.TargetId);
            Assert.AreEqual(reason, decision.Reason);
        }

        // 보호 우선: 약한 아군에 더 가까운 적(먼 쪽)이 뭉쳐 있어 대담성이 낮으면 가장 가까운 적으로 바꾼다 — 가까워서가 아니라 피해서 고른 것이라 이유는 Wary.
        [TestCase(20, false, IntentReason.Protect)]
        [TestCase(1, true, IntentReason.Wary)]
        public void Boldness_Low_SaysWary_EvenWhenNearestIsPicked(int boldness, bool picksNearest, IntentReason reason)
        {
            var simulation = NewSimulation(Judgement);
            var self = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Mind(BattleDisposition.Protect, boldness: boldness)));
            simulation.AddUnit(BattleTeam.Ally, new Vector2(10f, -9f), Dummy(100));
            int nearestId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(0f, 5f), Dummy(100));
            int crowdId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 0f), Dummy(100));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 1f), Dummy(100));

            var decision = new DispositionJudge(Judgement).Decide(self, simulation.Units, 1);
            Assert.AreEqual(picksNearest ? nearestId : crowdId, decision.TargetId);
            Assert.AreEqual(reason, decision.Reason);
        }

        [Test]
        public void Boldness_DoesNotLeaveEngagedEnemy()
        {
            // 뭉친 둘 가운데 하나와 이미 맞붙었으면(거리 2) 대담성 1 이라도 깎지 않는다 — 붙은 상대를 두고 돌아서지 않는다.
            var simulation = NewSimulation(Judgement);
            var self = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Mind(BattleDisposition.None, boldness: 1)));
            int engagedId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(100));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(3f, 1f), Dummy(100));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(-4f, 0f), Dummy(100));

            Assert.AreEqual(engagedId, new DispositionJudge(Judgement).Decide(self, simulation.Units, 1).TargetId);
        }

        [TestCase(BattleDisposition.Duel, 10, 14, true)]      // 문턱 0.15 그대로
        [TestCase(BattleDisposition.Duel, 20, 1, false)]      // 0.15 − 0.15 = 0 → 버틴다
        [TestCase(BattleDisposition.Duel, 1, 28, true)]       // 0.15 + 0.135 = 0.285
        [TestCase(BattleDisposition.Duel, 1, 29, false)]
        [TestCase(BattleDisposition.Evasive, 20, 19, true)]   // 성향이 더한 몫은 남는다: 0.35 − 0.15 = 0.20
        [TestCase(BattleDisposition.Evasive, 20, 20, false)]
        [TestCase(BattleDisposition.NoRetreat, 1, 1, false)]  // 후퇴 거부는 승부욕이 낮아도 버틴다
        [TestCase(BattleDisposition.None, 1, 1, false)]       // 성향이 빈 유닛은 물러서지 않는다
        public void Tenacity_MovesRetreatThreshold(BattleDisposition disposition, int tenacity, int hp, bool expected)
        {
            var simulation = NewSimulation(Judgement);
            var self = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Mind(disposition, tenacity: tenacity)));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(100));
            self.Hp = hp;

            Assert.AreEqual(expected, new DispositionJudge(Judgement).ShouldRetreat(self, simulation.Units, 1));
        }

        [Test]
        public void MindStats_AndMission_SurviveStatCopies()
        {
            var stats = Mind(BattleDisposition.Duel, 3, 17, 7).WithMission(BattleMission.Cover).WithDisposition(BattleDisposition.Protect);
            Assert.AreEqual(3, stats.Boldness);
            Assert.AreEqual(17, stats.Tenacity);
            Assert.AreEqual(7, stats.Judgment);
            Assert.AreEqual(BattleMission.Cover, stats.Mission);
            Assert.AreEqual(BattleDisposition.Protect, stats.Disposition);
        }

        // ── 임무(판단 명세 2-9 · 설정 3층 한 장 3절) — 반경 ⚑ 라인 가드 5.3 · 사수 3.5 · 엄호대 · 사격조율관 7.1(원거리는 사거리를 더함) ──

        [TestCase(BattleMission.None, 2f, true)]
        [TestCase(BattleMission.Guardians, 2f, true)]     // 구역 없음
        [TestCase(BattleMission.LineGuard, 1f, true)]     // 칸 = −5 + 0.9(아직 안 맞붙음) = −4.1 · 거리 5.1 ≤ 5.3
        [TestCase(BattleMission.LineGuard, 2f, false)]    // 6.1 > 5.3 → 쫓지 않고 칸으로
        [TestCase(BattleMission.Cover, 2f, true)]         // 6.1 ≤ 7.1
        public void Mission_LimitsTargetsToLeash(BattleMission mission, float enemyX, bool engages)
        {
            // 멀리 가는 성향(추격 집착)도 임무 구역은 넘지 못한다 🔵.
            var simulation = NewSimulation(Judgement);
            var self = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, new Vector2(-5f, 0f), Knight(BattleDisposition.Pursuit).WithMission(mission)));
            int enemyId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(enemyX, 0f), Dummy(100));

            var decision = new DispositionJudge(Judgement).Decide(self, simulation.Units, 1);
            Assert.AreEqual(engages ? JudgementAction.Engage : JudgementAction.Stay, decision.Action);
            Assert.AreEqual(engages ? enemyId : BattleUnit.NoId, decision.TargetId);
            if (!engages)
                Assert.AreEqual(StayMode.Hold, decision.Stay);
        }

        [TestCase(8.3f, true)]
        [TestCase(8.5f, false)]
        public void Mission_RangedLeash_AddsAttackRange(float enemyX, bool engages)
        {
            // 칸 −4.1 · 사수 3.5 + 사거리 9 = 12.5.
            var simulation = NewSimulation(Judgement);
            var self = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, new Vector2(-5f, 0f), Ranged(BattleDisposition.Aoe).WithMission(BattleMission.Marksman)));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(enemyX, 0f), Dummy(100));

            Assert.AreEqual(engages ? JudgementAction.Engage : JudgementAction.Stay, new DispositionJudge(Judgement).Decide(self, simulation.Units, 1).Action);
        }

        [Test]
        public void Mission_EngagedEnemyOutsideLeash_IsCounter_AndEmptyLeashHelpsNeighbour()
        {
            // 나(라인 가드 · 처음 자리 (0, 0))는 (0, 6)까지 끌려 나왔고 동료는 (6, −1.5)에 그대로 → 칸 = (0, 3).
            var simulation = NewSimulation(Judgement);
            var self = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.Duel).WithMission(BattleMission.LineGuard)));
            simulation.AddUnit(BattleTeam.Ally, new Vector2(6f, -1.5f), Dummy(100));
            var enemy = Unit(simulation, simulation.AddUnit(BattleTeam.Enemy, new Vector2(0f, 8.4f), Dummy(100)));
            self.Position = new Vector2(0f, 6f);
            var judge = new DispositionJudge(Judgement);

            // 칸에서 5.4 > 5.3 이지만 나와 맞붙었다(2.4) → 반격.
            var decision = judge.Decide(self, simulation.Units, 1);
            Assert.AreEqual(enemy.Id, decision.TargetId);
            Assert.AreEqual(IntentReason.Counter, decision.Reason);

            // 동료와 맞붙은 적(칸에서 6.9 — 구역 밖 · 돕기 7.1 안) → 이웃 돕기.
            enemy.Position = new Vector2(5.5f, -1.2f);
            decision = judge.Decide(self, simulation.Units, 1);
            Assert.AreEqual(enemy.Id, decision.TargetId);
            Assert.AreEqual(IntentReason.Help, decision.Reason);
        }

        [Test]
        public void Mission_StayPointsStayInsideLeash()
        {
            // 보호 우선의 «곁»이 칸에서 멀어도(아군 (0, 12)) 라인 가드는 칸 둘레 5.3 까지만 간다.
            var simulation = NewSimulation(Judgement);
            var self = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.Protect).WithMission(BattleMission.LineGuard)));
            int wardId = simulation.AddUnit(BattleTeam.Ally, new Vector2(0f, 12f), Dummy(100));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(0f, 14f), Dummy(100));
            var judge = new DispositionJudge(Judgement);

            AssertPoint(new Vector2(0f, 5.3f), judge.StayPoint(self, StayMode.Guard, wardId, simulation.Units, 1));
        }

        [Test]
        public void Mission_Guardians_PickEnemyNearWeakAlly()
        {
            // 나 (0, 0) · 다친 아군 (8, 0) · 가까운 적 (−4, 0): 0.8 + 0.6 × 0.4 = 1.04 · 아군 곁의 적 (8, 1): 0.597 + 0.6 × 0.95 = 1.167.
            var simulation = NewSimulation(Judgement);
            var self = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.None)));
            Unit(simulation, simulation.AddUnit(BattleTeam.Ally, new Vector2(8f, 0f), Dummy(100))).Hp = 50;
            int nearId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(-4f, 0f), Dummy(100));
            int threatId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 1f), Dummy(100));
            var guardian = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.None).WithMission(BattleMission.Guardians)));
            var judge = new DispositionJudge(Judgement);

            Assert.AreEqual(nearId, judge.Decide(self, simulation.Units, 1).TargetId);
            var decision = judge.Decide(guardian, simulation.Units, 1);
            Assert.AreEqual(threatId, decision.TargetId);
            Assert.AreEqual(IntentReason.Protect, decision.Reason);
        }

        [TestCase(-8.9f, true)]
        [TestCase(-9.1f, false)]   // 이끄는 범위 9 밖
        public void Mission_FireCoordinator_GathersNearbyAllies(float coordinatorY, bool follows)
        {
            // 나 (0, 0) · 가까운 적 (4, 0): 0.8 · 조율관이 겨눈 적 (7, 0): 0.65 + 0.6.
            var simulation = NewSimulation(Judgement);
            var self = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.None)));
            var coordinator = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, new Vector2(0f, coordinatorY),
                Ranged(BattleDisposition.None).WithMission(BattleMission.FireCoordinator)));
            int nearId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(4f, 0f), Dummy(100));
            int focusId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(7f, 0f), Dummy(100));
            var judge = new DispositionJudge(Judgement);
            Assert.AreEqual(nearId, judge.Decide(self, simulation.Units, 1).TargetId, "조율관이 아직 아무도 안 겨눴으면 그대로");

            coordinator.TargetIdAtTickStart = focusId;
            var decision = judge.Decide(self, simulation.Units, 1);
            Assert.AreEqual(follows ? focusId : nearId, decision.TargetId);
            Assert.AreEqual(follows ? IntentReason.Together : IntentReason.Nearest, decision.Reason);
        }

        [Test]
        public void Formation_DoesNotDrift_WithRearguardFollower()
        {
            // 라인 고수 (−6, 0) · 후방 유지 (−6, −4.5): 후방 유지는 늘 앞 아군의 뒤 · 같은 줄로 가므로 이동량에 넣으면 칸이 서로를 밀어 위로 끝없이 흐른다.
            // 멀리 선 적(움직이지 않음)에게 곧장 걸어가 싸움이 붙어야 한다.
            var simulation = NewSimulation(Judgement);
            var holder = Unit(simulation, simulation.AddUnit(BattleTeam.Ally, new Vector2(-6f, 0f), Knight(BattleDisposition.HoldLine)));
            simulation.AddUnit(BattleTeam.Ally, new Vector2(-6f, -4.5f), Knight(BattleDisposition.Rearguard));
            int enemyId = simulation.AddUnit(BattleTeam.Enemy, new Vector2(12f, 0f), Dummy(100000));

            for (int i = 0; i < 10 * TicksPerSecond; i++)
                simulation.Tick();

            Assert.AreEqual(enemyId, holder.TargetId);
            Assert.Less(Mathf.Abs(holder.Position.y), 1f, "줄을 벗어나 흘러가지 않는다");
        }

        private static BattleUnitStats Mind(BattleDisposition disposition, int boldness = MentalMath.FullBoldness, int tenacity = MentalMath.MiddleTenacity,
            int judgment = MentalMath.FullJudgment)
        {
            return new BattleUnitStats(100, 10, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, disposition: disposition, boldness: boldness, tenacity: tenacity,
                judgment: judgment);
        }

        private static JudgementDecision DecideHoldLine(TeamPolicy policy, float enemyX)
        {
            var simulation = NewSimulation(Judgement);
            simulation.SetStartPolicy(BattleTeam.Ally, policy);
            int knightId = simulation.AddUnit(BattleTeam.Ally, new Vector2(-6f, 0f), Knight(BattleDisposition.HoldLine));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(enemyX, 0f), Dummy(100));
            return new DispositionJudge(Judgement).Decide(Unit(simulation, knightId), simulation.Units, 1);
        }

        private static JudgementDecision DecideWounded(TeamPolicy policy)
        {
            var simulation = NewSimulation(Judgement);
            simulation.SetStartPolicy(BattleTeam.Ally, policy);
            int knightId = simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Knight(BattleDisposition.Duel));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(2f, 0f), Dummy(100));
            Unit(simulation, knightId).Hp = 20;
            return new DispositionJudge(Judgement).Decide(Unit(simulation, knightId), simulation.Units, 1);
        }

        // ── 도움 ──

        // 궁극기 시험 규칙: 첫 사용 0 · 예고 1초(뒤 0.5 뛰어듦) · 쿨 5초 · 거리 2.5~15 · 돌진 30/초 · 숨 고르기 0.25초 · 밀림 0.2초 · 아낌 1.5초.
        private static JudgementRules UltJudgement(ComboRules? combo = null, UltimateDodgeRules? dodge = null, float telegraphSec = 1f)
        {
            return new JudgementRules(TargetScoreRules.Default, 3.5f, 3, 3.5f, 0.1f, RetreatRules.Default,
                JudgementRules.DefaultTilts, JudgementRules.DefaultRetreatHp, ZoneRules.Default,
                ultimate: new UltimateRules(true, 0f, telegraphSec, 0.5f, 5f, 2.5f, 15f, 30f, 0.25f, 0.2f, 1.5f), combo: combo ?? ComboRules.Off,
                ultimateDodge: dodge);
        }

        private static BattleUnitStats Smasher()
        {
            return new BattleUnitStats(100, 10, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, ultimate: new UltimateSpec(UltimateKind.Smash, 30, 4f, 3f));
        }

        // 끊기 · 뭉침 대기 시험 규칙: 첫 사용 0 · 예고 2초 · 쿨 5초 · 거리 2.5~15.
        private static JudgementRules BreakJudgement(float breakStaggerSec, int clusterMinTargets = 0, float clusterWaitSec = 0f,
            UltimateDodgeRules? dodge = null)
        {
            return new JudgementRules(TargetScoreRules.Default, 3.5f, 3, 3.5f, 0.1f, RetreatRules.Default,
                JudgementRules.DefaultTilts, JudgementRules.DefaultRetreatHp, ZoneRules.Default,
                ultimate: new UltimateRules(true, 0f, 2f, 0.5f, 5f, 2.5f, 15f, 30f, 0.25f, 0.2f, 1.5f, breakStaggerSec, clusterMinTargets, clusterWaitSec),
                combo: ComboRules.Off, ultimateDodge: dodge);
        }

        private static BattleUnitStats Blaster()
        {
            // 사거리 1 · 이동 0 — 궁극기 말고는 아무것도 하지 않는다.
            return new BattleUnitStats(1000, 10, 1f, 0f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, ultimate: new UltimateSpec(UltimateKind.Blast, 24, 4.5f, 0f));
        }

        // 비켜서기 시험의 기사: 사거리 2.5 · 속도 5 · 몸 0.8.
        private static BattleUnitStats Fighter(int judgment)
        {
            return new BattleUnitStats(1000, 1, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, judgment: judgment);
        }

        private static BattleUnitStats Charger()
        {
            return new BattleUnitStats(100, 10, 3.5f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f,
                ultimate: new UltimateSpec(UltimateKind.Charge, 26, 1.5f, 2f, 12, 3.5f, 1f));
        }

        private static BattleEvent FindEvent(BattleSimulation simulation, BattleEventKind kind, int sourceId)
        {
            for (int i = 0; i < simulation.EventCount; i++)
            {
                var battleEvent = simulation.GetEvent(i);
                if (battleEvent.Kind == kind && battleEvent.SourceId == sourceId)
                    return battleEvent;
            }

            Assert.Fail($"#{sourceId} 의 {kind} 이벤트가 없다.");
            return default;
        }

        // 우리 둘: #0 (0, 0) 체력 100 · #1 (0, 4) 체력 200 / 적 셋: #2 (3, 0) · #3 (5, 0) · #4 (8, 0).
        private static BattleSimulation DangerField()
        {
            var simulation = NewSimulation(Judgement);
            simulation.AddUnit(BattleTeam.Ally, Vector2.zero, Dummy(100));
            simulation.AddUnit(BattleTeam.Ally, new Vector2(0f, 4f), Dummy(200));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(3f, 0f), Dummy(100));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(5f, 0f), Dummy(100));
            simulation.AddUnit(BattleTeam.Enemy, new Vector2(8f, 0f), Dummy(100));
            return simulation;
        }

        private static void AssertPair(int allyId, int enemyId, DangerPair pair, BattleSimulation simulation, int now, string message = null)
        {
            pair.Advance(simulation.Units, now, 30);
            Assert.AreEqual((allyId, enemyId), (pair.AllyId, pair.EnemyId), message);
        }

        private static void AssertSlot(SkillSlotKind kind, float charge, SkillSlotState actual)
        {
            Assert.AreEqual(kind, actual.Kind);
            Assert.AreEqual(charge, actual.Charge, 0.0001f);
        }

        // 그 이벤트가 나온 틱에서 멈춘다(20초 안에 없으면 실패).
        private static void TickUntil(BattleSimulation simulation, BattleEventKind kind, int sourceId)
        {
            for (int tick = 0; tick < 20 * TicksPerSecond; tick++)
            {
                simulation.Tick();
                if (HasEvent(simulation, kind, sourceId))
                    return;
            }

            Assert.Fail($"#{sourceId} 의 {kind} 이벤트가 없다.");
        }

        private static BattleUnitStats SkillKnight()
        {
            return new BattleUnitStats(100, 10, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, skillCooldownSec: 6f, skillDamage: 8);
        }

        private static BattleUnitStats Ranged(BattleDisposition disposition)
        {
            return new BattleUnitStats(100, 10, 9f, 5f, 0.4f, 0.5f, 0.9f, 1f, 4f, disposition: disposition);
        }

        private static float[] Axes(float dist = 0f, float hpLack = 0f, float keep = 0f, float cluster = 0f, float depth = 0f,
            float allyThreat = 0f, float strength = 0f, float fleeing = 0f, float ranged = 0f)
        {
            var axes = new float[JudgementRules.AxisCount];
            axes[(int)JudgementAxis.Dist] = dist;
            axes[(int)JudgementAxis.HpLack] = hpLack;
            axes[(int)JudgementAxis.Keep] = keep;
            axes[(int)JudgementAxis.Cluster] = cluster;
            axes[(int)JudgementAxis.Depth] = depth;
            axes[(int)JudgementAxis.AllyThreat] = allyThreat;
            axes[(int)JudgementAxis.Strength] = strength;
            axes[(int)JudgementAxis.Fleeing] = fleeing;
            axes[(int)JudgementAxis.Ranged] = ranged;
            return axes;
        }

        private static BattleSimulation NewSimulation(JudgementRules judgementRules)
        {
            return new BattleSimulation(Rules, new TargetScoreSelector(TargetScoreRules.Default), HeavyAttackRules.Default, judgementRules);
        }

        private static BattleSimulation NewSimulationWith(BattleUnitStats stats)
        {
            var simulation = NewSimulation(Judgement);
            simulation.AddUnit(BattleTeam.Ally, Vector2.zero, stats);
            return simulation;
        }

        private static BattleUnitStats Knight(BattleDisposition disposition)
        {
            return new BattleUnitStats(100, 10, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, disposition: disposition);
        }

        // 허수아비: 공격 0(표적을 고르지 않음) · 속도 0 · 몸 반경 0(밀지 않음).
        private static BattleUnitStats Dummy(int maxHp)
        {
            return new BattleUnitStats(maxHp, 0, 2.5f, 0f, 0.1f, 0.2f, 0.5f, 0f, 4f);
        }

        private static BattleUnit Unit(BattleSimulation simulation, int unitId)
        {
            Assert.IsTrue(simulation.TryGetUnit(unitId, out var unit));
            return unit;
        }

        private static bool HasEvent(BattleSimulation simulation, BattleEventKind kind, int sourceId)
        {
            for (int i = 0; i < simulation.EventCount; i++)
            {
                var battleEvent = simulation.GetEvent(i);
                if (battleEvent.Kind == kind && battleEvent.SourceId == sourceId)
                    return true;
            }

            return false;
        }

        private static void AssertIntent(BattleSimulation simulation, int sourceId, int targetId, IntentReason reason)
        {
            for (int i = 0; i < simulation.EventCount; i++)
            {
                var battleEvent = simulation.GetEvent(i);
                if (battleEvent.Kind != BattleEventKind.Intent || battleEvent.SourceId != sourceId)
                    continue;

                Assert.AreEqual(targetId, battleEvent.TargetId, "Intent 표적");
                Assert.AreEqual((int)reason, battleEvent.Value, "Intent 이유");
                return;
            }

            Assert.Fail($"#{sourceId} 의 Intent 이벤트가 없다.");
        }
    }
}

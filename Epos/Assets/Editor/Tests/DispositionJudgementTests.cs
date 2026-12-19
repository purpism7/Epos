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
            // 보호 우선(구역은 다음 조각): A = (0.6 × 0.75 + 1.5 × 0.925) ÷ 2.6 = 70.7.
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

        // ── 도움 ──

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

using System.Collections.Generic;
using NUnit.Framework;
using UnityEngine;

using Battles.Simulation;

namespace Battles.Tests
{
    /// <summary>
    /// 예고 강공격 · 막기 · 대시 · 패링 시험(승재 전달 한 장 5′절 «가» · 능력치 항목 정의 3-28 ~ 3-53). 값은 HeavyAttackRules.Default(⚑).
    /// 기본 판: 움직이지 않는 공격자(사거리 2 · 피해 10 · 간격 1초 · 강공격 간격 1초)가 1.8 떨어진 표적을 친다.
    ///   1틱 기본 공격(7틱에 맞음) → 61틱 강공격 예고 → 97틱부터 대응 창(맞기 0.6초 전) → 133틱 맞음(피해 25 · 닿는 거리 = 사거리 × 1.5 = 3).
    /// 표적은 허수아비(공격 0 · 움직이지 않음)이거나, 공격자를 겨누고 싸우는 기사(Fighter)다.
    /// </summary>
    public sealed class HeavyAttackDefenseTests
    {
        private const int HeavyStartTick = 61;
        private const int ReactTick = 97;
        private const int HeavyHitTick = 133;
        private const int HeavyDamage = 25;

        private static readonly BattleRules Rules = new BattleRules(60, 0.4f);

        // ── 식(DefenseMath) ──

        [Test]
        public void BlockDamageScale_FollowsGuardArt()
        {
            Assert.AreEqual(0.2f, DefenseMath.BlockDamageScale(20), 1e-5f);
            Assert.AreEqual(0.36f, DefenseMath.BlockDamageScale(12), 1e-5f);
            Assert.AreEqual(0.4f, DefenseMath.BlockDamageScale(10), 1e-5f);
            Assert.AreEqual(0.58f, DefenseMath.BlockDamageScale(1), 1e-5f);
        }

        [Test]
        public void DashDistance_GrowsWithNimble()
        {
            Assert.AreEqual(1.95f, DefenseMath.DashDistance(1.5f, 20), 1e-5f);
            Assert.AreEqual(1.5f, DefenseMath.DashDistance(1.5f, 10), 1e-5f);
            Assert.AreEqual(1.095f, DefenseMath.DashDistance(1.5f, 1), 1e-5f);
        }

        [Test]
        public void ParryChance_MatchesPlannerAnchors()
        {
            // 🔵 3-41: 방어술 20 · 민첩 20 / 10 / 3 = 10번에 6 / 4 / 3번.
            Assert.AreEqual(0.6f, DefenseMath.ParryChance(20, 20), 1e-5f);
            Assert.AreEqual(0.4f, DefenseMath.ParryChance(20, 10), 1e-5f);
            Assert.AreEqual(0.3f, DefenseMath.ParryChance(20, 3), 1e-5f);
            // ⚑ 식의 나머지: 방어술 14 = 절반 · 8 아래 = 0 · 병종 기본값 10 / 10 ≈ 7% · 방어술 15 · 민첩 10 ≈ 23%.
            Assert.AreEqual(0.3f, DefenseMath.ParryChance(14, 20), 1e-5f);
            Assert.AreEqual(0f, DefenseMath.ParryChance(8, 20), 1e-5f);
            Assert.AreEqual(0.4f / 6f, DefenseMath.ParryChance(10, 10), 1e-5f);
            Assert.AreEqual(0.4f * 7f / 12f, DefenseMath.ParryChance(15, 10), 1e-5f);
        }

        [Test]
        public void Choose_FollowsConfirmedRules()
        {
            // 둘 다 가능: 같은 값이면 막기(🔵 3-33 ①) · 민첩이 높으면 대시(⚑ 고른 읽기) · HP 가 낮으면 대시(🔵 3-33 ②).
            Assert.AreEqual(DefenseChoice.Block, DefenseMath.Choose(true, true, false, 12, 12));
            Assert.AreEqual(DefenseChoice.Dash, DefenseMath.Choose(true, true, false, 12, 15));
            Assert.AreEqual(DefenseChoice.Dash, DefenseMath.Choose(true, true, true, 20, 3));
            // 대시가 쿨이면 막기(🔵 3-49) · 막기를 못 하면 대시 · 둘 다 못 하면 버팀(🔵 3-47).
            Assert.AreEqual(DefenseChoice.Block, DefenseMath.Choose(true, false, true, 12, 20));
            Assert.AreEqual(DefenseChoice.Dash, DefenseMath.Choose(false, true, false, 10, 10));
            Assert.AreEqual(DefenseChoice.Endure, DefenseMath.Choose(false, false, true, 10, 10));
        }

        [Test]
        public void RoundHalfUp_And_Permille()
        {
            // 0.5 는 올린다(Mathf.RoundToInt 는 2.5 → 2 · 10.5 → 10).
            Assert.AreEqual(3, DefenseMath.RoundHalfUp(2.5f));
            Assert.AreEqual(11, DefenseMath.RoundHalfUp(10.5f));
            Assert.AreEqual(7, DefenseMath.RoundHalfUp(7.49f));
            Assert.AreEqual(300, DefenseMath.ToPermille(0.3f));
            Assert.AreEqual(67, DefenseMath.ToPermille(0.4f / 6f));
            Assert.AreEqual(1000, DefenseMath.ToPermille(1.2f));
            Assert.AreEqual(0, DefenseMath.ToPermille(float.NaN));
        }

        // ── 강공격 ──

        [Test]
        public void HeavyAttack_TelegraphsThenHits()
        {
            var run = Run(Dummy(guardArt: 10, nimble: 10, BattlePassive.None), HeavyHitTick);

            var start = run.Single(BattleEventKind.HeavyStart);
            Assert.AreEqual(HeavyStartTick, start.Tick);
            Assert.AreEqual(HeavyHitTick - HeavyStartTick, start.Value, "예고 길이(틱)");
            Assert.AreEqual(1, start.TargetId);

            var hit = run.Last(BattleEventKind.Hit);
            Assert.AreEqual(HeavyHitTick, hit.Tick);
            Assert.AreEqual(HeavyDamage, hit.Value);
            Assert.AreEqual(0, run.Count(BattleEventKind.Block) + run.Count(BattleEventKind.Dash));
        }

        [Test]
        public void HeavyAttack_AttackerIsRootedWhileCharging_EvenIfTheTargetWalksAway()
        {
            // 표적이 예고 중에 걸어서 사거리(2)를 벗어나도 공격자(속도 5)는 쫓지 않고 서 있는다 → 닿는 거리(3) 밖이라 빗나간다.
            var walker = new BattleUnitStats(1000, 0, 1f, 3f, 0.1f, 0.2f, 1f, 0f, 1f);
            var simulation = CreateSimulation(walker, attackerSpeed: 5f);
            var run = new RunLog();
            TickUntil(simulation, 70, run);

            simulation.TryGetUnit(0, out var attacker);
            Vector2 rootedAt = attacker.Position;
            Assert.AreEqual(BattleUnitActivity.Charging, attacker.Activity);
            Assert.AreEqual(HeavyHitTick, attacker.HeavyHitTick);

            simulation.SetMoveInput(1, Vector2.right);
            TickUntil(simulation, HeavyHitTick, run);

            simulation.TryGetUnit(1, out var target);
            Assert.Greater(target.Position.x - rootedAt.x, attacker.AttackRange, "표적은 사거리 밖으로 나갔다");
            Assert.AreEqual(rootedAt, attacker.Position, "예고 동안 공격자는 쫓지 않는다");
            Assert.AreEqual(HeavyHitTick, run.Single(BattleEventKind.Evaded).Tick);
        }

        [Test]
        public void HeavyAttack_CancelledBeforeHit_RefundsHeavyCooldown()
        {
            // 강공격 간격 5초 → 첫 강공격 301틱(맞을 틱 373). 예고 중(320틱)에 한 틱 움직이면 끊기고,
            // 손을 떼면 다음 강공격을 5초 기다리지 않고 바로 다시 건다. 끊긴 강공격은 맞을 틱이 지나도 피해가 없다.
            var simulation = CreateSimulation(Dummy(10, 10, BattlePassive.None), heavyCooldownSec: 5f);
            var run = new RunLog();
            TickUntil(simulation, 320, run);
            Assert.AreEqual(301, run.Single(BattleEventKind.HeavyStart).Tick);

            simulation.SetMoveInput(0, Vector2.up);
            TickUntil(simulation, 321, run);
            simulation.SetMoveInput(0, Vector2.zero);
            TickUntil(simulation, 380, run);

            Assert.AreEqual(2, run.Count(BattleEventKind.HeavyStart));
            var again = run.Last(BattleEventKind.HeavyStart);
            Assert.Greater(again.Tick, 321);
            Assert.LessOrEqual(again.Tick, 324, "끊긴 강공격의 간격을 돌려받아 바로 다시 건다");
            Assert.AreEqual(5, run.Count(BattleEventKind.Hit), "기본 공격 다섯 번(1 · 61 · 121 · 181 · 241틱)만 맞았다");
        }

        // ── 막기 ──

        [Test]
        public void Block_ReducesDamageByGuardArt()
        {
            // 12(문턱) = 25 × 0.36 = 9 · 15 = 25 × 0.3 = 7.5 → 8(0.5 올림) · 20 = 25 × 0.2 = 5.
            foreach (var (guardArt, expected) in new[] { (12, 9), (15, 8), (20, 5) })
            {
                var run = Run(Dummy(guardArt, nimble: 10, BattlePassive.None), HeavyHitTick);

                var block = run.Single(BattleEventKind.Block);
                Assert.AreEqual(ReactTick, block.Tick);
                Assert.AreEqual(1, block.SourceId);
                Assert.AreEqual(0, block.TargetId);
                Assert.AreEqual(expected, run.Last(BattleEventKind.Hit).Value, $"방어술 {guardArt}");
                Assert.AreEqual(expected, run.Single(BattleEventKind.Guarded).Value, $"방어술 {guardArt}");
            }
        }

        [Test]
        public void HeavyAndBlockedDamage_RoundHalfUp()
        {
            // 공격 5 → 강공격 12.5 → 13 · 공격 14 → 강공격 35 를 방어술 15 가 막으면 10.5 → 11(짝수 쪽 반올림이면 12 · 10).
            Assert.AreEqual(13, Run(Dummy(10, 10, BattlePassive.None), HeavyHitTick, attackDamage: 5).Last(BattleEventKind.Hit).Value);
            Assert.AreEqual(11, Run(Dummy(15, 10, BattlePassive.None), HeavyHitTick, attackDamage: 14).Single(BattleEventKind.Guarded).Value);
        }

        [Test]
        public void Block_GuardArtBelowThreshold_DoesNotBlock()
        {
            var run = Run(Dummy(guardArt: 11, nimble: 10, BattlePassive.None), HeavyHitTick);

            Assert.AreEqual(0, run.Count(BattleEventKind.Block));
            Assert.AreEqual(HeavyDamage, run.Last(BattleEventKind.Hit).Value);
        }

        [Test]
        public void Block_FightingKnight_StopsAttackingAndStandsUntilTheHit()
        {
            // 공격자를 겨누고 싸우던 기사(공격 3 · 간격 0.5초)가 막기를 고르면 그 강공격이 맞을 때까지 서서 치지 않는다.
            var simulation = CreateSimulation(Fighter(guardArt: 15, nimble: 10, BattlePassive.None));
            var run = new RunLog();
            TickUntil(simulation, ReactTick, run);

            simulation.TryGetUnit(1, out var knight);
            Assert.AreEqual(BattleUnitActivity.Blocking, knight.Activity);
            Assert.IsTrue(knight.IsBlocking);
            Vector2 standingAt = knight.Position;
            int knightHitsBefore = CountHitsBy(run, 1);

            TickUntil(simulation, HeavyHitTick, run);
            Assert.AreEqual(knightHitsBefore, CountHitsBy(run, 1), "막는 동안 새 공격이 없다");
            Assert.AreEqual(standingAt, knight.Position);
            Assert.AreEqual(8, run.Single(BattleEventKind.Guarded).Value);

            TickUntil(simulation, HeavyHitTick + 1, run);
            Assert.IsFalse(knight.IsBlocking, "강공격이 맞은 다음 틱에 막기가 끝난다");

            TickUntil(simulation, HeavyHitTick + 40, run);
            Assert.Greater(CountHitsBy(run, 1), knightHitsBefore, "막기가 끝나면 다시 싸운다");
        }

        [Test]
        public void React_OutOfReach_DoesNotSpendBlock()
        {
            // 예고가 시작된 뒤 표적이 걸어서 닿는 거리(3) 밖으로 나가 섰다 → 대응 창이 열려도 막지 않는다(쿨을 쓰지 않음).
            var walker = new BattleUnitStats(1000, 0, 1f, 3f, 0.1f, 0.2f, 1f, 0f, 1f, guardArt: 15);
            var simulation = CreateSimulation(walker);
            var run = new RunLog();
            TickUntil(simulation, 62, run);
            simulation.SetMoveInput(1, Vector2.right);
            TickUntil(simulation, 90, run);
            simulation.SetMoveInput(1, Vector2.zero);
            TickUntil(simulation, HeavyHitTick, run);

            Assert.AreEqual(0, run.Count(BattleEventKind.Block));
            Assert.AreEqual(1, run.Count(BattleEventKind.Evaded));
        }

        // ── 대시 ──

        [Test]
        public void Dash_HighNimble_EscapesTheReach()
        {
            var run = Run(Dummy(guardArt: 10, nimble: 20, BattlePassive.Dash), HeavyHitTick);

            Assert.AreEqual(ReactTick, run.Single(BattleEventKind.Dash).Tick);
            var evaded = run.Single(BattleEventKind.Evaded);
            Assert.AreEqual(HeavyHitTick, evaded.Tick);
            Assert.AreEqual(1, evaded.SourceId);
            Assert.AreEqual(1, run.Count(BattleEventKind.Hit), "기본 공격 한 번만 맞는다");
        }

        [Test]
        public void Dash_LowNimble_IsCaughtAtTheEdge()
        {
            // 민첩 1 = 1.095 → 1.8 + 1.095 = 2.895 < 3(닿는 거리) → 맞는다. 민첩 20 = 1.95 → 3.75 → 피한다.
            var run = Run(Dummy(guardArt: 10, nimble: 1, BattlePassive.Dash), HeavyHitTick);

            Assert.AreEqual(1, run.Count(BattleEventKind.Dash));
            Assert.AreEqual(0, run.Count(BattleEventKind.Evaded));
            Assert.AreEqual(HeavyDamage, run.Last(BattleEventKind.Hit).Value);
        }

        [Test]
        public void Dash_MovesAwayFromTheAttacker_ByNimbleDistance()
        {
            var simulation = CreateSimulation(Dummy(10, 20, BattlePassive.Dash));
            TickUntil(simulation, HeavyHitTick - 1, null);
            simulation.TryGetUnit(1, out var target);
            Assert.AreEqual(1.8f + 1.95f, target.Position.x, 1e-3f);
            Assert.AreEqual(0f, target.Position.y, 1e-5f);
        }

        [Test]
        public void Dash_FightingKnight_HoldsOutsideUntilTheHeavyLands_ThenFightsAgain()
        {
            // 공격자를 겨누고 싸우던 기사(속도 5)가 대시한 뒤 다시 걸어 들어가면 민첩과 상관없이 맞는다 — 그러지 않고 맞을 때까지 서 있는다.
            var simulation = CreateSimulation(Fighter(guardArt: 10, nimble: 20, BattlePassive.Dash));
            var run = new RunLog();
            TickUntil(simulation, ReactTick + 20, run);

            simulation.TryGetUnit(1, out var knight);
            Assert.IsTrue(knight.IsEvading);
            Assert.AreEqual(BattleUnitActivity.Idle, knight.Activity, "대시를 마치고 서서 공격자를 본다");
            Vector2 heldAt = knight.Position;

            TickUntil(simulation, HeavyHitTick, run);
            Assert.AreEqual(heldAt, knight.Position, "맞는 때까지 다시 걸어 들어가지 않는다");
            Assert.AreEqual(HeavyHitTick, run.Single(BattleEventKind.Evaded).Tick);

            TickUntil(simulation, HeavyHitTick + 2, run);
            Assert.IsFalse(knight.IsEvading);
            Assert.AreEqual(BattleUnitActivity.Chasing, knight.Activity, "강공격이 끝나면 다시 쫓는다");
        }

        [Test]
        public void Dash_FightingKnight_LowNimble_StillCaught()
        {
            var run = Run(Fighter(guardArt: 10, nimble: 1, BattlePassive.Dash), HeavyHitTick);

            Assert.AreEqual(1, run.Count(BattleEventKind.Dash));
            Assert.AreEqual(0, run.Count(BattleEventKind.Evaded));
            Assert.AreEqual(HeavyDamage, run.Last(BattleEventKind.Hit).Value);
        }

        // ── 고르기 · HP 가 낮음 ──

        [Test]
        public void DashAndBlock_BothAvailable_GuardArtWinsTies_LowHpDashes()
        {
            // 방어술 12 · 민첩 12 · HP 넉넉 → 막기.
            var high = Run(Dummy(guardArt: 12, nimble: 12, BattlePassive.Dash), HeavyHitTick);
            Assert.AreEqual(1, high.Count(BattleEventKind.Block));
            Assert.AreEqual(0, high.Count(BattleEventKind.Dash));

            // 같은 기사가 기본 공격 한 번에 HP 30% 아래(100 − 75 = 25) → 대시.
            var low = Run(Dummy(guardArt: 12, nimble: 12, BattlePassive.Dash, maxHp: 100), HeavyHitTick, attackDamage: 75);
            Assert.AreEqual(0, low.Count(BattleEventKind.Block));
            Assert.AreEqual(1, low.Count(BattleEventKind.Dash));
        }

        [Test]
        public void LowHp_IsStrictlyBelowThirtyPercent_ForAnyMaxHp()
        {
            // 딱 30% 는 «낮음»이 아니다(막기) · 그보다 1 아래면 낮음(대시). 실수 곱이면 최대 HP 에 따라 갈렸다.
            foreach (int maxHp in new[] { 10, 50, 100, 200, 1000 })
            {
                int toThirtyPercent = maxHp - maxHp * 3 / 10;
                var exact = Run(Dummy(12, 12, BattlePassive.Dash, maxHp), HeavyHitTick, attackDamage: toThirtyPercent);
                Assert.AreEqual(1, exact.Count(BattleEventKind.Block), $"최대 HP {maxHp} · HP 30%");

                var below = Run(Dummy(12, 12, BattlePassive.Dash, maxHp), HeavyHitTick, attackDamage: toThirtyPercent + 1);
                Assert.AreEqual(1, below.Count(BattleEventKind.Dash), $"최대 HP {maxHp} · HP 30% 아래");
            }
        }

        // ── 패링 ──

        [Test]
        public void Parry_HighGuardAndNimble_ParriesAndStaggersTheAttacker()
        {
            // 성공률 0.6 · 누적 500 + 600 ≥ 1000 → 첫 시도 성공. 피해 25 × 0.1 = 2.5 → 3(0.5 올림).
            var simulation = CreateSimulation(Dummy(20, 20, BattlePassive.Parry));
            var run = new RunLog();
            TickUntil(simulation, HeavyHitTick, run);

            var parried = run.Single(BattleEventKind.Parried);
            Assert.AreEqual(HeavyHitTick, parried.Tick);
            Assert.AreEqual(3, parried.Value);
            Assert.AreEqual(0, run.Count(BattleEventKind.Guarded));

            // 강공격(61 + 72 + 18 = 151틱 끝) 뒤 0.15초(9틱) 더 굳는다 → 다음 휘두르기는 160틱.
            simulation.TryGetUnit(0, out var attacker);
            TickUntil(simulation, 159, run);
            Assert.AreEqual(BattleUnitActivity.Idle, attacker.Activity);
            int serialBefore = attacker.AttackSerial;
            TickUntil(simulation, 160, run);
            Assert.AreEqual(serialBefore + 1, attacker.AttackSerial, "굳음이 끝난 틱에 다시 휘두른다");
        }

        [Test]
        public void Parry_LowChance_FallsBackToNormalBlock()
        {
            // 방어술 12 · 민첩 10 = 천분율 133 → 500 + 133 < 1000 → 실패 → 보통 막기 25 × 0.36 = 9.
            var run = Run(Dummy(guardArt: 12, nimble: 10, BattlePassive.Parry), HeavyHitTick);

            Assert.AreEqual(0, run.Count(BattleEventKind.Parried));
            Assert.AreEqual(9, run.Single(BattleEventKind.Guarded).Value);
        }

        [Test]
        public void Parry_BelowGuardThreshold_NeitherBlocksNorParries()
        {
            var run = Run(Dummy(guardArt: 11, nimble: 20, BattlePassive.Parry), HeavyHitTick);

            Assert.AreEqual(0, run.Count(BattleEventKind.Block) + run.Count(BattleEventKind.Parried));
            Assert.AreEqual(HeavyDamage, run.Last(BattleEventKind.Hit).Value);
        }

        [Test]
        public void Parry_TenAttempts_MatchPlannerAnchors()
        {
            // 🔵 3-41: 방어술 20 · 민첩 20 / 10 / 3 = 10번에 6 / 4 / 3번. 누적 셈(500 에서 시작)이 만드는 차례까지 본다(S = 받아침).
            var cases = new[] { (20, "SFSFSSFSFS"), (10, "FSFSFFSFSF"), (3, "FSFFSFFFSF") };
            foreach (var (nimble, expected) in cases)
            {
                Assert.AreEqual(expected, ParrySequence(nimble, attempts: 10), $"방어술 20 · 민첩 {nimble}");
            }
        }

        [Test]
        public void Parry_NeverHurtsMoreThanANormalBlock()
        {
            // 패링 피해 배율을 0.9 로 넣어도 방어술 20 의 막기 배율(0.2)로 잘린다 → 25 × 0.2 = 5.
            var rules = WithRules(parryDamageScale: 0.9f);
            var simulation = CreateSimulation(Dummy(20, 20, BattlePassive.Parry), heavyRules: rules);
            var run = new RunLog();
            TickUntil(simulation, HeavyHitTick, run);

            Assert.AreEqual(5, run.Single(BattleEventKind.Parried).Value);
        }

        // ── 판 전체 ──

        [Test]
        public void GuardBattle_UsesEveryDefense_AndSameInputGivesSameTrace()
        {
            var run = new RunLog();
            var simulation = CreateScenario(GuardBattle(), reversed: false);
            TickUntil(simulation, 60 * 60, run);

            Assert.Greater(run.Count(BattleEventKind.HeavyStart), 0);
            Assert.Greater(run.Count(BattleEventKind.Block), 0, "막기");
            Assert.Greater(run.Count(BattleEventKind.Guarded), 0, "보통 막기");
            Assert.Greater(run.Count(BattleEventKind.Parried), 0, "받아치기");
            Assert.Greater(run.Count(BattleEventKind.Dash), 0, "대시");
            Assert.Greater(run.Count(BattleEventKind.Evaded), 0, "대시로 피함");

            var first = BattleRegressionRunner.Run(GuardBattle(), 60 * 120);
            var second = BattleRegressionRunner.Run(GuardBattle(), 60 * 120);
            Assert.AreNotEqual(BattleOutcome.Ongoing, first.Outcome, "판이 끝나야 한다");
            Assert.AreEqual(first.TraceHash, second.TraceHash);
        }

        [Test]
        public void GuardBattle_RegistrationOrder_DoesNotChangeTheResult()
        {
            // 등록 차례를 뒤집어도(번호가 바뀌어도) 자리별 결과가 같다 — ①′ 대응 · ④ 타격이 번호 차례에 기대지 않는다.
            var scenario = GuardBattle();
            var forward = CreateScenario(scenario, reversed: false);
            var backward = CreateScenario(scenario, reversed: true);
            var forwardRun = new RunLog();
            var backwardRun = new RunLog();
            TickUntil(forward, 60 * 40, forwardRun);
            TickUntil(backward, 60 * 40, backwardRun);

            int count = scenario.Units.Count;
            for (int slot = 0; slot < count; slot++)
            {
                forward.TryGetUnit(slot, out var a);
                backward.TryGetUnit(count - 1 - slot, out var b);
                Assert.AreEqual(a.Hp, b.Hp, $"자리 {slot} HP");
                Assert.AreEqual(a.Position.x, b.Position.x, 1e-4f, $"자리 {slot} x");
                Assert.AreEqual(a.Position.y, b.Position.y, 1e-4f, $"자리 {slot} y");
            }

            foreach (var kind in new[] { BattleEventKind.Block, BattleEventKind.Dash, BattleEventKind.Guarded, BattleEventKind.Parried, BattleEventKind.Evaded })
                Assert.AreEqual(forwardRun.Count(kind), backwardRun.Count(kind), kind.ToString());

            Assert.Greater(forwardRun.Count(BattleEventKind.Block) + forwardRun.Count(BattleEventKind.Dash), 0, "①′ 가 실제로 돌았다");
        }

        // ── 판 꾸리기 ──

        /// <summary>
        /// 3대3(몸 반경 0 — 겹침 풀기의 실수 덧셈 차례가 끼어들지 않게): 우리 = 막는 기사(방어술 15) · 패링 기사(20 / 20) · 대시 기사(민첩 18)
        /// / 적 = 강공격 하는 기사 셋. 줄마다 거리가 달라 표적 고르기에 동점이 없다.
        /// </summary>
        private static BattleScenario GuardBattle()
        {
            var heavy = new BattleUnitStats(338, 14, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0f, 4f, heavyAttackCooldownSec: 3f);
            return new BattleScenario("GuardBattle", Rules, new[]
            {
                new BattleScenario.Unit(BattleTeam.Ally, new Vector2(-6f, 4f), new BattleUnitStats(338, 14, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0f, 4f, 15, 10)),
                new BattleScenario.Unit(BattleTeam.Ally, new Vector2(-6.5f, 0f), new BattleUnitStats(338, 14, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0f, 4f, 20, 20, BattlePassive.Parry)),
                new BattleScenario.Unit(BattleTeam.Ally, new Vector2(-7f, -4f), new BattleUnitStats(338, 14, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0f, 4f, 10, 18, BattlePassive.Dash)),
                new BattleScenario.Unit(BattleTeam.Enemy, new Vector2(6f, 4f), heavy),
                new BattleScenario.Unit(BattleTeam.Enemy, new Vector2(6.5f, 0f), heavy),
                new BattleScenario.Unit(BattleTeam.Enemy, new Vector2(7f, -4f), heavy),
            });
        }

        private static BattleSimulation CreateScenario(BattleScenario scenario, bool reversed)
        {
            var simulation = new BattleSimulation(scenario.Rules, new TargetScoreSelector(TargetScoreRules.Default), HeavyAttackRules.Default);
            int count = scenario.Units.Count;
            for (int i = 0; i < count; i++)
            {
                var unit = scenario.Units[reversed ? count - 1 - i : i];
                simulation.AddUnit(unit.Team, unit.Position, unit.Stats);
            }

            return simulation;
        }

        /// <summary>허수아비: 공격 0 = 표적을 고르지 않고 서 있는다 · 속도 0 · 몸 반경 0(밀리지 않게).</summary>
        private static BattleUnitStats Dummy(int guardArt, int nimble, BattlePassive passive, int maxHp = 1000)
        {
            return new BattleUnitStats(maxHp, 0, 1f, 0f, 0.1f, 0.2f, 1f, 0f, 1f, guardArt, nimble, passive);
        }

        /// <summary>싸우는 기사: 공격자를 겨누고 친다(공격 3 · 사거리 2 · 속도 5 · 간격 0.5초 · 몸 반경 0).</summary>
        private static BattleUnitStats Fighter(int guardArt, int nimble, BattlePassive passive)
        {
            return new BattleUnitStats(1000, 3, 2f, 5f, 0.1f, 0.2f, 0.5f, 0f, 1f, guardArt, nimble, passive);
        }

        private static HeavyAttackRules WithRules(float blockCooldownSec = 5f, float parryDamageScale = 0.1f)
        {
            var d = HeavyAttackRules.Default;
            return new HeavyAttackRules(d.WindupSec, d.RecoverySec, d.DamageScale, d.ReachScale, d.ReactSec, d.BlockMinGuardArt,
                blockCooldownSec, d.DashCooldownSec, d.DashDistance, d.DashSec, d.LowHpRatio, parryDamageScale, d.ParryStaggerSec,
                d.ParryChargeStart);
        }

        private static BattleSimulation CreateSimulation(BattleUnitStats target, int attackDamage = 10, float attackerSpeed = 0f,
            float heavyCooldownSec = 1f, HeavyAttackRules? heavyRules = null)
        {
            var simulation = new BattleSimulation(Rules, new NearestEnemySelector(), heavyRules ?? HeavyAttackRules.Default);
            var attacker = new BattleUnitStats(100000, attackDamage, 2f, attackerSpeed, 0.1f, 0.2f, 1f, 0f, 1f, heavyAttackCooldownSec: heavyCooldownSec);
            simulation.AddUnit(BattleTeam.Enemy, Vector2.zero, attacker);
            simulation.AddUnit(BattleTeam.Ally, new Vector2(1.8f, 0f), target);
            return simulation;
        }

        private static RunLog Run(BattleUnitStats target, int untilTick, int attackDamage = 10)
        {
            var log = new RunLog();
            TickUntil(CreateSimulation(target, attackDamage), untilTick, log);
            return log;
        }

        // 막기 쿨을 짧게(0.1초) · 강공격 간격 2초로 막은 강공격을 attempts 번 맞혀 받아침(S) · 보통 막기(F)의 차례를 적는다.
        private static string ParrySequence(int nimble, int attempts)
        {
            var simulation = CreateSimulation(Dummy(20, nimble, BattlePassive.Parry, maxHp: 100000), heavyCooldownSec: 2f,
                heavyRules: WithRules(blockCooldownSec: 0.1f));
            var sequence = new System.Text.StringBuilder();
            for (int step = 0; step < 60 * 60 && sequence.Length < attempts; step++)
            {
                simulation.Tick();
                for (int i = 0; i < simulation.EventCount; i++)
                {
                    var battleEvent = simulation.GetEvent(i);
                    if (battleEvent.Kind == BattleEventKind.Parried)
                        sequence.Append('S');
                    else if (battleEvent.Kind == BattleEventKind.Guarded)
                        sequence.Append('F');
                }
            }

            return sequence.ToString();
        }

        private static int CountHitsBy(RunLog run, int sourceId)
        {
            int count = 0;
            foreach (var battleEvent in run.Events)
            {
                if (battleEvent.Kind == BattleEventKind.Hit && battleEvent.SourceId == sourceId)
                    count++;
            }

            return count;
        }

        private static void TickUntil(BattleSimulation simulation, int tick, RunLog log)
        {
            while (simulation.CurrentTick < tick)
            {
                simulation.Tick();
                if (log == null)
                    continue;

                for (int i = 0; i < simulation.EventCount; i++)
                    log.Events.Add(simulation.GetEvent(i));
            }
        }

        private sealed class RunLog
        {
            public readonly List<BattleEvent> Events = new List<BattleEvent>();

            public int Count(BattleEventKind kind)
            {
                int count = 0;
                foreach (var battleEvent in Events)
                {
                    if (battleEvent.Kind == kind)
                        count++;
                }

                return count;
            }

            public BattleEvent Single(BattleEventKind kind)
            {
                Assert.AreEqual(1, Count(kind), $"{kind} 이벤트 수");
                return Last(kind);
            }

            public BattleEvent Last(BattleEventKind kind)
            {
                for (int i = Events.Count - 1; i >= 0; i--)
                {
                    if (Events[i].Kind == kind)
                        return Events[i];
                }

                Assert.Fail($"{kind} 이벤트가 없다");
                return default;
            }
        }
    }
}

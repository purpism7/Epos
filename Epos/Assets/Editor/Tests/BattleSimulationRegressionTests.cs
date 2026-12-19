using System.Collections.Generic;
using NUnit.Framework;
using UnityEngine;

using Battles.Simulation;

namespace Battles.Tests
{
    /// <summary>
    /// 전투 시뮬 회귀 시험 — 결정론 규약 1-7 🔵 «같은 입력 → 같은 결과(바이트까지) · 표현 · 화면 작업 뒤에도 같아야 한다».
    /// Window › General › Test Runner › EditMode 에서 돌린다(장면 · 플레이 없이 1초 안에 끝난다).
    ///
    /// 기준 판의 입력은 장면 · 프리팹 값을 옮겨 적은 고정 값이다(인스펙터 값을 고쳐도 이 시험은 그대로).
    /// 기준 기록(TraceHash)이 어긋나면:
    ///   - 시뮬 규칙을 일부러 바꿨다 → 실패 메시지의 «실제 값»으로 아래 기준 값을 고치고, 커밋에 «기준 다시 적음»을 남긴다.
    ///   - 표현 · 화면 · 도구만 고쳤다 → 시뮬이 표현에 기대게 된 것이다(규약 1-1 위반). 기준을 고치지 말고 원인을 찾는다.
    /// </summary>
    public sealed class BattleSimulationRegressionTests
    {
        // 한 판이 이보다 길면 끝나지 않은 것으로 본다(60틱/초 × 2분).
        private const int MaxTicks = 60 * 120;

        // ── 기준 값(유니티 6000.3.7f1 에디터에서 잰 값) ──
        // 2026-11-29 처음 적음(#5 커밋 563da6f5a — 가장 가까운 적).
        // 2026-11-29 기준 다시 적음: 표적 고르기를 «표적 점수»(판단 명세 3단계 기본꼴)로 바꿈 — Survival · Crowded3v3 이 바뀌고 Mirror3v3 은 그대로.
        // 실수 계산은 실행 환경마다 비트가 다를 수 있다: 같은 코드를 유니티 밖(.NET)에서 돌리면 Survival 은 기록만, Crowded3v3 은 승패까지 달랐다.
        // 그래서 기준은 늘 이 시험을 돌리는 곳(유니티 에디터)에서 잰다. 빌드(IL2CPP 등)에서도 같은지는 아직 재지 않았다.
        private const ulong SurvivalTraceHash = 0x9E0326E41A21A8B7UL;
        private const ulong Mirror3v3TraceHash = 0xC57935EFAC9BDFE8UL;
        private const ulong Crowded3v3TraceHash = 0x7F1D560A75FAFE31UL;

        private static readonly BattleRules Rules = new BattleRules(60, 0.4f);

        // 능력치 = 프리팹 값(SD_Knight_01 · Mon_01 · Mon_02) + 몸 반경 0.8 · 무게 4(인스펙터 기본값).
        private static readonly BattleUnitStats Knight = new BattleUnitStats(338, 14, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f);
        private static readonly BattleUnitStats Mon01 = new BattleUnitStats(120, 6, 2f, 3.5f, 0.15f, 0.333f, 1f, 0.8f, 4f);
        private static readonly BattleUnitStats Mon02 = new BattleUnitStats(250, 12, 2.5f, 2.5f, 0.25f, 0.467f, 1.5f, 0.8f, 4f);

        /// <summary>SurvivalFieldScene 과 같은 판: 기사 하나 대 몬스터 셋(유닛 번호 = 장면의 정렬 순서).</summary>
        private static BattleScenario Survival() => new BattleScenario("Survival", Rules, new[]
        {
            new BattleScenario.Unit(BattleTeam.Ally, new Vector2(0f, 0f), Knight),     // 0 SD_Knight_01
            new BattleScenario.Unit(BattleTeam.Enemy, new Vector2(9f, 3f), Mon01),     // 1 Mon_01_A
            new BattleScenario.Unit(BattleTeam.Enemy, new Vector2(11f, -4f), Mon01),   // 2 Mon_01_B
            new BattleScenario.Unit(BattleTeam.Enemy, new Vector2(-10f, -1f), Mon02),  // 3 Mon_02
        });

        /// <summary>
        /// Battle3v3Scene 의 처음 배치(줄 간격 3): 같은 기사 셋이 거울처럼 마주 선다(편만 다르다).
        /// 장면은 2026-11-29에 줄 간격을 4.5로 넓혔지만, 이 판은 기준 기록을 지키려고 그대로 둔다(규칙 시험이지 장면 시험이 아니다).
        /// </summary>
        private static BattleScenario Mirror3v3() => new BattleScenario("Mirror3v3", Rules, new[]
        {
            new BattleScenario.Unit(BattleTeam.Ally, new Vector2(-6f, 3f), Knight),
            new BattleScenario.Unit(BattleTeam.Ally, new Vector2(-6f, 0f), Knight),
            new BattleScenario.Unit(BattleTeam.Ally, new Vector2(-6f, -3f), Knight),
            new BattleScenario.Unit(BattleTeam.Enemy, new Vector2(6f, 3f), Knight),
            new BattleScenario.Unit(BattleTeam.Enemy, new Vector2(6f, 0f), Knight),
            new BattleScenario.Unit(BattleTeam.Enemy, new Vector2(6f, -3f), Knight),
        });

        /// <summary>적 셋이 몸 반경보다 가깝게 붙어 시작하는 판 — 겹침 밀어내기 · 표적 바꾸기가 기록에 들어간다.</summary>
        private static BattleScenario Crowded3v3() => new BattleScenario("Crowded3v3", Rules, new[]
        {
            new BattleScenario.Unit(BattleTeam.Ally, new Vector2(-6f, 3f), Knight),
            new BattleScenario.Unit(BattleTeam.Ally, new Vector2(-6f, 0f), Knight),
            new BattleScenario.Unit(BattleTeam.Ally, new Vector2(-6f, -3f), Knight),
            new BattleScenario.Unit(BattleTeam.Enemy, new Vector2(6f, 0.5f), Knight),
            new BattleScenario.Unit(BattleTeam.Enemy, new Vector2(6f, 0f), Knight),
            new BattleScenario.Unit(BattleTeam.Enemy, new Vector2(6.5f, -0.5f), Knight),
        });

        [Test]
        public void Survival_MatchesBaseline()
        {
            var result = BattleRegressionRunner.Run(Survival(), MaxTicks);

            // 표적 점수: 기사가 먼저 붙은 Mon_01_A 를 끝까지 쳐서 4.95초에 쓰러뜨리고(가장 가까운 적이던 때는 Mon_01_B 로 바꿔 6.45초)
            // Mon_01_B 9.45초 · Mon_02 18.45초 · 기사 HP 146/338 로 승리(가장 가까운 적이던 때는 134).
            Assert.AreEqual(BattleOutcome.Victory, result.Outcome, Describe("Survival", result));
            Assert.AreEqual(1107, result.OutcomeTick, Describe("Survival", result));
            CollectionAssert.AreEqual(new[] { (297, 1), (567, 2), (1107, 3) }, result.Downs, Describe("Survival", result));
            Assert.AreEqual(146, result.FinalHp[0], Describe("Survival", result));
            AssertTraceHash(SurvivalTraceHash, result, "Survival");
        }

        [Test]
        public void Mirror3v3_MatchesBaseline()
        {
            var result = BattleRegressionRunner.Run(Mirror3v3(), MaxTicks);

            // 같은 기사가 거울처럼 서면 세 쌍이 같은 틱에 함께 쓰러진다 — 결과가 유닛 번호(등록 순서)에 기울지 않는다는 뜻이다.
            Assert.AreEqual(BattleOutcome.Draw, result.Outcome, Describe("Mirror3v3", result));
            Assert.AreEqual(784, result.OutcomeTick, Describe("Mirror3v3", result));
            Assert.AreEqual(6, result.Downs.Count, Describe("Mirror3v3", result));
            foreach (var down in result.Downs)
                Assert.AreEqual(784, down.Tick, Describe("Mirror3v3", result));
            AssertTraceHash(Mirror3v3TraceHash, result, "Mirror3v3");
        }

        [Test]
        public void Crowded3v3_MatchesBaseline()
        {
            var result = BattleRegressionRunner.Run(Crowded3v3(), MaxTicks);

            Assert.AreEqual(BattleOutcome.Defeat, result.Outcome, Describe("Crowded3v3", result));
            Assert.AreEqual(1257, result.OutcomeTick, Describe("Crowded3v3", result));
            CollectionAssert.AreEqual(new[] { (313, 1), (515, 4), (665, 3), (717, 0), (1257, 2) }, result.Downs, Describe("Crowded3v3", result));
            AssertTraceHash(Crowded3v3TraceHash, result, "Crowded3v3");
        }

        [Test]
        public void SameInput_GivesSameTrace()
        {
            foreach (var scenario in new[] { Survival(), Mirror3v3(), Crowded3v3() })
            {
                var first = BattleRegressionRunner.Run(scenario, MaxTicks);
                var second = BattleRegressionRunner.Run(scenario, MaxTicks);

                Assert.AreEqual(first.TraceHash, second.TraceHash, $"{scenario.Name}: 같은 입력인데 기록이 다르다(시뮬 밖의 상태 · 순서에 기댄다).");
            }
        }

        /// <summary>성향 판단을 켜도 성향이 빈 유닛만 있는 판은 기록이 바이트까지 같다(게임은 판단 규칙을 늘 준다 — BattleManager).</summary>
        [Test]
        public void JudgementRules_WithoutDispositions_GiveSameTrace()
        {
            var judgementRules = JudgementRules.CreateDefault(TargetScoreRules.Default);
            foreach (var scenario in new[] { Survival(), Mirror3v3(), Crowded3v3() })
            {
                var withoutJudgement = BattleRegressionRunner.Run(scenario, MaxTicks);
                var withJudgement = BattleRegressionRunner.Run(scenario, MaxTicks, judgementRules);

                Assert.AreEqual(withoutJudgement.TraceHash, withJudgement.TraceHash,
                    $"{scenario.Name}: 성향이 없는데 판단 규칙을 켜자 기록이 달라졌다 — 성향 없는 유닛은 옛 규칙 그대로여야 한다.");
            }
        }

        private static void AssertTraceHash(ulong expected, BattleRunResult result, string name)
        {
            Assert.AreEqual(expected, result.TraceHash,
                $"{name}: 기준 기록과 다르다 — 시뮬 규칙을 일부러 바꿨다면 기준 값을 0x{result.TraceHash:X16}UL 로 고친다. {Describe(name, result)}");
        }

        private static string Describe(string name, BattleRunResult result)
        {
            var downs = new List<string>(result.Downs.Count);
            foreach (var down in result.Downs)
                downs.Add($"{down.Tick}틱 #{down.UnitId}");

            return $"[{name}] 결과 {result.Outcome} @ {result.OutcomeTick}틱 · 쓰러짐 {string.Join(", ", downs)} · 끝 HP {string.Join("/", result.FinalHp)} · 기록 0x{result.TraceHash:X16}";
        }
    }
}

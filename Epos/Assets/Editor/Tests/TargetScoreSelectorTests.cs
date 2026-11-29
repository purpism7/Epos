using System.Collections.Generic;
using NUnit.Framework;
using UnityEngine;

using Battles.Simulation;

namespace Battles.Tests
{
    /// <summary>
    /// 표적 점수 고르기 시험 — 판단 명세 3단계의 기본꼴(성향 · 임무 · 방침 · 외침 없음).
    /// 점수는 명세 ⑤ 시험 케이스의 손 계산(R = 20 · w0 = 거리 1.0 / 잃은 HP 0.3 / 유지 0.2 · margin 5)과 ±0.05 안에서 견준다.
    /// </summary>
    public sealed class TargetScoreSelectorTests
    {
        private const float Tolerance = 0.05f;

        private static readonly BattleUnitStats Stats = new BattleUnitStats(100, 10, 2f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f);

        private static TargetScoreSelector Selector() => new TargetScoreSelector(TargetScoreRules.Default);

        // 명세 시험 1에서 성향 가중을 뺀 쪽: «A 53.3 < B 70.0 → B».
        [Test]
        public void Score_MatchesSpecCase1_WithoutDisposition()
        {
            var selector = Selector();

            Assert.AreEqual(53.3f, selector.ComputeScore(4f, 1f, false), Tolerance);   // A: 거리 4 · hp 100%
            Assert.AreEqual(70.0f, selector.ComputeScore(2f, 0.5f, false), Tolerance); // B: 거리 2 · hp 50%
        }

        // 명세 시험 5 · 8의 `attack` 점수(지금 표적 · 성향 가중 없음).
        [Test]
        public void Score_MatchesSpecCases5And8_AttackOnCurrentTarget()
        {
            var selector = Selector();

            Assert.AreEqual(83.3f, selector.ComputeScore(2f, 0.5f, true), Tolerance);  // 시험 5: (0.9 + 0.15 + 0.2) ÷ 1.5
            Assert.AreEqual(82.3f, selector.ComputeScore(2f, 0.55f, true), Tolerance); // 시험 8: (0.9 + 0.135 + 0.2) ÷ 1.5
        }

        [Test]
        public void Score_DistanceAxisStopsAtZero_BeyondNormalizeRadius()
        {
            var selector = Selector();

            Assert.AreEqual(0f, selector.ComputeScore(25f, 1f, false), Tolerance);
        }

        [Test]
        public void Select_WeakerFartherEnemy_BeatsFullHpNearerEnemy()
        {
            var self = Unit(0, BattleTeam.Ally, 0f, 0f);
            var nearFull = Unit(1, BattleTeam.Enemy, 2f, 0f);          // (0.9) ÷ 1.5 = 60.0
            var farWeak = Unit(2, BattleTeam.Enemy, 3f, 0f, hp: 20);   // (0.85 + 0.3 × 0.8) ÷ 1.5 = 72.7

            Assert.AreEqual(2, Selector().SelectTarget(self, new[] { self, nearFull, farWeak }));
        }

        [Test]
        public void Select_KeepsCurrentTarget_WhenNewBestIsWithinMargin()
        {
            var self = Unit(0, BattleTeam.Ally, 0f, 0f);
            var current = Unit(1, BattleTeam.Enemy, 4f, 0f);           // (0.8 + 0.2) ÷ 1.5 = 66.7
            var other = Unit(2, BattleTeam.Enemy, 1f, 0f, hp: 70);     // (0.95 + 0.09) ÷ 1.5 = 69.3 ≤ 66.7 + 5
            self.TargetId = current.Id;

            Assert.AreEqual(1, Selector().SelectTarget(self, new[] { self, current, other }));
        }

        [Test]
        public void Select_SwitchesTarget_WhenNewBestBeatsCurrentByMoreThanMargin()
        {
            var self = Unit(0, BattleTeam.Ally, 0f, 0f);
            var current = Unit(1, BattleTeam.Enemy, 4f, 0f);           // 66.7
            var other = Unit(2, BattleTeam.Enemy, 1f, 0f, hp: 20);     // (0.95 + 0.24) ÷ 1.5 = 79.3 > 71.7
            self.TargetId = current.Id;

            Assert.AreEqual(2, Selector().SelectTarget(self, new[] { self, current, other }));
        }

        [Test]
        public void Select_Tie_PicksLowerId_RegardlessOfListOrder()
        {
            var self = Unit(0, BattleTeam.Ally, 0f, 0f);
            var upper = Unit(1, BattleTeam.Enemy, 3f, 1f);
            var lower = Unit(2, BattleTeam.Enemy, 3f, -1f);

            Assert.AreEqual(1, Selector().SelectTarget(self, new[] { self, lower, upper }));
        }

        [Test]
        public void Select_IgnoresAlliesAndDownUnits_AndReturnsNoIdWhenNoneLeft()
        {
            var self = Unit(0, BattleTeam.Ally, 0f, 0f);
            var ally = Unit(1, BattleTeam.Ally, 1f, 0f);
            var downEnemy = Unit(2, BattleTeam.Enemy, 1f, 0f);
            downEnemy.Hp = 0;
            downEnemy.IsDown = true;

            Assert.AreEqual(BattleUnit.NoId, Selector().SelectTarget(self, new List<BattleUnit> { self, ally, downEnemy }));
        }

        private static BattleUnit Unit(int id, BattleTeam team, float x, float y, int hp = 100)
        {
            var unit = new BattleUnit(id, team, new Vector2(x, y), Stats, 60, 0);
            unit.Hp = hp;
            return unit;
        }
    }
}

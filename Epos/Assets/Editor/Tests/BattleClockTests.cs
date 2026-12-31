using System.Collections.Generic;
using NUnit.Framework;
using TMPro;
using UnityEditor;

using Battles.Simulation;

namespace Battles.Tests
{
    /// <summary>배속 · 일시정지 · 팀 체력 줄(보기 도구 — 표현 전용).</summary>
    public sealed class BattleClockTests
    {
        private const int TicksPerSecond = 60;
        private const int MaxTicksPerFrame = 3;   // BattleManager 의 따라잡기 한도(0.05초)와 같다
        private const string BattleFontPath = "Assets/3_Resource/Font/NanumGothicBold SDF.asset";

        [TestCase(true, false, 4, 1f, 4f)]
        [TestCase(true, true, 4, 1f, 0f)]
        [TestCase(false, false, 4, 0.3f, 0.3f)]   // 결정타의 느린 장면은 배속에 곱해지지 않는다
        [TestCase(false, true, 4, 1f, 1f)]        // 끝난 판은 멈추지 않고 보통 빠르기로
        public void ScaleOf_SpeedAndPauseOnlyWhileFighting(bool isFighting, bool isPaused, int speed, float slowScale, float expected)
        {
            Assert.AreEqual(expected, BattleClock.ScaleOf(isFighting, isPaused, speed, slowScale));
        }

        [Test]
        public void CycleSpeed_VisitsEverySpeedAndComesBack()
        {
            var clock = new BattleClock();
            int start = clock.Speed;
            var seen = new HashSet<int>();
            for (int i = 0; i < BattleClock.Speeds.Count; i++)
            {
                seen.Add(clock.Speed);
                clock.CycleSpeed();
            }

            CollectionAssert.AreEquivalent(BattleClock.Speeds, seen);
            Assert.AreEqual(start, clock.Speed);
        }

        [Test]
        public void TogglePause_WithoutBattle_StaysRunning()
        {
            var clock = new BattleClock();
            clock.TogglePause();
            Assert.IsFalse(clock.IsPaused);
        }

        [TestCase(0.02f, 1f, 0.02f)]
        [TestCase(0.08f, 4f, 0.02f)]     // 4배속: 읽을거리는 실제 시간만큼만 흐른다
        [TestCase(0f, 0f, 0f)]           // 멈춤: 함께 멈춘다
        [TestCase(0.006f, 0.3f, 0.006f)] // 느린 장면: 함께 느려진다
        public void ReadingDelta_KeepsRealTimeOnlyWhenFast(float deltaTime, float timeScale, float expected)
        {
            Assert.AreEqual(expected, BattleClock.ReadingDelta(deltaTime, timeScale), 1e-6f);
        }

        [TestCase(60)]
        [TestCase(30)]
        public void Accumulator_AtEverySpeed_RunsThatManyTicksPerSecond(int framesPerSecond)
        {
            foreach (int speed in BattleClock.Speeds)
            {
                var accumulator = new TickAccumulator(TicksPerSecond, MaxTicksPerFrame);
                int ticks = 0;
                for (int frame = 0; frame < framesPerSecond; frame++)
                    ticks += accumulator.Advance((float)speed / framesPerSecond, speed);

                Assert.AreEqual(TicksPerSecond * speed, ticks, 1, $"{speed}배속 · {framesPerSecond}프레임");
            }
        }

        [Test]
        public void Accumulator_Paused_RunsNothingAndKeepsPendingTime()
        {
            var accumulator = new TickAccumulator(TicksPerSecond, MaxTicksPerFrame);
            accumulator.Advance(0.5f / TicksPerSecond);
            float pending = accumulator.PendingFraction;

            Assert.AreEqual(0, accumulator.Advance(0f, 0f));
            Assert.AreEqual(pending, accumulator.PendingFraction);
        }

        [Test]
        public void TeamHealth_AddsRatios_NotRawHp()
        {
            var share = new TeamHealthShare();
            share.Add(BattleTeam.Ally, 50, 100);
            share.Add(BattleTeam.Ally, 200, 200);
            share.Add(BattleTeam.Enemy, 0, 100);
            share.Add(BattleTeam.Enemy, 100, 400);

            Assert.AreEqual(0.75f, share.Ally, 1e-5f);
            Assert.AreEqual(0.125f, share.Enemy, 1e-5f);
        }

        [Test]
        public void TeamHealth_SmallerTeam_StartsShorter()
        {
            var share = new TeamHealthShare();
            for (int i = 0; i < 3; i++)
                share.Add(BattleTeam.Ally, 10, 10);
            share.Add(BattleTeam.Enemy, 10, 10);

            Assert.AreEqual(1f, share.Ally, 1e-5f);
            Assert.AreEqual(1f / 3f, share.Enemy, 1e-5f);
        }

        [Test]
        public void TeamHealth_NoUnitsOrBrokenHp_IsZeroNotNaN()
        {
            var share = new TeamHealthShare();
            Assert.AreEqual(0f, share.Ally);

            share.Add(BattleTeam.Ally, 10, 0);
            share.Add(BattleTeam.Ally, -5, 10);
            Assert.AreEqual(0f, share.Ally);
        }

        [Test]
        public void BattleFont_HasEveryButtonGlyph()
        {
            var font = AssetDatabase.LoadAssetAtPath<TMP_FontAsset>(BattleFontPath);
            Assert.IsNotNull(font, BattleFontPath);
            Assert.IsTrue(font.HasCharacters("0123456789배속일시정지RF다시하기편성바꾸기", out List<char> missing), string.Join(",", missing ?? new List<char>()));
        }
    }
}

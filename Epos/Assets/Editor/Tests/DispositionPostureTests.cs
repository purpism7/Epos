using NUnit.Framework;
using UnityEngine;

using Battles.Posture;
using Battles.Simulation;

namespace Battles.Tests
{
    /// <summary>성향 몸짓(표현 전용 · 가장 싼 꼴) 시험 — 그림 없이 몸짓 값만 본다.</summary>
    public sealed class DispositionPostureTests
    {
        private const int Samples = 80;

        private static readonly BattleDisposition[] WithPosture =
        {
            BattleDisposition.Protect, BattleDisposition.HoldLine, BattleDisposition.Rearguard,
            BattleDisposition.NoRetreat, BattleDisposition.Breakthrough,
        };

        private static readonly BattleDisposition[] WithoutPosture =
        {
            BattleDisposition.None, BattleDisposition.Duel, BattleDisposition.Evasive,
            BattleDisposition.Aoe, BattleDisposition.SaveSkill, BattleDisposition.Pursuit,
        };

        [Test]
        public void DispositionsWithoutPosture_StayStill()
        {
            foreach (var disposition in WithoutPosture)
            {
                Assert.IsFalse(DispositionPosture.HasPosture(disposition), disposition.ToString());
                for (int i = 0; i <= Samples; i++)
                {
                    float t = i / (float)Samples;
                    AssertIdentity(DispositionPosture.Habit(disposition, t), disposition + " habit");
                    AssertIdentity(DispositionPosture.WalkStart(disposition, t, 1f), disposition + " walk start");
                }
            }
        }

        [Test]
        public void FiveDispositions_MoveWithinSmallBounds_AndLoopSmoothly()
        {
            foreach (var disposition in WithPosture)
            {
                Assert.IsTrue(DispositionPosture.HasPosture(disposition), disposition.ToString());
                bool moved = false;
                for (int i = 0; i <= Samples; i++)
                {
                    var habit = DispositionPosture.Habit(disposition, i / (float)Samples);
                    AssertSmall(habit, disposition + " habit");
                    moved |= !IsIdentity(habit);
                }

                Assert.IsTrue(moved, disposition + " 의 버릇이 한 박자 동안 한 번도 움직이지 않음");

                // 박자의 끝과 다음 박자의 시작이 이어진다(되풀이할 때 튀지 않게).
                AssertClose(DispositionPosture.Habit(disposition, 0f), DispositionPosture.Habit(disposition, 0.9999f), disposition + " loop");
            }
        }

        [Test]
        public void FiveHabits_AreTellApart()
        {
            var signatures = new Vector4[WithPosture.Length];
            for (int d = 0; d < WithPosture.Length; d++)
            {
                for (int i = 0; i < Samples; i++)
                {
                    var habit = DispositionPosture.Habit(WithPosture[d], i / (float)Samples);
                    signatures[d] += new Vector4(Mathf.Abs(habit.OffsetX), Mathf.Abs(habit.OffsetY), Mathf.Abs(habit.Tilt) / 30f,
                        Mathf.Abs(habit.ScaleX - 1f) + Mathf.Abs(habit.ScaleY - 1f));
                }
            }

            for (int a = 0; a < WithPosture.Length; a++)
                for (int b = a + 1; b < WithPosture.Length; b++)
                    Assert.Greater((signatures[a] - signatures[b]).magnitude, 0.05f, $"{WithPosture[a]} 와 {WithPosture[b]} 의 버릇이 거의 같음");
        }

        [Test]
        public void WalkStart_BeginsAndEndsStill_AndMirrorsWithFacing()
        {
            foreach (var disposition in WithPosture)
            {
                AssertIdentity(DispositionPosture.WalkStart(disposition, 0f, 1f), disposition + " start");
                AssertIdentity(DispositionPosture.WalkStart(disposition, 1f, 1f), disposition + " end");

                bool moved = false;
                for (int i = 1; i < Samples; i++)
                {
                    float progress = i / (float)Samples;
                    var right = DispositionPosture.WalkStart(disposition, progress, 1f);
                    var left = DispositionPosture.WalkStart(disposition, progress, -1f);
                    AssertSmall(right, disposition + " walk start");
                    Assert.AreEqual(right.OffsetX, -left.OffsetX, 1e-5f, disposition + " 좌우 자리");
                    Assert.AreEqual(right.Tilt, -left.Tilt, 1e-5f, disposition + " 좌우 기울기");
                    Assert.AreEqual(right.OffsetY, left.OffsetY, 1e-5f, disposition + " 높이");
                    moved |= !IsIdentity(right);
                }

                Assert.IsTrue(moved, disposition + " 의 첫 동작이 없음");
            }
        }

        // 몸 전체가 빨리 흔들리면 잔상처럼 여러 개로 보인다(12-20 플레이 판정) — 버릇(가장 짧은 박자) · 첫 동작 모두 빠르기 상한 안.
        [Test]
        public void HabitsAndWalkStarts_NeverMoveFasterThanCaps()
        {
            const int Steps = 2000;
            const float ShortestBeatSec = 3.6f;
            foreach (var disposition in WithPosture)
            {
                var previousHabit = DispositionPosture.Habit(disposition, 0f);
                var previousStart = DispositionPosture.WalkStart(disposition, 0f, 1f);
                for (int i = 1; i <= Steps; i++)
                {
                    float t = i / (float)Steps;
                    var habit = DispositionPosture.Habit(disposition, t);
                    AssertWithinCaps(previousHabit, habit, ShortestBeatSec / Steps, disposition + " habit");
                    previousHabit = habit;

                    var start = DispositionPosture.WalkStart(disposition, Mathf.Min(t, 0.99999f), 1f);
                    AssertWithinCaps(previousStart, start, DispositionPosture.WalkStartSec / Steps, disposition + " walk start");
                    previousStart = start;
                }
            }
        }

        [Test]
        public void StepToward_NeverJumpsInOneFrame_AndArrives()
        {
            var target = new PostureSample(0.5f, -0.3f, 40f, 1.3f, 0.8f);
            var shown = PostureSample.Identity;
            const float FrameSec = 1f / 60f;
            for (int frame = 0; frame < 600 && !DispositionPosture.IsSame(shown, target); frame++)
            {
                var next = DispositionPosture.StepToward(shown, target, FrameSec);
                AssertWithinCaps(shown, next, FrameSec, "step");
                shown = next;
            }

            Assert.IsTrue(DispositionPosture.IsSame(shown, target), "끝내 바라는 몸짓에 닿아야 함");
            Assert.IsTrue(DispositionPosture.IsSame(DispositionPosture.StepToward(shown, PostureSample.Identity, 0f), shown), "멈춘 프레임에는 그대로");

            // 한 번에 되돌아가지 않는다(쓰러짐 · 하는 일이 바뀜).
            var back = DispositionPosture.StepToward(shown, PostureSample.Identity, FrameSec);
            Assert.IsFalse(DispositionPosture.IsSame(back, PostureSample.Identity), "한 프레임에 원래대로 건너뜀");
        }

        [Test]
        public void Weight_FollowsActivity_AndBeatsDifferPerUnit()
        {
            Assert.AreEqual(1f, DispositionPosture.WeightFor(BattleUnitActivity.Idle));
            Assert.AreEqual(DispositionPosture.MovingWeight, DispositionPosture.WeightFor(BattleUnitActivity.Chasing));
            Assert.AreEqual(DispositionPosture.MovingWeight, DispositionPosture.WeightFor(BattleUnitActivity.Moving));
            Assert.AreEqual(0f, DispositionPosture.WeightFor(BattleUnitActivity.Attacking));
            Assert.AreEqual(0f, DispositionPosture.WeightFor(BattleUnitActivity.Blocking));
            Assert.AreEqual(0f, DispositionPosture.WeightFor(BattleUnitActivity.Down));

            for (int id = 0; id < 12; id++)
            {
                float beat = DispositionPosture.BeatSec(id);
                Assert.That(beat, Is.InRange(3.6f, 4.4f));
                Assert.AreEqual(beat, DispositionPosture.BeatSec(id));
                Assert.That(DispositionPosture.PhaseOffset(id), Is.InRange(0f, 1f));
            }

            Assert.AreNotEqual(DispositionPosture.BeatSec(0), DispositionPosture.BeatSec(1));
        }

        private static bool IsIdentity(in PostureSample sample)
        {
            return Mathf.Abs(sample.OffsetX) < 1e-5f && Mathf.Abs(sample.OffsetY) < 1e-5f && Mathf.Abs(sample.Tilt) < 1e-4f
                && Mathf.Abs(sample.ScaleX - 1f) < 1e-5f && Mathf.Abs(sample.ScaleY - 1f) < 1e-5f;
        }

        private static void AssertIdentity(in PostureSample sample, string what)
        {
            Assert.IsTrue(IsIdentity(sample), $"{what}: 움직이지 않아야 함 ({sample.OffsetX}, {sample.OffsetY}, {sample.Tilt}, {sample.ScaleX}, {sample.ScaleY})");
        }

        // 몸짓은 작게: 자리는 몸 높이의 15% 안 · 기울기 12도 안 · 크기 ±15% 안.
        private static void AssertSmall(in PostureSample sample, string what)
        {
            Assert.That(Mathf.Abs(sample.OffsetX), Is.LessThanOrEqualTo(0.15f), what + " 좌우");
            Assert.That(Mathf.Abs(sample.OffsetY), Is.LessThanOrEqualTo(0.15f), what + " 위아래");
            Assert.That(Mathf.Abs(sample.Tilt), Is.LessThanOrEqualTo(12f), what + " 기울기");
            Assert.That(sample.ScaleX, Is.InRange(0.85f, 1.15f), what + " 가로 크기");
            Assert.That(sample.ScaleY, Is.InRange(0.85f, 1.15f), what + " 세로 크기");
        }

        private static void AssertWithinCaps(in PostureSample from, in PostureSample to, float seconds, string what)
        {
            const float Slack = 1.001f;
            Assert.That(Mathf.Abs(to.OffsetX - from.OffsetX), Is.LessThanOrEqualTo(DispositionPosture.MaxOffsetPerSec * seconds * Slack), what + " 좌우 빠르기");
            Assert.That(Mathf.Abs(to.OffsetY - from.OffsetY), Is.LessThanOrEqualTo(DispositionPosture.MaxOffsetPerSec * seconds * Slack), what + " 위아래 빠르기");
            Assert.That(Mathf.Abs(to.Tilt - from.Tilt), Is.LessThanOrEqualTo(DispositionPosture.MaxTiltPerSec * seconds * Slack), what + " 기울기 빠르기");
            Assert.That(Mathf.Abs(to.ScaleX - from.ScaleX), Is.LessThanOrEqualTo(DispositionPosture.MaxScalePerSec * seconds * Slack), what + " 가로 크기 빠르기");
            Assert.That(Mathf.Abs(to.ScaleY - from.ScaleY), Is.LessThanOrEqualTo(DispositionPosture.MaxScalePerSec * seconds * Slack), what + " 세로 크기 빠르기");
        }

        private static void AssertClose(in PostureSample a, in PostureSample b, string what)
        {
            Assert.AreEqual(a.OffsetX, b.OffsetX, 0.002f, what);
            Assert.AreEqual(a.OffsetY, b.OffsetY, 0.002f, what);
            Assert.AreEqual(a.Tilt, b.Tilt, 0.05f, what);
            Assert.AreEqual(a.ScaleX, b.ScaleX, 0.002f, what);
            Assert.AreEqual(a.ScaleY, b.ScaleY, 0.002f, what);
        }
    }
}

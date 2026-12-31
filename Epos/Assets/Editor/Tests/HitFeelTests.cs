using NUnit.Framework;
using UnityEngine;

using Battles.HitFeel;
using Battles.Simulation;

namespace Battles.Tests
{
    /// <summary>타격감(표현 전용) 시험 — 적중 고르기 · 큰 순간의 몫 · 값과 곡선. 그림 없이 계산만 본다.</summary>
    public sealed class HitFeelTests
    {
        private const int Caster = 0;
        private const int Responder = 1;
        private const int Enemy = 3;
        private const int OtherEnemy = 4;

        private static readonly HitFeelLevel[] Levels = { HitFeelLevel.Off, HitFeelLevel.Weak, HitFeelLevel.Mid, HitFeelLevel.Strong };
        private static readonly HitFeelTier[] Tiers = { HitFeelTier.Ultimate, HitFeelTier.Combo, HitFeelTier.Finisher };

        private static BattleEvent Event(BattleEventKind kind, int tick, int source, int target, int value = 0, Vector2 position = default)
            => new BattleEvent(kind, tick, source, target, value, position);

        [Test]
        public void Recorder_KeepsOnlyUltimateAndComboHits()
        {
            var recorder = new HitFeelRecorder();
            foreach (BattleEventKind kind in System.Enum.GetValues(typeof(BattleEventKind)))
            {
                if (kind != BattleEventKind.UltHit)
                    recorder.Record(Event(kind, 1, Caster, Enemy, 10));
            }

            Assert.AreEqual(0, recorder.Strikes.Count, "궁극기 · 연계기 적중이 아니면 타격감이 없다");

            recorder.Record(Event(BattleEventKind.UltHit, 2, Caster, Enemy, 26));
            Assert.AreEqual(1, recorder.Strikes.Count);
            Assert.AreEqual(26, recorder.Strikes[0].Damage);
            Assert.IsFalse(recorder.Strikes[0].IsCombo);

            recorder.Clear();
            Assert.AreEqual(0, recorder.Strikes.Count);
        }

        [Test]
        public void Recorder_FollowUp_MarksOnlyTheResponderHitsOfThatTick()
        {
            var aim = new Vector2(5f, 2f);
            var recorder = new HitFeelRecorder();
            recorder.Record(Event(BattleEventKind.UltHit, 10, Caster, Enemy, 30));
            recorder.Record(Event(BattleEventKind.Combo, 10, Responder, Caster, (int)ComboAction.Follow, aim));
            recorder.Record(Event(BattleEventKind.UltHit, 10, Responder, Enemy, 15));
            recorder.Record(Event(BattleEventKind.UltHit, 40, Responder, Enemy, 30));   // 나중에 제 궁극기로 친 것

            Assert.IsFalse(recorder.Strikes[0].IsCombo, "궁극기를 쓴 기사의 타격");
            Assert.IsTrue(recorder.Strikes[1].IsCombo, "따라 찍은 타격");
            Assert.IsTrue(recorder.Strikes[1].IsFollowUp);
            Assert.AreEqual(aim, recorder.Strikes[1].Center);
            Assert.IsFalse(recorder.Strikes[2].IsCombo, "다음 틱에는 연계가 이어지지 않는다");
        }

        [Test]
        public void Recorder_Widen_MarksTheCasterHitsOfThatTick()
        {
            var recorder = new HitFeelRecorder();
            recorder.Record(Event(BattleEventKind.UltHit, 5, Caster, Enemy, 30));
            recorder.Record(Event(BattleEventKind.UltHit, 9, Caster, Enemy, 30));
            recorder.Record(Event(BattleEventKind.UltHit, 9, Caster, OtherEnemy, 30));
            recorder.Record(Event(BattleEventKind.Combo, 9, Responder, Caster, (int)ComboAction.Widen));

            Assert.IsFalse(recorder.Strikes[0].IsCombo, "앞 틱의 타격");
            Assert.IsTrue(recorder.Strikes[1].IsCombo);
            Assert.IsTrue(recorder.Strikes[2].IsCombo);
            Assert.IsFalse(recorder.Strikes[1].IsFollowUp, "친 것은 궁극기를 쓴 기사다");
        }

        [Test]
        public void BigMoments_KeepOneForTheFinisher()
        {
            const int ticksPerSecond = 60;
            var budget = new BigMomentBudget(ticksPerSecond);

            Assert.IsTrue(budget.TryTakeCombo(100));
            Assert.IsTrue(budget.TryTakeCombo(110), "바로 이어진 적중은 같은 장면");
            Assert.IsTrue(budget.TryTakeCombo(400));
            Assert.IsFalse(budget.TryTakeCombo(800), "하나는 결정타 몫으로 남긴다");
            Assert.IsFalse(budget.TryTakeCombo(810), "낮춘 장면이 이어지면 그대로 낮다");

            budget.Reset();
            Assert.IsTrue(budget.TryTakeCombo(100), "새 판은 처음부터");
        }

        [Test]
        public void Off_ShowsNothing()
        {
            foreach (var tier in Tiers)
            {
                Assert.AreEqual(0f, HitFeelTuning.StopSec(HitFeelLevel.Off, tier));
                Assert.AreEqual(0f, HitFeelTuning.ShakeShare(HitFeelLevel.Off, tier));
                Assert.AreEqual(0, HitFeelTuning.DebrisCount(HitFeelLevel.Off, tier));
                Assert.AreEqual(0f, HitFeelTuning.WaveRadius(HitFeelLevel.Off, tier));
            }

            Assert.AreEqual(0f, HitFeelTuning.FlashSec(HitFeelLevel.Off));
            Assert.AreEqual(0f, HitFeelTuning.KnockDistance(HitFeelLevel.Off));
            Assert.AreEqual(0f, HitFeelTuning.SlowSec(HitFeelLevel.Off));
            Assert.AreEqual(1f, HitFeelTuning.SlowScale(HitFeelLevel.Off));
            Assert.AreEqual(1f, HitFeelTuning.NumberScale(HitFeelLevel.Off));
        }

        [Test]
        public void StrongerLevelAndTier_AreNeverWeaker()
        {
            for (int i = 1; i < Levels.Length; i++)
            {
                HitFeelLevel weaker = Levels[i - 1], stronger = Levels[i];
                foreach (var tier in Tiers)
                {
                    Assert.Greater(HitFeelTuning.StopSec(stronger, tier), HitFeelTuning.StopSec(weaker, tier));
                    Assert.Greater(HitFeelTuning.ShakeShare(stronger, tier), HitFeelTuning.ShakeShare(weaker, tier));
                    Assert.Greater(HitFeelTuning.DebrisCount(stronger, tier), HitFeelTuning.DebrisCount(weaker, tier));
                    Assert.GreaterOrEqual(HitFeelTuning.WaveRadius(stronger, tier), HitFeelTuning.WaveRadius(weaker, tier));
                }

                Assert.Greater(HitFeelTuning.StopSec(stronger, HitFeelTier.Combo), HitFeelTuning.StopSec(stronger, HitFeelTier.Ultimate));
                Assert.Greater(HitFeelTuning.ShakeShare(stronger, HitFeelTier.Combo), HitFeelTuning.ShakeShare(stronger, HitFeelTier.Ultimate));
                Assert.Greater(HitFeelTuning.ShakeShare(stronger, HitFeelTier.Finisher), HitFeelTuning.ShakeShare(stronger, HitFeelTier.Combo));
                Assert.Greater(HitFeelTuning.WaveRadius(stronger, HitFeelTier.Combo), HitFeelTuning.WaveRadius(stronger, HitFeelTier.Ultimate));
                Assert.Greater(HitFeelTuning.WaveRadius(stronger, HitFeelTier.Finisher), HitFeelTuning.WaveRadius(stronger, HitFeelTier.Combo));
                Assert.LessOrEqual(HitFeelTuning.StopSec(stronger, HitFeelTier.Combo), 0.2f, "0.2초를 넘기면 끊김으로 보인다");
            }
        }

        [Test]
        public void Curves_StartRightAndEndAtZero()
        {
            Assert.AreEqual(1f, HitFeelTuning.Flash(0f, 0.08f, 1f), 1e-4f);
            Assert.AreEqual(0f, HitFeelTuning.Flash(0.08f, 0.08f, 1f));
            Assert.AreEqual(0f, HitFeelTuning.Flash(-1f, 0.08f, 1f));

            Assert.AreEqual(0f, HitFeelTuning.Knock(0f, 0.2f, 0.5f));
            Assert.AreEqual(0.5f, HitFeelTuning.Knock(0.2f * HitFeelTuning.KnockOutShare, 0.2f, 0.5f), 1e-3f);
            Assert.AreEqual(0f, HitFeelTuning.Knock(0.2f, 0.2f, 0.5f));
            Assert.Less(HitFeelTuning.Knock(0.199f, 0.2f, 0.5f), 0.01f, "돌아온 끝이 튀지 않는다");

            Assert.AreEqual(1f, HitFeelTuning.CatchUpLeft(0f), 1e-4f);
            Assert.AreEqual(0f, HitFeelTuning.CatchUpLeft(HitFeelTuning.CatchUpSec));

            for (int i = 0; i <= 40; i++)
                Assert.LessOrEqual(HitFeelTuning.Shake(i * 0.01f, 0.24f).magnitude, 1.2f);
            Assert.AreEqual(Vector2.zero, HitFeelTuning.Shake(0.24f, 0.24f));
        }

        [Test]
        public void KnockDirection_PointsAwayFromTheBlow()
        {
            Assert.AreEqual(Vector2.right, HitFeelTuning.KnockDirection(Vector2.zero, Vector2.zero, new Vector2(3f, 0f)));
            Assert.AreEqual(Vector2.up, HitFeelTuning.KnockDirection(new Vector2(3f, 3f), new Vector2(3f, 0f), new Vector2(3f, 3f)), "때린 곳과 겹치면 때린 기사에게서");
            Assert.AreEqual(Vector2.right, HitFeelTuning.KnockDirection(Vector2.zero, Vector2.zero, Vector2.zero), "모두 겹치면 오른쪽");
        }

        [Test]
        public void Hush_ComesFastAndLeavesSlowly()
        {
            float hush = 0f;
            for (float t = 0f; t < HitFeelTuning.HushInSec; t += 0.01f)
                hush = HitFeelTuning.StepHush(hush, 0.5f, 0.01f);
            Assert.AreEqual(1f, hush, 1e-4f, "맞는 순간 바로 물러난다");
            Assert.AreEqual(1f, HitFeelTuning.StepHush(hush, 0.01f, 0.01f), "남은 시간이 있으면 그대로");

            float leaving = HitFeelTuning.StepHush(hush, 0f, 0.01f);
            Assert.Less(leaving, 1f);
            Assert.Greater(leaving, 0.9f, "천천히 돌아온다");
            Assert.AreEqual(0f, HitFeelTuning.StepHush(leaving, 0f, 1f));
        }

        [Test]
        public void Settings_EachEffectIsSetAlone()
        {
            foreach (HitFeelEffect effect in System.Enum.GetValues(typeof(HitFeelEffect)))
            {
                var settings = new HitFeelSettings();
                settings.Set(effect, HitFeelLevel.Strong);
                foreach (HitFeelEffect other in System.Enum.GetValues(typeof(HitFeelEffect)))
                    Assert.AreEqual(other == effect ? HitFeelLevel.Strong : HitFeelLevel.Mid, settings.Get(other), $"{effect} → {other}");

                var copy = new HitFeelSettings();
                copy.CopyFrom(settings);
                Assert.AreEqual(HitFeelLevel.Strong, copy.Get(effect));
            }
        }

        [Test]
        public void SavedSettings_ComeBack_AndBrokenOnesAreIgnored()
        {
            var chosen = new HitFeelSettings { hitStop = HitFeelLevel.Off, shake = HitFeelLevel.Weak, shockwave = HitFeelLevel.Strong };
            var loaded = new HitFeelSettings();
            Assert.IsTrue(HitFeelSettingsStore.TryApply(loaded, JsonUtility.ToJson(chosen)));
            foreach (HitFeelEffect effect in System.Enum.GetValues(typeof(HitFeelEffect)))
                Assert.AreEqual(chosen.Get(effect), loaded.Get(effect));

            Assert.IsFalse(HitFeelSettingsStore.TryApply(loaded, "{깨진 글"));
            Assert.IsTrue(HitFeelSettingsStore.TryApply(loaded, "{\"hitStop\":9}"));
            Assert.AreEqual(HitFeelLevel.Off, loaded.hitStop, "모르는 세기는 지금 값을 지킨다");
            Assert.AreEqual(HitFeelLevel.Strong, loaded.shockwave);
        }

        [Test]
        public void Sound_FollowsLevel_AndDoesNotPileUp()
        {
            Assert.AreEqual(0f, HitFeelTuning.SoundVolume(HitFeelLevel.Off));
            Assert.Less(HitFeelTuning.SoundVolume(HitFeelLevel.Weak), HitFeelTuning.SoundVolume(HitFeelLevel.Mid));
            Assert.Less(HitFeelTuning.SoundVolume(HitFeelLevel.Mid), HitFeelTuning.SoundVolume(HitFeelLevel.Strong));

            Assert.IsFalse(HitFeelTuning.CanPlaySound(0.05f, HitFeelTier.Ultimate, HitFeelTier.Ultimate), "잇따라 맞으면 한 번만");
            Assert.IsTrue(HitFeelTuning.CanPlaySound(0.2f, HitFeelTier.Ultimate, HitFeelTier.Combo));
            Assert.IsTrue(HitFeelTuning.CanPlaySound(0f, HitFeelTier.Finisher, HitFeelTier.Combo), "더 센 것은 언제나");

            for (int i = 0; i < 20; i++)
            {
                Assert.That(HitFeelTuning.SoundPitch(i), Is.InRange(0.9f, 1.1f));
                Assert.AreNotEqual(HitFeelTuning.SoundPitch(i), HitFeelTuning.SoundPitch(i + 1));
            }
        }

        [Test]
        public void SoundBank_HasAClipForEveryTier()
        {
            var bank = Resources.Load<HitFeelSoundBank>(HitFeelSoundBank.ResourcePath);
            Assert.IsNotNull(bank);
            foreach (HitFeelTier tier in System.Enum.GetValues(typeof(HitFeelTier)))
            {
                Assert.Greater(bank.Strikes(tier).Count, 0, tier.ToString());
                CollectionAssert.AllItemsAreNotNull(bank.Strikes(tier));
            }

            Assert.Greater(bank.Armor.Count, 0);
            CollectionAssert.AllItemsAreNotNull(bank.Armor);
        }
    }
}

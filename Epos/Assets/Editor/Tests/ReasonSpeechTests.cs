using System.Collections.Generic;
using NUnit.Framework;
using TMPro;
using UnityEditor;
using UnityEngine;

using Battles.Simulation;
using Battles.Speech;

namespace Battles.Tests
{
    /// <summary>까닭 말풍선(«판단이 읽히게 한 장» 시험 A ⚑) — 문구 표의 낱말 규칙 · 차례 · 상한. 표현 전용이라 시뮬 · 골든과 상관없다.</summary>
    public sealed class ReasonSpeechTests
    {
        private const int TicksPerSecond = 60;
        private const string BattleFontPath = "Assets/3_Resource/Font/NanumGothicBold SDF.asset";

        private static IEnumerable<BattleDisposition> Dispositions()
        {
            for (int d = 1; d < JudgementRules.DispositionCount; d++)
                yield return (BattleDisposition)d;
        }

        private static IEnumerable<SpeechTrigger> Triggers()
        {
            foreach (SpeechTrigger trigger in System.Enum.GetValues(typeof(SpeechTrigger)))
            {
                if (trigger != SpeechTrigger.None)
                    yield return trigger;
            }
        }

        // ── 문구 표 ──

        [Test]
        public void Table_EveryDispositionAndTrigger_HasThreeDistinctLines()
        {
            foreach (var disposition in Dispositions())
            {
                foreach (var trigger in Triggers())
                {
                    var lines = ReasonSpeechTable.Lines(disposition, trigger);
                    Assert.AreEqual(ReasonSpeechTable.LinesPerTrigger, lines.Count, $"{disposition} · {trigger}");
                    Assert.AreEqual(lines.Count, new HashSet<string>(lines).Count, $"{disposition} · {trigger}: 같은 문구가 겹친다");
                }
            }
        }

        [Test]
        public void Table_LinesFollowLengthRules()
        {
            // 보통 6자 · 외침 5자 · 속말(«…» 포함) 5자 · 최대 8자 — 띄어쓰기 · 문장부호는 세지 않는다.
            foreach (var disposition in Dispositions())
            {
                foreach (var trigger in Triggers())
                {
                    var form = ReasonSpeechTable.FormOf(trigger);
                    int limit = form == SpeechForm.Normal ? 6 : 5;
                    foreach (string line in ReasonSpeechTable.Lines(disposition, trigger))
                    {
                        int count = CountLetters(line, form == SpeechForm.Whisper);
                        Assert.LessOrEqual(count, limit, $"«{line}»({disposition} · {trigger} · {form})");
                        Assert.LessOrEqual(count, 8, $"«{line}»");
                    }
                }
            }
        }

        [Test]
        public void Table_BattleFontHasEveryGlyph()
        {
            var font = AssetDatabase.LoadAssetAtPath<TMP_FontAsset>(BattleFontPath);
            Assert.IsNotNull(font, BattleFontPath);

            foreach (var disposition in Dispositions())
            {
                foreach (var trigger in Triggers())
                {
                    foreach (string line in ReasonSpeechTable.Lines(disposition, trigger))
                        Assert.IsTrue(font.HasCharacters(line, out List<char> missing), $"«{line}»: 글꼴에 없는 글자 {string.Join(",", missing ?? new List<char>())}");
                }
            }
        }

        [TestCase(IntentReason.Nearest, BattleDisposition.Duel, SpeechTrigger.None)]
        [TestCase(IntentReason.Retreat, BattleDisposition.Evasive, SpeechTrigger.None)]
        [TestCase(IntentReason.Ranged, BattleDisposition.Rearguard, SpeechTrigger.None)]
        [TestCase(IntentReason.Hold, BattleDisposition.HoldLine, SpeechTrigger.Hold)]
        [TestCase(IntentReason.Hold, BattleDisposition.Rearguard, SpeechTrigger.Rear)]
        [TestCase(IntentReason.Fleeing, BattleDisposition.Pursuit, SpeechTrigger.Chase)]
        [TestCase(IntentReason.Help, BattleDisposition.HoldLine, SpeechTrigger.Help)]
        [TestCase(IntentReason.Counter, BattleDisposition.Protect, SpeechTrigger.Counter)]
        [TestCase(IntentReason.Together, BattleDisposition.Duel, SpeechTrigger.Together)]
        [TestCase(IntentReason.Wary, BattleDisposition.Aoe, SpeechTrigger.Wary)]
        public void TriggerOf_MapsReason(IntentReason reason, BattleDisposition disposition, SpeechTrigger expected)
        {
            Assert.AreEqual(expected, ReasonSpeechTable.TriggerOf(reason, disposition));
        }

        [Test]
        public void TriggerOf_JoiningTeammateOnNearestEnemy_IsTogether()
        {
            Assert.AreEqual(SpeechTrigger.Together, ReasonSpeechTable.TriggerOf(IntentReason.Nearest, BattleDisposition.HoldLine, joinsTeammate: true));

            // 다른 까닭이 있으면 그 까닭을 말한다.
            Assert.AreEqual(SpeechTrigger.Weakest, ReasonSpeechTable.TriggerOf(IntentReason.Weakest, BattleDisposition.HoldLine, joinsTeammate: true));
        }

        // ── 자리 고르기(말한 기사는 (0, 0) · 아군) ──

        private static readonly Vector2 BubbleSize = new Vector2(5f, 1.2f);
        private static readonly Rect WideView = new Rect(-50f, -50f, 100f, 100f);

        private static SpeechSpot ChooseSpot(SpeechSpot? current, bool aboveOnly, Rect view, params Vector2[] otherFeet)
        {
            return SpeechBubblePlacement.Choose(current, Vector2.zero, SpeechBubblePlacement.BodyHeight, BubbleSize, -1f, 0.6f, aboveOnly, otherFeet, new List<Rect>(), view);
        }

        [Test]
        public void Placement_Alone_StaysAboveOwnSide()
        {
            Assert.AreEqual(SpeechSpot.Above, ChooseSpot(null, false, WideView));
        }

        [Test]
        public void Placement_NeighbourBehind_MovesBesideTheFace()
        {
            // 바로 위 · 진영 쪽에 동료가 서 있다 → 머리 위 자리는 동료를 가린다.
            Assert.AreEqual(SpeechSpot.Beside, ChooseSpot(null, false, WideView, new Vector2(-2f, 3f)));
            // 속말은 얼굴 옆에 서지 않는다.
            Assert.IsFalse(SpeechBubblePlacement.IsBeside(ChooseSpot(null, true, WideView, new Vector2(-2f, 3f))));
        }

        [Test]
        public void Placement_NeverSitsOnAnotherKnightsHead_WhenAvoidable()
        {
            // 진영 쪽 옆에 다른 기사가 나란히 섰다: 머리 위 자리는 몸을 가리지 않아도 그 기사의 말로 읽힌다.
            Assert.AreEqual(SpeechSpot.AboveOther, ChooseSpot(null, false, WideView, new Vector2(-3f, 0f)));
        }

        [Test]
        public void Placement_SmallGain_KeepsCurrentSpot()
        {
            Assert.AreEqual(SpeechSpot.Beside, ChooseSpot(SpeechSpot.Beside, false, WideView));
        }

        [Test]
        public void Placement_WhileShown_NeverCrossesToTheOtherSide()
        {
            // 진영 쪽이 동료들로 꽉 찼다: 새로 띄우면 맞은쪽, 이미 떠 있으면 제 쪽 안에서만.
            var crowd = new[] { new Vector2(-2f, 3f), new Vector2(-4f, 3f), new Vector2(-2f, 0f), new Vector2(-4f, 0f), new Vector2(-2f, 6f), new Vector2(-4f, 6f) };
            Assert.AreEqual(SpeechSpot.AboveOther, ChooseSpot(null, false, WideView, crowd));
            Assert.AreEqual(-1f, SpeechBubblePlacement.SideOf(ChooseSpot(SpeechSpot.Above, false, WideView, crowd), -1f));
        }

        [Test]
        public void Placement_AvoidsLeavingTheView()
        {
            // 왼쪽 끝에 선 기사: 제 쪽(왼쪽)은 화면 밖이다.
            var view = new Rect(-1.5f, -10f, 40f, 20f);
            Assert.AreEqual(SpeechSpot.AboveOther, ChooseSpot(null, false, view));
        }

        // ── 차례 · 상한 ──

        [Test]
        public void Director_OnlyOurKnightsWithDisposition_Speak()
        {
            var director = new ReasonSpeechDirector(TicksPerSecond);
            Assert.IsFalse(director.TryStart(0, 1, BattleTeam.Enemy, BattleDisposition.Duel, SpeechTrigger.Duel, out _), "적은 말하지 않는다");
            Assert.IsFalse(director.TryStart(0, 2, BattleTeam.Ally, BattleDisposition.None, SpeechTrigger.Duel, out _), "성향이 빈 유닛은 말하지 않는다");
            Assert.IsFalse(director.TryStart(0, 3, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.None, out _));
            Assert.IsTrue(director.TryStart(0, 4, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Duel, out var command));
            Assert.AreEqual(4, command.UnitId);
            Assert.AreEqual(SpeechForm.Shout, command.Form);
            Assert.AreEqual(150, command.EndTick, "2.5초");
        }

        [Test]
        public void Director_SameKnight_WaitsFourSeconds_RetreatCutsIn()
        {
            var director = new ReasonSpeechDirector(TicksPerSecond);
            Assert.IsTrue(director.TryStart(10, 1, BattleTeam.Ally, BattleDisposition.HoldLine, SpeechTrigger.Counter, out _));
            Assert.IsFalse(director.TryStart(100, 1, BattleTeam.Ally, BattleDisposition.HoldLine, SpeechTrigger.Help, out _), "4초 안");
            Assert.IsTrue(director.TryStart(250, 1, BattleTeam.Ally, BattleDisposition.HoldLine, SpeechTrigger.Help, out _), "4초 뒤");
            Assert.IsTrue(director.TryStart(260, 1, BattleTeam.Ally, BattleDisposition.HoldLine, SpeechTrigger.Retreat, out var retreat), "물러섬은 끼어든다");
            Assert.AreEqual(BattleUnit.NoId, retreat.EvictedUnitId);
            Assert.AreEqual(1, director.VisibleCount, "기사마다 말풍선은 하나 — 새것이 앞것을 갈음한다");
        }

        // 몰린 곳을 피함은 대부분 첫마디 0.4초 뒤에 온다 — 제 첫마디를 갈음하고, 다른 둘이 말하는 중이면 보통 말을 밀어낸다.
        [Test]
        public void Director_Wary_CutsIn_RightAfterFirstWords()
        {
            var director = new ReasonSpeechDirector(TicksPerSecond);
            Assert.IsTrue(director.TryStart(0, 0, BattleTeam.Ally, BattleDisposition.HoldLine, SpeechTrigger.Hold, out _));
            Assert.IsTrue(director.TryStart(0, 1, BattleTeam.Ally, BattleDisposition.Protect, SpeechTrigger.Protect, out _));
            Assert.IsTrue(director.TryStart(24, 1, BattleTeam.Ally, BattleDisposition.Protect, SpeechTrigger.Wary, out var own));
            Assert.AreEqual(SpeechForm.Whisper, own.Form);
            Assert.AreEqual(BattleUnit.NoId, own.EvictedUnitId);

            Assert.IsTrue(director.TryStart(30, 2, BattleTeam.Ally, BattleDisposition.Aoe, SpeechTrigger.Wary, out var third));
            Assert.AreEqual(0, third.EvictedUnitId);
            Assert.AreEqual(2, director.VisibleCount);
        }

        [Test]
        public void Director_TwoAtMost_WeakerGivesWay()
        {
            var director = new ReasonSpeechDirector(TicksPerSecond);
            Assert.IsTrue(director.TryStart(0, 1, BattleTeam.Ally, BattleDisposition.HoldLine, SpeechTrigger.Hold, out _));      // 보통 1
            Assert.IsTrue(director.TryStart(0, 2, BattleTeam.Ally, BattleDisposition.Rearguard, SpeechTrigger.Rear, out _));     // 속말 0
            Assert.AreEqual(2, director.VisibleCount);

            // 셋째(보통 1) > 속말 0 → 속말을 지운다.
            Assert.IsTrue(director.TryStart(1, 3, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Weakest, out var third));
            Assert.AreEqual(2, third.EvictedUnitId);

            // 넷째(보통 1)는 떠 있는 둘(보통 1 · 보통 1)보다 세지 않다 → 버린다(기다리게 하지 않는다).
            Assert.IsFalse(director.TryStart(2, 4, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Cluster, out _));

            // 물러섬(3)은 같은 세기 가운데 먼저 뜬 것을 지운다.
            Assert.IsTrue(director.TryStart(3, 4, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Retreat, out var retreat));
            Assert.AreEqual(1, retreat.EvictedUnitId);
            Assert.AreEqual(2, director.VisibleCount);
        }

        [Test]
        public void Director_RotatesLines_EachAtMostTwicePerBattle()
        {
            var director = new ReasonSpeechDirector(TicksPerSecond);
            var lines = ReasonSpeechTable.Lines(BattleDisposition.Duel, SpeechTrigger.Counter);
            for (int i = 0; i < 6; i++)
            {
                Assert.IsTrue(director.TryStart(i * 300, 1, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Counter, out var command), $"{i}번째");
                Assert.AreEqual(lines[i % 3], command.Text);
            }

            Assert.IsFalse(director.TryStart(6 * 300, 1, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Counter, out _), "세 벌을 두 번씩 다 썼다");
        }

        [Test]
        public void Director_TwoKnights_NeverShowSameLineAtOnce()
        {
            var director = new ReasonSpeechDirector(TicksPerSecond);
            Assert.IsTrue(director.TryStart(0, 1, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Counter, out var first));
            Assert.IsTrue(director.TryStart(1, 2, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Counter, out var second));
            Assert.AreNotEqual(first.Text, second.Text);
        }

        [Test]
        public void Director_FreesSlots_WhenExpiredOrRemoved()
        {
            var director = new ReasonSpeechDirector(TicksPerSecond);
            director.TryStart(0, 1, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Duel, out _);
            director.TryStart(0, 2, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Duel, out _);
            Assert.IsFalse(director.TryStart(149, 3, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Weakest, out _), "아직 둘 다 떠 있다");
            Assert.IsTrue(director.TryStart(150, 3, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Weakest, out var afterExpiry));
            Assert.AreEqual(BattleUnit.NoId, afterExpiry.EvictedUnitId);

            director.TryStart(151, 4, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Duel, out _);
            director.Remove(3);
            Assert.AreEqual(1, director.VisibleCount);
        }

        [Test]
        public void Director_Restart_CountsAgain()
        {
            var director = new ReasonSpeechDirector(TicksPerSecond);
            for (int i = 0; i < 6; i++)
                director.TryStart(i * 300, 1, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Counter, out _);
            Assert.IsFalse(director.TryStart(1800, 1, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Counter, out _));

            Assert.IsTrue(director.TryStart(0, 1, BattleTeam.Ally, BattleDisposition.Duel, SpeechTrigger.Counter, out _), "틱이 거꾸로 가면 새 판");
        }

        [Test]
        public void Director_InBattle_KeepsLimits()
        {
            // 판 하나(아군 라인 고수 · 보호 우선 · 후방 유지 / 적 전방 돌파 · 위험 회피 · 추격 집착)의 이벤트를 그대로 넣는다:
            // 늘 둘 이하 · 우리 기사만 · 같은 기사는 4초 간격(물러섬 빼고) · 실제로 말풍선이 뜬다.
            var simulation = new BattleSimulation(new BattleRules(TicksPerSecond, 0.4f), new TargetScoreSelector(TargetScoreRules.Default),
                HeavyAttackRules.Default, JudgementRules.CreateDefault(TargetScoreRules.Default));
            var allies = new[] { BattleDisposition.HoldLine, BattleDisposition.Protect, BattleDisposition.Rearguard };
            var enemies = new[] { BattleDisposition.Breakthrough, BattleDisposition.Evasive, BattleDisposition.Pursuit };
            var rows = new[] { 4.5f, 0f, -4.5f };
            for (int i = 0; i < rows.Length; i++)
                simulation.AddUnit(BattleTeam.Ally, new Vector2(-6f, rows[i]), Stats(allies[i]));
            for (int i = 0; i < rows.Length; i++)
                simulation.AddUnit(BattleTeam.Enemy, new Vector2(6f, rows[i]), Stats(enemies[i]));

            var director = new ReasonSpeechDirector(TicksPerSecond);
            var lastShown = new Dictionary<int, int>();
            int shown = 0;
            for (int tick = 0; tick < 60 * 40; tick++)
            {
                simulation.Tick();
                for (int i = 0; i < simulation.EventCount; i++)
                {
                    var e = simulation.GetEvent(i);
                    if (!simulation.TryGetUnit(e.SourceId, out var unit))
                        continue;

                    var trigger = e.Kind == BattleEventKind.Intent ? ReasonSpeechTable.TriggerOf((IntentReason)e.Value, unit.Disposition)
                        : e.Kind == BattleEventKind.RetreatStart ? SpeechTrigger.Retreat
                        : e.Kind == BattleEventKind.RetreatEnd ? SpeechTrigger.Return
                        : SpeechTrigger.None;
                    if (trigger == SpeechTrigger.None || !director.TryStart(e.Tick, e.SourceId, unit.Team, unit.Disposition, trigger, out var command))
                        continue;

                    shown++;
                    Assert.AreEqual(BattleTeam.Ally, unit.Team);
                    Assert.LessOrEqual(director.VisibleCount, ReasonSpeechDirector.MaxVisible);
                    if (!ReasonSpeechTable.CutsIn(trigger) && lastShown.TryGetValue(command.UnitId, out int last))
                        Assert.GreaterOrEqual(e.Tick - last, 4 * TicksPerSecond, $"#{command.UnitId} «{command.Text}»");
                    lastShown[command.UnitId] = e.Tick;
                }
            }

            Assert.Greater(shown, 2, "판에서 말풍선이 떠야 한다");
        }

        // ── 도움 ──

        private static BattleUnitStats Stats(BattleDisposition disposition)
        {
            return new BattleUnitStats(338, 14, 2.5f, 5f, 0.1f, 0.2f, 0.5f, 0.8f, 4f, disposition: disposition);
        }

        // 띄어쓰기 · 문장부호를 뺀 글자 수(속말은 «…»도 센다).
        private static int CountLetters(string line, bool countEllipsis)
        {
            int count = 0;
            foreach (char c in line)
            {
                if (char.IsWhiteSpace(c) || c == '!' || c == '?' || c == '.' || c == ',' || c == '~')
                    continue;
                if (c == '…' && !countEllipsis)
                    continue;
                count++;
            }

            return count;
        }
    }
}

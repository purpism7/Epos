using System.Collections.Generic;
using NUnit.Framework;
using UnityEngine;

using Battles.Result;
using Battles.Simulation;

namespace Battles.Tests
{
    /// <summary>
    /// 결과 창 까닭(BattleResultTally) 시험 — 손으로 만든 이벤트를 넣어 MVP · 연계 n회 · 이긴 이유 3줄을 본다.
    /// 아군 0 · 1 / 적 2 · 3. 60틱 = 1초.
    /// </summary>
    public sealed class BattleResultTallyTests
    {
        private const int TicksPerSecond = 60;

        private static readonly List<ResultUnit> Units = new List<ResultUnit>
        {
            new ResultUnit(0, BattleTeam.Ally, "라디아", "결투"),
            new ResultUnit(1, BattleTeam.Ally, "포치", "보호"),
            new ResultUnit(2, BattleTeam.Enemy, "기사", "돌파"),
            new ResultUnit(3, BattleTeam.Enemy, "창병", string.Empty),
        };

        private static BattleEvent Event(BattleEventKind kind, int tick, int source, int target, int value)
        {
            return new BattleEvent(kind, tick, source, target, value, Vector2.zero);
        }

        [Test]
        public void Rows_CountEveryColumn_AlliesFirst()
        {
            var tally = new BattleResultTally(TicksPerSecond);
            tally.Record(Event(BattleEventKind.Hit, 60, 1, 2, 30));
            tally.Record(Event(BattleEventKind.Parried, 90, 0, 3, 5));
            tally.Record(Event(BattleEventKind.Guarded, 95, 0, 3, 5));
            tally.Record(Event(BattleEventKind.Evaded, 100, 1, 3, 0));
            tally.Record(Event(BattleEventKind.UltDodged, 110, 1, 3, 0));
            tally.Record(Event(BattleEventKind.UltBroken, 120, 0, 2, 45));
            tally.Record(Event(BattleEventKind.UltFire, 180, 0, BattleUnit.NoId, 2));
            tally.Record(Event(BattleEventKind.UltHit, 180, 0, 2, 50));
            tally.Record(Event(BattleEventKind.UltHit, 180, 0, 3, 40));
            tally.Record(Event(BattleEventKind.Combo, 180, 1, 0, (int)ComboAction.Follow));
            tally.Record(Event(BattleEventKind.UltHit, 180, 1, 3, 20));
            tally.Record(Event(BattleEventKind.Down, 180, 0, 2, 0));
            tally.Record(Event(BattleEventKind.Skill, 300, 3, 0, 25));

            var units = new List<ResultUnit> { Units[2], Units[0], new ResultUnit(3, BattleTeam.Enemy, "창병", string.Empty, false), Units[1] };
            var rows = tally.Summarize(BattleOutcome.Victory, units).Rows;

            CollectionAssert.AreEqual(new[] { 0, 1, 2, 3 }, rows.ConvertAll(row => row.Id), "우리 편이 위");
            CollectionAssert.AreEqual(new[] { "MVP", "", "", "" }, rows.ConvertAll(row => row.Badge));
            CollectionAssert.AreEqual(new[] { "라디아", "포치", "적 기사", "적 창병" }, rows.ConvertAll(row => row.Name));
            CollectionAssert.AreEqual(new[] { 1, 0, 0, 0 }, rows.ConvertAll(row => row.Kills));
            CollectionAssert.AreEqual(new[] { 0, 0, 1, 0 }, rows.ConvertAll(row => row.Deaths));
            CollectionAssert.AreEqual(new[] { 0, 1, 0, 0 }, rows.ConvertAll(row => row.Assists));
            CollectionAssert.AreEqual(new[] { 90, 50, 0, 25 }, rows.ConvertAll(row => row.Dealt));
            CollectionAssert.AreEqual(new[] { 25, 0, 80, 60 }, rows.ConvertAll(row => row.Taken));
            CollectionAssert.AreEqual(new[] { 2, 0, 0, 0 }, rows.ConvertAll(row => row.Guards), "받아치기도 막은 것");
            CollectionAssert.AreEqual(new[] { 0, 2, 0, 0 }, rows.ConvertAll(row => row.Evades), "강공격 1 + 궁극기 1");
            CollectionAssert.AreEqual(new[] { 1, 0, 0, 0 }, rows.ConvertAll(row => row.UltCasts));
            CollectionAssert.AreEqual(new[] { 2, 0, 0, 0 }, rows.ConvertAll(row => row.UltHits), "따라 찍기 타격은 궁극기 명중이 아니다");
            CollectionAssert.AreEqual(new[] { 0, 0, 1, 0 }, rows.ConvertAll(row => row.UltBroken));
            CollectionAssert.AreEqual(new[] { 1, 0, 0, 0 }, rows.ConvertAll(row => row.UltBreaks));
            CollectionAssert.AreEqual(new[] { true, true, true, false }, rows.ConvertAll(row => row.HasUltimate));
            CollectionAssert.AreEqual(new[] { 5f, 5f, 3f, 5f }, rows.ConvertAll(row => row.AliveSec));

            Assert.AreEqual("으뜸", tally.Summarize(BattleOutcome.Defeat, units).Rows[0].Badge, "진 판은 우리 쪽 으뜸");
            tally.Reset();
            Assert.AreEqual(0, tally.Summarize(BattleOutcome.Victory, units).Rows[0].Dealt, "다시 하기는 앞 판의 숫자를 잊는다");
        }

        [Test]
        public void Mvp_CountsUltBreaks()
        {
            var tally = new BattleResultTally(TicksPerSecond);
            tally.Record(Event(BattleEventKind.Hit, 60, 0, 2, 130));
            tally.Record(Event(BattleEventKind.Hit, 60, 1, 3, 100));
            Assert.AreEqual(0, tally.Summarize(BattleOutcome.Victory, Units).MvpId);

            tally.Record(Event(BattleEventKind.UltBroken, 90, 1, 2, 45));
            Assert.AreEqual(1, tally.Summarize(BattleOutcome.Victory, Units).MvpId, "100 + 끊기 40 > 130");
        }

        [Test]
        public void UltBreak_IsDecisiveScene_BelowTwoHitUltimate()
        {
            var tally = new BattleResultTally(TicksPerSecond);
            tally.Record(Event(BattleEventKind.UltBroken, 480, 0, 2, 45));
            tally.Record(Event(BattleEventKind.UltBroken, 540, 3, 1, 45));   // 진 쪽이 끊은 것은 이긴 까닭이 아니다
            tally.Record(Event(BattleEventKind.Down, 900, 0, 2, 0));
            Assert.AreEqual("결정적 장면 — 0:08 라디아(결투)가 적 기사(돌파)의 궁극기를 끊음", tally.Summarize(BattleOutcome.Victory, Units).Lines[2]);

            tally.Record(Event(BattleEventKind.UltFire, 960, 1, BattleUnit.NoId, 2));
            tally.Record(Event(BattleEventKind.UltHit, 960, 1, 2, 50));
            tally.Record(Event(BattleEventKind.UltHit, 960, 1, 3, 50));
            StringAssert.Contains("궁극기가 2명을 맞힘", tally.Summarize(BattleOutcome.Victory, Units).Lines[2], "거의 판마다 나오는 끊기가 여럿을 맞힌 궁극기를 가리지 않는다");

            tally.Reset();
            tally.Record(Event(BattleEventKind.Down, 900, 0, 2, 0));
            StringAssert.DoesNotContain("끊음", tally.Summarize(BattleOutcome.Victory, Units).Lines[2], "다시 하기는 앞 판의 끊음을 잊는다");
        }

        [Test]
        public void Victory_ComboSceneComesFirst_AndMvpIsFromWinners()
        {
            var tally = new BattleResultTally(TicksPerSecond);
            tally.Record(Event(BattleEventKind.Hit, 60, 0, 2, 100));
            tally.Record(Event(BattleEventKind.Hit, 70, 1, 2, 40));
            // 0번의 궁극기가 둘을 맞힘(쓸어버림 후보) → 1번이 호응
            tally.Record(Event(BattleEventKind.UltFire, 600, 0, BattleUnit.NoId, 2));
            tally.Record(Event(BattleEventKind.UltHit, 600, 0, 2, 200));
            tally.Record(Event(BattleEventKind.UltHit, 600, 0, 3, 200));
            tally.Record(Event(BattleEventKind.Combo, 600, 1, 0, (int)ComboAction.Follow));
            tally.Record(Event(BattleEventKind.UltHit, 600, 1, 3, 100));
            tally.Record(Event(BattleEventKind.Down, 900, 0, 2, 0));
            tally.Record(Event(BattleEventKind.Hit, 1200, 1, 3, 50));
            tally.Record(Event(BattleEventKind.Down, 1200, 1, 3, 0));

            var summary = tally.Summarize(BattleOutcome.Victory, Units);

            Assert.AreEqual(1, summary.ComboCount);
            Assert.AreEqual(0, summary.MvpId, "준 피해 500 + 처치 1 > 준 피해 190 + 처치 1 + 도움");
            Assert.AreEqual("MVP", summary.MvpBadge);
            Assert.AreEqual("이긴 이유", summary.ReasonTitle);
            Assert.AreEqual(3, summary.Lines.Count);
            Assert.AreEqual("첫 격파 — 0:15 라디아(결투)가 적 기사(돌파)를 쓰러뜨림", summary.Lines[0]);
            Assert.AreEqual("가장 많이 준 기사 — 라디아(결투) • 준 피해 500", summary.Lines[1]);
            Assert.AreEqual("결정적 장면 — 0:10 라디아 & 포치 연계 — 따라 찍기", summary.Lines[2], "연계 장면이 궁극기 다중 명중보다 먼저");
            Assert.AreEqual(BattleTeam.Ally, summary.LineTeams[2]);
        }

        [Test]
        public void Victory_WithoutCombo_UsesUltimateMultiHit_AndSpecialNameWhenGiven()
        {
            var tally = new BattleResultTally(TicksPerSecond);
            tally.Record(Event(BattleEventKind.UltFire, 300, 1, BattleUnit.NoId, 2));
            tally.Record(Event(BattleEventKind.UltHit, 300, 1, 2, 150));
            tally.Record(Event(BattleEventKind.UltHit, 300, 1, 3, 150));
            tally.Record(Event(BattleEventKind.Down, 900, 0, 2, 0));
            tally.Record(Event(BattleEventKind.Down, 960, 0, 3, 0));

            var summary = tally.Summarize(BattleOutcome.Victory, Units);
            Assert.AreEqual(0, summary.ComboCount);
            Assert.AreEqual("결정적 장면 — 0:05 포치(보호)의 궁극기가 2명을 맞힘", summary.Lines[2]);

            // 특화 짝 이름이 있으면 그 이름으로
            var withCombo = new BattleResultTally(TicksPerSecond);
            withCombo.Record(Event(BattleEventKind.UltFire, 300, 1, BattleUnit.NoId, 1));
            withCombo.Record(Event(BattleEventKind.Combo, 300, 0, 1, (int)ComboAction.Widen));
            withCombo.Record(Event(BattleEventKind.Down, 900, 0, 2, 0));
            withCombo.Record(Event(BattleEventKind.Down, 960, 0, 3, 0));
            var named = withCombo.Summarize(BattleOutcome.Victory, Units, (caster, responder) => caster == 1 && responder == 0 ? "공명 강타" : null);
            Assert.AreEqual("결정적 장면 — 0:05 포치 & 라디아 연계 “공명 강타”", named.Lines[2]);
        }

        [Test]
        public void Defeat_TalksAboutOurSide()
        {
            var tally = new BattleResultTally(TicksPerSecond);
            tally.Record(Event(BattleEventKind.Hit, 100, 2, 1, 300));
            tally.Record(Event(BattleEventKind.Hit, 110, 0, 2, 80));
            tally.Record(Event(BattleEventKind.Hit, 200, 3, 0, 120));
            tally.Record(Event(BattleEventKind.Down, 600, 2, 1, 0));
            tally.Record(Event(BattleEventKind.Down, 1800, 3, 0, 0));

            var summary = tally.Summarize(BattleOutcome.Defeat, Units);

            Assert.AreEqual("진 이유", summary.ReasonTitle);
            Assert.AreEqual("우리 쪽 으뜸", summary.MvpBadge);
            Assert.AreEqual(BattleTeam.Ally, summary.MvpTeam);
            Assert.AreEqual("우리 쪽 첫 쓰러짐 — 0:10 포치(보호)가 적 기사(돌파)에게 쓰러짐", summary.Lines[0]);
            Assert.AreEqual("가장 많이 맞은 기사 — 포치(보호) • 받은 피해 300", summary.Lines[1]);
            // 상대에게 장면이 없으면: 판을 끝낸 마지막 쓰러짐(①과 다른 것)
            Assert.AreEqual("판을 끝낸 한 방 — 0:30 적 창병이 라디아(결투)를 쓰러뜨림", summary.Lines[2]);
        }

        [Test]
        public void SameKnightOnBothSides_EnemyIsMarked()
        {
            var units = new List<ResultUnit>
            {
                new ResultUnit(0, BattleTeam.Ally, "엘라이", "광역"),
                new ResultUnit(1, BattleTeam.Ally, "포치", "보호"),
                new ResultUnit(2, BattleTeam.Enemy, "엘라이", "광역"),
                new ResultUnit(3, BattleTeam.Enemy, "포치", "보호"),
            };
            var tally = new BattleResultTally(TicksPerSecond);
            tally.Record(Event(BattleEventKind.Combo, 120, 3, 2, (int)ComboAction.Follow));
            tally.Record(Event(BattleEventKind.Hit, 300, 2, 1, 90));
            tally.Record(Event(BattleEventKind.Down, 300, 0, 3, 0));

            Assert.AreEqual("첫 격파 — 0:05 엘라이(광역)가 적 포치(보호)를 쓰러뜨림", tally.Summarize(BattleOutcome.Victory, units).Lines[0]);
            Assert.AreEqual("결정적 장면 — 0:02 적 엘라이 & 적 포치 연계 — 따라 찍기", tally.Summarize(BattleOutcome.Defeat, units).Lines[2]);
            Assert.AreEqual("적 엘라이", tally.Summarize(BattleOutcome.Draw, units).MvpName, "비긴 판의 으뜸은 상대일 수 있다");
        }

        [Test]
        public void Reset_ClearsEverything()
        {
            var tally = new BattleResultTally(TicksPerSecond);
            tally.Record(Event(BattleEventKind.Combo, 10, 1, 0, 0));
            tally.Record(Event(BattleEventKind.Down, 20, 0, 2, 0));
            tally.Reset();

            var summary = tally.Summarize(BattleOutcome.Draw, Units);
            Assert.AreEqual(0, summary.ComboCount);
            Assert.AreEqual("첫 격파 — 끝까지 아무도 쓰러지지 않음", summary.Lines[0]);
            Assert.AreEqual("큰 장면 없이 끝까지 맞붙음", summary.Lines[2]);
        }

        [Test]
        public void Josa_FollowsLastSyllable()
        {
            Assert.AreEqual("이", BattleResultTally.Josa("라딘", "이", "가"));
            Assert.AreEqual("가", BattleResultTally.Josa("라디아", "이", "가"));
            Assert.AreEqual("을", BattleResultTally.Josa("기사3", "을", "를"));
            Assert.AreEqual("를", BattleResultTally.Josa("기사2", "을", "를"));
        }
    }
}

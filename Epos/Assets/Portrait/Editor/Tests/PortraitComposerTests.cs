using System.Linq;
using NUnit.Framework;
using UnityEngine;

namespace Epos.Portrait.Tests
{
    /// <summary>
    /// 초상화 얹기 시험 — 파츠 묶음이 읽히는가 · 같은 값이면 같은 그림인가 · 값이 바뀌면 그림이 바뀌는가 · 표정의 갈래마다 끝까지 얹히는가.
    /// 기준 지문 = 바깥 얹는 도구(파이썬)와 칸마다 같음을 확인한 그림의 값(2026-12-09).
    /// </summary>
    public sealed class PortraitComposerTests
    {
        private static PortraitComposer Composer() => new PortraitComposer(PortraitView.Store);

        private static ulong Print(Img img)
        {
            ulong h = 0xcbf29ce484222325;
            for (int i = 0; i < img.W * img.H; i++)
                for (int c = 0; c < 3; c++) { h ^= img.D[i * 4 + c]; h *= 0x100000001b3; }
            return h;
        }

        private static Img Make(string preset, string expression, System.Action<PortraitSpec> change = null)
        {
            PortraitSpec spec = PortraitPresets.Make(preset); spec.Expression = expression; change?.Invoke(spec);
            return Composer().Compose(spec);
        }

        [Test]
        public void 파츠_묶음이_읽힌다()
        {
            PartStore store = PortraitView.Store;
            Assert.AreEqual(15, store.Names("머리/앞/").Count);
            Assert.AreEqual(28, store.Names("머리/옆/").Count);
            Assert.AreEqual(8, store.Names("머리/뒤/").Count);
            Assert.AreEqual(7, store.Names("머리/묶음/").Count);
            Assert.AreEqual(5, store.Names("머리/윗/").Count);
            Assert.AreEqual(17, store.EyeNames().Count);
            Assert.AreEqual(17, store.Names("눈썹/").Count);
            Assert.AreEqual(39, PortraitExpressions.Names.Length);
        }

        [Test]
        public void 결과는_한_칸이_한_점인_불투명한_그림이다()
        {
            Img img = Make("가", "기쁨1");
            Assert.AreEqual(PortraitComposer.N, img.W); Assert.AreEqual(PortraitComposer.N, img.H);
            for (int i = 0; i < img.W * img.H; i++) Assert.AreEqual(255, img.D[i * 4 + 3]);
        }

        [Test]
        public void 기준_그림과_같다()
        {
            Assert.AreEqual(0xf0cd0f40aa48fef3UL, Print(Make("가", "기쁨1")));
            Assert.AreEqual(0xfa642d81a4863a7aUL, Print(Make("가", null)));
        }

        [Test]
        public void 같은_값이면_같은_그림이다()
        {
            Assert.AreEqual(Print(Make("나", "화남3")), Print(Make("나", "화남3")));
        }

        [Test]
        public void 값이_바뀌면_그림이_바뀐다()
        {
            ulong basis = Print(Make("가", "기쁨1"));
            Assert.AreNotEqual(basis, Print(Make("가", "기쁨1", s => s.HairColor = new[] { 222, 150, 104 })), "머리색");
            Assert.AreNotEqual(basis, Print(Make("가", "기쁨1", s => s.Skin = new[] { .76, .6, .5 })), "피부색");
            Assert.AreNotEqual(basis, Print(Make("가", "기쁨1", s => s.TeamColor = new[] { 210, 60, 60 })), "팀 색");
            Assert.AreNotEqual(basis, Print(Make("가", "기쁨1", s => s.Eye = "올라간눈")), "눈매");
            Assert.AreNotEqual(basis, Print(Make("가", "기쁨1", s => s.BrowAngle = 10)), "눈썹 맞춤");
            Assert.AreNotEqual(basis, Print(Make("가", "화남3")), "표정");
        }

        [Test]
        public void 눈썹_맞춤은_범위_밖에서_끝값으로_잘린다()
        {
            Assert.AreEqual(Print(Make("가", null, s => { s.BrowAngle = 12; s.BrowY = 6; })), Print(Make("가", null, s => { s.BrowAngle = 40; s.BrowY = 40; })));
        }

        // 표정의 갈래: 감은 눈 · 눌린 눈 · 윙크 · 동그란 흰 눈 · 작아진 눈동자 · 눈물 · 눈 속 덧그림 · 안색 · 흰 눈
        [TestCase("기쁨4")] [TestCase("즐거움1")] [TestCase("그밖3")] [TestCase("그밖4")] [TestCase("그밖7")] [TestCase("슬픔6")] [TestCase("즐거움7")] [TestCase("덧3")] [TestCase("화남7")]
        public void 표정의_갈래마다_끝까지_얹힌다(string expression)
        {
            Img img = Make("다", expression);
            Assert.AreNotEqual(Print(Make("다", null)), Print(img));
        }

        [Test]
        public void 입_생김새는_평소_얼굴에서만_쓴다()
        {
            Assert.Throws<System.ArgumentException>(() => Make("가", "기쁨1", s => s.Mouth = "도톰한입"));
            Assert.DoesNotThrow(() => Make("가", null, s => s.Mouth = "도톰한입"));
        }

        [Test]
        public void 층을_얹어_두어도_새로_얹은_것과_같다()
        {
            PortraitComposer kept = Composer();          // 같은 얹는 이로 인물 · 표정을 오가며(얹어 둔 층을 다시 씀)
            foreach (string preset in new[] { "가", "다", "가", "라" })
                foreach (string expression in new[] { "기쁨1", "화남7", null, "그밖6", "덧3" })
                {
                    PortraitSpec a = PortraitPresets.Make(preset); a.Expression = expression;
                    Assert.AreEqual(Print(Make(preset, expression)), Print(kept.Compose(a)), preset + " " + expression);
                }
        }

        private static PortraitLookTable Looks() { return PortraitLookTable.FromJson(Resources.Load<TextAsset>(PortraitLookTable.ResourcePath).text); }

        [Test]
        public void 생김새_표의_얼굴은_모두_얹히고_서로_다르다()
        {
            PortraitLookTable table = Looks(); CollectionAssert.IsEmpty(table.Problems);
            PortraitComposer composer = Composer(); var seen = new System.Collections.Generic.HashSet<ulong>();
            foreach (string look in table.Ids.Concat(PortraitLooks.SharedNames))
            {
                PortraitSpec spec = PortraitBattleHud.SpecFor(look, Battles.Simulation.BattleTeam.Ally, table); spec.Expression = null;
                Assert.IsTrue(seen.Add(Print(composer.Compose(spec))), look);
            }
        }

        [Test]
        public void 전투_화면의_표정_다섯은_모두_얹히고_서로_다르다()
        {
            PortraitLookTable table = Looks(); PortraitComposer composer = Composer(); var seen = new System.Collections.Generic.HashSet<ulong>();
            foreach (var team in new[] { Battles.Simulation.BattleTeam.Ally, Battles.Simulation.BattleTeam.Enemy })
                foreach (string look in new[] { "라디아애버하트", "포치", "엘라이", PortraitLooks.SharedNames[5] })
                    foreach (string expression in new[] { null, "화남3", "슬픔3", "슬픔4", "기쁨4" })
                    {
                        PortraitSpec spec = PortraitBattleHud.SpecFor(look, team, table); spec.Expression = expression;
                        if (expression != null) spec.Mouth = null;
                        Assert.IsTrue(seen.Add(Print(composer.Compose(spec))), team + " " + look + " " + expression);
                    }
        }

        [Test]
        public void 병종이_정해진_기사는_모두_제_얼굴이_있다()
        {
            PortraitLookTable table = Looks(); var knights = new Characters.Data.ResourcesCharacterDataSource().Load().Knights;
            foreach (var knight in knights.Where(k => !string.IsNullOrEmpty(k.Kind))) Assert.IsTrue(table.Has(knight.Id), knight.Id);
            CollectionAssert.IsSubsetOf(table.Ids, knights.Select(k => k.Id), "표의 id 는 기사 데이터에 있는 것");
        }

        [Test]
        public void 제_얼굴이_없는_기사만_얼굴을_나눠_쓰고_한_판에서_겹치지_않는다()
        {
            PortraitLookTable table = Looks();
            string[] looks = PortraitLooks.Assign(new[] { "기어", "라디아애버하트", "로렌", "포치", "라디아애버하트", "루디" }, table);
            Assert.AreEqual("라디아애버하트", looks[1]); Assert.AreEqual("라디아애버하트", looks[4]); Assert.AreEqual("포치", looks[3]);
            CollectionAssert.IsSubsetOf(new[] { looks[0], looks[2], looks[5] }, PortraitLooks.SharedNames);
            Assert.AreEqual(5, looks.Distinct().Count());
            CollectionAssert.AreEqual(new[] { looks[5], looks[0], looks[2] }, PortraitLooks.Assign(new[] { "루디", "기어", "로렌" }, table), "자리를 바꿔도 같다");

            // 나눠 쓰는 얼굴보다 기사가 많으면 겹치더라도 늘 있는 것 안에서.
            foreach (string look in PortraitLooks.Assign(new[] { "기어", "로렌", "루디", "리라", "리안", "리프", "마코스", "바투" }, PortraitLookTable.Empty)) CollectionAssert.Contains(PortraitLooks.SharedNames, look);
        }

        [Test]
        public void 생김새_표의_틀린_줄은_빼고_알린다()
        {
            PortraitLookTable table = PortraitLookTable.FromJson("{\"looks\":[{\"id\":\"가\",\"hair\":\"#102030\",\"skin\":\"짙은\"},{\"id\":\"나\",\"hair\":\"빨강\"},{\"id\":\"다\",\"skin\":\"없는색\"},{\"id\":\"가\"},{}]}");
            CollectionAssert.AreEqual(new[] { "가" }, table.Ids); Assert.AreEqual(4, table.Problems.Count);
            CollectionAssert.AreEqual(new[] { 16, 32, 48 }, table.MakeSpec("가").HairColor);
            CollectionAssert.IsEmpty(PortraitLookTable.FromJson("").Ids);
        }

        [Test]
        public void 반으로_줄이면_줄이_뒤집히고_평균이_된다()
        {
            var img = new Img(4, 4);
            for (int i = 0; i < 16; i++) { img.D[i * 4] = (byte)(i < 8 ? 10 : 200); img.D[i * 4 + 3] = 255; }
            img.D[0] = 30;                                  // 맨 위 왼쪽 칸만 다르게: (30 + 10 + 10 + 10 + 2) / 4 = 15
            byte[] half = PortraitBattleHud.Halve(img);
            Assert.AreEqual(2 * 2 * 4, half.Length);
            Assert.AreEqual(200, half[0]);                  // 아래 줄이 먼저
            Assert.AreEqual(15, half[2 * 4]); Assert.AreEqual(10, half[3 * 4]);
        }
    }
}

using NUnit.Framework;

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

        [Test]
        public void 전투_화면의_여섯_유닛은_표정_다섯이_모두_얹히고_서로_다르다()
        {
            PortraitComposer composer = Composer(); var seen = new System.Collections.Generic.HashSet<ulong>();
            foreach (var team in new[] { Battles.Simulation.BattleTeam.Ally, Battles.Simulation.BattleTeam.Enemy })
                for (int i = 0; i < 6; i++)
                    foreach (string expression in new[] { null, "화남3", "슬픔3", "슬픔4", "기쁨4" })
                    {
                        PortraitSpec spec = PortraitBattleHud.SpecFor(i, team); spec.Expression = expression;
                        Assert.IsTrue(seen.Add(Print(composer.Compose(spec))), team + " " + i + " " + expression);
                    }
        }

        [Test]
        public void 기사의_얼굴은_자리와_편이_바뀌어도_같다()
        {
            // 우리 셋 · 적 셋이 같은 기사(지금 3대3 장면) — 앞 셋의 자리를 바꾼다.
            int[] before = PortraitLooks.Assign(new[] { "라디아애버하트", "포치", "엘라이", "라디아애버하트", "포치", "엘라이" });
            int[] after = PortraitLooks.Assign(new[] { "엘라이", "포치", "라디아애버하트", "라디아애버하트", "포치", "엘라이" });
            CollectionAssert.AreEqual(new[] { 0, 1, 2, 0, 1, 2 }, before);
            CollectionAssert.AreEqual(new[] { 2, 1, 0, 0, 1, 2 }, after);
            CollectionAssert.AreEqual(new[] { 0, 1 }, PortraitLooks.Assign(new[] { "라디아애버하트", "포치" }), "수가 줄어도 그대로");
        }

        [Test]
        public void 한_판의_서로_다른_기사는_얼굴이_겹치지_않는다()
        {
            string[] others = { "나비아즈베", "노아", "레나", "레나스", "레라", "리앙", "릴리안", "마이준", "세르피스", "아이리나", "에드윈", "엘리나", "오스카", "자구아라", "티카" };
            foreach (string a in others)
                foreach (string b in others)
                    foreach (string c in others)
                    {
                        if (a == b || b == c || a == c) continue;
                        int[] looks = PortraitLooks.Assign(new[] { a, b, c, "라디아애버하트", "포치", "엘라이" });
                        CollectionAssert.AllItemsAreUnique(looks, a + " " + b + " " + c);
                        CollectionAssert.AreEqual(new[] { looks[2], looks[0], looks[1], 2, 0, 1 }, PortraitLooks.Assign(new[] { c, a, b, "엘라이", "라디아애버하트", "포치" }), "자리를 바꿔도 같다");
                    }

            // 본보기보다 기사가 많으면 겹치더라도 번호는 늘 있는 것 안에서.
            foreach (int look in PortraitLooks.Assign(others)) Assert.That(look, Is.InRange(0, PortraitLooks.Count - 1));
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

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
    }
}

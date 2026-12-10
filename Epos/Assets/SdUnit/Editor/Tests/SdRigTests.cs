using NUnit.Framework;

namespace Epos.SdUnit.Tests
{
    /// <summary>
    /// 싸움 유닛(SD 점 그림)의 자리 · 숨쉬기 시험 — 파츠가 따로 읽히는가 · 발이 땅에 붙어 있는가 · 무기가 손을 따라가는가 · 숨쉬기가 되풀이되는가 · 두 비율이 맞는가.
    /// </summary>
    public sealed class SdRigTests
    {
        private static SdSizes Sizes(string body) => SdUnitView.LoadSizes("Radia", body);

        [Test]
        public void 파츠_그림_여섯이_따로_읽힌다()
        {
            foreach (string name in new[] { "head", "body", "hand", "sword", "shield" })
            {
                var texture = SdUnitView.LoadPart("Radia", name);
                Assert.IsNotNull(texture, name);
                Assert.Greater(texture.width, 2, name); Assert.Greater(texture.height, 2, name);
                UnityEngine.Object.DestroyImmediate(texture);
            }
        }

        [Test]
        public void 키는_16칸이고_머리가_몸의_두_배를_넘는다()
        {
            SdSizes s = Sizes("body");
            Assert.That(SdRig.HeadToBody(s), Is.InRange(2.0f, 3.5f));
            Assert.That(s.BodyH + s.HeadH - SdRig.NeckOverlap, Is.InRange(14, 16));
            Assert.LessOrEqual(s.HeadW, 20);   // 묶은 머리가 오른쪽으로 삐져나올 수 있다
            Assert.Greater(s.SwordH, s.BodyH * 2);   // 🔵 제제 12-09: 클래스가 읽히게 무기는 크게
            Assert.Less(s.BodyW, s.HeadW);   // 몸은 머리보다 좁다
        }

        [Test]
        public void 몸은_숨쉬는_동안_움직이지_않고_발이_땅에_있다()
        {
            foreach (string body in new[] { "body" })
                for (int beat = 0; beat < SdRig.IdleBeats; beat++)
                {
                    SdPlace place = SdRig.Layout(Sizes(body), SdRig.Idle(beat))[(int)SdPart.Body];
                    Assert.AreEqual(0, place.Y); Assert.AreEqual(0, place.Order);
                }
        }

        [Test]
        public void 숨쉬기는_한_칸씩만_움직이고_여덟_박마다_되풀이된다()
        {
            bool headMoved = false, handMoved = false;
            for (int beat = -8; beat < 24; beat++)
            {
                SdIdlePose a = SdRig.Idle(beat), b = SdRig.Idle(beat + SdRig.IdleBeats);
                Assert.AreEqual(a.HeadDown, b.HeadDown); Assert.AreEqual(a.HandDown, b.HandDown);
                Assert.That(a.HeadDown, Is.InRange(0, 1)); Assert.That(a.HandDown, Is.InRange(0, 1));
                headMoved |= a.HeadDown == 1; handMoved |= a.HandDown == 1;
            }
            Assert.IsTrue(headMoved); Assert.IsTrue(handMoved);
            Assert.AreEqual(0, SdRig.Idle(0).HeadDown); Assert.AreEqual(0, SdRig.Idle(0).HandDown);
        }

        [Test]
        public void 손은_머리보다_한_박_늦게_따라간다()
        {
            for (int beat = 0; beat < SdRig.IdleBeats; beat++)
                Assert.AreEqual(SdRig.Idle(beat).HeadDown, SdRig.Idle(beat + 1).HandDown, "박 " + beat);
        }

        [Test]
        public void 무기와_방패는_손을_따라_움직이고_손보다_뒤_앞에_그려진다()
        {
            SdSizes s = Sizes("body");
            SdPlace[] up = SdRig.Layout(s, new SdIdlePose()), down = SdRig.Layout(s, new SdIdlePose { HandDown = 1 });
            foreach (SdPart part in new[] { SdPart.Sword, SdPart.RightHand, SdPart.LeftHand, SdPart.Shield })
                Assert.AreEqual(up[(int)part].Y - 1, down[(int)part].Y, part.ToString());
            Assert.AreEqual(up[(int)SdPart.Head].Y, down[(int)SdPart.Head].Y);
            Assert.Less(up[(int)SdPart.Sword].Order, up[(int)SdPart.RightHand].Order);   // 손이 검 자루를 쥔다
            Assert.Greater(up[(int)SdPart.Shield].Order, up[(int)SdPart.LeftHand].Order);  // 방패가 손을 가린다
            // 검 자루가 오른손(화면 왼쪽) 가운데에 온다
            int handCenterX = up[(int)SdPart.RightHand].X + s.HandW / 2, swordCenterX = up[(int)SdPart.Sword].X + s.SwordW / 2;
            Assert.AreEqual(handCenterX, swordCenterX);
        }

        [Test]
        public void 손은_몸_밖에_떨어져_있고_좌우가_마주_본다()
        {
            foreach (string body in new[] { "body" })
            {
                SdSizes s = Sizes(body);
                SdPlace[] places = SdRig.Layout(s, new SdIdlePose());
                SdPlace bodyPlace = places[(int)SdPart.Body], right = places[(int)SdPart.RightHand], left = places[(int)SdPart.LeftHand];
                Assert.Less(right.X + right.W, bodyPlace.X, body);            // 화면 왼쪽 손은 몸 왼쪽 밖
                Assert.Greater(left.X, bodyPlace.X + bodyPlace.W, body);      // 화면 오른쪽 손은 몸 오른쪽 밖
                Assert.AreEqual(right.Y, left.Y, body);
            }
        }

        [Test]
        public void 숨쉴_때도_방패와_몸은_땅_아래로_한_칸_넘게_내려가지_않는다()
        {
            foreach (string body in new[] { "body" })
                for (int beat = 0; beat < SdRig.IdleBeats; beat++)
                    foreach (SdPlace place in SdRig.Layout(Sizes(body), SdRig.Idle(beat)))
                        Assert.GreaterOrEqual(place.Y, -1, body + " 박 " + beat);
        }
    }
}

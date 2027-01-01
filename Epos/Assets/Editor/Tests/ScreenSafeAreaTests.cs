using NUnit.Framework;
using UnityEngine;

namespace Battles.Tests
{
    /// <summary>카메라 구멍을 피하는 네모(가로 화면).</summary>
    public sealed class ScreenSafeAreaTests
    {
        [Test]
        public void ToViewport_InsetsBothSidesEqually_WhenHoleIsOnOneSide()
        {
            var holeOnLeft = ScreenSafeArea.ToViewport(new Rect(96f, 0f, 2304f, 1080f), 2400, 1080);
            var holeOnRight = ScreenSafeArea.ToViewport(new Rect(0f, 0f, 2304f, 1080f), 2400, 1080);

            AssertRect(Rect.MinMaxRect(0.04f, 0f, 0.96f, 1f), holeOnLeft);
            AssertRect(holeOnLeft, holeOnRight);
        }

        [Test]
        public void ToViewport_KeepsTopAndBottomSeparately()
        {
            AssertRect(Rect.MinMaxRect(0f, 0.1f, 1f, 0.95f), ScreenSafeArea.ToViewport(new Rect(0f, 100f, 2000f, 850f), 2000, 1000));
        }

        [Test]
        public void ToViewport_IsWholeScreen_WhenDeviceReportsNothing()
        {
            var whole = new Rect(0f, 0f, 1f, 1f);
            AssertRect(whole, ScreenSafeArea.ToViewport(new Rect(0f, 0f, 1920f, 1080f), 1920, 1080));
            AssertRect(whole, ScreenSafeArea.ToViewport(Rect.zero, 1920, 1080));
            AssertRect(whole, ScreenSafeArea.ToViewport(new Rect(0f, 0f, 1920f, 1080f), 0, 0));
        }

        private static void AssertRect(Rect expected, Rect actual)
        {
            Assert.AreEqual(expected.xMin, actual.xMin, 0.0001f);
            Assert.AreEqual(expected.yMin, actual.yMin, 0.0001f);
            Assert.AreEqual(expected.xMax, actual.xMax, 0.0001f);
            Assert.AreEqual(expected.yMax, actual.yMax, 0.0001f);
        }
    }
}

using NUnit.Framework;
using TMPro;
using UnityEditor;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

using Battles.Simulation;

namespace Battles.Tests
{
    /// <summary>결과 창의 단추(키보드가 없는 휴대폰에서도 다음 판으로 갈 수 있게).</summary>
    public sealed class BattleResultViewTests
    {
        private const string BattleFontPath = "Assets/3_Resource/Font/NanumGothicBold SDF.asset";

        private BattleResultView _view = null;
        private GameObject _root = null;
        private bool _hadEventSystem = false;

        [SetUp]
        public void SetUp()
        {
            _hadEventSystem = Object.FindAnyObjectByType<EventSystem>() != null;
            _view = new BattleResultView(AssetDatabase.LoadAssetAtPath<TMP_FontAsset>(BattleFontPath));
        }

        [TearDown]
        public void TearDown()
        {
            Object.DestroyImmediate(_root);
            var eventSystem = Object.FindAnyObjectByType<EventSystem>();
            if (!_hadEventSystem && eventSystem != null)
                Object.DestroyImmediate(eventSystem.gameObject);
        }

        [Test]
        public void Buttons_CallTheirOwnAction()
        {
            int restarted = 0;
            int opened = 0;
            var buttons = ShowWithButtons(() => restarted++, () => opened++);

            Assert.AreEqual(2, buttons.Length);
            buttons[0].onClick.Invoke();
            Assert.AreEqual((1, 0), (restarted, opened));
            buttons[1].onClick.Invoke();
            Assert.AreEqual((1, 1), (restarted, opened));
        }

        [Test]
        public void Buttons_StayInsideBandWithoutOverlap()
        {
            var buttons = ShowWithButtons(() => { }, () => { });
            var left = (RectTransform)buttons[0].transform;
            var right = (RectTransform)buttons[1].transform;
            var band = (RectTransform)left.parent;

            Assert.Less(left.anchoredPosition.x + left.sizeDelta.x * 0.5f, right.anchoredPosition.x - right.sizeDelta.x * 0.5f);
            Assert.AreEqual(0f, left.anchoredPosition.x + right.anchoredPosition.x, 1e-3f);
            Assert.GreaterOrEqual(left.anchoredPosition.y - left.sizeDelta.y * 0.5f, band.sizeDelta.y * -0.5f);
        }

        private Button[] ShowWithButtons(UnityEngine.Events.UnityAction onRestart, UnityEngine.Events.UnityAction onSetup)
        {
            _view.AddButton("R", "다시 하기", onRestart);
            _view.AddButton("F", "편성 바꾸기", onSetup);
            _view.Show(BattleOutcome.Victory);
            _root = GameObject.Find("BattleResultView");
            return _root.GetComponentsInChildren<Button>();
        }
    }
}

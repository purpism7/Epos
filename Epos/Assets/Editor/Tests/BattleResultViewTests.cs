using System.Collections.Generic;
using NUnit.Framework;
using TMPro;
using UnityEditor;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

using Battles.Result;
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

        [Test]
        public void Table_StartsClosed_OpensThreeColumns_ThenAllEleven()
        {
            _view.Show(BattleOutcome.Victory, TableSummary());
            _root = GameObject.Find("BattleResultView");
            Assert.IsNull(Find("Table"), "접힌 채로 시작");
            Assert.IsNull(Find("ColumnsButton"));
            Assert.IsNotNull(Find("Reasons"));

            Click("TableButton");
            Assert.IsNull(Find("Reasons"), "표는 까닭의 자리에 나온다");
            CollectionAssert.AreEqual(new[] { "기사", "성향", "처치", "준 피해", "생존" }, ShownColumns());

            Click("ColumnsButton");
            CollectionAssert.AreEqual(new[] { "기사", "성향", "처치", "쓰러짐", "도움", "준 피해", "받은 피해", "막음/피함", "궁극기", "끊음", "생존" }, ShownColumns());
            StringAssert.Contains("2/3/1", Find("Table").Find("궁극기").GetComponent<TMP_Text>().text);
            StringAssert.Contains("—", Find("Table").Find("궁극기").GetComponent<TMP_Text>().text, "궁극기가 없는 기사");

            Click("TableButton");
            Assert.IsNotNull(Find("Reasons"), "접으면 까닭이 돌아온다");

            Click("TableButton");
            _view.Show(BattleOutcome.Defeat, TableSummary());
            Assert.IsNull(Find("Table"), "새 결과는 다시 접힌 채로");

            _view.Show(BattleOutcome.Victory);
            Assert.IsNull(Find("TableButton"), "까닭이 없으면 표도 없다");
        }

        [Test]
        public void Reasons_AreCentered_AndLongNamesStayOnNarrowScreen()
        {
            const float narrowestScreen = 1663f;   // 4:3 화면의 기준 폭(1920×1080 · match 0.5)
            var summary = TableSummary();
            summary.Lines.Add("첫 격파 — 0:06 포치(보호)가 적 엘라이(광역)를 쓰러뜨림");
            _view.Show(BattleOutcome.Victory, summary);
            _root = GameObject.Find("BattleResultView");
            float shortWidth = AssertReasonsFit(narrowestScreen);

            summary.Lines.Add("우리 쪽 첫 쓰러짐 — 10:06 라이히스 레이야 미르코(보호)가 적 라이히스 레이야 미르코(광역)에게 쓰러짐");
            _view.Show(BattleOutcome.Defeat, summary);
            Assert.Greater(AssertReasonsFit(narrowestScreen), shortWidth);

            summary.Lines.RemoveAt(1);
            _view.Show(BattleOutcome.Victory, summary);
            Assert.AreEqual(shortWidth, AssertReasonsFit(narrowestScreen), 0.5f, "긴 이름 때 줄인 글이 다음 판에 남지 않는다");
        }

        // 상자가 가운데 있고 글이 상자를 꼭 채운다 = 글 덩이가 화면 가운데.
        private float AssertReasonsFit(float maxWidth)
        {
            var text = Find("Reasons").GetComponent<TMP_Text>();
            float width = text.GetPreferredValues(text.text, float.PositiveInfinity, float.PositiveInfinity).x;
            Assert.AreEqual(0f, text.rectTransform.anchoredPosition.x);
            Assert.AreEqual(width, text.rectTransform.sizeDelta.x, 2f);
            Assert.LessOrEqual(width, maxWidth);
            return width;
        }

        [Test]
        public void Table_LongNamesAndBigNumbersFitTheirColumns()
        {
            const float narrowestScreen = 1663f;   // 4:3 화면의 기준 폭(1920×1080 · match 0.5)
            _view.Show(BattleOutcome.Victory, TableSummary());
            _root = GameObject.Find("BattleResultView");
            Click("TableButton");
            Click("ColumnsButton");

            float right = float.MinValue;
            foreach (Transform child in Find("Table"))
            {
                if (!child.gameObject.activeSelf || !child.TryGetComponent(out TextMeshProUGUI text))
                    continue;

                float width = text.GetPreferredValues(text.text, float.PositiveInfinity, float.PositiveInfinity).x;
                if (child.name == "Note")
                {
                    Assert.LessOrEqual(width, narrowestScreen);
                    continue;
                }

                var rect = text.rectTransform;
                Assert.LessOrEqual(width, rect.sizeDelta.x, child.name);
                Assert.GreaterOrEqual(rect.anchoredPosition.x - rect.sizeDelta.x * 0.5f, right, child.name + " 칸이 앞 칸과 겹친다");
                right = rect.anchoredPosition.x + rect.sizeDelta.x * 0.5f;
            }

            Assert.LessOrEqual(right * 2f, narrowestScreen);
        }

        private static BattleResultSummary TableSummary()
        {
            var summary = new BattleResultSummary { MvpId = 0, MvpName = "라디아", MvpBadge = "MVP" };
            for (int i = 0; i < 6; i++)
            {
                summary.Rows.Add(new BattleResultRow
                {
                    Id = i, Team = i < 3 ? BattleTeam.Ally : BattleTeam.Enemy, Name = "적 라이히스 레이야 미르코", DispositionTag = "결투", Badge = i == 0 ? "MVP" : string.Empty,
                    Kills = 3, Deaths = i % 2, Assists = 3, Dealt = 88888, Taken = 88888, Guards = 88, Evades = 88, HasUltimate = i != 5, UltCasts = 2, UltHits = 3, UltBroken = 1, UltBreaks = 8, AliveSec = 888.8f,
                });
            }

            return summary;
        }

        private string[] ShownColumns()
        {
            var titles = new List<string>();
            foreach (Transform child in Find("Table"))
            {
                if (child.gameObject.activeSelf && child.name != "Note" && child.TryGetComponent(out TMP_Text _))
                    titles.Add(child.name);
            }

            return titles.ToArray();
        }

        private void Click(string name) => Find(name).GetComponent<Button>().onClick.Invoke();

        // 켜져 있는 것만(없으면 null).
        private Transform Find(string name)
        {
            var found = _root.transform.Find("Band/" + name);
            return found != null && found.gameObject.activeInHierarchy ? found : null;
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

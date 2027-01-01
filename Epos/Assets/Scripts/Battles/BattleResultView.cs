using System.Collections.Generic;
using System.Text;
using TMPro;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.UI;

using Battles.Result;
using Battles.Simulation;

namespace Battles
{
    /// <summary>
    /// 판이 끝났을 때 화면 가운데에 띄우는 결과(승리 · 패배 · 무승부)와 다음 할 일 단추(다시 하기 · 편성 바꾸기). 표현 전용 — 판 흐름(SurvivalMode)이 켜고 끈다.
    /// 프리팹 없이 처음 한 번 화면 덮개(Canvas)와 글자를 만들어 두고 켜고 끄기만 한다. 크기 · 색은 ⚑ 임시값.
    /// 까닭(BattleResultSummary)이 오면 띠를 키워 확정 원리 3절 순서로 띄운다: 승패 → MVP 크게 → 연계 n회 → 이긴 이유 3줄(셋째 = 결정적 장면) → 표 펼치기.
    /// 표(BattleResultTable)는 접힌 채로 시작하고, 펼치면 MVP · 까닭 자리에 대신 나온다(승패와 아래 단추는 그대로).
    /// 금색은 승리 글자 한 곳뿐(원리 3절) · 줄 앞의 점 색 = 누구 이야기인가(우리 파랑 · 상대 빨강).
    /// </summary>
    public sealed class BattleResultView
    {
        // ── ⚑ 임시값 ──
        private const int CanvasSortingOrder = 100;
        private static readonly Vector2 ReferenceResolution = new Vector2(1920f, 1080f);
        private const float BandHeight = 360f;
        private const float TitleFontSize = 140f;
        private const float TitleOffsetY = 40f;
        private const float ButtonFontSize = 40f;
        private const float ButtonWidth = 360f;
        private const float ButtonHeight = 104f;
        private const float ButtonGap = 32f;
        private const float ButtonOffsetY = -112f;

        private static readonly Color BandColor = new Color(0f, 0f, 0f, 0.55f);
        private static readonly Color VictoryColor = new Color(1f, 0.85f, 0.3f, 1f);
        private static readonly Color DefeatColor = new Color(0.95f, 0.4f, 0.4f, 1f);
        private static readonly Color DrawColor = new Color(0.85f, 0.85f, 0.85f, 1f);
        private static readonly Color SecondButtonColor = new Color(0.2f, 0.22f, 0.28f, 0.95f);
        private static readonly Vector2 Middle = new Vector2(0.5f, 0.5f);

        // 까닭이 있을 때의 자리(띠 가운데 기준 · 1920×1080 기준 화면)
        private const float ReasonBandHeight = 820f;
        private const float ReasonTitleOffsetY = 308f;
        private const float MvpFontSize = 56f;
        private const float MvpOffsetY = 198f;
        private const float ComboFontSize = 40f;
        private const float ComboOffsetY = 140f;
        private const float ReasonHeadFontSize = 34f;
        private const float ReasonHeadOffsetY = 82f;
        private const float ReasonFontSize = 38f;
        private const float ReasonOffsetY = -28f;
        private const float ReasonMaxWidth = 1600f;   // 4:3 화면의 기준 폭(1663) 안 — 이름이 길어 넘치면 글을 줄여 넣는다
        private const float ReasonLineSpacing = 30f;
        private const float ReasonButtonOffsetY = -305f;
        private const float TableTop = 235f;
        private const float TableButtonOffsetY = -180f;
        private const float TableButtonWidth = 260f;
        private const float TableButtonHeight = 84f;
        private const float TableButtonFontSize = 32f;

        internal const string AllyHex = "#4D99FF";
        internal const string EnemyHex = "#F26666";
        internal const string MvpBadgeHex = "#BFE0FF";
        private const string DimHex = "#FFFFFF99";
        // 까닭 글이 전장 위에서도 읽히게 띠를 더 어둡게(옛 띠는 그대로).
        private static readonly Color ReasonBandColor = new Color(0f, 0f, 0f, 0.82f);
        // 표의 숫자는 작아서, 뒤의 기사 · 체력 막대가 비치지 않게 더 어둡게.
        private static readonly Color TableBandColor = new Color(0f, 0f, 0f, 0.94f);
        private static readonly Color ComboColor = new Color(0.75f, 0.9f, 1f, 1f);
        private static readonly Color ComboZeroColor = new Color(1f, 1f, 1f, 0.45f);
        private static readonly Color ReasonHeadColor = new Color(1f, 1f, 1f, 0.7f);

        private readonly GameObject _root = null;
        private readonly TextMeshProUGUI _title = null;
        private readonly RectTransform _band = null;
        private readonly Image _bandImage = null;
        private readonly TMP_FontAsset _font = null;
        private readonly List<RectTransform> _buttons = new List<RectTransform>(2);
        private readonly TextMeshProUGUI _mvp = null;
        private readonly TextMeshProUGUI _combo = null;
        private readonly TextMeshProUGUI _reasonHead = null;
        private readonly TextMeshProUGUI _reasons = null;
        private readonly BattleResultTable _table = null;
        private readonly TextMeshProUGUI _tableButton = null;
        private readonly TextMeshProUGUI _columnsButton = null;
        private readonly StringBuilder _builder = new StringBuilder(256);
        private bool _isTableOpen = false;

        /// <param name="font">한글 글리프가 있는 글꼴. null 이면 TMP 기본 글꼴(한글이 네모로 보일 수 있다).</param>
        public BattleResultView(TMP_FontAsset font)
        {
            if (font == null)
                Debug.LogWarning("[BattleResultView] 결과 글꼴이 비어 있어 TMP 기본 글꼴을 씁니다(한글이 깨질 수 있음). GameManager 프리팹의 Battle Result Font 를 채우세요.");

            _font = font;
            _root = new GameObject("BattleResultView", typeof(GraphicRaycaster));

            var canvas = _root.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = CanvasSortingOrder;

            var scaler = _root.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = ReferenceResolution;
            scaler.matchWidthOrHeight = 0.5f;

            var band = CreateBand(_root.transform);
            _band = band;
            _bandImage = band.GetComponent<Image>();
            _title = CreateText("Title", band, font, TitleFontSize, TitleOffsetY);

            _mvp = CreateText("Mvp", band, font, MvpFontSize, MvpOffsetY);
            _mvp.richText = true;
            _combo = CreateText("Combo", band, font, ComboFontSize, ComboOffsetY);
            _reasonHead = CreateText("ReasonTitle", band, font, ReasonHeadFontSize, ReasonHeadOffsetY);
            _reasonHead.color = ReasonHeadColor;

            _reasons = CreateText("Reasons", band, font, ReasonFontSize, ReasonOffsetY);
            _reasons.richText = true;
            _reasons.alignment = TextAlignmentOptions.Left;
            _reasons.lineSpacing = ReasonLineSpacing;
            var reasonsRect = _reasons.rectTransform;
            reasonsRect.anchorMin = new Vector2(0.5f, 0.5f);
            reasonsRect.anchorMax = new Vector2(0.5f, 0.5f);
            reasonsRect.sizeDelta = new Vector2(ReasonMaxWidth, ReasonFontSize * 6f);

            _table = new BattleResultTable(band, font, TableTop);
            _tableButton = CreateTableButton("TableButton", () => SetTableOpen(!_isTableOpen));
            _columnsButton = CreateTableButton("ColumnsButton", () => SetAllColumns(!_table.ShowsAllColumns));
            SetAllColumns(false);

            _root.SetActive(false);
        }

        public void Show(BattleOutcome outcome) => Show(outcome, null);

        /// <summary>아래에 단추를 하나 더한다(더한 차례대로 왼쪽부터 · 첫 단추가 도드라진다). key = 같은 일을 하는 키 — 작게 함께 적는다.</summary>
        public void AddButton(string key, string label, UnityAction onClick)
        {
            if (_band == null)
                return;

            BattlePolicyHud.EnsureEventSystem();
            var size = new Vector2(ButtonWidth, ButtonHeight);
            var button = BattleHudParts.CreateButton(key, _band, _buttons.Count == 0 ? BattleHudParts.ActiveButtonColor : SecondButtonColor,
                Middle, Vector2.zero, size, onClick);
            BattleHudParts.CreateText("Label", button.transform, _font, ButtonFontSize, Middle, Vector2.zero, size).text =
                $"<size=70%><alpha=#99>{key}<alpha=#FF></size>  {label}";
            _buttons.Add(button.rectTransform);
            PlaceButtons(ButtonOffsetY);
        }

        /// <param name="summary">결과 창의 까닭(없으면 옛 띠 — 승패와 다시 하기만).</param>
        public void Show(BattleOutcome outcome, BattleResultSummary summary)
        {
            // 장면과 함께 파괴됐으면(유니티 null) 아무것도 하지 않는다.
            if (_root == null || _title == null)
                return;

            _title.text = GetTitle(outcome);
            _title.color = GetTitleColor(outcome);

            bool hasReasons = summary != null && _band != null && _mvp != null && _combo != null && _reasonHead != null && _reasons != null;
            if (_band != null)
                _band.sizeDelta = new Vector2(0f, hasReasons ? ReasonBandHeight : BandHeight);
            SetTableOpen(false);
            if (_bandImage != null)
                _bandImage.color = hasReasons ? ReasonBandColor : BandColor;
            SetOffsetY(_title, hasReasons ? ReasonTitleOffsetY : TitleOffsetY);
            PlaceButtons(hasReasons ? ReasonButtonOffsetY : ButtonOffsetY);
            SetReasonsActive(hasReasons);
            SetButtonActive(_tableButton, hasReasons && summary.Rows.Count > 0);
            if (hasReasons)
            {
                FillReasons(summary);
                _table.Fill(summary.Rows);
            }

            _root.SetActive(true);
        }

        public void Hide()
        {
            if (_root != null && _root.activeSelf)
                _root.SetActive(false);
        }

        private void FillReasons(BattleResultSummary summary)
        {
            if (summary.MvpId >= 0)
            {
                string nameHex = summary.MvpTeam == BattleTeam.Ally ? AllyHex : EnemyHex;
                _mvp.text = $"<color={MvpBadgeHex}>{summary.MvpBadge}</color>   <color={nameHex}>{summary.MvpName}</color>   <size=60%><color={DimHex}>{summary.MvpLine}</color></size>";
            }
            else
            {
                _mvp.text = string.Empty;
            }

            _combo.text = $"연계 {summary.ComboCount}회";
            _combo.color = summary.ComboCount > 0 ? ComboColor : ComboZeroColor;
            _reasonHead.text = summary.ReasonTitle;

            _builder.Clear();
            for (int i = 0; i < summary.Lines.Count; i++)
            {
                if (i > 0)
                    _builder.Append('\n');

                var team = i < summary.LineTeams.Count ? summary.LineTeams[i] : BattleTeam.Ally;
                _builder.Append("<color=").Append(team == BattleTeam.Ally ? AllyHex : EnemyHex).Append(">●</color>  ").Append(summary.Lines[i]);
            }

            FitReasons(_builder.ToString());
        }

        // 줄 머리(점)는 맞추되 글 덩이는 화면 가운데에 오게: 상자를 가장 긴 줄에 맞춘다.
        private void FitReasons(string text)
        {
            _reasons.fontSize = ReasonFontSize;
            float width = _reasons.GetPreferredValues(text, float.PositiveInfinity, float.PositiveInfinity).x;
            if (width > ReasonMaxWidth)
            {
                _reasons.fontSize = ReasonFontSize * ReasonMaxWidth / width;
                width = ReasonMaxWidth;
            }

            _reasons.rectTransform.sizeDelta = new Vector2(width, _reasons.rectTransform.sizeDelta.y);
            _reasons.text = text;
        }

        // 표는 까닭의 자리에 대신 나온다(한 화면에 다 넣으면 글이 작아진다) — 접으면 그대로 돌아온다.
        private void SetTableOpen(bool isOpen)
        {
            _isTableOpen = isOpen;
            if (_bandImage != null)
                _bandImage.color = isOpen ? TableBandColor : ReasonBandColor;
            SetReasonsActive(!isOpen);
            _table.SetActive(isOpen);
            SetButtonActive(_columnsButton, isOpen);
            _tableButton.text = isOpen ? "표 접기 ▲" : "표 펼치기 ▼";

            // 혼자면 가운데 · 둘이면 가운데를 끼고 나란히.
            float side = isOpen ? (TableButtonWidth + ButtonGap) * 0.5f : 0f;
            ButtonRect(_tableButton).anchoredPosition = new Vector2(-side, TableButtonOffsetY);
            ButtonRect(_columnsButton).anchoredPosition = new Vector2(side, TableButtonOffsetY);
        }

        private void SetAllColumns(bool showsAll)
        {
            _table.SetAllColumns(showsAll);
            _columnsButton.text = showsAll ? "기본 3칸" : "전부 보기";
        }

        private TextMeshProUGUI CreateTableButton(string name, UnityAction onClick)
        {
            var size = new Vector2(TableButtonWidth, TableButtonHeight);
            var button = BattleHudParts.CreateButton(name, _band, SecondButtonColor, Middle, new Vector2(0f, TableButtonOffsetY), size, onClick);
            return BattleHudParts.CreateText("Label", button.transform, _font, TableButtonFontSize, Middle, Vector2.zero, size);
        }

        private static void SetButtonActive(TextMeshProUGUI label, bool active) => ButtonRect(label).gameObject.SetActive(active);

        private static RectTransform ButtonRect(TextMeshProUGUI label) => (RectTransform)label.transform.parent;

        // 가운데로 모아 한 줄로.
        private void PlaceButtons(float offsetY)
        {
            const float step = ButtonWidth + ButtonGap;
            float left = (_buttons.Count - 1) * step * -0.5f;
            for (int i = 0; i < _buttons.Count; i++)
                _buttons[i].anchoredPosition = new Vector2(left + i * step, offsetY);
        }

        private void SetReasonsActive(bool active)
        {
            SetActive(_mvp, active);
            SetActive(_combo, active);
            SetActive(_reasonHead, active);
            SetActive(_reasons, active);
        }

        private static void SetActive(TextMeshProUGUI text, bool active)
        {
            if (text != null && text.gameObject.activeSelf != active)
                text.gameObject.SetActive(active);
        }

        private static void SetOffsetY(TextMeshProUGUI text, float offsetY)
        {
            if (text != null)
                text.rectTransform.anchoredPosition = new Vector2(0f, offsetY);
        }

        private static string GetTitle(BattleOutcome outcome) => outcome switch
        {
            BattleOutcome.Victory => "승리",
            BattleOutcome.Defeat => "패배",
            BattleOutcome.Draw => "무승부",
            _ => string.Empty,
        };

        private static Color GetTitleColor(BattleOutcome outcome) => outcome switch
        {
            BattleOutcome.Victory => VictoryColor,
            BattleOutcome.Defeat => DefeatColor,
            _ => DrawColor,
        };

        // 화면 가로 전체 · 세로 가운데의 어두운 띠(글자가 전장 위에서도 읽히게).
        private static RectTransform CreateBand(Transform parent)
        {
            var bandObject = new GameObject("Band", typeof(RectTransform));
            var band = (RectTransform)bandObject.transform;
            band.SetParent(parent, false);
            band.anchorMin = new Vector2(0f, 0.5f);
            band.anchorMax = new Vector2(1f, 0.5f);
            band.pivot = new Vector2(0.5f, 0.5f);
            band.sizeDelta = new Vector2(0f, BandHeight);
            band.anchoredPosition = Vector2.zero;

            var image = bandObject.AddComponent<Image>();
            image.color = BandColor;
            image.raycastTarget = false;

            return band;
        }

        private static TextMeshProUGUI CreateText(string name, RectTransform parent, TMP_FontAsset font, float fontSize, float offsetY)
        {
            var textObject = new GameObject(name, typeof(RectTransform));
            var rect = (RectTransform)textObject.transform;
            rect.SetParent(parent, false);
            rect.anchorMin = new Vector2(0f, 0.5f);
            rect.anchorMax = new Vector2(1f, 0.5f);
            rect.pivot = new Vector2(0.5f, 0.5f);
            rect.sizeDelta = new Vector2(0f, fontSize * 1.4f);
            rect.anchoredPosition = new Vector2(0f, offsetY);

            var text = textObject.AddComponent<TextMeshProUGUI>();
            if (font != null)
                text.font = font;
            text.fontSize = fontSize;
            text.alignment = TextAlignmentOptions.Center;
            text.textWrappingMode = TextWrappingModes.NoWrap;
            text.raycastTarget = false;

            return text;
        }
    }
}

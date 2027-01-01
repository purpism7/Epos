using System.Collections.Generic;
using TMPro;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;

using Battles.Simulation;
using Commons;
using Managers;

namespace Battles
{
    /// <summary>
    /// 전투 중 팀 방침 단추 셋(🔵 방침 3종 · 전투 중 전환 — 설정 3층 1절). 화면 아래 가운데 · 누르거나 1 · 2 · 3 키.
    /// 판단은 시뮬이 한다 — 여기는 IBattleManager.TryChangeAllyPolicy 를 부르고 지금 방침 · 남은 쿨 · 바꾼 결과 한 줄을 보일 뿐이다.
    /// 기사마다의 반응은 까닭 말풍선이 보인다. 우리 편이 둘보다 적은 판(팀이 아님)과 끝난 판에서는 숨는다.
    /// 프리팹 없이 처음 한 번 만들어 두고 켜고 끄기만 한다. 크기 · 색 · 시간은 ⚑ 임시값(1920×1080 기준).
    /// </summary>
    public sealed class BattlePolicyHud : Entity
    {
        // ── ⚑ 임시값 ──
        private const int CanvasSortingOrder = 60;            // 초상화 덧층(50) 위 · 컷인(90) 아래
        private static readonly Vector2 ReferenceResolution = new Vector2(1920f, 1080f);
        private const int MinAllies = 2;
        private const float ButtonWidth = 210f;
        private const float ButtonHeight = BattleHudParts.ButtonHeight;
        private const float ButtonGap = BattleHudParts.ButtonGap;
        private const float BottomMargin = BattleHudParts.ButtonBottomMargin;
        private const float CaptionHeight = 38f;
        private const float CaptionWidth = 900f;
        private const float CooldownBarHeight = 6f;
        private const float NoteSec = 2.5f;

        private static readonly Color ButtonColor = new Color(0.08f, 0.09f, 0.12f, 0.82f);
        private static readonly Color SelectedColor = new Color(0.2f, 0.45f, 0.9f, 0.95f);
        private static readonly Color TextColor = Color.white;
        private static readonly Color WaitingTextColor = new Color(1f, 1f, 1f, 0.45f);
        private static readonly Color CaptionColor = new Color(1f, 1f, 1f, 0.9f);
        private static readonly Color CooldownBarColor = new Color(1f, 1f, 1f, 0.6f);

        private sealed class PolicyButton
        {
            public TeamPolicy Policy;
            public Image Background;
            public TextMeshProUGUI Label;
        }

        private readonly List<PolicyButton> _buttons = new List<PolicyButton>(3);
        private IBattleManager _battleManager = null;
        private GameObject _root = null;
        private RectTransform _safeArea = null;
        private TextMeshProUGUI _caption = null;
        private RectTransform _cooldownBar = null;
        private float _cooldownBarWidth = 0f;
        private float _cooldownFullSec = 0f;
        private float _noteLeftSec = 0f;
        // 이미 그려 둔 상태(바뀔 때만 글 · 색을 다시 쓴다).
        private TeamPolicy _shownPolicy = TeamPolicy.Flexible;
        private int _shownWaitSec = -1;

        /// <summary>단추 셋이 차지하는 너비(화면 가운데에 놓인다).</summary>
        internal static float TotalWidth => TeamPolicyTexts.DisplayOrder.Count * (ButtonWidth + ButtonGap) - ButtonGap;

        public void Initialize(IBattleManager battleManager, TMP_FontAsset font)
        {
            _battleManager = battleManager;
            if (_root != null || CountAllies(false) < MinAllies)
                return;

            EnsureEventSystem();
            Build(font);
            Refresh(true);
        }

        public override void Deactivate()
        {
            if (_root != null)
                _root.SetActive(false);

            base.Deactivate();
        }

        public override void ChainUpdate()
        {
            base.ChainUpdate();

            if (!IsActive || _root == null || _battleManager == null)
                return;

            bool isFighting = _battleManager.Outcome == BattleOutcome.Ongoing;
            if (_root.activeSelf != isFighting)
            {
                _root.SetActive(isFighting);
                _noteLeftSec = 0f;
                _shownWaitSec = -1;
            }

            if (!isFighting)
                return;

            _noteLeftSec = Mathf.Max(0f, _noteLeftSec - BattleClock.ReadingDeltaTime);
            ReadKeys();
            Refresh(false);
        }

        private void Choose(TeamPolicy policy)
        {
            if (!IsActive || _battleManager == null || !_battleManager.TryChangeAllyPolicy(policy))
                return;

            _cooldownFullSec = _battleManager.AllyPolicyCooldownLeftSec;
            _noteLeftSec = NoteSec;
            _caption.text = $"{TeamPolicyTexts.NameOf(policy)} → 아군 {CountAllies(true)}명{TeamPolicyTexts.EffectSeparator}{TeamPolicyTexts.EffectOf(policy)}";
            Refresh(true);
        }

        private void ReadKeys()
        {
            var keyboard = Keyboard.current;
            if (keyboard == null)
                return;

            if (keyboard.digit1Key.wasPressedThisFrame)
                Choose(TeamPolicyTexts.DisplayOrder[0]);
            else if (keyboard.digit2Key.wasPressedThisFrame)
                Choose(TeamPolicyTexts.DisplayOrder[1]);
            else if (keyboard.digit3Key.wasPressedThisFrame)
                Choose(TeamPolicyTexts.DisplayOrder[2]);
        }

        private void Refresh(bool force)
        {
            var policy = _battleManager.AllyPolicy;
            float leftSec = _battleManager.AllyPolicyCooldownLeftSec;
            int waitSec = Mathf.CeilToInt(leftSec);

            float share = _cooldownFullSec > 0f ? Mathf.Clamp01(leftSec / _cooldownFullSec) : 0f;
            _cooldownBar.sizeDelta = new Vector2(_cooldownBarWidth * share, CooldownBarHeight);

            // 바꾼 결과를 보이는 동안은 글을 덮지 않고, 끝나면 남은 초(또는 평소 글)로 돌아간다.
            if (_noteLeftSec > 0f)
                _shownWaitSec = -1;
            else if (force || waitSec != _shownWaitSec)
            {
                _shownWaitSec = waitSec;
                _caption.text = waitSec > 0 ? $"{waitSec}초 뒤에 다시 바꿀 수 있어요" : "팀 방침";
            }

            bool isWaiting = waitSec > 0;
            for (int i = 0; i < _buttons.Count; i++)
            {
                var button = _buttons[i];
                bool isSelected = button.Policy == policy;
                button.Label.color = isWaiting && !isSelected ? WaitingTextColor : TextColor;
                if (force || policy != _shownPolicy)
                    button.Background.color = isSelected ? SelectedColor : ButtonColor;
            }

            _shownPolicy = policy;
        }

        private int CountAllies(bool standingOnly)
        {
            int count = 0;
            for (int unitId = 0; _battleManager != null && _battleManager.TryGetUnit(unitId, out var unit); unitId++)
            {
                if (unit.Team == BattleTeam.Ally && !(standingOnly && unit.IsDown))
                    count++;
            }

            return count;
        }

        // ── 만들기 ──

        private void Build(TMP_FontAsset font)
        {
            _root = new GameObject("BattlePolicyHud", typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));

            var canvas = _root.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = CanvasSortingOrder;

            var scaler = _root.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = ReferenceResolution;
            scaler.matchWidthOrHeight = 0.5f;

            _safeArea = ScreenSafeArea.Create(_root.transform);
            var order = TeamPolicyTexts.DisplayOrder;
            float totalWidth = TotalWidth;
            for (int i = 0; i < order.Count; i++)
            {
                float x = -totalWidth * 0.5f + ButtonWidth * 0.5f + i * (ButtonWidth + ButtonGap);
                _buttons.Add(CreateButton(order[i], i + 1, x, font));
            }

            float captionBottom = BottomMargin + ButtonHeight + CooldownBarHeight + 6f;
            _caption = CreateText("Caption", _safeArea, font, 26f, CaptionColor);
            PlaceAtBottom(_caption.rectTransform, 0f, captionBottom, new Vector2(CaptionWidth, CaptionHeight));

            _cooldownBarWidth = totalWidth;
            var bar = new GameObject("Cooldown", typeof(RectTransform), typeof(Image));
            bar.transform.SetParent(_safeArea, false);
            var barImage = bar.GetComponent<Image>();
            barImage.color = CooldownBarColor;
            barImage.raycastTarget = false;
            _cooldownBar = (RectTransform)bar.transform;
            PlaceAtBottom(_cooldownBar, 0f, BottomMargin + ButtonHeight + 3f, new Vector2(0f, CooldownBarHeight));
        }

        private PolicyButton CreateButton(TeamPolicy policy, int keyNumber, float x, TMP_FontAsset font)
        {
            var buttonObject = new GameObject(policy.ToString(), typeof(RectTransform), typeof(Image), typeof(Button));
            buttonObject.transform.SetParent(_safeArea, false);
            PlaceAtBottom((RectTransform)buttonObject.transform, x, BottomMargin, new Vector2(ButtonWidth, ButtonHeight));

            var button = buttonObject.GetComponent<Button>();
            // 고른 단추가 키보드(이동 · 확인 키)에 다시 눌리지 않게.
            button.navigation = new Navigation { mode = Navigation.Mode.None };
            button.onClick.AddListener(() => Choose(policy));

            var label = CreateText("Label", buttonObject.transform, font, 32f, TextColor);
            label.text = BattleHudParts.LabelWithKey(TeamPolicyTexts.NameOf(policy), keyNumber.ToString());
            var labelRect = label.rectTransform;
            labelRect.anchorMin = Vector2.zero;
            labelRect.anchorMax = Vector2.one;
            labelRect.offsetMin = Vector2.zero;
            labelRect.offsetMax = Vector2.zero;

            return new PolicyButton { Policy = policy, Background = buttonObject.GetComponent<Image>(), Label = label };
        }

        // 화면 아래 가운데 기준 · bottom = 화면 아래에서 띄운 만큼.
        private static void PlaceAtBottom(RectTransform rect, float x, float bottom, Vector2 size)
        {
            rect.anchorMin = new Vector2(0.5f, 0f);
            rect.anchorMax = new Vector2(0.5f, 0f);
            rect.pivot = new Vector2(0.5f, 0f);
            rect.sizeDelta = size;
            rect.anchoredPosition = new Vector2(x, bottom);
        }

        private static TextMeshProUGUI CreateText(string name, Transform parent, TMP_FontAsset font, float fontSize, Color color)
        {
            var textObject = new GameObject(name, typeof(RectTransform));
            textObject.transform.SetParent(parent, false);

            var text = textObject.AddComponent<TextMeshProUGUI>();
            if (font != null)
                text.font = font;
            text.fontSize = fontSize;
            text.color = color;
            text.alignment = TextAlignmentOptions.Center;
            text.textWrappingMode = TextWrappingModes.NoWrap;
            text.raycastTarget = false;
            return text;
        }

        // 전투 장면에는 UI 입력을 받는 것이 없다(편성 화면이 만든 것은 장면을 다시 읽으며 사라진다).
        internal static void EnsureEventSystem()
        {
            if (EventSystem.current == null && Object.FindAnyObjectByType<EventSystem>() == null)
                new GameObject("EventSystem", typeof(EventSystem), typeof(InputSystemUIInputModule));
        }
    }
}

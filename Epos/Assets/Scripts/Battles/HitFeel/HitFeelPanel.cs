using System;
using System.Collections.Generic;

using TMPro;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.UI;

using Battles.Simulation;
using Commons;
using Managers;

namespace Battles.HitFeel
{
    /// <summary>
    /// 게임 안 타격감 조절 창(확정 원리 5절 🔵 «각각 켬/끔 + 세기(약 · 중 · 강) · 게임 안 조절 창»). 화면 오른쪽 아래 단추 또는 H 키로 열고 닫는다.
    /// 오른쪽 위는 적 기사의 초상 자리라 비워 둔다 — 창도 초상 아래에 들어가는 크기다(열면 단추 자리까지 덮고, 안의 «닫기»로 닫는다).
    /// 일곱 효과마다 끔 · 약 · 중 · 강을 고른다 — 고르면 다음 적중부터 바뀌고 이 기기에 남는다(HitFeelSettingsStore). 전투는 멈추지 않는다.
    /// 궁극기를 쓰는 유닛이 없는 판에서는 만들지 않는다. 프리팹 없이 처음 한 번 만들어 두고 켜고 끄기만 한다. 크기 · 색은 ⚑ 임시값(1920×1080 기준).
    /// </summary>
    public sealed class HitFeelPanel : Entity
    {
        // ── ⚑ 임시값 ──
        private const int CanvasSortingOrder = 110;           // 결과(100) 위 — 판이 끝난 뒤에도 고치고 바로 «다시 하기»를 할 수 있게 · 편성 화면(200) 아래
        private static readonly Vector2 ReferenceResolution = new Vector2(1920f, 1080f);
        private const float ScreenMargin = 24f;
        private const float ToggleWidth = 170f;
        private const float ToggleHeight = 56f;
        private const float PanelWidth = 560f;
        private const float PanelPadding = 20f;
        private const float HeaderHeight = 68f;
        private const float RowHeight = 46f;
        private const float LevelWidth = 72f;
        private const float LevelHeight = 40f;
        private const float LevelGap = 6f;
        private const float FooterHeight = 46f;
        private const float FooterGap = 10f;
        private const float PhoneScale = 1.5f;                // 휴대폰에서는 단추 · 창을 손가락 크기로 키운다
        private const float PhoneMinAspect = 1.6f;            // 이보다 네모난 화면(태블릿)은 크기가 넉넉하고 아래 단추 줄과 부딪쳐 그대로 둔다

        private static readonly Color PanelColor = new Color(0.05f, 0.06f, 0.09f, 0.88f);
        private static readonly Color ButtonColor = new Color(0.2f, 0.22f, 0.28f, 0.95f);
        private static readonly Color ToggleColor = new Color(0.08f, 0.09f, 0.12f, 0.82f);
        private static readonly Color SelectedColor = new Color(0.2f, 0.45f, 0.9f, 0.95f);
        private static readonly Color TextColor = Color.white;
        private static readonly Color NoteColor = new Color(1f, 1f, 1f, 0.7f);

        private static readonly (HitFeelEffect Effect, string Name)[] Rows =
        {
            (HitFeelEffect.HitStop, "멈칫"),
            (HitFeelEffect.Flash, "번쩍임"),
            (HitFeelEffect.Knockback, "밀려 보임"),
            (HitFeelEffect.Sound, "효과음"),
            (HitFeelEffect.Shake, "화면 흔들림"),
            (HitFeelEffect.Debris, "파편 · 큰 숫자"),
            (HitFeelEffect.Shockwave, "충격파 · 결정타"),
        };

        private static readonly (HitFeelLevel Level, string Name)[] Levels =
        {
            (HitFeelLevel.Off, "끔"),
            (HitFeelLevel.Weak, "약"),
            (HitFeelLevel.Mid, "중"),
            (HitFeelLevel.Strong, "강"),
        };

        private sealed class LevelButton
        {
            public HitFeelEffect Effect;
            public HitFeelLevel Level;
            public Image Background;
        }

        private readonly List<LevelButton> _levelButtons = new List<LevelButton>(Rows.Length * Levels.Length);
        private readonly HitFeelSettings _defaults = new HitFeelSettings();
        private HitFeelSettings _settings = null;
        private GameObject _root = null;
        private GameObject _toggle = null;
        private GameObject _panel = null;

        public bool IsOpen => _panel != null && _panel.activeSelf;

        /// <param name="settings">고칠 값(타격감이 매 프레임 읽는 것과 같은 것). 지금 담긴 값을 «기본값»으로 삼은 뒤, 이 기기에 남긴 값이 있으면 덮어쓴다.</param>
        public void Initialize(IBattleManager battleManager, HitFeelSettings settings, TMP_FontAsset font)
        {
            if (settings == null || _root != null)
                return;

            _settings = settings;
            _defaults.CopyFrom(settings);
            HitFeelSettingsStore.LoadInto(settings);

            if (!HasUltimate(battleManager))
                return;

            BattlePolicyHud.EnsureEventSystem();
            Build(font);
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
            if (!IsActive || _root == null)
                return;

            var keyboard = Keyboard.current;
            if (keyboard != null && keyboard.hKey.wasPressedThisFrame)
                Toggle();

            // 인스펙터에서 바꿔도 창이 따라온다.
            if (IsOpen)
                Refresh();
        }

        private void Toggle()
        {
            _panel.SetActive(!_panel.activeSelf);
            _toggle.SetActive(!_panel.activeSelf);
            if (IsOpen)
                Refresh();
        }

        private void Choose(HitFeelEffect effect, HitFeelLevel level)
        {
            _settings.Set(effect, level);
            HitFeelSettingsStore.Save(_settings);
            Refresh();
        }

        private void TurnAllOff()
        {
            for (int i = 0; i < Rows.Length; i++)
                _settings.Set(Rows[i].Effect, HitFeelLevel.Off);
            HitFeelSettingsStore.Save(_settings);
            Refresh();
        }

        private void RestoreDefaults()
        {
            _settings.CopyFrom(_defaults);
            HitFeelSettingsStore.Clear();
            Refresh();
        }

        private void Refresh()
        {
            for (int i = 0; i < _levelButtons.Count; i++)
            {
                var button = _levelButtons[i];
                button.Background.color = _settings.Get(button.Effect) == button.Level ? SelectedColor : ButtonColor;
            }
        }

        private static bool HasUltimate(IBattleManager battleManager)
        {
            for (int unitId = 0; battleManager != null && battleManager.TryGetUnit(unitId, out var unit); unitId++)
            {
                if (unit.HasUltimate)
                    return true;
            }

            return false;
        }

        // ── 만들기 ──

        private void Build(TMP_FontAsset font)
        {
            _root = new GameObject("HitFeelPanel", typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));

            var canvas = _root.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = CanvasSortingOrder;

            var scaler = _root.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = ReferenceResolution;
            scaler.matchWidthOrHeight = 0.5f;

            var safeArea = ScreenSafeArea.Create(_root.transform);
            var toggle = CreateButton("Toggle", safeArea, BattleHudParts.LabelWithKey("타격감", "H", false), 26f, ToggleColor, font, Toggle);
            PlaceBottomRight((RectTransform)toggle.transform, new Vector2(ToggleWidth, ToggleHeight));
            _toggle = toggle.gameObject;

            float panelHeight = PanelPadding * 2f + HeaderHeight + RowHeight * Rows.Length + FooterHeight;
            _panel = new GameObject("Panel", typeof(RectTransform), typeof(Image));
            _panel.transform.SetParent(safeArea, false);
            _panel.GetComponent<Image>().color = PanelColor;
            PlaceBottomRight((RectTransform)_panel.transform, new Vector2(PanelWidth, panelHeight));

            float inner = PanelWidth - PanelPadding * 2f;
            var title = CreateText("Title", _panel.transform, "타격감 세기", 26f, TextColor, font);
            PlaceTopLeft(title.rectTransform, PanelPadding, PanelPadding - 6f, new Vector2(inner, 34f));
            var note = CreateText("Note", _panel.transform, "궁극기 · 연계기가 맞을 때만 나와요. 다음에 맞을 때부터 바뀌어요.", 18f, NoteColor, font);
            PlaceTopLeft(note.rectTransform, PanelPadding, PanelPadding + 28f, new Vector2(inner, 26f));

            float levelsWidth = Levels.Length * LevelWidth + (Levels.Length - 1) * LevelGap;
            for (int row = 0; row < Rows.Length; row++)
            {
                float top = PanelPadding + HeaderHeight + row * RowHeight;
                var effect = Rows[row].Effect;
                var name = CreateText("Name", _panel.transform, Rows[row].Name, 24f, TextColor, font);
                PlaceTopLeft(name.rectTransform, PanelPadding, top, new Vector2(inner - levelsWidth, LevelHeight));

                for (int i = 0; i < Levels.Length; i++)
                {
                    var level = Levels[i].Level;
                    var button = CreateButton($"{effect}-{level}", _panel.transform, Levels[i].Name, 22f, ButtonColor, font, () => Choose(effect, level));
                    float left = PanelWidth - PanelPadding - levelsWidth + i * (LevelWidth + LevelGap);
                    PlaceTopLeft((RectTransform)button.transform, left, top, new Vector2(LevelWidth, LevelHeight));
                    _levelButtons.Add(new LevelButton { Effect = effect, Level = level, Background = button });
                }
            }

            float footerTop = panelHeight - PanelPadding - LevelHeight;
            float footerWidth = (inner - FooterGap * 2f) / 3f;
            CreateFooterButton("AllOff", "모두 끄기", 0, footerWidth, footerTop, font, TurnAllOff);
            CreateFooterButton("Defaults", "기본값으로", 1, footerWidth, footerTop, font, RestoreDefaults);
            CreateFooterButton("Close", BattleHudParts.LabelWithKey("닫기", "H", false), 2, footerWidth, footerTop, font, Toggle);

            if (UnityEngine.Device.Application.isMobilePlatform && UnityEngine.Device.Screen.width >= UnityEngine.Device.Screen.height * PhoneMinAspect)
                _toggle.transform.localScale = _panel.transform.localScale = Vector3.one * PhoneScale;

            _panel.SetActive(false);
        }

        private void CreateFooterButton(string name, string label, int index, float width, float top, TMP_FontAsset font, Action onClick)
        {
            var button = CreateButton(name, _panel.transform, label, 22f, ButtonColor, font, onClick);
            PlaceTopLeft((RectTransform)button.transform, PanelPadding + index * (width + FooterGap), top, new Vector2(width, LevelHeight));
        }

        private static Image CreateButton(string name, Transform parent, string label, float fontSize, Color color, TMP_FontAsset font, Action onClick)
        {
            var buttonObject = new GameObject(name, typeof(RectTransform), typeof(Image), typeof(Button));
            buttonObject.transform.SetParent(parent, false);
            var background = buttonObject.GetComponent<Image>();
            background.color = color;

            var button = buttonObject.GetComponent<Button>();
            // 고른 단추가 키보드(이동 · 확인 키)에 다시 눌리지 않게.
            button.navigation = new Navigation { mode = Navigation.Mode.None };
            button.onClick.AddListener(() => onClick());

            var text = CreateText("Label", buttonObject.transform, label, fontSize, TextColor, font);
            text.alignment = TextAlignmentOptions.Center;
            text.rectTransform.anchorMin = Vector2.zero;
            text.rectTransform.anchorMax = Vector2.one;
            text.rectTransform.offsetMin = Vector2.zero;
            text.rectTransform.offsetMax = Vector2.zero;
            return background;
        }

        private static TextMeshProUGUI CreateText(string name, Transform parent, string content, float fontSize, Color color, TMP_FontAsset font)
        {
            var textObject = new GameObject(name, typeof(RectTransform));
            textObject.transform.SetParent(parent, false);

            var text = textObject.AddComponent<TextMeshProUGUI>();
            if (font != null)
                text.font = font;
            text.fontSize = fontSize;
            text.color = color;
            text.alignment = TextAlignmentOptions.MidlineLeft;
            text.textWrappingMode = TextWrappingModes.NoWrap;
            text.raycastTarget = false;
            text.text = content;
            return text;
        }

        private static void PlaceBottomRight(RectTransform rect, Vector2 size)
        {
            rect.anchorMin = rect.anchorMax = rect.pivot = new Vector2(1f, 0f);
            rect.sizeDelta = size;
            rect.anchoredPosition = new Vector2(-ScreenMargin, ScreenMargin);
        }

        private static void PlaceTopLeft(RectTransform rect, float left, float top, Vector2 size)
        {
            rect.anchorMin = rect.anchorMax = rect.pivot = new Vector2(0f, 1f);
            rect.sizeDelta = size;
            rect.anchoredPosition = new Vector2(left, -top);
        }
    }
}

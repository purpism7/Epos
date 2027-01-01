using TMPro;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.UI;

using Battles.Simulation;
using Managers;

namespace Battles
{
    /// <summary>코드로 만드는 전투 화면 덧층이 함께 쓰는 부품(캔버스 · 네모 · 글). 1920×1080 기준.</summary>
    internal static class BattleHudParts
    {
        // 편 색은 초상화 덧층 · 컷인과 같게.
        public static readonly Color AllyColor = new Color(0.25f, 0.55f, 1f, 1f);
        public static readonly Color EnemyColor = new Color(0.95f, 0.25f, 0.25f, 1f);

        public static readonly Color ButtonColor = new Color(0.08f, 0.09f, 0.12f, 0.82f);
        public static readonly Color ActiveButtonColor = new Color(0.2f, 0.45f, 0.9f, 0.95f);

        // 전투 중 누르는 단추 ⚑: 손가락으로 누를 높이 — 6.7인치 휴대폰(2400×1080)에서 약 7mm.
        public const float ButtonHeight = 96f;
        public const float ButtonGap = 16f;
        public const float ButtonBottomMargin = 24f;

        private const int CanvasSortingOrder = 60;   // 초상화 덧층(50) 위 · 컷인(90) 아래
        private const int MinTeamSize = 2;
        private static readonly Vector2 ReferenceResolution = new Vector2(1920f, 1080f);

        /// <summary>우리 편이 팀(둘 이상)인 판인가 — 한 명을 조종하는 판에는 지켜보는 도구를 띄우지 않는다.</summary>
        public static bool IsTeamBattle(IBattleManager battleManager)
        {
            int allies = 0;
            for (int unitId = 0; battleManager != null && battleManager.TryGetUnit(unitId, out var unit); unitId++)
            {
                if (unit.Team == BattleTeam.Ally)
                    allies++;
            }

            return allies >= MinTeamSize;
        }

        /// <summary>단추의 글 옆에 같은 일을 하는 키를 작게 적는다. 자판이 없는 휴대폰 · 태블릿에서는 글만.</summary>
        public static string LabelWithKey(string label, string key, bool isKeyFirst = true)
        {
            if (UnityEngine.Device.Application.isMobilePlatform)
                return label;

            string hint = $"<size=70%><alpha=#99>{key}<alpha=#FF></size>";
            return isKeyFirst ? $"{hint}  {label}" : $"{label}  {hint}";
        }

        public static GameObject CreateCanvas(string name)
        {
            var root = new GameObject(name, typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));

            var canvas = root.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = CanvasSortingOrder;

            var scaler = root.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = ReferenceResolution;
            scaler.matchWidthOrHeight = 0.5f;
            return root;
        }

        /// <summary>한 점에 붙인 네모. anchor = 부모에서 붙는 점이자 네모의 기준점(0~1).</summary>
        public static Image CreateImage(string name, Transform parent, Color color, Vector2 anchor, Vector2 position, Vector2 size)
        {
            var image = new GameObject(name, typeof(RectTransform), typeof(Image)).GetComponent<Image>();
            image.transform.SetParent(parent, false);
            image.color = color;
            image.raycastTarget = false;
            Place(image.rectTransform, anchor, position, size);
            return image;
        }

        public static Image CreateButton(string name, Transform parent, Color color, Vector2 anchor, Vector2 position, Vector2 size, UnityAction onClick)
        {
            var image = CreateImage(name, parent, color, anchor, position, size);
            image.raycastTarget = true;

            var button = image.gameObject.AddComponent<Button>();
            // 고른 단추가 키보드(이동 · 확인 키)에 다시 눌리지 않게.
            button.navigation = new Navigation { mode = Navigation.Mode.None };
            button.onClick.AddListener(onClick);
            return image;
        }

        public static TextMeshProUGUI CreateText(string name, Transform parent, TMP_FontAsset font, float fontSize, Vector2 anchor, Vector2 position, Vector2 size)
        {
            var textObject = new GameObject(name, typeof(RectTransform));
            textObject.transform.SetParent(parent, false);

            var text = textObject.AddComponent<TextMeshProUGUI>();
            if (font != null)
                text.font = font;
            text.fontSize = fontSize;
            text.color = Color.white;
            text.alignment = TextAlignmentOptions.Center;
            text.textWrappingMode = TextWrappingModes.NoWrap;
            text.raycastTarget = false;
            Place(text.rectTransform, anchor, position, size);
            return text;
        }

        private static void Place(RectTransform rect, Vector2 anchor, Vector2 position, Vector2 size)
        {
            rect.anchorMin = rect.anchorMax = rect.pivot = anchor;
            rect.sizeDelta = size;
            rect.anchoredPosition = position;
        }
    }
}

using UnityEngine;

namespace Battles
{
    /// <summary>
    /// 화면 덧층을 카메라 구멍 · 둥근 모서리 · 아래 손잡이 줄을 뺀 곳에 담는 네모. 화면 끝에 붙는 것(초상화 · 단추)은 캔버스가 아니라 이 밑에 둔다.
    /// 좌우는 더 많이 들어간 쪽에 맞춰 똑같이 들인다 — 구멍이 한쪽에만 있어도 가운데 것은 화면 가운데에 남고, 폰을 반대로 돌려 쥐어도 짜임이 바뀌지 않는다.
    /// </summary>
    public sealed class ScreenSafeArea : MonoBehaviour
    {
        private RectTransform _rect = null;
        private Vector2 _contentSize = Vector2.zero;
        private Rect _applied = Rect.zero;
        private Vector2 _appliedCanvasSize = Vector2.zero;

        // UnityEngine.Device: 기기에서는 Screen 과 같고, 에디터의 시뮬레이터 창에서는 고른 휴대폰의 값을 준다.
        /// <summary>덧층을 놓아도 되는 네모(화면 전체 = 0~1).</summary>
        public static Rect Viewport => ToViewport(UnityEngine.Device.Screen.safeArea, UnityEngine.Device.Screen.width, UnityEngine.Device.Screen.height);

        /// <summary>한쪽 옆에서 들어온 너비 ÷ 화면 가로.</summary>
        public static float SideInsetShare => Viewport.xMin;

        /// <param name="contentSize">늘 통째로 보여야 하는 판의 크기(캔버스 단위) — 안전한 네모가 이보다 좁으면 그만큼 줄인다. 0 이면 줄이지 않는다.</param>
        public static RectTransform Create(Transform canvas, Vector2 contentSize = default)
        {
            var safeArea = new GameObject("SafeArea", typeof(RectTransform)).AddComponent<ScreenSafeArea>();
            safeArea._rect = (RectTransform)safeArea.transform;
            safeArea._rect.SetParent(canvas, false);
            safeArea._contentSize = contentSize;
            safeArea.Apply();
            return safeArea._rect;
        }

        /// <summary>기기가 알려 준 안전한 네모(픽셀)를 화면 비율(0~1)로 — 좌우는 같게. 값이 비었으면 화면 전체.</summary>
        public static Rect ToViewport(Rect safeArea, int screenWidth, int screenHeight)
        {
            if (screenWidth <= 0 || screenHeight <= 0 || safeArea.width <= 0f || safeArea.height <= 0f)
                return new Rect(0f, 0f, 1f, 1f);

            float side = Mathf.Clamp(Mathf.Max(safeArea.xMin, screenWidth - safeArea.xMax) / screenWidth, 0f, 0.5f);
            float bottom = Mathf.Clamp01(safeArea.yMin / screenHeight);
            float top = Mathf.Clamp(safeArea.yMax / screenHeight, bottom, 1f);
            return Rect.MinMaxRect(side, bottom, 1f - side, top);
        }

        // 폰을 돌리거나 접으면 바뀐다.
        private void Update()
        {
            var canvasSize = ((RectTransform)_rect.parent).rect.size;
            if (Viewport != _applied || canvasSize != _appliedCanvasSize)
                Apply();
        }

        private void Apply()
        {
            _applied = Viewport;
            _appliedCanvasSize = ((RectTransform)_rect.parent).rect.size;
            _rect.anchorMin = _applied.min;
            _rect.anchorMax = _applied.max;
            _rect.offsetMin = _rect.offsetMax = Vector2.zero;

            Vector2 size = Vector2.Scale(_appliedCanvasSize, _applied.size);
            bool isShrinkable = _contentSize.x > 0f && _contentSize.y > 0f && size.x > 0f && size.y > 0f;
            _rect.localScale = Vector3.one * (isShrinkable ? Mathf.Min(1f, size.x / _contentSize.x, size.y / _contentSize.y) : 1f);
        }
    }
}

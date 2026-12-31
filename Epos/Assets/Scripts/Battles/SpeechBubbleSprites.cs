using UnityEngine;

namespace Battles
{
    /// <summary>
    /// 말풍선 그림(옅게 물든 흰 채움 + 남색 테두리 + 부드러운 그림자)을 코드로 한 번 만든다 — 아직 그린 풍선 그림이 없어서 쓰는 더미(⚑ 본 그림은 아트가 맡는다).
    /// 그림은 풍선보다 둘레로 Margin 만큼 크다(그림자 자리). 둥근 풍선은 모서리를 지키며 9칸으로 늘리고,
    /// 가시 · 구름 풍선은 늘리면 무늬가 찌그러지므로 넓이마다 따로 만든다(무늬 하나의 크기가 늘 같다).
    /// </summary>
    internal static class SpeechBubbleSprites
    {
        /// <summary>그림이 풍선 밖으로 나온 둘레(유닛) — 그림자가 들어간다.</summary>
        public const float Margin = 0.18f;
        private const float Outline = 0.055f;

        private const float PixelsPerUnit = 64f;
        private const float ShadowSoft = 0.08f;
        private const float ShadowAlpha = 0.3f;
        private const float RoundRadius = 0.46f;
        private const float SpikeDepth = 0.26f;
        private const float SpikeSpacing = 0.46f;
        private const float SpikeCurve = 1.6f;        // 1 = 곧은 옆선 · 클수록 오목
        private static readonly float[] SpikeLengths = { 1f, 0.82f, 0.64f };
        private const float CloudSpacing = 0.62f;
        private const float CloudDepth = 0.14f;
        private static readonly Vector2 ShadowOffset = new Vector2(0.03f, -0.07f);

        private static readonly Color Line = new Color(0.13f, 0.15f, 0.27f, 1f);
        private static readonly Color SoftLine = new Color(0.45f, 0.48f, 0.62f, 1f);
        // 채움의 아래쪽 색(위는 흰색).
        private static readonly Color NormalTint = new Color(0.86f, 0.92f, 1f, 1f);
        private static readonly Color ShoutTint = new Color(1f, 0.87f, 0.84f, 1f);
        private static readonly Color WhisperTint = new Color(0.88f, 0.88f, 0.96f, 1f);

        /// <summary>둥근 풍선(모서리 반경을 지키는 9칸 늘림).</summary>
        public static Sprite CreateRoundBody()
        {
            const float side = 1.15f;
            var core = new Vector2(side * 0.5f - RoundRadius, side * 0.5f - RoundRadius);
            float border = (Margin + RoundRadius) * PixelsPerUnit;
            return Draw(side, side, new Vector4(border, border, border, border), Line, NormalTint, (x, y) =>
            {
                var q = new Vector2(Mathf.Abs(x) - core.x, Mathf.Abs(y) - core.y);
                return new Vector2(Mathf.Max(q.x, 0f), Mathf.Max(q.y, 0f)).magnitude + Mathf.Min(Mathf.Max(q.x, q.y), 0f) - RoundRadius;
            });
        }

        /// <summary>가시 돋친 풍선(외침): 옆선이 오목하고 길이가 조금씩 다르다.</summary>
        public static Sprite CreateSpikyBody(float width, float height)
        {
            var rim = new Rim(width, height, SpikeSpacing, SpikeDepth);
            return Draw(width, height, Vector4.zero, Line, ShoutTint, (x, y) =>
            {
                rim.Locate(x, y, out float toRim, out int index, out float aside);
                float near = Mathf.Max(0f, 1f - Mathf.Abs(aside) * 2f / rim.Spacing);   // 1 = 가시 끝 · 0 = 골
                float tall = SpikeDepth * SpikeLengths[index % SpikeLengths.Length];
                float slope = tall * SpikeCurve * Mathf.Pow(near, SpikeCurve - 1f) * 2f / rim.Spacing;
                return (toRim - tall * Mathf.Pow(near, SpikeCurve)) / Mathf.Sqrt(1f + slope * slope);
            });
        }

        /// <summary>구름 풍선(속말): 둥근 혹이 둘레를 돈다.</summary>
        public static Sprite CreateCloudBody(float width, float height)
        {
            var rim = new Rim(width, height, CloudSpacing, CloudDepth);
            float radius = (CloudDepth * CloudDepth + rim.Spacing * rim.Spacing * 0.25f) / (2f * CloudDepth);
            return Draw(width, height, Vector4.zero, SoftLine, WhisperTint, (x, y) =>
            {
                rim.Locate(x, y, out float toRim, out _, out float aside);
                float up = toRim - CloudDepth + radius;
                return up > 0f ? Mathf.Sqrt(aside * aside + up * up) - radius : up - radius;
            });
        }

        /// <summary>작은 동그라미(속말 풍선 아래 · 지름 1유닛 — 크기를 곱해 쓴다).</summary>
        public static Sprite CreateDot()
        {
            return Draw(1f, 1f, Vector4.zero, SoftLine, WhisperTint, (x, y) => new Vector2(x, y).magnitude - 0.5f, 0.14f);
        }

        // 가운데가 (0, 0)인 꼴의 거리 함수(유닛 · 안쪽 음수)로 그림자 → 채움 → 테두리를 차례로 얹는다.
        private static Sprite Draw(float width, float height, Vector4 border, Color line, Color tint, System.Func<float, float, float> distanceAt,
            float outline = Outline)
        {
            int columns = Mathf.CeilToInt((width + Margin * 2f) * PixelsPerUnit);
            int rows = Mathf.CeilToInt((height + Margin * 2f) * PixelsPerUnit);
            var pixels = new Color[columns * rows];
            for (int row = 0; row < rows; row++)
            {
                float y = (row + 0.5f - rows * 0.5f) / PixelsPerUnit;
                var fill = Color.Lerp(tint, Color.white, Mathf.SmoothStep(0f, 1f, (y / height + 0.5f) * 1.6f));
                for (int column = 0; column < columns; column++)
                {
                    float x = (column + 0.5f - columns * 0.5f) / PixelsPerUnit;
                    float distance = distanceAt(x, y);
                    float shape = Mathf.Clamp01(0.5f - distance * PixelsPerUnit);
                    float edge = Mathf.Clamp01(0.5f + (distance + outline) * PixelsPerUnit);
                    float shadow = shape >= 1f ? 0f
                        : ShadowAlpha * Mathf.SmoothStep(1f, 0f, distanceAt(x - ShadowOffset.x, y - ShadowOffset.y) / (ShadowSoft * 2f) + 0.5f);

                    float under = shadow * (1f - shape);
                    float alpha = shape + under;
                    var color = alpha > 0f ? Color.Lerp(line, Color.Lerp(fill, line, edge), shape / alpha) : line;
                    color.a = alpha;
                    pixels[row * columns + column] = color;
                }
            }

            var texture = NewTexture(columns, rows);
            texture.SetPixels(pixels);
            texture.Apply(true, true);
            var sprite = Sprite.Create(texture, new Rect(0f, 0f, columns, rows), new Vector2(0.5f, 0.5f), PixelsPerUnit, 0, SpriteMeshType.FullRect, border);
            sprite.hideFlags = HideFlags.DontSave;
            return sprite;
        }

        private static Texture2D NewTexture(int width, int height)
        {
            return new Texture2D(width, height, TextureFormat.RGBA32, true)
            {
                wrapMode = TextureWrapMode.Clamp,
                filterMode = FilterMode.Trilinear,
                hideFlags = HideFlags.DontSave,
            };
        }

        /// <summary>
        /// 양 끝이 둥근 띠의 둘레를 같은 간격으로 나눠 무늬를 돋운 테두리. 무늬는 둘레에 곧게 선다(넓은 풍선에서 눕지 않게).
        /// </summary>
        private readonly struct Rim
        {
            private readonly Vector2 _core;       // 둥근 모서리의 중심(첫 사분면)
            private readonly float _corner;       // 모서리 반지름
            private readonly float _quarter;      // 둘레의 1/4

            public int Count { get; }
            /// <summary>무늬 하나의 폭(유닛).</summary>
            public float Spacing { get; }

            public Rim(float width, float height, float spacing, float depth)
            {
                var half = new Vector2(width * 0.5f - depth, height * 0.5f - depth);
                _corner = Mathf.Min(half.x, half.y) * 0.95f;
                _core = half - new Vector2(_corner, _corner);
                _quarter = _core.y + _corner * Mathf.PI * 0.5f + _core.x;
                Count = Mathf.Max(6, Mathf.RoundToInt(_quarter * 4f / spacing));
                Spacing = _quarter * 4f / Count;
            }

            /// <summary>그 점에서 둘레까지의 거리(안쪽 음수) · 몇째 무늬인가 · 무늬 가운데에서 옆으로 벗어난 거리.</summary>
            public void Locate(float x, float y, out float toRim, out int index, out float aside)
            {
                var q = new Vector2(Mathf.Abs(x) - _core.x, Mathf.Abs(y) - _core.y);
                float along;
                if (q.x > 0f && q.y > 0f)
                {
                    toRim = q.magnitude - _corner;
                    along = _core.y + _corner * Mathf.Atan2(q.y, q.x);
                }
                else if (q.x > q.y)
                {
                    toRim = q.x - _corner;
                    along = _core.y + q.y;
                }
                else
                {
                    toRim = q.y - _corner;
                    along = _quarter - _core.x - q.x;
                }

                if (x < 0f)
                    along = 2f * _quarter - along;
                if (y < 0f)
                    along = 4f * _quarter - along;

                float at = Mathf.Repeat(along / Spacing, Count);
                index = Mathf.Min((int)at, Count - 1);
                aside = (at - index - 0.5f) * Spacing;
            }
        }
    }
}

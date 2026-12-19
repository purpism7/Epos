using UnityEngine;

namespace Battles
{
    /// <summary>
    /// 말풍선 그림(흰 채움 + 어두운 테두리)을 코드로 한 번 만든다 — 아직 그린 풍선 그림이 없어서 쓰는 더미(⚑ 본 그림은 아트가 맡는다).
    /// 모두 FullRect 라 SpriteRenderer 의 Sliced 크기로 늘려 쓴다(둥근 풍선만 모서리를 지키는 테두리가 있다).
    /// </summary>
    internal static class SpeechBubbleSprites
    {
        private static readonly Color Fill = Color.white;
        private static readonly Color Line = new Color(0.12f, 0.12f, 0.16f, 1f);

        /// <summary>둥근 네모(모서리 반경을 지키는 9칸 늘림).</summary>
        public static Sprite CreateRoundBody()
        {
            const int size = 64;
            const float radius = 20f;
            const float outline = 4f;
            var texture = NewTexture(size, size);
            var half = new Vector2(size * 0.5f, size * 0.5f);
            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    var p = new Vector2(x + 0.5f, y + 0.5f) - half;
                    var q = new Vector2(Mathf.Abs(p.x), Mathf.Abs(p.y)) - (half - new Vector2(radius, radius) - Vector2.one);
                    float distance = new Vector2(Mathf.Max(q.x, 0f), Mathf.Max(q.y, 0f)).magnitude + Mathf.Min(Mathf.Max(q.x, q.y), 0f) - radius;
                    texture.SetPixel(x, y, Shade(distance, outline, true));
                }
            }

            return Finish(texture, 64f, new Vector4(24f, 24f, 24f, 24f));
        }

        /// <summary>가시 돋친 타원(외침).</summary>
        public static Sprite CreateSpikyBody()
        {
            const int width = 256;
            const int height = 128;
            const int spikes = 16;
            const float outline = 4f;
            var texture = NewTexture(width, height);
            float rx = width * 0.5f - 2f;
            float ry = height * 0.5f - 2f;
            for (int y = 0; y < height; y++)
            {
                for (int x = 0; x < width; x++)
                {
                    float u = (x + 0.5f - width * 0.5f) / rx;
                    float v = (y + 0.5f - height * 0.5f) / ry;
                    float rho = Mathf.Sqrt(u * u + v * v);
                    float turn = Mathf.Repeat(Mathf.Atan2(v, u) / (2f * Mathf.PI) * spikes, 1f);
                    float edge = 0.8f + 0.2f * (1f - Mathf.Abs(turn * 2f - 1f));
                    texture.SetPixel(x, y, Shade((rho - edge) * ry, outline, true));
                }
            }

            return Finish(texture, 128f, Vector4.zero);
        }

        /// <summary>점선 테두리 타원(속말).</summary>
        public static Sprite CreateDottedBody()
        {
            const int width = 256;
            const int height = 128;
            const int dashes = 26;
            const float outline = 3f;
            var texture = NewTexture(width, height);
            float rx = width * 0.5f - 2f;
            float ry = height * 0.5f - 2f;
            for (int y = 0; y < height; y++)
            {
                for (int x = 0; x < width; x++)
                {
                    float u = (x + 0.5f - width * 0.5f) / rx;
                    float v = (y + 0.5f - height * 0.5f) / ry;
                    float rho = Mathf.Sqrt(u * u + v * v);
                    bool dash = Mathf.Repeat(Mathf.Atan2(v, u) / (2f * Mathf.PI) * dashes, 1f) < 0.55f;
                    texture.SetPixel(x, y, Shade((rho - 0.97f) * ry, outline, dash));
                }
            }

            return Finish(texture, 128f, Vector4.zero);
        }

        /// <summary>꼬리: 위가 넓고 아래 끝이 뾰족한 세모(위 가장자리는 풍선이 덮는다).</summary>
        public static Sprite CreateTail()
        {
            const int width = 32;
            const int height = 64;
            const float outline = 3f;
            var texture = NewTexture(width, height);
            float halfWidth = width * 0.5f - 1f;
            float slope = Mathf.Sqrt(height * height + halfWidth * halfWidth) / height;
            for (int y = 0; y < height; y++)
            {
                for (int x = 0; x < width; x++)
                {
                    float fromCenter = Mathf.Abs(x + 0.5f - width * 0.5f);
                    float allowed = halfWidth * (y + 0.5f) / height;
                    float distance = (fromCenter - allowed) / slope;
                    texture.SetPixel(x, y, Shade(distance, outline, true));
                }
            }

            return Finish(texture, 64f, Vector4.zero);
        }

        /// <summary>작은 동그라미(속말의 꼬리 대신).</summary>
        public static Sprite CreateDot()
        {
            const int size = 32;
            const float outline = 3f;
            var texture = NewTexture(size, size);
            float radius = size * 0.5f - 1.5f;
            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    float distance = new Vector2(x + 0.5f - size * 0.5f, y + 0.5f - size * 0.5f).magnitude - radius;
                    texture.SetPixel(x, y, Shade(distance, outline, true));
                }
            }

            return Finish(texture, 32f, Vector4.zero);
        }

        // 가장자리까지의 거리(픽셀 · 안쪽 음수) → 색: 바깥 투명 · 가장자리 outline 픽셀은 테두리 · 안은 채움(가장자리 1픽셀은 부드럽게).
        private static Color Shade(float distance, float outline, bool drawLine)
        {
            float alpha = Mathf.Clamp01(0.5f - distance);
            float line = drawLine ? Mathf.Clamp01(distance + outline + 0.5f) : 0f;
            var color = Color.Lerp(Fill, Line, line);
            color.a = alpha;
            return color;
        }

        private static Texture2D NewTexture(int width, int height)
        {
            return new Texture2D(width, height, TextureFormat.RGBA32, false)
            {
                wrapMode = TextureWrapMode.Clamp,
                filterMode = FilterMode.Bilinear,
                hideFlags = HideFlags.DontSave,
            };
        }

        private static Sprite Finish(Texture2D texture, float pixelsPerUnit, Vector4 border)
        {
            texture.Apply(false, true);
            var sprite = Sprite.Create(texture, new Rect(0f, 0f, texture.width, texture.height), new Vector2(0.5f, 0.5f), pixelsPerUnit, 0,
                SpriteMeshType.FullRect, border);
            sprite.hideFlags = HideFlags.DontSave;
            return sprite;
        }
    }
}

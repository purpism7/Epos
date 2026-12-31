using System.Collections.Generic;
using UnityEngine;

namespace Battles.Speech
{
    /// <summary>말풍선이 설 수 있는 자리(말한 기사 기준). «제 쪽» = 그 기사의 진영 쪽(아군 = 왼쪽).</summary>
    public enum SpeechSpot
    {
        /// <summary>머리 위 · 제 쪽(기본).</summary>
        Above = 0,
        /// <summary>얼굴 옆 · 제 쪽.</summary>
        Beside = 1,
        /// <summary>머리 위 · 맞은쪽.</summary>
        AboveOther = 2,
        /// <summary>머리 위 더 높이 · 제 쪽.</summary>
        High = 3,
        /// <summary>얼굴 옆 · 맞은쪽.</summary>
        BesideOther = 4,
    }

    /// <summary>
    /// 말풍선 자리 고르기(순수 셈 · 표현 전용 · 값 ⚑): 정해 둔 자리 다섯 가운데 다른 기사 · 먼저 뜬 말풍선 · 화면 밖을 가장 덜 가리는 곳을 고른다.
    /// 꼬리가 없으므로 어느 자리든 말한 기사의 머리에 붙어 있어야 하고, 다른 기사의 머리에 더 가까우면 그 기사의 말로 읽히므로 벌점을 준다.
    /// </summary>
    public static class SpeechBubblePlacement
    {
        /// <summary>기사 그림의 키 · 반 너비(3대3 장면의 그림 0.75배에서).</summary>
        public const float BodyHeight = 3.3f;
        public const float BodyHalfWidth = 1.05f;

        /// <summary>자리를 옮길 만한 차이(가리는 넓이) — 이보다 적게 나아지면 그대로 둔다.</summary>
        public const float SwitchMargin = 0.8f;

        private const float HpBarRoom = 0.4f;       // 다른 기사의 HP 바도 가리지 않게 몸 위로 더 잡는 높이
        private const float HeadHeight = 2.4f;      // 발에서 얼굴 가운데까지
        private const float MisreadCost = 2f;       // 말한 기사보다 다른 기사의 얼굴에 더 가까운 자리의 벌점
        private const float SideShift = 0.45f;      // 머리 위 자리: 풍선의 가까운 끝이 기사 가운데에서 비켜 서는 거리
        private const float BesideGap = 0.15f;      // 얼굴 옆 자리: 몸과 풍선 사이
        private const float BesideDrop = 0.9f;      // 얼굴 옆 자리: 머리 끝에서 풍선 가운데까지 내려오는 높이
        private const float HighLift = 1.4f;
        private const float BubbleWeight = 3f;      // 글끼리 겹치는 것 · 화면 밖으로 나가는 것은 몸을 가리는 것보다 나쁘다
        private const float OutsideWeight = 3f;

        private static readonly float[] Bias = { 0f, 0.4f, 0.5f, 0.6f, 0.9f };   // 비슷하면 앞자리(SpeechSpot 차례)

        /// <summary>그 자리에 섰을 때 풍선이 차지하는 네모. ownSide = 진영 쪽(왼쪽 -1 · 오른쪽 +1) · headGap = 머리 끝에서 풍선 아래 끝까지.</summary>
        public static Rect RectOf(SpeechSpot spot, float headX, float headY, Vector2 size, float ownSide, float headGap)
        {
            float side = SideOf(spot, ownSide);
            bool beside = IsBeside(spot);
            float near = beside ? BodyHalfWidth + BesideGap : SideShift;
            float centerX = headX + side * (near + size.x * 0.5f);
            float centerY = beside ? headY - BesideDrop : headY + headGap + size.y * 0.5f + (spot == SpeechSpot.High ? HighLift : 0f);
            return new Rect(centerX - size.x * 0.5f, centerY - size.y * 0.5f, size.x, size.y);
        }

        /// <summary>그 자리에서 풍선이 선 쪽(왼쪽 -1 · 오른쪽 +1).</summary>
        public static float SideOf(SpeechSpot spot, float ownSide)
        {
            return spot == SpeechSpot.AboveOther || spot == SpeechSpot.BesideOther ? -ownSide : ownSide;
        }

        public static bool IsBeside(SpeechSpot spot) => spot == SpeechSpot.Beside || spot == SpeechSpot.BesideOther;

        // 발 자리에 선 기사의 몸(HP 바까지).
        private static Rect BodyOf(Vector2 feet)
        {
            return new Rect(feet.x - BodyHalfWidth, feet.y, BodyHalfWidth * 2f, BodyHeight + HpBarRoom);
        }

        /// <summary>
        /// 가장 덜 가리는 자리. 이미 서 있으면(current) 뚜렷이 나아질 때만, 같은 쪽 안에서만 옮긴다(말한 기사의 얼굴 앞을 가로지르지 않게). aboveOnly = 얼굴 옆 자리를 쓰지 않는다(속말 — 동그라미가 머리로 이어져야 함).
        /// </summary>
        /// <param name="feet">말한 기사의 발 자리.</param>
        /// <param name="headY">말한 기사의 그림 위 끝 높이.</param>
        /// <param name="otherFeet">말한 기사를 뺀 서 있는 기사들의 발 자리.</param>
        /// <param name="earlierBubbles">먼저 뜬 말풍선들.</param>
        /// <param name="view">글이 보이는 화면 네모(월드).</param>
        public static SpeechSpot Choose(SpeechSpot? current, Vector2 feet, float headY, Vector2 size, float ownSide, float headGap, bool aboveOnly,
            IReadOnlyList<Vector2> otherFeet, IReadOnlyList<Rect> earlierBubbles, Rect view)
        {
            var best = SpeechSpot.Above;
            float bestCost = float.MaxValue;
            float currentCost = float.MaxValue;
            for (int i = 0; i < Bias.Length; i++)
            {
                var spot = (SpeechSpot)i;
                if (aboveOnly && IsBeside(spot))
                    continue;

                if (current.HasValue && SideOf(spot, ownSide) != SideOf(current.Value, ownSide))
                    continue;

                float cost = Bias[i] + CoverOf(RectOf(spot, feet.x, headY, size, ownSide, headGap), feet, otherFeet, earlierBubbles, view);
                if (spot == current)
                    currentCost = cost;

                if (cost < bestCost)
                {
                    bestCost = cost;
                    best = spot;
                }
            }

            return current.HasValue && currentCost - bestCost < SwitchMargin ? current.Value : best;
        }

        // 가리는 넓이의 합 + 남의 말로 읽힐 벌점(작을수록 좋다).
        private static float CoverOf(Rect rect, Vector2 feet, IReadOnlyList<Vector2> otherFeet, IReadOnlyList<Rect> earlierBubbles, Rect view)
        {
            float cover = OutsideWeight * (rect.width * rect.height - OverlapArea(rect, view));
            float ownDistance = SqrDistanceToHead(rect, feet);
            bool misread = false;
            for (int i = 0; i < otherFeet.Count; i++)
            {
                cover += OverlapArea(rect, BodyOf(otherFeet[i]));
                misread |= SqrDistanceToHead(rect, otherFeet[i]) < ownDistance;
            }

            if (misread)
                cover += MisreadCost;

            for (int i = 0; i < earlierBubbles.Count; i++)
                cover += BubbleWeight * OverlapArea(rect, earlierBubbles[i]);

            return cover;
        }

        // 풍선 가장자리에서 그 기사의 얼굴까지(제곱).
        private static float SqrDistanceToHead(Rect rect, Vector2 feet)
        {
            var head = new Vector2(feet.x, feet.y + HeadHeight);
            var closest = new Vector2(Mathf.Clamp(head.x, rect.xMin, rect.xMax), Mathf.Clamp(head.y, rect.yMin, rect.yMax));
            return (head - closest).sqrMagnitude;
        }

        private static float OverlapArea(Rect a, Rect b)
        {
            float width = Mathf.Min(a.xMax, b.xMax) - Mathf.Max(a.xMin, b.xMin);
            float height = Mathf.Min(a.yMax, b.yMax) - Mathf.Max(a.yMin, b.yMin);
            return width > 0f && height > 0f ? width * height : 0f;
        }
    }
}

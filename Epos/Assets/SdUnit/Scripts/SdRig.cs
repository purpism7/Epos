// 싸움 유닛(SD 점 그림)의 파츠 자리와 서 있는 동작(숨쉬기)을 셈하는 순수 코드 — 유니티를 모른다(시험하기 쉽게 · 표현 전용).
// 🔵 제제 2026-12-09: 팔은 그리지 않고 손이 따로 붙는다 · 무기는 몸 그림에 넣지 않고 따로 가진다(12-07) · 초상화에서는 머리 꼴 · 머리 색만 따라온다.
// 그래서 파츠는 여섯: 몸(팔 없음) · 머리 · 검 · 오른손 · 왼손 · 방패. 자리의 단위는 «그림의 점 한 칸», 기준은 발밑 가운데(x 오른쪽 · y 위).
// 🔵 제제 2026-12-09(셋째): 16칸 틀의 라디아 그림이 통과 — 한 캐릭터 = 16 x 16칸(머리 11줄 · 몸 4줄 · 발 1줄 · `Docs/30_캐릭터DB/06_SD-점그림-형태-원리-한장.md`). 아래 자리 값은 전부 ⚑ 출발값이다(16칸 그림에 맞춘 것).
using System;

namespace Epos.SdUnit
{
    /// <summary>파츠 하나가 놓이는 자리(그림의 왼쪽 아래 귀퉁이) · 크기 · 그리는 차례(클수록 앞).</summary>
    public struct SdPlace
    {
        public int X, Y, W, H, Order;
        public SdPlace(int x, int y, int w, int h, int order) { X = x; Y = y; W = w; H = h; Order = order; }
    }

    public enum SdPart { Body = 0, Head = 1, Sword = 2, RightHand = 3, LeftHand = 4, Shield = 5 }

    /// <summary>파츠 그림의 크기(점).</summary>
    public struct SdSizes
    {
        public int HeadW, HeadH, BodyW, BodyH, HandW, HandH, SwordW, SwordH, ShieldW, ShieldH;
    }

    /// <summary>서 있는 동작의 한 순간 — 머리와 손이 아래로 내려간 칸 수(0 또는 1).</summary>
    public struct SdIdlePose
    {
        public int HeadDown, HandDown;
    }

    public static class SdRig
    {
        public const int PartCount = 6;
        // 머리 그림의 아랫부분(늘어진 머리칼 · 턱 선)이 몸 윗줄과 겹치는 칸 수 ⚑
        public const int NeckOverlap = 0;
        // 손이 몸 옆에서 떨어진 칸 수와, 머리가 클 때 손이 얼굴을 가리지 않게 하는 가장 가까운 거리 ⚑
        public const int HandGap = 3, HandMinX = 11;   // ⚑ 12-09 넷째: 무기를 키워 손을 더 바깥으로(8 → 11)
        // 몸 그림의 가운데가 머리 그림의 가운데에서 옆으로 어긋난 칸 수(그림에 딸린 값) ⚑
        public const int BodyDx = -1;
        // ⚑ 머리 그림의 왼쪽 끝에서 몸 가운데까지의 칸 수 — 묶은 머리가 오른쪽으로 길어져도 얼굴 자리가 밀리지 않게 고정한다(제제 12-09 «헤어 파츠를 키운다»).
        public const int HeadLeft = 8;
        // 검을 쥐는 자리(검 그림의 아래에서 몇 칸) · 방패 가운데가 손보다 올라간 칸 수 ⚑
        public const int SwordGrip = 2, ShieldLift = 1;
        // 숨쉬기 한 바퀴 = 8박 · 한 박의 길이(초) ⚑
        public const int IdleBeats = 8;
        public const float IdleBeatSeconds = 0.15f;

        /// <summary>파츠 여섯의 자리. 발밑 가운데가 (0, 0)이고 몸의 밑줄이 y = 0이다. 화면 왼쪽 손이 검, 오른쪽 손이 방패.</summary>
        public static SdPlace[] Layout(SdSizes s, SdIdlePose pose)
        {
            var places = new SdPlace[PartCount];
            int handX = Math.Max(s.BodyW / 2 + HandGap, HandMinX);
            int handY = s.BodyH / 2 - pose.HandDown;
            places[(int)SdPart.Body] = new SdPlace(-s.BodyW / 2 + BodyDx, 0, s.BodyW, s.BodyH, 0);
            places[(int)SdPart.Head] = new SdPlace(-HeadLeft, s.BodyH - NeckOverlap - pose.HeadDown, s.HeadW, s.HeadH, 1);
            places[(int)SdPart.Sword] = new SdPlace(-handX + BodyDx - s.SwordW / 2, handY - SwordGrip, s.SwordW, s.SwordH, 2);
            places[(int)SdPart.RightHand] = new SdPlace(-handX + BodyDx - s.HandW / 2, handY - s.HandH / 2, s.HandW, s.HandH, 3);
            places[(int)SdPart.LeftHand] = new SdPlace(handX + BodyDx - s.HandW / 2, handY - s.HandH / 2, s.HandW, s.HandH, 4);
            int shieldY = Math.Max(0, s.BodyH / 2 + ShieldLift - s.ShieldH / 2) - pose.HandDown;
            places[(int)SdPart.Shield] = new SdPlace(handX + BodyDx - s.ShieldW / 2, shieldY, s.ShieldW, s.ShieldH, 5);
            return places;
        }

        /// <summary>숨쉬기: 머리가 먼저 한 칸 내려가고 손(과 손에 든 것)이 한 박 늦게 따라간다. 몸은 움직이지 않는다(발이 땅에 붙어 있다).</summary>
        public static SdIdlePose Idle(int beat)
        {
            int b = ((beat % IdleBeats) + IdleBeats) % IdleBeats;
            return new SdIdlePose { HeadDown = b >= 2 && b <= 5 ? 1 : 0, HandDown = b >= 3 && b <= 6 ? 1 : 0 };
        }

        public static int BeatAt(float seconds) { return (int)Math.Floor(seconds / IdleBeatSeconds); }

        /// <summary>머리 : 몸의 비율 — 겹친 칸을 뺀 «보이는 머리 높이»를 몸 높이로 나눈 값.</summary>
        public static float HeadToBody(SdSizes s) { return (s.HeadH - NeckOverlap) / (float)s.BodyH; }
    }
}

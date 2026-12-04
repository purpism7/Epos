using UnityEngine;

namespace Battles.Simulation
{
    /// <summary>자기를 노린 강공격에 무엇으로 대응하나. 버팀 = 하던 대로 싸운다(받는 피해 그대로).</summary>
    public enum DefenseChoice
    {
        Endure = 0,
        Block = 1,
        Dash = 2,
    }

    /// <summary>
    /// 막기 · 대시 · 패링의 식과 고름 — 상태 없는 순수 함수(같은 입력 → 같은 답 · 난수 없음 🔵 운 없음 3-22).
    /// 식은 능력치 걸 자리 전수 한 장(C2 방어술 · B4 민첩 · mul)과 항목 정의 3-41 의 기준 세 점에서 왔다. 값은 모두 ⚑.
    /// </summary>
    public static class DefenseMath
    {
        // 2층 능력치 눈금(1~20).
        public const int MinSkill = 1;
        public const int MaxSkill = 20;

        // 막았을 때 받는 피해 배율 = BlockBase × (1 − BlockSlope × (방어술 − 10)/10) → 20/10/1 = 0.2/0.4/0.58 (전수 C2 ⚑).
        private const float BlockBase = 0.4f;
        private const float BlockSlope = 0.5f;

        // 대시 거리 = 바탕 × mul(민첩, 0.3) → 20/10/1 = ×1.3/×1/×0.73 (전수 B4 의 민첩 배율 ⚑).
        // 바탕(민첩 10 의 거리)은 HeavyAttackRules.DashDistance — 이동 속도와 상관없는 유니티 값이다(아래 DashDistance 참고).
        private const float DashNimbleWeight = 0.3f;

        // 패링 성공률 = 민첩 몫 × 방어술 몫(항목 정의 3-41 ⚑ 팀장 읽기).
        // 방어술 몫 = (방어술 − 8)/12 를 0~1 로 자름 → 20 = 1 · 14 = 0.5 · 8 아래 = 0.
        private const float ParryGuardFloor = 8f;
        private const float ParryGuardSpan = 12f;
        // 민첩 몫 = 민첩 3 · 10 · 20 에서 0.30 · 0.40 · 0.60 을 곧은 선 둘로(3 아래는 3~10 의 기울기로 이어감).
        private const float ParryNimbleLow = 3f;
        private const float ParryNimbleMid = 10f;
        private const float ParryNimbleHigh = 20f;
        private const float ParryShareLow = 0.30f;
        private const float ParryShareMid = 0.40f;
        private const float ParryShareHigh = 0.60f;

        /// <summary>2층 배율 꼴 하나(전수 한 장 «mul»): 1 + k × (v − 10)/10 → 10 = 1 · 20 = 1 + k · 1 = 1 − 0.9k.</summary>
        public static float Mul(int skill, float weight)
        {
            return 1f + weight * (ClampSkill(skill) - BattleUnitStats.DefaultSkill) / 10f;
        }

        /// <summary>
        /// 반올림(0.5 는 올림 — 통의 Math.round 와 같게 ⚑). 피해에만 쓴다(초 → 틱은 BattleUnit.SecondsToTicks 그대로).
        /// Mathf.RoundToInt 는 0.5 를 짝수 쪽으로 보내 «25 × 0.1 = 2.5 → 2» 처럼 내려가는 값이 생긴다.
        /// </summary>
        public static int RoundHalfUp(float value)
        {
            return Mathf.FloorToInt(value + 0.5f);
        }

        /// <summary>0~1 비율 → 천분율 정수(0~1000, 반올림). NaN 은 0.</summary>
        public static int ToPermille(float ratio)
        {
            return float.IsNaN(ratio) ? 0 : Mathf.Clamp(RoundHalfUp(Mathf.Clamp01(ratio) * 1000f), 0, 1000);
        }

        /// <summary>능력치를 눈금(1~20) 안으로.</summary>
        public static int ClampSkill(int skill)
        {
            return Mathf.Clamp(skill, MinSkill, MaxSkill);
        }

        /// <summary>막았을 때 받는 피해 배율(0 이상).</summary>
        public static float BlockDamageScale(int guardArt)
        {
            return Mathf.Max(0f, BlockBase * (1f - BlockSlope * (ClampSkill(guardArt) - BattleUnitStats.DefaultSkill) / 10f));
        }

        /// <summary>
        /// 대시 거리(0 이상). baseDistance = 민첩 10 의 거리.
        /// ⚑ 통(418e3b4)은 바탕을 «조작 대시의 0.4배 = 0.3 × 걷기 빠르기»로 잡아 빠르기에 따라 달랐다. 여기는 빠르기와 상관없는 값이다
        /// (기본 이동 속도 5 에서는 1.5 로 같다 — 항목 3-30 «전수 한 장의 1.5 는 옛 셈»).
        /// </summary>
        public static float DashDistance(float baseDistance, int nimble)
        {
            return Mathf.Max(0f, baseDistance * Mul(nimble, DashNimbleWeight));
        }

        /// <summary>패링 성공률(0~1). 방어술 20 · 민첩 20 / 10 / 3 = 0.6 / 0.4 / 0.3(🔵 3-41 기준) · 10 / 10 ≈ 0.067.</summary>
        public static float ParryChance(int guardArt, int nimble)
        {
            float guardShare = Mathf.Clamp01((ClampSkill(guardArt) - ParryGuardFloor) / ParryGuardSpan);

            float n = ClampSkill(nimble);
            float nimbleShare = n <= ParryNimbleMid
                ? ParryShareLow + (n - ParryNimbleLow) * (ParryShareMid - ParryShareLow) / (ParryNimbleMid - ParryNimbleLow)
                : ParryShareMid + (n - ParryNimbleMid) * (ParryShareHigh - ParryShareMid) / (ParryNimbleHigh - ParryNimbleMid);

            return Mathf.Clamp01(nimbleShare * guardShare);
        }

        /// <summary>
        /// 자기를 노린 강공격에 무엇으로 대응하나(🔵 3-33 · 3-35 · 3-37 · 3-47 · 3-49 · 승재 전달 5′절 가).
        ///   막기 가능 = 방어술 ≥ 문턱 · 막기 쿨 끝 / 대시 가능 = 대시 패시브 · 대시 쿨 끝.
        ///   둘 다 가능: HP 가 낮으면 대시 · 아니면 방어술 ≥ 민첩이면 막기(같은 값이면 막기 🔵 3-33 ①) · 아니면 대시.
        ///   하나만 가능: 그것. 둘 다 못 함: 버팀(패시브가 없는 기사는 HP 가 낮아도 계속 교전 🔵 3-47).
        /// ⚑ 고른 읽기(기획 확인 전): «둘 다 가능 → 방어술 · 민첩 비교»는 🔵 3-33 ①(같은 값이면 막기)을 따른 것이다. 그런데 승재 전달 5′ 가의
        ///   대시 줄과 3-34 ㉰는 «대시 패시브 기사는 대시가 먼저 · 대시가 쿨일 때만 막기»로도 읽힌다 — 🔵끼리 부딪치는 곳이라 기획에 묻는다.
        ///   «막기가 쿨이면 대시»도 같은 읽기다(3-49 가 바꾼 것은 «대시 쿨 → 막기» 한쪽뿐).
        /// ⚑ 열린 것(넣지 않음): 판단력이 «HP 가 낮다»의 문턱을 고르는 꼴(통 = 30% × min(1, 판단력/15) — 판정 전) · 예측력의 늦게 알아챔.
        /// </summary>
        public static DefenseChoice Choose(bool canBlock, bool canDash, bool isLowHp, int guardArt, int nimble)
        {
            if (canBlock && canDash)
            {
                if (isLowHp)
                    return DefenseChoice.Dash;

                return ClampSkill(guardArt) >= ClampSkill(nimble) ? DefenseChoice.Block : DefenseChoice.Dash;
            }

            if (canDash)
                return DefenseChoice.Dash;

            return canBlock ? DefenseChoice.Block : DefenseChoice.Endure;
        }
    }
}

using UnityEngine;

namespace Battles.Simulation
{
    /// <summary>
    /// 대담성 규칙(정신 능력치 걸 자리 명세 1절 · 🔵 자리와 방향 · ⚑ 값) — 적이 몰린 곳의 표적은 대담성이 낮을수록 점수를 깎는다.
    /// 잘못된 값(음수 · NaN · 무한대)은 0 으로 고쳐 쓴다. Penalty 0 이면 끈다.
    /// </summary>
    public readonly struct BoldnessRules
    {
        /// <summary>위험 1 · 대담성 0 일 때 깎을 점수(표적 점수는 0~100).</summary>
        public float Penalty { get; }
        /// <summary>표적 곁의 다른 적이 이 수면 위험 1.</summary>
        public int CrowdMax { get; }

        public BoldnessRules(float penalty, int crowdMax)
        {
            Penalty = penalty > 0f && !float.IsInfinity(penalty) ? penalty : 0f;
            CrowdMax = Mathf.Max(1, crowdMax);
        }

        /// <summary>⚑ 통의 값(30 · 1). 깨지는 조건: 편성이 커져 적이 더 자주 뭉치면 너무 세진다 — 그때 다시 센다.</summary>
        public static BoldnessRules Default => new BoldnessRules(30f, 1);
    }

    /// <summary>정신 능력치의 순수 식(정신 능력치 걸 자리 명세 · 운 없음). 능력치는 1~20 으로 자른 값을 받는다.</summary>
    public static class MentalMath
    {
        /// <summary>대담성의 «없을 때» 값 — 깎지 않는다(대담성을 넣기 전과 같다).</summary>
        public const int FullBoldness = 20;
        /// <summary>승부욕의 «없을 때» 값 — 물러섬 문턱이 그대로다(승부욕을 넣기 전과 같다).</summary>
        public const int MiddleTenacity = 10;
        /// <summary>판단력의 «없을 때» 값(능력치 칸 한 장) — 모든 위협을 셈에 넣는다.</summary>
        public const int FullJudgment = 20;

        /// <summary>적이 몰린 정도 0~1. around = 표적 둘레의 적 수(표적 자신 포함).</summary>
        public static float Risk(int around, in BoldnessRules rules)
        {
            return Mathf.Clamp01((float)(around - 1) / rules.CrowdMax);
        }

        /// <summary>표적 점수에서 깎을 양 = Penalty × 위험 × (20 − 대담성) ÷ 20(명세 1-1 boldPenalty).</summary>
        public static float BoldnessPenalty(float risk, int boldness, in BoldnessRules rules)
        {
            return rules.Penalty * risk * (FullBoldness - boldness) / FullBoldness;
        }

        /// <summary>
        /// 판단력이 그 위협을 셈에 넣는가(위협 점수 한 장 3-1 ② ③): 눈에 띔(나를 노렸다 1 + 곧 터진다 1) + 0.5 ≥ 2 × (1 − 판단력 ÷ 20) 을 정수로 옮긴 것.
        /// 15 이상 = 모두 · 5~14 = 하나만 갖춰도 · 4 이하 = 둘 다 갖춰야.
        /// </summary>
        public static bool CountsThreat(int judgment, bool isAimedAtMe, bool isConcrete)
        {
            int salience = (isAimedAtMe ? 1 : 0) + (isConcrete ? 1 : 0);
            return judgment >= 15 - 10 * salience;
        }

        /// <summary>
        /// 승부욕을 건 물러섬 문턱(천분율 · 명세 3′-1). 기본 문턱의 몫만 0배(승부욕 20) ~ 1.9배(승부욕 1)로 바뀌고 성향 · 방침이 더한 몫은 남는다.
        /// 물러서지 않는 유닛(문턱 0)은 승부욕이 낮아도 물러서지 않는다.
        /// </summary>
        public static int RetreatPermille(int thresholdPermille, int basePermille, int tenacity)
        {
            if (thresholdPermille <= 0)
                return 0;

            return Mathf.Clamp(thresholdPermille + basePermille * (MiddleTenacity - tenacity) / MiddleTenacity, 0, 1000);
        }
    }
}

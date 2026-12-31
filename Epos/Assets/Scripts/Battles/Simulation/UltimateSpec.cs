using UnityEngine;

namespace Battles.Simulation
{
    /// <summary>궁극기의 꼴(스킬 · 연계 한 장 1절 🔵 «기사마다 1 — 큰 기술 · 역전 장치»).</summary>
    public enum UltimateKind
    {
        None = 0,
        /// <summary>내려찍기: 조준점으로 뛰어들어 그 둘레를 친다.</summary>
        Smash = 1,
        /// <summary>관통 돌진: 조준점까지 달리며 길 위의 적을 한 번씩 치고, 끝에서 둘레를 친다.</summary>
        Charge = 2,
        /// <summary>광역 마법: 제자리에서 준비해 조준점 둘레를 친다(뛰어들지 않는다 — 클래스 · 무기 한 장 5절 메이지 «(광역)»).</summary>
        Blast = 3,
    }

    /// <summary>
    /// 유닛 하나의 궁극기 값(⚑ 통의 값 — 피해는 그대로 · 거리는 몸 비율 ×2.5). 시간 규칙(예고 · 쿨 · 첫 사용)은 판 전체의 UltimateRules.
    /// 잘못된 값(음수 · NaN · 무한대)은 0 으로 고쳐 쓴다. Kind 가 None 이거나 피해가 0 이면 궁극기 없음.
    /// </summary>
    public readonly struct UltimateSpec
    {
        public UltimateKind Kind { get; }
        /// <summary>내려찍기 · 광역 마법: 조준점 둘레 피해 · 돌진: 길 위 피해.</summary>
        public int Damage { get; }
        /// <summary>내려찍기 · 광역 마법: 조준점 둘레 반지름 · 돌진: 길의 반폭.</summary>
        public float Radius { get; }
        /// <summary>맞은 적을 미는 거리.</summary>
        public float Knockback { get; }
        /// <summary>돌진 끝의 둘레 피해 · 반지름 · 미는 거리(내려찍기 · 광역 마법은 0).</summary>
        public int EndDamage { get; }
        public float EndRadius { get; }
        public float EndKnockback { get; }

        public UltimateSpec(UltimateKind kind, int damage, float radius, float knockback,
            int endDamage = 0, float endRadius = 0f, float endKnockback = 0f)
        {
            Kind = kind;
            Damage = Mathf.Max(0, damage);
            Radius = FiniteNonNegative(radius);
            Knockback = FiniteNonNegative(knockback);
            EndDamage = Mathf.Max(0, endDamage);
            EndRadius = FiniteNonNegative(endRadius);
            EndKnockback = FiniteNonNegative(endKnockback);
        }

        public static UltimateSpec None => default;

        /// <summary>쓸 수 있는 궁극기인가.</summary>
        public bool IsValid => Kind != UltimateKind.None && Damage > 0 && Radius > 0f;

        /// <summary>발동하는 순간 조준점 둘레를 한 번 치는 꼴인가(내려찍기 · 광역 마법).</summary>
        public bool StrikesAroundAim => Kind == UltimateKind.Smash || Kind == UltimateKind.Blast;

        private static float FiniteNonNegative(float value)
        {
            return float.IsNaN(value) || float.IsInfinity(value) || value < 0f ? 0f : value;
        }
    }
}

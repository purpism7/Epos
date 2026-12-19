using UnityEngine;

namespace Battles.Simulation
{
    /// <summary>
    /// 액티브 스킬(스킬 · 연계 한 장 1절 🔵 «기사마다 1 — 클래스 특징 기술 · 기사가 스스로 쓴다» · 값은 ⚑ 통의 값).
    /// 스킬의 쿨 · 피해는 유닛마다(BattleUnitStats — 쿨 0 = 스킬 없음). 여기는 판 전체 규칙만: 판 시작 뒤 첫 사용 대기 · 같은 편 안 순번마다 늦춤.
    /// 잘못된 값(음수 · NaN · 무한대)은 0 으로 고쳐 쓴다.
    /// </summary>
    public readonly struct ActiveSkillRules
    {
        public bool Enabled { get; }
        /// <summary>판 시작 뒤 첫 사용까지(초).</summary>
        public float FirstUseSec { get; }
        /// <summary>같은 편 안에서 스킬을 가진 유닛의 순번마다 첫 사용을 이만큼 늦춘다(셋이 같은 틱에 한꺼번에 쓰지 않게).</summary>
        public float StaggerSec { get; }
        /// <summary>스킬에 맞은 적이 밀려나는 시간(초 — 미는 거리는 유닛마다 BattleUnitStats.SkillKnockback).</summary>
        public float KnockbackSec { get; }

        public ActiveSkillRules(bool enabled, float firstUseSec, float staggerSec, float knockbackSec = 0.2f)
        {
            Enabled = enabled;
            FirstUseSec = FiniteNonNegative(firstUseSec);
            StaggerSec = FiniteNonNegative(staggerSec);
            KnockbackSec = FiniteNonNegative(knockbackSec);
        }

        /// <summary>⚑ 통의 값(첫 사용 4초 · 순번마다 0.7초) · 밀림 0.2초.</summary>
        public static ActiveSkillRules Default => new ActiveSkillRules(true, 4f, 0.7f, 0.2f);

        /// <summary>스킬을 쓰지 않는다.</summary>
        public static ActiveSkillRules Off => new ActiveSkillRules(false, 0f, 0f, 0f);

        private static float FiniteNonNegative(float value)
        {
            return float.IsNaN(value) || float.IsInfinity(value) || value < 0f ? 0f : value;
        }
    }
}

using UnityEngine;

using Battles.Simulation;

namespace Battles
{
    /// <summary>스킬 칸 하나가 지금 보여 줄 것.</summary>
    public enum SkillSlotKind
    {
        /// <summary>그 스킬이 없거나 이 판에서 쓰지 않는다(칸을 그리지 않는다).</summary>
        None = 0,
        /// <summary>쿨(또는 판 시작의 첫 사용 대기)이 차는 중.</summary>
        Cooling = 1,
        /// <summary>쓸 수 있다(때를 기다리는 중 포함).</summary>
        Ready = 2,
        /// <summary>궁극기 예고 중.</summary>
        Casting = 3,
        /// <summary>쓰러져 쓸 수 없다.</summary>
        Down = 4,
    }

    /// <summary>유닛 상태 → 스킬 칸의 상태(순수 셈 — 시뮬을 읽기만 한다).</summary>
    public readonly struct SkillSlotState
    {
        public SkillSlotKind Kind { get; }

        /// <summary>고리가 찬 몫(0 = 막 썼다 · 1 = 쓸 수 있다).</summary>
        public float Charge { get; }

        private SkillSlotState(SkillSlotKind kind, float charge)
        {
            Kind = kind;
            Charge = charge;
        }

        public static SkillSlotState OfSkill(BattleUnit unit, int now)
        {
            return unit.HasSkill ? Of(unit, unit.NextSkillTick, unit.SkillWaitTicks, now) : default;
        }

        public static SkillSlotState OfUltimate(BattleUnit unit, int now)
        {
            if (!unit.HasUltimate)
                return default;

            return unit.IsUltTelegraphing && !unit.IsDown
                ? new SkillSlotState(SkillSlotKind.Casting, 1f)
                : Of(unit, unit.NextUltTick, unit.UltWaitTicks, now);
        }

        private static SkillSlotState Of(BattleUnit unit, int readyTick, int waitTicks, int now)
        {
            if (waitTicks == BattleUnit.NoTick)
                return default;

            if (unit.IsDown)
                return new SkillSlotState(SkillSlotKind.Down, 0f);

            int leftTicks = readyTick - now;
            return leftTicks > 0
                ? new SkillSlotState(SkillSlotKind.Cooling, 1f - Mathf.Clamp01(leftTicks / (float)Mathf.Max(1, waitTicks)))
                : new SkillSlotState(SkillSlotKind.Ready, 1f);
        }
    }
}

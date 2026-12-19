using UnityEngine;

namespace Battles.Simulation
{
    /// <summary>
    /// 거리 두기(원거리 유닛의 짧은 물러남 — 통의 «제한적 후퇴», 제제 2026-10-16 «스스로 거리를 벌리는 AI, 다른 사격 유닛에도» · 값은 ⚑).
    /// 원거리 유닛(사거리 ≥ RangedMinRange · 아군 · 적 같은 규칙)은 적이 StartDistance 안에 들어오면 StopDistance 까지(한 번에 StepMax 까지)
    /// 걸어서 물러선 뒤 CooldownSec 동안 다시 재지 않는다. 휘두르는 중 · 물러서는 중 · 막기 · 대시 · 이동 입력 중에는 하지 않는다.
    /// 후방 유지 성향이면 사거리 × RearStartShare 에서 시작해 사거리 × RearStopShare 까지 벌린다.
    /// 거리는 두 유닛 위치 사이(유니티 사거리와 같은 잣대). StepMax 가 0 이면 끈다. 잘못된 값(음수 · NaN · 무한대)은 0 으로 고쳐 쓴다.
    /// </summary>
    public readonly struct KiteRules
    {
        /// <summary>이 사거리 이상인 유닛만 거리를 둔다.</summary>
        public float RangedMinRange { get; }
        /// <summary>가장 가까운 적이 이 거리 안이면 물러선다.</summary>
        public float StartDistance { get; }
        /// <summary>이 거리까지 벌린다.</summary>
        public float StopDistance { get; }
        /// <summary>한 번에 물러서는 가장 긴 거리.</summary>
        public float StepMax { get; }
        /// <summary>벌릴 거리가 이보다 짧으면 움직이지 않고 쿨만 건다(떨림 막이).</summary>
        public float MinStep { get; }
        /// <summary>물러섬이 끝난 뒤 다시 재지 않는 시간.</summary>
        public float CooldownSec { get; }
        /// <summary>한 번 물러서는 가장 긴 시간(자리에 못 닿아도 끝낸다).</summary>
        public float MaxSec { get; }
        /// <summary>후방 유지: 사거리의 이 몫 안에 적이 오면 물러선다.</summary>
        public float RearStartShare { get; }
        /// <summary>후방 유지: 사거리의 이 몫까지 벌린다.</summary>
        public float RearStopShare { get; }

        public bool Enabled => StepMax > 0f;

        public KiteRules(float rangedMinRange, float startDistance, float stopDistance, float stepMax, float minStep,
            float cooldownSec, float maxSec, float rearStartShare, float rearStopShare)
        {
            RangedMinRange = FiniteNonNegative(rangedMinRange);
            StartDistance = FiniteNonNegative(startDistance);
            StopDistance = FiniteNonNegative(stopDistance);
            StepMax = FiniteNonNegative(stepMax);
            MinStep = FiniteNonNegative(minStep);
            CooldownSec = FiniteNonNegative(cooldownSec);
            MaxSec = FiniteNonNegative(maxSec);
            RearStartShare = FiniteNonNegative(rearStartShare);
            RearStopShare = FiniteNonNegative(rearStopShare);
        }

        /// <summary>
        /// ⚑ 통의 값(시작 1.2 · 멈춤 2.0 · 한 번 0.8 · 떨림 막이 0.15 · 쿨 1.2초 · 길어야 1초 · 후방 유지 사거리 × 0.6 → × 0.9)을
        /// 몸 반경 비 2.5(통의 사격 유닛 0.4 → 3v3 기사 1.0)로 늘린 값. 원거리 = 사거리 5 이상(기사 2.5 · 랜서 3.5 · 메이지 9).
        /// 깨지는 조건: 근접 사거리가 시작 거리(3.0)보다 길어지면 칼이 닿은 뒤에야 물러선다 — 그때 다시 잰다.
        /// </summary>
        public static KiteRules Default => new KiteRules(5f, 3f, 5f, 2f, 0.4f, 1.2f, 1f, 0.6f, 0.9f);

        /// <summary>거리 두기를 하지 않는다.</summary>
        public static KiteRules Off => new KiteRules(0f, 0f, 0f, 0f, 0f, 0f, 0f, 0f, 0f);

        private static float FiniteNonNegative(float value)
        {
            return float.IsNaN(value) || float.IsInfinity(value) || value < 0f ? 0f : value;
        }
    }
}

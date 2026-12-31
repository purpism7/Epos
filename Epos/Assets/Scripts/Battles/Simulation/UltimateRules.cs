namespace Battles.Simulation
{
    /// <summary>
    /// 궁극기의 판 전체 규칙(스킬 · 연계 한 장 1절 🔵 · 값은 ⚑ — 통의 값을 우리 판 길이에 맞춰 줄임).
    /// 통은 한 판이 25~30초쯤이었고 여기는 12~20초라 시간 값(첫 사용 · 예고 · 쿨 · 아낌)은 통의 절반, 거리는 몸 비율 ×2.5.
    /// 판마다 한 편에 한 명만 예고 · 돌진 중일 수 있다(동시 시전 방지 — 통 그대로). 잘못된 값(음수 · NaN · 무한대)은 0 으로 고쳐 쓴다.
    /// </summary>
    public readonly struct UltimateRules
    {
        public bool Enabled { get; }
        /// <summary>판 시작 뒤 첫 사용까지(초).</summary>
        public float FirstUseSec { get; }
        /// <summary>예고 전체 길이(초) — 이 동안 제자리(내려찍기는 뒤쪽 LeapShare 동안 조준점으로 뛰어든다).</summary>
        public float TelegraphSec { get; }
        /// <summary>내려찍기: 예고의 끝 이만큼(몫)은 조준점으로 뛰어드는 때.</summary>
        public float LeapShare { get; }
        /// <summary>쓴 뒤 다음 사용까지(초).</summary>
        public float CooldownSec { get; }
        /// <summary>표적과의 거리가 이 사이일 때만 시작한다(붙어 있는 표적 · 너무 먼 표적에는 쓰지 않는다).</summary>
        public float MinDistance { get; }
        public float MaxDistance { get; }
        /// <summary>관통 돌진의 빠르기(유닛/초).</summary>
        public float ChargeSpeed { get; }
        /// <summary>돌진 끝에서 숨 고르기(초) — 서서 아무것도 하지 않는다.</summary>
        public float RecoverSec { get; }
        /// <summary>맞은 적이 밀려나는 시간(초).</summary>
        public float KnockbackSec { get; }
        /// <summary>«아낌»(판단 4단계 🔵): 궁극기가 준비됐거나 이 초 안에 준비되면 액티브를 쓰지 않는다.</summary>
        public float SaveSec { get; }
        /// <summary>끊기(통 그대로): 예고 중에 강공격 · 궁극기 · 따라 찍기를 맞으면 예고가 거둬지고 이 초 동안 굳는다. 쿨은 쓴 것과 같게 다시 찬다. 0 이면 끊을 수 없다.</summary>
        public float BreakStaggerSec { get; }
        /// <summary>광역 스킬 선호(판단 명세 4-5): 범위에 드는 적이 이만큼은 되어야 쓴다. 1 이하면 기다리지 않는다.</summary>
        public int ClusterMinTargets { get; }
        /// <summary>광역 스킬 선호: 준비된 지 이 초가 지나면 모이지 않았어도 쓴다.</summary>
        public float ClusterWaitSec { get; }

        public UltimateRules(bool enabled, float firstUseSec, float telegraphSec, float leapShare, float cooldownSec,
            float minDistance, float maxDistance, float chargeSpeed, float recoverSec, float knockbackSec, float saveSec,
            float breakStaggerSec = 0f, int clusterMinTargets = 0, float clusterWaitSec = 0f)
        {
            Enabled = enabled;
            FirstUseSec = FiniteNonNegative(firstUseSec);
            TelegraphSec = FiniteNonNegative(telegraphSec);
            LeapShare = FiniteNonNegative(leapShare) > 1f ? 1f : FiniteNonNegative(leapShare);
            CooldownSec = FiniteNonNegative(cooldownSec);
            MinDistance = FiniteNonNegative(minDistance);
            MaxDistance = FiniteNonNegative(maxDistance);
            ChargeSpeed = FiniteNonNegative(chargeSpeed);
            RecoverSec = FiniteNonNegative(recoverSec);
            KnockbackSec = FiniteNonNegative(knockbackSec);
            SaveSec = FiniteNonNegative(saveSec);
            BreakStaggerSec = FiniteNonNegative(breakStaggerSec);
            ClusterMinTargets = clusterMinTargets;
            ClusterWaitSec = FiniteNonNegative(clusterWaitSec);
        }

        /// <summary>⚑ 통의 값을 맞춤(첫 사용 10 → 5초 · 예고 3 → 1.5초 · 뛰어듦 몫 0.4 · 쿨 15 → 7.5초 · 거리 1~6 → 2.5~15 · 돌진 9 → 22.5 · 숨 고르기 0.6 → 0.3초 · 밀림 0.2초 · 아낌 3 → 1.5초
        /// · 끊긴 뒤 굳음 1.5 → 0.75초 · 뭉침 대기 둘 이상 · 8 → 4초).</summary>
        public static UltimateRules Default => new UltimateRules(true, 5f, 1.5f, 0.4f, 7.5f, 2.5f, 15f, 22.5f, 0.3f, 0.2f, 1.5f, 0.75f, 2, 4f);

        /// <summary>궁극기를 쓰지 않는다.</summary>
        public static UltimateRules Off => new UltimateRules(false, 0f, 0f, 0f, 0f, 0f, 0f, 0f, 0f, 0f, 0f);

        private static float FiniteNonNegative(float value)
        {
            return float.IsNaN(value) || float.IsInfinity(value) || value < 0f ? 0f : value;
        }
    }
}

namespace Battles.Simulation
{
    /// <summary>
    /// 예고 강공격과 그 대응(막기 · 대시 · 패링)의 규칙(⚑ 임시값 — 모든 유닛이 같이 쓴다). 시간은 초 — 시뮬을 만들 때 한 번 틱 수로 바꾼다.
    /// 유니티 속성을 붙이지 않는 순수 값이다. 인스펙터 값은 Battles.BattleRulesSettings(GameManager 프리팹)에서 온다.
    /// 잘못된 값(음수 · NaN · 무한대)은 BattleSimulation · BattleUnit 이 안전한 값으로 고쳐 쓴다.
    /// 근거: 승재 전달 한 장 5′절 «가» · 능력치 항목 정의 3-28 ~ 3-53 · 통(HTML 판)이 쓴 값.
    /// </summary>
    public readonly struct HeavyAttackRules
    {
        /// <summary>예고 시작 → 맞는 때(초). 이 동안 공격자는 움직이지 않고 표적을 바꾸지 않는다(경직). ⚑ 1.2 = 통의 강한 찌르기</summary>
        public float WindupSec { get; }

        /// <summary>맞은 뒤 공격자가 굳어 있는 때(초). 최소 1틱. ⚑ 0.3</summary>
        public float RecoverySec { get; }

        /// <summary>강공격 피해 = 기본 공격 피해 × 이 값(반올림 — 0.5 는 올림). ⚑ 2.5</summary>
        public float DamageScale { get; }

        /// <summary>
        /// 맞는 순간 이 거리(공격 사거리 × 이 값) 밖이면 빗나간다(피함). 1 보다 작으면 1. ⚑ 1.5
        /// ⚑ 맞는 꼴이 통과 다르다: 통은 예고를 시작할 때 노린 방향을 고정한 띠(창) · 부채(검 · 방패)였고, 여기는 공격자 둘레의 원 · 표적 하나다.
        /// </summary>
        public float ReachScale { get; }

        /// <summary>
        /// 자기를 노린 강공격이 맞기까지 이 시간(초) 안으로 들어오고 닿는 거리 안이면 막기 · 대시를 고른다.
        /// ⚑ 0.6 = 통(570b695)이 «이미 구체화된 위협»으로 읽은 남은 시간. 통에서는 판단력이 낮은 기사만 이 문턱에 묶였고(높으면 더 일찍 셈에 넣음)
        /// 여기는 판단력 꼴을 아직 넣지 않아 모든 기사가 이 문턱이다. 대시 길이(DashSec)는 이보다 길면 이 값으로 줄여 쓴다(맞기 전에 다 가게).
        /// </summary>
        public float ReactSec { get; }

        /// <summary>막기를 하는 방어술 문턱(🔵 3-49 — 모든 기사에게). 패링도 이 문턱 아래면 걸지 않는다(🔵 3-50). ⚑ 12</summary>
        public int BlockMinGuardArt { get; }

        /// <summary>막기를 시작한 뒤 다음 막기까지(초). ⚑ 5</summary>
        public float BlockCooldownSec { get; }

        /// <summary>대시를 시작한 뒤 다음 대시까지(초). 🟡 «MP 없이 매우 긴 쿨» ⚑ 6</summary>
        public float DashCooldownSec { get; }

        /// <summary>
        /// 민첩 10 의 대시 거리(유니티 단위). 민첩에 따라 mul(민첩, 0.3)배(20 = ×1.3 · 1 = ×0.73). ⚑ 1.5
        /// ⚑ 이동 속도와 상관없는 값이다 — 통(418e3b4)은 «0.3 × 걷기 빠르기»였다(기본 속도 5 에서는 같다).
        /// </summary>
        public float DashDistance { get; }

        /// <summary>대시 한 번의 길이(초) — 이 동안 고르게 나아간다. 최소 1틱 · 대응 문턱(ReactSec)보다 길면 그 값. ⚑ 0.25 = 조작 대시</summary>
        public float DashSec { get; }

        /// <summary>«HP 가 낮다»의 문턱(최대 HP 에 대한 비) — 막기도 대시도 할 수 있으면 이 아래에서 대시(🔵 3-33 · 3-37). ⚑ 0.3</summary>
        public float LowHpRatio { get; }

        /// <summary>
        /// 패링에 성공했을 때 받는 피해 = 강공격 피해 × 이 값. 보통 막기의 배율보다 크면 그 배율(패링이 막기보다 아프지 않게).
        /// ⚑ 0.1 = 통(6a24767)이 쓴 조작 기사의 «딱 맞춘 막기» 값(승재 전달 5′ 가의 값 칸 — 데이터로).
        /// </summary>
        public float ParryDamageScale { get; }

        /// <summary>패링에 성공하면 받아쳐진 공격자의 강공격 뒤 굳음이 이만큼(초) 길어진다(🔵 3-46 «빈틈 아주 살짝»). ⚑ 0.15</summary>
        public float ParryStaggerSec { get; }

        /// <summary>
        /// 패링 누적 셈의 판 시작 값(0~1). 시도마다 성공률을 더해 1 이상이면 성공. ⚑ 0.5 = 통과 같은 꼴
        /// (한 판 시도가 적으면 민첩 10 과 3 이 한 판 안에서 잘 갈리지 않는다 — 통 73216e0 의 흠).
        /// </summary>
        public float ParryChargeStart { get; }

        public HeavyAttackRules(float windupSec, float recoverySec, float damageScale, float reachScale, float reactSec,
            int blockMinGuardArt, float blockCooldownSec, float dashCooldownSec, float dashDistance, float dashSec,
            float lowHpRatio, float parryDamageScale, float parryStaggerSec, float parryChargeStart)
        {
            WindupSec = windupSec;
            RecoverySec = recoverySec;
            DamageScale = damageScale;
            ReachScale = reachScale;
            ReactSec = reactSec;
            BlockMinGuardArt = blockMinGuardArt;
            BlockCooldownSec = blockCooldownSec;
            DashCooldownSec = dashCooldownSec;
            DashDistance = dashDistance;
            DashSec = dashSec;
            LowHpRatio = lowHpRatio;
            ParryDamageScale = parryDamageScale;
            ParryStaggerSec = parryStaggerSec;
            ParryChargeStart = parryChargeStart;
        }

        /// <summary>인스펙터 기본값과 같은 값(시험 · 인스펙터 값이 없을 때).</summary>
        public static HeavyAttackRules Default => new HeavyAttackRules(
            windupSec: 1.2f,
            recoverySec: 0.3f,
            damageScale: 2.5f,
            reachScale: 1.5f,
            reactSec: 0.6f,
            blockMinGuardArt: 12,
            blockCooldownSec: 5f,
            dashCooldownSec: 6f,
            dashDistance: 1.5f,
            dashSec: 0.25f,
            lowHpRatio: 0.3f,
            parryDamageScale: 0.1f,
            parryStaggerSec: 0.15f,
            parryChargeStart: 0.5f);
    }
}

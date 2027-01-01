namespace Battles.Simulation
{
    /// <summary>패시브 기술(🔵 처음부터 가짐 · 병종이 정함 — 항목 정의 3-34 ~ 3-36 · 3-48). 기록에 쓰일 수 있으므로 있는 값을 바꾸지 말고 뒤에 더한다.</summary>
    public enum BattlePassive
    {
        None = 0,
        /// <summary>패링 — 막을 때 받아치기를 함께 건다(방어술 12 아래면 갖지 못함 🔵 3-50).</summary>
        Parry = 1,
        /// <summary>대시 — 자기를 노린 강공격을 대시로 피할 수 있다.</summary>
        Dash = 2,
    }

    /// <summary>
    /// 유닛 하나의 전투 능력치(⚑ 임시값). 거리는 유니티 단위, 속도는 유니티 단위/초, 시간은 초.
    /// 유니티 속성을 붙이지 않는 순수 값이다. 인스펙터 값은 Characters.BattleStatsSettings(캐릭터마다)에서 온다.
    /// AddUnit 이 한 번 읽어 틱 단위로 바꾸고, 잘못된 값(음수 · NaN · 무한대)은 BattleUnit 이 안전한 값으로 고쳐 쓴다.
    /// </summary>
    public readonly struct BattleUnitStats
    {
        /// <summary>최대 HP(= 시작 HP). 1 이상. 0 이 되면 전투 불능.</summary>
        public int MaxHp { get; }

        /// <summary>기본 공격 한 번의 피해. 0 이하면 표적을 고르지도 공격하지도 않는다(허수아비).</summary>
        public int AttackDamage { get; }

        /// <summary>공격 사거리(두 유닛 위치 사이 거리). 0.1 이상.</summary>
        public float AttackRange { get; }

        /// <summary>이동 속도(유니티 단위/초). 키 이동과 쫓아가기에 같이 쓴다. 0 이면 움직이지 않는다.</summary>
        public float MoveSpeed { get; }

        /// <summary>휘두르기 시작 → 피해(초). 스파인 이벤트 대신 이 값이 맞는 때다. 동작 길이 - 1틱을 넘지 않는다.</summary>
        public float AttackHitSec { get; }

        /// <summary>휘두르기 동작 길이(초). 이 동안 서서 휘두르고 표적을 바꾸지 않는다. 최소 1틱.</summary>
        public float AttackDurationSec { get; }

        /// <summary>휘두르기 시작 → 다음 휘두르기 시작(초). 동작 길이보다 짧으면 동작 길이를 쓴다.</summary>
        public float AttackIntervalSec { get; }

        /// <summary>몸 반경(유니티 단위). 서 있는 두 유닛은 두 반경의 합보다 가까워지면 밀려난다. 0 이면 겹침을 따지지 않는다.</summary>
        public float BodyRadius { get; }

        /// <summary>무게. 겹침을 풀 때 무거운 쪽이 덜 밀린다(두 무게의 비로 나눈다). 0 이하면 1.</summary>
        public float Mass { get; }

        /// <summary>2층 능력치의 «없을 때» 값(양쪽으로 갈리는 능력치의 가운데 — 능력치 칸 한 장 2절).</summary>
        public const int DefaultSkill = 10;

        /// <summary>방어술(1~20). 막기 문턱 · 막았을 때 덜 아픈 정도 · 패링 성공에 쓴다.</summary>
        public int GuardArt { get; }

        /// <summary>민첩(1~20). 대시 거리 · 패링 성공에 쓴다.</summary>
        public int Nimble { get; }

        public BattlePassive Passive { get; }

        /// <summary>강공격 간격(초) — 강공격을 한 번 시작한 뒤 다음 강공격까지. 0 이면 강공격을 하지 않는다(기본 공격만).</summary>
        public float HeavyAttackCooldownSec { get; }

        /// <summary>성향. None(비움)이면 판단 6단계를 쓰지 않는다(옛 규칙 그대로).</summary>
        public BattleDisposition Disposition { get; }

        /// <summary>대담성(1~20). 낮을수록 적이 몰린 곳의 표적을 피한다. 20 = 피하지 않음.</summary>
        public int Boldness { get; }

        /// <summary>승부욕(1~20). 높을수록 HP 가 낮아도 버티고 낮을수록 일찍 물러선다. 10 = 문턱 그대로.</summary>
        public int Tenacity { get; }

        /// <summary>판단력(1~20). 궁극기 예고에서 비켜설지를 가른다 — 낮으면 옆 동료를 노린 원을 셈에 넣지 않는다. 20 = 모두 셈에 넣음.</summary>
        public int Judgment { get; }

        /// <summary>맡은 임무. None 이면 임무 없음.</summary>
        public BattleMission Mission { get; }

        /// <summary>액티브 스킬 간격(초). 0 이면 스킬이 없다. 사거리는 공격 사거리를 쓴다(⚑).</summary>
        public float SkillCooldownSec { get; }

        /// <summary>액티브 스킬 한 번의 피해.</summary>
        public int SkillDamage { get; }

        /// <summary>액티브 스킬에 맞은 적을 미는 거리(0 = 밀지 않음).</summary>
        public float SkillKnockback { get; }

        /// <summary>궁극기(없으면 UltimateSpec.None).</summary>
        public UltimateSpec Ultimate { get; }

        /// <param name="guardArt">방어술. 비우면 10.</param>
        /// <param name="nimble">민첩. 비우면 10.</param>
        /// <param name="heavyAttackCooldownSec">강공격 간격(초). 비우거나 0 이면 강공격 없음.</param>
        /// <param name="disposition">성향. 비우면 없음.</param>
        /// <param name="skillCooldownSec">액티브 스킬 간격(초). 비우거나 0 이면 스킬 없음.</param>
        /// <param name="skillDamage">액티브 스킬 한 번의 피해.</param>
        /// <param name="skillKnockback">액티브 스킬에 맞은 적을 미는 거리.</param>
        /// <param name="ultimate">궁극기. 비우면 없음.</param>
        /// <param name="boldness">대담성. 비우면 20.</param>
        /// <param name="tenacity">승부욕. 비우면 10.</param>
        /// <param name="mission">임무. 비우면 없음.</param>
        /// <param name="judgment">판단력. 비우면 20.</param>
        public BattleUnitStats(int maxHp, int attackDamage, float attackRange, float moveSpeed,
            float attackHitSec, float attackDurationSec, float attackIntervalSec, float bodyRadius, float mass,
            int guardArt = DefaultSkill, int nimble = DefaultSkill, BattlePassive passive = BattlePassive.None,
            float heavyAttackCooldownSec = 0f, BattleDisposition disposition = BattleDisposition.None,
            float skillCooldownSec = 0f, int skillDamage = 0, float skillKnockback = 0f, UltimateSpec ultimate = default,
            int boldness = MentalMath.FullBoldness, int tenacity = MentalMath.MiddleTenacity, BattleMission mission = BattleMission.None,
            int judgment = MentalMath.FullJudgment)
        {
            Judgment = judgment;
            Boldness = boldness;
            Tenacity = tenacity;
            Mission = mission;
            SkillKnockback = float.IsNaN(skillKnockback) || float.IsInfinity(skillKnockback) || skillKnockback < 0f ? 0f : skillKnockback;
            Ultimate = ultimate;
            Disposition = disposition;
            SkillCooldownSec = skillCooldownSec;
            SkillDamage = skillDamage;
            GuardArt = guardArt;
            Nimble = nimble;
            Passive = passive;
            HeavyAttackCooldownSec = heavyAttackCooldownSec;
            BodyRadius = bodyRadius;
            Mass = mass;
            MaxHp = maxHp;
            AttackDamage = attackDamage;
            AttackRange = attackRange;
            MoveSpeed = moveSpeed;
            AttackHitSec = attackHitSec;
            AttackDurationSec = attackDurationSec;
            AttackIntervalSec = attackIntervalSec;
        }

        /// <summary>성향만 바꾼 사본(편성 화면이 고른 성향 — 다른 값은 그대로).</summary>
        public BattleUnitStats WithDisposition(BattleDisposition disposition)
        {
            return With(disposition, Mission);
        }

        /// <summary>임무만 바꾼 사본(편성 화면이 고른 임무 — 다른 값은 그대로).</summary>
        public BattleUnitStats WithMission(BattleMission mission)
        {
            return With(Disposition, mission);
        }

        private BattleUnitStats With(BattleDisposition disposition, BattleMission mission)
        {
            return new BattleUnitStats(MaxHp, AttackDamage, AttackRange, MoveSpeed, AttackHitSec, AttackDurationSec, AttackIntervalSec,
                BodyRadius, Mass, GuardArt, Nimble, Passive, HeavyAttackCooldownSec, disposition,
                SkillCooldownSec, SkillDamage, SkillKnockback, Ultimate, Boldness, Tenacity, mission, Judgment);
        }
    }
}

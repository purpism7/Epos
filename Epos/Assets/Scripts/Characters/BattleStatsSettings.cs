using UnityEngine;

using Battles.Simulation;

namespace Characters
{
    /// <summary>
    /// 캐릭터 한 명의 전투 능력치 — 인스펙터에서 고치는 ⚑ 임시값(캐릭터 · 프리팹마다).
    /// 판을 시작할 때(플레이 시작 · R 다시 하기) BattleManager 가 읽어 순수 시뮬 값(BattleUnitStats)으로 바꾼다. 판 도중에 고친 값은 다음 판부터 반영된다.
    /// 시간 값은 1/60초(틱) 단위로 반올림된다.
    /// </summary>
    [System.Serializable]
    public sealed class BattleStatsSettings
    {
        [Tooltip("최대 HP. 0 이 되면 전투 불능: 사라지지 않고 자리에 남지만 움직이거나 공격하지 않고 표적이 되지 않는다. ⚑ 338")]
        [Min(1)] [SerializeField] private int maxHp = 338;

        [Tooltip("기본 공격 한 번의 피해. 0 이면 표적을 고르지도 공격하지도 않는다(가만히 맞는 허수아비). ⚑ 14")]
        [Min(0)] [SerializeField] private int attackDamage = 14;

        [Tooltip("공격 사거리(유니티 단위). 두 캐릭터 원점 사이 거리로 잰다. 쫓아갈 때는 이보다 0.05 안쪽에서 멈춘다(표적이 나를 쫓아오는 중이 아니면 표적의 1틱 이동 거리만큼 더 — 달아나는 표적도 따라잡게). 0.1 이상. ⚑ 2.5")]
        [Min(0.1f)] [SerializeField] private float attackRange = 2.5f;

        [Tooltip("이동 속도(유니티 단위/초). 키 이동과 쫓아가기에 같이 쓴다. 0 이면 움직이지 않는다. ⚑ 5")]
        [Min(0f)] [SerializeField] private float moveSpeed = 5f;

        [Tooltip("휘두르기 시작 → 피해(초). 스파인 이벤트가 없어 이 값이 맞는 때다. 동작 길이보다 짧아야 한다(넘으면 동작 끝 1틱 전으로 자른다). ⚑ 0.1")]
        [Min(0f)] [SerializeField] private float attackHitSec = 0.1f;

        [Tooltip("휘두르기 동작 길이(초). 이 동안 서서 휘두르고 표적을 바꾸지 않는다(이동 키를 누르면 끊긴다). 그림(Skill01) 길이와 맞춘다. ⚑ 0.2 = SD 기사 Skill_01")]
        [Min(0f)] [SerializeField] private float attackDurationSec = 0.2f;

        [Tooltip("휘두르기 시작 → 다음 휘두르기 시작(초). 동작 길이보다 짧으면 동작 길이를 쓴다. 남는 시간은 표적을 보고 서서 기다린다. ⚑ 0.5")]
        [Min(0f)] [SerializeField] private float attackIntervalSec = 0.5f;

        [Tooltip("몸 반경(유니티 단위). 서 있는 두 캐릭터는 두 반경의 합보다 가까워지면 서로 밀려난다(전투 불능은 밀지도 밀리지도 않는다). 공격 사거리보다 작게 둔다. 0 이면 겹쳐도 그대로. ⚑ 0.8")]
        [Min(0f)] [SerializeField] private float bodyRadius = 0.8f;

        [Tooltip("무게. 겹침을 풀 때 무거운 쪽이 덜 밀린다(두 무게의 비로 나눈다). ⚑ 4 = 기사")]
        [Min(0.01f)] [SerializeField] private float mass = 4f;

        [Tooltip("예고 강공격 간격(초) — 한 번 시작한 뒤 다음 강공격까지. 0 이면 강공격을 하지 않는다. 예고 길이 · 피해 · 닿는 거리는 GameManager 의 전투 규칙. ⚑ 0")]
        [Min(0f)] [SerializeField] private float heavyAttackCooldownSec = 0f;

        [Tooltip("액티브 스킬 이름 — 쓸 때 머리 위에 뜨는 글자(표현만 · 시뮬은 모른다). ⚑")]
        [SerializeField] private string skillName = "";

        [Tooltip("액티브 스킬 그림 — 초상화 옆의 스킬 칸에 넣는 둥근 그림(표현만). 비우면 어두운 원만 보인다. ⚑ 지금은 프로젝트에 있던 그림")]
        [SerializeField] private Sprite skillIcon = null;

        [Tooltip("액티브 스킬 간격(초). 판 시작 뒤 첫 사용 대기는 GameManager 의 전투 규칙. 쿨이 끝나면 휘두르는 중이 아닐 때 지금 표적이 공격 사거리 안이면 한 번 바로 친다. 0 이면 스킬 없음. ⚑ 0")]
        [Min(0f)] [SerializeField] private float skillCooldownSec = 0f;

        [Tooltip("액티브 스킬 한 번의 피해. ⚑ 0")]
        [Min(0)] [SerializeField] private int skillDamage = 0;

        [Tooltip("액티브 스킬에 맞은 적을 미는 거리(0 = 밀지 않음). ⚑ 방패 치기 1.2 · 찌르기 0.6(통의 밀침 값)")]
        [Min(0f)] [SerializeField] private float skillKnockback = 0f;

        [Tooltip("궁극기 이름 — 컷인 · 머리 위에 뜨는 글자(표현만 · 시뮬은 모른다). ⚑")]
        [SerializeField] private string ultimateName = "";

        [Tooltip("궁극기 그림 — 초상화 옆의 궁극기 칸에 넣는 둥근 그림(표현만). 비우면 어두운 원만 보인다. ⚑ 지금은 프로젝트에 있던 그림")]
        [SerializeField] private Sprite ultimateIcon = null;

        [Tooltip("궁극기 꼴: 없음 · 내려찍기(조준점으로 뛰어들어 둘레를 친다) · 관통 돌진(조준점까지 달리며 길 위를 친다) · 광역 마법(제자리에서 조준점 둘레를 친다). 예고 · 쿨은 GameManager 의 전투 규칙.")]
        [SerializeField] private UltimateKind ultimateKind = UltimateKind.None;

        [Tooltip("궁극기 피해(내려찍기 · 광역 마법 = 둘레 · 돌진 = 길 위). ⚑ 내려찍기 30 · 돌진 26(통) · 광역 마법 24")]
        [Min(0)] [SerializeField] private int ultimateDamage = 0;

        [Tooltip("내려찍기 · 광역 마법 = 둘레 반지름 · 돌진 = 길의 반폭. ⚑ 4 · 4.5 · 1.5(통 1.6 · 0.6 × 2.5)")]
        [Min(0f)] [SerializeField] private float ultimateRadius = 0f;

        [Tooltip("궁극기에 맞은 적을 미는 거리. ⚑ 내려찍기 3.4 · 돌진 2.2(통의 밀침 값)")]
        [Min(0f)] [SerializeField] private float ultimateKnockback = 0f;

        [Tooltip("돌진 끝 둘레의 피해 · 반지름 · 미는 거리(내려찍기 · 광역 마법은 0). ⚑ 12 · 3.5 · 1.2(통)")]
        [Min(0)] [SerializeField] private int ultimateEndDamage = 0;
        [Min(0f)] [SerializeField] private float ultimateEndRadius = 0f;
        [Min(0f)] [SerializeField] private float ultimateEndKnockback = 0f;

        /// <summary>궁극기 이름(표현용 — 비어 있으면 띄우지 않는다).</summary>
        public string UltimateName => ultimateName;

        /// <summary>액티브 스킬 이름(표현용 — 비어 있으면 띄우지 않는다).</summary>
        public string SkillName => skillName;

        /// <summary>액티브 스킬 · 궁극기 그림(표현용 — 없을 수 있다).</summary>
        public Sprite SkillIcon => skillIcon;
        public Sprite UltimateIcon => ultimateIcon;

        // 방어술 · 민첩 · 패시브는 인스펙터에 두지 않는다 — 캐릭터 데이터(Data Id)의 기사 칸에서 온다(없으면 10 · 10 · 없음).
        public BattleUnitStats ToBattleUnitStats()
        {
            return new BattleUnitStats(maxHp, attackDamage, attackRange, moveSpeed, attackHitSec, attackDurationSec, attackIntervalSec,
                bodyRadius, mass, heavyAttackCooldownSec: heavyAttackCooldownSec, skillCooldownSec: skillCooldownSec, skillDamage: skillDamage,
                skillKnockback: skillKnockback,
                ultimate: new UltimateSpec(ultimateKind, ultimateDamage, ultimateRadius, ultimateKnockback,
                    ultimateEndDamage, ultimateEndRadius, ultimateEndKnockback));
        }
    }
}

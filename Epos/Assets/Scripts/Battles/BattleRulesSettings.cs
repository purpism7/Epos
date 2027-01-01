using System.Collections.Generic;

using UnityEngine;

using Battles.Simulation;

namespace Battles
{
    /// <summary>
    /// 전투 규칙의 인스펙터 값(⚑ 임시). GameManager 프리팹(Assets/Resources/GameManager.prefab)에서 고친다.
    /// 플레이를 시작할 때 한 번 순수 시뮬 값(BattleRules)으로 바뀐다 — 플레이 중에 고친 값은 다음 플레이부터 반영된다.
    /// </summary>
    [System.Serializable]
    public sealed class BattleRulesSettings
    {
        [Tooltip("1초에 도는 전투 틱 수. 판정은 이 고정 간격으로만 나아가고, 그림은 프레임마다 시뮬 결과를 따라간다(보간 없음). 1~1000. ⚑ 60 = 1/60초")]
        [Min(1)] [SerializeField] private int ticksPerSecond = 60;

        [Tooltip("표적을 다시 고르는 주기(초). 표적이 전투 불능이 되거나 없으면 주기를 기다리지 않고 바로 고른다. 최소 1틱. ⚑ 0.4")]
        [Min(0f)] [SerializeField] private float decisionSec = 0.4f;

        [Header("표적 점수 ⚑ — 판단 명세 3단계 기본꼴(점수 = 100 × 가중합 ÷ 가중 합계)")]
        [Tooltip("거리 축을 0~1 로 펴는 반경(유니티 단위). 거리 축 = 1 − 거리 ÷ 이 값(넘으면 0). 전장 대각선쯤으로 둔다. ⚑ 20")]
        [Min(0.01f)] [SerializeField] private float targetNormalizeRadius = 20f;

        [Tooltip("거리 축 가중 — 가까운 적을 고르는 정도. ⚑ 1.0")]
        [Min(0f)] [SerializeField] private float targetDistanceWeight = 1f;

        [Tooltip("잃은 HP 축 가중 — 많이 다친 적을 고르는 정도. ⚑ 0.3")]
        [Min(0f)] [SerializeField] private float targetHpLackWeight = 0.3f;

        [Tooltip("지금 표적 유지 축 가중 — 겨누던 적을 계속 겨누는 정도. ⚑ 0.2")]
        [Min(0f)] [SerializeField] private float targetKeepWeight = 0.2f;

        [Tooltip("표적 바꾸기 여유(점) — 새 1순위가 지금 표적보다 이만큼 넘게 높아야 바꾼다(떨림 막이). ⚑ 5")]
        [Min(0f)] [SerializeField] private float targetSwitchMargin = 5f;

        [Header("예고 강공격 ⚑ — 강공격 간격은 캐릭터마다(데이터 · 인스펙터)")]
        [Tooltip("예고 시작 → 맞는 때(초). 이 동안 공격자는 움직이지 않는다. ⚑ 1.2")]
        [Min(0f)] [SerializeField] private float heavyWindupSec = 1.2f;

        [Tooltip("맞은 뒤 공격자가 굳어 있는 때(초). ⚑ 0.3")]
        [Min(0f)] [SerializeField] private float heavyRecoverySec = 0.3f;

        [Tooltip("강공격 피해 = 기본 공격 피해 × 이 값. ⚑ 2.5")]
        [Min(0f)] [SerializeField] private float heavyDamageScale = 2.5f;

        [Tooltip("맞는 순간 공격 사거리 × 이 값보다 멀면 빗나간다(피함). 1 이상. ⚑ 1.5")]
        [Min(1f)] [SerializeField] private float heavyReachScale = 1.5f;

        [Header("막기 · 대시 · 패링 ⚑ — 승재 전달 한 장 5′절")]
        [Tooltip("자기를 노린 강공격이 맞기까지 이 시간(초) 안으로 들어오고 닿는 거리 안이면 막기 · 대시를 고른다. ⚑ 0.6")]
        [Min(0f)] [SerializeField] private float reactSec = 0.6f;

        [Tooltip("막기를 하는 방어술 문턱(병종 · 패시브와 상관없이). 패링도 이 아래면 걸지 않는다. ⚑ 12")]
        [Range(1, 21)] [SerializeField] private int blockMinGuardArt = 12;

        [Tooltip("막기 쿨(초). ⚑ 5")]
        [Min(0f)] [SerializeField] private float blockCooldownSec = 5f;

        [Tooltip("대시 쿨(초). ⚑ 6")]
        [Min(0f)] [SerializeField] private float dashCooldownSec = 6f;

        [Tooltip("민첩 10 의 대시 거리(유니티 단위). 민첩 20 = ×1.3 · 1 = ×0.73. ⚑ 1.5")]
        [Min(0f)] [SerializeField] private float dashDistance = 1.5f;

        [Tooltip("대시 한 번의 길이(초). 대응 시간(reactSec)보다 길면 그 값으로 줄여 쓴다(맞기 전에 다 가게). ⚑ 0.25")]
        [Min(0f)] [SerializeField] private float dashSec = 0.25f;

        [Tooltip("«HP 가 낮다»의 문턱(최대 HP 에 대한 비) — 막기도 대시도 할 수 있으면 이 아래에서 대시. ⚑ 0.3")]
        [Range(0f, 1f)] [SerializeField] private float lowHpRatio = 0.3f;

        [Tooltip("패링에 성공했을 때 받는 피해 = 강공격 피해 × 이 값(보통 막기 배율보다 크면 그 배율). ⚑ 0.1")]
        [Range(0f, 1f)] [SerializeField] private float parryDamageScale = 0.1f;

        [Tooltip("패링에 성공하면 받아쳐진 공격자의 강공격 뒤 굳음이 이만큼(초) 길어진다. ⚑ 0.15")]
        [Min(0f)] [SerializeField] private float parryStaggerSec = 0.15f;

        [Tooltip("패링 누적 셈의 판 시작 값(0~1). 시도마다 성공률을 더해 1 이상이면 성공(운 없음). ⚑ 0.5")]
        [Range(0f, 1f)] [SerializeField] private float parryChargeStart = 0.5f;

        [Header("성향 판단 ⚑ — 성향이 있는 유닛만(판단 명세 2 · 3단계). 거리는 통의 값 × 몸 반경 비 1.78")]
        [Tooltip("뭉침 축: 표적 둘레 이 반경(유니티 단위) 안의 적 수를 센다. ⚑ 3.5")]
        [Min(0f)] [SerializeField] private float clusterRadius = 3.5f;

        [Tooltip("뭉침 축: 이 수(자기 포함)면 1. ⚑ 3")]
        [Min(1)] [SerializeField] private int clusterMax = 3;

        [Tooltip("깊이 축: 적 무리의 가로 폭이 이보다 좁으면 이 값으로 나눈다. ⚑ 3.5")]
        [Min(0.01f)] [SerializeField] private float depthMinSpan = 3.5f;

        [Tooltip("맞붙음 = 거리 ≤ 두 사거리 가운데 긴 것 + 이 값. 물러섬의 위협에 쓴다. ⚑ 0.1")]
        [Min(0f)] [SerializeField] private float engagedSlack = 0.1f;

        [Tooltip("물러섬 기본 문턱(최대 HP 에 대한 비) — 🔵 누구나 물러섬 · 후퇴 거부만 버팀. 성향의 문턱(아래 표)이 있으면 그 값. ⚑ 0.15")]
        [Range(0f, 1f)] [SerializeField] private float retreatBaseHp = 0.15f;

        [Tooltip("물러섬 위협: 이 거리 안에 적이 있거나 맞붙은 적이 있어야 물러선다. ⚑ 2.7")]
        [Min(0f)] [SerializeField] private float retreatTriggerDistance = 2.7f;

        [Tooltip("한 번 물러서는 시간(초). ⚑ 2")]
        [Min(0f)] [SerializeField] private float retreatSec = 2f;

        [Tooltip("물러섬이 끝난 뒤 다시 물러설 수 있기까지(초). ⚑ 6")]
        [Min(0f)] [SerializeField] private float retreatCooldownSec = 6f;

        [Tooltip("자기 진영 쪽으로 물러설 거리(유니티 단위). ⚑ 5.3")]
        [Min(0f)] [SerializeField] private float retreatDistance = 5.3f;

        [Tooltip("살아 있는 아군 무리가 있으면 그 가운데보다 적어도 이만큼 뒤에 선다. ⚑ 3.5")]
        [Min(0f)] [SerializeField] private float retreatBehindAllies = 3.5f;

        [Tooltip("성향의 축 기울임: 가중 = max(0, 기본 가중 × 곱 + 더함). 기본 가중은 위 «표적 점수»의 셋(나머지 축은 0). ⚑ 통의 성향 표")]
        [SerializeField] private List<DispositionTiltSetting> dispositionTilts = DispositionTiltSetting.CreateDefaults();

        [Tooltip("성향의 물러섬 문턱(없는 성향 = 기본 문턱). 0 = 물러서지 않음. ⚑ 위험 회피 0.35 · 후퇴 거부 0")]
        [SerializeField] private List<DispositionRetreatSetting> dispositionRetreatHp = DispositionRetreatSetting.CreateDefaults();

        [Header("성향 구역 · 진형 ⚑ — 라인 고수 · 보호 우선 · 후방 유지(판단 명세 2-10 · 2-11). 거리는 통의 값 × 1.78")]
        [Tooltip("라인 고수: 진형 안의 내 칸 둘레 이 반경 안의 적(과 나와 맞붙은 적)만 친다. ⚑ 3.5(통 2.0)")]
        [Min(0f)] [SerializeField] private float holdLineRadius = 3.5f;
        [Tooltip("보호 우선: 지킬 아군 둘레 이 반경 안에 적이 있으면 위협 — 곁으로 돌아온다. ⚑ 4.5(통 2.5)")]
        [Min(0f)] [SerializeField] private float guardThreatRadius = 4.5f;
        [Tooltip("보호 우선: 위협 반경 + 이 값 안에 적이 하나도 없어야 앞줄로 나간다(왔다 갔다 떨림 막이). ⚑ 1.8(통 1.0)")]
        [Min(0f)] [SerializeField] private float guardHysteresis = 1.8f;
        [Tooltip("보호 우선(곁): 지킬 아군에서 그에게 가장 가까운 적 쪽으로 이만큼 막아선다. ⚑ 2.7(통 1.5)")]
        [Min(0f)] [SerializeField] private float guardDistance = 2.7f;
        [Tooltip("후방 유지: 자기 둘레 이 반경 안의 적(과 나와 맞붙은 적)만 친다. ⚑ 4.5(통 2.5)")]
        [Min(0f)] [SerializeField] private float rearEngageRadius = 4.5f;
        [Tooltip("후방 유지: 가장 앞 아군보다 이만큼 자기 진영 쪽에 선다. ⚑ 2.7(통 1.5)")]
        [Min(0f)] [SerializeField] private float rearDistance = 2.7f;
        [Tooltip("진형: 팀이 아무와도 맞붙지 않았으면 칸을 적 가운데 쪽으로 판단마다 이만큼 더 내민다(상대를 기다리지 않는다). ⚑ 0.9(통 0.5)")]
        [Min(0f)] [SerializeField] private float formationAdvanceStep = 0.9f;
        [Tooltip("이웃 돕기: 라인 고수의 구역이 비면 칸 둘레 이 반경 안에서 우리 편과 맞붙은 적 하나를 친다. ⚑ 7.1(통 4.0)")]
        [Min(0f)] [SerializeField] private float helpRadius = 7.1f;
        [Tooltip("갈 곳(칸 · 곁 · 뒤)에 이만큼 가까우면 닿은 것으로 보고 선다. ⚑ 0.5(통 0.3)")]
        [Min(0f)] [SerializeField] private float stayArriveDistance = 0.5f;

        [Header("거리 두기 ⚑ — 원거리 유닛의 짧은 물러남(통의 «제한적 후퇴»). 거리는 통의 값 × 몸 반경 비 2.5")]
        [Tooltip("이 사거리 이상인 유닛만 거리를 둔다(기사 2.5 · 랜서 3.5 · 메이지 9).")]
        [Min(0f)] [SerializeField] private float kiteRangedMinRange = 5f;
        [Tooltip("가장 가까운 적이 이 거리 안이면 물러선다. 0 이면 거리 두기를 끈다(한 번 거리도 0).")]
        [Min(0f)] [SerializeField] private float kiteStartDistance = 3f;
        [Tooltip("이 거리까지 벌린다.")]
        [Min(0f)] [SerializeField] private float kiteStopDistance = 5f;
        [Tooltip("한 번에 물러서는 가장 긴 거리. 0 이면 거리 두기를 끈다.")]
        [Min(0f)] [SerializeField] private float kiteStepMax = 2f;
        [Tooltip("벌릴 거리가 이보다 짧으면 움직이지 않는다(떨림 막이).")]
        [Min(0f)] [SerializeField] private float kiteMinStep = 0.4f;
        [Tooltip("물러섬이 끝난 뒤 다시 재지 않는 시간(초).")]
        [Min(0f)] [SerializeField] private float kiteCooldownSec = 1.2f;
        [Tooltip("한 번 물러서는 가장 긴 시간(초).")]
        [Min(0f)] [SerializeField] private float kiteMaxSec = 1f;
        [Tooltip("후방 유지 성향: 사거리의 이 몫 안에 적이 오면 물러선다.")]
        [Min(0f)] [SerializeField] private float kiteRearStartShare = 0.6f;
        [Tooltip("후방 유지 성향: 사거리의 이 몫까지 벌린다.")]
        [Min(0f)] [SerializeField] private float kiteRearStopShare = 0.9f;

        [Header("액티브 스킬 ⚑ — 스킬 · 연계 한 장 1절. 스킬의 이름 · 간격 · 피해는 캐릭터마다(인스펙터)")]
        [Tooltip("끄면 아무도 액티브 스킬을 쓰지 않는다.")]
        [SerializeField] private bool activeSkillEnabled = true;
        [Tooltip("판 시작 뒤 첫 사용까지(초). ⚑ 4(통)")]
        [Min(0f)] [SerializeField] private float activeSkillFirstUseSec = 4f;
        [Tooltip("같은 편 안 순번마다 첫 사용을 이만큼 늦춘다(초 — 셋이 같은 틱에 한꺼번에 쓰지 않게). ⚑ 0.7(통)")]
        [Min(0f)] [SerializeField] private float activeSkillStaggerSec = 0.7f;
        [Tooltip("스킬에 맞은 적이 밀려나는 시간(초 — 미는 거리는 캐릭터마다). ⚑ 0.2")]
        [Min(0f)] [SerializeField] private float activeSkillKnockbackSec = 0.2f;

        [Header("궁극기 ⚑ — 스킬 · 연계 한 장 1절. 꼴 · 피해 · 범위는 캐릭터마다(인스펙터). 통의 시간 값 절반(판이 짧다) · 거리 ×2.5")]
        [Tooltip("끄면 아무도 궁극기를 쓰지 않는다.")]
        [SerializeField] private bool ultimateEnabled = true;
        [Tooltip("판 시작 뒤 첫 사용까지(초). ⚑ 5(통 10)")]
        [Min(0f)] [SerializeField] private float ultimateFirstUseSec = 5f;
        [Tooltip("예고 길이(초) — 이 동안 제자리에서 준비한다. ⚑ 1.5(통 3)")]
        [Min(0f)] [SerializeField] private float ultimateTelegraphSec = 1.5f;
        [Tooltip("내려찍기: 예고의 끝 이만큼(몫)은 조준점으로 뛰어든다. ⚑ 0.4(통 1.2 / 3)")]
        [Range(0f, 1f)] [SerializeField] private float ultimateLeapShare = 0.4f;
        [Tooltip("쓴 뒤 다음 사용까지(초). ⚑ 7.5(통 15)")]
        [Min(0f)] [SerializeField] private float ultimateCooldownSec = 7.5f;
        [Tooltip("표적이 이 거리보다 가까우면 그 표적에는 쓰지 않는다(다른 표적을 찾는다). ⚑ 2.5(통 1)")]
        [Min(0f)] [SerializeField] private float ultimateMinDistance = 2.5f;
        [Tooltip("표적이 이 거리 안일 때만 쓴다. ⚑ 15(통 6)")]
        [Min(0f)] [SerializeField] private float ultimateMaxDistance = 15f;
        [Tooltip("관통 돌진의 빠르기(유닛/초). ⚑ 22.5(통 9)")]
        [Min(0f)] [SerializeField] private float ultimateChargeSpeed = 22.5f;
        [Tooltip("돌진 끝에서 숨 고르기(초). ⚑ 0.3(통 0.6)")]
        [Min(0f)] [SerializeField] private float ultimateRecoverSec = 0.3f;
        [Tooltip("궁극기에 맞은 적이 밀려나는 시간(초). ⚑ 0.2")]
        [Min(0f)] [SerializeField] private float ultimateKnockbackSec = 0.2f;
        [Tooltip("«아낌»: 궁극기가 준비됐거나 이 초 안에 준비되면 액티브를 쓰지 않는다. ⚑ 1.5(통 3)")]
        [Min(0f)] [SerializeField] private float ultimateSaveSec = 1.5f;
        [Tooltip("끊기: 예고 중에 강공격 · 궁극기 · 따라 찍기를 맞으면 궁극기가 끊기고 이 초 동안 굳는다(쿨은 다시 찬다). 0 이면 끊을 수 없다. ⚑ 0.75(통 1.5)")]
        [Min(0f)] [SerializeField] private float ultimateBreakStaggerSec = 0.75f;
        [Tooltip("광역 스킬 선호: 궁극기 범위에 드는 적이 이만큼은 되어야 쓴다. 1 이하면 기다리지 않는다. ⚑ 2(판단 명세 4-5)")]
        [Min(0)] [SerializeField] private int ultimateClusterMinTargets = 2;
        [Tooltip("광역 스킬 선호: 준비된 지 이 초가 지나면 모이지 않았어도 쓴다. ⚑ 4(통 8)")]
        [Min(0f)] [SerializeField] private float ultimateClusterWaitSec = 4f;

        [Header("궁극기 비켜서기 ⚑ — 예고 원 안의 기사가 밖으로 걸어 나간다. 누가 비켜서는지는 기사의 판단력(데이터)")]
        [Tooltip("끄면 아무도 비켜서지 않는다(넣기 전과 같다). 기획 판정 대기 — 켠 판과 끈 판을 견줄 때 쓴다.")]
        [SerializeField] private bool ultimateDodgeEnabled = true;
        [Tooltip("남은 예고에서 이 초를 뺀 시간 안에 걸어 나갈 수 없으면 비켜서지 않고 하던 일을 한다. 줄이면 더 잘 피하지만 헛치는 궁극기가 는다. ⚑ 0.4(통 그대로)")]
        [Min(0f)] [SerializeField] private float ultimateDodgeReactSec = 0.4f;
        [Tooltip("범위 가장자리에서 이만큼은 나가야 비켜선 것이다 — 걸어 나갈 수 있는지를 이 거리로 본다. ⚑ 0.375(통 0.15 × 2.5)")]
        [Min(0f)] [SerializeField] private float ultimateDodgeMargin = 0.375f;
        [Tooltip("나가기 시작하면 이만큼 밖까지 나간다 — 발만 걸치지 않고 몸이 다 빠져나오게. ⚑ 1.2")]
        [Min(0f)] [SerializeField] private float ultimateDodgeClearMargin = 1.2f;
        [Tooltip("남은 예고가 이 초 이하면 «곧 터진다»로 친다 — 판단력이 낮은 기사는 그때에야 알아챈다. ⚑ 0.6(통 1.2)")]
        [Min(0f)] [SerializeField] private float ultimateDodgeConcreteSec = 0.6f;

        [Header("호응 ⚑ — 스킬 · 연계 한 장 3절. 짝은 Resources/Datas/Characters/bonds.json(우리 편만)")]
        [Tooltip("끄면 아무도 호응하지 않는다.")]
        [SerializeField] private bool comboEnabled = true;
        [Tooltip("짝에 근처 값이 없으면 이 거리 안에서 호응한다. ⚑ 7.5(통 3칸)")]
        [Min(0f)] [SerializeField] private float comboNear = 7.5f;
        [Tooltip("따라 찍기: 원 궁극기의 이 배(피해 · 밀림). ⚑ 0.5")]
        [Min(0f)] [SerializeField] private float comboFollowShare = 0.5f;
        [Tooltip("넓히기: 원 궁극기 범위의 이 배. ⚑ 1.5")]
        [Min(0f)] [SerializeField] private float comboWidenShare = 1.5f;
        [Tooltip("한 번에 호응하는 기사 수의 끝. ⚑ 2")]
        [Min(0)] [SerializeField] private int comboMaxResponders = 2;

        [Header("팀 방침 ⚑ — 우리 편만 쓴다(적은 방침이 없다). 공격형 · 방어형은 통의 값에서 출발해(반경 × 몸 반경 비 1.78) 셋의 세기를 맞췄다")]
        [Tooltip("방침을 바꾼 뒤 다시 바꿀 수 있기까지(초 · 🔵 5~8초). ⚑ 6(통)")]
        [Min(0f)] [SerializeField] private float policyCooldownSec = 6f;
        [Tooltip("유연형: «함께 치기»(동료가 이미 겨눈 적) 가중에 더한다. 클수록 한 적에게 모인다. ⚑ 0.4(0.2 = 약하게)")]
        [SerializeField] private float flexibleAllyTargetAdd = 0.4f;
        [Tooltip("공격형: «깊이»(적 진형의 뒤쪽) 가중에 더한다. ⚑ 0.8(통 0.1 — 0.5 까지는 바꿔도 표적이 거의 안 바뀐다)")]
        [SerializeField] private float offensiveDepthAdd = 0.8f;
        [Tooltip("공격형: 성향 구역(라인 고수 · 보호 우선 · 후방 유지)의 반경에 더한다. ⚑ 1.3(통 1.5 × 1.78 = 2.7 의 절반 — 그대로면 공격형이 너무 세다)")]
        [SerializeField] private float offensiveRadiusAdd = 1.3f;
        [Tooltip("공격형: 물러섬 문턱(HP 비)에 더한다. 음수 = 덜 물러섬. ⚑ −0.05(통 −0.1 의 절반)")]
        [Range(-1f, 1f)] [SerializeField] private float offensiveRetreatHpAdd = -0.05f;
        [Tooltip("방어형: «아군 위협»(약한 아군에 가까운 적 · 지금 그를 때리는 적이면 가장 크게) 가중에 더한다. 방어형은 원거리 아군을 더 약하게 친다. ⚑ 0.4(통 0.6 — 그대로면 방어형이 너무 세다)")]
        [SerializeField] private float defensiveAllyThreatAdd = 0.4f;
        [Tooltip("방어형: 성향 구역의 반경에 더한다. 음수 = 좁아짐. ⚑ −1.8(통 −1.0)")]
        [SerializeField] private float defensiveRadiusAdd = -1.8f;
        [Tooltip("방어형: 물러섬 문턱(HP 비)에 더한다. 양수 = 일찍 물러섬. ⚑ 0.1(통)")]
        [Range(-1f, 1f)] [SerializeField] private float defensiveRetreatHpAdd = 0.1f;

        [Header("대담성 ⚑ — 낮은 기사는 적이 몰린 곳을 피한다(정신 능력치 명세 1절). 능력치는 기사마다(데이터)")]
        [Tooltip("적이 몰린 곳의 표적에서 깎는 점수(대담성 0 일 때 · 표적 점수는 0~100). 0 이면 끈다. ⚑ 30(통)")]
        [Min(0f)] [SerializeField] private float boldnessPenalty = 30f;
        [Tooltip("표적 곁(뭉침 반경 안)에 다른 적이 이만큼 있으면 가장 위험한 것으로 친다. ⚑ 1(통)")]
        [Min(1)] [SerializeField] private int boldnessCrowdMax = 1;

        [Header("임무 ⚑ — 편성 화면에서 고른 우리 편만(적은 임무가 없다). 반경은 통의 값 × 몸 반경 비 1.78 · 원거리는 표적을 고를 때 사거리를 더한다")]
        [Tooltip("라인 가드: 진형 안의 내 칸 둘레 행동 반경. 0 이면 구역 없음. ⚑ 5.3(통 3.0)")]
        [Min(0f)] [SerializeField] private float lineGuardLeash = 5.3f;
        [Tooltip("사수의 행동 반경. ⚑ 3.5(통 4.0 × 1.78 = 7.1 의 절반 — 그대로면 메이지 사거리와 더해 전장이 다 구역이다)")]
        [Min(0f)] [SerializeField] private float marksmanLeash = 3.5f;
        [Tooltip("엄호대의 행동 반경. ⚑ 7.1(통 4.0)")]
        [Min(0f)] [SerializeField] private float coverLeash = 7.1f;
        [Tooltip("사격조율관의 행동 반경. ⚑ 7.1(통 4.0)")]
        [Min(0f)] [SerializeField] private float fireCoordinatorLeash = 7.1f;
        [Tooltip("수호대: «아군 위협»(약한 아군에 가까운 적) 가중에 더한다. ⚑ 0.6")]
        [Min(0f)] [SerializeField] private float guardiansAllyThreatAdd = 0.6f;
        [Tooltip("엄호대: «아군 위협» 가중에 더한다. ⚑ 0.6")]
        [Min(0f)] [SerializeField] private float coverAllyThreatAdd = 0.6f;
        [Tooltip("사격조율관: 이 거리 안의 아군만 이끈다(🔵 범위를 엄격히 제한). ⚑ 9(메이지 사거리 — 7.1 이면 앞줄이 늘 범위 밖이다)")]
        [Min(0f)] [SerializeField] private float focusRadius = 9f;
        [Tooltip("사격조율관: 이끌린 아군이 조율관의 표적에 더하는 가중. 0 이면 이끌지 않는다. ⚑ 0.6")]
        [Min(0f)] [SerializeField] private float focusWeight = 0.6f;

        public BattleRules ToBattleRules()
        {
            return new BattleRules(ticksPerSecond, decisionSec);
        }

        public HeavyAttackRules ToHeavyAttackRules()
        {
            return new HeavyAttackRules(heavyWindupSec, heavyRecoverySec, heavyDamageScale, heavyReachScale, reactSec,
                blockMinGuardArt, blockCooldownSec, dashCooldownSec, dashDistance, dashSec, lowHpRatio, parryDamageScale, parryStaggerSec,
                parryChargeStart);
        }

        public TargetScoreRules ToTargetScoreRules()
        {
            return new TargetScoreRules(targetNormalizeRadius, targetDistanceWeight, targetHpLackWeight, targetKeepWeight, targetSwitchMargin);
        }

        public JudgementRules ToJudgementRules()
        {
            var tilts = new List<DispositionTilt>(dispositionTilts?.Count ?? 0);
            if (dispositionTilts != null)
            {
                foreach (var row in dispositionTilts)
                {
                    if (row != null)
                        tilts.Add(new DispositionTilt(row.disposition, row.axis, row.multiply, row.add));
                }
            }

            var retreatHp = new List<KeyValuePair<BattleDisposition, float>>(dispositionRetreatHp?.Count ?? 0);
            if (dispositionRetreatHp != null)
            {
                foreach (var row in dispositionRetreatHp)
                {
                    if (row != null)
                        retreatHp.Add(new KeyValuePair<BattleDisposition, float>(row.disposition, row.retreatHp));
                }
            }

            var retreat = new RetreatRules(retreatBaseHp, retreatTriggerDistance, retreatSec, retreatCooldownSec, retreatDistance, retreatBehindAllies);
            var zones = new ZoneRules(holdLineRadius, guardThreatRadius, guardHysteresis, guardDistance, rearEngageRadius, rearDistance,
                formationAdvanceStep, helpRadius, stayArriveDistance);
            var kite = new KiteRules(kiteRangedMinRange, kiteStartDistance, kiteStopDistance, kiteStepMax, kiteMinStep, kiteCooldownSec, kiteMaxSec,
                kiteRearStartShare, kiteRearStopShare);
            var activeSkill = new ActiveSkillRules(activeSkillEnabled, activeSkillFirstUseSec, activeSkillStaggerSec, activeSkillKnockbackSec);
            var ultimate = new UltimateRules(ultimateEnabled, ultimateFirstUseSec, ultimateTelegraphSec, ultimateLeapShare, ultimateCooldownSec,
                ultimateMinDistance, ultimateMaxDistance, ultimateChargeSpeed, ultimateRecoverSec, ultimateKnockbackSec, ultimateSaveSec,
                ultimateBreakStaggerSec, ultimateClusterMinTargets, ultimateClusterWaitSec);
            var combo = new ComboRules(comboEnabled, comboNear, comboFollowShare, comboWidenShare, comboMaxResponders);
            return new JudgementRules(ToTargetScoreRules(), clusterRadius, clusterMax, depthMinSpan, engagedSlack, retreat, tilts, retreatHp, zones,
                kite, activeSkill, ultimate, combo, ToPolicyRules(), new BoldnessRules(boldnessPenalty, boldnessCrowdMax), ToMissionRules(),
                new UltimateDodgeRules(ultimateDodgeEnabled, ultimateDodgeReactSec, ultimateDodgeMargin, ultimateDodgeClearMargin,
                    ultimateDodgeConcreteSec));
        }

        private MissionRules ToMissionRules()
        {
            return new MissionRules(
                new MissionEffect(lineGuardLeash, 0f),
                new MissionEffect(0f, guardiansAllyThreatAdd),
                new MissionEffect(marksmanLeash, 0f),
                new MissionEffect(coverLeash, coverAllyThreatAdd),
                new MissionEffect(fireCoordinatorLeash, 0f),
                focusRadius, focusWeight);
        }

        private TeamPolicyRules ToPolicyRules()
        {
            return new TeamPolicyRules(policyCooldownSec,
                new TeamPolicyEffect(new[] { new KeyValuePair<JudgementAxis, float>(JudgementAxis.AllyTarget, flexibleAllyTargetAdd) }, 0f, 0f),
                new TeamPolicyEffect(new[] { new KeyValuePair<JudgementAxis, float>(JudgementAxis.Depth, offensiveDepthAdd) },
                    offensiveRadiusAdd, offensiveRetreatHpAdd),
                new TeamPolicyEffect(new[] { new KeyValuePair<JudgementAxis, float>(JudgementAxis.AllyThreat, defensiveAllyThreatAdd) },
                    defensiveRadiusAdd, defensiveRetreatHpAdd, true, true));
        }
    }

    /// <summary>성향 기울임 한 줄(인스펙터).</summary>
    [System.Serializable]
    public sealed class DispositionTiltSetting
    {
        public BattleDisposition disposition = BattleDisposition.None;
        public JudgementAxis axis = JudgementAxis.Dist;
        [Tooltip("기본 가중에 곱한다. 1 = 그대로")]
        public float multiply = 1f;
        [Tooltip("곱한 뒤 더한다. 0 = 그대로")]
        public float add = 0f;

        public static List<DispositionTiltSetting> CreateDefaults()
        {
            var rows = new List<DispositionTiltSetting>(JudgementRules.DefaultTilts.Length);
            foreach (var tilt in JudgementRules.DefaultTilts)
                rows.Add(new DispositionTiltSetting { disposition = tilt.Disposition, axis = tilt.Axis, multiply = tilt.Multiply, add = tilt.Add });
            return rows;
        }
    }

    /// <summary>성향의 물러섬 문턱 한 줄(인스펙터).</summary>
    [System.Serializable]
    public sealed class DispositionRetreatSetting
    {
        public BattleDisposition disposition = BattleDisposition.None;
        [Tooltip("HP 가 최대 HP 의 이 비보다 낮으면 물러선다. 0 = 물러서지 않음")]
        [Range(0f, 1f)] public float retreatHp = 0f;

        public static List<DispositionRetreatSetting> CreateDefaults()
        {
            var rows = new List<DispositionRetreatSetting>(JudgementRules.DefaultRetreatHp.Length);
            foreach (var pair in JudgementRules.DefaultRetreatHp)
                rows.Add(new DispositionRetreatSetting { disposition = pair.Key, retreatHp = pair.Value });
            return rows;
        }
    }
}

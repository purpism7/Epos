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

        public BattleRules ToBattleRules()
        {
            return new BattleRules(ticksPerSecond, decisionSec);
        }

        public TargetScoreRules ToTargetScoreRules()
        {
            return new TargetScoreRules(targetNormalizeRadius, targetDistanceWeight, targetHpLackWeight, targetKeepWeight, targetSwitchMargin);
        }
    }
}

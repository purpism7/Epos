using System.Collections.Generic;
using UnityEngine;

namespace Battles.Simulation
{
    /// <summary>
    /// 표적 점수 고르기 — 판단 명세 3단계(선택 점수)의 기본꼴 ⚑. 성향 · 임무 · 방침 · 외침이 없는 판(= 모두 가산 0)과 같다.
    /// - 🔵 표적도 점수로 고른다(3-3) · 점수 = 100 × Σ(w·x) ÷ Σw(3-2 · 3-4) · 축 = 거리 · 잃은 HP · 지금 표적 유지(1-3 의 셋 · 가중 ⚑ 1.0 · 0.3 · 0.2).
    /// - 🔵 1순위 = 최고점 · 동점 = 번호가 작은 쪽 · 직전 표적에는 더하는 여유(3-6): 지금 표적이 아직 겨눌 수 있으면 «새 1순위 > 지금 표적 + 여유»일 때만 바꾼다.
    /// - 🔵 난수를 쓰지 않는다(3-9). 아무것도 바꾸지 않고 힙도 쓰지 않는다(ITargetSelector 약속).
    /// 나머지 축(뭉침 · 깊이 · 아군 위협 · 강함 · 물러섬 · 원거리)과 성향 가중은 판단 6단계를 옮길 때 더한다.
    /// </summary>
    public sealed class TargetScoreSelector : ITargetSelector
    {
        // 점수 눈금(명세 3-4 — 능력치 눈금 1~20 과 다른 것).
        private const float ScoreScale = 100f;
        // 반경이 0 · 음수 · NaN 이면 쓰는 값(거리 축이 0 으로 나뉘지 않게).
        private const float MinNormalizeRadius = 0.01f;

        private readonly float _normalizeRadius = 1f;
        private readonly float _distanceWeight = 0f;
        private readonly float _hpLackWeight = 0f;
        private readonly float _keepWeight = 0f;
        private readonly float _weightSum = 0f;
        private readonly float _switchMargin = 0f;

        public TargetScoreSelector(TargetScoreRules rules)
        {
            _normalizeRadius = rules.NormalizeRadius > MinNormalizeRadius && !float.IsInfinity(rules.NormalizeRadius)
                ? rules.NormalizeRadius
                : MinNormalizeRadius;

            // 가중은 0 아래로 내려가지 않는다(명세 3-5 «w = max(0, …)»).
            _distanceWeight = NonNegative(rules.DistanceWeight);
            _hpLackWeight = NonNegative(rules.HpLackWeight);
            _keepWeight = NonNegative(rules.KeepWeight);
            _weightSum = _distanceWeight + _hpLackWeight + _keepWeight;
            _switchMargin = NonNegative(rules.SwitchMargin);
        }

        public int SelectTarget(BattleUnit self, IReadOnlyList<BattleUnit> units)
        {
            if (self == null || units == null)
                return BattleUnit.NoId;

            int bestId = BattleUnit.NoId;
            float bestScore = float.NegativeInfinity;
            bool hasCurrent = false;
            float currentScore = 0f;

            for (int i = 0; i < units.Count; i++)
            {
                var candidate = units[i];
                if (!self.CanTarget(candidate))
                    continue;

                float score = Score(self, candidate);

                if (candidate.Id == self.TargetId)
                {
                    hasCurrent = true;
                    currentScore = score;
                }

                // 동점은 목록 순서에 기대지 않고 번호로 가른다.
                if (score > bestScore || (score == bestScore && candidate.Id < bestId))
                {
                    bestScore = score;
                    bestId = candidate.Id;
                }
            }

            // 지금 표적이 남아 있으면 여유를 넘게 앞서야 바꾼다(떨림 막이).
            if (hasCurrent && bestId != self.TargetId && !(bestScore > currentScore + _switchMargin))
                return self.TargetId;

            return bestId;
        }

        /// <summary>self 가 target 을 겨눌 때의 점수(0~100). 겨눌 수 있는지는 보지 않는다.</summary>
        public float Score(BattleUnit self, BattleUnit target)
        {
            float distance = (target.Position - self.Position).magnitude;
            float hpRatio = (float)target.Hp / Mathf.Max(1, target.MaxHp);
            return ComputeScore(distance, hpRatio, target.Id == self.TargetId);
        }

        /// <summary>축 값으로 점수를 낸다(시험에서 명세의 손 계산과 견줄 수 있게 따로 둔다).</summary>
        public float ComputeScore(float distance, float hpRatio, bool isCurrentTarget)
        {
            if (!(_weightSum > 0f))
                return 0f;

            float distanceAxis = Mathf.Clamp01(1f - distance / _normalizeRadius);
            float hpLackAxis = Mathf.Clamp01(1f - hpRatio);
            float keepAxis = isCurrentTarget ? 1f : 0f;

            float weighted = _distanceWeight * distanceAxis + _hpLackWeight * hpLackAxis + _keepWeight * keepAxis;
            return ScoreScale * weighted / _weightSum;
        }

        // 음수 · NaN · 무한대는 0.
        private static float NonNegative(float value)
        {
            return value > 0f && !float.IsInfinity(value) ? value : 0f;
        }
    }
}

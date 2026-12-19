using System.Collections.Generic;
using UnityEngine;

namespace Battles.Simulation
{
    /// <summary>
    /// 판단 6단계의 1~3단계(인지 · 후보 · 점수) — 성향이 있는 유닛의 물러섬과 표적 고르기. BattleSimulation 이 판단 차례에만 부른다.
    /// 지킬 것(ITargetSelector 와 같다): 틱 시작 때의 상태만 읽는다 · 유닛을 바꾸지 않는다 · 난수 · 시계를 쓰지 않는다 ·
    /// 같은 입력 → 같은 답 · 동점은 번호가 작은 쪽 · 판단 차례마다 힙을 쓰지 않는다(축 값 칸 두 개를 다시 쓴다 — 시뮬 하나에 하나).
    /// «틱 시작 때»: 다른 유닛의 물러섬은 «지난 틱까지 시작돼 지난 틱에 아직 이어진 것»만 본다(같은 틱에 앞 번호가 시작한 것을 뒷 번호가 보지 않게).
    /// 아직 없는 것(다음 조각 ⚑): 성향의 구역(라인 고수 · 보호 우선 · 후방 유지의 자리) · 진형 칸 · 이웃 돕기 · 임무 · 방침 · 스킬(4단계 아낌).
    /// </summary>
    public sealed class DispositionJudge
    {
        private readonly JudgementRules _rules = null;
        // 판단 하나 동안 쓰는 축 값 칸(지금 후보 · 가장 가까운 후보).
        private readonly float[] _axes = new float[JudgementRules.AxisCount];
        private readonly float[] _nearestAxes = new float[JudgementRules.AxisCount];

        public JudgementRules Rules => _rules;

        public DispositionJudge(JudgementRules rules)
        {
            _rules = rules ?? throw new System.ArgumentNullException(nameof(rules));
        }

        /// <summary>
        /// 물러설 때인가(판단 명세 2-6): HP 가 성향의 문턱 아래 · 물러섬 쿨이 끝남 · 위협(둘레 TriggerDistance 안의 적 또는 맞붙은 적)이 있음.
        /// 후퇴 거부(문턱 0)는 늘 거짓.
        /// </summary>
        public bool ShouldRetreat(BattleUnit self, IReadOnlyList<BattleUnit> units, int now)
        {
            int thresholdPermille = _rules.RetreatHpPermille(self.Disposition);
            if (thresholdPermille <= 0 || now < self.NextRetreatTick)
                return false;

            if ((long)self.Hp * 1000 >= (long)self.MaxHp * thresholdPermille)
                return false;

            float trigger = _rules.Retreat.TriggerDistance;
            for (int i = 0; i < units.Count; i++)
            {
                var enemy = units[i];
                if (!self.CanTarget(enemy))
                    continue;

                float distance = (enemy.Position - self.Position).magnitude;
                if (distance <= trigger || IsEngaged(self, enemy, distance))
                    return true;
            }

            return false;
        }

        /// <summary>
        /// 물러설 자리(시작 때 한 번 정한다): 자기 진영 쪽(아군 = −x · 적 = +x)으로 Distance. 물러서지 않는 살아 있는 아군이 있으면
        /// 그 무리 가운데보다 적어도 BehindAllies 뒤 · 무리 가운데의 y(아군이 적과 나 사이에 오게). 전장 끝으로 자르지 않는다 ⚑(시뮬은 전장 크기를 모른다).
        /// </summary>
        public Vector2 RetreatPoint(BattleUnit self, IReadOnlyList<BattleUnit> units, int now)
        {
            float direction = self.Team == BattleTeam.Ally ? 1f : -1f;
            var retreat = _rules.Retreat;
            float x = self.Position.x - direction * retreat.Distance;
            float y = self.Position.y;

            int count = 0;
            Vector2 sum = Vector2.zero;
            for (int i = 0; i < units.Count; i++)
            {
                var ally = units[i];
                if (ally == self || ally.Team != self.Team || ally.IsDown || ally.WasRetreatingAtTickStart(now))
                    continue;

                count++;
                sum += ally.Position;
            }

            if (count > 0)
            {
                var center = sum / count;
                float behind = center.x - direction * retreat.BehindAllies;
                x = direction > 0f ? Mathf.Min(x, behind) : Mathf.Max(x, behind);
                y = center.y;
            }

            return new Vector2(x, y);
        }

        /// <summary>
        /// 표적 고르기(판단 명세 3단계): 후보 = 겨눌 수 있는 적 전부 · 점수 최대(동점 = 번호가 작은 쪽) ·
        /// 지금 표적이 아직 후보면 «새 1순위 > 지금 표적 + 여유»일 때만 바꾼다.
        /// 이유 = 가장 가까운 후보면 Nearest, 아니면 그 후보보다 가중값이 가장 크게 앞선 축(거리 · 유지 제외)의 이유.
        /// 표적이 그대로면 지난번 이유를 잇는다(같은 상대를 계속 치는데 이유가 깜박이지 않게 · 지난 이유가 물러섬이면 새로 낸다).
        /// </summary>
        /// <returns>표적 번호. 없으면 BattleUnit.NoId(이유 Nearest).</returns>
        public int SelectTarget(BattleUnit self, IReadOnlyList<BattleUnit> units, int now, out IntentReason reason)
        {
            reason = IntentReason.Nearest;
            if (!FindContext(self, units, out var context))
                return BattleUnit.NoId;

            var disposition = self.Disposition;
            int bestId = BattleUnit.NoId;
            float bestScore = float.NegativeInfinity;
            bool hasCurrent = false;
            float currentScore = 0f;

            for (int i = 0; i < units.Count; i++)
            {
                var candidate = units[i];
                if (!self.CanTarget(candidate))
                    continue;

                FillAxes(self, candidate, units, context, now, _axes);
                float score = _rules.Score(disposition, _axes);

                if (candidate.Id == self.TargetId)
                {
                    hasCurrent = true;
                    currentScore = score;
                }

                // 번호 오름차순으로 돌므로 «더 클 때만» 바꾸면 동점은 번호가 작은 쪽이 남는다.
                if (score > bestScore)
                {
                    bestScore = score;
                    bestId = candidate.Id;
                }
            }

            int pickedId = hasCurrent && bestId != self.TargetId && !(bestScore > currentScore + _rules.SwitchMargin)
                ? self.TargetId
                : bestId;

            if (pickedId == self.TargetId && self.IntentReason != IntentReason.Retreat)
            {
                reason = self.IntentReason;
                return pickedId;
            }

            reason = ReasonOf(self, units[pickedId], units, context, now);
            return pickedId;
        }

        /// <summary>self 가 target 을 겨눌 때의 점수(0~100) — 화면 · 시험이 같은 계산을 쓴다. 겨눌 수 있는지는 보지 않는다.</summary>
        public float Score(BattleUnit self, BattleUnit target, IReadOnlyList<BattleUnit> units, int now)
        {
            if (!FindContext(self, units, out var context))
                context = new Context(target.Position.x, target.Position.x, target.MaxHp, null, target);

            FillAxes(self, target, units, context, now, _axes);
            return _rules.Score(self.Disposition, _axes);
        }

        // 맞붙음(판단 명세 2-6 · 반격): 거리 ≤ 두 사거리 가운데 긴 것 + 여유. 유니티 사거리는 두 위치 사이 거리라 몸 반경을 더하지 않는다.
        internal bool IsEngaged(BattleUnit a, BattleUnit b, float distance)
        {
            return distance <= Mathf.Max(a.AttackRange, b.AttackRange) + _rules.EngagedSlack;
        }

        // 가장 가까운 후보가 아니면, 가장 가까운 후보보다 가중값이 가장 크게 앞선 축(거리 · 유지 제외)의 이유.
        private IntentReason ReasonOf(BattleUnit self, BattleUnit picked, IReadOnlyList<BattleUnit> units, in Context context, int now)
        {
            if (picked == context.Nearest)
                return IntentReason.Nearest;

            FillAxes(self, picked, units, context, now, _axes);
            FillAxes(self, context.Nearest, units, context, now, _nearestAxes);

            var disposition = self.Disposition;
            var bestAxis = JudgementAxis.Dist;
            float bestLead = 0f;
            for (int a = 0; a < JudgementRules.AxisCount; a++)
            {
                var axis = (JudgementAxis)a;
                if (axis == JudgementAxis.Dist || axis == JudgementAxis.Keep)
                    continue;

                float lead = _rules.Weight(disposition, axis) * (_axes[a] - _nearestAxes[a]);
                if (lead > bestLead)
                {
                    bestLead = lead;
                    bestAxis = axis;
                }
            }

            return bestLead > 0f ? ReasonOf(bestAxis) : IntentReason.Nearest;
        }

        private static IntentReason ReasonOf(JudgementAxis axis)
        {
            switch (axis)
            {
                case JudgementAxis.HpLack: return IntentReason.Weakest;
                case JudgementAxis.Cluster: return IntentReason.Cluster;
                case JudgementAxis.Depth: return IntentReason.Backline;
                case JudgementAxis.AllyThreat: return IntentReason.Protect;
                case JudgementAxis.Strength: return IntentReason.Duel;
                case JudgementAxis.Fleeing: return IntentReason.Fleeing;
                case JudgementAxis.Ranged: return IntentReason.Ranged;
                default: return IntentReason.Nearest;
            }
        }

        // 판단 하나의 공통 값(1단계 인지): 적 무리의 x 범위 · 가장 큰 최대 HP · 약한 아군 · 가장 가까운 적.
        private readonly struct Context
        {
            public readonly float MinX;
            public readonly float MaxX;
            public readonly int MaxStrength;
            public readonly BattleUnit WeakAlly;
            public readonly BattleUnit Nearest;

            public Context(float minX, float maxX, int maxStrength, BattleUnit weakAlly, BattleUnit nearest)
            {
                MinX = minX;
                MaxX = maxX;
                MaxStrength = maxStrength;
                WeakAlly = weakAlly;
                Nearest = nearest;
            }
        }

        private static bool FindContext(BattleUnit self, IReadOnlyList<BattleUnit> units, out Context context)
        {
            float minX = float.PositiveInfinity;
            float maxX = float.NegativeInfinity;
            int maxStrength = 0;
            BattleUnit nearest = null;
            float nearestSqr = float.PositiveInfinity;
            BattleUnit weakAlly = null;
            float weakRatio = float.PositiveInfinity;

            for (int i = 0; i < units.Count; i++)
            {
                var other = units[i];
                if (self.CanTarget(other))
                {
                    minX = Mathf.Min(minX, other.Position.x);
                    maxX = Mathf.Max(maxX, other.Position.x);
                    maxStrength = Mathf.Max(maxStrength, other.MaxHp);

                    float sqr = (other.Position - self.Position).sqrMagnitude;
                    if (sqr < nearestSqr)
                    {
                        nearestSqr = sqr;
                        nearest = other;
                    }
                }
                else if (other != self && other.Team == self.Team && !other.IsDown)
                {
                    // 약한 아군 = HP 비가 가장 낮은 살아 있는 아군(자기 제외 · 동점 = 번호가 작은 쪽). 원거리 배수는 원거리 유닛이 생기면 ⚑.
                    float ratio = (float)other.Hp / other.MaxHp;
                    if (ratio < weakRatio)
                    {
                        weakRatio = ratio;
                        weakAlly = other;
                    }
                }
            }

            context = new Context(minX, maxX, maxStrength, weakAlly, nearest);
            return nearest != null;
        }

        private void FillAxes(BattleUnit self, BattleUnit target, IReadOnlyList<BattleUnit> units, in Context context, int now, float[] axes)
        {
            float radius = _rules.NormalizeRadius;
            float distance = (target.Position - self.Position).magnitude;

            int clustered = 0;
            float clusterRadius = _rules.ClusterRadius;
            for (int i = 0; i < units.Count; i++)
            {
                var other = units[i];
                if (self.CanTarget(other) && (other.Position - target.Position).magnitude <= clusterRadius)
                    clustered++;
            }

            float span = Mathf.Max(context.MaxX - context.MinX, _rules.DepthMinSpan);
            float depth = self.Team == BattleTeam.Ally
                ? (target.Position.x - context.MinX) / span
                : (context.MaxX - target.Position.x) / span;

            axes[(int)JudgementAxis.Dist] = Mathf.Clamp01(1f - distance / radius);
            axes[(int)JudgementAxis.HpLack] = Mathf.Clamp01(1f - (float)target.Hp / target.MaxHp);
            axes[(int)JudgementAxis.Keep] = target.Id == self.TargetId ? 1f : 0f;
            axes[(int)JudgementAxis.Cluster] = Mathf.Clamp01((float)clustered / _rules.ClusterMax);
            axes[(int)JudgementAxis.Depth] = Mathf.Clamp01(depth);
            axes[(int)JudgementAxis.AllyThreat] = context.WeakAlly != null
                ? Mathf.Clamp01(1f - (target.Position - context.WeakAlly.Position).magnitude / radius)
                : 0f;
            axes[(int)JudgementAxis.Strength] = context.MaxStrength > 0 ? Mathf.Clamp01((float)target.MaxHp / context.MaxStrength) : 0f;
            axes[(int)JudgementAxis.Fleeing] = target.WasRetreatingAtTickStart(now) ? 1f : 0f;
            axes[(int)JudgementAxis.Ranged] = 0f;
        }
    }
}

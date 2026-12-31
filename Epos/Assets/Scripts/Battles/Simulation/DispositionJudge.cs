using System.Collections.Generic;
using UnityEngine;

namespace Battles.Simulation
{
    /// <summary>판단 하나의 결과에서 할 일의 갈래.</summary>
    public enum JudgementAction
    {
        /// <summary>물러선다(표적 없음).</summary>
        Retreat = 0,
        /// <summary>표적을 친다(표적이 없으면 NoId — 적이 하나도 없음).</summary>
        Engage = 1,
        /// <summary>표적 없이 갈 곳(칸 · 곁 · 뒤)으로 간다.</summary>
        Stay = 2,
    }

    /// <summary>판단 하나의 결과. 유닛을 바꾸지 않고 돌려주기만 한다(시뮬이 적용한다).</summary>
    public readonly struct JudgementDecision
    {
        public JudgementAction Action { get; }
        public int TargetId { get; }
        public IntentReason Reason { get; }
        public StayMode Stay { get; }
        /// <summary>보호 우선의 지킬 아군(없으면 NoId — 다른 성향은 늘 NoId).</summary>
        public int WardId { get; }
        /// <summary>보호 우선의 «앞줄» 상태(곁이면 거짓). 다른 성향은 늘 참.</summary>
        public bool GuardFront { get; }

        public JudgementDecision(JudgementAction action, int targetId, IntentReason reason, StayMode stay, int wardId, bool guardFront)
        {
            Action = action;
            TargetId = targetId;
            Reason = reason;
            Stay = stay;
            WardId = wardId;
            GuardFront = guardFront;
        }
    }

    /// <summary>
    /// 판단 6단계의 1~3단계(인지 · 후보 · 점수) — 성향이 있는 유닛의 물러섬 · 구역 · 진형 · 표적 고르기. BattleSimulation 이 판단 차례에만 부른다.
    /// 지킬 것(ITargetSelector 와 같다): 틱 시작 때의 상태만 읽는다 · 유닛을 바꾸지 않는다 · 난수 · 시계를 쓰지 않는다 ·
    /// 같은 입력 → 같은 답 · 동점은 번호가 작은 쪽 · 판단 차례마다 힙을 쓰지 않는다(축 값 칸 두 개를 다시 쓴다 — 시뮬 하나에 하나).
    /// «틱 시작 때»: 다른 유닛의 물러섬은 «지난 틱까지 시작돼 지난 틱에 아직 이어진 것»만 본다. 다른 유닛의 의도(물러섬 밖의 것)는 읽지 않는다.
    /// 진형 · 맞붙음에 드는 «팀원»은 성향과 상관없이 살아 있는 같은 편 전부다(유니티에는 원거리 유닛이 없어 모두 근접으로 센다 ⚑).
    /// 팀 방침(BattleUnit.Policy)은 축 가중 · 성향 구역 반경 · 물러섬 문턱에 더해진다. 성향이 빈 유닛은 방침이 있을 때만 여기서 고른다(기본 가중 + 방침).
    /// 임무(BattleUnit.Mission)는 후보를 진형 안의 내 칸 둘레로 좁히고(성향 구역과 겹치는 곳만 — 성향은 임무 구역을 넘지 못한다 🔵) 표적 가중에 더해진다.
    /// 정신 능력치: 대담성 = 적이 몰린 곳의 표적 점수를 깎음 · 승부욕 = 물러섬 문턱.
    /// 아직 없는 것(⚑): 외침 · 스킬(4단계 아낌).
    /// </summary>
    public sealed class DispositionJudge
    {
        // 두 점이 이보다 가까우면 방향을 잴 수 없다고 본다.
        private const float MinDirectionLength = 0.000001f;
        private const float RangedAllyHpScale = 0.5f;   // 약한 아군을 고를 때 원거리 아군의 HP 비에 곱하는 값(판단 명세 1-5 ⚑)

        private readonly JudgementRules _rules = null;
        // 판단 하나 동안 쓰는 축 값 칸(지금 후보 · 가장 가까운 후보).
        private readonly float[] _axes = new float[JudgementRules.AxisCount];
        private readonly float[] _nearestAxes = new float[JudgementRules.AxisCount];

        public JudgementRules Rules => _rules;

        public DispositionJudge(JudgementRules rules)
        {
            _rules = rules ?? throw new System.ArgumentNullException(nameof(rules));
        }

        // 후보의 폭(판단 명세 2단계) — 힙을 쓰지 않게 갈래 · 가운데 · 반경으로 적는다.
        private enum CandidateKind
        {
            /// <summary>겨눌 수 있는 적 전부.</summary>
            All = 0,
            /// <summary>가운데 둘레 반경 안의 적 + (IncludeEngaged 면) 나와 맞붙은 적.</summary>
            Zone = 1,
            /// <summary>적 하나만(이웃 돕기).</summary>
            Single = 2,
        }

        private readonly struct Candidates
        {
            public readonly CandidateKind Kind;
            public readonly Vector2 Center;
            public readonly float Radius;
            public readonly bool IncludeEngaged;
            public readonly int SingleId;
            /// <summary>임무 구역 — 있으면 All · Zone 후보를 이 안으로 한 번 더 좁힌다(Single 은 이웃 돕기라 좁히지 않는다).</summary>
            public readonly MissionZone Mission;

            public Candidates(CandidateKind kind, Vector2 center, float radius, bool includeEngaged, int singleId, MissionZone mission = default)
            {
                Kind = kind;
                Center = center;
                Radius = radius;
                IncludeEngaged = includeEngaged;
                SingleId = singleId;
                Mission = mission;
            }

            // 임무 구역이 있으면 그 밖의 맞붙은 적도 후보다(반격).
            public static Candidates All(MissionZone mission)
            {
                return new Candidates(CandidateKind.All, Vector2.zero, 0f, mission.IsActive, BattleUnit.NoId, mission);
            }
        }

        // 임무 구역: 진형 안의 내 칸 둘레(원거리는 사거리를 더한다 — 칸 둘레 행동 반경 안에 서서 쏠 수 있는 적).
        private readonly struct MissionZone
        {
            public readonly bool IsActive;
            public readonly Vector2 Slot;
            public readonly float Radius;

            public MissionZone(Vector2 slot, float radius)
            {
                IsActive = true;
                Slot = slot;
                Radius = radius;
            }

            public bool Contains(Vector2 position)
            {
                return !IsActive || (position - Slot).magnitude <= Radius;
            }
        }

        /// <summary>
        /// 한 유닛의 판단(판단 명세 2 · 3단계): ① 물러섬 → ② 성향의 구역(라인 고수 · 후방 유지 · 보호 우선의 곁) · 이웃 돕기 → ③ 점수 · 여유 → 의도.
        /// 유닛을 바꾸지 않는다 — 보호 우선의 곁 / 앞줄 새 상태도 결과에 담아 돌려준다.
        /// </summary>
        public JudgementDecision Decide(BattleUnit self, IReadOnlyList<BattleUnit> units, int now)
        {
            if (ShouldRetreat(self, units, now))
                return new JudgementDecision(JudgementAction.Retreat, BattleUnit.NoId, IntentReason.Retreat, StayMode.None, BattleUnit.NoId, true);

            if (!HasEnemy(self, units))
                return new JudgementDecision(JudgementAction.Engage, BattleUnit.NoId, IntentReason.Nearest, StayMode.None, BattleUnit.NoId, true);

            var zones = _rules.Zones;
            var missionZone = MissionZoneOf(self, units);
            var candidates = Candidates.All(missionZone);
            bool hasForcedReason = false;
            var forcedReason = IntentReason.Nearest;
            bool countsAsZone = missionZone.IsActive;
            int wardId = BattleUnit.NoId;
            bool guardFront = true;

            switch (self.Disposition)
            {
                case BattleDisposition.HoldLine:
                {
                    // 진형 안의 내 칸 둘레 + 나와 맞붙은 적. 비었으면 이웃 돕기 · 없으면 칸으로 간다(쫓지 않는다).
                    var slot = SlotOf(self, units);
                    candidates = new Candidates(CandidateKind.Zone, slot, _rules.ZoneRadius(zones.HoldRadius, self.Policy), true, BattleUnit.NoId, missionZone);
                    countsAsZone = true;
                    if (CountCandidates(self, units, candidates) == 0)
                    {
                        int helpId = HelpTargetOf(self, units, slot);
                        if (helpId == BattleUnit.NoId)
                            return Stay(StayMode.Hold, IntentReason.Hold, wardId, guardFront);

                        candidates = new Candidates(CandidateKind.Single, Vector2.zero, 0f, false, helpId);
                        hasForcedReason = true;
                        forcedReason = IntentReason.Help;
                    }

                    break;
                }

                case BattleDisposition.Rearguard:
                {
                    // 자기 둘레 + 나와 맞붙은 적. 비었으면 가장 앞 아군 뒤에 선다(앞에 설 아군이 없으면 구역을 푼다).
                    candidates = new Candidates(CandidateKind.Zone, self.Position, _rules.ZoneRadius(zones.RearEngageRadius, self.Policy), true, BattleUnit.NoId, missionZone);
                    countsAsZone = true;
                    if (CountCandidates(self, units, candidates) == 0)
                    {
                        if (FrontAllyOf(self, units, now) != null)
                            return Stay(StayMode.Rear, IntentReason.Hold, wardId, guardFront);

                        candidates = Candidates.All(missionZone);
                        countsAsZone = missionZone.IsActive;
                    }

                    break;
                }

                case BattleDisposition.Protect:
                {
                    // 곁 / 앞줄(판단 명세 2-11): 앞줄 → 곁 = 위협(지킬 아군 둘레 위협 반경 안의 적)이 생김 · 곁 → 앞줄 = 위협 반경 + 떨림 막이 안에 적이 없음.
                    var ward = WeakAllyOf(self, units);
                    if (ward == null)
                        break;   // 지킬 아군이 없으면(혼자 남음) 앞줄.

                    wardId = ward.Id;
                    float threatRadius = _rules.ZoneRadius(zones.GuardThreatRadius, self.Policy);
                    bool hasThreat = CountCandidates(self, units,
                        new Candidates(CandidateKind.Zone, ward.Position, threatRadius, false, BattleUnit.NoId)) > 0;
                    bool hasNear = CountCandidates(self, units,
                        new Candidates(CandidateKind.Zone, ward.Position, threatRadius + zones.GuardHysteresis, false, BattleUnit.NoId)) > 0;
                    guardFront = self.GuardFront ? !hasThreat : !hasNear;

                    if (guardFront)
                        break;   // 앞줄: 성향 구역 없이 교전(축 가중은 보호 우선 그대로).

                    // 곁: 위협 후보(+ 나와 맞붙은 적 — 반격 2-4)에서 고른다. 없으면 곁으로 간다.
                    candidates = new Candidates(CandidateKind.Zone, ward.Position, threatRadius, true, BattleUnit.NoId, missionZone);
                    countsAsZone = true;
                    if (CountCandidates(self, units, candidates) == 0)
                        return Stay(StayMode.Guard, IntentReason.Guard, wardId, guardFront);

                    hasForcedReason = true;
                    forcedReason = IntentReason.Protect;
                    break;
                }
            }

            // 임무 구역이 비었으면(판단 명세 2-9) 쫓아가지 않고 이웃을 돕거나 칸으로 간다.
            if (missionZone.IsActive && candidates.Kind == CandidateKind.All && CountCandidates(self, units, candidates) == 0)
            {
                int helpId = HelpTargetOf(self, units, missionZone.Slot);
                if (helpId == BattleUnit.NoId)
                    return Stay(StayMode.Hold, IntentReason.Hold, wardId, guardFront);

                candidates = new Candidates(CandidateKind.Single, Vector2.zero, 0f, false, helpId);
                hasForcedReason = true;
                forcedReason = IntentReason.Help;
            }

            int targetId = SelectTarget(self, units, now, candidates, out var reason);
            if (hasForcedReason)
                reason = forcedReason;

            // 구역 밖인데 맞붙어서 고른 표적 = 반격.
            if (countsAsZone && targetId != BattleUnit.NoId && !IsInZone(units[targetId], candidates))
                reason = IntentReason.Counter;

            return new JudgementDecision(JudgementAction.Engage, targetId, reason, StayMode.None, wardId, guardFront);
        }

        /// <summary>
        /// 물러설 때인가(판단 명세 2-6): HP 가 성향의 문턱 아래 · 물러섬 쿨이 끝남 · 위협(둘레 TriggerDistance 안의 적 또는 맞붙은 적)이 있음.
        /// 후퇴 거부(문턱 0)는 늘 거짓. 승부욕이 문턱을 올리고 내린다. 성향이 빈 유닛은 임무 · 대담성만으로 물러서기 시작하지 않는다 ⚑.
        /// </summary>
        public bool ShouldRetreat(BattleUnit self, IReadOnlyList<BattleUnit> units, int now)
        {
            if (self.Disposition == BattleDisposition.None)
                return false;

            int thresholdPermille = MentalMath.RetreatPermille(_rules.RetreatHpPermille(self.Disposition, self.Policy), _rules.BaseRetreatPermille, self.Tenacity);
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
            float direction = TeamDirection(self);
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
        /// 갈 곳(판단 명세 2-7): 칸(라인 고수) · 곁(보호 우선 — wardId 의 아군과 그에게 가장 가까운 적 사이) · 뒤(후방 유지 — 가장 앞 아군의 뒤).
        /// 틱마다 다시 잰다(진형 · 아군 · 적이 움직이면 따라 옮긴다). 갈 곳이 없으면 지금 자리.
        /// 임무 구역이 있으면 곁 · 뒤도 칸 둘레 행동 반경 안으로 당긴다(성향은 임무 구역을 넘지 못한다 🔵).
        /// </summary>
        public Vector2 StayPoint(BattleUnit self, StayMode stay, int wardId, IReadOnlyList<BattleUnit> units, int now)
        {
            switch (stay)
            {
                case StayMode.Hold:
                    return SlotOf(self, units);

                case StayMode.Rear:
                {
                    var front = FrontAllyOf(self, units, now);
                    if (front == null)
                        return self.AnchorPosition;

                    return ClampToLeash(self, units, new Vector2(front.Position.x - TeamDirection(self) * _rules.Zones.RearDistance, front.Position.y));
                }

                case StayMode.Guard:
                    return (uint)wardId < (uint)units.Count && !units[wardId].IsDown
                        ? ClampToLeash(self, units, GuardPoint(self, units[wardId], units))
                        : self.Position;

                default:
                    return self.Position;
            }
        }

        /// <summary>
        /// 진형 안의 내 칸(판단 명세 2-10 ② ③) = 처음 자리 + 팀의 진형 이동량(살아 있는 팀원이 처음 자리에서 옮겨 간 평균 · 자기 포함 ·
        /// 후방 유지는 다른 아군이 하나라도 있으면 뺀다 ⚑ — 앞 아군을 따라다니는 자리라, 넣으면 둘이 서로를 밀어 진형이 끝없이 흘러간다) ·
        /// 팀이 아무와도 맞붙지 않았으면 적 가운데 쪽으로 AdvanceStep 더(판단마다 내밀어 걸음 빠르기로 계속 나아간다).
        /// </summary>
        public Vector2 SlotOf(BattleUnit self, IReadOnlyList<BattleUnit> units)
        {
            int count = 0;
            Vector2 shift = Vector2.zero;
            int followerCount = 0;
            Vector2 followerShift = Vector2.zero;
            for (int i = 0; i < units.Count; i++)
            {
                var ally = units[i];
                if (ally.Team != self.Team || ally.IsDown)
                    continue;

                if (ally.Disposition == BattleDisposition.Rearguard)
                {
                    followerCount++;
                    followerShift += ally.Position - ally.AnchorPosition;
                    continue;
                }

                count++;
                shift += ally.Position - ally.AnchorPosition;
            }

            if (count == 0)
            {
                count = followerCount;
                shift = followerShift;
            }

            var slot = self.AnchorPosition + (count > 0 ? shift / count : Vector2.zero);
            if (IsTeamInContact(self.Team, units))
                return slot;

            int enemyCount = 0;
            Vector2 enemySum = Vector2.zero;
            for (int i = 0; i < units.Count; i++)
            {
                var enemy = units[i];
                if (enemy.Team == self.Team || enemy.IsDown)
                    continue;

                enemyCount++;
                enemySum += enemy.Position;
            }

            if (enemyCount == 0)
                return slot;

            var toCenter = enemySum / enemyCount - slot;
            float length = toCenter.magnitude;
            return length > MinDirectionLength ? slot + toCenter * (_rules.Zones.AdvanceStep / length) : slot;
        }

        private MissionZone MissionZoneOf(BattleUnit self, IReadOnlyList<BattleUnit> units)
        {
            var effect = _rules.Missions.EffectOf(self.Mission);
            if (!effect.HasZone)
                return default;

            bool isRanged = self.AttackRange >= _rules.Kite.RangedMinRange;
            return new MissionZone(SlotOf(self, units), effect.Leash + (isRanged ? self.AttackRange : 0f));
        }

        private Vector2 ClampToLeash(BattleUnit self, IReadOnlyList<BattleUnit> units, Vector2 point)
        {
            var effect = _rules.Missions.EffectOf(self.Mission);
            if (!effect.HasZone)
                return point;

            var slot = SlotOf(self, units);
            return slot + Vector2.ClampMagnitude(point - slot, effect.Leash);
        }

        /// <summary>self 가 target 을 겨눌 때의 점수(0~100) — 화면 · 시험이 같은 계산을 쓴다. 겨눌 수 있는지 · 구역은 보지 않는다.</summary>
        public float Score(BattleUnit self, BattleUnit target, IReadOnlyList<BattleUnit> units, int now)
        {
            if (!FindContext(self, units, out var context))
                context = new Context(target.Position.x, target.Position.x, target.MaxHp, null, BattleUnit.NoId);

            return ScoreOf(self, target, units, context, now, out _);
        }

        // 점수 = 축의 가중합 ÷ 가중 합계(사격조율관이 이끌면 그의 표적에 가중 하나 더) − 대담성이 깎는 몫(0 아래로는 안 내려간다).
        // fullBoldnessScore = 대담성이 깎기 전 점수.
        private float ScoreOf(BattleUnit self, BattleUnit target, IReadOnlyList<BattleUnit> units, in Context context, int now, out float fullBoldnessScore)
        {
            FillAxes(self, target, units, context, now, _axes);
            float score = _rules.Score(self.Disposition, _axes, self.Policy, self.Mission);

            if (context.FocusTargetId != BattleUnit.NoId)
            {
                float sum = _rules.WeightSum(self.Disposition, self.Policy, self.Mission);
                float focus = _rules.Missions.FocusWeight;
                score = (score * sum + (target.Id == context.FocusTargetId ? 100f * focus : 0f)) / (sum + focus);
            }

            fullBoldnessScore = score;
            float penalty = BoldnessPenaltyOf(self, target, units);
            return penalty > 0f ? Mathf.Max(0f, score - penalty) : score;
        }

        // 이미 맞붙은 적에게는 깎지 않는다(붙은 상대를 두고 돌아서지 않게 — 명세 1-3).
        private float BoldnessPenaltyOf(BattleUnit self, BattleUnit target, IReadOnlyList<BattleUnit> units)
        {
            if (self.Boldness >= MentalMath.FullBoldness || IsEngaged(self, target))
                return 0f;

            var rules = _rules.Boldness;
            return MentalMath.BoldnessPenalty(MentalMath.Risk(CountAround(self, target, units), rules), self.Boldness, rules);
        }

        // 표적 둘레 뭉침 반경 안의 적 수(표적 자신 포함).
        private int CountAround(BattleUnit self, BattleUnit target, IReadOnlyList<BattleUnit> units)
        {
            int count = 0;
            float clusterRadius = _rules.ClusterRadius;
            for (int i = 0; i < units.Count; i++)
            {
                var other = units[i];
                if (self.CanTarget(other) && (other.Position - target.Position).magnitude <= clusterRadius)
                    count++;
            }

            return count;
        }

        // 맞붙음(판단 명세 1-4 · 2-6 · 반격): 거리 ≤ 두 사거리 가운데 긴 것 + 여유. 유니티 사거리는 두 위치 사이 거리라 몸 반경을 더하지 않는다.
        internal bool IsEngaged(BattleUnit a, BattleUnit b, float distance)
        {
            return distance <= Mathf.Max(a.AttackRange, b.AttackRange) + _rules.EngagedSlack;
        }

        private bool IsEngaged(BattleUnit a, BattleUnit b)
        {
            return IsEngaged(a, b, (a.Position - b.Position).magnitude);
        }

        // 표적 고르기(판단 명세 3단계): 후보 가운데 점수 최대(동점 = 번호가 작은 쪽) · 지금 표적이 아직 후보면 «새 1순위 > 지금 표적 + 여유»일 때만 바꾼다.
        // 이유 = 대담성이 깎지 않았으면 다른 적을 골랐을 때 Wary, 후보 가운데 가장 가까운 것이면 Nearest, 아니면 그보다 가중값이 가장 크게 앞선 축(거리 · 유지 제외)의 이유.
        // 표적이 그대로면 지난번 축 이유를 잇는다(같은 상대를 계속 치는데 이유가 깜박이지 않게).
        private int SelectTarget(BattleUnit self, IReadOnlyList<BattleUnit> units, int now, in Candidates candidates, out IntentReason reason)
        {
            reason = IntentReason.Nearest;
            if (!FindContext(self, units, out var context))
                return BattleUnit.NoId;

            int bestId = BattleUnit.NoId;
            float bestScore = float.NegativeInfinity;
            bool hasCurrent = false;
            float currentScore = 0f;
            int fullBoldnessBestId = BattleUnit.NoId;
            float fullBoldnessBestScore = float.NegativeInfinity;
            float fullBoldnessCurrentScore = 0f;
            BattleUnit nearest = null;
            float nearestSqr = float.PositiveInfinity;

            for (int i = 0; i < units.Count; i++)
            {
                var candidate = units[i];
                if (!IsCandidate(self, candidate, candidates))
                    continue;

                float sqr = (candidate.Position - self.Position).sqrMagnitude;
                if (sqr < nearestSqr)
                {
                    nearestSqr = sqr;
                    nearest = candidate;
                }

                float score = ScoreOf(self, candidate, units, context, now, out float fullBoldnessScore);

                if (candidate.Id == self.TargetId)
                {
                    hasCurrent = true;
                    currentScore = score;
                    fullBoldnessCurrentScore = fullBoldnessScore;
                }

                // 번호 오름차순으로 돌므로 «더 클 때만» 바꾸면 동점은 번호가 작은 쪽이 남는다.
                if (score > bestScore)
                {
                    bestScore = score;
                    bestId = candidate.Id;
                }

                if (fullBoldnessScore > fullBoldnessBestScore)
                {
                    fullBoldnessBestScore = fullBoldnessScore;
                    fullBoldnessBestId = candidate.Id;
                }
            }

            if (bestId == BattleUnit.NoId)
                return BattleUnit.NoId;

            int pickedId = KeepsCurrent(hasCurrent, bestScore, currentScore) ? self.TargetId : bestId;

            if (pickedId == self.TargetId && IsAxisReason(self.IntentReason))
            {
                reason = self.IntentReason;
                return pickedId;
            }

            int fullBoldnessPickedId = KeepsCurrent(hasCurrent, fullBoldnessBestScore, fullBoldnessCurrentScore) ? self.TargetId : fullBoldnessBestId;
            reason = fullBoldnessPickedId != pickedId
                ? IntentReason.Wary
                : ReasonOf(self, units[pickedId], nearest, units, context, now);
            return pickedId;
        }

        // 지금 표적을 바꾸려면 새 1순위가 전환 여유보다 크게 앞서야 한다.
        private bool KeepsCurrent(bool hasCurrent, float bestScore, float currentScore)
        {
            return hasCurrent && !(bestScore > currentScore + _rules.SwitchMargin);
        }

        private static bool IsAxisReason(IntentReason reason)
        {
            return (reason >= IntentReason.Nearest && reason <= IntentReason.Ranged) || reason == IntentReason.Together || reason == IntentReason.Wary;
        }

        private bool IsCandidate(BattleUnit self, BattleUnit enemy, in Candidates candidates)
        {
            if (!self.CanTarget(enemy))
                return false;

            switch (candidates.Kind)
            {
                case CandidateKind.Single:
                    return enemy.Id == candidates.SingleId;
                default:
                    return IsInZone(enemy, candidates) || (candidates.IncludeEngaged && IsEngaged(self, enemy));
            }
        }

        private static bool IsInZone(BattleUnit enemy, in Candidates candidates)
        {
            return (candidates.Kind != CandidateKind.Zone || (enemy.Position - candidates.Center).magnitude <= candidates.Radius) &&
                   candidates.Mission.Contains(enemy.Position);
        }

        private int CountCandidates(BattleUnit self, IReadOnlyList<BattleUnit> units, in Candidates candidates)
        {
            int count = 0;
            for (int i = 0; i < units.Count; i++)
            {
                if (IsCandidate(self, units[i], candidates))
                    count++;
            }

            return count;
        }

        private static bool HasEnemy(BattleUnit self, IReadOnlyList<BattleUnit> units)
        {
            for (int i = 0; i < units.Count; i++)
            {
                if (self.CanTarget(units[i]))
                    return true;
            }

            return false;
        }

        private JudgementDecision Stay(StayMode stay, IntentReason reason, int wardId, bool guardFront)
        {
            return new JudgementDecision(JudgementAction.Stay, BattleUnit.NoId, reason, stay, wardId, guardFront);
        }

        // 팀이 맞붙었나(판단 명세 2-10 ③): 살아 있는 팀원 누구든 살아 있는 적과 맞붙음.
        private bool IsTeamInContact(BattleTeam team, IReadOnlyList<BattleUnit> units)
        {
            for (int i = 0; i < units.Count; i++)
            {
                var ally = units[i];
                if (ally.Team != team || ally.IsDown)
                    continue;

                for (int j = 0; j < units.Count; j++)
                {
                    var enemy = units[j];
                    if (enemy.Team != team && !enemy.IsDown && IsEngaged(ally, enemy))
                        return true;
                }
            }

            return false;
        }

        // 이웃 돕기(판단 명세 2-10 ④): 팀이 맞붙었을 때 칸 둘레 HelpRadius 안에서 «나 아닌 우리 편»과 맞붙은 적 가운데 칸에 가장 가까운 하나(동점 = 번호가 작은 쪽).
        private int HelpTargetOf(BattleUnit self, IReadOnlyList<BattleUnit> units, Vector2 slot)
        {
            if (!IsTeamInContact(self.Team, units))
                return BattleUnit.NoId;

            int bestId = BattleUnit.NoId;
            float bestDistance = float.PositiveInfinity;
            float radius = _rules.Zones.HelpRadius;
            for (int i = 0; i < units.Count; i++)
            {
                var enemy = units[i];
                if (!self.CanTarget(enemy))
                    continue;

                float distance = (enemy.Position - slot).magnitude;
                if (distance > radius || distance >= bestDistance || !IsEngagedWithTeammate(self, enemy, units))
                    continue;

                bestDistance = distance;
                bestId = enemy.Id;
            }

            return bestId;
        }

        private bool IsEngagedWithTeammate(BattleUnit self, BattleUnit enemy, IReadOnlyList<BattleUnit> units)
        {
            for (int i = 0; i < units.Count; i++)
            {
                var ally = units[i];
                if (ally != self && ally.Team == self.Team && !ally.IsDown && IsEngaged(ally, enemy))
                    return true;
            }

            return false;
        }

        // 가장 앞 아군(후방 유지가 뒤에 설 기준): 적 쪽으로 가장 나간 살아 있는 아군.
        // 후방 유지 아군 · 틱 시작 때 물러서던 아군은 뺀다(둘이 서로의 뒤로 물러나는 고리가 없게 — 의도가 아니라 성향으로 가려 등록 순서에 기대지 않는다 ⚑).
        private static BattleUnit FrontAllyOf(BattleUnit self, IReadOnlyList<BattleUnit> units, int now)
        {
            float direction = TeamDirection(self);
            BattleUnit best = null;
            float bestAdvance = float.NegativeInfinity;
            for (int i = 0; i < units.Count; i++)
            {
                var ally = units[i];
                if (ally == self || ally.Team != self.Team || ally.IsDown || ally.Disposition == BattleDisposition.Rearguard ||
                    ally.WasRetreatingAtTickStart(now))
                    continue;

                float advance = ally.Position.x * direction;
                if (advance > bestAdvance)
                {
                    bestAdvance = advance;
                    best = ally;
                }
            }

            return best;
        }

        // 곁(보호 우선): 지킬 아군에서 «그 아군에게 가장 가까운 적» 쪽으로 GuardDistance. 적이 없거나 겹쳐 있으면 아군 자리.
        private Vector2 GuardPoint(BattleUnit self, BattleUnit ward, IReadOnlyList<BattleUnit> units)
        {
            BattleUnit nearest = null;
            float nearestDistance = float.PositiveInfinity;
            for (int i = 0; i < units.Count; i++)
            {
                var enemy = units[i];
                if (!self.CanTarget(enemy))
                    continue;

                float distance = (enemy.Position - ward.Position).magnitude;
                if (distance < nearestDistance)
                {
                    nearestDistance = distance;
                    nearest = enemy;
                }
            }

            if (nearest == null || nearestDistance < MinDirectionLength)
                return ward.Position;

            return ward.Position + (nearest.Position - ward.Position) * (_rules.Zones.GuardDistance / nearestDistance);
        }

        // 약한 아군 = HP 비가 가장 낮은 살아 있는 아군(자기 제외 · 동점 = 번호가 작은 쪽). 방침이 그렇게 정하면(방어형) 원거리 아군은 HP 비를 낮춰 잰다.
        private BattleUnit WeakAllyOf(BattleUnit self, IReadOnlyList<BattleUnit> units)
        {
            bool isRangedWeaker = _rules.Policy.EffectOf(self.Policy).RangedAllyIsWeaker;
            BattleUnit weakAlly = null;
            float weakRatio = float.PositiveInfinity;
            for (int i = 0; i < units.Count; i++)
            {
                var other = units[i];
                if (other == self || other.Team != self.Team || other.IsDown)
                    continue;

                float ratio = (float)other.Hp / other.MaxHp;
                if (isRangedWeaker && other.AttackRange >= _rules.Kite.RangedMinRange)
                    ratio *= RangedAllyHpScale;

                if (ratio < weakRatio)
                {
                    weakRatio = ratio;
                    weakAlly = other;
                }
            }

            return weakAlly;
        }

        // 자기 진영에서 상대 진영 쪽(아군 = 왼쪽에서 오른쪽 +1 · 적 = −1).
        private static float TeamDirection(BattleUnit unit)
        {
            return unit.Team == BattleTeam.Ally ? 1f : -1f;
        }

        // 후보 가운데 가장 가까운 것이 아니면, 그보다 가중값이 가장 크게 앞선 축(거리 · 유지 제외)의 이유.
        private IntentReason ReasonOf(BattleUnit self, BattleUnit picked, BattleUnit nearest, IReadOnlyList<BattleUnit> units, in Context context, int now)
        {
            if (picked == nearest || nearest == null)
                return IntentReason.Nearest;

            FillAxes(self, picked, units, context, now, _axes);
            FillAxes(self, nearest, units, context, now, _nearestAxes);

            var disposition = self.Disposition;
            var bestAxis = JudgementAxis.Dist;
            float bestLead = 0f;
            for (int a = 0; a < JudgementRules.AxisCount; a++)
            {
                var axis = (JudgementAxis)a;
                if (axis == JudgementAxis.Dist || axis == JudgementAxis.Keep)
                    continue;

                float lead = _rules.Weight(disposition, axis, self.Policy, self.Mission) * (_axes[a] - _nearestAxes[a]);
                if (lead > bestLead)
                {
                    bestLead = lead;
                    bestAxis = axis;
                }
            }

            // 사격조율관이 이끈 표적은 축이 아니지만 같은 눈금(가중)으로 견준다.
            if (picked.Id == context.FocusTargetId && _rules.Missions.FocusWeight > bestLead)
                return IntentReason.Together;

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
                case JudgementAxis.AllyTarget: return IntentReason.Together;
                default: return IntentReason.Nearest;
            }
        }

        // 판단 하나의 공통 값(1단계 인지): 적 무리의 x 범위 · 가장 큰 최대 HP · 약한 아군 — 후보의 폭과 상관없이 살아 있는 적 전부로 잰다.
        private readonly struct Context
        {
            public readonly float MinX;
            public readonly float MaxX;
            public readonly int MaxStrength;
            public readonly BattleUnit WeakAlly;
            /// <summary>가까운 사격조율관이 틱 시작 때 겨누던 적(없으면 NoId).</summary>
            public readonly int FocusTargetId;

            public Context(float minX, float maxX, int maxStrength, BattleUnit weakAlly, int focusTargetId)
            {
                FocusTargetId = focusTargetId;
                MinX = minX;
                MaxX = maxX;
                MaxStrength = maxStrength;
                WeakAlly = weakAlly;
            }
        }

        private bool FindContext(BattleUnit self, IReadOnlyList<BattleUnit> units, out Context context)
        {
            float minX = float.PositiveInfinity;
            float maxX = float.NegativeInfinity;
            int maxStrength = 0;
            bool hasEnemy = false;

            for (int i = 0; i < units.Count; i++)
            {
                var other = units[i];
                if (!self.CanTarget(other))
                    continue;

                hasEnemy = true;
                minX = Mathf.Min(minX, other.Position.x);
                maxX = Mathf.Max(maxX, other.Position.x);
                maxStrength = Mathf.Max(maxStrength, other.MaxHp);
            }

            context = new Context(minX, maxX, maxStrength, WeakAllyOf(self, units), FocusTargetOf(self, units));
            return hasEnemy;
        }

        // 나를 이끄는 사격조율관(범위 안의 살아 있는 아군 가운데 가장 가까운 하나 · 동점 = 번호가 작은 쪽)이 틱 시작 때 겨누던 적. 조율관끼리는 이끌지 않는다.
        private int FocusTargetOf(BattleUnit self, IReadOnlyList<BattleUnit> units)
        {
            var missions = _rules.Missions;
            if (missions.FocusWeight <= 0f || self.Mission == BattleMission.FireCoordinator)
                return BattleUnit.NoId;

            int targetId = BattleUnit.NoId;
            float bestDistance = float.PositiveInfinity;
            for (int i = 0; i < units.Count; i++)
            {
                var ally = units[i];
                if (ally == self || ally.Team != self.Team || ally.IsDown || ally.Mission != BattleMission.FireCoordinator)
                    continue;

                float distance = (ally.Position - self.Position).magnitude;
                if (distance > missions.FocusRadius || distance >= bestDistance)
                    continue;

                bestDistance = distance;
                targetId = ally.TargetIdAtTickStart;
            }

            return targetId;
        }

        // 아군 위협: 약한 아군에 가까울수록 크다. 방침이 그렇게 정하면(방어형) 지금 그 아군을 겨누고 공격이 닿는 적은 멀어도 1.
        private float AllyThreatOf(BattleUnit self, BattleUnit enemy, BattleUnit weakAlly)
        {
            float distance = (enemy.Position - weakAlly.Position).magnitude;
            bool isHittingWeakAlly = enemy.TargetIdAtTickStart == weakAlly.Id && distance <= enemy.AttackRange + _rules.EngagedSlack;
            if (isHittingWeakAlly && _rules.Policy.EffectOf(self.Policy).AttackerIsTopThreat)
                return 1f;

            return Mathf.Clamp01(1f - distance / _rules.NormalizeRadius);
        }

        private void FillAxes(BattleUnit self, BattleUnit target, IReadOnlyList<BattleUnit> units, in Context context, int now, float[] axes)
        {
            float radius = _rules.NormalizeRadius;
            float distance = (target.Position - self.Position).magnitude;

            int clustered = CountAround(self, target, units);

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
                ? AllyThreatOf(self, target, context.WeakAlly)
                : 0f;
            axes[(int)JudgementAxis.Strength] = context.MaxStrength > 0 ? Mathf.Clamp01((float)target.MaxHp / context.MaxStrength) : 0f;
            axes[(int)JudgementAxis.Fleeing] = target.WasRetreatingAtTickStart(now) ? 1f : 0f;
            axes[(int)JudgementAxis.Ranged] = 0f;
            axes[(int)JudgementAxis.AllyTarget] = IsTargetedByTeammate(self, target, units) ? 1f : 0f;
        }

        // 함께 치기: 틱 시작 때의 표적만 본다(이 틱에 고른 것을 보면 결과가 등록 순서에 기댄다).
        private static bool IsTargetedByTeammate(BattleUnit self, BattleUnit enemy, IReadOnlyList<BattleUnit> units)
        {
            for (int i = 0; i < units.Count; i++)
            {
                var ally = units[i];
                if (ally != self && ally.Team == self.Team && !ally.IsDown && ally.TargetIdAtTickStart == enemy.Id)
                    return true;
            }

            return false;
        }
    }
}

using System.Collections.Generic;
using UnityEngine;

namespace Battles.Simulation
{
    /// <summary>성향 하나가 축 하나에 거는 기울임(판단 명세 3-5): 가중 = max(0, 기본 가중 × Multiply + Add).</summary>
    public readonly struct DispositionTilt
    {
        public BattleDisposition Disposition { get; }
        public JudgementAxis Axis { get; }
        public float Multiply { get; }
        public float Add { get; }

        public DispositionTilt(BattleDisposition disposition, JudgementAxis axis, float multiply, float add)
        {
            Disposition = disposition;
            Axis = axis;
            Multiply = multiply;
            Add = add;
        }
    }

    /// <summary>
    /// 물러섬 규칙(판단 명세 2-6 · ⚑ 임시값). 거리는 유니티 단위, 시간은 초.
    /// 🔵 누구나 물러선다(후퇴 거부만 버틴다) — 기본 문턱 ⚑ 0.15. 성향 칸이 빈 유닛은 판단 6단계를 쓰지 않아 물러서지 않는다 ⚑.
    /// </summary>
    public readonly struct RetreatRules
    {
        /// <summary>기본 문턱(최대 HP 에 대한 비) — HP 가 이보다 낮으면 물러선다. 성향의 문턱이 있으면 그 값.</summary>
        public float BaseHpRatio { get; }
        /// <summary>이 거리 안에 적이 있거나 맞붙은 적이 있어야 물러선다(위협이 없으면 물러서지 않는다).</summary>
        public float TriggerDistance { get; }
        /// <summary>한 번 물러서는 시간.</summary>
        public float DurationSec { get; }
        /// <summary>물러섬이 끝난 뒤 다시 물러설 수 있기까지.</summary>
        public float CooldownSec { get; }
        /// <summary>자기 진영 쪽으로 물러설 거리(아군 = 왼쪽 · 적 = 오른쪽).</summary>
        public float Distance { get; }
        /// <summary>살아 있는 아군 무리가 있으면 그 무리 가운데보다 적어도 이만큼 뒤에 선다(아군이 적과 나 사이에 오게).</summary>
        public float BehindAllies { get; }

        public RetreatRules(float baseHpRatio, float triggerDistance, float durationSec, float cooldownSec, float distance, float behindAllies)
        {
            BaseHpRatio = baseHpRatio;
            TriggerDistance = triggerDistance;
            DurationSec = durationSec;
            CooldownSec = cooldownSec;
            Distance = distance;
            BehindAllies = behindAllies;
        }

        /// <summary>
        /// ⚑ 통의 값(문턱 0.15 🔵 · 위협 1.5 · 2초 · 쿨 6초 · 3.0 · 뒤 2.0)을 몸 반경 비(유니티 0.8 ÷ 통 0.45 ≈ 1.78)로 늘린 거리.
        /// 깨지는 조건: 유니티의 몸 · 사거리 눈금이 바뀌면 거리 셋을 다시 잰다.
        /// </summary>
        public static RetreatRules Default => new RetreatRules(0.15f, 2.7f, 2f, 6f, 5.3f, 3.5f);
    }

    /// <summary>
    /// 성향의 구역 · 진형 규칙(판단 명세 2-10 · 2-11 · 성향 표 · ⚑ 임시값). 거리는 유니티 단위.
    /// </summary>
    public readonly struct ZoneRules
    {
        /// <summary>라인 고수: 진형 안의 내 칸 둘레 이 반경 안의 적(과 맞붙은 적)만 친다.</summary>
        public float HoldRadius { get; }
        /// <summary>보호 우선: 지킬 아군 둘레 이 반경 안에 적이 있으면 «위협» — 곁으로 돌아온다.</summary>
        public float GuardThreatRadius { get; }
        /// <summary>보호 우선: 위협 반경 + 이 값 안에 적이 하나도 없어야 앞줄로 나간다(떨림 막이).</summary>
        public float GuardHysteresis { get; }
        /// <summary>보호 우선(곁): 지킬 아군에서 그에게 가장 가까운 적 쪽으로 이만큼 막아선다.</summary>
        public float GuardDistance { get; }
        /// <summary>후방 유지: 자기 둘레 이 반경 안의 적(과 맞붙은 적)만 친다.</summary>
        public float RearEngageRadius { get; }
        /// <summary>후방 유지: 가장 앞 아군보다 이만큼 자기 진영 쪽에 선다.</summary>
        public float RearDistance { get; }
        /// <summary>진형: 팀이 아무와도 맞붙지 않았으면 칸을 적 가운데 쪽으로 이만큼 더 내민다(상대를 기다리지 않는다 🔵).</summary>
        public float AdvanceStep { get; }
        /// <summary>이웃 돕기: 라인 고수의 구역이 비었을 때 칸 둘레 이 반경 안에서 우리 편과 맞붙은 적 하나를 친다.</summary>
        public float HelpRadius { get; }
        /// <summary>갈 곳(칸 · 곁 · 뒤)에 이만큼 가까우면 닿은 것으로 보고 선다.</summary>
        public float ArriveDistance { get; }

        public ZoneRules(float holdRadius, float guardThreatRadius, float guardHysteresis, float guardDistance,
            float rearEngageRadius, float rearDistance, float advanceStep, float helpRadius, float arriveDistance)
        {
            HoldRadius = holdRadius;
            GuardThreatRadius = guardThreatRadius;
            GuardHysteresis = guardHysteresis;
            GuardDistance = guardDistance;
            RearEngageRadius = rearEngageRadius;
            RearDistance = rearDistance;
            AdvanceStep = advanceStep;
            HelpRadius = helpRadius;
            ArriveDistance = arriveDistance;
        }

        /// <summary>
        /// ⚑ 통의 값(라인 고수 2.0 · 보호 우선 위협 2.5 · 떨림 막이 1.0 · 막아섬 1.5 · 후방 유지 2.5 · 뒤 1.5 · 나아감 0.5 · 돕기 4.0 · 닿음 0.3)을
        /// 몸 반경 비 1.78 로 늘린 값. 깨지는 조건: 유니티의 몸 · 사거리 눈금이 바뀌면 다시 잰다.
        /// </summary>
        public static ZoneRules Default => new ZoneRules(3.5f, 4.5f, 1.8f, 2.7f, 4.5f, 2.7f, 0.9f, 7.1f, 0.5f);
    }

    /// <summary>
    /// 판단 6단계(1~3단계 — 후보 · 점수 · 물러섬)의 규칙. 성향 칸이 있는 유닛만 쓴다. 만든 뒤 바뀌지 않는다(시뮬이 판단 차례마다 읽기만 한다).
    /// 표적 점수 = 100 × Σ(w·x) ÷ Σw · w = max(0, 기본 w × 성향 곱 + 성향 더함 + 임무 더함 + 방침 더함)(판단 명세 3-2 · 3-5). 외침의 곱은 아직 없다.
    /// 잘못된 값(음수 · NaN · 무한대)은 안전한 값으로 고쳐 쓴다.
    /// </summary>
    public sealed class JudgementRules
    {
        public const int AxisCount = 10;
        public const int DispositionCount = 11;
        public const int PolicyCount = 4;
        public const int MissionCount = 7;

        private const float MinRadius = 0.01f;

        // [줄 × AxisCount + 축] 마지막 가중 · [줄] 가중 합계 · [줄] 물러섬 문턱 천분율(0 = 물러서지 않음) · [방침] 구역 반경에 더하는 값.
        // 줄 = (임무 × PolicyCount + 방침) × DispositionCount + 성향(임무 · 방침 없음이 0 이라 앞의 DispositionCount 줄 = 둘 다 없는 값). 물러섬 문턱은 임무와 상관없다.
        private readonly float[] _weights = new float[MissionCount * PolicyCount * DispositionCount * AxisCount];
        private readonly float[] _weightSums = new float[MissionCount * PolicyCount * DispositionCount];
        private readonly int[] _retreatPermille = new int[PolicyCount * DispositionCount];
        private readonly float[] _radiusAdds = new float[PolicyCount];

        /// <summary>거리 · 아군 위협 축을 0~1 로 펴는 반경.</summary>
        public float NormalizeRadius { get; }
        /// <summary>표적 바꾸기 여유(점) — 새 1순위가 지금 표적보다 이만큼 넘게 높아야 바꾼다.</summary>
        public float SwitchMargin { get; }
        /// <summary>뭉침 축: 표적 둘레 이 반경 안의 적 수(자기 포함)를 센다.</summary>
        public float ClusterRadius { get; }
        /// <summary>뭉침 축: 이 수면 1.</summary>
        public int ClusterMax { get; }
        /// <summary>깊이 축: 적 무리의 x 폭이 이보다 좁으면 이 값으로 나눈다(적이 한 줄이면 깊이가 0/0 이 되지 않게).</summary>
        public float DepthMinSpan { get; }
        /// <summary>맞붙음 = 거리 ≤ 두 사거리 가운데 긴 것 + 이 값(유니티 사거리는 두 유닛 위치 사이 거리라 몸 반경을 더하지 않는다).</summary>
        public float EngagedSlack { get; }
        public RetreatRules Retreat { get; }
        public ZoneRules Zones { get; }
        /// <summary>거리 두기(원거리 유닛 — 성향이 없어도 쓴다).</summary>
        public KiteRules Kite { get; }
        /// <summary>액티브 스킬(판 전체 규칙 — 성향이 없어도 쓴다).</summary>
        public ActiveSkillRules ActiveSkill { get; }
        /// <summary>궁극기(판 전체 규칙 — 성향이 없어도 쓴다).</summary>
        public UltimateRules Ultimate { get; }
        /// <summary>호응(짝은 BattleSimulation.AddBond).</summary>
        public ComboRules Combo { get; }
        /// <summary>팀 방침(방침 없음 = 더하는 것 없음).</summary>
        public TeamPolicyRules Policy { get; }
        /// <summary>대담성(적이 몰린 곳 피하기).</summary>
        public BoldnessRules Boldness { get; }
        /// <summary>임무(임무 없음 = 더하는 것 없음).</summary>
        public MissionRules Missions { get; }
        /// <summary>궁극기 예고에서 비켜서기(주지 않으면 꺼짐 — 성향이 없어도 쓴다).</summary>
        public UltimateDodgeRules UltimateDodge { get; }
        /// <summary>기본 물러섬 문턱 천분율 — 승부욕이 거는 몫.</summary>
        public int BaseRetreatPermille { get; }

        /// <param name="scoreRules">기본 셋(거리 · 잃은 HP · 유지)의 가중 · 정규화 반경 · 여유 — 성향 없는 유닛의 표적 점수와 같은 값.</param>
        /// <param name="tilts">성향 기울임 줄(없는 줄 = 곱 1 · 더함 0). 같은 성향 · 축이 둘이면 뒤의 것.</param>
        /// <param name="retreatHpByDisposition">성향마다 물러섬 문턱(없는 성향 = 기본 문턱). 0 이하 = 물러서지 않음(후퇴 거부).</param>
        public JudgementRules(TargetScoreRules scoreRules, float clusterRadius, int clusterMax, float depthMinSpan, float engagedSlack,
            RetreatRules retreat, IReadOnlyList<DispositionTilt> tilts, IReadOnlyList<KeyValuePair<BattleDisposition, float>> retreatHpByDisposition,
            ZoneRules zones, KiteRules? kite = null, ActiveSkillRules? activeSkill = null,
            UltimateRules? ultimate = null, ComboRules? combo = null, TeamPolicyRules? policy = null,
            BoldnessRules? boldness = null, MissionRules? missions = null, UltimateDodgeRules? ultimateDodge = null)
        {
            NormalizeRadius = Mathf.Max(MinRadius, FiniteNonNegative(scoreRules.NormalizeRadius));
            SwitchMargin = FiniteNonNegative(scoreRules.SwitchMargin);
            ClusterRadius = FiniteNonNegative(clusterRadius);
            ClusterMax = Mathf.Max(1, clusterMax);
            DepthMinSpan = Mathf.Max(MinRadius, FiniteNonNegative(depthMinSpan));
            EngagedSlack = FiniteNonNegative(engagedSlack);
            Retreat = retreat;
            Zones = new ZoneRules(FiniteNonNegative(zones.HoldRadius), FiniteNonNegative(zones.GuardThreatRadius),
                FiniteNonNegative(zones.GuardHysteresis), FiniteNonNegative(zones.GuardDistance), FiniteNonNegative(zones.RearEngageRadius),
                FiniteNonNegative(zones.RearDistance), FiniteNonNegative(zones.AdvanceStep), FiniteNonNegative(zones.HelpRadius),
                Mathf.Max(MinRadius, FiniteNonNegative(zones.ArriveDistance)));
            Kite = kite ?? KiteRules.Default;
            ActiveSkill = activeSkill ?? ActiveSkillRules.Default;
            Ultimate = ultimate ?? UltimateRules.Default;
            Combo = combo ?? ComboRules.Default;
            Policy = policy ?? TeamPolicyRules.Default;
            Boldness = boldness ?? BoldnessRules.Default;
            Missions = missions ?? MissionRules.Default;
            UltimateDodge = ultimateDodge ?? UltimateDodgeRules.Off;

            var baseWeights = new float[AxisCount];
            baseWeights[(int)JudgementAxis.Dist] = FiniteNonNegative(scoreRules.DistanceWeight);
            baseWeights[(int)JudgementAxis.HpLack] = FiniteNonNegative(scoreRules.HpLackWeight);
            baseWeights[(int)JudgementAxis.Keep] = FiniteNonNegative(scoreRules.KeepWeight);

            var multiply = new float[DispositionCount * AxisCount];
            var add = new float[DispositionCount * AxisCount];
            for (int i = 0; i < multiply.Length; i++)
                multiply[i] = 1f;

            if (tilts != null)
            {
                for (int i = 0; i < tilts.Count; i++)
                {
                    var tilt = tilts[i];
                    if (!IsValid(tilt.Disposition) || (uint)tilt.Axis >= AxisCount)
                        continue;

                    int index = (int)tilt.Disposition * AxisCount + (int)tilt.Axis;
                    multiply[index] = FiniteOr(tilt.Multiply, 1f);
                    add[index] = FiniteOr(tilt.Add, 0f);
                }
            }

            BaseRetreatPermille = ToPermille(retreat.BaseHpRatio);
            for (int d = 0; d < DispositionCount; d++)
                _retreatPermille[d] = BaseRetreatPermille;

            if (retreatHpByDisposition != null)
            {
                for (int i = 0; i < retreatHpByDisposition.Count; i++)
                {
                    var pair = retreatHpByDisposition[i];
                    if (IsValid(pair.Key))
                        _retreatPermille[(int)pair.Key] = ToPermille(pair.Value);
                }
            }

            for (int p = 0; p < PolicyCount; p++)
                FillPolicy((TeamPolicy)p, baseWeights, multiply, add);
        }

        // 방침 하나의 줄들(임무 · 성향마다): 가중 = max(0, 기본 × 성향 곱 + 성향 더함 + 임무 더함 + 방침 더함) · 물러섬 문턱 = 방침 없는 문턱 + 방침 더함.
        private void FillPolicy(TeamPolicy policy, float[] baseWeights, float[] multiply, float[] add)
        {
            var effect = Policy.EffectOf(policy);
            _radiusAdds[(int)policy] = FiniteOr(effect.RadiusAdd, 0f);

            var policyAdd = new float[AxisCount];
            for (int i = 0; i < effect.WeightAdds.Count; i++)
            {
                var pair = effect.WeightAdds[i];
                if ((uint)pair.Key < AxisCount)
                    policyAdd[(int)pair.Key] = FiniteOr(pair.Value, 0f);
            }

            for (int m = 0; m < MissionCount; m++)
                FillWeights((BattleMission)m, policy, baseWeights, multiply, add, policyAdd);

            if (policy == TeamPolicy.None)
                return;

            int retreatAdd = Mathf.RoundToInt(Mathf.Clamp(FiniteOr(effect.RetreatHpAdd, 0f), -1f, 1f) * 1000f);
            for (int d = 0; d < DispositionCount; d++)
            {
                // 물러서지 않는 성향(문턱 0 — 후퇴 거부)은 방침과 상관없이 버틴다. 성향이 빈 유닛도 방침이 있다고 물러서기 시작하지 않는다 ⚑.
                int own = _retreatPermille[d];
                bool neverRetreats = own <= 0 || d == (int)BattleDisposition.None;
                _retreatPermille[RowOf((BattleDisposition)d, policy)] = neverRetreats ? 0 : Mathf.Clamp(own + retreatAdd, 0, 1000);
            }
        }

        private void FillWeights(BattleMission mission, TeamPolicy policy, float[] baseWeights, float[] multiply, float[] add, float[] policyAdd)
        {
            var effect = Missions.EffectOf(mission);
            for (int d = 0; d < DispositionCount; d++)
            {
                int row = RowOf((BattleDisposition)d, policy, mission);
                float sum = 0f;
                for (int a = 0; a < AxisCount; a++)
                {
                    int index = d * AxisCount + a;
                    float weight = baseWeights[a] * multiply[index] + add[index] + policyAdd[a];
                    if (a == (int)JudgementAxis.AllyThreat)
                        weight += effect.AllyThreatAdd;

                    weight = weight > 0f ? weight : 0f;
                    _weights[row * AxisCount + a] = weight;
                    sum += weight;
                }

                _weightSums[row] = sum;
            }
        }

        /// <summary>성향(과 팀 방침 · 임무)의 축 가중(0 이상).</summary>
        public float Weight(BattleDisposition disposition, JudgementAxis axis, TeamPolicy policy = TeamPolicy.None,
            BattleMission mission = BattleMission.None)
        {
            return IsValid(disposition) && IsValid(policy) && IsValid(mission) && (uint)axis < AxisCount
                ? _weights[RowOf(disposition, policy, mission) * AxisCount + (int)axis]
                : 0f;
        }

        /// <summary>성향(과 팀 방침 · 임무)의 가중 합계(Σw). 0 이면 점수는 늘 0.</summary>
        public float WeightSum(BattleDisposition disposition, TeamPolicy policy = TeamPolicy.None, BattleMission mission = BattleMission.None)
        {
            return IsValid(disposition) && IsValid(policy) && IsValid(mission) ? _weightSums[RowOf(disposition, policy, mission)] : 0f;
        }

        /// <summary>방침을 얹은 구역 반경(0 아래로는 내려가지 않는다).</summary>
        public float ZoneRadius(float radius, TeamPolicy policy)
        {
            return IsValid(policy) ? Mathf.Max(0f, radius + _radiusAdds[(int)policy]) : radius;
        }

        /// <summary>성향(과 팀 방침)의 물러섬 문턱 천분율(정수로 견준다 — 실수 곱이면 문턱에 딱 걸친 HP 가 최대 HP 에 따라 갈린다). 0 = 물러서지 않음.</summary>
        public int RetreatHpPermille(BattleDisposition disposition, TeamPolicy policy = TeamPolicy.None)
        {
            return IsValid(disposition) && IsValid(policy) ? _retreatPermille[RowOf(disposition, policy)] : 0;
        }

        /// <summary>
        /// 축 값(0~1, AxisCount 칸 · 축 번호 차례)으로 점수(0~100)를 낸다. 시험에서 명세의 손 계산과 견줄 수 있게 따로 둔다.
        /// </summary>
        public float Score(BattleDisposition disposition, IReadOnlyList<float> axisValues, TeamPolicy policy = TeamPolicy.None,
            BattleMission mission = BattleMission.None)
        {
            float sum = WeightSum(disposition, policy, mission);
            if (!(sum > 0f) || axisValues == null)
                return 0f;

            int offset = RowOf(disposition, policy, mission) * AxisCount;
            float weighted = 0f;
            int count = Mathf.Min(AxisCount, axisValues.Count);
            for (int a = 0; a < count; a++)
                weighted += _weights[offset + a] * axisValues[a];

            return 100f * weighted / sum;
        }

        /// <summary>
        /// ⚑ 통(arena.json)의 성향 값: 결투 선호 유지 ×4 · 강함 +1.2 / 보호 우선 거리 ×0.6 · 아군 위협 +1.5 / 후방 유지 원거리 +0.6 /
        /// 전방 돌파 거리 ×0.4 · 깊이 +1.5 / 광역 스킬 선호 뭉침 +1.2 / 후퇴 거부 유지 ×1.5 / 추격 집착 유지 ×1.5 · 잃은 HP +1.5 · 물러섬 +1.5 /
        /// 라인 고수 거리 ×1.2. 스킬 아끼기 · 위험 회피는 표적 기울임이 없다.
        /// </summary>
        public static readonly DispositionTilt[] DefaultTilts =
        {
            new DispositionTilt(BattleDisposition.Duel, JudgementAxis.Keep, 4f, 0f),
            new DispositionTilt(BattleDisposition.Duel, JudgementAxis.Strength, 1f, 1.2f),
            new DispositionTilt(BattleDisposition.Protect, JudgementAxis.Dist, 0.6f, 0f),
            new DispositionTilt(BattleDisposition.Protect, JudgementAxis.AllyThreat, 1f, 1.5f),
            new DispositionTilt(BattleDisposition.Rearguard, JudgementAxis.Ranged, 1f, 0.6f),
            new DispositionTilt(BattleDisposition.Breakthrough, JudgementAxis.Dist, 0.4f, 0f),
            new DispositionTilt(BattleDisposition.Breakthrough, JudgementAxis.Depth, 1f, 1.5f),
            new DispositionTilt(BattleDisposition.Aoe, JudgementAxis.Cluster, 1f, 1.2f),
            new DispositionTilt(BattleDisposition.NoRetreat, JudgementAxis.Keep, 1.5f, 0f),
            new DispositionTilt(BattleDisposition.Pursuit, JudgementAxis.Keep, 1.5f, 0f),
            new DispositionTilt(BattleDisposition.Pursuit, JudgementAxis.HpLack, 1f, 1.5f),
            new DispositionTilt(BattleDisposition.Pursuit, JudgementAxis.Fleeing, 1f, 1.5f),
            new DispositionTilt(BattleDisposition.HoldLine, JudgementAxis.Dist, 1.2f, 0f),
        };

        /// <summary>⚑ 위험 회피 0.35 · 후퇴 거부 0(🔵 물러서지 않음) · 나머지는 기본 문턱.</summary>
        public static readonly KeyValuePair<BattleDisposition, float>[] DefaultRetreatHp =
        {
            new KeyValuePair<BattleDisposition, float>(BattleDisposition.Evasive, 0.35f),
            new KeyValuePair<BattleDisposition, float>(BattleDisposition.NoRetreat, 0f),
        };

        /// <summary>
        /// ⚑ 기본값: 통의 성향 표 · 뭉침 최대 3 · 맞붙음 여유 0.1 · 거리(뭉침 반경 · 깊이 최소 폭)는 통의 2.0 을 몸 반경 비로 늘린 3.5.
        /// </summary>
        public static JudgementRules CreateDefault(TargetScoreRules scoreRules)
        {
            return new JudgementRules(scoreRules, 3.5f, 3, 3.5f, 0.1f, RetreatRules.Default, DefaultTilts, DefaultRetreatHp, ZoneRules.Default);
        }

        private static int RowOf(BattleDisposition disposition, TeamPolicy policy, BattleMission mission = BattleMission.None)
        {
            return ((int)mission * PolicyCount + (int)policy) * DispositionCount + (int)disposition;
        }

        private static bool IsValid(BattleDisposition disposition)
        {
            return (uint)disposition < DispositionCount;
        }

        private static bool IsValid(TeamPolicy policy)
        {
            return (uint)policy < PolicyCount;
        }

        private static bool IsValid(BattleMission mission)
        {
            return (uint)mission < MissionCount;
        }

        // 0~1 비를 천분율로(반올림). NaN · 음수 = 0.
        private static int ToPermille(float ratio)
        {
            return ratio > 0f ? Mathf.RoundToInt(Mathf.Min(ratio, 1f) * 1000f) : 0;
        }

        private static float FiniteOr(float value, float fallback)
        {
            return float.IsNaN(value) || float.IsInfinity(value) ? fallback : value;
        }

        private static float FiniteNonNegative(float value)
        {
            return value > 0f && !float.IsInfinity(value) ? value : 0f;
        }
    }
}

using System.Collections.Generic;

namespace Battles.Simulation
{
    /// <summary>
    /// 팀 방침(🔵 3종 — 설정 3층의 맨 위). 팀 전체의 선택을 조금 기울인다 — 능력치를 바꾸지 않는다.
    /// 기록에 쓰일 수 있으므로 있는 값을 바꾸지 말고 뒤에 더한다.
    /// </summary>
    public enum TeamPolicy
    {
        /// <summary>방침 없음 — 더하는 것이 없다(적 편 · 방침을 쓰지 않는 판). 화면에서 고르는 것은 아래 셋이다.</summary>
        None = 0,
        /// <summary>유연형 — 각자 성향대로 고르되, 동료가 이미 겨눈 적을 함께 친다.</summary>
        Flexible = 1,
        /// <summary>공격형 — 적 뒤쪽을 더 노리고, 넓게 움직이고, 덜 물러선다.</summary>
        Offensive = 2,
        /// <summary>방어형 — 약한 아군을 위협하는 적을 노리고, 좁게 지키고, 일찍 물러선다.</summary>
        Defensive = 3,
    }

    /// <summary>방침 하나가 더하는 것(판단 명세 110~112줄 { w, leashAdd, retreatHpAdd }). 성향의 기울임 위에 얹힌다.</summary>
    public readonly struct TeamPolicyEffect
    {
        private static readonly KeyValuePair<JudgementAxis, float>[] NoWeightAdds = new KeyValuePair<JudgementAxis, float>[0];

        private readonly IReadOnlyList<KeyValuePair<JudgementAxis, float>> _weightAdds;

        /// <summary>축 가중에 더하는 값(같은 축이 둘이면 뒤의 것).</summary>
        public IReadOnlyList<KeyValuePair<JudgementAxis, float>> WeightAdds => _weightAdds ?? NoWeightAdds;
        /// <summary>성향 구역(라인 고수 · 보호 우선의 위협 · 후방 유지)의 반경에 더하는 값(유니티 단위 · 음수 = 좁아짐).</summary>
        public float RadiusAdd { get; }
        /// <summary>물러섬 문턱(최대 HP 에 대한 비)에 더하는 값(음수 = 덜 물러섬). 물러서지 않는 성향(후퇴 거부)은 그대로 버틴다.</summary>
        public float RetreatHpAdd { get; }
        /// <summary>
        /// 참이면 «아군 위협» 축에서 약한 아군을 지금 때리는 적(그를 겨누고 공격이 닿음)을 거리와 상관없이 1 로 친다.
        /// 거리로만 재면 멀리서 쏘는 적이 위협에서 빠진다.
        /// </summary>
        public bool AttackerIsTopThreat { get; }
        /// <summary>참이면 약한 아군을 고를 때 원거리 아군의 HP 비를 낮춰 잰다(판단 명세 1-5) — 비슷하게 다쳤으면 원거리 아군을 지킨다.</summary>
        public bool RangedAllyIsWeaker { get; }

        public TeamPolicyEffect(IReadOnlyList<KeyValuePair<JudgementAxis, float>> weightAdds, float radiusAdd, float retreatHpAdd,
            bool attackerIsTopThreat = false, bool rangedAllyIsWeaker = false)
        {
            _weightAdds = weightAdds;
            RadiusAdd = radiusAdd;
            RetreatHpAdd = retreatHpAdd;
            AttackerIsTopThreat = attackerIsTopThreat;
            RangedAllyIsWeaker = rangedAllyIsWeaker;
        }
    }

    /// <summary>방침 규칙(⚑ 임시값). 방침 없음(None)은 늘 «더하는 것 없음»이라 칸이 없다.</summary>
    public readonly struct TeamPolicyRules
    {
        /// <summary>바꾼 뒤 다시 바꿀 수 있기까지(초 · 🔵 5~8초).</summary>
        public float CooldownSec { get; }
        public TeamPolicyEffect Flexible { get; }
        public TeamPolicyEffect Offensive { get; }
        public TeamPolicyEffect Defensive { get; }

        public TeamPolicyRules(float cooldownSec, TeamPolicyEffect flexible, TeamPolicyEffect offensive, TeamPolicyEffect defensive)
        {
            CooldownSec = cooldownSec;
            Flexible = flexible;
            Offensive = offensive;
            Defensive = defensive;
        }

        public TeamPolicyEffect EffectOf(TeamPolicy policy)
        {
            switch (policy)
            {
                case TeamPolicy.Flexible: return Flexible;
                case TeamPolicy.Offensive: return Offensive;
                case TeamPolicy.Defensive: return Defensive;
                default: return default;
            }
        }

        /// <summary>
        /// ⚑ 쿨 6초 · 유연형 함께 치기 +0.4 · 공격형 깊이 +0.8 · 반경 +1.3 · 물러섬 −0.05 · 방어형 아군 위협 +0.4 / 통의 값: 공격형 깊이 +0.1 · 반경 +1.5 · 물러섬 −0.1 · 방어형 아군 위협 +0.6 · 반경 −1.0 · 물러섬 +0.1.
        /// 유연형 함께 치기는 통에 없는 값(유연형에 제 몫의 이득 — 축을 새로 둔 것은 ⚑ 확인 전). 둘이 같은 적을 치는 시간 38 → 62% · 첫 처치 8.1 → 6.7초 ·
        /// 기본 편성 승률 57 → 79%(방어형 79%). 무작위 편성 평균은 그대로(65%). 적에게도 주면 공격형이 61 → 49% 로 떨어져 우리 편 방침에만 둔다.
        /// 공격형 깊이는 통의 0.1 로는 바꿔도 표적이 거의 안 바뀌어 올렸다(전환 뒤 1초 안에 표적을 바꾼 기사 120명 중 0.1 = 2명 · 0.5 = 3명 · 0.8 = 37명).
        /// 공격형 반경 · 물러섬은 통의 값(유니티 +2.7 · −0.1)의 절반 — 그대로면 무작위 편성 60개 가운데 33개에서 혼자 으뜸이었다(절반 = 26 · 유연형 27).
        /// 방어형은 약한 아군을 지금 때리는 적을 가장 큰 위협으로 친다 — 거리로만 재면 우리 원거리 유닛이 적 원거리 유닛을 놔두어 기본 편성에서 200판 중 42승(유연형 109승)이었다.
        /// 방어형은 원거리 아군을 더 약하게 친다 — 빼면 무작위 편성 60개 평균이 유연형보다 12점 낮았다. 넣고 아군 위협을 통의 0.6 으로 두면 반대로 앞서 0.4 로 낮췄다(으뜸인 편성 수 유연 19 · 방어 22 · 공격 19).
        /// 방어형 반경은 몸 반경 비 1.78 로 늘린 값. 깨지는 조건: 유니티의 몸 · 사거리 눈금이 바뀌면 다시 잰다.
        /// </summary>
        public static TeamPolicyRules Default => new TeamPolicyRules(6f,
            new TeamPolicyEffect(new[] { new KeyValuePair<JudgementAxis, float>(JudgementAxis.AllyTarget, 0.4f) }, 0f, 0f),
            new TeamPolicyEffect(new[] { new KeyValuePair<JudgementAxis, float>(JudgementAxis.Depth, 0.8f) }, 1.3f, -0.05f),
            new TeamPolicyEffect(new[] { new KeyValuePair<JudgementAxis, float>(JudgementAxis.AllyThreat, 0.4f) }, -1.8f, 0.1f, true, true));
    }
}

namespace Battles.Simulation
{
    /// <summary>
    /// 표적 점수 규칙(⚑ 임시값 — 판단 명세 ④ rules.axes · margin). 유니티 속성을 붙이지 않는 순수 값이다.
    /// 인스펙터 값은 Battles.BattleRulesSettings(GameManager 프리팹)에서 온다. 잘못된 값은 TargetScoreSelector 가 안전한 값으로 고쳐 쓴다.
    /// </summary>
    public readonly struct TargetScoreRules
    {
        /// <summary>거리 축을 0~1 로 펴는 반경(유니티 단위). 거리 축 = 1 − 거리 ÷ 이 값(0 아래는 0). 명세는 «경기장 대각선» — 유니티엔 경기장이 없어 ⚑ 20.</summary>
        public float NormalizeRadius { get; }
        /// <summary>거리 축 가중(⚑ 1.0) — 가까울수록 높다.</summary>
        public float DistanceWeight { get; }
        /// <summary>잃은 HP 축 가중(⚑ 0.3) — 1 − HP ÷ 최대 HP.</summary>
        public float HpLackWeight { get; }
        /// <summary>지금 표적 유지 축 가중(⚑ 0.2) — 지금 겨누는 표적이면 1.</summary>
        public float KeepWeight { get; }
        /// <summary>표적 바꾸기 여유(⚑ 5점) — 새 1순위가 지금 표적보다 이만큼 넘게 높아야 바꾼다(명세 3-6).</summary>
        public float SwitchMargin { get; }

        /// <summary>판단 명세 ⑥ 임시값 표의 값(반경은 명세 시험 경기장 16 × 12 의 대각선 20).</summary>
        public static TargetScoreRules Default => new TargetScoreRules(20f, 1f, 0.3f, 0.2f, 5f);

        public TargetScoreRules(float normalizeRadius, float distanceWeight, float hpLackWeight, float keepWeight, float switchMargin)
        {
            NormalizeRadius = normalizeRadius;
            DistanceWeight = distanceWeight;
            HpLackWeight = hpLackWeight;
            KeepWeight = keepWeight;
            SwitchMargin = switchMargin;
        }
    }
}

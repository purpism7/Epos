namespace Battles.Simulation
{
    /// <summary>호응 동작(스킬 · 연계 한 장 3절 🔵).</summary>
    public enum ComboAction
    {
        /// <summary>따라 찍기: 같은 조준점을 원 궁극기의 FollowShare 배로 친다(타격형 궁극기의 범용 호응).</summary>
        Follow = 0,
        /// <summary>넓히기: 원 궁극기의 범위를 WidenShare 배로(피해 그대로 — 호응 기사의 타격은 없다). 특화 짝의 한 방향.</summary>
        Widen = 1,
    }

    /// <summary>
    /// 호응(스킬 · 연계 한 장 2 · 3절 🔵): A 가 궁극기를 쓰는 순간, 관계(짝)가 있는 같은 편 B 가 근처에 있고 살아 있고 굳지 않았으면 동시에 호응 동작을 한다.
    /// B 의 궁극기가 아니다 — 비용 · 쿨 0(B 의 상태를 아무것도 바꾸지 않는다). 짝은 BattleSimulation.AddBond 로 넣는다(적은 호응하지 않는다 — 현 단계).
    /// 값은 ⚑(근처 3칸 → 7.5 · 따라 찍기 0.5배 · 넓히기 1.5배 · 호응은 두 명까지 — 통의 값, 거리는 몸 비율 ×2.5). 잘못된 값은 0 으로 고쳐 쓴다.
    /// </summary>
    public readonly struct ComboRules
    {
        public bool Enabled { get; }
        /// <summary>짝에 근처 값이 없으면 이 거리 안(A 의 궁극기 쓰는 틱의 자리에서).</summary>
        public float Near { get; }
        public float FollowShare { get; }
        public float WidenShare { get; }
        public int MaxResponders { get; }

        public ComboRules(bool enabled, float near, float followShare, float widenShare, int maxResponders)
        {
            Enabled = enabled;
            Near = FiniteNonNegative(near);
            FollowShare = FiniteNonNegative(followShare);
            WidenShare = FiniteNonNegative(widenShare);
            MaxResponders = maxResponders < 0 ? 0 : maxResponders;
        }

        public static ComboRules Default => new ComboRules(true, 7.5f, 0.5f, 1.5f, 2);

        public static ComboRules Off => new ComboRules(false, 0f, 0f, 0f, 0);

        private static float FiniteNonNegative(float value)
        {
            return float.IsNaN(value) || float.IsInfinity(value) || value < 0f ? 0f : value;
        }
    }
}

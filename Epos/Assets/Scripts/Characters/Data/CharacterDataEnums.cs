namespace Characters.Data
{
    /// <summary>패시브 기술(전달 한 장 5′절 · ⚑ 키 passive). JSON 에는 none · parry · dash 로 적는다.</summary>
    public enum PassiveSkill
    {
        None,
        /// <summary>패링 — 막기의 고급 기술(방어술 12 아래에서는 습득할 수 없다).</summary>
        Parry,
        /// <summary>대시 — 예고 강공격을 대시로 피한다.</summary>
        Dash,
    }

    /// <summary>부상(⚑ 키 injury). JSON 에는 none · light · heavy · treat 로 적는다.</summary>
    public enum InjuryState
    {
        None,
        Light,
        Heavy,
        Treat,
    }
}

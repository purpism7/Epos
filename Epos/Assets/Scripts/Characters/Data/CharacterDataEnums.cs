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

    /// <summary>
    /// 성향(🔵 10종 — 성향 · 판단 한 장 · ⚑ 키 disposition). JSON 에는 duel · protect · rearguard · breakthrough · evasive · aoe ·
    /// saveSkill · noRetreat · pursuit · holdLine 로 적는다(통의 키 그대로). 비우면 성향 없음(판단 6단계를 쓰지 않는다).
    /// </summary>
    public enum KnightDisposition
    {
        None,
        /// <summary>결투 선호</summary>
        Duel,
        /// <summary>보호 우선</summary>
        Protect,
        /// <summary>후방 유지</summary>
        Rearguard,
        /// <summary>전방 돌파</summary>
        Breakthrough,
        /// <summary>위험 회피</summary>
        Evasive,
        /// <summary>광역 스킬 선호</summary>
        Aoe,
        /// <summary>스킬 아끼기</summary>
        SaveSkill,
        /// <summary>후퇴 거부</summary>
        NoRetreat,
        /// <summary>추격 집착</summary>
        Pursuit,
        /// <summary>라인 고수</summary>
        HoldLine,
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

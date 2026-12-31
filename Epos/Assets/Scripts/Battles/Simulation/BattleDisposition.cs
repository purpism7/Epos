namespace Battles.Simulation
{
    /// <summary>
    /// 성향(🔵 10종 — 성향 · 판단 한 장). 선택만 기울인다 — 능력치를 바꾸지 않는다(🔵 금지선).
    /// None = 성향 칸이 빈 유닛(몬스터 · 아직 정하지 않은 기사) — 판단 6단계를 쓰지 않고 옛 규칙(표적 점수 기본꼴)대로 한다 ⚑(팀 방침이 공격형 · 방어형이면 기본 가중 + 방침으로 고른다).
    /// 기록에 쓰일 수 있으므로 있는 값을 바꾸지 말고 뒤에 더한다.
    /// </summary>
    public enum BattleDisposition
    {
        None = 0,
        /// <summary>결투 선호 — 센 적과 붙고 표적을 오래 잡는다.</summary>
        Duel = 1,
        /// <summary>보호 우선 — 약한 아군을 노리는 적을 친다 · 위협이 없으면 앞줄에서 싸우고 생기면 곁으로 돌아온다(판단 명세 2-11).</summary>
        Protect = 2,
        /// <summary>후방 유지 — 원거리 적을 친다 · 둘레에 적이 없으면 가장 앞 아군 뒤에 선다.</summary>
        Rearguard = 3,
        /// <summary>전방 돌파 — 적 뒷줄로 파고든다.</summary>
        Breakthrough = 4,
        /// <summary>위험 회피 — 일찍 물러선다(문턱 ⚑ 0.35).</summary>
        Evasive = 5,
        /// <summary>광역 스킬 선호 — 뭉친 적을 친다(궁극기 때의 몫은 스킬이 생긴 뒤 ⚑).</summary>
        Aoe = 6,
        /// <summary>스킬 아끼기 — 표적 고르기에는 기울임이 없다(스킬이 생긴 뒤 ⚑).</summary>
        SaveSkill = 7,
        /// <summary>후퇴 거부 — 물러서지 않고 표적을 오래 잡는다.</summary>
        NoRetreat = 8,
        /// <summary>추격 집착 — 다치고 물러서는 적을 쫓는다.</summary>
        Pursuit = 9,
        /// <summary>라인 고수 — 진형 안의 내 칸 둘레만 지킨다(판단 명세 2-10) · 칸 밖의 적은 쫓지 않는다.</summary>
        HoldLine = 10,
    }

    /// <summary>표적 점수의 축(판단 명세 3-2). 값은 모두 0~1. 배열 칸 번호로 쓴다 — 차례를 바꾸지 않는다.</summary>
    public enum JudgementAxis
    {
        /// <summary>가까움 = 1 − 거리 ÷ 정규화 반경.</summary>
        Dist = 0,
        /// <summary>잃은 HP = 1 − HP ÷ 최대 HP.</summary>
        HpLack = 1,
        /// <summary>지금 표적이면 1.</summary>
        Keep = 2,
        /// <summary>뭉침 = 표적 둘레(뭉침 반경)의 적 수(자기 포함) ÷ 뭉침 최대 수.</summary>
        Cluster = 3,
        /// <summary>깊이 = 적 무리 안에서 상대 진영 쪽으로 얼마나 뒤에 있나(x 기준 · 아군 = 왼쪽).</summary>
        Depth = 4,
        /// <summary>아군 위협 = 1 − (가장 약한 아군과의 거리 ÷ 정규화 반경). 방어형 방침이면 지금 그 아군을 때리는 적은 1.</summary>
        AllyThreat = 5,
        /// <summary>강함 = 최대 HP ÷ 살아 있는 적 가운데 가장 큰 최대 HP(다쳐도 안 바뀐다).</summary>
        Strength = 6,
        /// <summary>물러서는 중이면 1.</summary>
        Fleeing = 7,
        /// <summary>원거리 적이 내 사거리 안이면 1 — 유니티 시뮬에는 아직 원거리 유닛이 없어 늘 0 ⚑.</summary>
        Ranged = 8,
        /// <summary>함께 치기 = 살아 있는 다른 아군이 틱 시작 때 겨누고 있던 적이면 1. 유연형 방침만 쓴다 ⚑.</summary>
        AllyTarget = 9,
    }

    /// <summary>
    /// 의도 이유(판단 명세 3-8). Intent 이벤트의 Value 로 나간다(성향이 있는 유닛만 — 성향이 없으면 Value 0 = Nearest).
    /// 기록에 쓰일 수 있으므로 있는 값을 바꾸지 말고 뒤에 더한다.
    /// </summary>
    public enum IntentReason
    {
        /// <summary>가장 가까운 후보(또는 다른 축이 앞서지 않음).</summary>
        Nearest = 0,
        Weakest = 1,
        Cluster = 2,
        Backline = 3,
        Protect = 4,
        Duel = 5,
        Fleeing = 6,
        Ranged = 7,
        /// <summary>물러섬(표적 없음).</summary>
        Retreat = 8,
        /// <summary>구역 밖인데 나와 맞붙어서 고른 표적(반격).</summary>
        Counter = 9,
        /// <summary>이웃 돕기 — 우리 편과 맞붙은 적(판단 명세 2-10 ④).</summary>
        Help = 10,
        /// <summary>자리 지킴(표적 없음) — 라인 고수는 칸으로 · 후방 유지는 앞 아군 뒤로 간다.</summary>
        Hold = 11,
        /// <summary>곁 지킴(표적 없음) — 보호 우선이 지킬 아군 곁으로 간다.</summary>
        Guard = 12,
        /// <summary>함께 치기 — 동료가 이미 겨눈 적(유연형 방침 · 사격조율관이 이끈 표적).</summary>
        Together = 13,
        /// <summary>몰린 적 피하기 — 대담성이 낮아 적이 몰린 곳을 피해 고른 적.</summary>
        Wary = 14,
    }

    /// <summary>표적 없이 갈 곳으로 가는 의도(판단 명세 2-7 «stay» — 서 있음이 아니라 갈 곳으로 감).</summary>
    public enum StayMode
    {
        None = 0,
        /// <summary>라인 고수: 진형 안의 내 칸으로.</summary>
        Hold = 1,
        /// <summary>보호 우선(곁): 지킬 아군과 그에게 가장 가까운 적 사이로.</summary>
        Guard = 2,
        /// <summary>후방 유지: 가장 앞 아군의 뒤로.</summary>
        Rear = 3,
    }
}

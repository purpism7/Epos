using UnityEngine;

namespace Battles.Simulation
{
    /// <summary>
    /// 이벤트 키 — 결과의 뜻만 담는다(그림 · 소리 · 문구 없음). 명세의 키(intent / hit / down)와 짝지어 둔다.
    /// 기록 · 다시 보기에 쓰일 수 있으므로 있는 값을 바꾸지 말고 뒤에 더한다.
    /// Source = 행동한 쪽, Target = 그 행동이 향한 쪽이다(키마다 아래에 적는다).
    /// </summary>
    public enum BattleEventKind
    {
        /// <summary>
        /// 표적 · 의도 이유가 바뀜(intent). Source = 고른 유닛, Target = 새 표적(없으면 NoId), Value = 의도 이유(IntentReason — 성향이 없는 유닛은 늘 0),
        /// Position = 고른 유닛 자리.
        /// </summary>
        Intent = 0,
        /// <summary>
        /// 기본 공격 · 강공격이 맞음(hit). Source = 공격자, Target = 맞은 유닛, Value = 실제로 깎인 HP(막기 · 패링 뒤 · 같은 틱에 먼저 0 이 됐으면 0),
        /// Position = 맞은 유닛 자리. 강공격을 막았으면 같은 틱에 Guarded · Parried 가 뒤따른다.
        /// </summary>
        Hit = 1,
        /// <summary>HP 0 → 전투 불능(down · 사망 아님). Source = 마지막 HP 를 깎은 유닛, Target = 쓰러진 유닛, Value = 0, Position = 쓰러진 자리. #3 쓰러짐 표현이 듣는다.</summary>
        Down = 2,
        /// <summary>강공격 예고 시작(heavy). Source = 공격자, Target = 노린 유닛, Value = 맞을 때까지 틱 수, Position = 공격자 자리.</summary>
        HeavyStart = 3,
        /// <summary>막기 시작(block). Source = 막는 유닛, Target = 강공격의 공격자, Value = 0, Position = 막는 유닛 자리.</summary>
        Block = 4,
        /// <summary>대시 시작(dodge). Source = 대시하는 유닛, Target = 강공격의 공격자, Value = 0, Position = 출발 자리.</summary>
        Dash = 5,
        /// <summary>강공격을 막아 냄. Source = 막은 유닛, Target = 공격자, Value = 깎인 HP(Hit 와 같은 값), Position = 막은 유닛 자리.</summary>
        Guarded = 6,
        /// <summary>강공격을 받아쳐 냄(패링 성공). Source = 받아친 유닛, Target = 공격자(굳음이 길어짐), Value = 깎인 HP, Position = 받아친 유닛 자리.</summary>
        Parried = 7,
        /// <summary>강공격이 빗나감(맞는 순간 닿는 거리 밖). Source = 피한 유닛, Target = 공격자, Value = 0, Position = 피한 유닛 자리.</summary>
        Evaded = 8,
        /// <summary>물러섬 시작(성향 판단). Source = 물러서는 유닛, Target = NoId, Value = 0, Position = 시작 자리. 이어서 Intent(Value = Retreat)가 나간다.</summary>
        RetreatStart = 9,
        /// <summary>물러섬 끝(시간이 다 됨 · 이동 입력). Source = 그 유닛, Target = NoId, Value = 0, Position = 그 자리.</summary>
        RetreatEnd = 10,
        /// <summary>액티브 스킬을 써서 맞힘. Source = 쓴 유닛, Target = 맞은 유닛, Value = 실제로 깎인 HP, Position = 맞은 유닛 자리. 이름 · 그림은 표현이 정한다.</summary>
        Skill = 11,
        /// <summary>궁극기 예고 시작. Source = 쓴 유닛, Target = 노린 유닛, Value = 예고 틱 수, Position = 조준점(시작 때 고정).</summary>
        UltStart = 12,
        /// <summary>궁극기 발동(내려찍기 착지 · 광역 마법 · 돌진 출발). Source = 쓴 유닛, Value = 맞힌 수(돌진은 0), Position = 조준점.</summary>
        UltFire = 13,
        /// <summary>궁극기 · 호응의 타격. Source = 친 유닛(호응이면 호응 기사), Target = 맞은 유닛, Value = 실제로 깎인 HP, Position = 맞은 유닛 자리.</summary>
        UltHit = 14,
        /// <summary>호응. Source = 호응한 유닛(B), Target = 궁극기를 쓴 유닛(A), Value = ComboAction(0 따라 찍기 · 1 넓히기), Position = 조준점. 참여 순서대로.</summary>
        Combo = 15,
        /// <summary>팀 방침이 바뀜(그 편의 서 있는 유닛마다 하나씩). Source = 그 유닛, Target = NoId, Value = 새 방침(TeamPolicy), Position = 그 유닛 자리. 같은 틱에 모두 다시 판단한다.</summary>
        PolicyChanged = 16,
        /// <summary>궁극기 끊김(예고 중에 강공격 · 궁극기 · 따라 찍기를 맞음). Source = 끊은 유닛, Target = 끊긴 유닛, Value = 굳는 틱 수, Position = 끊긴 유닛 자리. 그 타격(Hit · UltHit) 바로 뒤에 온다.</summary>
        UltBroken = 17,
        /// <summary>궁극기에서 비켜서서 맞지 않음(발동 · 돌진이 끝난 틱). Source = 비켜선 유닛, Target = 궁극기를 쓴 유닛, Value = 0, Position = 비켜선 유닛 자리.</summary>
        UltDodged = 18,
    }

    /// <summary>시뮬이 한 틱 동안 모았다가 틱이 끝난 뒤 내주는 가벼운 이벤트 {키, 틱, 주체, 대상, 값, 좌표}. 값 형식이라 만들어도 힙을 쓰지 않는다.</summary>
    public readonly struct BattleEvent
    {
        public BattleEventKind Kind { get; }
        /// <summary>일어난 틱 번호(1부터).</summary>
        public int Tick { get; }
        public int SourceId { get; }
        public int TargetId { get; }
        public int Value { get; }
        public Vector2 Position { get; }

        public BattleEvent(BattleEventKind kind, int tick, int sourceId, int targetId, int value, Vector2 position)
        {
            Kind = kind;
            Tick = tick;
            SourceId = sourceId;
            TargetId = targetId;
            Value = value;
            Position = position;
        }

        public override string ToString()
        {
            return $"[tick {Tick}] {Kind} {SourceId}->{TargetId} value={Value} pos={Position}";
        }
    }
}

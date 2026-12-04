using System;

namespace Characters.Data
{
    /// <summary>능력치 칸의 묶음. 입력 도구(Tools/Epos/캐릭터 데이터)가 이 차례로 보여 준다 — 전달 한 장(능력치 칸) 2절의 묶음 + 유니티 전용.</summary>
    public enum CharacterStatGroup
    {
        /// <summary>1층 — 종류 바탕값 + 카드 능력치(11칸).</summary>
        Base,
        /// <summary>2층 몸(9칸 · 1~20).</summary>
        Body,
        /// <summary>2층 기술(4칸 · 1~20).</summary>
        Technique,
        /// <summary>2층 정신(9칸 · 1~20).</summary>
        Mind,
        /// <summary>통솔(1칸).</summary>
        Command,
        /// <summary>숙련(4칸).</summary>
        Mastery,
        /// <summary>상태(4칸).</summary>
        Condition,
        /// <summary>칸 표 밖 — 지금 유니티 전투가 쓰는 사거리 · 휘두르기 때 · 몸(⚑).</summary>
        UnityOnly,
    }

    /// <summary>짝마다 · 콘텐츠마다 값을 받는 칸(사전)의 키가 무엇인가.</summary>
    public enum CharacterStatMapKey
    {
        /// <summary>아무 글(콘텐츠 키 등).</summary>
        Free,
        /// <summary>다른 기사의 id.</summary>
        KnightId,
    }

    /// <summary>
    /// 능력치 칸 하나의 정의(이름 · 뜻 · 범위 · 비었을 때의 값). 칸의 정의는 이 속성 한 곳에만 둔다 —
    /// 입력 도구는 이것을 읽어 칸을 그리고, 값을 쓰는 쪽은 Default 로 빈 칸을 채운다(전달 한 장 6절 7 «값이 자주 바뀌니 한 곳에서만»).
    /// </summary>
    [AttributeUsage(AttributeTargets.Field, AllowMultiple = false, Inherited = true)]
    public sealed class CharacterStatAttribute : Attribute
    {
        public CharacterStatAttribute(CharacterStatGroup group, string label, string meaning)
        {
            Group = group;
            Label = label ?? string.Empty;
            Meaning = meaning ?? string.Empty;
        }

        public CharacterStatGroup Group { get; }

        /// <summary>화면에 보이는 이름(예: 방어술).</summary>
        public string Label { get; }

        /// <summary>뜻 한 줄.</summary>
        public string Meaning { get; }

        /// <summary>넣을 수 있는 가장 작은 값.</summary>
        public float Min { get; set; } = 0f;

        /// <summary>넣을 수 있는 가장 큰 값(무한 = 위 끝 없음).</summary>
        public float Max { get; set; } = float.PositiveInfinity;

        /// <summary>
        /// 비었을 때의 값(전달 한 장의 «없을 때»). 열거형은 값의 번호. NaN = 정해진 값 없음 —
        /// 기사는 종류 값을 쓰고, 종류도 비었으면 전투에 쓰는 칸은 캐릭터 인스펙터 값 · 그 밖은 «아직 없음».
        /// </summary>
        public float Default { get; set; } = float.NaN;

        public bool HasDefault => !float.IsNaN(Default);

        /// <summary>쓰는 식까지 넣어도 된다(통에서 제제 판정을 받음 — 전달 한 장 3절의 «칸+식»). 아니면 «칸만».</summary>
        public bool FormulaReady { get; set; }

        /// <summary>지금 유니티 전투 시뮬이 읽는 칸.</summary>
        public bool UsedInBattle { get; set; }

        /// <summary>덧붙일 말(식의 범위 · 판정 대기 등).</summary>
        public string Note { get; set; } = string.Empty;

        /// <summary>사전 칸의 키 종류.</summary>
        public CharacterStatMapKey MapKey { get; set; } = CharacterStatMapKey.Free;
    }
}

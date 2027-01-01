using System.Collections.Generic;

using Newtonsoft.Json;

namespace Characters.Data
{
    /// <summary>
    /// 기사 한 명의 개인 값. knights.json 의 한 줄. 1층 칸(CharacterStatBlock)은 비우면 종류(Kind)의 값을 쓴다.
    /// 2층 이하는 전달 한 장 2-2 · 2-3 절의 칸 그대로(31칸) — 지금 전투 시뮬이 읽는 칸은 UsedInBattle 로 표시한 것뿐이다(나머지 식은 통에서 판정 뒤).
    /// 입력 아닌 칸(fatigueTemp — 전투 중에만 쌓임)은 여기에 두지 않는다.
    /// </summary>
    public sealed class KnightData : CharacterStatBlock
    {
        /// <summary>종류(병종) id — kinds.json 의 id.</summary>
        [JsonProperty("kind", Order = -8)] public string Kind = string.Empty;

        /// <summary>성향(선택만 기울인다 — 능력치 ✗). 비우면 없음 — 판단 6단계를 쓰지 않는다. 종류에는 없다(기사 개인의 것).</summary>
        [JsonProperty("disposition", Order = -7)] public KnightDisposition? Disposition;

        // ── 몸(9칸 · 1~20) ──

        [CharacterStat(CharacterStatGroup.Body, "힘", "물리 출력 · 밀어냄", Min = 1, Max = 20, Default = 10)]
        [JsonProperty("might")] public int? Might;

        [CharacterStat(CharacterStatGroup.Body, "지능", "마법 출력 · 자리가 좋은지 가려냄", Min = 1, Max = 20, Default = 20, FormulaReady = true,
            Note = "식은 자리 가려냄(궁수)만 · 마법 쪽은 칸만")]
        [JsonProperty("intellect")] public int? Intellect;

        [CharacterStat(CharacterStatGroup.Body, "지구력", "던전 여러 판의 피로도를 버팀", Min = 1, Max = 20, Default = 20, Note = "식은 아직(피로도는 던전을 만들 때)")]
        [JsonProperty("endure")] public int? Endure;

        [CharacterStat(CharacterStatGroup.Body, "민첩", "반응 · 방향 전환 · 피함", Min = 1, Max = 20, Default = 10, FormulaReady = true, UsedInBattle = true,
            Note = "식은 대시 거리 · 패링 성공(방어술과 함께)")]
        [JsonProperty("nimble")] public int? Nimble;

        [CharacterStat(CharacterStatGroup.Body, "속도", "최고 이동 빠르기", Min = 1, Max = 20, Default = 10)]
        [JsonProperty("runSpeed")] public int? RunSpeed;

        [CharacterStat(CharacterStatGroup.Body, "가속", "최고 빠르기에 닿는 빠르기", Min = 1, Max = 20, Default = 20)]
        [JsonProperty("burst")] public int? Burst;

        [CharacterStat(CharacterStatGroup.Body, "균형 감각", "자세의 안정 · 밀림 저항", Min = 1, Max = 20, Default = 10)]
        [JsonProperty("footing")] public int? Footing;

        [CharacterStat(CharacterStatGroup.Body, "타고난 체력", "쉽게 다치지 않음 · 금방 회복 · HP 최대값(값은 작게)", Min = 1, Max = 20, Default = 10)]
        [JsonProperty("bodyBase")] public int? BodyBase;

        [CharacterStat(CharacterStatGroup.Body, "타고난 마력", "마나 그릇", Min = 1, Max = 20, Default = 10, Note = "마나가 생긴 뒤")]
        [JsonProperty("manaBase")] public int? ManaBase;

        // ── 기술(4칸 · 1~20) ──

        [CharacterStat(CharacterStatGroup.Technique, "무기술", "기본 공격의 바닥 · 명중 · 회심 보조", Min = 1, Max = 20, Default = 10)]
        [JsonProperty("weaponArt")] public int? WeaponArt;

        [CharacterStat(CharacterStatGroup.Technique, "방어술", "가드 · 흘리기 · 회피 자세의 품질", Min = 1, Max = 20, Default = 10, FormulaReady = true, UsedInBattle = true,
            Note = "식은 막기 문턱(12 이상만 막음) · 패링 성공(민첩과 함께)")]
        [JsonProperty("guardArt")] public int? GuardArt;

        [CharacterStat(CharacterStatGroup.Technique, "일대일", "단둘일 때(그 순간의 꼴)의 발휘", Min = 1, Max = 20, Default = 10)]
        [JsonProperty("duelArt")] public int? DuelArt;

        [CharacterStat(CharacterStatGroup.Technique, "다인 전투", "여럿이 얽혔을 때(그 순간의 꼴)의 발휘", Min = 1, Max = 20, Default = 10)]
        [JsonProperty("groupArt")] public int? GroupArt;

        // ── 정신(9칸 · 1~20) ──

        [CharacterStat(CharacterStatGroup.Mind, "판단력", "좋은 선택 — 피함 · 버팀 · 무력화 가운데 고름", Min = 1, Max = 20, Default = 20, FormulaReady = true, UsedInBattle = true,
            Note = "식은 궁극기 예고에서 비켜섬만(판정 대기) — 15 이상 늘 · 5~14 나를 노렸거나 곧 터질 때 · 4 이하 둘 다일 때 · «없을 때» 20")]
        [JsonProperty("judgment")] public int? Judgment;

        [CharacterStat(CharacterStatGroup.Mind, "예측력", "곧 올 위험 · 기회를 먼저 앎(낮으면 늦게 알아챔)", Min = 1, Max = 20, Default = 20)]
        [JsonProperty("anticipation")] public int? Anticipation;

        [CharacterStat(CharacterStatGroup.Mind, "시야", "찾는 범위(낮으면 늦게 알아챔)", Min = 1, Max = 20, Default = 20)]
        [JsonProperty("vision")] public int? Vision;

        [CharacterStat(CharacterStatGroup.Mind, "집중력", "피로가 높아도 감점 없음", Min = 1, Max = 20, Default = 20)]
        [JsonProperty("concentration")] public int? Concentration;

        [CharacterStat(CharacterStatGroup.Mind, "침착성", "압박 속 평정", Min = 1, Max = 20, Default = 10, Note = "뜻을 정리하는 중")]
        [JsonProperty("composure")] public int? Composure;

        [CharacterStat(CharacterStatGroup.Mind, "대담성", "위험한 교전을 받아들이는 판단", Min = 1, Max = 20, Default = 20, FormulaReady = true, UsedInBattle = true,
            Note = "낮을수록 적이 몰린 곳을 피한다 · «없을 때» 20 = 피하지 않음")]
        [JsonProperty("boldness")] public int? Boldness;

        [CharacterStat(CharacterStatGroup.Mind, "활동력", "자리를 다시 고르는 간격", Min = 1, Max = 20, Default = 20, FormulaReady = true,
            Note = "«없을 때» 20 = 규칙 끔(옛 판)")]
        [JsonProperty("activity")] public int? Activity;

        [CharacterStat(CharacterStatGroup.Mind, "승부욕", "꺾이지 않음 · 무리한 시도", Min = 1, Max = 20, Default = 10, FormulaReady = true, UsedInBattle = true,
            Note = "식은 물러섬 문턱만 · 서두름은 칸만")]
        [JsonProperty("tenacity")] public int? Tenacity;

        [CharacterStat(CharacterStatGroup.Mind, "협동성", "동료를 더 적극적으로 도움(더 멀리서 · 더 일찍)", Min = 1, Max = 20, Default = 10)]
        [JsonProperty("assist")] public int? Assist;

        // ── 통솔(1칸) ──

        [CharacterStat(CharacterStatGroup.Command, "리더십", "리더의 지시를 동료가 수행하는 정도", Min = 1, Max = 20, Default = 10)]
        [JsonProperty("command")] public int? Command;

        // ── 숙련(4칸) ──

        [CharacterStat(CharacterStatGroup.Mastery, "임무 숙련", "임무 판단 · 스킬 발동 지연을 줄임", Min = 1, Max = 20, Default = 20, Note = "화면에서는 E~S 글자")]
        [JsonProperty("missionSkill")] public int? MissionSkill;

        [CharacterStat(CharacterStatGroup.Mastery, "포지션 숙련", "자기 역할의 좋은 자리 조건을 앎", Min = 1, Max = 20, Default = 20, Note = "화면에서는 E~S 글자")]
        [JsonProperty("posSkill")] public int? PosSkill;

        [CharacterStat(CharacterStatGroup.Mastery, "호흡(짝마다)", "기사 둘 사이의 누적 호흡 — 상대 기사 id 마다", Min = 0, Max = 20, Default = 0,
            MapKey = CharacterStatMapKey.KnightId)]
        [JsonProperty("bondSkill")] public Dictionary<string, int> BondSkill;

        [CharacterStat(CharacterStatGroup.Mastery, "콘텐츠 숙련", "콘텐츠 수행의 전문성 — 콘텐츠 키마다", Min = 1, Max = 20, Default = 20, Note = "판정 미룸")]
        [JsonProperty("contentSkill")] public Dictionary<string, int> ContentSkill;

        public bool ShouldSerializeBondSkill() => BondSkill != null && BondSkill.Count > 0;

        public bool ShouldSerializeContentSkill() => ContentSkill != null && ContentSkill.Count > 0;

        // ── 상태(4칸) ──

        [CharacterStat(CharacterStatGroup.Condition, "영구 피로", "영구 + 콘텐츠 안 임시 가운데 영구 쪽", Min = 0, Max = 100, Default = 0)]
        [JsonProperty("fatigue")] public int? Fatigue;

        [CharacterStat(CharacterStatGroup.Condition, "부상", "정상 · 경상 · 중상 · 치료 중", Default = (float)InjuryState.None)]
        [JsonProperty("injury")] public InjuryState? Injury;

        [CharacterStat(CharacterStatGroup.Condition, "명령준수", "외침에 따르는 정도", Min = 1, Max = 20, Default = 10, Note = "외침이 생긴 뒤 · 층 미정")]
        [JsonProperty("compliance")] public int? Compliance;

        [CharacterStat(CharacterStatGroup.Condition, "군율", "무너져도 대형을 지키는 견고함", Min = 1, Max = 20, Default = 10, Note = "사기 설계 뒤 · 층 미정")]
        [JsonProperty("drill")] public int? Drill;
    }
}

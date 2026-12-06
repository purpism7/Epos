using Newtonsoft.Json;

namespace Characters.Data
{
    /// <summary>
    /// 종류(병종 · 몬스터 종류)와 기사가 함께 가진 칸: 머리(id · 이름 · 패시브 · 메모) + 1층 11칸 + 유니티 전용 5칸.
    /// 값 칸은 모두 비울 수 있다(null = JSON 에 키를 적지 않음). 빈 칸은 쓰는 쪽(CharacterDataTable)이 채우고 도구는 채우지 않는다(전달 한 장 6절 7).
    /// JSON 키는 전달 한 장 2절의 키 그대로다(⚑ — 바꾸면 기획에 알린다).
    /// </summary>
    public abstract class CharacterStatBlock
    {
        // JSON 에 적는 차례: 머리(-10 ~ -6) → 1층(BaseOrder) → 기사 개인 칸(차례를 적지 않은 칸 = -1) → 유니티 전용(UnityOnlyOrder).
        // (차례를 적지 않으면 상속받은 칸이 뒤로 가 1층이 기사 개인 칸 뒤에 적힌다.)
        protected const int BaseOrder = -5;
        protected const int UnityOnlyOrder = 1;

        /// <summary>캐릭터 인스펙터의 Data Id 가 가리키는 이름표. 종류 · 기사 모두 합쳐 겹치지 않게 둔다.</summary>
        [JsonProperty("id", Order = -10)] public string Id = string.Empty;

        [JsonProperty("name", Order = -9)] public string Name = string.Empty;

        /// <summary>패시브 기술. 기사가 비우면 종류의 것, 종류도 비우면 없음.</summary>
        [JsonProperty("passive", Order = -7)] public PassiveSkill? Passive;

        [JsonProperty("memo", Order = -6)] public string Memo;

        public bool ShouldSerializeMemo() => !string.IsNullOrEmpty(Memo);

        // ── 1층 — 종류 바탕값 + 카드 능력치(11칸). 기사가 비우면 종류 값. ──

        [CharacterStat(CharacterStatGroup.Base, "체력(바탕)", "쓰러지기까지의 양", Min = 1, FormulaReady = true, UsedInBattle = true)]
        [JsonProperty("hp", Order = BaseOrder)] public int? Hp;

        [CharacterStat(CharacterStatGroup.Base, "물리 공격(바탕)", "기본 공격 한 번의 피해(0 = 공격하지 않는 허수아비)", FormulaReady = true, UsedInBattle = true)]
        [JsonProperty("atk", Order = BaseOrder)] public int? Atk;

        [CharacterStat(CharacterStatGroup.Base, "마법 공격", "마법 피해", Default = 10)]
        [JsonProperty("mAtk", Order = BaseOrder)] public int? MAtk;

        [CharacterStat(CharacterStatGroup.Base, "물리 방어", "받는 물리 피해를 줄임", Default = 10)]
        [JsonProperty("pDef", Order = BaseOrder)] public int? PDef;

        [CharacterStat(CharacterStatGroup.Base, "마법 방어", "받는 마법 피해를 줄임", Default = 10)]
        [JsonProperty("mDef", Order = BaseOrder)] public int? MDef;

        [CharacterStat(CharacterStatGroup.Base, "이동력(바탕)", "걷기 · 달리기 빠르기의 바탕(유니티 단위/초 · 0 = 제자리)", FormulaReady = true, UsedInBattle = true)]
        [JsonProperty("speed", Order = BaseOrder)] public float? Speed;

        [CharacterStat(CharacterStatGroup.Base, "행동 속도(바탕)", "공격 간격(초 · 작을수록 빠름)", FormulaReady = true, UsedInBattle = true)]
        [JsonProperty("atkIntervalSec", Order = BaseOrder)] public float? AtkIntervalSec;

        [CharacterStat(CharacterStatGroup.Base, "명중", "닿는 폭", Max = 200, Note = "판정 식은 아직 없다(칸만)")]
        [JsonProperty("acc", Order = BaseOrder)] public int? Acc;

        [CharacterStat(CharacterStatGroup.Base, "회피", "피하기의 성공 폭", Max = 200, Note = "판정 식은 아직 없다(칸만)")]
        [JsonProperty("eva", Order = BaseOrder)] public int? Eva;

        [CharacterStat(CharacterStatGroup.Base, "회심률", "조건이 맞을 때 크게 들어감", Max = 200, Note = "판정 식은 아직 없다(칸만)")]
        [JsonProperty("crit", Order = BaseOrder)] public int? Crit;

        [CharacterStat(CharacterStatGroup.Base, "가드율", "막기의 성공 폭", Max = 200, Note = "판정 식은 아직 없다(칸만)")]
        [JsonProperty("grd", Order = BaseOrder)] public int? Grd;

        // ── 유니티 전용(칸 표 밖 · ⚑) — 지금 전투 시뮬이 쓰는 값. 비우면 캐릭터 인스펙터(Battle Stats) 값. ──

        [CharacterStat(CharacterStatGroup.UnityOnly, "공격 사거리", "두 캐릭터 원점 사이 거리(유니티 단위)", Min = 0.1f, UsedInBattle = true)]
        [JsonProperty("atkRange", Order = UnityOnlyOrder)] public float? AtkRange;

        [CharacterStat(CharacterStatGroup.UnityOnly, "피해 시점", "휘두르기 시작 → 피해(초)", UsedInBattle = true)]
        [JsonProperty("atkHitSec", Order = UnityOnlyOrder)] public float? AtkHitSec;

        [CharacterStat(CharacterStatGroup.UnityOnly, "휘두르기 길이", "휘두르기 동작 길이(초) — 그림(Skill01) 길이와 맞춘다", UsedInBattle = true)]
        [JsonProperty("atkMotionSec", Order = UnityOnlyOrder)] public float? AtkMotionSec;

        [CharacterStat(CharacterStatGroup.UnityOnly, "몸 반경", "서 있는 두 캐릭터가 이보다 가까우면 서로 밀려난다(유니티 단위)", UsedInBattle = true)]
        [JsonProperty("bodyRadius", Order = UnityOnlyOrder)] public float? BodyRadius;

        [CharacterStat(CharacterStatGroup.UnityOnly, "무게", "겹침을 풀 때 무거운 쪽이 덜 밀린다", Min = 0.01f, UsedInBattle = true)]
        [JsonProperty("mass", Order = UnityOnlyOrder)] public float? Mass;

        [CharacterStat(CharacterStatGroup.UnityOnly, "강공격 간격", "예고 강공격을 한 번 시작한 뒤 다음 강공격까지(초) — 0 이면 강공격 없음", UsedInBattle = true)]
        [JsonProperty("heavyCooldownSec", Order = UnityOnlyOrder)] public float? HeavyCooldownSec;
    }

    /// <summary>종류 하나(병종 · 몬스터 종류)의 바탕값. kinds.json 의 한 줄.</summary>
    public sealed class CharacterKindData : CharacterStatBlock
    {
    }
}

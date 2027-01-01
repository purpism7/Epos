using System;
using System.Collections.Generic;

using Battles.Simulation;

namespace Characters.Data
{
    /// <summary>
    /// 읽어 들인 캐릭터 데이터(종류 + 기사)를 id 로 찾는 표. 유니티 API 를 쓰지 않는다.
    /// id 는 기사 → 종류 차례로 찾는다. 같은 id 가 둘 이상이면 앞의 것을 쓰고 DuplicateIds 에 적는다.
    /// </summary>
    public sealed class CharacterDataTable
    {
        public static readonly CharacterDataTable Empty = new CharacterDataTable(null, null);

        private readonly Dictionary<string, CharacterKindData> _kinds = new Dictionary<string, CharacterKindData>(StringComparer.Ordinal);
        private readonly Dictionary<string, KnightData> _knights = new Dictionary<string, KnightData>(StringComparer.Ordinal);
        private readonly List<string> _duplicateIds = new List<string>();
        private readonly List<KnightData> _knightOrder = new List<KnightData>();

        public CharacterDataTable(CharacterKindDataFile kinds, KnightDataFile knights)
        {
            if (kinds?.Kinds != null)
            {
                foreach (var kind in kinds.Kinds)
                    AddUnique(_kinds, kind);
            }

            if (knights?.Knights != null)
            {
                foreach (var knight in knights.Knights)
                    AddUnique(_knights, knight);

                // 파일 차례 그대로(겹친 id 는 먼저 온 것만).
                foreach (var knight in knights.Knights)
                {
                    if (knight != null && !string.IsNullOrEmpty(knight.Id) && _knights.TryGetValue(knight.Id, out var kept) && ReferenceEquals(kept, knight))
                        _knightOrder.Add(knight);
                }
            }
        }

        /// <summary>두 파일의 JSON 글로 만든다. 빈 글은 빈 파일로 본다. 잘못된 JSON 이면 JsonException.</summary>
        public static CharacterDataTable FromJson(string kindsJson, string knightsJson)
        {
            return new CharacterDataTable(CharacterDataJson.Deserialize<CharacterKindDataFile>(kindsJson),
                CharacterDataJson.Deserialize<KnightDataFile>(knightsJson));
        }

        /// <summary>같은 파일 안에서 겹친 id(뒤의 것은 쓰지 않았다).</summary>
        public IReadOnlyList<string> DuplicateIds => _duplicateIds;

        public int KindCount => _kinds.Count;
        public int KnightCount => _knights.Count;

        /// <summary>기사 전부(파일 차례 · 편성 화면의 목록).</summary>
        public IReadOnlyList<KnightData> Knights => _knightOrder;

        public bool TryGetKind(string id, out CharacterKindData kind)
        {
            kind = null;
            return !string.IsNullOrEmpty(id) && _kinds.TryGetValue(id, out kind);
        }

        public bool TryGetKnight(string id, out KnightData knight)
        {
            knight = null;
            return !string.IsNullOrEmpty(id) && _knights.TryGetValue(id, out knight);
        }

        /// <summary>
        /// dataId(기사 → 종류 차례로 찾음)의 값으로 전투 능력치를 만든다. 칸마다 기사 값 → 그 기사의 종류 값 → fallback(캐릭터 인스펙터 값) 차례로 쓴다.
        /// dataId 를 찾지 못하면 false 와 fallback 을 그대로 돌려준다. 잘못된 값(음수 등)은 시뮬(BattleUnit)이 안전한 값으로 고쳐 쓴다.
        /// </summary>
        public bool TryResolveBattleStats(string dataId, in BattleUnitStats fallback, out BattleUnitStats stats)
        {
            CharacterStatBlock own;
            CharacterKindData kind = null;

            if (TryGetKnight(dataId, out var knight))
            {
                own = knight;
                TryGetKind(knight.Kind, out kind);
            }
            else if (TryGetKind(dataId, out var kindOnly))
            {
                own = kindOnly;
            }
            else
            {
                stats = fallback;
                return false;
            }

            // 방어술 · 민첩 · 성향 · 대담성 · 승부욕 · 판단력은 기사 개인 칸(종류에는 없다) · 패시브는 기사 → 종류 차례.
            var ownKnight = own as KnightData;
            var passive = own.Passive ?? kind?.Passive;

            stats = new BattleUnitStats(
                own.Hp ?? kind?.Hp ?? fallback.MaxHp,
                own.Atk ?? kind?.Atk ?? fallback.AttackDamage,
                own.AtkRange ?? kind?.AtkRange ?? fallback.AttackRange,
                own.Speed ?? kind?.Speed ?? fallback.MoveSpeed,
                own.AtkHitSec ?? kind?.AtkHitSec ?? fallback.AttackHitSec,
                own.AtkMotionSec ?? kind?.AtkMotionSec ?? fallback.AttackDurationSec,
                own.AtkIntervalSec ?? kind?.AtkIntervalSec ?? fallback.AttackIntervalSec,
                own.BodyRadius ?? kind?.BodyRadius ?? fallback.BodyRadius,
                own.Mass ?? kind?.Mass ?? fallback.Mass,
                ownKnight?.GuardArt ?? fallback.GuardArt,
                ownKnight?.Nimble ?? fallback.Nimble,
                passive.HasValue ? ToBattlePassive(passive.Value) : fallback.Passive,
                own.HeavyCooldownSec ?? kind?.HeavyCooldownSec ?? fallback.HeavyAttackCooldownSec,
                ownKnight?.Disposition is KnightDisposition disposition ? ToBattleDisposition(disposition) : fallback.Disposition,
                fallback.SkillCooldownSec, fallback.SkillDamage, fallback.SkillKnockback, fallback.Ultimate,   // 액티브 스킬 · 궁극기는 아직 캐릭터 데이터에 칸이 없다 — 인스펙터 값
                ownKnight?.Boldness ?? fallback.Boldness,
                ownKnight?.Tenacity ?? fallback.Tenacity,
                fallback.Mission,
                ownKnight?.Judgment ?? fallback.Judgment);
            return true;
        }

        private static BattleDisposition ToBattleDisposition(KnightDisposition disposition)
        {
            return disposition switch
            {
                KnightDisposition.Duel => BattleDisposition.Duel,
                KnightDisposition.Protect => BattleDisposition.Protect,
                KnightDisposition.Rearguard => BattleDisposition.Rearguard,
                KnightDisposition.Breakthrough => BattleDisposition.Breakthrough,
                KnightDisposition.Evasive => BattleDisposition.Evasive,
                KnightDisposition.Aoe => BattleDisposition.Aoe,
                KnightDisposition.SaveSkill => BattleDisposition.SaveSkill,
                KnightDisposition.NoRetreat => BattleDisposition.NoRetreat,
                KnightDisposition.Pursuit => BattleDisposition.Pursuit,
                KnightDisposition.HoldLine => BattleDisposition.HoldLine,
                _ => BattleDisposition.None,
            };
        }

        private static BattlePassive ToBattlePassive(PassiveSkill passive)
        {
            return passive switch
            {
                PassiveSkill.Parry => BattlePassive.Parry,
                PassiveSkill.Dash => BattlePassive.Dash,
                _ => BattlePassive.None,
            };
        }

        private void AddUnique<T>(Dictionary<string, T> map, T entry) where T : CharacterStatBlock
        {
            if (entry == null || string.IsNullOrEmpty(entry.Id))
                return;

            if (map.ContainsKey(entry.Id))
            {
                _duplicateIds.Add(entry.Id);
                return;
            }

            map.Add(entry.Id, entry);
        }
    }
}

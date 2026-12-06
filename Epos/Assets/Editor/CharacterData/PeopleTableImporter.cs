using System.Collections.Generic;
using System.IO;
using System.Linq;

using Newtonsoft.Json.Linq;
using UnityEngine;

namespace Characters.Data.EditorTools
{
    /// <summary>
    /// 기획의 인물 배정표(Docs/30_캐릭터DB/_작업/인물-배정표-데이터.json)에서 기사의 id · 이름 · 클래스를 가져온다.
    /// 있는 값은 덮어쓰지 않는다: 없는 기사만 더하고, 이미 있는 기사는 종류가 비었을 때만 채운다. 클래스 «비전투»는 건너뛴다.
    /// 클래스는 종류의 «이름»으로 찾는다(종류 id 를 바꿔도 이어진다). 없는 클래스는 그 이름으로 종류를 새로 만든다.
    /// </summary>
    internal static class PeopleTableImporter
    {
        private const string NonCombatClass = "비전투";
        private const string UndecidedClass = "미정";

        // 저장소 뿌리(유니티 프로젝트의 한 칸 위)에서 본 배정표 데이터.
        public static string DefaultPath =>
            Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "Docs", "30_캐릭터DB", "_작업", "인물-배정표-데이터.json"));

        internal readonly struct Result
        {
            public Result(int added, int kindFilled, int alreadyThere, int skippedNonCombat, int kindsCreated)
            {
                Added = added;
                KindFilled = kindFilled;
                AlreadyThere = alreadyThere;
                SkippedNonCombat = skippedNonCombat;
                KindsCreated = kindsCreated;
            }

            public int Added { get; }
            public int KindFilled { get; }
            public int AlreadyThere { get; }
            public int SkippedNonCombat { get; }
            public int KindsCreated { get; }

            public bool Changed => Added > 0 || KindFilled > 0 || KindsCreated > 0;

            public override string ToString() =>
                $"새 기사 {Added}명 · 종류를 채운 기사 {KindFilled}명 · 이미 있음 {AlreadyThere}명 · 건너뜀(비전투) {SkippedNonCombat}명 · 새 종류 {KindsCreated}개";
        }

        /// <summary>배정표 JSON 글을 읽어 두 파일에 반영한다. 배정표의 꼴이 다르면 InvalidDataException.</summary>
        public static Result Import(string peopleTableJson, CharacterKindDataFile kinds, KnightDataFile knights)
        {
            var rows = JObject.Parse(peopleTableJson)["people"]?["rows"] as JArray
                       ?? throw new InvalidDataException("people.rows 를 찾지 못했습니다.");

            int added = 0, kindFilled = 0, alreadyThere = 0, skipped = 0, kindsCreated = 0;
            var knightsById = new Dictionary<string, KnightData>();
            foreach (var knight in knights.Knights)
            {
                if (!string.IsNullOrEmpty(knight.Id) && !knightsById.ContainsKey(knight.Id))
                    knightsById.Add(knight.Id, knight);
            }

            foreach (var row in rows.OfType<JObject>())
            {
                string name = ((string)row["이름"])?.Trim() ?? string.Empty;
                string id = ((string)row["id"])?.Trim();
                if (string.IsNullOrEmpty(id))
                    id = name;
                if (string.IsNullOrEmpty(id))
                    continue;

                string className = ((string)row["클래스"])?.Trim() ?? string.Empty;
                if (className == NonCombatClass)
                {
                    skipped++;
                    continue;
                }

                string kindId = ResolveKindId(className, kinds, ref kindsCreated);

                if (knightsById.TryGetValue(id, out var existing))
                {
                    alreadyThere++;
                    if (string.IsNullOrEmpty(existing.Kind) && !string.IsNullOrEmpty(kindId))
                    {
                        existing.Kind = kindId;
                        kindFilled++;
                    }

                    continue;
                }

                var knight = new KnightData { Id = id, Name = string.IsNullOrEmpty(name) ? id : name, Kind = kindId };
                knights.Knights.Add(knight);
                knightsById.Add(id, knight);
                added++;
            }

            return new Result(added, kindFilled, alreadyThere, skipped, kindsCreated);
        }

        // 클래스 이름 → 종류 id. 미정 · 빈 칸은 종류 없음.
        private static string ResolveKindId(string className, CharacterKindDataFile kinds, ref int kindsCreated)
        {
            if (string.IsNullOrEmpty(className) || className == UndecidedClass)
                return string.Empty;

            var kind = kinds.Kinds.FirstOrDefault(entry => entry.Name == className)
                       ?? kinds.Kinds.FirstOrDefault(entry => entry.Id == className);
            if (kind != null)
                return kind.Id;

            kinds.Kinds.Add(new CharacterKindData { Id = className, Name = className });
            kindsCreated++;
            return className;
        }
    }
}

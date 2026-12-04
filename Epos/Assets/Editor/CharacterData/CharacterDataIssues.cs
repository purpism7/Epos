using System;
using System.Collections.Generic;

namespace Characters.Data.EditorTools
{
    /// <summary>입력 창에 보일 문제 한 줄. 오류 = 게임이 그 칸을 쓰지 못함 · 경고 = 쓰지만 뜻과 다를 수 있음.</summary>
    internal readonly struct CharacterDataIssue
    {
        public CharacterDataIssue(bool isError, string message)
        {
            IsError = isError;
            Message = message;
        }

        public bool IsError { get; }
        public string Message { get; }
    }

    /// <summary>종류 · 기사 파일 전체를 훑어 줄마다 문제를 모은다(빈 id · 겹친 id · 없는 종류 · 없는 짝).</summary>
    internal sealed class CharacterDataIssues
    {
        private static readonly IReadOnlyList<CharacterDataIssue> None = Array.Empty<CharacterDataIssue>();

        // 데이터 줄(참조) → 문제 목록. 데이터 클래스는 Equals 를 바꾸지 않아 참조로 가른다.
        private readonly Dictionary<CharacterStatBlock, List<CharacterDataIssue>> _issues = new Dictionary<CharacterStatBlock, List<CharacterDataIssue>>();

        public int ErrorCount { get; private set; }
        public int WarningCount { get; private set; }

        public IReadOnlyList<CharacterDataIssue> For(CharacterStatBlock entry)
        {
            return entry != null && _issues.TryGetValue(entry, out var list) ? list : None;
        }

        public static CharacterDataIssues Build(CharacterKindDataFile kinds, KnightDataFile knights)
        {
            var issues = new CharacterDataIssues();
            var kindIds = CountIds(kinds.Kinds);
            var knightIds = CountIds(knights.Knights);

            foreach (var kind in kinds.Kinds)
                issues.CheckId(kind, kindIds, knightIds, "기사");

            foreach (var knight in knights.Knights)
            {
                issues.CheckId(knight, knightIds, kindIds, "종류");

                if (string.IsNullOrEmpty(knight.Kind))
                    issues.Add(knight, false, "종류가 비었습니다 — 1층 빈 칸은 캐릭터 인스펙터 값을 씁니다.");
                else if (!kindIds.ContainsKey(knight.Kind))
                    issues.Add(knight, true, $"없는 종류 «{knight.Kind}» — 1층 빈 칸은 캐릭터 인스펙터 값을 씁니다.");

                if (knight.BondSkill == null)
                    continue;

                foreach (var partnerId in knight.BondSkill.Keys)
                {
                    if (partnerId == knight.Id)
                        issues.Add(knight, false, "호흡에 자기 자신이 있습니다.");
                    else if (!knightIds.ContainsKey(partnerId))
                        issues.Add(knight, false, $"호흡의 짝 «{partnerId}» 는 없는 기사 id 입니다.");
                }
            }

            return issues;
        }

        private static Dictionary<string, int> CountIds<T>(List<T> entries) where T : CharacterStatBlock
        {
            var counts = new Dictionary<string, int>(StringComparer.Ordinal);
            foreach (var entry in entries)
            {
                if (string.IsNullOrEmpty(entry.Id))
                    continue;

                counts.TryGetValue(entry.Id, out int count);
                counts[entry.Id] = count + 1;
            }

            return counts;
        }

        private void CheckId(CharacterStatBlock entry, Dictionary<string, int> sameFileIds, Dictionary<string, int> otherFileIds, string otherFileName)
        {
            if (string.IsNullOrEmpty(entry.Id))
            {
                Add(entry, true, "id 가 비었습니다 — 게임에서 찾을 수 없습니다.");
                return;
            }

            if (entry.Id.Trim() != entry.Id)
                Add(entry, false, "id 앞뒤에 빈칸이 있습니다.");

            if (sameFileIds.TryGetValue(entry.Id, out int count) && count > 1)
                Add(entry, true, $"id «{entry.Id}» 가 {count}번 있습니다 — 게임은 앞의 것만 씁니다.");

            if (otherFileIds.ContainsKey(entry.Id))
                Add(entry, false, $"같은 id 가 {otherFileName}에도 있습니다 — 캐릭터의 Data Id 는 기사를 먼저 찾습니다.");
        }

        private void Add(CharacterStatBlock entry, bool isError, string message)
        {
            if (!_issues.TryGetValue(entry, out var list))
            {
                list = new List<CharacterDataIssue>();
                _issues.Add(entry, list);
            }

            list.Add(new CharacterDataIssue(isError, message));

            if (isError)
                ErrorCount++;
            else
                WarningCount++;
        }
    }
}

// 기사마다의 생김새 표(looks.json) — 기사 id 에 머리 · 눈 · 피부의 파츠 이름과 색을 적는다. 기사 데이터(knights.json)와는 id 로 잇는다.
// ⚑ 값은 배정표의 외형 글을 파츠로 옮긴 것이다(확정은 라디아 애버하트 · 포치 · 노르테의 생김새뿐 — 줄마다 note 에 근거를 적는다).
using System;
using System.Collections.Generic;
using System.Globalization;

using Newtonsoft.Json;

namespace Epos.Portrait
{
    /// <summary>looks.json 의 한 줄. 비운 칸은 기준 파츠(앞머리 · 옆머리 · 뒷머리 · 묶음은 없음)를 쓴다.</summary>
    public sealed class PortraitLookRow
    {
        [JsonProperty("id")] public string Id = string.Empty;
        [JsonProperty("top")] public string Top;
        [JsonProperty("front")] public string Front;
        [JsonProperty("side")] public string Side;
        [JsonProperty("sideWhich")] public string SideWhich;     // 양쪽(비우면) · 왼쪽만 · 오른쪽만
        [JsonProperty("back")] public string Back;
        [JsonProperty("tie")] public string Tie;
        [JsonProperty("hair")] public string Hair;               // #RRGGBB
        [JsonProperty("skin")] public string Skin;               // PortraitLookTable.SkinNames 가운데 하나
        [JsonProperty("eye")] public string Eye;
        [JsonProperty("iris")] public string Iris;
        [JsonProperty("pupil")] public string Pupil;
        [JsonProperty("pattern")] public string Pattern;
        [JsonProperty("glint")] public string Glint;
        [JsonProperty("brow")] public string Brow;
        [JsonProperty("nose")] public string Nose;
        [JsonProperty("mouth")] public string Mouth;             // 평소 얼굴에서만(표정의 입은 모두 함께 쓴다)
        [JsonProperty("note")] public string Note;               // 무엇을 보고 골랐나
    }

    public sealed class PortraitLookFile
    {
        [JsonProperty("version")] public int Version = 1;
        [JsonProperty("looks")] public List<PortraitLookRow> Looks = new List<PortraitLookRow>();
    }

    /// <summary>생김새 표. 읽은 뒤에는 바뀌지 않는다(뒤에서 얹는 일꾼 여럿이 함께 읽는다).</summary>
    public sealed class PortraitLookTable
    {
        public const string ResourcePath = "Datas/Characters/looks";

        // ⚑ 기준 피부색에 곱하는 값 셋.
        private static readonly Dictionary<string, double[]> Skins = new Dictionary<string, double[]>
        {
            { "창백한", new[] { 1, 1.03, 1.06 } }, { "기준", new[] { 1.0, 1, 1 } }, { "건강한", new[] { 1, .94, .9 } }, { "올리브", new[] { .91, .85, .74 } },
            { "황갈색", new[] { .94, .84, .74 } }, { "갈색", new[] { .76, .6, .5 } }, { "짙은", new[] { .56, .42, .36 } },
        };

        public static readonly PortraitLookTable Empty = new PortraitLookTable();
        private readonly Dictionary<string, PortraitLookRow> _rows = new Dictionary<string, PortraitLookRow>(StringComparer.Ordinal);

        public static IReadOnlyCollection<string> SkinNames => Skins.Keys;
        public IReadOnlyCollection<string> Ids => _rows.Keys;

        /// <summary>읽지 못해 뺀 줄과 까닭(부르는 쪽이 알린다).</summary>
        public List<string> Problems { get; } = new List<string>();

        /// <summary>빈 글이면 빈 표. 잘못된 JSON 이면 JsonException 을 던진다. 색 · 피부 이름이 틀린 줄과 겹친 id 는 빼고 Problems 에 적는다.</summary>
        public static PortraitLookTable FromJson(string json)
        {
            var table = new PortraitLookTable();
            if (string.IsNullOrWhiteSpace(json)) return table;

            foreach (PortraitLookRow row in JsonConvert.DeserializeObject<PortraitLookFile>(json)?.Looks ?? new List<PortraitLookRow>())
            {
                string problem = ProblemOf(row);
                if (problem == null && table._rows.ContainsKey(row.Id)) problem = "겹친 id";
                if (problem != null) { table.Problems.Add($"{row?.Id}: {problem}"); continue; }
                table._rows.Add(row.Id, row);
            }
            return table;
        }

        public bool Has(string knightId) => knightId != null && _rows.ContainsKey(knightId);

        /// <summary>그 기사의 생김새(부를 때마다 새것). 표에 없으면 KeyNotFoundException.</summary>
        public PortraitSpec MakeSpec(string knightId)
        {
            PortraitLookRow row = _rows[knightId];
            var spec = new PortraitSpec
            {
                Front = row.Front, Side = row.Side, Back = row.Back, Tie = row.Tie, Eye = row.Eye, Iris = row.Iris, Pupil = row.Pupil, Pattern = row.Pattern,
                Glint = row.Glint, Brow = row.Brow, Nose = row.Nose, Mouth = row.Mouth, Expression = null,
            };
            if (row.Top != null) spec.Top = row.Top;
            if (row.SideWhich != null) spec.SideWhich = row.SideWhich;
            if (row.Hair != null) spec.HairColor = ParseColor(row.Hair);
            if (row.Skin != null) spec.Skin = (double[])Skins[row.Skin].Clone();
            return spec;
        }

        private static string ProblemOf(PortraitLookRow row)
        {
            if (string.IsNullOrEmpty(row?.Id)) return "id 없음";
            if (row.Hair != null && ParseColor(row.Hair) == null) return "머리색은 #RRGGBB: " + row.Hair;
            if (row.Skin != null && !Skins.ContainsKey(row.Skin)) return "없는 피부색: " + row.Skin;
            return null;
        }

        private static int[] ParseColor(string text)
        {
            if (text.Length != 7 || text[0] != '#' || !int.TryParse(text.Substring(1), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out int value)) return null;
            return new[] { value >> 16, value >> 8 & 255, value & 255 };
        }
    }
}

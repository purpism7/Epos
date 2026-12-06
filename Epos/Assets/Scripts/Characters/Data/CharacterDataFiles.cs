using System.Collections.Generic;

using Newtonsoft.Json;
using Newtonsoft.Json.Converters;
using Newtonsoft.Json.Serialization;

namespace Characters.Data
{
    /// <summary>kinds.json — 종류(병종 · 몬스터 종류) 바탕값 파일(전달 한 장 6절 8 «두 파일»의 하나).</summary>
    public sealed class CharacterKindDataFile
    {
        [JsonProperty("version")] public int Version = CharacterDataJson.CurrentVersion;
        [JsonProperty("kinds")] public List<CharacterKindData> Kinds = new List<CharacterKindData>();
    }

    /// <summary>knights.json — 기사 개인 값 파일.</summary>
    public sealed class KnightDataFile
    {
        [JsonProperty("version")] public int Version = CharacterDataJson.CurrentVersion;
        [JsonProperty("knights")] public List<KnightData> Knights = new List<KnightData>();
    }

    /// <summary>캐릭터 데이터 파일이 있는 곳. 입력 도구(에디터)는 에셋 경로로 쓰고, 게임은 Resources 경로로 읽는다.</summary>
    public static class CharacterDataPaths
    {
        public const string AssetFolder = "Assets/Resources/Datas/Characters";
        public const string KindsAssetPath = AssetFolder + "/kinds.json";
        public const string KnightsAssetPath = AssetFolder + "/knights.json";

        public const string KindsResourcePath = "Datas/Characters/kinds";
        public const string KnightsResourcePath = "Datas/Characters/knights";
    }

    /// <summary>캐릭터 데이터 JSON 읽기 · 쓰기. 빈 칸(null)은 키를 적지 않고, 열거형은 소문자 이름(none · parry · dash)으로 적는다.</summary>
    public static class CharacterDataJson
    {
        public const int CurrentVersion = 1;

        private static readonly JsonSerializerSettings Settings = new JsonSerializerSettings
        {
            Formatting = Formatting.Indented,
            NullValueHandling = NullValueHandling.Ignore,
            Converters = { new StringEnumConverter(new CamelCaseNamingStrategy()) },
        };

        public static string Serialize<T>(T value) => JsonConvert.SerializeObject(value, Settings);

        /// <summary>빈 글이면 새 빈 값. 잘못된 JSON 이면 JsonException 을 던진다(부르는 쪽이 알린다).</summary>
        public static T Deserialize<T>(string json) where T : class, new()
        {
            if (string.IsNullOrWhiteSpace(json))
                return new T();

            return JsonConvert.DeserializeObject<T>(json, Settings) ?? new T();
        }

        /// <summary>JSON 을 거쳐 통째로 복사한다(복제 버튼).</summary>
        public static T Clone<T>(T value) where T : class, new() => Deserialize<T>(Serialize(value));
    }
}

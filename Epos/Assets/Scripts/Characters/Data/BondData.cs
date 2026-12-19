using System;
using System.Collections.Generic;
using Newtonsoft.Json;
using UnityEngine;

namespace Characters.Data
{
    /// <summary>
    /// 호응 짝 한 줄(bonds.json — 스킬 · 연계 한 장 2 · 4절 🔵 «연계기는 두 기사의 관계에 붙는다»).
    /// a · b = 기사 id 또는 종류 id(기사는 자기 id 로도, 자기 종류 id 로도 맞는다 — 기사 id 로 맞은 줄이 앞선다). 값은 ⚑.
    /// </summary>
    public sealed class BondData
    {
        [JsonProperty("a")] public string A = string.Empty;
        [JsonProperty("b")] public string B = string.Empty;
        /// <summary>꺼진 짝은 호응하지 않는다(«관계가 없으면 안 따라온다»를 보이려고 두는 줄).</summary>
        [JsonProperty("on")] public bool On = true;
        /// <summary>근처 거리(비우면 전투 규칙의 값).</summary>
        [JsonProperty("near")] public float? Near;
        /// <summary>특화(비우면 범용 — 따라 찍기).</summary>
        [JsonProperty("special")] public BondSpecialData Special;
    }

    /// <summary>특화 짝: from 쪽이 궁극기를 쓸 때만 전용 이름 · 동작(follow = 따라 찍기 · widen = 넓히기). 반대 방향은 범용.</summary>
    public sealed class BondSpecialData
    {
        [JsonProperty("name")] public string Name = string.Empty;
        [JsonProperty("from")] public string From = string.Empty;
        [JsonProperty("action")] public string Action = "follow";

        public bool Widens => string.Equals(Action, "widen", StringComparison.OrdinalIgnoreCase);
    }

    public sealed class BondDataFile
    {
        [JsonProperty("version")] public int Version = 1;
        [JsonProperty("bonds")] public List<BondData> Bonds = new List<BondData>();
    }

    /// <summary>짝 표. Resources 의 bonds.json 을 읽는다(없으면 빈 표, JSON 이 잘못됐으면 오류를 찍고 빈 표).</summary>
    public sealed class BondTable
    {
        public const string ResourcePath = "Datas/Characters/bonds";
        public static readonly BondTable Empty = new BondTable(null);

        private readonly List<BondData> _bonds;

        public BondTable(BondDataFile file)
        {
            _bonds = file?.Bonds ?? new List<BondData>();
        }

        public static BondTable LoadFromResources()
        {
            var asset = Resources.Load<TextAsset>(ResourcePath);
            if (asset == null || string.IsNullOrWhiteSpace(asset.text))
                return Empty;

            try
            {
                return new BondTable(JsonConvert.DeserializeObject<BondDataFile>(asset.text));
            }
            catch (Exception exception)
            {
                Debug.LogError($"[BondData] 짝 JSON 을 읽지 못했습니다({ResourcePath}) — 호응 없이 싸웁니다.\n{exception.Message}");
                return Empty;
            }
        }

        /// <summary>두 캐릭터(Data Id)의 짝. 기사 id 로 맞은 줄이 종류 id 로 맞은 줄보다 앞서고, 같으면 파일의 앞 줄.</summary>
        public bool TryFind(CharacterDataTable characters, string dataIdA, string dataIdB, out BondData bond)
        {
            bond = null;
            if (string.IsNullOrEmpty(dataIdA) || string.IsNullOrEmpty(dataIdB))
                return false;

            string kindA = KindOf(characters, dataIdA);
            string kindB = KindOf(characters, dataIdB);
            int bestScore = 0;
            for (int i = 0; i < _bonds.Count; i++)
            {
                var candidate = _bonds[i];
                if (candidate == null)
                    continue;

                int score = Math.Max(PairScore(candidate.A, candidate.B, dataIdA, kindA, dataIdB, kindB),
                    PairScore(candidate.B, candidate.A, dataIdA, kindA, dataIdB, kindB));
                if (score > bestScore)
                {
                    bestScore = score;
                    bond = candidate;
                }
            }

            return bond != null;
        }

        /// <summary>특화의 from 이 이 캐릭터(기사 id 또는 그 종류 id)인가.</summary>
        public static bool IsSpecialFrom(CharacterDataTable characters, BondSpecialData special, string dataId)
        {
            return special != null && !string.IsNullOrEmpty(dataId) &&
                   (special.From == dataId || special.From == KindOf(characters, dataId));
        }

        // 한쪽이 기사 id 로 맞으면 2, 종류 id 로 맞으면 1. 둘 다 맞아야 짝(합), 아니면 0.
        private static int PairScore(string sideA, string sideB, string idA, string kindA, string idB, string kindB)
        {
            int a = sideA == idA ? 2 : !string.IsNullOrEmpty(kindA) && sideA == kindA ? 1 : 0;
            int b = sideB == idB ? 2 : !string.IsNullOrEmpty(kindB) && sideB == kindB ? 1 : 0;
            return a > 0 && b > 0 ? a + b : 0;
        }

        private static string KindOf(CharacterDataTable characters, string dataId)
        {
            if (characters != null && characters.TryGetKnight(dataId, out var knight))
                return knight.Kind;

            return dataId;   // 종류 id 를 그대로 쓴 캐릭터는 자기 id 가 종류다
        }
    }
}

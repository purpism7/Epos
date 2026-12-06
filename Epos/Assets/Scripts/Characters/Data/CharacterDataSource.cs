using System;
using UnityEngine;

namespace Characters.Data
{
    /// <summary>캐릭터 데이터를 읽어 오는 곳. 전투는 판을 시작할 때마다 부른다(판 사이에 도구에서 고친 값이 다음 판에 들어가게).</summary>
    public interface ICharacterDataSource
    {
        CharacterDataTable Load();
    }

    /// <summary>Resources 의 kinds.json · knights.json 을 읽는다. 파일이 없으면 빈 표, JSON 이 잘못됐으면 오류를 찍고 빈 표.</summary>
    public sealed class ResourcesCharacterDataSource : ICharacterDataSource
    {
        public CharacterDataTable Load()
        {
            var kinds = Resources.Load<TextAsset>(CharacterDataPaths.KindsResourcePath);
            var knights = Resources.Load<TextAsset>(CharacterDataPaths.KnightsResourcePath);

            try
            {
                var table = CharacterDataTable.FromJson(kinds != null ? kinds.text : null, knights != null ? knights.text : null);

                if (table.DuplicateIds.Count > 0)
                    Debug.LogWarning($"[CharacterData] 겹친 id(앞의 것만 씀): {string.Join(", ", table.DuplicateIds)}");

                return table;
            }
            catch (Exception exception)
            {
                Debug.LogError($"[CharacterData] 캐릭터 데이터 JSON 을 읽지 못했습니다({CharacterDataPaths.AssetFolder}) — 인스펙터 능력치만 씁니다.\n{exception.Message}");
                return CharacterDataTable.Empty;
            }
        }
    }

    /// <summary>문자열 칸에 붙이면 인스펙터가 캐릭터 데이터의 id 목록에서 고르는 칸으로 그린다(에디터 전용 그리기 · 값은 그냥 문자열).</summary>
    public sealed class CharacterDataIdAttribute : PropertyAttribute
    {
    }
}

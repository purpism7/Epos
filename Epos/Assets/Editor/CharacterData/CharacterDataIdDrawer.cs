using System;
using System.Collections.Generic;
using System.IO;

using UnityEditor;
using UnityEngine;

namespace Characters.Data.EditorTools
{
    /// <summary>인스펙터가 Data Id 칸에 보여 줄 id 목록. 파일이 바뀌었을 때만(마지막으로 쓴 때로 가림) 다시 읽는다.</summary>
    internal static class CharacterDataIdChoices
    {
        private static DateTime _kindsWriteTime = DateTime.MinValue;
        private static DateTime _knightsWriteTime = DateTime.MinValue;
        private static bool _isLoaded = false;

        private static readonly HashSet<string> Ids = new HashSet<string>(StringComparer.Ordinal);
        private static readonly List<string> Values = new List<string>();
        private static GUIContent[] _menu = Array.Empty<GUIContent>();

        /// <summary>고르기 메뉴. [0] = 머리(고르기) · [1] = 비움 · [2..] = Values[i - 2].</summary>
        public static GUIContent[] Menu
        {
            get
            {
                Refresh();
                return _menu;
            }
        }

        public static string ValueAt(int menuIndex) => menuIndex >= 2 && menuIndex - 2 < Values.Count ? Values[menuIndex - 2] : string.Empty;

        public static bool Contains(string id)
        {
            Refresh();
            return Ids.Contains(id);
        }

        private static void Refresh()
        {
            var kindsTime = WriteTime(CharacterDataPaths.KindsAssetPath);
            var knightsTime = WriteTime(CharacterDataPaths.KnightsAssetPath);
            if (_isLoaded && kindsTime == _kindsWriteTime && knightsTime == _knightsWriteTime)
                return;

            _isLoaded = true;
            _kindsWriteTime = kindsTime;
            _knightsWriteTime = knightsTime;
            Ids.Clear();
            Values.Clear();

            var menu = new List<GUIContent> { new GUIContent("고르기"), new GUIContent("(비움)") };

            try
            {
                var knights = CharacterDataJson.Deserialize<KnightDataFile>(ReadOrNull(CharacterDataPaths.KnightsAssetPath));
                var kinds = CharacterDataJson.Deserialize<CharacterKindDataFile>(ReadOrNull(CharacterDataPaths.KindsAssetPath));

                foreach (var knight in knights.Knights)
                    AddChoice(menu, "기사", knight);
                foreach (var kind in kinds.Kinds)
                    AddChoice(menu, "종류", kind);
            }
            catch (Exception exception)
            {
                Debug.LogWarning($"[CharacterData] Data Id 목록을 읽지 못했습니다: {exception.Message}");
            }

            _menu = menu.ToArray();
        }

        private static void AddChoice(List<GUIContent> menu, string folder, CharacterStatBlock entry)
        {
            if (entry == null || string.IsNullOrEmpty(entry.Id) || !Ids.Add(entry.Id))
                return;

            // 메뉴의 «/»는 하위 메뉴 구분이라 이름 속 «/»는 «-»로 바꾼다(편집기 글꼴에 없는 기호는 네모로 보여 쓰지 않는다).
            string name = string.IsNullOrEmpty(entry.Name) || entry.Name == entry.Id ? entry.Id : $"{entry.Name} ({entry.Id})";
            menu.Add(new GUIContent($"{folder}/{name.Replace('/', '-')}"));
            Values.Add(entry.Id);
        }

        private static DateTime WriteTime(string assetPath) => File.Exists(assetPath) ? File.GetLastWriteTimeUtc(assetPath) : DateTime.MinValue;

        private static string ReadOrNull(string assetPath) => File.Exists(assetPath) ? File.ReadAllText(assetPath) : null;
    }

    /// <summary>[CharacterDataId] 문자열 칸: 글로 넣거나 오른쪽 메뉴에서 기사 · 종류 id 를 고른다. 없는 id 면 아래에 알린다.</summary>
    [CustomPropertyDrawer(typeof(CharacterDataIdAttribute))]
    internal sealed class CharacterDataIdDrawer : PropertyDrawer
    {
        private const float MenuWidth = 64f;

        public override float GetPropertyHeight(SerializedProperty property, GUIContent label)
        {
            float height = EditorGUIUtility.singleLineHeight;
            if (IsMissing(property))
                height += EditorGUIUtility.standardVerticalSpacing + EditorGUIUtility.singleLineHeight * 1.5f;
            return height;
        }

        public override void OnGUI(Rect position, SerializedProperty property, GUIContent label)
        {
            if (property.propertyType != SerializedPropertyType.String)
            {
                EditorGUI.PropertyField(position, property, label);
                return;
            }

            var line = new Rect(position.x, position.y, position.width, EditorGUIUtility.singleLineHeight);

            label = EditorGUI.BeginProperty(position, label, property);
            var fieldRect = EditorGUI.PrefixLabel(line, label);
            var textRect = new Rect(fieldRect.x, fieldRect.y, Mathf.Max(0f, fieldRect.width - MenuWidth - 2f), fieldRect.height);
            var menuRect = new Rect(textRect.xMax + 2f, fieldRect.y, MenuWidth, fieldRect.height);

            int indent = EditorGUI.indentLevel;
            EditorGUI.indentLevel = 0;

            EditorGUI.showMixedValue = property.hasMultipleDifferentValues;
            EditorGUI.BeginChangeCheck();
            string typed = EditorGUI.DelayedTextField(textRect, property.stringValue);
            if (EditorGUI.EndChangeCheck())
                property.stringValue = typed.Trim();
            EditorGUI.showMixedValue = false;

            int picked = EditorGUI.Popup(menuRect, 0, CharacterDataIdChoices.Menu);
            if (picked == 1)
                property.stringValue = string.Empty;
            else if (picked >= 2)
                property.stringValue = CharacterDataIdChoices.ValueAt(picked);

            EditorGUI.indentLevel = indent;

            if (IsMissing(property))
            {
                var helpRect = new Rect(position.x, line.yMax + EditorGUIUtility.standardVerticalSpacing, position.width,
                    EditorGUIUtility.singleLineHeight * 1.5f);
                EditorGUI.HelpBox(helpRect, $"캐릭터 데이터에 없는 id «{property.stringValue}» — 인스펙터 능력치를 씁니다.", MessageType.Warning);
            }

            EditorGUI.EndProperty();
        }

        private static bool IsMissing(SerializedProperty property)
        {
            return property.propertyType == SerializedPropertyType.String && !property.hasMultipleDifferentValues &&
                   !string.IsNullOrEmpty(property.stringValue) && !CharacterDataIdChoices.Contains(property.stringValue);
        }
    }
}

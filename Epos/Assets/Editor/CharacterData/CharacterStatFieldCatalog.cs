using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Reflection;

using Newtonsoft.Json;

namespace Characters.Data.EditorTools
{
    /// <summary>능력치 칸 하나(필드 + 정의). 입력 창이 칸을 그릴 때 쓴다.</summary>
    internal sealed class CharacterStatField
    {
        public CharacterStatField(FieldInfo field, CharacterStatAttribute stat)
        {
            Field = field;
            Stat = stat;
            JsonKey = field.GetCustomAttribute<JsonPropertyAttribute>()?.PropertyName ?? field.Name;
            ValueType = Nullable.GetUnderlyingType(field.FieldType) ?? field.FieldType;
            IsMap = field.FieldType == typeof(Dictionary<string, int>);
            IsSharedBlock = field.DeclaringType == typeof(CharacterStatBlock);
        }

        public FieldInfo Field { get; }
        public CharacterStatAttribute Stat { get; }
        public string JsonKey { get; }

        /// <summary>int · float · 열거형(널 허용을 벗긴 형) 또는 사전.</summary>
        public Type ValueType { get; }

        /// <summary>짝마다 · 콘텐츠마다 값을 받는 사전 칸.</summary>
        public bool IsMap { get; }

        /// <summary>종류와 기사가 함께 가진 칸(1층 · 유니티 전용) — 기사가 비우면 종류 값을 쓴다.</summary>
        public bool IsSharedBlock { get; }

        /// <summary>정의의 «없을 때» 값을 칸의 형으로. 없으면 null.</summary>
        public object DefaultValue
        {
            get
            {
                if (!Stat.HasDefault)
                    return null;
                if (ValueType == typeof(int))
                    return (int)Stat.Default;
                if (ValueType == typeof(float))
                    return Stat.Default;
                if (ValueType.IsEnum)
                    return Enum.ToObject(ValueType, (int)Stat.Default);
                return null;
            }
        }
    }

    /// <summary>데이터 형(종류 · 기사)의 능력치 칸 목록을 묶음 차례로 모아 둔다 + 화면에 쓰는 한글 이름.</summary>
    internal static class CharacterStatFieldCatalog
    {
        private static readonly Dictionary<Type, IReadOnlyList<CharacterStatField>> Cache = new Dictionary<Type, IReadOnlyList<CharacterStatField>>();

        public static IReadOnlyList<CharacterStatField> For(Type dataType)
        {
            if (Cache.TryGetValue(dataType, out var fields))
                return fields;

            fields = dataType.GetFields(BindingFlags.Public | BindingFlags.Instance)
                .Select(field => (field, stat: field.GetCustomAttribute<CharacterStatAttribute>()))
                .Where(pair => pair.stat != null)
                .OrderBy(pair => (int)pair.stat.Group)
                .ThenBy(pair => pair.field.MetadataToken)
                .Select(pair => new CharacterStatField(pair.field, pair.stat))
                .ToList();

            Cache[dataType] = fields;
            return fields;
        }

        public static string GroupLabel(CharacterStatGroup group, bool isKnight)
        {
            switch (group)
            {
                case CharacterStatGroup.Base: return isKnight ? "1층 — 종류 바탕값 · 카드 능력치 (비우면 종류 값)" : "1층 — 종류 바탕값 · 카드 능력치";
                case CharacterStatGroup.Body: return "몸 (2층 · 1~20)";
                case CharacterStatGroup.Technique: return "기술 (2층 · 1~20)";
                case CharacterStatGroup.Mind: return "정신 (2층 · 1~20)";
                case CharacterStatGroup.Command: return "통솔";
                case CharacterStatGroup.Mastery: return "숙련";
                case CharacterStatGroup.Condition: return "상태";
                case CharacterStatGroup.UnityOnly: return "유니티 전용 (임시값) — 칸 표 밖 (사거리 · 휘두르기 때 · 몸)";
                default: return group.ToString();
            }
        }

        public static string EnumLabel(object value)
        {
            switch (value)
            {
                case PassiveSkill passive:
                    return passive switch { PassiveSkill.Parry => "패링", PassiveSkill.Dash => "대시", _ => "없음" };
                case InjuryState injury:
                    return injury switch { InjuryState.Light => "경상", InjuryState.Heavy => "중상", InjuryState.Treat => "치료 중", _ => "정상" };
                default:
                    return value?.ToString() ?? string.Empty;
            }
        }

        public static string FormatValue(object value)
        {
            switch (value)
            {
                case null: return string.Empty;
                case float number: return number.ToString("0.###", CultureInfo.InvariantCulture);
                case Enum enumValue: return EnumLabel(enumValue);
                default: return Convert.ToString(value, CultureInfo.InvariantCulture);
            }
        }
    }
}

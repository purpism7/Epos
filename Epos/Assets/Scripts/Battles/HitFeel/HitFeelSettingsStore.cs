using System;

using UnityEngine;

namespace Battles.HitFeel
{
    /// <summary>
    /// 게임 안 조절 창에서 고른 타격감 세기를 이 기기에 남긴다(장면을 다시 읽거나 게임을 껐다 켜도 그대로).
    /// 남긴 값이 없으면 인스펙터의 기본값을 쓴다. 인스펙터에서 바꾼 값은 남기지 않는다.
    /// </summary>
    public static class HitFeelSettingsStore
    {
        private const string Key = "Epos.HitFeel";

        /// <summary>남긴 값이 있으면 settings 에 덮어쓴다. 읽지 못하면 settings 를 그대로 둔다.</summary>
        public static void LoadInto(HitFeelSettings settings)
        {
            if (settings != null && PlayerPrefs.HasKey(Key))
                TryApply(settings, PlayerPrefs.GetString(Key));
        }

        public static void Save(HitFeelSettings settings)
        {
            if (settings == null)
                return;

            PlayerPrefs.SetString(Key, JsonUtility.ToJson(settings));
            PlayerPrefs.Save();
        }

        /// <summary>남긴 값을 지운다(다음부터 인스펙터의 기본값).</summary>
        public static void Clear()
        {
            PlayerPrefs.DeleteKey(Key);
            PlayerPrefs.Save();
        }

        /// <summary>글로 적힌 값을 옮긴다. 깨진 글이면 false 이고 settings 는 그대로다. 모르는 세기는 지금 값을 지킨다.</summary>
        public static bool TryApply(HitFeelSettings settings, string json)
        {
            var saved = new HitFeelSettings();
            saved.CopyFrom(settings);
            try
            {
                JsonUtility.FromJsonOverwrite(json, saved);
            }
            catch (ArgumentException)
            {
                return false;
            }

            foreach (HitFeelEffect effect in Enum.GetValues(typeof(HitFeelEffect)))
            {
                var level = saved.Get(effect);
                if (Enum.IsDefined(typeof(HitFeelLevel), level))
                    settings.Set(effect, level);
            }

            return true;
        }
    }
}

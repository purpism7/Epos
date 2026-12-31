using System.Collections.Generic;

using UnityEngine;

namespace Battles.HitFeel
{
    /// <summary>
    /// 타격음 자료(확정 원리 5절 🔵 효과음). 한 번 맞을 때 «때린 소리»와 «갑옷 소리»를 하나씩 겹쳐 낸다(배운 원리 7-7 — 파일은 적고 귀에는 조합이 많다).
    /// 칸마다 여럿을 넣으면 번갈아 쓴다. 비워 두면 그 소리만 나지 않는다. ⚑ 지금 소리는 프로젝트에 있던 효과 묶음에서 고른 임시 소리다.
    /// </summary>
    [CreateAssetMenu(menuName = "Epos/Hit Feel Sound Bank")]
    public sealed class HitFeelSoundBank : ScriptableObject
    {
        /// <summary>Resources 아래의 자리.</summary>
        public const string ResourcePath = "Datas/HitFeel/HitFeelSounds";

        [Tooltip("궁극기가 맞는 소리 ⚑")]
        [SerializeField] private AudioClip[] ultimate = new AudioClip[0];

        [Tooltip("연계기가 맞는 소리 ⚑")]
        [SerializeField] private AudioClip[] combo = new AudioClip[0];

        [Tooltip("결정타(판의 마지막 적을 쓰러뜨린 한 방) 소리 ⚑")]
        [SerializeField] private AudioClip[] finisher = new AudioClip[0];

        [Tooltip("맞은 쪽 갑옷 소리 ⚑ — 위 셋에 작게 겹친다")]
        [SerializeField] private AudioClip[] armor = new AudioClip[0];

        public IReadOnlyList<AudioClip> Strikes(HitFeelTier tier) => tier switch
        {
            HitFeelTier.Finisher => finisher,
            HitFeelTier.Combo => combo,
            _ => ultimate,
        };

        public IReadOnlyList<AudioClip> Armor => armor;
    }
}

using System.Collections.Generic;

using UnityEngine;

namespace Battles.HitFeel
{
    /// <summary>
    /// 타격음을 낸다: 맞는 프레임에 때린 소리 + 갑옷 소리를 겹쳐서 · 높낮이를 매번 조금 바꿔서(되풀이가 덜 질린다).
    /// 잇따라 맞으면(돌진) 짧은 틈 안의 같거나 약한 소리는 내지 않는다(뭉치지 않게). 소리 자리(AudioSource)는 처음에 만들어 돌려 쓴다.
    /// </summary>
    public sealed class HitFeelSoundPlayer
    {
        private const int VoiceCount = 6;
        private const float ArmorVolumeShare = 0.6f;   // ⚑ 갑옷 소리는 때린 소리의 이만큼

        private readonly HitFeelSoundBank _bank;
        private readonly AudioSource[] _voices = new AudioSource[VoiceCount];
        private int _nextVoice = 0;
        private int _playCount = 0;
        private float _lastPlayedAt = float.NegativeInfinity;
        private HitFeelTier _lastTier = HitFeelTier.Ultimate;

        public HitFeelSoundPlayer(HitFeelSoundBank bank, Transform parent)
        {
            _bank = bank;
            for (int i = 0; i < _voices.Length; i++)
            {
                var voiceObject = new GameObject("Voice");
                voiceObject.transform.SetParent(parent, false);
                var voice = voiceObject.AddComponent<AudioSource>();
                voice.playOnAwake = false;
                voice.spatialBlend = 0f;   // 카메라가 멀고 가까운 것과 상관없이 같은 크기
                _voices[i] = voice;
            }
        }

        /// <param name="strength">크기 배율(적이 친 궁극기는 작게).</param>
        /// <param name="now">실제 시간(초) — 느린 장면에서도 틈을 똑같이 잰다.</param>
        public void Play(HitFeelTier tier, HitFeelLevel level, float strength, float now)
        {
            float volume = HitFeelTuning.SoundVolume(level) * strength;
            if (_bank == null || volume <= 0f || !HitFeelTuning.CanPlaySound(now - _lastPlayedAt, tier, _lastTier))
                return;

            _lastPlayedAt = now;
            _lastTier = tier;
            float pitch = HitFeelTuning.SoundPitch(_playCount);
            PlayOne(_bank.Strikes(tier), volume, pitch);
            PlayOne(_bank.Armor, volume * ArmorVolumeShare, pitch);
            _playCount++;
        }

        public void Stop()
        {
            for (int i = 0; i < _voices.Length; i++)
            {
                if (_voices[i] != null)
                    _voices[i].Stop();
            }
        }

        private void PlayOne(IReadOnlyList<AudioClip> clips, float volume, float pitch)
        {
            if (clips == null || clips.Count == 0)
                return;

            var clip = clips[_playCount % clips.Count];
            var voice = _voices[_nextVoice];
            _nextVoice = (_nextVoice + 1) % _voices.Length;
            if (clip == null || voice == null)
                return;

            voice.clip = clip;
            voice.volume = volume;
            voice.pitch = pitch;
            voice.Play();
        }
    }
}

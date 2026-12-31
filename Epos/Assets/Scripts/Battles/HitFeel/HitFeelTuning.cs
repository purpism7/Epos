using UnityEngine;

namespace Battles.HitFeel
{
    /// <summary>타격감 효과 하나의 세기(확정 원리 5절 🔵 «각각 켬/끔 + 세기(약 · 중 · 강)»).</summary>
    public enum HitFeelLevel
    {
        [InspectorName("끔")] Off = 0,
        [InspectorName("약")] Weak = 1,
        [InspectorName("중")] Mid = 2,
        [InspectorName("강")] Strong = 3,
    }

    /// <summary>맞은 순간의 크기. 뒤로 갈수록 세다.</summary>
    public enum HitFeelTier
    {
        /// <summary>궁극기 적중.</summary>
        Ultimate = 0,
        /// <summary>연계(호응) 적중.</summary>
        Combo = 1,
        /// <summary>결정타 — 판의 마지막 적을 쓰러뜨린 한 방.</summary>
        Finisher = 2,
    }

    /// <summary>타격감 효과 일곱(확정 원리 5절의 차례).</summary>
    public enum HitFeelEffect
    {
        HitStop,
        Flash,
        Knockback,
        Sound,
        Shake,
        Debris,
        Shockwave,
    }

    /// <summary>타격감 효과마다의 세기(인스펙터 값 · 게임 안 조절 창). 플레이 중에 바꾸면 다음 적중부터 바로 바뀐다.</summary>
    [System.Serializable]
    public sealed class HitFeelSettings
    {
        [Tooltip("멈칫: 궁극기 · 연계기가 맞는 순간 때린 기사와 맞은 기사만 아주 잠깐 멈춘다(다른 기사 · 화면 글은 그대로). ⚑ 중 = 0.1초 · 연계 0.14초")]
        public HitFeelLevel hitStop = HitFeelLevel.Mid;

        [Tooltip("하얀 번쩍임: 맞은 기사가 순간 하얗게 된다. ⚑ 중 = 0.08초")]
        public HitFeelLevel flash = HitFeelLevel.Mid;

        [Tooltip("밀려 보임(넉백 연출): 멈칫이 끝난 뒤 맞은 기사의 그림만 뒤로 살짝 밀렸다 돌아온다. 전투 규칙의 자리는 그대로다. ⚑ 중 = 0.5칸")]
        public HitFeelLevel knockback = HitFeelLevel.Mid;

        [Tooltip("효과음: 맞는 순간 때린 소리와 갑옷 소리가 겹쳐 난다. 적의 궁극기는 작게. ⚑ 중 = 크기 0.6 (소리는 Resources/Datas/HitFeel/HitFeelSounds 에서 바꾼다)")]
        public HitFeelLevel sound = HitFeelLevel.Mid;

        [Tooltip("화면 흔들림: 전장만 짧게 흔든다(화면 글 · 단추는 가만히). 적의 궁극기는 절반만 흔든다. ⚑ 중 = 720줄 화면에서 4픽셀 · 연계 8픽셀")]
        public HitFeelLevel shake = HitFeelLevel.Mid;

        [Tooltip("파편 · 큰 피해 숫자: 맞은 자리에서 조각이 튀고, 궁극기 · 연계기의 피해 숫자를 크게 띄운다(연계는 하늘색). ⚑ 중 = 10조각 · 연계 16조각 · 숫자 1.5배")]
        public HitFeelLevel debris = HitFeelLevel.Mid;

        [Tooltip("충격파 · 결정타: 맞은 자리에서 둥근 물결이 퍼진다. 마지막 적을 쓰러뜨린 한 방은 물결이 크고 화면이 잠깐 느려진다. ⚑ 중 = 0.35배 빠르기로 0.6초")]
        public HitFeelLevel shockwave = HitFeelLevel.Mid;

        public HitFeelLevel Get(HitFeelEffect effect) => effect switch
        {
            HitFeelEffect.HitStop => hitStop,
            HitFeelEffect.Flash => flash,
            HitFeelEffect.Knockback => knockback,
            HitFeelEffect.Sound => sound,
            HitFeelEffect.Shake => shake,
            HitFeelEffect.Debris => debris,
            HitFeelEffect.Shockwave => shockwave,
            _ => HitFeelLevel.Off,
        };

        public void Set(HitFeelEffect effect, HitFeelLevel level)
        {
            switch (effect)
            {
                case HitFeelEffect.HitStop: hitStop = level; break;
                case HitFeelEffect.Flash: flash = level; break;
                case HitFeelEffect.Knockback: knockback = level; break;
                case HitFeelEffect.Sound: sound = level; break;
                case HitFeelEffect.Shake: shake = level; break;
                case HitFeelEffect.Debris: debris = level; break;
                case HitFeelEffect.Shockwave: shockwave = level; break;
            }
        }

        public void CopyFrom(HitFeelSettings other)
        {
            if (other == null)
                return;

            hitStop = other.hitStop;
            flash = other.flash;
            knockback = other.knockback;
            sound = other.sound;
            shake = other.shake;
            debris = other.debris;
            shockwave = other.shockwave;
        }
    }

    /// <summary>
    /// 타격감의 값과 곡선(순수 계산 · 표현 전용 — 시뮬은 모른다). 값은 전부 ⚑ 임시값.
    /// 출발값: 멈칫 = 확정 원리 5절(100/140ms) · 나머지 = 시험판의 우리 값(거리는 몸 비율 ×2.5 를 화면에서 보고 줄임). 화면 흔들림의 꼴은 새로 만든 식이다.
    /// </summary>
    public static class HitFeelTuning
    {
        /// <summary>흔들림: 적이 친 궁극기는 이만큼만(배운 원리 1-17 — 내 쪽 행동의 결과일 때 쾌감, 맞는 쪽엔 어지러움).</summary>
        public const float EnemyShakeShare = 0.5f;
        /// <summary>효과음: 적이 친 궁극기는 이만큼만.</summary>
        public const float EnemySoundShare = 0.7f;
        /// <summary>이 시간(초) 안에 이어진 같거나 약한 타격음은 내지 않는다.</summary>
        public const float SoundGapSec = 0.1f;
        private const float SoundPitchSpread = 0.06f;
        /// <summary>맞은 뒤 이만큼(초) 말풍선 · 다른 예고를 물린다(누가 맞았는지 보이게).</summary>
        public const float HushSec = 0.5f;
        /// <summary>물리는 데 · 다시 나타나는 데 걸리는 시간(초).</summary>
        public const float HushInSec = 0.05f;
        public const float HushOutSec = 0.25f;
        private const float HushedTelegraphShare = 0.3f;
        /// <summary>멈칫이 풀린 뒤 그림이 지금 자리를 따라잡는 시간(초).</summary>
        public const float CatchUpSec = 0.18f;
        /// <summary>밀렸다 돌아오는 시간 가운데 밀려 나가는 몫.</summary>
        public const float KnockOutShare = 0.3f;
        /// <summary>피해 숫자는 충격 · 파편 뒤에 뜬다(초 — «충격 → 폭발 → 정보» 순서).</summary>
        public const float NumberDelaySec = 0.1f;
        /// <summary>결정타의 느린 장면이 끝난 뒤 결과 창을 띄우기까지(초).</summary>
        public const float ResultAfterSlowSec = 0.25f;

        private const float ShakeHz = 15f;

        public static float StopSec(HitFeelLevel level, HitFeelTier tier) => level switch
        {
            HitFeelLevel.Weak => tier == HitFeelTier.Ultimate ? 0.06f : 0.09f,
            HitFeelLevel.Mid => tier == HitFeelTier.Ultimate ? 0.1f : 0.14f,
            HitFeelLevel.Strong => tier == HitFeelTier.Ultimate ? 0.13f : 0.18f,
            _ => 0f,
        };

        public static float FlashSec(HitFeelLevel level) => level switch
        {
            HitFeelLevel.Weak => 0.05f,
            HitFeelLevel.Mid => 0.08f,
            HitFeelLevel.Strong => 0.12f,
            _ => 0f,
        };

        /// <summary>가장 하얄 때의 정도(0~1).</summary>
        public static float FlashPeak(HitFeelLevel level) => level switch
        {
            HitFeelLevel.Off => 0f,
            HitFeelLevel.Weak => 0.7f,
            _ => 1f,
        };

        public static float KnockDistance(HitFeelLevel level) => level switch
        {
            HitFeelLevel.Weak => 0.3f,
            HitFeelLevel.Mid => 0.5f,
            HitFeelLevel.Strong => 0.8f,
            _ => 0f,
        };

        public static float KnockSec(HitFeelLevel level) => level == HitFeelLevel.Strong ? 0.26f : 0.22f;

        /// <summary>가장 크게 흔들릴 때의 폭(화면 세로의 몫).</summary>
        public static float ShakeShare(HitFeelLevel level, HitFeelTier tier) => level switch
        {
            HitFeelLevel.Weak => tier switch { HitFeelTier.Ultimate => 0.003f, HitFeelTier.Combo => 0.006f, _ => 0.007f },
            HitFeelLevel.Mid => tier switch { HitFeelTier.Ultimate => 0.006f, HitFeelTier.Combo => 0.011f, _ => 0.013f },
            HitFeelLevel.Strong => tier switch { HitFeelTier.Ultimate => 0.011f, HitFeelTier.Combo => 0.017f, _ => 0.02f },
            _ => 0f,
        };

        public static float ShakeSec(HitFeelTier tier) => tier switch
        {
            HitFeelTier.Ultimate => 0.16f,
            HitFeelTier.Combo => 0.24f,
            _ => 0.3f,
        };

        /// <summary>맞은 기사 하나에서 튀는 조각 수.</summary>
        public static int DebrisCount(HitFeelLevel level, HitFeelTier tier)
        {
            int count = level switch
            {
                HitFeelLevel.Weak => tier == HitFeelTier.Ultimate ? 6 : 10,
                HitFeelLevel.Mid => tier == HitFeelTier.Ultimate ? 10 : 16,
                HitFeelLevel.Strong => tier == HitFeelTier.Ultimate ? 16 : 24,
                _ => 0,
            };
            return tier == HitFeelTier.Finisher ? count * 2 : count;
        }

        /// <summary>궁극기 · 연계기 피해 숫자의 크기 배율(끄면 1).</summary>
        public static float NumberScale(HitFeelLevel level) => level switch
        {
            HitFeelLevel.Weak => 1.25f,
            HitFeelLevel.Mid => 1.5f,
            HitFeelLevel.Strong => 1.8f,
            _ => 1f,
        };

        /// <summary>
        /// 충격파가 다 퍼졌을 때의 반지름(유니티 단위). 보통 궁극기는 BattleUltimateVisuals 의 퍼지는 고리가 이미 있어서 «강»에서만 하나 더 낸다(고리가 겹치면 어수선하다).
        /// </summary>
        public static float WaveRadius(HitFeelLevel level, HitFeelTier tier)
        {
            float radius = level switch
            {
                HitFeelLevel.Weak => 3f,
                HitFeelLevel.Mid => 4f,
                HitFeelLevel.Strong => 5.5f,
                _ => 0f,
            };
            return tier switch
            {
                HitFeelTier.Ultimate => level == HitFeelLevel.Strong ? radius : 0f,
                HitFeelTier.Combo => radius * 1.35f,
                _ => radius * 2.4f,
            };
        }

        public static float WaveSec(HitFeelTier tier) => tier == HitFeelTier.Finisher ? 0.45f : 0.35f;

        /// <summary>결정타의 느린 장면: 빠르기 배율.</summary>
        public static float SlowScale(HitFeelLevel level) => level switch
        {
            HitFeelLevel.Weak => 0.5f,
            HitFeelLevel.Mid => 0.35f,
            HitFeelLevel.Strong => 0.25f,
            _ => 1f,
        };

        /// <summary>결정타의 느린 장면: 실제 시간(초).</summary>
        public static float SlowSec(HitFeelLevel level) => level switch
        {
            HitFeelLevel.Weak => 0.4f,
            HitFeelLevel.Mid => 0.6f,
            HitFeelLevel.Strong => 0.8f,
            _ => 0f,
        };

        /// <summary>맞는 순간의 조용함을 한 프레임 옮긴다(0 = 평소 · 1 = 말풍선 · 예고를 물린 상태). leftSec = 물려 둘 남은 시간.</summary>
        public static float StepHush(float hush, float leftSec, float deltaTime)
            => leftSec > 0f
                ? Mathf.MoveTowards(hush, 1f, deltaTime / HushInSec)
                : Mathf.MoveTowards(hush, 0f, deltaTime / HushOutSec);

        /// <summary>예고 원 · 띠의 진하기 몫(평소 1 · 맞는 순간 0.3).</summary>
        public static float TelegraphStrength(float hush) => Mathf.Lerp(1f, HushedTelegraphShare, hush);

        public static float SoundVolume(HitFeelLevel level) => level switch
        {
            HitFeelLevel.Weak => 0.35f,
            HitFeelLevel.Mid => 0.6f,
            HitFeelLevel.Strong => 0.9f,
            _ => 0f,
        };

        /// <summary>index 번째 타격음의 높낮이(1 둘레로 조금씩). 난수를 쓰지 않아 같은 판이면 늘 같다.</summary>
        public static float SoundPitch(int index) => 1f + SoundPitchSpread * (2f * Mathf.Repeat(index * 0.618f, 1f) - 1f);

        /// <summary>앞 타격음에서 sinceLast 초 뒤에 tier 의 소리를 내도 되나. 더 센 것은 언제나 난다.</summary>
        public static bool CanPlaySound(float sinceLast, HitFeelTier tier, HitFeelTier lastTier) => tier > lastTier || sinceLast >= SoundGapSec;

        // ── 곡선(모두 나이 0 부터 · 범위 밖은 0) ──

        /// <summary>하얀 정도: 앞 절반은 그대로, 뒤 절반에 꺼진다.</summary>
        public static float Flash(float age, float sec, float peak)
        {
            if (!(age >= 0f) || age >= sec)
                return 0f;

            float half = sec * 0.5f;
            return age < half ? peak : peak * (1f - (age - half) / half);
        }

        /// <summary>밀린 거리: 빠르게 밀려 나갔다가 천천히 돌아온다(처음과 끝은 0).</summary>
        public static float Knock(float age, float sec, float distance)
        {
            if (!(age > 0f) || age >= sec)
                return 0f;

            float outSec = sec * KnockOutShare;
            if (age < outSec)
            {
                float left = 1f - age / outSec;
                return distance * (1f - left * left);
            }

            float back = (age - outSec) / (sec - outSec);
            return distance * (1f - Mathf.SmoothStep(0f, 1f, back));
        }

        /// <summary>멈칫이 풀린 뒤 남은 어긋남의 몫(1 → 0 · 처음 빠르고 끝이 느리다).</summary>
        public static float CatchUpLeft(float age)
        {
            if (!(age >= 0f) || age >= CatchUpSec)
                return 0f;

            float left = 1f - age / CatchUpSec;
            return left * left;
        }

        /// <summary>화면 흔들림(폭 1 기준): 처음에 가장 크고 점점 잦아든다.</summary>
        public static Vector2 Shake(float age, float sec)
        {
            float left = ShakeLeft(age, sec);
            if (left <= 0f)
                return Vector2.zero;

            float turn = age * ShakeHz * Mathf.PI * 2f;
            return new Vector2(Mathf.Cos(turn), 0.6f * Mathf.Sin(turn * 1.3f + 0.9f)) * left;
        }

        /// <summary>흔들림이 지금 얼마나 남았나(1 → 0). 새 흔들림이 진행 중인 센 흔들림을 끊지 못하게 견줄 때도 쓴다.</summary>
        public static float ShakeLeft(float age, float sec)
        {
            if (!(age >= 0f) || age >= sec)
                return 0f;

            float left = 1f - age / sec;
            return left * left;
        }

        /// <summary>밀려 보이는 쪽: 때린 곳 → 맞은 기사. 겹쳐 서 있으면 때린 기사 → 맞은 기사, 그것도 겹치면 오른쪽.</summary>
        public static Vector2 KnockDirection(Vector2 center, Vector2 striker, Vector2 target)
        {
            const float tooClose = 0.3f;
            Vector2 away = target - center;
            if (away.sqrMagnitude < tooClose * tooClose)
                away = target - striker;
            return away.sqrMagnitude < 0.0001f ? Vector2.right : away.normalized;
        }
    }
}

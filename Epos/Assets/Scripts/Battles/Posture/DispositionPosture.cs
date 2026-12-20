using Battles.Simulation;

namespace Battles.Posture
{
    /// <summary>
    /// 한 순간의 몸짓(표현 전용 — 기사 그림에만 얹는다 · 시뮬은 모른다).
    /// 자리 = 몸 높이의 몫 · 기울기 = 도(화면 기준 · + = 위가 왼쪽으로, 유니티 z 회전과 같은 쪽) · 크기 = 곱(발밑 기준).
    /// </summary>
    public readonly struct PostureSample
    {
        public static readonly PostureSample Identity = new PostureSample(0f, 0f, 0f, 1f, 1f);

        public readonly float OffsetX;
        public readonly float OffsetY;
        public readonly float Tilt;
        public readonly float ScaleX;
        public readonly float ScaleY;

        public PostureSample(float offsetX, float offsetY, float tilt, float scaleX, float scaleY)
        {
            OffsetX = offsetX;
            OffsetY = offsetY;
            Tilt = tilt;
            ScaleX = scaleX;
            ScaleY = scaleY;
        }

        /// <summary>몸짓의 세기를 weight 배로(0 = 몸짓 없음 · 1 = 그대로).</summary>
        public PostureSample Weighted(float weight)
        {
            return new PostureSample(OffsetX * weight, OffsetY * weight, Tilt * weight,
                1f + (ScaleX - 1f) * weight, 1f + (ScaleY - 1f) * weight);
        }

        /// <summary>두 몸짓을 겹친다(자리 · 기울기는 더하고 크기는 곱한다).</summary>
        public PostureSample Plus(in PostureSample other)
        {
            return new PostureSample(OffsetX + other.OffsetX, OffsetY + other.OffsetY, Tilt + other.Tilt,
                ScaleX * other.ScaleX, ScaleY * other.ScaleY);
        }

        public static PostureSample Lerp(in PostureSample a, in PostureSample b, float t)
        {
            return new PostureSample(a.OffsetX + (b.OffsetX - a.OffsetX) * t, a.OffsetY + (b.OffsetY - a.OffsetY) * t,
                a.Tilt + (b.Tilt - a.Tilt) * t, a.ScaleX + (b.ScaleX - a.ScaleX) * t, a.ScaleY + (b.ScaleY - a.ScaleY) * t);
        }
    }

    /// <summary>
    /// 성향 몸짓의 가장 싼 꼴(할 일 2-4 — 🔵 2026-12-07 «싸움 화면에 성향 몸짓을 가장 싼 꼴로 먼저»).
    /// 서 있을 때의 버릇(한 박자를 되풀이)과 걷기 시작할 때의 첫 동작. 먼저 다섯 성향만(보호 · 라인 고수 · 후방 유지 · 후퇴 거부 · 돌파).
    /// 서 있을 때의 버릇은 시험판 영지 화면의 대기 몸짓을 옮긴 것이다(그 그림은 몸 높이 4em — 1em = 몸 높이의 0.25).
    /// 시험판에서 머리 · 방패만 움직이던 것은 여기서 몸 전체의 작은 기울기 · 들썩임으로 옮겼다. 걷기 시작의 첫 동작은 새로 지었다. 값은 모두 ⚑.
    /// 몸 전체가 빨리 흔들리면 잔상처럼 여러 개로 보인다(12-20 플레이 판정) — 모든 열쇠는 아래 «빠르기 상한» 안에서만 움직이고,
    /// 그림에 얹을 때도 StepToward 로 한 번 더 막는다(하는 일이 바뀌거나 쓰러질 때 한 프레임에 건너뛰지 않게).
    /// </summary>
    public static class DispositionPosture
    {
        /// <summary>걷기 시작의 첫 동작 길이(초) ⚑.</summary>
        public const float WalkStartSec = 0.7f;
        /// <summary>움직이는 동안 버릇의 세기 ⚑(시험판: 버릇은 쉴 때도 일할 때도 — 다만 걸음에 묻히지 않을 만큼만).</summary>
        public const float MovingWeight = 0.3f;

        /// <summary>빠르기 상한 ⚑ — 자리(몸 높이의 몫 / 초) · 기울기(도 / 초) · 크기(배 / 초). 이보다 빠르면 잔상처럼 겹쳐 보인다.</summary>
        public const float MaxOffsetPerSec = 0.12f;
        public const float MaxTiltPerSec = 30f;
        public const float MaxScalePerSec = 0.25f;

        private const float MinBeatSec = 3.6f;   // ⚑ 시험판 기본 4초 · 기사마다 조금씩 다르게
        private const float BeatSpreadSec = 0.8f;

        private readonly struct Key
        {
            public readonly float Time;
            public readonly PostureSample Pose;

            public Key(float time, float offsetX, float offsetY, float tilt, float scaleX = 1f, float scaleY = 1f)
            {
                Time = time;
                Pose = new PostureSample(offsetX, offsetY, tilt, scaleX, scaleY);
            }
        }

        // ── 서 있을 때의 버릇(한 박자 = 0 → 1) ─────────────────────────────

        // 숨쉬기: 발밑 기준으로 살짝 늘었다 돌아온다(시험판 기본 버릇).
        private static readonly Key[] Breathe =
        {
            new Key(0f, 0f, 0f, 0f), new Key(0.5f, 0f, 0f, 0f, 1.02f, 1.045f), new Key(1f, 0f, 0f, 0f),
        };

        // 보호: 좌우를 한 번씩 둘러보고, 문득 몸을 세워 살핀다(솟았다 눌림).
        private static readonly Key[] ProtectGlance =
        {
            new Key(0f, 0f, 0f, 0f), new Key(0.56f, 0f, 0f, 0f), new Key(0.68f, 0f, 0.03f, 0f, 0.99f, 1.025f),
            new Key(0.8f, 0f, 0f, 0f, 1.015f, 0.985f), new Key(0.88f, 0f, 0f, 0f), new Key(1f, 0f, 0f, 0f),
        };

        private static readonly Key[] ProtectLook =
        {
            new Key(0f, 0f, 0f, 0f), new Key(0.06f, 0f, 0f, 0f), new Key(0.16f, -0.012f, 0f, 2f), new Key(0.24f, -0.012f, 0f, 2f),
            new Key(0.36f, 0.012f, 0f, -2f), new Key(0.44f, 0.012f, 0f, -2f), new Key(0.54f, 0f, 0f, 0f), new Key(1f, 0f, 0f, 0f),
        };

        // 라인 고수: 깊게 숨쉬다 한 번씩 버티어 선다(시험판의 방패 들기를 몸 전체의 다잡기로).
        private static readonly Key[] HoldLineBrace =
        {
            new Key(0f, 0f, 0f, 0f), new Key(0.66f, 0f, 0f, 0f), new Key(0.78f, 0f, 0.015f, 0f, 0.995f, 1.012f),
            new Key(0.9f, 0f, -0.002f, 0f, 1.018f, 0.982f), new Key(1f, 0f, 0f, 0f),
        };

        // 후방 유지: 숨쉬기 없이 천천히 좌우를 훑는다.
        private static readonly Key[] RearguardScan =
        {
            new Key(0f, -0.012f, 0f, 3f), new Key(0.5f, 0.012f, 0f, -3f), new Key(1f, -0.012f, 0f, 3f),
        };

        // 후퇴 거부: 발을 두 번 구르고 땅에 박듯 눌러 선다(시험판은 곧게였으나 꺾이는 곳에서 튀어 보여 부드럽게).
        private static readonly Key[] NoRetreatPlant =
        {
            new Key(0f, 0f, 0f, 0f), new Key(0.08f, 0f, 0.015f, 0f), new Key(0.14f, 0f, 0f, 0f), new Key(0.22f, 0f, 0.015f, 0f),
            new Key(0.28f, 0f, 0f, 0f), new Key(0.34f, 0f, 0f, 0f, 1.03f, 0.97f), new Key(0.42f, 0f, 0f, 0f), new Key(1f, 0f, 0f, 0f),
        };

        // 돌파: 가만있지 못하고 좌우로 서성인다(가는 쪽으로 기울고 가운데서 들썩).
        private static readonly Key[] BreakthroughPace =
        {
            new Key(0f, -0.06f, 0f, 3f), new Key(0.25f, 0f, 0.02f, 0f), new Key(0.5f, 0.06f, 0f, -3f),
            new Key(0.75f, 0f, 0.02f, 0f), new Key(1f, -0.06f, 0f, 3f),
        };

        // ── 걷기 시작할 때의 첫 동작(0 → 1 = WalkStartSec) ⚑ 새로 지음 ─────────
        // 자리 X · 기울기는 «앞 = 바라보는 쪽» 기준으로 적는다(+ 자리 = 앞으로 · + 기울기 = 앞으로 숙임). 화면 기준으로는 Facing 에서 바꾼다.

        // 돌파: 웅크렸다 앞으로 튀어 나간다.
        private static readonly Key[] BreakthroughStart =
        {
            new Key(0f, 0f, 0f, 0f), new Key(0.25f, 0f, -0.005f, 0f, 1.02f, 0.975f), new Key(0.6f, 0.018f, 0.008f, 4f, 0.99f, 1.015f), new Key(1f, 0f, 0f, 0f),
        };

        // 보호: 떠나기 전에 뒤(지킬 아군 쪽)를 한 번 돌아본다.
        private static readonly Key[] ProtectStart =
        {
            new Key(0f, 0f, 0f, 0f), new Key(0.4f, -0.01f, 0.012f, -3f), new Key(1f, 0f, 0f, 0f),
        };

        // 라인 고수: 무겁게 내려앉았다가 뗀다.
        private static readonly Key[] HoldLineStart =
        {
            new Key(0f, 0f, 0f, 0f), new Key(0.4f, 0f, -0.006f, 0f, 1.025f, 0.97f), new Key(1f, 0f, 0f, 0f),
        };

        // 후방 유지: 나서기를 망설이듯 몸이 뒤로 젖힌다.
        private static readonly Key[] RearguardStart =
        {
            new Key(0f, 0f, 0f, 0f), new Key(0.4f, -0.015f, 0f, -3.5f), new Key(1f, 0f, 0f, 0f),
        };

        // 후퇴 거부: 한 번 구르고 앞으로 숙여 나선다.
        private static readonly Key[] NoRetreatStart =
        {
            new Key(0f, 0f, 0f, 0f), new Key(0.25f, 0f, 0.012f, 0f), new Key(0.5f, 0f, 0f, 0f, 1.02f, 0.98f),
            new Key(0.75f, 0.01f, 0f, 3f), new Key(1f, 0f, 0f, 0f),
        };

        /// <summary>몸짓이 있는 성향인가(지금은 다섯 — 남은 다섯은 판정 뒤에).</summary>
        public static bool HasPosture(BattleDisposition disposition)
        {
            switch (disposition)
            {
                case BattleDisposition.Protect:
                case BattleDisposition.HoldLine:
                case BattleDisposition.Rearguard:
                case BattleDisposition.NoRetreat:
                case BattleDisposition.Breakthrough:
                    return true;
                default:
                    return false;
            }
        }

        /// <summary>하는 일에 따른 버릇의 세기: 서 있으면 1 · 걷거나 쫓으면 MovingWeight · 치기 · 막기 · 대시 · 물러섬 · 쓰러짐은 0.</summary>
        public static float WeightFor(BattleUnitActivity activity)
        {
            switch (activity)
            {
                case BattleUnitActivity.Idle:
                    return 1f;
                case BattleUnitActivity.Moving:
                case BattleUnitActivity.Chasing:
                    return MovingWeight;
                default:
                    return 0f;
            }
        }

        /// <summary>걷기(첫 동작을 띄울 만한 움직임)인가.</summary>
        public static bool IsWalking(BattleUnitActivity activity)
        {
            return activity == BattleUnitActivity.Moving || activity == BattleUnitActivity.Chasing;
        }

        /// <summary>유닛마다 박자(초) — 모두가 같은 박자로 움직이지 않게. 같은 번호면 늘 같다.</summary>
        public static float BeatSec(int unitId)
        {
            return MinBeatSec + BeatSpreadSec * Fraction(unitId * 0.618034f);
        }

        /// <summary>유닛마다 박자의 시작점(0~1) — 같은 성향끼리도 엇갈리게.</summary>
        public static float PhaseOffset(int unitId)
        {
            return Fraction(unitId * 0.371f);
        }

        /// <summary>서 있을 때의 버릇 한 순간. phase = 박자 안의 자리(0~1 · 넘으면 되풀이). 몸짓이 없는 성향이면 Identity.</summary>
        public static PostureSample Habit(BattleDisposition disposition, float phase)
        {
            float t = Fraction(phase);
            switch (disposition)
            {
                case BattleDisposition.Protect:
                    return Evaluate(ProtectGlance, t).Plus(Evaluate(ProtectLook, t));
                case BattleDisposition.HoldLine:
                    return Evaluate(Breathe, t).Plus(Evaluate(HoldLineBrace, t));
                case BattleDisposition.Rearguard:
                    return Evaluate(RearguardScan, t);
                case BattleDisposition.NoRetreat:
                    return Evaluate(NoRetreatPlant, t);
                case BattleDisposition.Breakthrough:
                    return Evaluate(BreakthroughPace, t);
                default:
                    return PostureSample.Identity;
            }
        }

        /// <summary>
        /// 걷기 시작의 첫 동작 한 순간. progress = 0~1(1 이상이면 Identity). facingSign = 바라보는 쪽(+1 오른쪽 · −1 왼쪽).
        /// 화면 기준으로 바꿔 돌려준다(앞으로 숙임 = 바라보는 쪽으로 위가 기운다).
        /// </summary>
        public static PostureSample WalkStart(BattleDisposition disposition, float progress, float facingSign)
        {
            if (progress < 0f || progress >= 1f)
                return PostureSample.Identity;

            Key[] keys;
            switch (disposition)
            {
                case BattleDisposition.Protect: keys = ProtectStart; break;
                case BattleDisposition.HoldLine: keys = HoldLineStart; break;
                case BattleDisposition.Rearguard: keys = RearguardStart; break;
                case BattleDisposition.NoRetreat: keys = NoRetreatStart; break;
                case BattleDisposition.Breakthrough: keys = BreakthroughStart; break;
                default: return PostureSample.Identity;
            }

            var forward = Evaluate(keys, progress);
            float sign = facingSign < 0f ? -1f : 1f;
            // 앞으로 숙임(+)은 바라보는 쪽으로 위가 기우는 것: 오른쪽을 보면 시계 방향(유니티 z −).
            return new PostureSample(forward.OffsetX * sign, forward.OffsetY, -forward.Tilt * sign, forward.ScaleX, forward.ScaleY);
        }

        /// <summary>
        /// 그림에 얹힌 몸짓(current)을 바라는 몸짓(target)으로 한 프레임만큼 옮긴다 — 어느 값도 빠르기 상한보다 빨리 바뀌지 않는다.
        /// 하는 일이 바뀌거나 첫 동작이 잘리거나 쓰러져도 한 프레임에 건너뛰지 않는다.
        /// </summary>
        public static PostureSample StepToward(in PostureSample current, in PostureSample target, float deltaTime)
        {
            if (!(deltaTime > 0f))
                return current;

            float offsetStep = MaxOffsetPerSec * deltaTime;
            float tiltStep = MaxTiltPerSec * deltaTime;
            float scaleStep = MaxScalePerSec * deltaTime;
            return new PostureSample(
                MoveTowards(current.OffsetX, target.OffsetX, offsetStep),
                MoveTowards(current.OffsetY, target.OffsetY, offsetStep),
                MoveTowards(current.Tilt, target.Tilt, tiltStep),
                MoveTowards(current.ScaleX, target.ScaleX, scaleStep),
                MoveTowards(current.ScaleY, target.ScaleY, scaleStep));
        }

        /// <summary>두 몸짓이 같은가(그림을 원래대로 돌려도 되는가).</summary>
        public static bool IsSame(in PostureSample a, in PostureSample b)
        {
            const float Epsilon = 1e-4f;
            return System.Math.Abs(a.OffsetX - b.OffsetX) < Epsilon && System.Math.Abs(a.OffsetY - b.OffsetY) < Epsilon
                && System.Math.Abs(a.Tilt - b.Tilt) < Epsilon * 10f
                && System.Math.Abs(a.ScaleX - b.ScaleX) < Epsilon && System.Math.Abs(a.ScaleY - b.ScaleY) < Epsilon;
        }

        private static float MoveTowards(float current, float target, float maxDelta)
        {
            float delta = target - current;
            return System.Math.Abs(delta) <= maxDelta ? target : current + System.Math.Sign(delta) * maxDelta;
        }

        // 열쇠 사이를 부드럽게(양끝 느리게 — 꺾이는 곳 없이).
        private static PostureSample Evaluate(Key[] keys, float t)
        {
            if (t <= keys[0].Time)
                return keys[0].Pose;

            for (int i = 1; i < keys.Length; i++)
            {
                if (t > keys[i].Time)
                    continue;

                float span = keys[i].Time - keys[i - 1].Time;
                float u = span > 0f ? (t - keys[i - 1].Time) / span : 1f;
                u = u * u * (3f - 2f * u);
                return PostureSample.Lerp(keys[i - 1].Pose, keys[i].Pose, u);
            }

            return keys[keys.Length - 1].Pose;
        }

        private static float Fraction(float value)
        {
            float fraction = value - (float)System.Math.Floor(value);
            return fraction < 0f ? 0f : fraction >= 1f ? 0f : fraction;
        }
    }
}

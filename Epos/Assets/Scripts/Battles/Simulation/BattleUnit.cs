using System.Collections.Generic;
using UnityEngine;

namespace Battles.Simulation
{
    /// <summary>편. 다른 편끼리만 서로 겨눈다.</summary>
    public enum BattleTeam
    {
        Ally = 0,
        Enemy = 1,
    }

    /// <summary>유닛이 이번 틱에 하는 일. 표현(BattleUnitPresenter)은 이것을 보고 그림(Idle · Run · Skill01)을 고른다.</summary>
    public enum BattleUnitActivity
    {
        /// <summary>서 있음 — 표적 없음 · 사거리 안에서 다음 휘두르기를 기다림 · 쫓아갈 수 없음(속도 0).</summary>
        Idle = 0,
        /// <summary>이동 입력으로 직접 움직임(공격하지 않는다).</summary>
        Moving = 1,
        /// <summary>표적에게 사거리까지 다가감.</summary>
        Chasing = 2,
        /// <summary>휘두르는 중(서서 휘두름). 이동 입력만 끊을 수 있다.</summary>
        Attacking = 3,
        /// <summary>전투 불능(HP 0 · 사망 아님). 자리에 남지만 아무것도 하지 않고 표적이 되지 않는다. 되돌릴 수 없다.</summary>
        Down = 4,
        /// <summary>강공격 준비(예고 중 · 경직) — 서서 표적을 본다. 맞기 직전(기본 공격의 «피해 시점»만큼 앞)부터는 Attacking 이 된다.</summary>
        Charging = 5,
        /// <summary>자기를 노린 강공격을 막는 중 — 서서 공격자를 보고 공격하지 않는다.</summary>
        Blocking = 6,
        /// <summary>대시 중 — 공격자에게서 멀어지는 쪽으로 빠르게 나아간다(무적 아님 — 맞는 순간의 거리로만 피한다).
        /// 대시가 끝난 뒤 그 강공격이 맞거나 끊길 때까지는 Idle 로 서서 공격자를 본다(다시 걸어 들어가지 않는다).</summary>
        Dashing = 7,
        /// <summary>물러서는 중(성향 판단 — 판단 명세 2-6) — 물러설 자리로 달려가고 공격하지 않는다. 자리에 닿으면 Idle 로 선다.</summary>
        Retreating = 8,
    }

    /// <summary>
    /// 시뮬 유닛 하나의 값과 상태. 바깥(표현 · 시험)에는 읽기만 열고, 바꾸는 것은 BattleSimulation 뿐이다(internal).
    /// 능력치는 등록할 때 정리하고 틱 단위로 바꿔 고정한다(그 뒤 인스펙터 값을 다시 읽지 않는다).
    /// </summary>
    public sealed class BattleUnit
    {
        public const int NoId = -1;

        // 이보다 짧은(길이 0.01 미만) 방향 · 이동 입력은 '없음'으로 본다. Facing 의 문턱과 같다.
        internal const float MinDirectionSqrLength = 0.0001f;

        private const float MinAttackRange = 0.1f;
        // 무게가 0 이하 · NaN · 무한대일 때 쓰는 값.
        private const float DefaultMass = 1f;
        // 초 → 틱 변환 상한(1시간). 잘못 넣은 큰 값이 int 를 넘치지 않게.
        private const float MaxSeconds = 3600f;

        // ── 고정 값(등록 때 정해짐) ──
        public int Id { get; }
        public BattleTeam Team { get; }
        public int MaxHp { get; }
        public int AttackDamage { get; }
        public float AttackRange { get; }
        public float MoveSpeedPerTick { get; }
        public int AttackHitTicks { get; }
        public int AttackDurationTicks { get; }
        public int AttackIntervalTicks { get; }
        /// <summary>몸 반경. 0 이면 겹침을 따지지 않는다.</summary>
        public float BodyRadius { get; }
        /// <summary>무게(0 보다 크다). 겹침을 풀 때 무거운 쪽이 덜 밀린다.</summary>
        public float Mass { get; }

        /// <summary>방어술 · 민첩(1~20 으로 자른 값).</summary>
        public int GuardArt { get; }
        public int Nimble { get; }
        public BattlePassive Passive { get; }

        /// <summary>성향(선택만 기울인다 — 능력치를 바꾸지 않는다). None 이면 판단 6단계를 쓰지 않는다.</summary>
        public BattleDisposition Disposition { get; }

        /// <summary>대담성 · 승부욕 · 판단력(1~20 으로 자른 값 — 선택만 바꾼다).</summary>
        public int Boldness { get; }
        public int Tenacity { get; }
        public int Judgment { get; }

        /// <summary>맡은 임무(판 동안 안 바뀐다). None 이면 임무 없음.</summary>
        public BattleMission Mission { get; }

        /// <summary>지금 팀 방침(시뮬이 편 전체에 같은 값을 둔다 — BattleSimulation.TryChangePolicy).</summary>
        public TeamPolicy Policy { get; internal set; } = TeamPolicy.None;

        /// <summary>강공격 간격(틱). 0 이면 강공격을 하지 않는다.</summary>
        public int HeavyAttackCooldownTicks { get; }
        /// <summary>강공격 휘두르기 시작 → 맞는 때(틱 · 예고 길이) · 휘두르기 전체 길이(틱 · 예고 + 뒤 굳음).</summary>
        public int HeavyHitTicks { get; }
        public int HeavyDurationTicks { get; }
        /// <summary>강공격 한 번의 피해(막기 · 패링 전).</summary>
        public int HeavyDamage { get; }
        /// <summary>강공격이 닿는 거리 — 맞는 순간 표적이 이보다 멀면 빗나간다.</summary>
        public float HeavyReach { get; }

        /// <summary>막았을 때 받는 피해 배율(방어술) · 대시 거리(민첩) · 패링 성공률(방어술 × 민첩).</summary>
        public float BlockDamageScale { get; }
        public float DashDistance { get; }
        public float ParryChance { get; }
        /// <summary>패링 성공률의 천분율(누적 셈은 정수로 한다 — 실수 오차로 경계에서 성공 · 실패가 갈리지 않게).</summary>
        internal int ParryChancePermille { get; }

        /// <summary>공격력이 0 이면 표적을 고르지도 공격하지도 않는다(허수아비).</summary>
        public bool CanAttack => AttackDamage > 0;

        /// <summary>강공격을 하는 유닛인가.</summary>
        public bool HasHeavyAttack => HeavyAttackCooldownTicks > 0 && CanAttack;

        /// <summary>액티브 스킬 간격(틱 · 0 = 없음) · 한 번의 피해.</summary>
        public int SkillCooldownTicks { get; }
        public int SkillDamage { get; }

        /// <summary>액티브 스킬을 가진 유닛인가.</summary>
        public bool HasSkill => SkillCooldownTicks > 0 && SkillDamage > 0 && CanAttack;

        /// <summary>액티브 스킬에 맞은 적을 미는 거리.</summary>
        public float SkillKnockback { get; }

        /// <summary>궁극기 값.</summary>
        public UltimateSpec Ultimate { get; }

        /// <summary>궁극기를 가진 유닛인가.</summary>
        public bool HasUltimate => Ultimate.IsValid && CanAttack;

        // ── 상태(바깥에서는 읽기만) ──
        public Vector2 Position { get; internal set; }
        public int Hp { get; internal set; }
        public bool IsDown { get; internal set; }

        /// <summary>지금 표적 번호. 없으면 NoId.</summary>
        public int TargetId { get; internal set; } = NoId;
        /// <summary>이 틱이 시작될 때의 표적 번호. 다른 유닛의 표적은 판단 중에 이것으로만 본다(결과가 등록 순서에 기대지 않게).</summary>
        internal int TargetIdAtTickStart { get; set; } = NoId;
        public BattleUnitActivity Activity { get; internal set; } = BattleUnitActivity.Idle;

        /// <summary>
        /// 표현이 바라볼 쪽(이동 축 · 표적 쪽, 크기 무관). 판정에는 쓰지 않는다.
        /// 처음엔 상대 진영 쪽 — 🔵 «좌 = 아군 · 우 = 적»(확정 원리 화면)이라 아군은 오른쪽(+x), 적은 왼쪽(−x)을 보고 서로 마주 선다.
        /// </summary>
        public Vector2 LookDirection { get; private set; } = Vector2.zero;

        /// <summary>궁극기 예고 · 발동(표현이 읽는다). 예고 중이 아니면 UltGoTick = NoTick.</summary>
        public int UltStartTick { get; internal set; } = NoTick;
        public int UltGoTick { get; internal set; } = NoTick;
        public Vector2 UltAim { get; internal set; }
        public int UltTargetId { get; internal set; } = NoId;
        /// <summary>궁극기 예고 중인가.</summary>
        public bool IsUltTelegraphing => UltGoTick != NoTick;

        /// <summary>액티브 스킬 · 궁극기를 쓸 수 있게 되는 틱(판에 넣을 때 첫 사용 대기 · 쓴 뒤에는 쿨을 건다).</summary>
        public int NextSkillTick { get; internal set; }
        public int NextUltTick { get; internal set; }
        /// <summary>그 틱까지 기다리는 전체 길이(틱 — 첫 사용 대기 또는 쿨 · 표현이 쿨 고리를 그린다). 이 판에서 쓰지 않으면 NoTick.</summary>
        public int SkillWaitTicks { get; internal set; } = NoTick;
        public int UltWaitTicks { get; internal set; } = NoTick;

        /// <summary>휘두르기를 시작할 때마다 1 늘어난다. 표현이 연달아 시작된 휘두르기를 놓치지 않고 처음부터 다시 튼다.</summary>
        public int AttackSerial { get; internal set; }
        /// <summary>액티브 스킬을 쓸 때마다 1 오른다(표현이 «새 스킬»을 알아보는 번호).</summary>
        public int SkillSerial { get; internal set; }

        /// <summary>액티브가 준비됐는데 궁극기 때문에 아끼는 중(지난 틱의 판단 — 표현이 «아끼는 중»을 그린다).</summary>
        public bool IsSavingSkill { get; internal set; }

        /// <summary>이동 입력(정리된 값). 0 이 아니면 공격하지 않고 이 쪽으로 움직인다.</summary>
        public Vector2 MoveInput { get; internal set; } = Vector2.zero;
        public bool HasMoveInput => MoveInput.sqrMagnitude > 0f;

        /// <summary>막고 있는 강공격의 공격자 번호. 막지 않으면 NoId.</summary>
        public int BlockThreatId { get; internal set; } = NoId;
        public bool IsBlocking => BlockThreatId != NoId;

        /// <summary>대시로 피하는 중인 강공격의 공격자 번호(대시가 끝난 뒤에도 그 강공격이 맞거나 끊길 때까지). 아니면 NoId.</summary>
        public int EvadeThreatId { get; internal set; } = NoId;
        public bool IsEvading => EvadeThreatId != NoId;

        /// <summary>비켜서기로 한 궁극기를 쓴 유닛 번호(그 궁극기가 끝날 때까지 — 범위 밖에 나온 뒤에는 하던 일을 하되 다시 들어가지 않는다). 아니면 NoId.</summary>
        public int DodgeUltCasterId { get; internal set; } = NoId;
        public bool IsDodgingUltimate => DodgeUltCasterId != NoId;
        /// <summary>이번 틱에 궁극기 범위 안이라 밖으로 달리는 중인가(새 공격 · 스킬 · 궁극기를 시작하지 않는다).</summary>
        public bool IsEscapingUltimate { get; internal set; }

        /// <summary>지금 의도의 이유(성향이 있는 유닛만 — 없으면 늘 Nearest). Intent 이벤트의 Value 와 같다.</summary>
        public IntentReason IntentReason { get; internal set; } = IntentReason.Nearest;

        /// <summary>물러서는 중인가(성향 판단). 물러설 자리로 가고 공격하지 않는다.</summary>
        public bool IsRetreating { get; internal set; }
        /// <summary>물러설 자리(물러섬을 시작할 때 정한다).</summary>
        public Vector2 RetreatPoint { get; internal set; } = Vector2.zero;

        /// <summary>처음 자리(배치된 자리 · 안 바뀜). 진형 안의 내 칸 = 처음 자리 + 팀의 진형 이동량(판단 명세 2-10).</summary>
        public Vector2 AnchorPosition { get; }
        /// <summary>표적 없이 갈 곳으로 가는 의도(성향 판단 — 칸 · 곁 · 뒤). 아니면 None.</summary>
        public StayMode StayMode { get; internal set; } = StayMode.None;
        /// <summary>보호 우선의 «앞줄» 상태(곁이면 거짓 · 처음 = 참 — 개전 때는 적이 멀다). 다른 성향은 늘 참.</summary>
        public bool GuardFront { get; internal set; } = true;
        /// <summary>보호 우선이 지키는 아군 번호(지난 판단 때). 없으면 NoId.</summary>
        public int WardId { get; internal set; } = NoId;

        /// <summary>지금 휘두르는 강공격이 맞을 틱. 강공격 준비 중이 아니면(기본 공격 · 이미 맞음 · 휘두르지 않음) NoTick.</summary>
        public int HeavyHitTick => IsSwinging && IsHeavySwing && !HasHitThisSwing ? SwingStartTick + HeavyHitTicks : NoTick;

        public const int NoTick = -1;

        // ── 진행 값(BattleSimulation 전용 · 시간은 틱) ──
        internal int DecideAtTick { get; set; }
        internal bool IsSwinging { get; set; }
        internal int SwingStartTick { get; set; }
        internal bool HasHitThisSwing { get; set; }
        internal int NextAttackTick { get; set; }
        internal int LastAttackerId { get; set; } = NoId;
        internal Vector2 PlannedStep { get; set; } = Vector2.zero;
        internal Vector2 OverlapPush { get; set; } = Vector2.zero;

        // 강공격: 지금 휘두르기가 강공격인가 · 다음 강공격을 시작할 수 있는 틱.
        internal bool IsHeavySwing { get; set; }
        internal int NextHeavyTick { get; set; }
        // 막기: 막는 강공격의 휘두르기 번호(공격자의 AttackSerial) · 다음 막기를 시작할 수 있는 틱.
        internal int BlockThreatSerial { get; set; }
        internal int NextBlockTick { get; set; }
        // 대시: 피하는 강공격의 휘두르기 번호 · 이 틱 전까지 대시 중 · 한 틱에 나아가는 만큼 · 다음 대시를 시작할 수 있는 틱.
        internal int EvadeThreatSerial { get; set; }
        internal int DashEndTick { get; set; }
        internal Vector2 DashStepPerTick { get; set; } = Vector2.zero;
        internal int NextDashTick { get; set; }
        // 비켜서기로 한 궁극기의 예고가 시작된 틱(같은 유닛의 다음 궁극기와 가린다).
        internal int DodgeUltStartTick { get; set; } = NoTick;
        // 비켜서기로 한 뒤에 궁극기 · 호응을 맞았는가(맞았으면 비켜선 것으로 알리지 않는다).
        internal bool WasHitWhileDodging { get; set; }
        // 이미 대응한 강공격(공격자 번호 · 휘두르기 번호) — 같은 위협에는 한 번만(이어 달리지 않음).
        internal int RespondedThreatId { get; set; } = NoId;
        internal int RespondedThreatSerial { get; set; }
        // 패링의 누적 셈(운 없음 🔵 3-22 · 천분율 정수): 시도마다 성공률을 더해 1000 이상이면 성공하고 1000 을 뺀다.
        // 판 시작 값은 HeavyAttackRules.ParryChargeStart(⚑ 0.5 = 통과 같은 꼴). 한 판 시도가 적으면(막기 쿨 5초 · 2~4번)
        // 민첩 10 과 3 이 첫 세 번에서 똑같이 «실패 · 성공 · 실패»라 한 판 안에서는 잘 갈리지 않는다(통 73216e0 의 흠 그대로 ⚑).
        internal int ParryCharge { get; set; }
        // 받아쳐진 뒤 이 틱 전까지 굳어 아무것도 하지 않는다(이동 입력도 받지 않는다).
        internal int StaggerEndTick { get; set; }
        // 물러섬: 시작한 틱 · 이 틱에 끝난다 · 다음 물러섬을 시작할 수 있는 틱(끝난 뒤 쿨). 물러선 적이 없으면 NoTick.
        internal int RetreatStartTick { get; set; } = NoTick;
        internal int RetreatEndTick { get; set; } = NoTick;
        internal int NextRetreatTick { get; set; }
        // 거리 두기(원거리): 이 틱 전까지 KitePoint 로 걷는다 · 다음 거리 두기를 잴 수 있는 틱.
        internal int KiteEndTick { get; set; }
        internal Vector2 KitePoint { get; set; }
        internal int NextKiteTick { get; set; }

        /// <summary>지금 휘두르기의 맞는 때 · 전체 길이(틱) — 강공격이면 강공격 값.</summary>
        internal int SwingHitTicks => IsHeavySwing ? HeavyHitTicks : AttackHitTicks;
        internal int SwingDurationTicks => IsHeavySwing ? HeavyDurationTicks : AttackDurationTicks;

        internal bool IsDashing(int now) => now < DashEndTick;
        internal bool IsStaggered(int now) => now < StaggerEndTick;
        internal bool IsKiting(int now) => now < KiteEndTick;

        // 밀려남(스킬 · 궁극기에 맞음): 이 틱 전까지 틱마다 KnockStepPerTick 만큼 밀린다(제 걸음 대신).
        internal int KnockEndTick { get; set; }
        internal Vector2 KnockStepPerTick { get; set; } = Vector2.zero;
        internal bool IsKnocked(int now) => now < KnockEndTick;

        // 궁극기: 내려찍기는 UltLeapTick 부터 조준점으로 뛰어든다 · 돌진은 ChargeEndTick 전까지 달리고 RecoverEndTick 전까지 숨 고르기.
        internal int UltLeapTick { get; set; } = NoTick;
        internal Vector2 UltLeapStepPerTick { get; set; } = Vector2.zero;
        internal int ChargeEndTick { get; set; }
        internal Vector2 ChargeStepPerTick { get; set; } = Vector2.zero;
        internal int RecoverEndTick { get; set; }
        internal readonly List<int> ChargeHitIds = new List<int>(4);
        internal bool IsCharging(int now) => now < ChargeEndTick;
        /// <summary>궁극기 때문에 다른 일을 못 하는 때(예고 · 돌진 · 숨 고르기).</summary>
        internal bool IsUltBusy(int now) => UltGoTick != NoTick || now < ChargeEndTick || now < RecoverEndTick;
        /// <summary>
        /// 틱 now 가 시작될 때(= 지난 틱이 끝났을 때) 물러서는 중이었나. 다른 유닛의 물러섬은 이것으로만 본다 —
        /// 같은 틱에 앞 번호가 시작한 물러섬을 뒷 번호가 보면 결과가 등록 순서에 기댄다.
        /// </summary>
        internal bool WasRetreatingAtTickStart(int now) => RetreatStartTick != NoTick && RetreatStartTick < now && now <= RetreatEndTick;

        internal BattleUnit(int id, BattleTeam team, Vector2 position, BattleUnitStats stats, int ticksPerSecond, int currentTick)
            : this(id, team, position, stats, ticksPerSecond, currentTick, HeavyAttackRules.Default)
        {
        }

        internal BattleUnit(int id, BattleTeam team, Vector2 position, BattleUnitStats stats, int ticksPerSecond, int currentTick,
            in HeavyAttackRules heavyRules)
        {
            ticksPerSecond = Mathf.Max(1, ticksPerSecond);

            Id = id;
            Team = team;
            Position = position;
            AnchorPosition = position;

            MaxHp = Mathf.Max(1, stats.MaxHp);
            Hp = MaxHp;
            AttackDamage = Mathf.Max(0, stats.AttackDamage);
            AttackRange = Mathf.Max(MinAttackRange, FiniteNonNegative(stats.AttackRange));
            MoveSpeedPerTick = FiniteNonNegative(stats.MoveSpeed) / ticksPerSecond;
            BodyRadius = FiniteNonNegative(stats.BodyRadius);
            Mass = stats.Mass > 0f && !float.IsInfinity(stats.Mass) ? stats.Mass : DefaultMass;

            // 휘두르기는 최소 1틱, 피해는 휘두르기가 끝나기 전, 간격은 휘두르기보다 짧지 않다.
            AttackDurationTicks = Mathf.Max(1, SecondsToTicks(stats.AttackDurationSec, ticksPerSecond));
            AttackHitTicks = Mathf.Clamp(SecondsToTicks(stats.AttackHitSec, ticksPerSecond), 0, AttackDurationTicks - 1);
            AttackIntervalTicks = Mathf.Max(AttackDurationTicks, SecondsToTicks(stats.AttackIntervalSec, ticksPerSecond));

            // 처음엔 상대 진영 쪽을 본다(아군 → 오른쪽 · 적 → 왼쪽).
            LookDirection = team == BattleTeam.Ally ? Vector2.right : Vector2.left;

            // 등록한 다음 틱에 바로 표적을 고르고, 바로 휘두를 수 있다.
            DecideAtTick = currentTick;
            NextAttackTick = currentTick;

            // ── 강공격 · 막기 · 대시 · 패링 ──
            GuardArt = DefenseMath.ClampSkill(stats.GuardArt);
            Nimble = DefenseMath.ClampSkill(stats.Nimble);
            Passive = stats.Passive;
            Disposition = (uint)stats.Disposition < JudgementRules.DispositionCount ? stats.Disposition : BattleDisposition.None;
            Boldness = DefenseMath.ClampSkill(stats.Boldness);
            Tenacity = DefenseMath.ClampSkill(stats.Tenacity);
            Judgment = DefenseMath.ClampSkill(stats.Judgment);
            Mission = (uint)stats.Mission < JudgementRules.MissionCount ? stats.Mission : BattleMission.None;

            HeavyAttackCooldownTicks = SecondsToTicks(stats.HeavyAttackCooldownSec, ticksPerSecond);
            // 맞는 때는 최소 1틱 뒤 · 뒤 굳음은 최소 1틱(맞는 틱이 휘두르기가 끝나기 전에 오게).
            HeavyHitTicks = Mathf.Max(1, SecondsToTicks(heavyRules.WindupSec, ticksPerSecond));
            HeavyDurationTicks = HeavyHitTicks + Mathf.Max(1, SecondsToTicks(heavyRules.RecoverySec, ticksPerSecond));
            HeavyDamage = Mathf.Max(0, DefenseMath.RoundHalfUp(AttackDamage * FiniteNonNegative(heavyRules.DamageScale)));
            HeavyReach = AttackRange * Mathf.Max(1f, FiniteNonNegative(heavyRules.ReachScale));

            BlockDamageScale = DefenseMath.BlockDamageScale(GuardArt);
            DashDistance = DefenseMath.DashDistance(FiniteNonNegative(heavyRules.DashDistance), Nimble);
            ParryChance = DefenseMath.ParryChance(GuardArt, Nimble);
            ParryChancePermille = DefenseMath.ToPermille(ParryChance);
            ParryCharge = DefenseMath.ToPermille(heavyRules.ParryChargeStart);

            // 첫 강공격은 판 시작 뒤 한 간격이 지나서(⚑ — 판이 강공격으로 열리지 않게).
            NextHeavyTick = currentTick + HeavyAttackCooldownTicks;

            SkillCooldownTicks = SecondsToTicks(stats.SkillCooldownSec, ticksPerSecond);
            SkillDamage = Mathf.Max(0, stats.SkillDamage);
            SkillKnockback = stats.SkillKnockback;
            Ultimate = stats.Ultimate;
        }

        /// <summary>이 유닛이 other 를 겨눌 수 있는가: 자기가 아니고 · 다른 편이고 · 전투 불능이 아니다.</summary>
        public bool CanTarget(BattleUnit other)
        {
            return other != null && other != this && other.Team != Team && !other.IsDown;
        }

        internal void LookToward(Vector2 direction)
        {
            if (direction.sqrMagnitude > MinDirectionSqrLength)
                LookDirection = direction;
        }

        /// <summary>초 → 틱(반올림). 0 · 음수 · NaN 은 0, 너무 큰 값(무한대 포함)은 MaxSeconds 로 자른다.</summary>
        internal static int SecondsToTicks(float seconds, int ticksPerSecond)
        {
            if (!(seconds > 0f))
                return 0;

            return Mathf.RoundToInt(Mathf.Min(seconds, MaxSeconds) * ticksPerSecond);
        }

        // 음수 · NaN · 무한대는 0.
        private static float FiniteNonNegative(float value)
        {
            return value > 0f && !float.IsInfinity(value) ? value : 0f;
        }
    }
}

using System.Collections.Generic;
using UnityEngine;

namespace Battles.Simulation
{
    /// <summary>
    /// 전투 시뮬레이션의 순수한 중심. 표현(그림 · 스파인 · Transform · 시간 · 씬)을 모르고, 고정 간격 한 걸음(틱)씩만 나아간다.
    /// - 유니티에서 쓰는 것은 Vector2 · Mathf 뿐이다(UnityEngine.CoreModule 만으로 컴파일된다).
    /// - 같은 규칙 · 같은 등록(편 · 자리 · 능력치, 순서까지) · 같은 틱별 이동 입력 → 같은 결과(같은 빌드 · 플랫폼).
    ///   지금은 난수를 쓰는 규칙이 없어 시드를 받지 않는다. 처음 난수가 필요해지면 시드 난수 하나를 생성자로 주입한다.
    /// - 유닛 번호 = 등록 순서(0, 1, 2 …). 유닛은 지우지 않는다(HP 0 = 전투 불능). 모든 순회는 번호 오름차순.
    /// - 이벤트는 틱 안에서 내보내지 않고 모아 두었다가, Tick() 이 끝난 뒤 EventCount · GetEvent 로 읽어 간다(다음 Tick() 이 비운다).
    ///
    /// 한 틱의 순서(바꾸지 않는다):
    ///   ① 판단 — 끝난 휘두르기를 끝내고 표적을 고른다. 틱 시작 때의 상태만 읽는다.
    ///   ①′ 대응 — 모두의 ①이 끝난 뒤, 자기를 노린 강공격을 보고 막기 · 대시를 고른다(자기만 바꾼다 → 등록 순서에 기대지 않는다).
    ///      대시한 유닛은 대시가 끝난 뒤에도 그 강공격이 맞거나 끊길 때까지 서서 공격자를 본다(다시 걸어 들어가지 않는다).
    ///   ② 계획 — 이동 · 추격 · 휘두르기(기본 · 강공격) 시작을 정한다. 틱 시작 때의 위치를 읽는다.
    ///   ③ 이동 — ②에서 정한 만큼 한꺼번에 옮긴다(앞 번호가 옮긴 자리를 뒷 번호가 보지 않는다 → 결과가 등록 순서에 기대지 않는다).
    ///      이어서 겹침 풀기 — 서 있는 두 유닛이 두 몸 반경의 합보다 가까우면 밀어낸다. 모든 쌍의 몫을 옮긴 자리로 재서 모은 뒤 한꺼번에 더한다.
    ///   ④ 타격 — 맞는 때가 된 휘두르기의 피해(강공격은 거리를 다시 재고 막기 · 패링을 본다). 전투 불능 표시는 ⑤에서 하므로 같은 틱의 타격은 동시다.
    ///   ⑤ 불능 — HP 0 이 된 유닛을 전투 불능으로 표시하고 알린다.
    /// 강공격을 하는 유닛이 없으면 ①′는 아무것도 하지 않는다(강공격 없는 판의 기록은 강공격을 넣기 전과 같다).
    /// 성향이 있는 유닛은 ①에서 판단 6단계(DispositionJudge — 물러섬 · 성향 기울인 표적 점수 · 의도 이유)를 쓴다. 판단 규칙을 주지 않았거나
    /// 성향이 빈 유닛은 옛 규칙(targetSelector) 그대로다(성향 없는 판의 기록은 성향을 넣기 전과 같다).
    /// 궁극기 예고에서 비켜서기(UltimateDodgeRules)는 ①의 판단 차례에 정하고 ②에서 걷는다. 규칙을 주지 않은 판은 비켜서기를 넣기 전과 같다.
    /// 팀 방침(🔵 3종)은 편마다 하나 — TryChangePolicy 도 입력이다(같은 틱에 같은 방침 → 같은 결과). 방침 없음(처음 값)인 편은 방침을 넣기 전과 같다.
    /// </summary>
    public sealed class BattleSimulation
    {
        // 틱 수/초 상한(초 → 틱 변환이 int 를 넘치지 않게).
        private const int MaxTicksPerSecond = 1000;

        // 쫓아가기는 사거리보다 이만큼(표적이 나를 쫓아오는 중이 아니면 + 표적의 1틱 이동 거리) 안쪽까지 다가가 멈춘다
        // (실수 오차로 사거리 바로 바깥에 멈춰 휘두르지 못하는 일 · 서 있는 표적 앞 경계에서 쫓기와 서기가 번갈아 떨리는 일을 막는다).
        // 움직이는 표적 앞에서는 쫓기 · 서기가 틱마다 번갈아 나올 수 있다 — 그림이 떨리지 않게 하는 것은 표현(BattleUnitPresenter)의 몫이다.
        private const float ChaseStopInset = 0.05f;

        // 겹침 풀기(⚑ 0.8 — 걸음 한 장 1-6): 한 틱에 겹친 길이의 이만큼을 민다(한 번에 다 풀지 않아 떨리지 않게).
        private const float OverlapPushRatio = 0.8f;
        // 두 유닛이 거의 같은 자리면 방향을 잴 수 없으므로 번호로 정한다(작은 번호가 -x 쪽).
        private const float MinOverlapDistance = 0.0001f;

        // 천분율의 1(패링 누적 셈).
        private const int PermilleOne = 1000;

        // 한 틱의 이벤트는 보통 이보다 훨씬 적다. 넘으면 목록이 한 번 늘어난 뒤 그 크기를 계속 쓴다.
        private const int InitialEventCapacity = 64;
        // 거리 두기: 물러설 쪽 후보(반대 쪽에서 돈 각도 — 적 편은 부호를 뒤집는다) · 그 자리의 몸 여유.
        private static readonly float[] KiteTurnDegrees = { 0f, 45f, -45f, 90f, -90f };
        private static readonly int KiteTurnCount = KiteTurnDegrees.Length;
        private const float KiteClearance = 0.1f;

        private readonly List<BattleUnit> _units = new List<BattleUnit>();
        private readonly List<BattleEvent> _events = new List<BattleEvent>(InitialEventCapacity);
        private readonly ITargetSelector _targetSelector = null;
        private readonly int _decisionTicks = 1;

        // 강공격 · 대응 규칙(틱으로 바꾼 값).
        private readonly HeavyAttackRules _heavyRules = default;
        private readonly int _reactTicks = 0;
        private readonly int _blockCooldownTicks = 1;
        private readonly int _dashCooldownTicks = 1;
        private readonly int _dashTicks = 1;
        private readonly int _parryStaggerTicks = 0;
        // «HP 가 낮다» 문턱의 천분율(정수로 견준다 — 실수 곱이면 딱 30% 인 기사가 최대 HP 에 따라 낮음이 되기도 하고 안 되기도 한다).
        private readonly int _lowHpPermille = 0;
        private readonly float _parryDamageScale = 0f;

        // 강공격을 하는 유닛이 하나라도 있는가(없으면 ①′를 건너뛴다).
        private bool _hasHeavyAttacker = false;

        // 성향 판단(없으면 성향을 쓰지 않는다) · 물러섬 길이 · 쿨(틱).
        private readonly DispositionJudge _judge = null;
        // 거리 두기(원거리 유닛). 판단 규칙이 없으면 끈다.
        private readonly KiteRules _kite = KiteRules.Off;
        private readonly int _kiteCooldownTicks = 1;
        private readonly int _kiteMaxTicks = 1;
        // 액티브 스킬. 판단 규칙이 없으면 끈다.
        private readonly ActiveSkillRules _activeSkill = ActiveSkillRules.Off;
        private readonly int _skillFirstUseTicks;
        private readonly int _skillStaggerTicks;
        private readonly int _skillKnockTicks = 1;
        // 궁극기 · 호응. 판단 규칙이 없으면 끈다.
        private readonly UltimateRules _ultimate = UltimateRules.Off;
        private readonly ComboRules _combo = ComboRules.Off;
        private readonly int _ultFirstUseTicks;
        private readonly int _ultTelegraphTicks = 1;
        private readonly int _ultLeapTicks;
        private readonly int _ultCooldownTicks;
        private readonly int _ultRecoverTicks;
        private readonly int _ultKnockTicks = 1;
        private readonly int _ultSaveTicks;
        private readonly int _ultBreakStaggerTicks;
        private readonly int _ultClusterWaitTicks;
        private bool _hasUltimate = false;

        // 궁극기 예고에서 비켜서기. 판단 규칙이 없으면 끈다.
        private readonly UltimateDodgeRules _ultDodge = UltimateDodgeRules.Off;
        private readonly int _ultDodgeReactTicks;
        private readonly int _ultDodgeConcreteTicks;
        // 범위 한가운데에서 이 몫(몸 반경에 대한) 안이면 어느 쪽으로 나갈지 가릴 수 없다고 본다 ⚑.
        private const float DodgeCenterShare = 0.5f;
        // 가장자리를 따라 흘린 걸음이 제 걸음의 이 몫보다 짧으면 선다(제자리에서 달리는 그림이 되지 않게) ⚑.
        private const float DodgeMinSlideShare = 0.2f;
        // 남은 거리가 이보다 짧으면 다 나온 것이다(소수점 오차로 한 틱 더 달리지 않게).
        private const float DodgeArriveDistance = 0.001f;

        // 호응 짝(AddBond — 켜진 짝만) · 호응 판정에 돌려 쓰는 목록.
        private struct Bond
        {
            public int A;
            public int B;
            public float Near;
            public int SpecialFromId;
            public bool SpecialWidens;
        }

        private struct ComboPick
        {
            public int UnitId;
            public ComboAction Action;
            public bool Special;
            public float DistanceSqr;
        }

        private readonly List<Bond> _bonds = new List<Bond>();
        private readonly List<ComboPick> _comboPicks = new List<ComboPick>(4);
        private readonly int _retreatTicks = 1;
        private readonly int _retreatCooldownTicks = 0;

        // 팀 방침 [편]: 지금 방침 · 다시 바꿀 수 있는 틱 · 다음 틱에 알릴 것이 있는가.
        private const int TeamCount = 2;
        private readonly TeamPolicy[] _policies = new TeamPolicy[TeamCount];
        private readonly int[] _policyReadyTicks = new int[TeamCount];
        private readonly bool[] _policyAnnouncements = new bool[TeamCount];

        public int TicksPerSecond { get; }

        /// <summary>방침을 바꾼 뒤 다시 바꿀 수 있기까지(틱).</summary>
        public int PolicyCooldownTicks { get; }

        /// <summary>마지막으로 끝난 틱 번호. 아직 돌지 않았으면 0, 첫 Tick() 이 1번 틱이다.</summary>
        public int CurrentTick { get; private set; } = 0;

        /// <summary>모든 유닛(번호 오름차순 = 칸 번호). 전투 불능 유닛도 빠지지 않는다.</summary>
        public IReadOnlyList<BattleUnit> Units => _units;
        public int UnitCount => _units.Count;

        /// <summary>마지막 Tick() 에서 생긴 이벤트 수. GetEvent(0 ~ EventCount-1) 로 생긴 순서대로 읽는다.</summary>
        public int EventCount => _events.Count;

        /// <param name="rules">전투 규칙. 잘못된 값은 고쳐 쓴다(틱 수/초 1 ~ 1000, 판단 주기 최소 1틱).</param>
        /// <param name="targetSelector">표적 고르기. null 이면 가장 가까운 적(NearestEnemySelector).</param>
        public BattleSimulation(BattleRules rules, ITargetSelector targetSelector)
            : this(rules, targetSelector, HeavyAttackRules.Default)
        {
        }

        /// <param name="heavyRules">강공격과 막기 · 대시 · 패링 규칙. 잘못된 값은 고쳐 쓴다(쿨 · 대시 길이 최소 1틱 · 비율은 0 이상).</param>
        public BattleSimulation(BattleRules rules, ITargetSelector targetSelector, HeavyAttackRules heavyRules)
            : this(rules, targetSelector, heavyRules, null)
        {
        }

        /// <param name="judgementRules">성향 판단 규칙. null 이면 성향을 쓰지 않는다(모든 유닛이 targetSelector 로 고른다).</param>
        public BattleSimulation(BattleRules rules, ITargetSelector targetSelector, HeavyAttackRules heavyRules, JudgementRules judgementRules)
        {
            TicksPerSecond = Mathf.Clamp(rules.TicksPerSecond, 1, MaxTicksPerSecond);
            _decisionTicks = Mathf.Max(1, BattleUnit.SecondsToTicks(rules.DecisionSec, TicksPerSecond));
            _targetSelector = targetSelector ?? new NearestEnemySelector();

            _heavyRules = heavyRules;
            _reactTicks = BattleUnit.SecondsToTicks(heavyRules.ReactSec, TicksPerSecond);
            _blockCooldownTicks = Mathf.Max(1, BattleUnit.SecondsToTicks(heavyRules.BlockCooldownSec, TicksPerSecond));
            _dashCooldownTicks = Mathf.Max(1, BattleUnit.SecondsToTicks(heavyRules.DashCooldownSec, TicksPerSecond));
            // 대시는 대응 문턱 안에 끝나게 줄인다(문턱보다 길면 맞는 순간까지 다 가지 못하고 거리를 조용히 덜 간다).
            _dashTicks = Mathf.Clamp(BattleUnit.SecondsToTicks(heavyRules.DashSec, TicksPerSecond), 1, Mathf.Max(1, _reactTicks));
            _parryStaggerTicks = BattleUnit.SecondsToTicks(heavyRules.ParryStaggerSec, TicksPerSecond);
            _lowHpPermille = DefenseMath.ToPermille(FiniteOrZero(heavyRules.LowHpRatio));
            _parryDamageScale = Mathf.Max(0f, FiniteOrZero(heavyRules.ParryDamageScale));

            if (judgementRules != null)
            {
                _judge = new DispositionJudge(judgementRules);
                _retreatTicks = Mathf.Max(1, BattleUnit.SecondsToTicks(judgementRules.Retreat.DurationSec, TicksPerSecond));
                _retreatCooldownTicks = BattleUnit.SecondsToTicks(judgementRules.Retreat.CooldownSec, TicksPerSecond);
                _kite = judgementRules.Kite;
                _kiteCooldownTicks = Mathf.Max(1, BattleUnit.SecondsToTicks(_kite.CooldownSec, TicksPerSecond));
                _kiteMaxTicks = Mathf.Max(1, BattleUnit.SecondsToTicks(_kite.MaxSec, TicksPerSecond));
                _activeSkill = judgementRules.ActiveSkill;
                _skillFirstUseTicks = BattleUnit.SecondsToTicks(_activeSkill.FirstUseSec, TicksPerSecond);
                _skillStaggerTicks = BattleUnit.SecondsToTicks(_activeSkill.StaggerSec, TicksPerSecond);
                _skillKnockTicks = Mathf.Max(1, BattleUnit.SecondsToTicks(_activeSkill.KnockbackSec, TicksPerSecond));

                _ultimate = judgementRules.Ultimate;
                _combo = judgementRules.Combo;
                _ultFirstUseTicks = BattleUnit.SecondsToTicks(_ultimate.FirstUseSec, TicksPerSecond);
                _ultTelegraphTicks = Mathf.Max(1, BattleUnit.SecondsToTicks(_ultimate.TelegraphSec, TicksPerSecond));
                _ultLeapTicks = Mathf.Clamp(BattleUnit.SecondsToTicks(_ultimate.TelegraphSec * _ultimate.LeapShare, TicksPerSecond), 0, _ultTelegraphTicks);
                _ultCooldownTicks = BattleUnit.SecondsToTicks(_ultimate.CooldownSec, TicksPerSecond);
                _ultRecoverTicks = BattleUnit.SecondsToTicks(_ultimate.RecoverSec, TicksPerSecond);
                _ultKnockTicks = Mathf.Max(1, BattleUnit.SecondsToTicks(_ultimate.KnockbackSec, TicksPerSecond));
                _ultSaveTicks = BattleUnit.SecondsToTicks(_ultimate.SaveSec, TicksPerSecond);
                _ultBreakStaggerTicks = BattleUnit.SecondsToTicks(_ultimate.BreakStaggerSec, TicksPerSecond);
                _ultClusterWaitTicks = BattleUnit.SecondsToTicks(_ultimate.ClusterWaitSec, TicksPerSecond);

                _ultDodge = judgementRules.UltimateDodge;
                _ultDodgeReactTicks = BattleUnit.SecondsToTicks(_ultDodge.ReactSec, TicksPerSecond);
                _ultDodgeConcreteTicks = BattleUnit.SecondsToTicks(_ultDodge.ConcreteSec, TicksPerSecond);

                PolicyCooldownTicks = BattleUnit.SecondsToTicks(judgementRules.Policy.CooldownSec, TicksPerSecond);
            }
        }

        /// <summary>
        /// 호응 짝 하나를 넣는다(스킬 · 연계 한 장 2절 🔵 — 짝은 두 기사의 관계). 꺼진 짝은 넣지 않는다.
        /// near 0 = 호응 규칙의 근처 값. specialFromId 가 있으면 그 유닛이 궁극기를 쓸 때만 특화(specialWidens = 넓히기, 아니면 따라 찍기) · 반대 방향은 범용.
        /// 같은 편이 아니거나 없는 유닛이면 넣지 않는다.
        /// </summary>
        public void AddBond(int unitA, int unitB, float near = 0f, int specialFromId = BattleUnit.NoId, bool specialWidens = false)
        {
            if (unitA == unitB || !TryGetUnit(unitA, out var a) || !TryGetUnit(unitB, out var b) || a.Team != b.Team)
                return;

            _bonds.Add(new Bond
            {
                A = unitA,
                B = unitB,
                Near = float.IsNaN(near) || float.IsInfinity(near) || near < 0f ? 0f : near,
                SpecialFromId = specialFromId == unitA || specialFromId == unitB ? specialFromId : BattleUnit.NoId,
                SpecialWidens = specialWidens,
            });
        }

        /// <summary>
        /// 유닛을 넣고 번호를 돌려준다(0부터 넣은 순서 = Units 의 칸 번호). 능력치는 이때 한 번 읽어 틱 단위로 고정한다.
        /// 다음 틱에 바로 표적을 고른다. 위치가 NaN · 무한대면 (0, 0).
        /// </summary>
        public int AddUnit(BattleTeam team, Vector2 position, BattleUnitStats stats)
        {
            int unitId = _units.Count;
            var safePosition = IsFinite(position) ? position : Vector2.zero;

            var unit = new BattleUnit(unitId, team, safePosition, stats, TicksPerSecond, CurrentTick, _heavyRules);

            // 액티브 스킬의 첫 사용: 판 시작 뒤 대기 + 같은 편에서 먼저 넣은 스킬 유닛 수만큼 늦춤(같은 순번은 두 편이 같은 틱).
            if (unit.HasSkill)
            {
                int slot = 0;
                for (int i = 0; i < _units.Count; i++)
                {
                    if (_units[i].Team == team && _units[i].HasSkill)
                        slot++;
                }

                int firstUseTicks = _skillFirstUseTicks + slot * _skillStaggerTicks;
                unit.NextSkillTick = CurrentTick + firstUseTicks;
                if (_activeSkill.Enabled)
                    unit.SkillWaitTicks = firstUseTicks;
            }

            // 궁극기의 첫 사용: 판 시작 뒤 대기(한 편에 한 명씩만 예고하므로 순번 늦춤은 두지 않는다).
            if (unit.HasUltimate)
            {
                unit.NextUltTick = CurrentTick + _ultFirstUseTicks;
                if (_ultimate.Enabled)
                    unit.UltWaitTicks = _ultFirstUseTicks;
            }

            unit.Policy = GetPolicy(team);
            _units.Add(unit);
            _hasHeavyAttacker |= unit.HasHeavyAttack;
            _hasUltimate |= unit.HasUltimate;
            return unitId;
        }

        public bool TryGetUnit(int unitId, out BattleUnit unit)
        {
            if ((uint)unitId < (uint)_units.Count)
            {
                unit = _units[unitId];
                return true;
            }

            unit = null;
            return false;
        }

        /// <summary>마지막 Tick() 의 index 번째 이벤트(생긴 순서).</summary>
        public BattleEvent GetEvent(int index)
        {
            return _events[index];
        }

        /// <summary>
        /// 이동 입력(키 축). 바꿀 때까지 유지된다. 0 이 아니면 그 유닛은 공격하지 않고 이 쪽으로 움직이고, 0 이면 자동 기본 공격으로 돌아간다.
        /// NaN · 무한대 · 길이 0.01 미만은 0, 길이가 1 을 넘으면 1 로 줄인다. 없는 번호는 무시한다. 전투 불능 유닛은 입력을 받아도 움직이지 않는다.
        /// </summary>
        public void SetMoveInput(int unitId, Vector2 moveAxis)
        {
            if (TryGetUnit(unitId, out var unit))
                unit.MoveInput = SanitizeMoveInput(moveAxis);
        }

        /// <summary>그 편의 지금 방침(정해 주지 않았으면 None).</summary>
        public TeamPolicy GetPolicy(BattleTeam team)
        {
            return (uint)team < TeamCount ? _policies[(int)team] : TeamPolicy.None;
        }

        /// <summary>그 편이 방침을 다시 바꿀 수 있기까지 남은 틱(0 = 지금 바꿀 수 있다).</summary>
        public int GetPolicyCooldownLeft(BattleTeam team)
        {
            return (uint)team < TeamCount ? Mathf.Max(0, _policyReadyTicks[(int)team] - CurrentTick) : 0;
        }

        /// <summary>판의 처음 방침(편성에서 고른 것). 첫 틱을 돌기 전에만 바뀐다 — 쿨도 알림도 없다.</summary>
        public void SetStartPolicy(BattleTeam team, TeamPolicy policy)
        {
            if (CurrentTick == 0 && CanUsePolicy(team, policy))
                ApplyPolicy(team, policy);
        }

        /// <summary>
        /// 판 도중에 방침을 바꾼다(🔵 전투 중 전환 · 쿨). 다음 틱에 그 편 모두가 새 방침으로 다시 판단한다(휘두르는 중이면 휘두르기가 끝난 뒤).
        /// 같은 방침 · 방침 없음 · 쿨이 덜 끝남 · 판단 규칙이 없는 판이면 바꾸지 않고 false.
        /// </summary>
        public bool TryChangePolicy(BattleTeam team, TeamPolicy policy)
        {
            if (!CanUsePolicy(team, policy) || policy == TeamPolicy.None || GetPolicy(team) == policy || GetPolicyCooldownLeft(team) > 0)
                return false;

            ApplyPolicy(team, policy);
            _policyReadyTicks[(int)team] = CurrentTick + PolicyCooldownTicks;
            _policyAnnouncements[(int)team] = true;
            return true;
        }

        private bool CanUsePolicy(BattleTeam team, TeamPolicy policy)
        {
            return _judge != null && (uint)team < TeamCount && (uint)policy < JudgementRules.PolicyCount;
        }

        private void ApplyPolicy(BattleTeam team, TeamPolicy policy)
        {
            _policies[(int)team] = policy;
            for (int i = 0; i < _units.Count; i++)
            {
                var unit = _units[i];
                if (unit.Team != team)
                    continue;

                unit.Policy = policy;
                unit.DecideAtTick = Mathf.Min(unit.DecideAtTick, CurrentTick + 1);
            }
        }

        // 틱 사이에 바뀐 방침을 이 틱의 첫 이벤트로 알린다(이벤트 목록은 틱마다 비워지므로 바꾼 자리에서 넣지 않는다).
        private void AnnouncePolicies(int now)
        {
            for (int team = 0; team < TeamCount; team++)
            {
                if (!_policyAnnouncements[team])
                    continue;

                _policyAnnouncements[team] = false;
                for (int i = 0; i < _units.Count; i++)
                {
                    var unit = _units[i];
                    if ((int)unit.Team == team && !unit.IsDown)
                        _events.Add(new BattleEvent(BattleEventKind.PolicyChanged, now, unit.Id, BattleUnit.NoId, (int)_policies[team], unit.Position));
                }
            }
        }

        /// <summary>한 틱 나아간다. 이 틱의 이벤트는 돌아온 뒤 EventCount · GetEvent 로 읽는다.</summary>
        public void Tick()
        {
            _events.Clear();
            CurrentTick++;

            int now = CurrentTick;
            int count = _units.Count;

            AnnouncePolicies(now);

            for (int i = 0; i < count; i++)
                _units[i].TargetIdAtTickStart = _units[i].TargetId;

            for (int i = 0; i < count; i++)
                DecideTarget(_units[i], now);

            if (_hasHeavyAttacker)
            {
                for (int i = 0; i < count; i++)
                    ReactToThreat(_units[i], now);
            }

            for (int i = 0; i < count; i++)
            {
                PlanAction(_units[i], now);
                KeepOutOfUltimate(_units[i], now);
            }

            for (int i = 0; i < count; i++)
                ApplyMovement(_units[i]);

            ResolveOverlaps();

            if (_activeSkill.Enabled)
            {
                for (int i = 0; i < count; i++)
                    UseSkill(_units[i], now);
            }

            if (_ultimate.Enabled && _hasUltimate)
                StepUltimates(now);

            for (int i = 0; i < count; i++)
                ResolveHit(_units[i], now);

            for (int i = 0; i < count; i++)
                ResolveDown(_units[i], now);
        }

        // ① 판단: 판단 차례(주기 · 표적 잃음)에만 표적을 고른다. 자기 휘두르기 · 표적 · 판단 틱만 바꾼다.
        private void DecideTarget(BattleUnit unit, int now)
        {
            if (unit.IsDown)
                return;

            // 비켜서기로 한 궁극기가 끝났으면(발동 · 끊김 · 쓰러짐) 잊는다.
            if (unit.IsDodgingUltimate && !TryGetDodgedCaster(unit, now, out _))
                EndUltDodge(unit);

            // 동작 길이가 다 지난 휘두르기는 여기서 끝낸다 → 연달아 휘두를 때(간격 = 동작 길이)도 판단 차례를 놓치지 않는다.
            EndSwingIfFinished(unit, now);

            // 받아쳐져 굳은 동안 · 궁극기(예고 · 돌진 · 숨 고르기) 동안은 아무것도 하지 않는다(표적도 그대로).
            if (unit.IsStaggered(now) || unit.IsUltBusy(now))
                return;

            // 이동 입력이 있으면 공격하지 않는다(움직이면 멈춤 · 막기 · 대시도 끊는다). 손을 뗀 틱에 바로 다시 고르도록 판단 차례를 지금으로 당겨 둔다.
            if (unit.HasMoveInput)
            {
                CancelSwing(unit);
                EndBlock(unit);
                EndDash(unit, now);
                EndEvade(unit);
                EndRetreat(unit, now);
                EndUltDodge(unit);
                unit.KiteEndTick = now;
                ChangeTarget(unit, BattleUnit.NoId, now);
                unit.DecideAtTick = now;
                return;
            }

            if (!unit.CanAttack)
            {
                ChangeTarget(unit, BattleUnit.NoId, now);
                return;
            }

            // 물러서는 동안은 판단하지 않는다. 시간이 다 되면 끝내고 바로 다시 판단한다.
            if (unit.IsRetreating)
            {
                if (now < unit.RetreatEndTick)
                    return;

                EndRetreat(unit, now);
                unit.DecideAtTick = now;
            }

            // 막기 · 대시(피한 뒤 서 있는 동안 포함) 동안은 표적을 그대로 둔다(끝난 뒤 판단 차례가 지났으면 바로 고른다).
            if (unit.IsBlocking || unit.IsEvading || unit.IsDashing(now))
                return;

            bool targetLost = unit.TargetId != BattleUnit.NoId && !IsValidTarget(unit, unit.TargetId);

            // 휘두르는 중에는 표적을 바꾸지 않는다(표적을 잃었을 때만 끊는다).
            if (unit.IsSwinging && !targetLost)
                return;

            // 다시 고르는 틱 사이에는 기억해 둔 표적을 믿는다.
            if (!targetLost && now < unit.DecideAtTick)
                return;

            // 표적을 잃은 휘두르기는 끊는다(피해 전이면 간격을 돌려받는다).
            CancelSwing(unit);

            TryStartUltDodge(unit, now);

            if (UsesJudgement(unit))
            {
                DecideByDisposition(unit, now);
                return;
            }

            int selectedId = _targetSelector.SelectTarget(unit, _units);
            if (!IsValidTarget(unit, selectedId))
                selectedId = BattleUnit.NoId;   // 바꿔 끼운 고르기가 잘못 골라도 안전하게.

            unit.DecideAtTick = now + _decisionTicks;
            ChangeTarget(unit, selectedId, now);
        }

        // ① 판단(성향): 물러설 때면 물러서고, 아니면 성향의 구역 · 진형 안에서 표적과 이유를 고르거나, 고를 적이 없으면 갈 곳(칸 · 곁 · 뒤)으로 간다.
        private void DecideByDisposition(BattleUnit unit, int now)
        {
            unit.DecideAtTick = now + _decisionTicks;

            var decision = _judge.Decide(unit, _units, now);
            unit.GuardFront = decision.GuardFront;
            unit.WardId = decision.WardId;

            switch (decision.Action)
            {
                case JudgementAction.Retreat:
                    StartRetreat(unit, now);
                    return;

                case JudgementAction.Stay:
                    unit.StayMode = decision.Stay;
                    ChangeIntent(unit, BattleUnit.NoId, decision.Reason, now);
                    return;
            }

            int selectedId = decision.TargetId;
            var reason = decision.Reason;
            if (!IsValidTarget(unit, selectedId))
            {
                selectedId = BattleUnit.NoId;
                reason = IntentReason.Nearest;
            }

            unit.StayMode = StayMode.None;
            ChangeIntent(unit, selectedId, reason, now);
        }

        // 물러섬 시작: 물러설 자리를 정하고 알린 뒤 표적을 놓는다(Intent 이유 = 물러섬).
        private void StartRetreat(BattleUnit unit, int now)
        {
            unit.IsRetreating = true;
            unit.RetreatStartTick = now;
            unit.RetreatEndTick = now + _retreatTicks;
            unit.RetreatPoint = _judge.RetreatPoint(unit, _units, now);
            unit.StayMode = StayMode.None;
            _events.Add(new BattleEvent(BattleEventKind.RetreatStart, now, unit.Id, BattleUnit.NoId, 0, unit.Position));
            ChangeIntent(unit, BattleUnit.NoId, IntentReason.Retreat, now);
        }

        // 물러섬 끝(시간이 다 됨 · 이동 입력): 쿨은 끝난 때부터 센다. 물러서는 중이 아니면 아무것도 하지 않는다.
        private void EndRetreat(BattleUnit unit, int now)
        {
            if (!unit.IsRetreating)
                return;

            unit.IsRetreating = false;
            unit.RetreatEndTick = now;
            unit.NextRetreatTick = now + _retreatCooldownTicks;
            _events.Add(new BattleEvent(BattleEventKind.RetreatEnd, now, unit.Id, BattleUnit.NoId, 0, unit.Position));
        }

        private bool UsesJudgement(BattleUnit unit)
        {
            return _judge != null && (unit.Disposition != BattleDisposition.None || unit.Policy != TeamPolicy.None ||
                                      unit.Mission != BattleMission.None || unit.Boldness < MentalMath.FullBoldness);
        }

        // ①′ 대응: 자기를 노린 강공격이 맞기까지 ReactSec 안으로 들어오면 막기 · 대시 · 버팀 가운데 고른다(DefenseMath.Choose).
        // 모두의 ①이 끝난 뒤라 다른 유닛의 휘두르기 상태는 이 틱 동안 바뀌지 않는다. 자기 상태만 바꾼다.
        private void ReactToThreat(BattleUnit unit, int now)
        {
            if (unit.IsDown)
                return;

            // 막던 · 피하던 강공격이 맞았거나 끊겼으면 막기 · 피하기를 끝낸다.
            // ⚑ 막기 · 대시 쿨은 시작할 때 쓴 것으로 친다 — 공격자가 맞기 전에 끊어도 돌려받지 않는다(공격자는 강공격 간격을 돌려받는다).
            if (unit.IsBlocking && !IsLiveThreat(unit.BlockThreatId, unit.BlockThreatSerial, unit.Id))
                EndBlock(unit);

            if (unit.IsEvading && !IsLiveThreat(unit.EvadeThreatId, unit.EvadeThreatSerial, unit.Id))
                EndEvade(unit);

            // 대응할 수 없는 때: 직접 조작 중 · 굳음 · 이미 막거나 피하는 중 · 자기 강공격을 준비하는 중(경직 ⚑) · 막기도 대시도 못 하는 유닛.
            // ⚑ 막기 · 피하기는 그 강공격 하나에만 건다 — 다른 공격자의 강공격이 같이 오면 그것은 그대로 맞는다.
            if (unit.HasMoveInput || unit.IsStaggered(now) || unit.IsBlocking || unit.IsEvading || unit.IsDashing(now) ||
                (unit.IsSwinging && unit.IsHeavySwing) || unit.IsUltBusy(now))
                return;

            bool hasBlockSkill = unit.GuardArt >= _heavyRules.BlockMinGuardArt;
            bool hasDashSkill = unit.Passive == BattlePassive.Dash;
            if (!hasBlockSkill && !hasDashSkill)
                return;

            if (!TryFindThreat(unit, now, out var attacker))
                return;

            bool isLowHp = (long)unit.Hp * 1000 < (long)unit.MaxHp * _lowHpPermille;
            var choice = DefenseMath.Choose(
                canBlock: hasBlockSkill && now >= unit.NextBlockTick,
                canDash: hasDashSkill && now >= unit.NextDashTick,
                isLowHp, unit.GuardArt, unit.Nimble);

            // 버팀이면 아직 대응한 것으로 적지 않는다 — 쿨이 끝나면 맞기 전에 다시 고를 수 있다.
            if (choice == DefenseChoice.Endure)
                return;

            unit.RespondedThreatId = attacker.Id;
            unit.RespondedThreatSerial = attacker.AttackSerial;

            // 하던 기본 공격은 끊는다(피해 전이면 간격을 돌려받는다).
            CancelSwing(unit);

            if (choice == DefenseChoice.Block)
            {
                unit.BlockThreatId = attacker.Id;
                unit.BlockThreatSerial = attacker.AttackSerial;
                unit.NextBlockTick = now + _blockCooldownTicks;
                _events.Add(new BattleEvent(BattleEventKind.Block, now, unit.Id, attacker.Id, 0, unit.Position));
                return;
            }

            // 대시: 공격자에게서 멀어지는 쪽으로 DashTicks 동안 고르게. 같은 자리면 자기 진영 쪽(아군 왼쪽 · 적 오른쪽).
            // 대시가 끝난 뒤에도 이 강공격이 맞거나 끊길 때까지는 서서 공격자를 본다(EvadeThreat — 쫓아 다시 들어가지 않게).
            // ⚑ 대시 중에도 몸은 밀고 밀린다(뒤에 동료 · 적 몸이 붙어 있으면 덜 간다 — 통에서도 민첩 18 이 맞은 것의 약 35% 가 몸에 밀린 것).
            Vector2 away = unit.Position - attacker.Position;
            float awayLength = away.magnitude;
            Vector2 direction = awayLength * awayLength > BattleUnit.MinDirectionSqrLength
                ? away / awayLength
                : (unit.Team == BattleTeam.Ally ? Vector2.left : Vector2.right);

            unit.EvadeThreatId = attacker.Id;
            unit.EvadeThreatSerial = attacker.AttackSerial;
            unit.DashStepPerTick = direction * (unit.DashDistance / _dashTicks);
            unit.DashEndTick = now + _dashTicks;
            unit.NextDashTick = now + _dashCooldownTicks;
            _events.Add(new BattleEvent(BattleEventKind.Dash, now, unit.Id, attacker.Id, 0, unit.Position));
        }

        // 자기를 노린 강공격 가운데 맞기까지 ReactSec 안으로 들어왔고 지금 닿는 거리 안인 것(이미 밖이면 막기 · 대시 쿨을 쓰지 않는다).
        // 이미 대응한 강공격은 빼고(같은 위협에 두 번 대응하지 않는다 · 다음 위협을 가리지 않는다), 여럿이면 먼저 맞는 것(같으면 번호가 작은 공격자).
        private bool TryFindThreat(BattleUnit unit, int now, out BattleUnit threat)
        {
            threat = null;
            int bestRemaining = int.MaxValue;

            for (int i = 0; i < _units.Count; i++)
            {
                var attacker = _units[i];
                if (attacker == unit || attacker.IsDown || attacker.TargetId != unit.Id)
                    continue;

                int hitTick = attacker.HeavyHitTick;
                if (hitTick == BattleUnit.NoTick)
                    continue;

                int remaining = hitTick - now;
                if (remaining < 0 || remaining > _reactTicks || remaining >= bestRemaining)
                    continue;

                if (unit.RespondedThreatId == attacker.Id && unit.RespondedThreatSerial == attacker.AttackSerial)
                    continue;

                if ((unit.Position - attacker.Position).sqrMagnitude > attacker.HeavyReach * attacker.HeavyReach)
                    continue;

                bestRemaining = remaining;
                threat = attacker;
            }

            return threat != null;
        }

        // 공격자가 아직 그 강공격(휘두르기 번호)으로 targetId 를 노리고 있고 맞기 전인가.
        private bool IsLiveThreat(int attackerId, int attackSerial, int targetId)
        {
            return TryGetUnit(attackerId, out var attacker) && !attacker.IsDown && attacker.AttackSerial == attackSerial &&
                   attacker.TargetId == targetId && attacker.HeavyHitTick != BattleUnit.NoTick;
        }

        // ② 계획: 이번 틱에 할 일을 정한다. 위치는 틱 시작 때 값을 읽고, 옮기는 것은 ③에서 한꺼번에 한다.
        private void PlanAction(BattleUnit unit, int now)
        {
            unit.PlannedStep = Vector2.zero;
            bool wasEscaping = unit.IsEscapingUltimate;
            unit.IsEscapingUltimate = false;

            if (unit.IsDown)
                return;

            // 궁극기: 예고 중엔 서서 조준점을 본다 → 내려찍기는 끝 무렵 조준점으로 뛰어든다 · 돌진은 달린다 · 끝나면 숨 고르기.
            if (unit.IsUltBusy(now))
            {
                PlanUltimateStep(unit, now);
                return;
            }

            // 스킬 · 궁극기에 밀리는 동안은 제 걸음 대신 밀린다(하던 휘두르기는 그대로).
            if (unit.IsKnocked(now))
            {
                unit.PlannedStep = unit.KnockStepPerTick;
                return;
            }

            // 받아쳐져 굳은 동안은 서 있는다(이동 입력도 받지 않는다).
            if (unit.IsStaggered(now))
            {
                unit.Activity = BattleUnitActivity.Idle;
                return;
            }

            // 이동 입력이 이긴다: 직접 움직이고 휘두르지 않는다.
            if (unit.HasMoveInput)
            {
                unit.PlannedStep = unit.MoveInput * unit.MoveSpeedPerTick;
                unit.LookToward(unit.MoveInput);
                unit.Activity = BattleUnitActivity.Moving;
                return;
            }

            // 대시 중이면 정한 쪽으로 나아간다(바라보는 쪽은 그대로 — 뒤로 빠지는 걸음).
            if (unit.IsDashing(now))
            {
                unit.PlannedStep = unit.DashStepPerTick;
                unit.Activity = BattleUnitActivity.Dashing;
                return;
            }

            // 대시를 마치고 피하는 중이면 서서 공격자를 본다(그 강공격이 맞거나 끊길 때까지 — 다시 걸어 들어가지 않는다).
            if (unit.IsEvading)
            {
                if (TryGetUnit(unit.EvadeThreatId, out var evadedAttacker))
                    unit.LookToward(evadedAttacker.Position - unit.Position);

                unit.Activity = BattleUnitActivity.Idle;
                return;
            }

            // 막는 중이면 서서 공격자를 본다.
            if (unit.IsBlocking)
            {
                if (TryGetUnit(unit.BlockThreatId, out var blockedAttacker))
                    unit.LookToward(blockedAttacker.Position - unit.Position);

                unit.Activity = BattleUnitActivity.Blocking;
                return;
            }

            // 비켜서기로 한 궁극기의 범위 안이면 밖으로 달린다. 밖이면 아래의 하던 일을 한다.
            if (TryPlanUltEscape(unit, now, wasEscaping))
                return;

            // 물러서는 중이면 물러설 자리로 달린다(그 쪽을 본다). 닿으면 서서 기다린다.
            if (unit.IsRetreating)
            {
                Vector2 toPoint = unit.RetreatPoint - unit.Position;
                float pointDistance = toPoint.magnitude;
                if (unit.MoveSpeedPerTick <= 0f || pointDistance <= ChaseStopInset)
                {
                    unit.Activity = BattleUnitActivity.Idle;
                    return;
                }

                unit.PlannedStep = toPoint * (Mathf.Min(unit.MoveSpeedPerTick, pointDistance) / pointDistance);
                unit.LookToward(toPoint);
                unit.Activity = BattleUnitActivity.Retreating;
                return;
            }

            // 거리 두기(원거리): 물러서는 중이면 그 자리로 뒷걸음질한다(왔던 쪽 = 위협 쪽을 본다). 아니면 가까이 온 적이 있는지 잰다.
            // 닿으면 끝내고 쿨을 건 뒤 이 틱은 아래(칸 · 표적)로 이어 간다.
            if (unit.IsKiting(now) || TryStartKite(unit, now))
            {
                Vector2 toKite = unit.KitePoint - unit.Position;
                float kiteDistance = toKite.magnitude;
                if (unit.MoveSpeedPerTick > 0f && kiteDistance > ChaseStopInset)
                {
                    unit.PlannedStep = toKite * (Mathf.Min(unit.MoveSpeedPerTick, kiteDistance) / kiteDistance);
                    unit.LookToward(-toKite);
                    unit.Activity = BattleUnitActivity.Moving;
                    return;
                }

                unit.KiteEndTick = now;
                unit.NextKiteTick = now + _kiteCooldownTicks;
            }

            // 갈 곳(칸 · 곁 · 뒤)으로 가는 중이면 그리로 걷는다. 갈 곳은 틱마다 다시 잰다(진형 · 아군 · 적을 따라 옮긴다). 닿으면 적 진영 쪽을 보고 선다.
            if (unit.StayMode != StayMode.None && _judge != null)
            {
                Vector2 toStay = _judge.StayPoint(unit, unit.StayMode, unit.WardId, _units, now) - unit.Position;
                float stayDistance = toStay.magnitude;
                if (unit.MoveSpeedPerTick <= 0f || stayDistance <= _judge.Rules.Zones.ArriveDistance)
                {
                    unit.LookToward(new Vector2(unit.Team == BattleTeam.Ally ? 1f : -1f, 0f));
                    unit.Activity = BattleUnitActivity.Idle;
                    return;
                }

                unit.PlannedStep = toStay * (Mathf.Min(unit.MoveSpeedPerTick, stayDistance) / stayDistance);
                unit.LookToward(toStay);
                unit.Activity = BattleUnitActivity.Moving;
                return;
            }

            bool hasTarget = TryGetValidTarget(unit, out var target);

            // 휘두르는 중이면 서서 표적을 본다(표적을 잃은 휘두르기는 ①에서 끊겼다).
            // 강공격은 맞기 직전(기본 공격의 «피해 시점»만큼 앞)까지 준비(Charging) — 그림이 맞는 때에 맞춰 휘두르게.
            if (unit.IsSwinging)
            {
                if (hasTarget)
                    unit.LookToward(target.Position - unit.Position);

                unit.Activity = unit.IsHeavySwing && now < unit.SwingStartTick + unit.HeavyHitTicks - unit.AttackHitTicks
                    ? BattleUnitActivity.Charging
                    : BattleUnitActivity.Attacking;
                return;
            }

            if (!hasTarget)
            {
                unit.Activity = BattleUnitActivity.Idle;
                return;
            }

            Vector2 toTarget = target.Position - unit.Position;
            float distance = toTarget.magnitude;
            unit.LookToward(toTarget);

            if (distance <= unit.AttackRange)
            {
                if (now >= unit.NextAttackTick)
                    StartSwing(unit, now);
                else
                    unit.Activity = BattleUnitActivity.Idle;   // 사거리 안에서 다음 휘두르기를 기다린다(표적을 본다).

                return;
            }

            if (unit.MoveSpeedPerTick <= 0f)
            {
                unit.Activity = BattleUnitActivity.Idle;       // 움직일 수 없으면 제자리에서 표적을 보며 기다린다.
                return;
            }

            // 사거리보다 ChaseStopInset 만큼 안쪽까지 다가가되, 표적이 이번 틱에 움직일 수 있는 거리(표적의 고정 능력치)만큼 더 들어간다.
            // 표적은 ③에서 같이 움직이므로, 이것이 없으면 0.05/틱보다 빨리 달아나는 표적을 더 빠른 쪽이 영원히 사거리 바로 바깥에서 쫓기만 한다.
            // 서 있는 표적에게는 그만큼 더 깊이 설 뿐이다.
            // 표적이 나를 쫓아오는 중이면(나를 겨눔 · 이동 입력 없음) 더하지 않는다 — 둘이 서로 더 들어가면 빠르고 사거리가 짧을 때
            // 매 틱 서로의 자리로 건너뛰기만 하고 영원히 휘두르지 못한다. ①에서 모두의 표적 · 입력이 정해진 뒤라 등록 순서에 기대지 않는다.
            // 표적이 틱 시작 때 있던 자리는 넘어가지 않는다(사거리가 아주 짧을 때). 그래서 한 틱에 사거리보다 멀리 달아나는 표적
            // (속도 > 사거리 × 틱 수/초, 예: 사거리 0.1 · 6 이상/초)은 잡지 못한다 ⚑.
            // distance > AttackRange >= 0.1 이라 나눗셈은 안전하다.
            bool isTargetClosingIn = target.TargetId == unit.Id && !target.HasMoveInput;
            float targetLead = isTargetClosingIn ? 0f : target.MoveSpeedPerTick;
            float stepLength = Mathf.Min(unit.MoveSpeedPerTick, distance - unit.AttackRange + ChaseStopInset + targetLead);
            stepLength = Mathf.Min(stepLength, distance);
            unit.PlannedStep = toTarget * (stepLength / distance);
            unit.Activity = BattleUnitActivity.Chasing;
        }

        // ── 궁극기 예고에서 비켜서기 ──

        // 판단 차례에: 상대의 예고가 판단력의 셈에 들고(MentalMath.CountsThreat) · 그 범위 안이고 · 터지기 전에 걸어 나갈 수 있으면 비켜서기로 한다.
        // 이미 비켜서는 중이면 그 궁극기가 끝날 때까지 다시 묻지 않는다(한 편의 예고는 늘 하나뿐이다). 상대의 예고 상태는 ①에서 바뀌지 않는다.
        private void TryStartUltDodge(BattleUnit unit, int now)
        {
            if (!_ultDodge.Enabled || unit.IsDodgingUltimate)
                return;

            for (int i = 0; i < _units.Count; i++)
            {
                var caster = _units[i];
                if (caster.Team == unit.Team || caster.IsDown || !caster.IsUltTelegraphing)
                    continue;

                int ticksLeft = caster.UltGoTick - now;
                if (!MentalMath.CountsThreat(unit.Judgment, caster.UltTargetId == unit.Id, ticksLeft <= _ultDodgeConcreteTicks))
                    continue;

                var area = UltimateArea.Of(caster, unit);
                if (!area.Contains(unit.Position, _ultDodge.Margin) ||
                    area.ExitDistance(unit.Position, EscapeDirection(unit, area), _ultDodge.Margin) > unit.MoveSpeedPerTick * (ticksLeft - _ultDodgeReactTicks))
                    continue;

                unit.DodgeUltCasterId = caster.Id;
                unit.DodgeUltStartTick = caster.UltStartTick;
                unit.WasHitWhileDodging = false;
                return;
            }
        }

        // 비켜서기로 한 궁극기가 아직 끝나지 않았는가(예고 중 · 돌진은 다 달릴 때까지).
        private bool TryGetDodgedCaster(BattleUnit unit, int now, out BattleUnit caster)
        {
            return TryGetUnit(unit.DodgeUltCasterId, out caster) && !caster.IsDown && caster.UltStartTick == unit.DodgeUltStartTick &&
                   (caster.IsUltTelegraphing || caster.IsCharging(now));
        }

        // 비켜서서 맞지 않은 유닛을 알린다(둘레를 치는 궁극기 = 호응까지 친 뒤 · 돌진 = 끝 둘레까지 친 뒤).
        private void AddDodgedEvents(BattleUnit caster, int now)
        {
            for (int i = 0; i < _units.Count; i++)
            {
                var unit = _units[i];
                if (unit.DodgeUltCasterId == caster.Id && unit.DodgeUltStartTick == caster.UltStartTick && !unit.WasHitWhileDodging &&
                    !unit.IsDown && unit.Hp > 0)
                    _events.Add(new BattleEvent(BattleEventKind.UltDodged, now, unit.Id, caster.Id, 0, unit.Position));
            }
        }

        private static Vector2 EscapeDirection(BattleUnit unit, in UltimateArea area)
        {
            return area.EscapeDirection(unit.Position, unit.Team, unit.BodyRadius * DodgeCenterShare);
        }

        // 여유의 절반 안쪽이면 달리기 시작해 몸이 다 빠져나오는 데(ClearMargin)까지 나간다(경계에서 떨지 않게 둘을 다르게 둔다). 휘두르는 중이면 그대로 둔다.
        private bool TryPlanUltEscape(BattleUnit unit, int now, bool wasEscaping)
        {
            if (!unit.IsDodgingUltimate || unit.IsSwinging || !TryGetDodgedCaster(unit, now, out var caster))
                return false;

            var area = UltimateArea.Of(caster, unit);
            if (!area.Contains(unit.Position, wasEscaping ? _ultDodge.ClearMargin : _ultDodge.Margin * 0.5f))
                return false;

            Vector2 direction = EscapeDirection(unit, area);
            float distance = area.ExitDistance(unit.Position, direction, _ultDodge.ClearMargin);
            if (distance <= DodgeArriveDistance)
                return false;

            unit.PlannedStep = direction * Mathf.Min(unit.MoveSpeedPerTick, distance);
            unit.LookToward(direction);
            unit.Activity = BattleUnitActivity.Moving;
            unit.IsEscapingUltimate = true;
            return true;
        }

        // 비켜선 유닛의 걸음이 다시 범위 안으로 들어가면 가장자리를 따라 흘린다(서서 기다리지 않게). 밀림 · 대시 · 자기 궁극기의 걸음은 그대로 둔다.
        private void KeepOutOfUltimate(BattleUnit unit, int now)
        {
            if (!unit.IsDodgingUltimate || unit.IsEscapingUltimate || unit.PlannedStep == Vector2.zero ||
                unit.IsKnocked(now) || unit.IsDashing(now) || unit.IsUltBusy(now) || !TryGetDodgedCaster(unit, now, out var caster))
                return;

            var area = UltimateArea.Of(caster, unit);
            float innerMargin = _ultDodge.Margin * 0.5f;
            if (area.Contains(unit.Position, innerMargin) || !area.Contains(unit.Position + unit.PlannedStep, _ultDodge.ClearMargin))
                return;

            Vector2 outward = area.BoundaryNormal(unit.Position);
            float inward = Vector2.Dot(unit.PlannedStep, outward);
            if (inward >= 0f)
                return;

            Vector2 slide = unit.PlannedStep - outward * inward;
            float minSlide = unit.MoveSpeedPerTick * DodgeMinSlideShare;
            if (slide.sqrMagnitude >= minSlide * minSlide && !area.Contains(unit.Position + slide, innerMargin))
            {
                unit.PlannedStep = slide;
                return;
            }

            unit.PlannedStep = Vector2.zero;
            unit.Activity = BattleUnitActivity.Idle;
        }

        private static void EndUltDodge(BattleUnit unit)
        {
            unit.DodgeUltCasterId = BattleUnit.NoId;
        }

        // 거리 두기를 시작할 수 있으면 물러설 자리 · 끝 틱 · 다음 쿨을 적고 true. 위치는 틱 시작 때 값만 읽는다(등록 순서에 기대지 않는다).
        // 가장 가까운 적(같으면 번호가 작은 쪽)의 반대 → ±45° → ±90° 차례로, 다른 유닛과 겹치지 않고 다른 적에게 더 가까워지지 않는 첫 자리.
        // 적 편은 회전 차례를 거울로 둔다(두 편이 좌우 거울 자리에 서므로 같은 차례면 한 편은 늘 위로, 다른 편은 늘 아래로 비킨다).
        // 안전한 자리가 없거나 벌릴 거리가 짧으면 움직이지 않고 쿨만 건다(무리한 반복 금지).
        private bool TryStartKite(BattleUnit unit, int now)
        {
            if (!_kite.Enabled || unit.AttackRange < _kite.RangedMinRange || unit.IsSwinging || now < unit.NextKiteTick ||
                unit.MoveSpeedPerTick <= 0f)
                return false;

            bool isRear = unit.Disposition == BattleDisposition.Rearguard;
            float startDistance = isRear ? unit.AttackRange * _kite.RearStartShare : _kite.StartDistance;
            float stopDistance = isRear ? unit.AttackRange * _kite.RearStopShare : _kite.StopDistance;

            BattleUnit threat = null;
            float threatSq = startDistance * startDistance;
            for (int i = 0; i < _units.Count; i++)
            {
                var other = _units[i];
                if (other.Team == unit.Team || other.IsDown)
                    continue;

                float sq = (other.Position - unit.Position).sqrMagnitude;
                if (sq < threatSq)
                {
                    threatSq = sq;
                    threat = other;
                }
            }

            if (threat == null)
                return false;

            float distance = Mathf.Sqrt(threatSq);
            float need = Mathf.Min(_kite.StepMax, Mathf.Max(0f, stopDistance - distance));
            if (need < _kite.MinStep)
            {
                unit.NextKiteTick = now + _kiteCooldownTicks;
                return false;
            }

            Vector2 away = distance > MinOverlapDistance
                ? (unit.Position - threat.Position) / distance
                : new Vector2(unit.Team == BattleTeam.Ally ? -1f : 1f, 0f);
            float firstTurn = unit.Team == BattleTeam.Enemy ? -1f : 1f;

            for (int candidate = 0; candidate < KiteTurnCount; candidate++)
            {
                Vector2 direction = Rotate(away, KiteTurnDegrees[candidate] * firstTurn);
                Vector2 point = unit.Position + direction * need;
                if (!IsSafeKitePoint(unit, point, threatSq))
                    continue;

                unit.KitePoint = point;
                unit.KiteEndTick = now + Mathf.Min(_kiteMaxTicks, Mathf.CeilToInt(need / unit.MoveSpeedPerTick) + 2);
                unit.NextKiteTick = unit.KiteEndTick + _kiteCooldownTicks;
                return true;
            }

            unit.NextKiteTick = now + _kiteCooldownTicks;
            return false;
        }

        // 그 자리에 다른 유닛이 있으면(몸 반경 합 + 여유) 안 된다(아군 앞줄을 밀지 않게) · 어떤 적이든 지금 위협보다 가까워지면 안 된다.
        private bool IsSafeKitePoint(BattleUnit unit, Vector2 point, float threatSq)
        {
            for (int i = 0; i < _units.Count; i++)
            {
                var other = _units[i];
                if (other.Id == unit.Id || other.IsDown)
                    continue;

                float sq = (other.Position - point).sqrMagnitude;
                float occupied = unit.BodyRadius + other.BodyRadius + KiteClearance;
                if (sq < occupied * occupied)
                    return false;

                if (other.Team != unit.Team && sq < threatSq)
                    return false;
            }

            return true;
        }

        private static Vector2 Rotate(Vector2 direction, float degrees)
        {
            float radians = degrees * Mathf.Deg2Rad;
            float cos = Mathf.Cos(radians);
            float sin = Mathf.Sin(radians);
            return new Vector2(direction.x * cos - direction.y * sin, direction.x * sin + direction.y * cos);
        }

        // ③ 이동: 모두 한꺼번에 옮긴다.
        private static void ApplyMovement(BattleUnit unit)
        {
            unit.Position += unit.PlannedStep;
            unit.PlannedStep = Vector2.zero;
        }

        // ③ 뒤 겹침 풀기(걸음 한 장 1-6): 같은 편 쌍 먼저 → 상대 편 쌍, 번호 순으로 몫을 모은 뒤 한꺼번에 더한다.
        // 몫은 모두 옮긴 뒤의 자리로 재므로 쌍을 도는 순서가 자리에 기대지 않는다(순서는 실수 덧셈 순서만 정한다).
        private void ResolveOverlaps()
        {
            AccumulateOverlapPushes(sameTeam: true);
            AccumulateOverlapPushes(sameTeam: false);

            for (int i = 0; i < _units.Count; i++)
            {
                var unit = _units[i];
                unit.Position += unit.OverlapPush;
                unit.OverlapPush = Vector2.zero;
            }
        }

        // 겹친 길이 × OverlapPushRatio 를 두 무게의 비로 나눠 민다(무거운 쪽이 덜 밀린다).
        private void AccumulateOverlapPushes(bool sameTeam)
        {
            int count = _units.Count;
            for (int i = 0; i < count; i++)
            {
                var a = _units[i];
                if (!CanOverlapPush(a))
                    continue;

                for (int j = i + 1; j < count; j++)
                {
                    var b = _units[j];
                    if (!CanOverlapPush(b) || (a.Team == b.Team) != sameTeam)
                        continue;

                    float contactDistance = a.BodyRadius + b.BodyRadius;
                    Vector2 aToB = b.Position - a.Position;
                    float sqrDistance = aToB.sqrMagnitude;
                    if (sqrDistance >= contactDistance * contactDistance)
                        continue;

                    float distance = Mathf.Sqrt(sqrDistance);
                    Vector2 normal = distance > MinOverlapDistance ? aToB / distance : Vector2.right;
                    float push = (contactDistance - distance) * OverlapPushRatio;
                    float totalMass = a.Mass + b.Mass;

                    a.OverlapPush -= normal * (push * b.Mass / totalMass);
                    b.OverlapPush += normal * (push * a.Mass / totalMass);
                }
            }
        }

        // 전투 불능 유닛은 쓰러져 있으므로 밀지도 밀리지도 않는다(⚑). 몸 반경 0 도 따지지 않는다.
        private static bool CanOverlapPush(BattleUnit unit)
        {
            return !unit.IsDown && unit.BodyRadius > 0f;
        }

        // ④ 타격: 맞는 때가 된 휘두르기의 피해. 불능 표시는 ⑤에서 하므로 이 틱에 먼저 0 이 된 표적도 맞는다(동시 타격).
        // 기본 공격은 휘두르기가 시작되면 맞는 때에 거리를 다시 재지 않는다(휘두른 공격은 들어간다 ⚑). 강공격은 다시 잰다(피할 수 있게).
        // 액티브 스킬(스킬 · 연계 한 장 1절 — 판단 규칙이 있을 때만): 쿨이 끝났고 휘두르는 중이 아니면, 지금 표적이 공격 사거리 안일 때
        // 한 번 바로 친다(예비동작 없음 ⚑ — 통과 같은 꼴). 궁극기가 곧 쓰일 때는 아낀다(아래). 쓰러짐은 마지막에 한꺼번에(같은 틱의 차례에 기대지 않게).
        private void UseSkill(BattleUnit unit, int now)
        {
            unit.IsSavingSkill = false;
            if (!unit.HasSkill || now < unit.NextSkillTick || unit.IsDown || unit.IsSwinging || unit.HasMoveInput || unit.IsStaggered(now) ||
                unit.IsRetreating || unit.IsDashing(now) || unit.IsBlocking || unit.IsEvading || unit.IsUltBusy(now) || unit.IsKnocked(now) ||
                unit.IsEscapingUltimate)
                return;
            // «아낌»(판단 4단계 🔵 — 궁극기가 쓸 수 있거나 곧 풀리면 액티브에 기회비용을 매긴다): 궁극기가 곧 풀리거나(아낌 문턱 안),
            // 풀렸고 지금 쓸 상대가 거리 안에 있으면 액티브를 쓰지 않는다. 풀렸어도 쓸 상대가 없으면 기회비용이 없으니 쓴다 ⚑(끝없이 아끼지 않게).
            // 궁극기가 없는 유닛은 아끼지 않는다. 아끼는 동안 IsSavingSkill(표현이 «아끼는 중»을 그린다 — 결과는 바꾸지 않는다).
            if (_ultimate.Enabled && unit.HasUltimate)
            {
                int ticksUntilUltimate = unit.NextUltTick - now;
                bool isSaving = ticksUntilUltimate > 0 ? ticksUntilUltimate <= _ultSaveTicks : HasUltimateTargetInRange(unit);
                if (isSaving)
                {
                    unit.IsSavingSkill = true;
                    return;
                }
            }

            if (!TryGetValidTarget(unit, out var target))
                return;

            Vector2 toTarget = target.Position - unit.Position;
            if (toTarget.sqrMagnitude > unit.AttackRange * unit.AttackRange)
                return;

            unit.NextSkillTick = now + unit.SkillCooldownTicks;
            unit.SkillWaitTicks = unit.SkillCooldownTicks;
            unit.SkillSerial++;
            unit.LookToward(toTarget);

            int removedHp = Mathf.Min(unit.SkillDamage, target.Hp);
            target.Hp -= removedHp;
            if (removedHp > 0)
                target.LastAttackerId = unit.Id;

            _events.Add(new BattleEvent(BattleEventKind.Skill, now, unit.Id, target.Id, removedHp, target.Position));
            Knock(target, unit.Position, unit.SkillKnockback, _skillKnockTicks, now);
        }

        // 맞은 유닛을 from 의 반대쪽으로 distance 만큼 ticks 틱에 걸쳐 민다(다음 틱부터). 쓰러질 유닛 · 거리 0 이면 밀지 않는다.
        private static void Knock(BattleUnit target, Vector2 from, float distance, int ticks, int now)
        {
            if (distance <= 0f || target.IsDown || target.Hp <= 0)
                return;

            Vector2 away = target.Position - from;
            float length = away.magnitude;
            Vector2 direction = length > 0.0001f ? away / length : (target.Team == BattleTeam.Ally ? Vector2.left : Vector2.right);
            int knockTicks = Mathf.Max(1, ticks);
            target.KnockStepPerTick = direction * (distance / knockTicks);
            target.KnockEndTick = now + 1 + knockTicks;
        }

        // ── 궁극기 · 호응 ──

        // 궁극기 동안의 걸음(PlanAction 이 부른다).
        private void PlanUltimateStep(BattleUnit unit, int now)
        {
            if (unit.IsUltTelegraphing)
            {
                bool leaping = unit.UltLeapTick != BattleUnit.NoTick && now >= unit.UltLeapTick;
                unit.PlannedStep = leaping ? unit.UltLeapStepPerTick : Vector2.zero;
                unit.LookToward(unit.UltAim - unit.Position);
                unit.Activity = leaping ? BattleUnitActivity.Chasing : BattleUnitActivity.Charging;
                return;
            }

            if (unit.IsCharging(now))
            {
                unit.PlannedStep = unit.ChargeStepPerTick;
                unit.Activity = BattleUnitActivity.Chasing;
                return;
            }

            unit.PlannedStep = Vector2.zero;
            unit.Activity = BattleUnitActivity.Idle;
        }

        // 틱마다(이동 · 겹침 풀기 · 스킬 뒤 · 맞음 전): 발동 → 돌진 진행 → 새 예고(편마다 한 명).
        private void StepUltimates(int now)
        {
            int count = _units.Count;

            // 발동 틱이 된 예고: 둘레를 치는 것(내려찍기 · 광역 마법) 먼저 → 돌진, 같은 꼴은 번호 순(통 그대로 — 같은 틱의 발동은 «동시»라 먼저 친 쪽이 뒤 발동을 지우지 못한다).
            for (int pass = 0; pass < 2; pass++)
            {
                bool strikesAroundAim = pass == 0;
                for (int i = 0; i < count; i++)
                {
                    var unit = _units[i];
                    if (!unit.IsUltTelegraphing || unit.Ultimate.StrikesAroundAim != strikesAroundAim || now < unit.UltGoTick)
                        continue;

                    if (unit.IsDown)
                    {
                        EndUltimate(unit, now);
                        continue;
                    }

                    if (strikesAroundAim)
                        FireAroundAim(unit, now);
                    else if (unit.Hp > 0)
                        StartCharge(unit, now);
                    else
                        EndUltimate(unit, now);
                }
            }

            // 예고 중 쓰러지면 거둔다 · 달리는 돌진은 길 위의 적을 한 번씩 치고, 끝 틱에 둘레를 친다.
            for (int i = 0; i < count; i++)
            {
                var unit = _units[i];
                if (unit.IsUltTelegraphing && unit.IsDown)
                {
                    EndUltimate(unit, now);
                    continue;
                }

                if (unit.IsCharging(now) && !unit.IsDown)
                    StepCharge(unit, now);
            }

            TryBeginUltimate(BattleTeam.Ally, now);
            TryBeginUltimate(BattleTeam.Enemy, now);
        }

        // 그 편에 예고 · 돌진 중인 유닛이 없으면 번호 순으로 첫 «쓸 수 있는» 유닛 하나가 예고를 시작한다.
        // 표적 = 지금 표적이 거리 안이면 그것, 아니면 거리 안 적 가운데 성향 점수가 가장 높은 유닛(같으면 번호 순 — 통 그대로).
        private void TryBeginUltimate(BattleTeam team, int now)
        {
            for (int i = 0; i < _units.Count; i++)
            {
                var other = _units[i];
                if (other.Team == team && !other.IsDown && (other.IsUltTelegraphing || other.IsCharging(now)))
                    return;
            }

            for (int i = 0; i < _units.Count; i++)
            {
                var unit = _units[i];
                if (unit.Team != team || !unit.HasUltimate || unit.IsDown || now < unit.NextUltTick || unit.IsUltBusy(now) ||
                    unit.IsSwinging || unit.HasMoveInput || unit.IsStaggered(now) || unit.IsKnocked(now) || unit.IsDashing(now) ||
                    unit.IsBlocking || unit.IsEvading || unit.IsRetreating || unit.IsEscapingUltimate)
                    continue;

                if (!TryFindUltimateTarget(unit, now, out var target) || IsWaitingForCluster(unit, target.Position, now))
                    continue;

                BeginUltimate(unit, target, now);
                return;
            }
        }

        private bool TryFindUltimateTarget(BattleUnit unit, int now, out BattleUnit target)
        {
            if (TryGetValidTarget(unit, out target) && IsInUltimateRange(unit, target))
                return true;

            target = null;
            float bestScore = float.MinValue;
            for (int i = 0; i < _units.Count; i++)
            {
                var candidate = _units[i];
                if (!unit.CanTarget(candidate) || !IsInUltimateRange(unit, candidate))
                    continue;

                float score = _judge != null ? _judge.Score(unit, candidate, _units, now) : -(candidate.Position - unit.Position).sqrMagnitude;
                if (score > bestScore)
                {
                    bestScore = score;
                    target = candidate;
                }
            }

            return target != null;
        }

        // 광역 스킬 선호(판단 명세 4-5 «뭉침 대기»): 범위에 드는 적이 모자라면 기다린다. 준비된 지 오래면 그냥 쓴다.
        private bool IsWaitingForCluster(BattleUnit unit, Vector2 aim, int now)
        {
            return unit.Disposition == BattleDisposition.Aoe && _ultimate.ClusterMinTargets > 1 &&
                   now - unit.NextUltTick < _ultClusterWaitTicks && CountInUltimateArea(unit, aim) < _ultimate.ClusterMinTargets;
        }

        // aim 을 겨눴을 때 범위에 드는 적 수(둘레 · 돌진은 길 + 끝 둘레).
        private int CountInUltimateArea(BattleUnit unit, Vector2 aim)
        {
            var spec = unit.Ultimate;
            Vector2 path = aim - unit.Position;
            float pathSqr = path.sqrMagnitude;
            int count = 0;
            for (int i = 0; i < _units.Count; i++)
            {
                var other = _units[i];
                if (!unit.CanTarget(other))
                    continue;

                float aroundRadius = spec.StrikesAroundAim ? spec.Radius : spec.EndRadius;
                bool isInside = (other.Position - aim).sqrMagnitude <= aroundRadius * aroundRadius;
                if (!isInside && !spec.StrikesAroundAim)
                {
                    float along = pathSqr > 0f ? Mathf.Clamp01(Vector2.Dot(other.Position - unit.Position, path) / pathSqr) : 0f;
                    float reach = spec.Radius + other.BodyRadius;
                    isInside = (other.Position - (unit.Position + path * along)).sqrMagnitude <= reach * reach;
                }

                if (isInside)
                    count++;
            }

            return count;
        }

        private bool HasUltimateTargetInRange(BattleUnit unit)
        {
            for (int i = 0; i < _units.Count; i++)
            {
                var candidate = _units[i];
                if (unit.CanTarget(candidate) && IsInUltimateRange(unit, candidate))
                    return true;
            }

            return false;
        }

        private bool IsInUltimateRange(BattleUnit unit, BattleUnit target)
        {
            float distanceSqr = (target.Position - unit.Position).sqrMagnitude;
            return distanceSqr >= _ultimate.MinDistance * _ultimate.MinDistance && distanceSqr <= _ultimate.MaxDistance * _ultimate.MaxDistance;
        }

        // 예고 시작: 조준점 = 그 순간 표적 자리(고정 — 마지막 순간 표적을 바꾸지 않는다) · 내려찍기는 뛰어들 걸음을 미리 정한다.
        private void BeginUltimate(BattleUnit unit, BattleUnit target, int now)
        {
            unit.UltStartTick = now;
            unit.UltGoTick = now + _ultTelegraphTicks;
            unit.UltAim = target.Position;
            unit.UltTargetId = target.Id;
            unit.UltLeapTick = BattleUnit.NoTick;
            unit.UltLeapStepPerTick = Vector2.zero;

            Vector2 toAim = unit.UltAim - unit.Position;
            float distance = toAim.magnitude;
            if (unit.Ultimate.Kind == UltimateKind.Smash && _ultLeapTicks > 0 && distance > unit.BodyRadius)
            {
                // 조준점 바로 앞(몸 반경만큼 덜)에 내려앉는다.
                Vector2 landing = unit.UltAim - toAim / distance * unit.BodyRadius;
                unit.UltLeapTick = unit.UltGoTick - _ultLeapTicks;
                unit.UltLeapStepPerTick = (landing - unit.Position) / _ultLeapTicks;
            }

            unit.LookToward(toAim);
            unit.Activity = BattleUnitActivity.Charging;
            _events.Add(new BattleEvent(BattleEventKind.UltStart, now, unit.Id, target.Id, _ultTelegraphTicks, unit.UltAim));
        }

        private void EndUltimate(BattleUnit unit, int now)
        {
            unit.UltGoTick = BattleUnit.NoTick;
            unit.UltLeapTick = BattleUnit.NoTick;
            unit.NextUltTick = now + _ultCooldownTicks;
            unit.UltWaitTicks = _ultCooldownTicks;
        }

        // 끊기(시전 차단 — 통 그대로): 예고 중에 강공격 · 궁극기 · 따라 찍기를 실제로 맞으면 예고를 거두고 잠깐 굳는다. 기본 공격 · 액티브로는 끊지 못한다.
        // 이 틱에 발동하는 예고는 이미 터지는 중이라 끊지 못하고, 그 타격에 쓰러질 유닛은 끊긴 것이 아니라 쓰러진 것이다.
        private void TryBreakUltimate(BattleUnit striker, BattleUnit target, int now)
        {
            if (_ultBreakStaggerTicks <= 0 || !target.IsUltTelegraphing || now >= target.UltGoTick || target.Hp <= 0)
                return;

            EndUltimate(target, now);
            target.StaggerEndTick = Mathf.Max(target.StaggerEndTick, now + 1 + _ultBreakStaggerTicks);
            _events.Add(new BattleEvent(BattleEventKind.UltBroken, now, striker.Id, target.Id, _ultBreakStaggerTicks, target.Position));
        }

        // 둘레를 치는 궁극기(내려찍기 · 광역 마법) 발동: 호응을 먼저 정하고(친 뒤의 상태를 읽지 않게) · 넓히기가 있으면 범위를 넓혀 친 뒤 · 따라 찍기는 같은 조준점을 줄여 친다.
        private void FireAroundAim(BattleUnit unit, int now)
        {
            var spec = unit.Ultimate;
            Vector2 aim = unit.UltAim;
            FindComboResponders(unit);

            bool widened = false;
            for (int i = 0; i < _comboPicks.Count; i++)
                widened |= _comboPicks[i].Action == ComboAction.Widen;

            float radius = spec.Radius * (widened ? _combo.WidenShare : 1f);
            int fireEvent = _events.Count;
            _events.Add(default);
            int hits = AreaStrike(unit, aim, radius, spec.Damage, spec.Knockback, now);
            _events[fireEvent] = new BattleEvent(BattleEventKind.UltFire, now, unit.Id, BattleUnit.NoId, hits, aim);
            EndUltimate(unit, now);

            FireCombo(unit, aim, spec.Radius, spec.Damage, spec.Knockback, now);
            AddDodgedEvents(unit, now);
        }

        // 돌진 발동: 조준점까지 ChargeSpeed 로 달린다(다음 틱부터). 따라 찍기는 출발 틱에 조준점 둘레(끝 둘레 반지름)를 친다 · 넓히기는 돌진엔 효과 없음(이벤트만 — 통 그대로).
        private void StartCharge(BattleUnit unit, int now)
        {
            var spec = unit.Ultimate;
            Vector2 aim = unit.UltAim;
            FindComboResponders(unit);
            EndUltimate(unit, now);

            Vector2 toAim = aim - unit.Position;
            float distance = toAim.magnitude;
            float stepLength = _ultimate.ChargeSpeed / TicksPerSecond;
            int ticks = stepLength > 0f ? Mathf.Max(1, Mathf.CeilToInt(distance / stepLength)) : 1;
            unit.ChargeStepPerTick = distance > 0.0001f ? toAim / ticks : Vector2.zero;
            unit.ChargeEndTick = now + 1 + ticks;
            unit.ChargeHitIds.Clear();
            unit.LookToward(toAim);
            _events.Add(new BattleEvent(BattleEventKind.UltFire, now, unit.Id, BattleUnit.NoId, 0, aim));

            float followRadius = spec.EndRadius > 0f ? spec.EndRadius : spec.Radius;
            FireCombo(unit, aim, followRadius, spec.Damage, spec.Knockback, now);
        }

        // 달리는 틱(이번 틱에 옮긴 뒤): 길 위(반폭 + 상대 몸)의 적을 한 번씩 · 마지막 틱이면 끝 둘레를 치고 숨 고르기.
        private void StepCharge(BattleUnit unit, int now)
        {
            var spec = unit.Ultimate;
            for (int i = 0; i < _units.Count; i++)
            {
                var other = _units[i];
                if (!unit.CanTarget(other) || other.Hp <= 0 || unit.ChargeHitIds.Contains(other.Id))
                    continue;

                float reach = spec.Radius + other.BodyRadius;
                if ((other.Position - unit.Position).sqrMagnitude > reach * reach)
                    continue;

                unit.ChargeHitIds.Add(other.Id);
                StrikeOne(unit, other, unit.Position, spec.Damage, spec.Knockback, now);
            }

            if (now != unit.ChargeEndTick - 1)
                return;

            if (spec.EndDamage > 0 && spec.EndRadius > 0f)
                AreaStrike(unit, unit.Position, spec.EndRadius, spec.EndDamage, spec.EndKnockback, now);

            AddDodgedEvents(unit, now);
            unit.RecoverEndTick = now + 1 + _ultRecoverTicks;
        }

        // 중심에서 radius 안(중심 거리)의 적을 번호 순으로 친다. 맞힌 수를 돌려준다.
        private int AreaStrike(BattleUnit striker, Vector2 center, float radius, int damage, float knockback, int now)
        {
            int hits = 0;
            float radiusSqr = radius * radius;
            for (int i = 0; i < _units.Count; i++)
            {
                var other = _units[i];
                if (other.Team == striker.Team || other.IsDown || other.Hp <= 0 || (other.Position - center).sqrMagnitude > radiusSqr)
                    continue;

                StrikeOne(striker, other, center, damage, knockback, now);
                hits++;
            }

            return hits;
        }

        // 한 유닛을 친다(막기 · 피하기 없음 ⚑ — 궁극기는 막을 수 없다). 피해 · 밀림 · 이벤트.
        private void StrikeOne(BattleUnit striker, BattleUnit target, Vector2 pushFrom, int damage, float knockback, int now)
        {
            int removedHp = Mathf.Min(damage, target.Hp);
            target.Hp -= removedHp;
            if (removedHp > 0)
                target.LastAttackerId = striker.Id;

            target.WasHitWhileDodging = true;
            _events.Add(new BattleEvent(BattleEventKind.UltHit, now, striker.Id, target.Id, removedHp, target.Position));
            TryBreakUltimate(striker, target, now);
            Knock(target, pushFrom, knockback, _ultKnockTicks, now);
        }

        // 호응(스킬 · 연계 한 장 3절 🔵): 같은 편 · 살아 있음 · 굳지 않음 · 짝 · 근처. 순서 = 특화 먼저 → 가까운 순 → 번호 순 · 최대 MaxResponders.
        private void FindComboResponders(BattleUnit caster)
        {
            _comboPicks.Clear();
            if (!_combo.Enabled)
                return;

            for (int i = 0; i < _bonds.Count; i++)
            {
                var bond = _bonds[i];
                int otherId = bond.A == caster.Id ? bond.B : bond.B == caster.Id ? bond.A : BattleUnit.NoId;
                if (!TryGetUnit(otherId, out var other) || other.IsDown || other.Hp <= 0 || other.IsStaggered(CurrentTick))
                    continue;

                float near = bond.Near > 0f ? bond.Near : _combo.Near;
                float distanceSqr = (other.Position - caster.Position).sqrMagnitude;
                if (distanceSqr > near * near)
                    continue;

                bool special = bond.SpecialFromId == caster.Id;
                var pick = new ComboPick
                {
                    UnitId = otherId,
                    Action = special && bond.SpecialWidens ? ComboAction.Widen : ComboAction.Follow,
                    Special = special,
                    DistanceSqr = distanceSqr,
                };

                int insertAt = _comboPicks.Count;
                while (insertAt > 0 && ComesBefore(pick, _comboPicks[insertAt - 1]))
                    insertAt--;
                _comboPicks.Insert(insertAt, pick);
            }

            if (_comboPicks.Count > _combo.MaxResponders)
                _comboPicks.RemoveRange(_combo.MaxResponders, _comboPicks.Count - _combo.MaxResponders);
        }

        private static bool ComesBefore(in ComboPick a, in ComboPick b)
        {
            if (a.Special != b.Special)
                return a.Special;
            if (a.DistanceSqr != b.DistanceSqr)
                return a.DistanceSqr < b.DistanceSqr;
            return a.UnitId < b.UnitId;
        }

        // 호응 실행(참여 순서대로 이벤트): 넓히기 = 이벤트만(범위는 원 궁극기가 이미 넓혀 쳤다) · 따라 찍기 = 같은 조준점을 FollowShare 배로.
        // 호응 기사의 쿨 · 자리 · 동작은 바꾸지 않는다(비용 0).
        private void FireCombo(BattleUnit caster, Vector2 aim, float radius, int damage, float knockback, int now)
        {
            for (int i = 0; i < _comboPicks.Count; i++)
            {
                var pick = _comboPicks[i];
                if (!TryGetUnit(pick.UnitId, out var responder))
                    continue;

                _events.Add(new BattleEvent(BattleEventKind.Combo, now, responder.Id, caster.Id, (int)pick.Action, aim));
                if (pick.Action == ComboAction.Follow)
                {
                    int followDamage = Mathf.RoundToInt(damage * _combo.FollowShare);
                    if (followDamage > 0)
                        AreaStrike(responder, aim, radius, followDamage, knockback * _combo.FollowShare, now);
                }
            }

            _comboPicks.Clear();
        }

        private void ResolveHit(BattleUnit unit, int now)
        {
            if (!unit.IsSwinging || unit.HasHitThisSwing)
                return;

            if (now < unit.SwingStartTick + unit.SwingHitTicks)
                return;

            unit.HasHitThisSwing = true;

            // 휘두르는 동안 표적은 바뀌지 않고 표적을 잃은 휘두르기는 ①에서 끊기므로 보통 늘 겨눌 수 있다(지키는 검사).
            if (!TryGetValidTarget(unit, out var target))
                return;

            if (unit.IsHeavySwing)
            {
                ResolveHeavyHit(unit, target, now);
                return;
            }

            int removedHp = Mathf.Min(unit.AttackDamage, target.Hp);
            target.Hp -= removedHp;
            if (removedHp > 0)
                target.LastAttackerId = unit.Id;

            _events.Add(new BattleEvent(BattleEventKind.Hit, now, unit.Id, target.Id, removedHp, target.Position));
        }

        // 강공격의 맞는 순간: 닿는 거리 밖이면 빗나감 · 이 강공격을 막는 중이면 막은 피해(패링 패시브면 받아치기를 함께 건다).
        // 바꾸는 것: 표적의 HP · 패링 셈 · (받아치면) 공격자 자신의 굳음 — 다른 공격자의 ④가 읽는 값이 아니다(같은 표적의 같은 틱 막기는 하나뿐).
        private void ResolveHeavyHit(BattleUnit attacker, BattleUnit target, int now)
        {
            if ((target.Position - attacker.Position).sqrMagnitude > attacker.HeavyReach * attacker.HeavyReach)
            {
                _events.Add(new BattleEvent(BattleEventKind.Evaded, now, target.Id, attacker.Id, 0, target.Position));
                return;
            }

            bool isBlocked = target.BlockThreatId == attacker.Id && target.BlockThreatSerial == attacker.AttackSerial;
            bool isParried = isBlocked && target.Passive == BattlePassive.Parry && target.GuardArt >= _heavyRules.BlockMinGuardArt &&
                             TryParry(target);

            // 반올림은 0.5 를 올린다(통과 같게 ⚑). 패링은 보통 막기보다 아프지 않다(배율이 더 크게 들어와도 막기 배율로 자른다).
            int damage = attacker.HeavyDamage;
            if (isParried)
                damage = DefenseMath.RoundHalfUp(damage * Mathf.Min(_parryDamageScale, target.BlockDamageScale));
            else if (isBlocked)
                damage = DefenseMath.RoundHalfUp(damage * target.BlockDamageScale);

            int removedHp = Mathf.Min(Mathf.Max(0, damage), target.Hp);
            target.Hp -= removedHp;
            if (removedHp > 0)
                target.LastAttackerId = attacker.Id;

            _events.Add(new BattleEvent(BattleEventKind.Hit, now, attacker.Id, target.Id, removedHp, target.Position));

            if (isParried)
            {
                // 받아쳐진 쪽은 강공격 뒤 굳음이 ParryStagger 만큼 길어진다(그동안 움직이거나 휘두르지 않는다).
                attacker.StaggerEndTick = attacker.SwingStartTick + attacker.HeavyDurationTicks + _parryStaggerTicks;
                attacker.NextAttackTick = Mathf.Max(attacker.NextAttackTick, attacker.StaggerEndTick);
                _events.Add(new BattleEvent(BattleEventKind.Parried, now, target.Id, attacker.Id, removedHp, target.Position));
            }
            else if (isBlocked)
            {
                _events.Add(new BattleEvent(BattleEventKind.Guarded, now, target.Id, attacker.Id, removedHp, target.Position));
            }
            else
            {
                TryBreakUltimate(attacker, target, now);
            }
        }

        // 패링의 누적 셈(운 없음 · 천분율 정수): 성공률을 더해 1000 이상이면 성공하고 1000 을 뺀다.
        // 시도 = 막은 강공격이 닿는 거리 안에서 실제로 맞은 때만(빗나감 · 끊김 · 대시는 세지 않는다).
        private static bool TryParry(BattleUnit unit)
        {
            unit.ParryCharge += unit.ParryChancePermille;
            if (unit.ParryCharge < PermilleOne)
                return false;

            unit.ParryCharge -= PermilleOne;
            return true;
        }

        // ⑤ 불능: HP 0 이면 전투 불능. 지우지 않고 자리에 남긴다.
        private void ResolveDown(BattleUnit unit, int now)
        {
            if (unit.IsDown || unit.Hp > 0)
                return;

            unit.IsDown = true;
            unit.IsSwinging = false;
            unit.TargetId = BattleUnit.NoId;
            unit.Activity = BattleUnitActivity.Down;
            EndBlock(unit);
            EndDash(unit, now);
            EndEvade(unit);
            EndUltDodge(unit);
            unit.IsEscapingUltimate = false;
            unit.IsRetreating = false;
            unit.StayMode = StayMode.None;

            _events.Add(new BattleEvent(BattleEventKind.Down, now, unit.LastAttackerId, unit.Id, 0, unit.Position));
        }

        private static void EndSwingIfFinished(BattleUnit unit, int now)
        {
            if (unit.IsSwinging && now >= unit.SwingStartTick + unit.SwingDurationTicks)
                unit.IsSwinging = false;
        }

        // 휘두르기를 시작한다. 강공격 간격이 찼으면 기본 공격 대신 강공격(예고 → 맞는 때 → 뒤 굳음)을 시작하고 알린다.
        private void StartSwing(BattleUnit unit, int now)
        {
            bool isHeavy = unit.HasHeavyAttack && now >= unit.NextHeavyTick;

            unit.IsSwinging = true;
            unit.IsHeavySwing = isHeavy;
            unit.SwingStartTick = now;
            unit.HasHitThisSwing = false;
            unit.AttackSerial++;

            if (!isHeavy)
            {
                unit.NextAttackTick = now + unit.AttackIntervalTicks;
                unit.Activity = BattleUnitActivity.Attacking;
                return;
            }

            // 강공격이 끝나기 전에는 다음 휘두르기를 시작하지 않는다.
            unit.NextAttackTick = now + Mathf.Max(unit.AttackIntervalTicks, unit.HeavyDurationTicks);
            unit.NextHeavyTick = now + unit.HeavyAttackCooldownTicks;
            unit.Activity = unit.HeavyHitTicks > unit.AttackHitTicks ? BattleUnitActivity.Charging : BattleUnitActivity.Attacking;
            _events.Add(new BattleEvent(BattleEventKind.HeavyStart, now, unit.Id, unit.TargetId, unit.HeavyHitTicks, unit.Position));
        }

        // 휘두르기를 끊는다. 피해가 들어가기 전이면 간격(강공격이면 강공격 간격도)을 돌려준다(헛손질로 다음 휘두르기가 늦어지지 않게).
        // 피해가 들어간 뒤면 간격은 그대로다(움직였다 멈추기로 공격 간격을 줄일 수 없게).
        private static void CancelSwing(BattleUnit unit)
        {
            if (!unit.IsSwinging)
                return;

            unit.IsSwinging = false;

            if (!unit.HasHitThisSwing)
            {
                unit.NextAttackTick = unit.SwingStartTick;
                if (unit.IsHeavySwing)
                    unit.NextHeavyTick = unit.SwingStartTick;
            }
        }

        private static void EndBlock(BattleUnit unit)
        {
            unit.BlockThreatId = BattleUnit.NoId;
        }

        private static void EndDash(BattleUnit unit, int now)
        {
            if (unit.IsDashing(now))
                unit.DashEndTick = now;
        }

        private static void EndEvade(BattleUnit unit)
        {
            unit.EvadeThreatId = BattleUnit.NoId;
        }

        private void ChangeTarget(BattleUnit unit, int targetId, int now)
        {
            unit.StayMode = StayMode.None;
            ChangeIntent(unit, targetId, IntentReason.Nearest, now);
        }

        // 표적이나 이유가 바뀔 때만 알린다(성향이 없는 유닛은 이유가 늘 Nearest = 0 이라 표적이 바뀔 때만).
        private void ChangeIntent(BattleUnit unit, int targetId, IntentReason reason, int now)
        {
            if (unit.TargetId == targetId && unit.IntentReason == reason)
                return;

            unit.TargetId = targetId;
            unit.IntentReason = reason;
            _events.Add(new BattleEvent(BattleEventKind.Intent, now, unit.Id, targetId, (int)reason, unit.Position));
        }

        private bool TryGetValidTarget(BattleUnit unit, out BattleUnit target)
        {
            if (TryGetUnit(unit.TargetId, out target) && unit.CanTarget(target))
                return true;

            target = null;
            return false;
        }

        private bool IsValidTarget(BattleUnit unit, int targetId)
        {
            return TryGetUnit(targetId, out var target) && unit.CanTarget(target);
        }

        private static Vector2 SanitizeMoveInput(Vector2 moveAxis)
        {
            float sqrLength = moveAxis.x * moveAxis.x + moveAxis.y * moveAxis.y;

            // 0 · NaN 은 비교가 거짓이라 함께 걸러진다. 무한대도 입력 없음으로 본다.
            if (!(sqrLength > BattleUnit.MinDirectionSqrLength) || float.IsInfinity(sqrLength))
                return Vector2.zero;

            return sqrLength > 1f ? moveAxis / Mathf.Sqrt(sqrLength) : moveAxis;
        }

        private static float FiniteOrZero(float value)
        {
            return float.IsNaN(value) || float.IsInfinity(value) ? 0f : value;
        }

        private static bool IsFinite(Vector2 value)
        {
            return !float.IsNaN(value.x) && !float.IsInfinity(value.x)
                && !float.IsNaN(value.y) && !float.IsInfinity(value.y);
        }
    }
}

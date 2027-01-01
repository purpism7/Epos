using System.Collections.Generic;
using UnityEngine;

using Battles;
using Battles.Simulation;
using Characters;
using Characters.Data;
using Commons;

namespace Managers
{
    /// <summary>판 흐름(BattleMode)이 보는 전투 진행자의 얼굴. 판의 결과를 알리고, 같은 배치로 다시 시작한다.</summary>
    public interface IBattleManager
    {
        /// <summary>지금 판의 결과. 끝나기 전에는 Ongoing.</summary>
        BattleOutcome Outcome { get; }

        /// <summary>한쪽이 모두 전투 불능이 된 틱이 끝난 뒤 한 번 알린다(그 틱의 OnBattleEvent 다음). 판이 끝나도 틱은 계속 돈다(남은 쪽은 서서 기다린다).</summary>
        event System.Action<BattleOutcome> OnBattleEnded;

        /// <summary>
        /// 같은 배치(처음 자리 · 편 · 순서)로 판을 처음부터 다시 시작한다. 능력치는 이때 캐릭터 데이터 · 인스펙터에서 다시 읽는다(판 사이에 값을 고쳐 볼 수 있게).
        /// 틱을 돌리는 도중(이벤트를 받는 쪽)에서 부르면 무시한다.
        /// </summary>
        void Restart();

        /// <summary>틱이 하나 끝날 때마다 그 틱의 이벤트(Intent · Hit · Down · 강공격 · 막기 · 대시 …)를 생긴 순서대로 알린다. 받는 쪽(표현)은 읽기만 한다.</summary>
        event System.Action<BattleEvent> OnBattleEvent;

        /// <summary>유닛 번호의 캐릭터(표현이 그림 · 편을 찾을 때). 없거나 파괴됐으면 false.</summary>
        bool TryGetCharacter(int unitId, out Character character);

        /// <summary>유닛 번호의 시뮬 유닛(표현이 성향 · 편 같은 상태를 읽을 때 — 읽기만 한다). 판이 없거나 번호가 없으면 false.</summary>
        bool TryGetUnit(int unitId, out BattleUnit unit);

        /// <summary>지금 판에서 돈 틱 수(표현이 유닛의 «몇 틱부터» 값과 견준다). 판이 없으면 0.</summary>
        int CurrentTick { get; }

        /// <summary>유닛의 보이는 이름(캐릭터 데이터의 이름 — 없으면 캐릭터 오브젝트 이름). 컷인 · 호응 표시가 읽는다.</summary>
        bool TryGetUnitName(int unitId, out string name);

        /// <summary>caster 가 궁극기를 쓸 때 responder 가 특화 짝으로 호응하면 그 전용 이름(예: 공명 강타). 범용 · 짝 없음이면 false.</summary>
        bool TryGetComboName(int casterId, int responderId, out string name);

        /// <summary>우리 편의 지금 팀 방침.</summary>
        TeamPolicy AllyPolicy { get; }

        /// <summary>우리 편이 방침을 다시 바꿀 수 있기까지 남은 시간(전투 시간 초 · 0 = 지금 바꿀 수 있다).</summary>
        float AllyPolicyCooldownLeftSec { get; }

        /// <summary>우리 편의 방침을 바꾼다. 다음 틱에 모두가 다시 판단한다. 같은 방침 · 쿨이 덜 끝남 · 끝난 판 · 틱을 돌리는 도중이면 false.</summary>
        bool TryChangeAllyPolicy(TeamPolicy policy);
    }
    
    /// <summary>
    /// 전투의 유니티 쪽 진행자. 순수 전투 시뮬(BattleSimulation)과 캐릭터(표현)가 만나는 유일한 곳이다. 시뮬은 이 클래스를 모른다.
    /// 프레임마다(GameManager.Update — 입력 다음):
    ///   ① 캐릭터마다 이동 입력(ActionController.MoveInput)을 시뮬에 넣는다(몬스터는 늘 0 → 자동 행동만).
    ///   ② 흐른 시간만큼 고정 간격 틱을 돌린다(TickAccumulator). 틱이 하나 끝날 때마다 그 틱의 이벤트를 OnBattleEvent 로 알린다.
    ///   ③ 캐릭터 그림을 시뮬 상태에 맞춘다(BattleUnitPresenter · 보간 없음).
    /// 유닛 번호 = _characters 의 칸 번호(CharacterManager.AllCharacters 가운데 켜져 있는 것의 순서).
    /// </summary>
    public class BattleManager : Entity, IBattleManager
    {
        // 한 프레임에 따라잡는 최대 시간(초 · 60틱/초면 3틱). 이보다 밀린 시간은 버린다(멈칫 · 디버거 정지 뒤 몰아서 돌지 않게).
        // 틱 수가 아니라 시간으로 정한다 — 틱 수/초를 올려도 평소 프레임에서 한도에 걸려 전투가 느려지지 않게.
        // ⚑ 0.25 → 0.05(12-20): 멈칫한 프레임에 15틱을 몰아 돌면 기사가 한 칸 넘게 순간이동해 여러 개로 보였다 — 이제 멈칫하면 전투가 잠깐 느려진다(초당 20프레임 아래에서만).
        private const float MaxCatchUpSeconds = 0.05f;

        /// <summary>
        /// 틱이 하나 끝날 때마다 그 틱의 이벤트를 생긴 순서대로 알린다(틱 도중에는 알리지 않는다).
        /// 연출 · 소리 · UI 가 여기에 붙고(Down: Source = 마지막으로 때린 유닛, Target = 쓰러진 유닛), TryGetCharacter 로 캐릭터를 찾는다.
        /// (쓰러짐 그림 · 머리 위 HP 바는 이벤트가 아니라 시뮬 상태를 읽어 BattleUnitPresenter 가 맞춘다.)
        /// 받는 쪽은 읽기만 한다. 받는 쪽에서 ChainUpdate 를 다시 불러도 무시된다.
        /// </summary>
        public event System.Action<BattleEvent> OnBattleEvent = null;

        /// <summary>궁극기 · 연계기가 맞는 순간의 조용함(0 = 평소 · 1 = 맞는 순간). 강공격 예고 원을 흐리게만 한다 — 시뮬은 모른다.</summary>
        public float Hush { get; set; } = 0f;

        public event System.Action<BattleOutcome> OnBattleEnded = null;

        public BattleOutcome Outcome { get; private set; } = BattleOutcome.Ongoing;

        private readonly List<Character> _characters = new List<Character>();                    // [유닛 번호]
        private readonly List<string> _unitNames = new List<string>();                         // [유닛 번호] 판을 시작할 때 데이터에서
        // 특화 짝의 전용 이름: (궁극기 쓴 유닛, 호응 유닛) → 이름. 판을 시작할 때 짝 표에서.
        private readonly Dictionary<(int, int), string> _comboNames = new Dictionary<(int, int), string>();
        private readonly List<BattleUnitPresenter> _presenters = new List<BattleUnitPresenter>(); // [유닛 번호]
        // 다시 하기가 같은 배치로 시작하도록 처음 등록할 때의 편 · 자리를 적어 둔다. [유닛 번호]
        private readonly List<BattleTeam> _teams = new List<BattleTeam>();
        private readonly List<Vector2> _startPositions = new List<Vector2>();

        private BattleRules _rules = default;
        private HeavyAttackRules _heavyRules = default;
        // 성향 판단 규칙(만든 뒤 바뀌지 않아 판마다 같이 쓴다). null 이면 성향을 쓰지 않는다.
        private JudgementRules _judgementRules = null;
        // 표적 고르기(상태가 없어 판마다 다시 만들지 않는다).
        private ITargetSelector _targetSelector = null;
        private BattleSimulation _simulation = null;
        private TickAccumulator _tickAccumulator = null;
        private bool _logEvents = false;
        private bool _isRunningTicks = false;
        // 판을 시작할 때의 우리 방침(편성에서 고른 것). 다시 하기도 여기서 시작한다.
        private TeamPolicy _allyStartPolicy = TeamPolicy.Flexible;
        private ICharacterDataSource _characterData = null;

        /// <param name="characterData">캐릭터 데이터(판을 시작할 때마다 읽는다). null 이면 캐릭터 인스펙터 능력치만 쓴다.</param>
        /// <param name="heavyRules">예고 강공격과 막기 · 대시 · 패링 규칙.</param>
        /// <param name="judgementRules">성향 판단 규칙(물러섬 · 성향 기울임). null 이면 성향을 쓰지 않는다.</param>
        /// <param name="allyStartPolicy">판을 시작할 때의 우리 편 방침. 적은 방침이 없다 ⚑.</param>
        public void Initialize(CharacterManager characterManager, BattleRules rules, TargetScoreRules targetScoreRules,
            HeavyAttackRules heavyRules, JudgementRules judgementRules, bool logEvents, ICharacterDataSource characterData,
            TeamPolicy allyStartPolicy = TeamPolicy.Flexible)
        {
            _allyStartPolicy = allyStartPolicy;
            _characterData = characterData;
            _characters.Clear();
            _presenters.Clear();
            _teams.Clear();
            _startPositions.Clear();
            _rules = rules;
            _heavyRules = heavyRules;
            _judgementRules = judgementRules;
            _targetSelector = new TargetScoreSelector(targetScoreRules);
            _logEvents = logEvents;

            CollectCharacters(characterManager);
            StartNewBattle();

            int maxTicksPerFrame = Mathf.Max(1, Mathf.CeilToInt(MaxCatchUpSeconds * _simulation.TicksPerSecond));
            _tickAccumulator = new TickAccumulator(_simulation.TicksPerSecond, maxTicksPerFrame);

            Debug.Log($"[BattleManager] 전투 유닛 {_characters.Count}명 등록");
        }

        public void Restart()
        {
            if (_simulation == null || _isRunningTicks)
                return;

            StartNewBattle();
            _tickAccumulator?.Reset();

            for (int unitId = 0; unitId < _presenters.Count; unitId++)
                _presenters[unitId].ResetForNewBattle();

            if (_logEvents)
                Debug.Log("[Battle] 다시 시작");
        }
        
        public override void Activate()
        {
            _tickAccumulator?.Reset();

            base.Activate();
        }

        public override void Deactivate()
        {
            base.Deactivate();
        }

        public override void ChainUpdate()
        {
            base.ChainUpdate();

            // 이벤트를 받은 쪽이 다시 부르면(재진입) 무시한다 — 알리는 도중에 시뮬이 다음 틱을 돌아 이벤트 목록이 비워지지 않게.
            if (!IsActive || _simulation == null || _tickAccumulator == null || _isRunningTicks)
                return;

            _isRunningTicks = true;
            try
            {
                PushMoveInputs();

                int tickCount = _tickAccumulator.Advance(Time.deltaTime, Time.timeScale);
                for (int i = 0; i < tickCount; i++)
                {
                    _simulation.Tick();
                    ObserveTick();

                    // 승패는 누가 쓰러진 틱에만 바뀌므로 그때만 가린다.
                    if (DispatchTickEvents() && Outcome == BattleOutcome.Ongoing)
                        JudgeOutcome();
                }

                PresentUnits();
            }
            finally
            {
                _isRunningTicks = false;
            }
        }

        /// <summary>유닛 번호의 캐릭터. 없거나 파괴됐으면 false.</summary>
        public bool TryGetCharacter(int unitId, out Character character)
        {
            character = (uint)unitId < (uint)_characters.Count ? _characters[unitId] : null;
            return character != null;
        }

        /// <summary>유닛 번호의 시뮬 유닛(읽기만). 판이 없거나 번호가 없으면 false.</summary>
        public bool TryGetUnit(int unitId, out BattleUnit unit)
        {
            unit = null;
            return _simulation != null && _simulation.TryGetUnit(unitId, out unit);
        }

        public int CurrentTick => _simulation?.CurrentTick ?? 0;

        public bool TryGetUnitName(int unitId, out string name)
        {
            name = (uint)unitId < (uint)_unitNames.Count ? _unitNames[unitId] : null;
            return !string.IsNullOrEmpty(name);
        }

        public bool TryGetComboName(int casterId, int responderId, out string name)
        {
            return _comboNames.TryGetValue((casterId, responderId), out name);
        }

        public TeamPolicy AllyPolicy => _simulation?.GetPolicy(BattleTeam.Ally) ?? TeamPolicy.Flexible;

        public float AllyPolicyCooldownLeftSec => _simulation != null
            ? _simulation.GetPolicyCooldownLeft(BattleTeam.Ally) / (float)_simulation.TicksPerSecond
            : 0f;

        public bool TryChangeAllyPolicy(TeamPolicy policy)
        {
            return _simulation != null && !_isRunningTicks && Outcome == BattleOutcome.Ongoing
                && _simulation.TryChangePolicy(BattleTeam.Ally, policy);
        }

        // 전투에 들어갈 캐릭터와 처음 편 · 자리를 한 번 적어 둔다(다시 하기도 이 배치를 쓴다).
        private void CollectCharacters(CharacterManager characterManager)
        {
            var characters = characterManager?.AllCharacters;
            if (characters == null)
                return;

            for (int i = 0; i < characters.Count; i++)
            {
                var character = characters[i];

                // 꺼진 캐릭터는 전투에 넣지 않는다(보이지 않는 채 싸우거나 표적이 되지 않게).
                if (character == null || !character.gameObject.activeInHierarchy)
                    continue;

                // 편은 캐릭터의 Battle Side(기본 = 캐릭터 종류대로: 플레이어 캐릭터 = 아군, 그 밖 = 적).
                Vector3 position = character.transform.position;

                _characters.Add(character);
                _teams.Add(character.BattleTeam);
                _startPositions.Add(new Vector2(position.x, position.y));
                _presenters.Add(new BattleUnitPresenter(character, _rules.TicksPerSecond));
            }
        }

        // 새 시뮬에 적어 둔 배치대로 유닛을 넣는다(유닛 번호 = 칸 번호). 능력치는 지금 캐릭터 데이터 · 인스펙터 값을 읽는다.
        private void StartNewBattle()
        {
            _simulation = new BattleSimulation(_rules, _targetSelector, _heavyRules, _judgementRules);
            Outcome = BattleOutcome.Ongoing;

            var characterData = _characterData?.Load() ?? CharacterDataTable.Empty;

            for (int i = 0; i < _characters.Count; i++)
            {
                // 캐릭터가 파괴됐어도 번호가 어긋나지 않게 기본 능력치로 넣는다(그림은 BattleUnitPresenter 가 건너뛴다).
                var character = _characters[i];
                var statsSettings = character != null ? character.BattleStats : null;
                var stats = (statsSettings ?? new BattleStatsSettings()).ToBattleUnitStats();

                // Data Id 가 있으면 데이터의 값이 앞서고, 데이터의 빈 칸만 인스펙터 값을 쓴다.
                string dataId = character != null ? character.DataId : null;
                if (!string.IsNullOrEmpty(dataId))
                {
                    if (characterData.TryResolveBattleStats(dataId, stats, out var resolvedStats))
                        stats = resolvedStats;
                    else
                        Debug.LogWarning($"[BattleManager] {character.name}: 캐릭터 데이터에 id '{dataId}' 가 없어 인스펙터 능력치를 씁니다.");
                }

                // 편성 화면에서 고른 성향(⚑ 시험용) · 임무가 있으면 데이터 값보다 앞선다.
                if (character != null && character.TryGetComponent<Battles.Setup.BattleDispositionOverride>(out var dispositionOverride))
                    stats = stats.WithDisposition(dispositionOverride.Disposition).WithMission(dispositionOverride.Mission);

                int unitId = _simulation.AddUnit(_teams[i], _startPositions[i], stats);
                Debug.Assert(unitId == i, "[BattleManager] 유닛 번호와 캐릭터 칸 번호가 어긋났습니다.");
            }

            _simulation.SetStartPolicy(BattleTeam.Ally, _allyStartPolicy);
            CollectUnitNames(characterData);
            AddBonds(characterData);
        }

        // 보이는 이름: 기사 데이터 → 종류 데이터 → 캐릭터 오브젝트 이름.
        private void CollectUnitNames(CharacterDataTable characterData)
        {
            _unitNames.Clear();
            for (int i = 0; i < _characters.Count; i++)
            {
                var character = _characters[i];
                string dataId = character != null ? character.DataId : null;
                string name = null;
                if (!string.IsNullOrEmpty(dataId))
                {
                    if (characterData.TryGetKnight(dataId, out var knight) && !string.IsNullOrEmpty(knight.Name))
                        name = knight.Name;
                    else if (characterData.TryGetKind(dataId, out var kind) && !string.IsNullOrEmpty(kind.Name))
                        name = kind.Name;
                }

                _unitNames.Add(name ?? (character != null ? character.name : string.Empty));
            }
        }

        // 호응 짝(스킬 · 연계 한 장 3절 🔵 — 적은 호응하지 않는다(현 단계) → 우리 편끼리만): 짝 표에서 켜진 짝을 시뮬에 넣는다.
        private void AddBonds(CharacterDataTable characterData)
        {
            _comboNames.Clear();
            var bonds = BondTable.LoadFromResources();
            for (int a = 0; a < _characters.Count; a++)
            {
                if (_teams[a] != BattleTeam.Ally || _characters[a] == null)
                    continue;

                for (int b = a + 1; b < _characters.Count; b++)
                {
                    if (_teams[b] != BattleTeam.Ally || _characters[b] == null)
                        continue;

                    string idA = _characters[a].DataId;
                    string idB = _characters[b].DataId;
                    if (!bonds.TryFind(characterData, idA, idB, out var bond) || !bond.On)
                        continue;

                    int specialFrom = BattleUnit.NoId;
                    if (BondTable.IsSpecialFrom(characterData, bond.Special, idA))
                        specialFrom = a;
                    else if (BondTable.IsSpecialFrom(characterData, bond.Special, idB))
                        specialFrom = b;

                    _simulation.AddBond(a, b, bond.Near ?? 0f, specialFrom, bond.Special != null && bond.Special.Widens);
                    if (specialFrom != BattleUnit.NoId && !string.IsNullOrEmpty(bond.Special.Name))
                        _comboNames[(specialFrom, specialFrom == a ? b : a)] = bond.Special.Name;
                }
            }
        }

        // 한쪽이 모두 쓰러졌으면 판을 끝내고 한 번 알린다.
        private void JudgeOutcome()
        {
            var outcome = BattleOutcomeJudge.Evaluate(_simulation.Units);
            if (outcome == BattleOutcome.Ongoing)
                return;

            Outcome = outcome;

            if (_logEvents)
                Debug.Log($"[Battle] {_simulation.CurrentTick}틱 판 끝: {outcome}");

            OnBattleEnded?.Invoke(outcome);
        }

        // 조작 의도를 시뮬에 넘긴다. 몬스터는 아무도 입력을 주지 않아 늘 0 이다.
        private void PushMoveInputs()
        {
            for (int unitId = 0; unitId < _characters.Count; unitId++)
            {
                var character = _characters[unitId];
                var actionController = character != null ? character.ActionController : null;

                _simulation.SetMoveInput(unitId, actionController != null ? actionController.MoveInput : Vector2.zero);
            }
        }

        // 방금 끝난 한 틱의 이벤트를 생긴 순서대로 알린다. 전투 불능(Down) 이벤트가 있었으면 true.
        private bool DispatchTickEvents()
        {
            bool hasDown = false;

            int eventCount = _simulation.EventCount;
            for (int i = 0; i < eventCount; i++)
            {
                var battleEvent = _simulation.GetEvent(i);
                hasDown |= battleEvent.Kind == BattleEventKind.Down;

                if (_logEvents)
                    LogEvent(battleEvent);

                OnBattleEvent?.Invoke(battleEvent);
            }

            return hasDown;
        }

        // 방금 끝난 한 틱의 상태를 표현에 알린다(그림은 바꾸지 않는다 — 한 프레임에 틱이 여럿 돌아도 틱 단위로 이어진 상태를 세게).
        private void ObserveTick()
        {
            for (int unitId = 0; unitId < _presenters.Count; unitId++)
            {
                if (_simulation.TryGetUnit(unitId, out var unit))
                    _presenters[unitId].ObserveTick(unit);
            }
        }

        private void PresentUnits()
        {
            for (int unitId = 0; unitId < _presenters.Count; unitId++)
            {
                if (!_simulation.TryGetUnit(unitId, out var unit))
                    continue;

                // 표적(없으면 null) — 원거리 강공격 예고를 표적 발밑에 그린다.
                _simulation.TryGetUnit(unit.TargetId, out var target);
                _presenters[unitId].Present(unit, _simulation.CurrentTick, target, _tickAccumulator.PendingFraction, Hush);
            }
        }

        // HP UI 가 생기기 전까지 확인용(GameManager 의 Log Battle Events). 이벤트마다 문자열을 만든다.
        private void LogEvent(BattleEvent battleEvent)
        {
            switch (battleEvent.Kind)
            {
                case BattleEventKind.Hit:
                    _simulation.TryGetUnit(battleEvent.TargetId, out var target);
                    Debug.Log($"[Battle] {battleEvent.Tick}틱 {GetCharacterName(battleEvent.SourceId)} → {GetCharacterName(battleEvent.TargetId)} 피해 {battleEvent.Value} (HP {target?.Hp ?? 0}/{target?.MaxHp ?? 0})");
                    break;

                case BattleEventKind.Skill:
                    Debug.Log($"[Battle] {battleEvent.Tick}틱 {GetCharacterName(battleEvent.SourceId)} 액티브 스킬 → {GetCharacterName(battleEvent.TargetId)} 피해 {battleEvent.Value}");
                    break;

                case BattleEventKind.UltStart:
                    Debug.Log($"[Battle] {battleEvent.Tick}틱 {GetCharacterName(battleEvent.SourceId)} 궁극기 예고 → {GetCharacterName(battleEvent.TargetId)} ({battleEvent.Value}틱)");
                    break;

                case BattleEventKind.UltFire:
                    Debug.Log($"[Battle] {battleEvent.Tick}틱 {GetCharacterName(battleEvent.SourceId)} 궁극기 발동 (맞힘 {battleEvent.Value})");
                    break;

                case BattleEventKind.UltHit:
                    Debug.Log($"[Battle] {battleEvent.Tick}틱 {GetCharacterName(battleEvent.SourceId)} 궁극기 타격 → {GetCharacterName(battleEvent.TargetId)} 피해 {battleEvent.Value}");
                    break;

                case BattleEventKind.UltBroken:
                    Debug.Log($"[Battle] {battleEvent.Tick}틱 {GetCharacterName(battleEvent.SourceId)} 가 {GetCharacterName(battleEvent.TargetId)} 의 궁극기를 끊음 ({battleEvent.Value}틱 굳음)");
                    break;

                case BattleEventKind.Combo:
                    Debug.Log($"[Battle] {battleEvent.Tick}틱 {GetCharacterName(battleEvent.SourceId)} 호응({(ComboAction)battleEvent.Value}) ← {GetCharacterName(battleEvent.TargetId)}");
                    break;

                case BattleEventKind.Down:
                    Debug.Log($"[Battle] {battleEvent.Tick}틱 {GetCharacterName(battleEvent.TargetId)} 전투 불능 (마지막 타격: {GetCharacterName(battleEvent.SourceId)})");
                    break;

                case BattleEventKind.HeavyStart:
                    Debug.Log($"[Battle] {battleEvent.Tick}틱 {GetCharacterName(battleEvent.SourceId)} 강공격 예고 → {GetCharacterName(battleEvent.TargetId)} ({battleEvent.Value}틱 뒤)");
                    break;

                case BattleEventKind.Block:
                case BattleEventKind.Dash:
                case BattleEventKind.Guarded:
                case BattleEventKind.Parried:
                case BattleEventKind.Evaded:
                case BattleEventKind.UltDodged:
                    Debug.Log($"[Battle] {battleEvent.Tick}틱 {GetCharacterName(battleEvent.SourceId)} {battleEvent.Kind} ← {GetCharacterName(battleEvent.TargetId)} (값 {battleEvent.Value})");
                    break;

                case BattleEventKind.RetreatStart:
                case BattleEventKind.RetreatEnd:
                    Debug.Log($"[Battle] {battleEvent.Tick}틱 {GetCharacterName(battleEvent.SourceId)} {battleEvent.Kind}");
                    break;

                case BattleEventKind.PolicyChanged:
                    Debug.Log($"[Battle] {battleEvent.Tick}틱 {GetCharacterName(battleEvent.SourceId)} 방침 → {(TeamPolicy)battleEvent.Value}");
                    break;

                case BattleEventKind.Intent:
                    // 성향이 있는 유닛만(성향 없는 유닛의 표적 바꿈은 예전처럼 적지 않는다).
                    if (_simulation.TryGetUnit(battleEvent.SourceId, out var chooser) && chooser.Disposition != BattleDisposition.None)
                        Debug.Log($"[Battle] {battleEvent.Tick}틱 {GetCharacterName(battleEvent.SourceId)}({chooser.Disposition}) → {GetCharacterName(battleEvent.TargetId)} 이유 {(IntentReason)battleEvent.Value}");
                    break;
            }
        }

        private string GetCharacterName(int unitId)
        {
            return TryGetCharacter(unitId, out var character) ? character.name : $"#{unitId}";
        }
    }
}

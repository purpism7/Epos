using System.Collections.Generic;

using Battles.Simulation;

namespace Battles.Setup
{
    /// <summary>편성에 든 우리 기사 하나: 데이터 id · 칸 · 성향(처음 값 = 기사 데이터의 성향 · 화면에서 바꿔 볼 수 있다 ⚑ 시험용) · 임무(선 열이 정한다).</summary>
    public sealed class BattleSetupSlot
    {
        public string DataId;
        public int Cell;
        public BattleDisposition Disposition;
        public BattleMission Mission;
        /// <summary>원거리 기사인가(후열의 처음 임무를 가른다).</summary>
        public readonly bool IsRanged;

        public BattleSetupSlot(string dataId, int cell, BattleDisposition disposition, bool isRanged)
        {
            DataId = dataId ?? string.Empty;
            Cell = cell;
            Disposition = disposition;
            IsRanged = isRanged;
            Mission = FormationMissions.DefaultFor(FormationGrid.ColumnOf(cell), disposition, isRanged);
        }

        /// <summary>칸을 옮긴다. 새 열에서 고를 수 없는 임무면 새 열의 처음 임무로 바뀐다.</summary>
        public void MoveTo(int cell)
        {
            Cell = cell;
            Mission = FormationMissions.AfterMove(Mission, FormationGrid.ColumnOf(cell), Disposition, IsRanged);
        }
    }

    /// <summary>기사를 그 칸에 놓으면 일어날 일.</summary>
    public enum FormationDrop
    {
        /// <summary>놓을 수 없다(닫힌 칸 · 제자리).</summary>
        None = 0,
        /// <summary>빈 칸에 선다.</summary>
        Place = 1,
        /// <summary>거기 선 기사와 자리를 바꾼다.</summary>
        Swap = 2,
        /// <summary>거기 선 기사를 빼고 대신 든다(목록에서 끌어온 기사).</summary>
        Replace = 3,
        /// <summary>세 명이 차 있어 새 기사는 빈 칸에 들지 못한다(놓아도 그대로).</summary>
        Full = 4,
    }

    /// <summary>
    /// 편성 화면에서 고른 것(순수 — 장면 · 화면을 모른다): 우리 기사 3명까지의 칸 · 성향 · 임무 · 우리 팀 방침 · 적 기사의 성향(장면 오브젝트 이름으로).
    /// 장면을 다시 읽어도 남도록 BattleSetupFlow 가 들고 있는다.
    /// </summary>
    public sealed class BattleSetupSelection
    {
        public const int MaxKnights = 3;

        private readonly List<BattleSetupSlot> _allies = new List<BattleSetupSlot>(MaxKnights);
        private readonly Dictionary<string, BattleDisposition> _enemyDispositions = new Dictionary<string, BattleDisposition>();
        private readonly HashSet<int> _takenCells = new HashSet<int>();

        public IReadOnlyList<BattleSetupSlot> Allies => _allies;

        /// <summary>전투를 시작할 때의 우리 팀 방침(처음 = 유연형 · 전투 중에도 바꿀 수 있다).</summary>
        public TeamPolicy AllyPolicy { get; set; } = TeamPolicy.Flexible;

        public bool IsFull => _allies.Count >= MaxKnights;

        public int IndexOf(string dataId)
        {
            for (int i = 0; i < _allies.Count; i++)
            {
                if (_allies[i].DataId == dataId)
                    return i;
            }

            return -1;
        }

        public int IndexAtCell(int cell)
        {
            for (int i = 0; i < _allies.Count; i++)
            {
                if (_allies[i].Cell == cell)
                    return i;
            }

            return -1;
        }

        /// <summary>칸을 정해 넣는다(장면의 처음 배치를 옮겨 적을 때). 이미 있거나 가득 찼거나 칸이 닫혔거나 찼으면 false.</summary>
        public bool Add(string dataId, int cell, BattleDisposition disposition = BattleDisposition.None, bool isRanged = false)
        {
            if (string.IsNullOrEmpty(dataId) || IsFull || IndexOf(dataId) >= 0 || !FormationGrid.IsOpen(cell) || IndexAtCell(cell) >= 0)
                return false;

            _allies.Add(new BattleSetupSlot(dataId, cell, disposition, isRanged));
            return true;
        }

        /// <summary>있으면 빼고, 없으면 첫 빈 칸에 disposition(기사 데이터의 성향)으로 넣는다. 바뀌었으면 true(가득 차 넣지 못하면 false).</summary>
        public bool Toggle(string dataId, BattleDisposition disposition = BattleDisposition.None, bool isRanged = false)
        {
            int index = IndexOf(dataId);
            if (index >= 0)
            {
                _allies.RemoveAt(index);
                return true;
            }

            if (IsFull || string.IsNullOrEmpty(dataId))
                return false;

            CollectTakenCells();
            int cell = FormationGrid.FirstFreeOpenCell(_takenCells, isRanged);
            return cell != FormationGrid.NoCell && Add(dataId, cell, disposition, isRanged);
        }

        /// <summary>index 번 기사를 cell 로 옮긴다. 거기 다른 기사가 있으면 자리를 바꾼다. 닫힌 칸이면 false.</summary>
        public bool MoveTo(int index, int cell)
        {
            if (index < 0 || index >= _allies.Count || !FormationGrid.IsOpen(cell))
                return false;

            var slot = _allies[index];
            if (slot.Cell == cell)
                return false;

            int other = IndexAtCell(cell);
            if (other >= 0)
                _allies[other].MoveTo(slot.Cell);

            slot.MoveTo(cell);
            return true;
        }

        /// <summary>기사를 cell 에 놓으면 무슨 일이 일어나는가(아직 바꾸지 않는다).</summary>
        public FormationDrop DropOf(string dataId, int cell)
        {
            if (string.IsNullOrEmpty(dataId) || !FormationGrid.IsOpen(cell))
                return FormationDrop.None;

            int index = IndexOf(dataId);
            int occupant = IndexAtCell(cell);
            if (occupant < 0)
                return index >= 0 || !IsFull ? FormationDrop.Place : FormationDrop.Full;

            if (occupant == index)
                return FormationDrop.None;

            return index >= 0 ? FormationDrop.Swap : FormationDrop.Replace;
        }

        /// <summary>기사를 cell 에 놓는다(편성에 없던 기사면 disposition 으로 새로 든다). 바뀌었으면 true.</summary>
        public bool DropAt(string dataId, int cell, BattleDisposition disposition = BattleDisposition.None, bool isRanged = false)
        {
            switch (DropOf(dataId, cell))
            {
                case FormationDrop.None:
                case FormationDrop.Full:
                    return false;
                case FormationDrop.Replace:
                    _allies[IndexAtCell(cell)] = new BattleSetupSlot(dataId, cell, disposition, isRanged);
                    return true;
                default:
                    int index = IndexOf(dataId);
                    return index >= 0 ? MoveTo(index, cell) : Add(dataId, cell, disposition, isRanged);
            }
        }

        public void CycleAllyDisposition(int index)
        {
            if (index >= 0 && index < _allies.Count)
                _allies[index].Disposition = NextDisposition(_allies[index].Disposition);
        }

        public void CycleAllyMission(int index)
        {
            if (index >= 0 && index < _allies.Count)
                _allies[index].Mission = FormationMissions.Next(_allies[index].Mission, FormationGrid.ColumnOf(_allies[index].Cell));
        }

        public BattleDisposition EnemyDisposition(string enemyKey)
        {
            return enemyKey != null && _enemyDispositions.TryGetValue(enemyKey, out var disposition) ? disposition : BattleDisposition.None;
        }

        public void SetEnemyDisposition(string enemyKey, BattleDisposition disposition)
        {
            if (!string.IsNullOrEmpty(enemyKey))
                _enemyDispositions[enemyKey] = disposition;
        }

        public void CycleEnemyDisposition(string enemyKey)
        {
            SetEnemyDisposition(enemyKey, NextDisposition(EnemyDisposition(enemyKey)));
        }

        /// <summary>없음 → 결투 → … → 라인 고수 → 없음.</summary>
        public static BattleDisposition NextDisposition(BattleDisposition disposition)
        {
            int next = (int)disposition + 1;
            return next >= JudgementRules.DispositionCount ? BattleDisposition.None : (BattleDisposition)next;
        }

        private void CollectTakenCells()
        {
            _takenCells.Clear();
            foreach (var slot in _allies)
                _takenCells.Add(slot.Cell);
        }
    }
}

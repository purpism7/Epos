using System;
using System.Collections.Generic;
using TMPro;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;

using Battles.Result;
using Battles.Simulation;
using Characters.Data;

namespace Battles.Setup
{
    /// <summary>
    /// 전투 전 편성 · 배치 화면(프리팹 없이 코드로 만든다 · 표현 전용 — 고른 것은 BattleSetupSelection 에만 적는다).
    /// 왼쪽 = 기사 고르기(3명까지) · 가운데 = 포메이션 4열 × 5칸(열린 열 = 후열 · 전열 🔵 — 기사를 끌어다 놓거나, 칸을 누르고 옮길 칸을 누르면 옮김 · 차 있으면 자리 바꿈) ·
    /// 그 아래 = 시작할 때의 팀 방침(🔵 3종) · 오른쪽 = 우리 기사의 임무(🔵 선 열이 정함) · 성향, 적의 성향(⚑ 시험용 — 누를 때마다 바뀜) · «전투 시작»(금색은 이 단추 한 곳 · 원리 3절).
    /// 칸에서 적 카드로 가는 선 = 그 기사가 처음 공격할 적(🔵 표적 선 — 던전 한 장 3절).
    /// 위쪽 = 지금 편성의 «유리 · 비등 · 불리» 예상 줄(BattleForecastBar).
    /// 화면을 덮는 판이라 뒤의 전장 · 초상 덧층은 가린다. 크기 · 색 · 자리는 ⚑ 임시값(1920×1080 기준).
    /// </summary>
    public sealed class BattleSetupScreen : MonoBehaviour
    {
        // ── ⚑ 임시값 ──
        private const int CanvasSortingOrder = 200;
        private static readonly Vector2 ReferenceResolution = new Vector2(1920f, 1080f);

        private const float RosterX = 60f;
        private const float RosterTop = 170f;
        private const float RosterWidth = 440f;
        private const float RosterItemHeight = 76f;         // 손가락으로 누를 높이 — 6.7인치 휴대폰에서 약 5mm
        private const float RosterGap = 8f;
        private const int RosterRows = 10;
        private const int RosterColumns = 2;

        private const float GridX = 580f;
        private const float GridTop = 170f;
        private const float CellWidth = 170f;
        private const float CellHeight = 116f;
        private const float CellGap = 12f;

        private const float AimLineWidth = 4f;
        private const float AimEndSize = 14f;
        private const float AimEndGap = 12f;                // 선 끝과 적 카드 사이
        private const float AimEndRowSpread = 10f;          // 같은 적을 노리는 선들이 겹치거나 엇갈리지 않게 줄 · 열마다 벌리는 폭
        private const float AimEndColumnSpread = 5f;

        private const float PolicyHeaderTop = 856f;
        private const float PolicyTop = 900f;               // «전투 시작» 단추와 같은 줄
        private const float PolicyHeight = 110f;

        private const float SideX = 1340f;
        private const float SideWidth = 520f;
        private const float CardHeight = 88f;
        private const float CardStep = 96f;
        private const float AllyCardHeight = 112f;          // 임무 한 줄 설명이 한 줄 더 든다
        private const float AllyCardStep = 120f;
        private const float AllyHeaderTop = 120f;
        private const float EnemyHeaderTop = 540f;
        private const int EnemyMaxCards = 3;
        private const float ChipTop = 6f;
        private const float ChipWidth = 150f;
        private const float ChipHeight = 68f;
        private const float ChipGap = 8f;
        private const float StartTop = 900f;
        private const float StartHeight = 110f;

        // 작은 글의 아래 끝 — 6.7인치 휴대폰에서 약 1.6mm. 이보다 작게 쓰지 않는다(긴 이름을 줄일 때만 예외).
        private const float SmallFontSize = 24f;

        private static readonly Color BackgroundColor = new Color(0.06f, 0.07f, 0.09f, 1f);
        private static readonly Color RowColor = new Color(1f, 1f, 1f, 0.07f);
        private static readonly Color AllyColor = new Color(0.2f, 0.45f, 0.9f, 0.85f);
        private static readonly Color PickedColor = new Color(0.4f, 0.65f, 1f, 1f);
        private static readonly Color OpenCellColor = new Color(1f, 1f, 1f, 0.09f);
        private static readonly Color LockedCellColor = new Color(1f, 1f, 1f, 0.025f);
        private static readonly Color EnemyColor = new Color(0.75f, 0.25f, 0.25f, 0.6f);
        private static readonly Color AimColor = new Color(0.5f, 0.72f, 1f, 0.6f);
        private static readonly Color ChipColor = new Color(0f, 0f, 0f, 0.35f);
        private static readonly Color GoldColor = new Color(1f, 0.8f, 0.25f, 1f);
        private static readonly Color DisabledColor = new Color(1f, 1f, 1f, 0.12f);
        private static readonly Color TextColor = Color.white;
        private static readonly Color DimTextColor = new Color(1f, 1f, 1f, 0.55f);
        private static readonly Color GoodFitColor = new Color(0.55f, 0.9f, 0.6f, 1f);
        private static readonly Color BadFitColor = new Color(1f, 0.6f, 0.55f, 1f);
        private static readonly Color DarkTextColor = new Color(0.1f, 0.08f, 0.02f, 1f);

        private BattleSetupSelection _selection = null;
        private List<SetupRosterEntry> _roster = null;
        private List<SetupEnemy> _enemies = null;
        private CharacterDataTable _data = null;
        private TMP_FontAsset _font = null;
        private Action _onStart = null;

        // 따로 다시 그리는 조각 하나(목록 한 칸 · 배치 한 칸 · 카드 한 장 …)와 그것을 그릴 때의 모습.
        private sealed class Piece
        {
            public RectTransform Root;
            public string State;
        }

        private readonly Dictionary<string, Piece> _pieces = new Dictionary<string, Piece>();
        private RectTransform _content = null;
        private BattleForecastBar _forecastBar = null;
        private BattleSetupForecaster _forecaster = null;
        private BattleSetupDragLayer _dragLayer = null;
        private string[] _firstTargets = Array.Empty<string>();
        private int _pickedIndex = -1;

        public void Open(BattleSetupSelection selection, List<SetupRosterEntry> roster, List<SetupEnemy> enemies,
            CharacterDataTable data, TMP_FontAsset font, Action onStart, BattleSetupForecaster forecaster = null)
        {
            _selection = selection ?? new BattleSetupSelection();
            _roster = roster ?? new List<SetupRosterEntry>();
            _enemies = enemies ?? new List<SetupEnemy>();
            _data = data ?? CharacterDataTable.Empty;
            _font = font;
            _onStart = onStart;
            _forecaster = forecaster;

            if (_font == null)
                Debug.LogWarning("[BattleSetupScreen] 한글 글꼴이 없어 TMP 기본 글꼴을 씁니다(한글이 네모로 보일 수 있음).");

            if (_roster.Count > RosterRows * RosterColumns)
                Debug.LogWarning($"[BattleSetupScreen] 고를 기사가 {_roster.Count}명이라 앞의 {RosterRows * RosterColumns}명만 보입니다.");

            EnsureEventSystem();
            CreateCanvas();
            if (forecaster != null)
            {
                _forecastBar = gameObject.AddComponent<BattleForecastBar>();
                _forecastBar.Initialize(CreateBoard(_content.parent, "Forecast"), forecaster, _font);
            }

            _dragLayer = gameObject.AddComponent<BattleSetupDragLayer>();
            _dragLayer.Initialize(CreateBoard(_content.parent, "Drag"), _font, CellRect, CellAt, _selection.DropOf, OnDropped);

            OnSelectionChanged();
        }

        // ── 고르기 ──

        private void OnDropped(string dataId, int cell)
        {
            _pickedIndex = -1;
            var entry = _roster.Find(candidate => candidate.DataId == dataId);
            if (_selection.DropAt(dataId, cell, BattleSetupSpawner.DispositionOf(dataId, _data), entry != null && entry.IsRanged))
                OnSelectionChanged();
        }

        private void OnRosterClicked(SetupRosterEntry entry)
        {
            _pickedIndex = -1;
            _selection.Toggle(entry.DataId, BattleSetupSpawner.DispositionOf(entry.DataId, _data), entry.IsRanged);
            OnSelectionChanged();
        }

        private void OnCellClicked(int cell)
        {
            int occupant = _selection.IndexAtCell(cell);
            if (_pickedIndex < 0)
            {
                _pickedIndex = occupant;
            }
            else if (occupant == _pickedIndex)
            {
                _pickedIndex = -1;
            }
            else
            {
                _selection.MoveTo(_pickedIndex, cell);
                _pickedIndex = -1;
                OnSelectionChanged();
                return;
            }

            Rebuild();
        }

        private void OnAllyDispositionClicked(int index)
        {
            _selection.CycleAllyDisposition(index);
            OnSelectionChanged();
        }

        private void OnAllyMissionClicked(int index)
        {
            _selection.CycleAllyMission(index);
            OnSelectionChanged();
        }

        private void OnEnemyDispositionClicked(string key)
        {
            _selection.CycleEnemyDisposition(key);
            OnSelectionChanged();
        }

        private void OnPolicyClicked(TeamPolicy policy)
        {
            _selection.AllyPolicy = policy;
            OnSelectionChanged();
        }

        private void OnSelectionChanged()
        {
            _firstTargets = _forecaster != null ? _forecaster.FindFirstTargets(_selection) : Array.Empty<string>();
            Rebuild();
            if (_forecastBar != null)
                _forecastBar.Refresh(_selection);
        }

        private void OnStartClicked()
        {
            if (_selection.Allies.Count == 0)
                return;

            _onStart?.Invoke();
        }

        // ── 그리기(바뀐 조각만 다시 — 통째로 다시 그리면 누를 때마다 멈칫한다) ──

        private void Rebuild()
        {
            if (_content == null)
                return;

            Draw("Title", string.Empty, parent =>
                Label(parent, "편성 · 배치", 52f, TextColor, new Vector2(RosterX, 36f), new Vector2(900f, 70f), TextAlignmentOptions.TopLeft));

            BuildRoster();
            BuildAimLines();
            BuildGrid();
            BuildPolicies();
            BuildSide();
        }

        /// <summary>조각 하나를 그린다. state(그 조각의 모습을 정하는 것 전부)가 앞과 같으면 그대로 둔다. 앞뒤 차례는 처음 그린 차례로 굳는다.</summary>
        private void Draw(string key, string state, Action<RectTransform> build)
        {
            if (!_pieces.TryGetValue(key, out var piece))
                _pieces.Add(key, piece = new Piece { Root = CreateBoard(_content, key) });
            else if (piece.State == state)
                return;

            piece.State = state;
            for (int i = piece.Root.childCount - 1; i >= 0; i--)
                Destroy(piece.Root.GetChild(i).gameObject);

            build(piece.Root);
        }

        private void BuildRoster()
        {
            Draw("RosterTitle", $"{_selection.Allies.Count}", parent =>
                Label(parent, $"기사 고르기  <size=70%><color=#FFFFFF88>{_selection.Allies.Count} / {BattleSetupSelection.MaxKnights}</color></size>",
                    32f, TextColor, new Vector2(RosterX, 120f), new Vector2(RosterWidth, 44f), TextAlignmentOptions.TopLeft));

            int count = Mathf.Min(_roster.Count, RosterRows * RosterColumns);
            for (int i = 0; i < count; i++)
            {
                int index = i;
                bool chosen = _selection.IndexOf(_roster[i].DataId) >= 0;
                bool blocked = !chosen && _selection.IsFull;
                Draw($"Roster{i}", $"{chosen} {blocked}", parent => BuildRosterItem(parent, index, chosen, blocked));
            }
        }

        // 위에서 아래로, 한 줄이 차면 오른쪽 줄로.
        private void BuildRosterItem(Transform parent, int index, bool chosen, bool blocked)
        {
            var entry = _roster[index];
            const float width = (RosterWidth - (RosterColumns - 1) * RosterGap) / RosterColumns;
            const float pad = 14f;
            var position = new Vector2(RosterX + index / RosterRows * (width + RosterGap), RosterTop + index % RosterRows * (RosterItemHeight + RosterGap));

            var button = MakeButton(parent, position, new Vector2(width, RosterItemHeight), chosen ? AllyColor : RowColor, () => OnRosterClicked(entry), !blocked);
            ExtendTouch(button, new Vector4(RosterGap, RosterGap, RosterGap, RosterGap) * 0.5f);
            _dragLayer.MakeDraggable(button, entry.DataId, entry.Name);

            bool hasKind = !string.IsNullOrEmpty(entry.KindName);
            FitToLine(Label(button, entry.Name, 30f, blocked ? DimTextColor : TextColor, new Vector2(pad, hasKind ? 4f : 0f),
                new Vector2(width - pad * 2f, hasKind ? 38f : RosterItemHeight), TextAlignmentOptions.Left), 16f);
            if (hasKind)
                Label(button, entry.KindName, SmallFontSize, DimTextColor, new Vector2(pad, 41f), new Vector2(width - pad * 2f, 30f), TextAlignmentOptions.Left);
        }

        // 칸 뒤로 지나가게 칸보다 먼저 그린다.
        private void BuildAimLines()
        {
            string state = string.Join("|", _firstTargets);
            foreach (var slot in _selection.Allies)
                state += $"|{slot.Cell}";

            Draw("AimLines", state, BuildAimLines);
        }

        private void BuildAimLines(Transform parent)
        {
            for (int i = 0; i < _firstTargets.Length && i < _selection.Allies.Count; i++)
            {
                int enemy = _enemies.FindIndex(candidate => candidate.Key == _firstTargets[i]);
                if (enemy < 0 || enemy >= EnemyMaxCards)
                    continue;

                int cell = _selection.Allies[i].Cell;
                var rect = CellRect(cell);
                float spread = (FormationGrid.RowOf(cell) - FormationGrid.RowsPerColumn / 2) * AimEndRowSpread
                    + (FormationGrid.ColumnOf(cell) - FormationGrid.BackColumn) * AimEndColumnSpread;
                AimLine(parent, new Vector2(rect.xMax, rect.center.y), EnemyCardPosition(enemy) + new Vector2(-AimEndGap, CardHeight * 0.5f + spread));
            }
        }

        private static void AimLine(Transform parent, Vector2 from, Vector2 to)
        {
            var along = to - from;
            float angle = -Mathf.Atan2(along.y, along.x) * Mathf.Rad2Deg;     // 판은 y 를 아래로 잰다
            var line = Box(parent, (from + to) * 0.5f, new Vector2(along.magnitude, AimLineWidth), AimColor);
            line.pivot = new Vector2(0.5f, 0.5f);
            line.localRotation = Quaternion.Euler(0f, 0f, angle);

            AimEnd(parent, from);      // 앞 칸 뒤로 지나가는 선이 앞 칸에서 나온 것처럼 보이지 않게 시작에도 단다
            AimEnd(parent, to);
        }

        private static void AimEnd(Transform parent, Vector2 center)
        {
            var end = Box(parent, center, new Vector2(AimEndSize, AimEndSize), AimColor);
            end.pivot = new Vector2(0.5f, 0.5f);
            end.localRotation = Quaternion.Euler(0f, 0f, 45f);
        }

        private static Vector2 EnemyCardPosition(int index) => new Vector2(SideX, EnemyHeaderTop + 50f + index * CardStep);

        // 칸의 자리(판의 왼쪽 위 기준 · y 는 아래로).
        private static Rect CellRect(int cell)
        {
            return new Rect(GridX + FormationGrid.ColumnOf(cell) * (CellWidth + CellGap), GridTop + FormationGrid.RowOf(cell) * (CellHeight + CellGap), CellWidth, CellHeight);
        }

        // 그 점에 놓으면 들어갈 칸(칸 사이 틈은 가까운 칸으로). 칸 밖이면 NoCell.
        private static int CellAt(Vector2 point)
        {
            int column = Mathf.FloorToInt((point.x - GridX + CellGap * 0.5f) / (CellWidth + CellGap));
            int row = Mathf.FloorToInt((point.y - GridTop + CellGap * 0.5f) / (CellHeight + CellGap));
            bool isInside = column >= 0 && column < FormationGrid.Columns && row >= 0 && row < FormationGrid.RowsPerColumn;
            return isInside ? FormationGrid.Cell(column, row) : FormationGrid.NoCell;
        }

        private void BuildGrid()
        {
            Draw("GridTexts", string.Empty, BuildGridTexts);
            for (int cell = 0; cell < FormationGrid.CellCount; cell++)
            {
                int index = cell;
                int occupant = _selection.IndexAtCell(cell);
                var slot = occupant >= 0 ? _selection.Allies[occupant] : null;
                string state = slot != null ? $"{slot.DataId} {slot.Mission} {slot.Disposition} {occupant == _pickedIndex}" : $"{_pickedIndex >= 0 && FormationGrid.IsOpen(cell)}";
                Draw($"Cell{cell}", state, parent => BuildCell(parent, index));
            }
        }

        private void BuildGridTexts(Transform parent)
        {
            for (int column = 0; column < FormationGrid.Columns; column++)
            {
                bool open = FormationGrid.IsOpen(FormationGrid.Cell(column, 0));
                Label(parent, FormationGrid.ColumnName(column), 30f, open ? TextColor : DimTextColor, new Vector2(GridX + column * (CellWidth + CellGap), GridTop - 44f),
                    new Vector2(CellWidth, 40f), TextAlignmentOptions.Center);
            }

            float gridBottom = GridTop + FormationGrid.RowsPerColumn * (CellHeight + CellGap);
            Label(parent, "끌어서 옮겨요 • 선 = 처음 노리는 적 • 열이 임무를 정해요", SmallFontSize, DimTextColor, new Vector2(GridX, gridBottom + 4f),
                new Vector2(4f * CellWidth + 3f * CellGap, 32f), TextAlignmentOptions.Left);
        }

        private void BuildCell(Transform parent, int cell)
        {
            var position = CellRect(cell).position;
            var size = new Vector2(CellWidth, CellHeight);
            if (!FormationGrid.IsOpen(cell))
            {
                var locked = Box(parent, position, size, LockedCellColor);
                Label(locked, "잠김", SmallFontSize, new Color(1f, 1f, 1f, 0.2f), Vector2.zero, size, TextAlignmentOptions.Center);
                return;
            }

            int occupant = _selection.IndexAtCell(cell);
            var color = occupant < 0 ? OpenCellColor : occupant == _pickedIndex ? PickedColor : AllyColor;
            var button = MakeButton(parent, position, size, color, () => OnCellClicked(cell), occupant >= 0 || _pickedIndex >= 0);
            if (occupant < 0)
                return;

            var slot = _selection.Allies[occupant];
            string knightName = BattleSetupSpawner.NameOf(slot.DataId, _data, slot.DataId);
            _dragLayer.MakeDraggable(button, slot.DataId, knightName);
            var name = Label(button, knightName, 28f, TextColor, new Vector2(8f, 5f),
                new Vector2(CellWidth - 16f, 38f), TextAlignmentOptions.Center);
            FitToLine(name, 14f);
            Label(button, slot.Mission == BattleMission.None ? "임무 없음" : BattleMissionTexts.NameOf(slot.Mission), SmallFontSize, TextColor, new Vector2(8f, 43f), new Vector2(CellWidth - 16f, 32f),
                TextAlignmentOptions.Center);
            Label(button, $"{BattleSetupSpawner.KindNameOf(slot.DataId, _data)} • {DispositionLabel(slot.Disposition)}", SmallFontSize, DimTextColor,
                new Vector2(4f, CellHeight - 38f), new Vector2(CellWidth - 8f, 32f), TextAlignmentOptions.Center);
        }

        private void BuildPolicies()
        {
            float gridWidth = FormationGrid.Columns * CellWidth + (FormationGrid.Columns - 1) * CellGap;
            Draw("PolicyTitle", string.Empty, parent =>
                Label(parent, "팀 방침  <size=80%><color=#FFFFFF88>전투 중에도 바꿀 수 있어요</color></size>", 30f, TextColor,
                    new Vector2(GridX, PolicyHeaderTop), new Vector2(gridWidth, 40f), TextAlignmentOptions.TopLeft));

            var order = TeamPolicyTexts.DisplayOrder;
            float width = (gridWidth - (order.Count - 1) * CellGap) / order.Count;
            for (int i = 0; i < order.Count; i++)
            {
                var policy = order[i];
                var position = new Vector2(GridX + i * (width + CellGap), PolicyTop);
                Draw($"Policy{i}", $"{_selection.AllyPolicy == policy}", parent => BuildPolicy(parent, policy, position, width));
            }
        }

        private void BuildPolicy(Transform parent, TeamPolicy policy, Vector2 position, float width)
        {
            var button = MakeButton(parent, position, new Vector2(width, PolicyHeight), _selection.AllyPolicy == policy ? AllyColor : RowColor, () => OnPolicyClicked(policy), true);
            Label(button, TeamPolicyTexts.NameOf(policy), 30f, TextColor, new Vector2(10f, 4f), new Vector2(width - 20f, 40f), TextAlignmentOptions.Center);
            FitToLine(Label(button, TeamPolicyTexts.EffectOf(policy).Replace(TeamPolicyTexts.EffectSeparator, "\n"), SmallFontSize, DimTextColor, new Vector2(8f, 44f), new Vector2(width - 16f, 62f), TextAlignmentOptions.Center), 20f);
        }

        private void BuildSide()
        {
            Draw("SideTexts", string.Empty, parent =>
            {
                Label(parent, "우리 기사", 32f, TextColor, new Vector2(SideX, AllyHeaderTop), new Vector2(SideWidth, 44f), TextAlignmentOptions.TopLeft);
                Label(parent, "적", 32f, TextColor, new Vector2(SideX, EnemyHeaderTop), new Vector2(SideWidth, 44f), TextAlignmentOptions.TopLeft);
            });

            for (int i = 0; i < BattleSetupSelection.MaxKnights; i++)
            {
                int index = i;
                var slot = i < _selection.Allies.Count ? _selection.Allies[i] : null;
                string state = slot != null ? $"{slot.DataId} {FormationGrid.ColumnOf(slot.Cell)} {slot.Mission} {slot.Disposition}" : string.Empty;
                Draw($"Ally{i}", state, parent =>
                {
                    if (slot != null)
                        BuildAllyCard(parent, new Vector2(SideX, AllyHeaderTop + 50f + index * AllyCardStep), index);
                });
            }

            for (int i = 0; i < _enemies.Count && i < EnemyMaxCards; i++)
            {
                int index = i;
                var enemy = _enemies[i];
                var disposition = _selection.EnemyDisposition(enemy.Key);
                Draw($"Enemy{i}", $"{disposition}", parent => BuildEnemyCard(parent, EnemyCardPosition(index), enemy.Name, enemy.KindName,
                    disposition, () => OnEnemyDispositionClicked(enemy.Key)));
            }

            bool canStart = _selection.Allies.Count > 0;
            Draw("Start", $"{canStart}", parent =>
            {
                var start = MakeButton(parent, new Vector2(SideX, StartTop), new Vector2(SideWidth, StartHeight), canStart ? GoldColor : DisabledColor,
                    OnStartClicked, canStart);
                Label(start, "전투 시작", 44f, canStart ? DarkTextColor : DimTextColor, Vector2.zero, new Vector2(SideWidth, StartHeight), TextAlignmentOptions.Center);
            });
        }

        private void BuildAllyCard(Transform parent, Vector2 position, int index)
        {
            var slot = _selection.Allies[index];
            var card = Box(parent, position, new Vector2(SideWidth, AllyCardHeight), AllyColor);
            float dispositionX = SideWidth - ChipWidth - ChipGap;
            float missionX = dispositionX - ChipWidth - ChipGap;
            CardName(card, BattleSetupSpawner.NameOf(slot.DataId, _data, slot.DataId),
                $"{BattleSetupSpawner.KindNameOf(slot.DataId, _data)} • {FormationGrid.ColumnName(FormationGrid.ColumnOf(slot.Cell))}", missionX - 26f);

            Chip(card, missionX, "임무", BattleMissionTexts.NameOf(slot.Mission), AllyCardHeight, () => OnAllyMissionClicked(index));
            Chip(card, dispositionX, "성향", DispositionLabel(slot.Disposition), AllyCardHeight, () => OnAllyDispositionClicked(index));

            FitToLine(Label(card, BattleMissionTexts.EffectOf(slot.Mission), SmallFontSize, TextColor, new Vector2(18f, 76f), new Vector2(390f, 32f), TextAlignmentOptions.Left), 20f);
            var fit = FormationMissions.FitOf(slot.Mission, slot.Disposition);
            if (fit != MissionFit.Neutral)
            {
                Label(card, fit == MissionFit.Good ? "+ 잘 맞음" : "− 안 맞음", SmallFontSize, fit == MissionFit.Good ? GoodFitColor : BadFitColor,
                    new Vector2(SideWidth - 110f, 76f), new Vector2(100f, 32f), TextAlignmentOptions.Right);
            }
        }

        private void BuildEnemyCard(Transform parent, Vector2 position, string name, string detail, BattleDisposition disposition, UnityEngine.Events.UnityAction onDisposition)
        {
            var card = Box(parent, position, new Vector2(SideWidth, CardHeight), EnemyColor);
            float dispositionX = SideWidth - ChipWidth - ChipGap;
            CardName(card, name, detail, dispositionX - 26f);
            Chip(card, dispositionX, "성향", DispositionLabel(disposition), CardHeight, onDisposition);
        }

        private void CardName(Transform card, string name, string detail, float width)
        {
            FitToLine(Label(card, name, 30f, TextColor, new Vector2(18f, 4f), new Vector2(width, 40f), TextAlignmentOptions.TopLeft), 16f);
            Label(card, detail, SmallFontSize, DimTextColor, new Vector2(18f, 42f), new Vector2(width, 32f), TextAlignmentOptions.TopLeft);
        }

        // 두 줄 단추: 위 = 무엇인지(흐리게) · 아래 = 지금 값.
        private void Chip(Transform card, float x, string title, string value, float cardHeight, UnityEngine.Events.UnityAction onClick)
        {
            var chip = MakeButton(card, new Vector2(x, ChipTop), new Vector2(ChipWidth, ChipHeight), ChipColor, onClick, true);
            ExtendTouch(chip, new Vector4(ChipGap * 0.5f, cardHeight - ChipTop - ChipHeight, ChipGap * 0.5f, ChipTop));
            Label(chip, title, SmallFontSize, DimTextColor, new Vector2(0f, 1f), new Vector2(ChipWidth, 30f), TextAlignmentOptions.Center);
            Label(chip, value, 28f, TextColor, new Vector2(4f, 29f), new Vector2(ChipWidth - 8f, 36f), TextAlignmentOptions.Center);
        }

        // 보이는 크기는 그대로 두고 눌리는 곳만 넓힌다(왼쪽 · 아래 · 오른쪽 · 위).
        private static void ExtendTouch(RectTransform button, Vector4 margin) => button.GetComponent<Image>().raycastPadding = -margin;

        // 긴 이름은 한 줄에 줄여 담는다(한글은 글자 사이에서 줄이 바뀌어 이름이 갈라진다).
        private static void FitToLine(TextMeshProUGUI label, float minSize)
        {
            label.textWrappingMode = TextWrappingModes.NoWrap;
            label.enableAutoSizing = true;
            label.fontSizeMin = minSize;
            label.fontSizeMax = label.fontSize;
        }

        private static string DispositionLabel(BattleDisposition disposition)
        {
            string tag = BattleResultTally.DispositionTag(disposition);
            return string.IsNullOrEmpty(tag) ? "없음" : tag;
        }

        // ── 만들기 도우미(왼쪽 위 기준 · y 는 아래로 잰다) ──

        private void CreateCanvas()
        {
            var canvasObject = new GameObject("Canvas", typeof(RectTransform), typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            canvasObject.transform.SetParent(transform, false);

            var canvas = canvasObject.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = CanvasSortingOrder;

            var scaler = canvasObject.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = ReferenceResolution;
            scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.Expand;   // 화면 비가 달라도 판이 잘리지 않고 다 들어온다

            var background = new GameObject("Background", typeof(RectTransform), typeof(Image));
            var backgroundRect = (RectTransform)background.transform;
            backgroundRect.SetParent(canvasObject.transform, false);
            backgroundRect.anchorMin = Vector2.zero;
            backgroundRect.anchorMax = Vector2.one;
            backgroundRect.offsetMin = Vector2.zero;
            backgroundRect.offsetMax = Vector2.zero;
            background.GetComponent<Image>().color = BackgroundColor;

            _content = CreateBoard(ScreenSafeArea.Create(canvasObject.transform, ReferenceResolution), "Content");
        }

        // 1920×1080 판을 가운데에 두고 그 안에 그린다(화면 비가 달라도 판의 짜임은 같게).
        private static RectTransform CreateBoard(Transform parent, string name)
        {
            var board = (RectTransform)new GameObject(name, typeof(RectTransform)).transform;
            board.SetParent(parent, false);
            board.anchorMin = new Vector2(0.5f, 0.5f);
            board.anchorMax = new Vector2(0.5f, 0.5f);
            board.pivot = new Vector2(0.5f, 0.5f);
            board.sizeDelta = ReferenceResolution;
            board.anchoredPosition = Vector2.zero;
            return board;
        }

        private static void EnsureEventSystem()
        {
            if (EventSystem.current != null || FindAnyObjectByType<EventSystem>() != null)
                return;

            new GameObject("EventSystem", typeof(EventSystem), typeof(InputSystemUIInputModule));
        }

        private static RectTransform Place(GameObject target, Transform parent, Vector2 topLeft, Vector2 size)
        {
            var rect = (RectTransform)target.transform;
            rect.SetParent(parent, false);
            rect.anchorMin = new Vector2(0f, 1f);
            rect.anchorMax = new Vector2(0f, 1f);
            rect.pivot = new Vector2(0f, 1f);
            rect.sizeDelta = size;
            rect.anchoredPosition = new Vector2(topLeft.x, -topLeft.y);
            return rect;
        }

        private static RectTransform Box(Transform parent, Vector2 topLeft, Vector2 size, Color color)
        {
            var boxObject = new GameObject("Box", typeof(RectTransform), typeof(Image));
            var image = boxObject.GetComponent<Image>();
            image.color = color;
            image.raycastTarget = false;
            return Place(boxObject, parent, topLeft, size);
        }

        private static RectTransform MakeButton(Transform parent, Vector2 topLeft, Vector2 size, Color color, UnityEngine.Events.UnityAction onClick, bool interactable)
        {
            var buttonObject = new GameObject("Button", typeof(RectTransform), typeof(Image), typeof(Button));
            var image = buttonObject.GetComponent<Image>();
            image.color = color;

            var button = buttonObject.GetComponent<Button>();
            button.interactable = interactable;
            button.navigation = new Navigation { mode = Navigation.Mode.None };     // 누른 단추가 그대로 남으므로 키보드(확인 키)에 다시 눌리지 않게
            button.transition = Selectable.Transition.ColorTint;
            var colors = button.colors;
            colors.highlightedColor = new Color(0.85f, 0.92f, 1f, 1f);
            colors.pressedColor = new Color(0.7f, 0.7f, 0.7f, 1f);
            colors.disabledColor = Color.white;
            button.colors = colors;
            if (onClick != null)
                button.onClick.AddListener(onClick);

            return Place(buttonObject, parent, topLeft, size);
        }

        private TextMeshProUGUI Label(Transform parent, string text, float fontSize, Color color, Vector2 topLeft, Vector2 size, TextAlignmentOptions alignment)
        {
            var labelObject = new GameObject("Label", typeof(RectTransform));
            Place(labelObject, parent, topLeft, size);

            var label = labelObject.AddComponent<TextMeshProUGUI>();
            if (_font != null)
                label.font = _font;
            label.text = text;
            label.fontSize = fontSize;
            label.color = color;
            label.alignment = alignment;
            label.richText = true;
            label.textWrappingMode = TextWrappingModes.Normal;
            label.overflowMode = TextOverflowModes.Ellipsis;
            label.raycastTarget = false;
            return label;
        }
    }
}

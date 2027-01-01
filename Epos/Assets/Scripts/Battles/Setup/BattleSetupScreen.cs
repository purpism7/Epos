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
    /// 왼쪽 = 기사 고르기(3명까지) · 가운데 = 포메이션 4열 × 5칸(열린 열 = 후열 · 전열 🔵 — 칸을 누르고 옮길 칸을 누르면 옮김 · 차 있으면 자리 바꿈) ·
    /// 그 아래 = 시작할 때의 팀 방침(🔵 3종) · 오른쪽 = 우리 기사의 임무(🔵 선 열이 정함) · 성향, 적의 성향(⚑ 시험용 — 누를 때마다 바뀜) · «전투 시작»(금색은 이 단추 한 곳 · 원리 3절).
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
        private const float RosterRowHeight = 38f;
        private const float RosterRowStep = 42f;
        private const int RosterMaxRows = 20;

        private const float GridX = 580f;
        private const float GridTop = 170f;
        private const float CellWidth = 170f;
        private const float CellHeight = 116f;
        private const float CellGap = 12f;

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
        private const float ChipTop = 10f;
        private const float ChipWidth = 150f;
        private const float ChipHeight = 64f;
        private const float ChipGap = 8f;
        private const float StartTop = 900f;
        private const float StartHeight = 110f;

        private static readonly Color BackgroundColor = new Color(0.06f, 0.07f, 0.09f, 1f);
        private static readonly Color RowColor = new Color(1f, 1f, 1f, 0.07f);
        private static readonly Color AllyColor = new Color(0.2f, 0.45f, 0.9f, 0.85f);
        private static readonly Color PickedColor = new Color(0.4f, 0.65f, 1f, 1f);
        private static readonly Color OpenCellColor = new Color(1f, 1f, 1f, 0.09f);
        private static readonly Color LockedCellColor = new Color(1f, 1f, 1f, 0.025f);
        private static readonly Color EnemyColor = new Color(0.75f, 0.25f, 0.25f, 0.6f);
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

        private RectTransform _content = null;
        private BattleForecastBar _forecastBar = null;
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

            if (_font == null)
                Debug.LogWarning("[BattleSetupScreen] 한글 글꼴이 없어 TMP 기본 글꼴을 씁니다(한글이 네모로 보일 수 있음).");

            if (_roster.Count > RosterMaxRows)
                Debug.LogWarning($"[BattleSetupScreen] 고를 기사가 {_roster.Count}명이라 앞의 {RosterMaxRows}명만 보입니다.");

            EnsureEventSystem();
            CreateCanvas();
            if (forecaster != null)
            {
                _forecastBar = gameObject.AddComponent<BattleForecastBar>();
                _forecastBar.Initialize(CreateBoard(_content.parent, "Forecast"), forecaster, _font);
            }

            OnSelectionChanged();
        }

        // ── 고르기 ──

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

        // ── 그리기(바뀔 때마다 통째로 다시 — 칸 수가 적어 가볍다) ──

        private void Rebuild()
        {
            if (_content == null)
                return;

            for (int i = _content.childCount - 1; i >= 0; i--)
                Destroy(_content.GetChild(i).gameObject);

            Label(_content, "편성 · 배치", 52f, TextColor, new Vector2(RosterX, 36f), new Vector2(900f, 70f), TextAlignmentOptions.TopLeft);

            BuildRoster();
            BuildGrid();
            BuildPolicies();
            BuildSide();
        }

        private void BuildRoster()
        {
            Label(_content, $"기사 고르기  <size=70%><color=#FFFFFF88>{_selection.Allies.Count} / {BattleSetupSelection.MaxKnights}</color></size>",
                32f, TextColor, new Vector2(RosterX, 120f), new Vector2(RosterWidth, 44f), TextAlignmentOptions.TopLeft);

            int rows = Mathf.Min(_roster.Count, RosterMaxRows);
            for (int i = 0; i < rows; i++)
            {
                var entry = _roster[i];
                bool chosen = _selection.IndexOf(entry.DataId) >= 0;
                bool blocked = !chosen && _selection.IsFull;
                var position = new Vector2(RosterX, RosterTop + i * RosterRowStep);

                var button = MakeButton(_content, position, new Vector2(RosterWidth, RosterRowHeight), chosen ? AllyColor : RowColor,
                    () => OnRosterClicked(entry), !blocked);
                string kind = string.IsNullOrEmpty(entry.KindName) ? string.Empty : $"  <size=75%><color=#FFFFFF88>{entry.KindName}</color></size>";
                Label(button, entry.Name + kind, 24f, blocked ? DimTextColor : TextColor, new Vector2(16f, 0f), new Vector2(RosterWidth - 24f, RosterRowHeight),
                    TextAlignmentOptions.Left);
            }
        }

        private void BuildGrid()
        {
            for (int column = 0; column < FormationGrid.Columns; column++)
            {
                float x = GridX + column * (CellWidth + CellGap);
                bool open = FormationGrid.IsOpen(FormationGrid.Cell(column, 0));
                Label(_content, FormationGrid.ColumnName(column), 26f, open ? TextColor : DimTextColor, new Vector2(x, GridTop - 40f),
                    new Vector2(CellWidth, 36f), TextAlignmentOptions.Center);

                for (int row = 0; row < FormationGrid.RowsPerColumn; row++)
                    BuildCell(FormationGrid.Cell(column, row), new Vector2(x, GridTop + row * (CellHeight + CellGap)));
            }

            float gridBottom = GridTop + FormationGrid.RowsPerColumn * (CellHeight + CellGap);
            Label(_content, "칸을 누르고 옮길 칸을 누르면 옮겨요 • 오른쪽이 적 쪽 • 열이 임무를 정해요", 20f, DimTextColor, new Vector2(GridX, gridBottom + 4f),
                new Vector2(4f * CellWidth + 3f * CellGap, 32f), TextAlignmentOptions.Left);
        }

        private void BuildCell(int cell, Vector2 position)
        {
            var size = new Vector2(CellWidth, CellHeight);
            if (!FormationGrid.IsOpen(cell))
            {
                var locked = Box(_content, position, size, LockedCellColor);
                Label(locked, "잠김", 20f, new Color(1f, 1f, 1f, 0.2f), Vector2.zero, size, TextAlignmentOptions.Center);
                return;
            }

            int occupant = _selection.IndexAtCell(cell);
            var color = occupant < 0 ? OpenCellColor : occupant == _pickedIndex ? PickedColor : AllyColor;
            var button = MakeButton(_content, position, size, color, () => OnCellClicked(cell), occupant >= 0 || _pickedIndex >= 0);
            if (occupant < 0)
                return;

            var slot = _selection.Allies[occupant];
            var name = Label(button, BattleSetupSpawner.NameOf(slot.DataId, _data, slot.DataId), 24f, TextColor, new Vector2(8f, 8f),
                new Vector2(CellWidth - 16f, 40f), TextAlignmentOptions.Center);
            FitToLine(name, 14f);
            Label(button, slot.Mission == BattleMission.None ? "임무 없음" : BattleMissionTexts.NameOf(slot.Mission), 20f, TextColor, new Vector2(8f, 50f), new Vector2(CellWidth - 16f, 28f),
                TextAlignmentOptions.Center);
            Label(button, $"{BattleSetupSpawner.KindNameOf(slot.DataId, _data)} • {DispositionLabel(slot.Disposition)}", 19f, DimTextColor,
                new Vector2(8f, CellHeight - 34f), new Vector2(CellWidth - 16f, 28f), TextAlignmentOptions.Center);
        }

        private void BuildPolicies()
        {
            float gridWidth = FormationGrid.Columns * CellWidth + (FormationGrid.Columns - 1) * CellGap;
            Label(_content, "팀 방침  <size=70%><color=#FFFFFF88>전투 중에도 바꿀 수 있어요</color></size>", 28f, TextColor,
                new Vector2(GridX, PolicyHeaderTop), new Vector2(gridWidth, 40f), TextAlignmentOptions.TopLeft);

            var order = TeamPolicyTexts.DisplayOrder;
            float width = (gridWidth - (order.Count - 1) * CellGap) / order.Count;
            for (int i = 0; i < order.Count; i++)
            {
                var policy = order[i];
                var button = MakeButton(_content, new Vector2(GridX + i * (width + CellGap), PolicyTop), new Vector2(width, PolicyHeight),
                    _selection.AllyPolicy == policy ? AllyColor : RowColor, () => OnPolicyClicked(policy), true);
                Label(button, TeamPolicyTexts.NameOf(policy), 28f, TextColor, new Vector2(10f, 8f), new Vector2(width - 20f, 40f), TextAlignmentOptions.Center);
                Label(button, TeamPolicyTexts.EffectOf(policy).Replace(TeamPolicyTexts.EffectSeparator, "\n"), 19f, DimTextColor, new Vector2(10f, 50f), new Vector2(width - 20f, 52f), TextAlignmentOptions.Center);
            }
        }

        private void BuildSide()
        {
            Label(_content, "우리 기사", 32f, TextColor, new Vector2(SideX, AllyHeaderTop), new Vector2(SideWidth, 44f), TextAlignmentOptions.TopLeft);
            for (int i = 0; i < _selection.Allies.Count; i++)
                BuildAllyCard(new Vector2(SideX, AllyHeaderTop + 50f + i * AllyCardStep), i);

            Label(_content, "적", 32f, TextColor, new Vector2(SideX, EnemyHeaderTop), new Vector2(SideWidth, 44f), TextAlignmentOptions.TopLeft);
            for (int i = 0; i < _enemies.Count && i < 3; i++)
            {
                var enemy = _enemies[i];
                string key = enemy.Key;
                BuildEnemyCard(new Vector2(SideX, EnemyHeaderTop + 50f + i * CardStep), enemy.Name, enemy.KindName,
                    _selection.EnemyDisposition(key), () => OnEnemyDispositionClicked(key));
            }

            bool canStart = _selection.Allies.Count > 0;
            var start = MakeButton(_content, new Vector2(SideX, StartTop), new Vector2(SideWidth, StartHeight), canStart ? GoldColor : DisabledColor,
                OnStartClicked, canStart);
            Label(start, "전투 시작", 44f, canStart ? DarkTextColor : DimTextColor, Vector2.zero, new Vector2(SideWidth, StartHeight), TextAlignmentOptions.Center);
        }

        private void BuildAllyCard(Vector2 position, int index)
        {
            var slot = _selection.Allies[index];
            var card = Box(_content, position, new Vector2(SideWidth, AllyCardHeight), AllyColor);
            float dispositionX = SideWidth - ChipWidth - ChipGap;
            float missionX = dispositionX - ChipWidth - ChipGap;
            CardName(card, BattleSetupSpawner.NameOf(slot.DataId, _data, slot.DataId),
                $"{BattleSetupSpawner.KindNameOf(slot.DataId, _data)} • {FormationGrid.ColumnName(FormationGrid.ColumnOf(slot.Cell))}", missionX - 26f);

            Chip(card, missionX, "임무", BattleMissionTexts.NameOf(slot.Mission), () => OnAllyMissionClicked(index));
            Chip(card, dispositionX, "성향", DispositionLabel(slot.Disposition), () => OnAllyDispositionClicked(index));

            Label(card, BattleMissionTexts.EffectOf(slot.Mission), 20f, TextColor, new Vector2(18f, 79f), new Vector2(360f, 28f), TextAlignmentOptions.Left);
            var fit = FormationMissions.FitOf(slot.Mission, slot.Disposition);
            if (fit != MissionFit.Neutral)
            {
                Label(card, fit == MissionFit.Good ? "+ 성향과 맞음" : "− 성향과 어긋남", 20f, fit == MissionFit.Good ? GoodFitColor : BadFitColor,
                    new Vector2(SideWidth - 170f, 79f), new Vector2(158f, 28f), TextAlignmentOptions.Right);
            }
        }

        private void BuildEnemyCard(Vector2 position, string name, string detail, BattleDisposition disposition, UnityEngine.Events.UnityAction onDisposition)
        {
            var card = Box(_content, position, new Vector2(SideWidth, CardHeight), EnemyColor);
            float dispositionX = SideWidth - ChipWidth - ChipGap;
            CardName(card, name, detail, dispositionX - 26f);
            Chip(card, dispositionX, "성향", DispositionLabel(disposition), onDisposition);
        }

        private void CardName(Transform card, string name, string detail, float width)
        {
            FitToLine(Label(card, name, 28f, TextColor, new Vector2(18f, 8f), new Vector2(width, 40f), TextAlignmentOptions.TopLeft), 16f);
            Label(card, detail, 20f, DimTextColor, new Vector2(18f, 48f), new Vector2(width, 28f), TextAlignmentOptions.TopLeft);
        }

        // 두 줄 단추: 위 = 무엇인지(흐리게) · 아래 = 지금 값.
        private void Chip(Transform card, float x, string title, string value, UnityEngine.Events.UnityAction onClick)
        {
            var chip = MakeButton(card, new Vector2(x, ChipTop), new Vector2(ChipWidth, ChipHeight), ChipColor, onClick, true);
            Label(chip, title, 18f, DimTextColor, new Vector2(0f, 4f), new Vector2(ChipWidth, 24f), TextAlignmentOptions.Center);
            Label(chip, value, 25f, TextColor, new Vector2(4f, 26f), new Vector2(ChipWidth - 8f, 34f), TextAlignmentOptions.Center);
        }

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

            _content = CreateBoard(canvasObject.transform, "Content");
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

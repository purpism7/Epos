using System;
using TMPro;
using UnityEngine;
using UnityEngine.EventSystems;

namespace Battles.Setup
{
    /// <summary>
    /// 편성 화면의 끌어다 놓기(🔵 드래그로 배치 조정 — 던전 한 장 3절): 끄는 동안 기사 카드가 손가락을 따라가고, 놓일 칸에 테두리와 «무엇이 일어나는지» 한 낱말이 뜬다.
    /// 칸 밖이나 놓을 수 없는 칸에서 놓으면 아무것도 바뀌지 않는다. 한 번에 한 손가락만 끈다.
    /// 무엇이 어디 놓이는지만 알리고 편성은 바꾸지 않는다. 크기 · 색은 ⚑ 임시값(1920×1080 기준).
    /// </summary>
    public sealed class BattleSetupDragLayer : MonoBehaviour
    {
        // ── ⚑ 임시값 ──
        private const float CardScale = 0.92f;          // 놓일 칸의 테두리가 카드 둘레로 보이게
        private const float FrameWidth = 4f;
        private const float HintWidth = 150f;
        private const float HintHeight = 36f;
        private const float HintGap = 8f;
        private const float NameFontSize = 24f;
        private const float NameMinFontSize = 14f;
        private const float HintFontSize = 22f;

        private static readonly Vector2 TopLeft = new Vector2(0f, 1f);
        private static readonly Vector2 Middle = new Vector2(0.5f, 0.5f);
        private static readonly Color CardColor = new Color(0.27f, 0.52f, 0.95f, 1f);
        private static readonly Color FrameColor = new Color(0.75f, 0.87f, 1f, 0.95f);
        private static readonly Color HintColor = new Color(0.05f, 0.06f, 0.08f, 0.92f);

        private RectTransform _board = null;
        private Func<int, Rect> _cellRect = null;
        private Func<Vector2, int> _cellAt = null;
        private Func<string, int, FormationDrop> _dropOf = null;
        private Action<string, int> _onDropped = null;

        private RectTransform _card = null;
        private TextMeshProUGUI _name = null;
        private RectTransform _frame = null;
        private RectTransform _hint = null;
        private TextMeshProUGUI _hintText = null;

        private SetupDragSource _source = null;
        private string _dataId = null;
        private int _pointerId = 0;
        private int _dropCell = FormationGrid.NoCell;

        private bool IsDragging => _dataId != null;

        /// <param name="board">1920×1080 판(왼쪽 위 기준 · 편성 화면보다 앞).</param>
        /// <param name="cellRect">칸의 자리(판의 왼쪽 위 기준 · y 는 아래로).</param>
        /// <param name="cellAt">그 점에 놓으면 들어갈 칸(없으면 NoCell).</param>
        /// <param name="dropOf">그 기사를 그 칸에 놓으면 일어날 일.</param>
        /// <param name="onDropped">놓을 수 있는 칸에 놓았다.</param>
        public void Initialize(RectTransform board, TMP_FontAsset font, Func<int, Rect> cellRect, Func<Vector2, int> cellAt,
            Func<string, int, FormationDrop> dropOf, Action<string, int> onDropped)
        {
            _board = board;
            _cellRect = cellRect;
            _cellAt = cellAt;
            _dropOf = dropOf;
            _onDropped = onDropped;

            var cellSize = cellRect(0).size;
            _frame = CreateFrame(cellSize);
            _card = CreatePanel("Card", CardColor, cellSize * CardScale);
            _name = CreateLabel(_card, font, NameFontSize);
            _name.enableAutoSizing = true;
            _name.fontSizeMin = NameMinFontSize;
            _name.fontSizeMax = NameFontSize;
            _hint = CreatePanel("Hint", HintColor, new Vector2(HintWidth, HintHeight));
            _hintText = CreateLabel(_hint, font, HintFontSize);
            Stop();
        }

        /// <summary>그것을 끌면 dataId 기사가 따라오게 한다.</summary>
        public void MakeDraggable(Component target, string dataId, string knightName)
        {
            var source = target.gameObject.AddComponent<SetupDragSource>();
            source.Began += (began, eventData) => Begin(began, eventData, dataId, knightName);
            source.Moved += Move;
            source.Ended += End;
        }

        private void Begin(SetupDragSource source, PointerEventData eventData, string dataId, string knightName)
        {
            if (IsDragging || eventData.button != PointerEventData.InputButton.Left)
                return;

            _source = source;
            _dataId = dataId;
            _pointerId = eventData.pointerId;
            _name.text = knightName;
            _card.gameObject.SetActive(true);
            Move(eventData);
        }

        private void Move(PointerEventData eventData)
        {
            if (!IsDragging || eventData.pointerId != _pointerId
                || !RectTransformUtility.ScreenPointToLocalPointInRectangle(_board, eventData.position, eventData.pressEventCamera, out var local))
                return;

            var point = new Vector2(local.x - _board.rect.xMin, _board.rect.yMax - local.y);
            PlaceCenter(_card, point);

            int cell = _cellAt(point);
            var drop = cell == FormationGrid.NoCell ? FormationDrop.None : _dropOf(_dataId, cell);
            bool canDrop = drop != FormationDrop.None && drop != FormationDrop.Full;
            _dropCell = canDrop ? cell : FormationGrid.NoCell;
            _frame.gameObject.SetActive(canDrop);
            if (canDrop)
                PlaceCenter(_frame, _cellRect(cell).center);

            string word = WordOf(drop);
            _hint.gameObject.SetActive(word != null);
            if (word != null)
            {
                _hintText.text = word;
                PlaceCenter(_hint, point - new Vector2(0f, (_card.sizeDelta.y + HintHeight) * 0.5f + HintGap));
            }
        }

        private void End(PointerEventData eventData)
        {
            if (!IsDragging || eventData.pointerId != _pointerId)
                return;

            string dataId = _dataId;
            int cell = _dropCell;
            Stop();
            if (cell != FormationGrid.NoCell)
                _onDropped(dataId, cell);
        }

        // 끄는 사이에 끌던 조각이 다시 그려지면(다른 손가락이 그 기사를 바꿈) 끌던 것이 사라져 놓았다는 알림이 오지 않는다.
        private void Update()
        {
            if (IsDragging && _source == null)
                Stop();
        }

        private void Stop()
        {
            _source = null;
            _dataId = null;
            _dropCell = FormationGrid.NoCell;
            _card.gameObject.SetActive(false);
            _frame.gameObject.SetActive(false);
            _hint.gameObject.SetActive(false);
        }

        private static string WordOf(FormationDrop drop) => drop switch
        {
            FormationDrop.Swap => "자리 바꾸기",
            FormationDrop.Replace => "대신 넣기",
            FormationDrop.Full => "세 명까지",
            _ => null,
        };

        private static void PlaceCenter(RectTransform rect, Vector2 point) => rect.anchoredPosition = new Vector2(point.x, -point.y);

        private RectTransform CreatePanel(string name, Color color, Vector2 size)
        {
            var panel = BattleHudParts.CreateImage(name, _board, color, TopLeft, Vector2.zero, size).rectTransform;
            panel.pivot = Middle;
            return panel;
        }

        private static TextMeshProUGUI CreateLabel(RectTransform panel, TMP_FontAsset font, float fontSize)
        {
            return BattleHudParts.CreateText("Text", panel, font, fontSize, Middle, Vector2.zero, panel.sizeDelta - new Vector2(16f, 0f));
        }

        private RectTransform CreateFrame(Vector2 cellSize)
        {
            var frame = (RectTransform)new GameObject("Frame", typeof(RectTransform)).transform;
            frame.SetParent(_board, false);
            frame.anchorMin = frame.anchorMax = TopLeft;
            frame.pivot = Middle;
            frame.sizeDelta = cellSize;

            var wide = new Vector2(cellSize.x + FrameWidth * 2f, FrameWidth);
            var tall = new Vector2(FrameWidth, cellSize.y);
            BattleHudParts.CreateImage("Top", frame, FrameColor, new Vector2(0.5f, 1f), new Vector2(0f, FrameWidth), wide);
            BattleHudParts.CreateImage("Bottom", frame, FrameColor, new Vector2(0.5f, 0f), new Vector2(0f, -FrameWidth), wide);
            BattleHudParts.CreateImage("Left", frame, FrameColor, new Vector2(0f, 0.5f), new Vector2(-FrameWidth, 0f), tall);
            BattleHudParts.CreateImage("Right", frame, FrameColor, new Vector2(1f, 0.5f), new Vector2(FrameWidth, 0f), tall);
            return frame;
        }
    }
}

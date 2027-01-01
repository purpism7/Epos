using System.Collections.Generic;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

using Battles.Simulation;
using Commons;
using Epos.Portrait;
using Managers;

namespace Battles
{
    /// <summary>
    /// 궁극기 컷인(스킬 · 연계 한 장 1절 🔵 «컷인 = 포트레이트 + 말풍선 + 금색 섬광» · 3절 «호응 기사의 포트레이트가 참여 순서대로 쌓이고 · 특화는 전용 이름 배너»).
    /// 표현 전용 — 시뮬을 읽기만 한다(멈추지 않는다 · 시뮬 불변). 프리팹 없이 처음 한 번 화면 덮개(Canvas)를 만들어 두고 켜고 끄기만 한다.
    /// - 우리 편은 왼쪽 위 · 적은 오른쪽 위에 카드(초상 · 이름 · 궁극기 이름 말풍선). 궁극기를 시작할 때 화면 전체에 짧은 금색 섬광.
    /// - 카드는 한 번에 하나(원리 3절 «배너는 한 번에 하나» · 겹치면 나중 것이 앞 것을 지운다 — 같은 프레임이면 우리 편이 남는다 ⚑).
    /// - 금색은 섬광 한 곳뿐(카드 테두리는 편 색 — 호응의 금색 끈과 겹치지 않게).
    /// - 호응(Combo)은 시전 기사의 카드 밑에 «누가 · 어떤 호응»을 참여 순서대로 한 줄씩 쌓는다(한 사건으로 묶음). 특화 짝이면 따로 배너를 띄우지 않고 카드의 말풍선이 전용 이름으로 바뀐다.
    /// - 끊김(UltBroken · 예고하다 쓰러짐): 떠 있는 그 기사의 카드가 잿빛이 되고 말풍선이 «끊겼다!»로 바뀐 뒤 곧 사라진다(카드가 이미 없으면 새로 띄우지 않는다).
    /// - 초상 = 전투 화면 초상화 덧층의 평소 얼굴(덧층이 없거나 아직 못 얹었으면 이름 첫 글자).
    /// 크기 · 시간 · 색은 ⚑ 임시값.
    /// </summary>
    public sealed class BattleUltimateCutIn : Entity
    {
        // ── ⚑ 임시값 ──
        private static readonly Vector2 ReferenceResolution = new Vector2(1920f, 1080f);
        private const int CanvasSortingOrder = 90;            // 결과 띠(100) 아래
        private const float ShowSec = 1.6f;
        private const float SlideSec = 0.15f;
        private const float FadeSec = 0.3f;
        private const float FlashSec = 0.25f;
        private const float FlashAlpha = 0.28f;
        private const float CardWidth = 520f;
        private const float CardHeight = 132f;
        private const float CardMarginX = 300f;               // 화면 옆 끝에서(왼쪽 초상화 띠를 피해)
        private const float CardMarginY = 48f;                // 위 가운데의 팀 체력 줄 아래
        private const float SlideDistance = 120f;
        private const float RowHeight = 44f;
        private const int MaxRows = 3;
        private const float BrokenHoldSec = 0.8f;             // 끊긴 카드가 남아 있는 시간
        private const float PopSec = 0.18f;                   // 특화 이름으로 바뀔 때 말풍선이 튀는 시간

        private static readonly Color FlashColor = new Color(1f, 0.85f, 0.3f, 1f);
        private static readonly Color CardColor = new Color(0.08f, 0.07f, 0.05f, 0.82f);
        private static readonly Color AllyEdgeColor = new Color(0.25f, 0.55f, 1f, 1f);     // 초상화 덧층의 편 색과 같게
        private static readonly Color EnemyEdgeColor = new Color(0.95f, 0.25f, 0.25f, 1f);
        private static readonly Color BrokenEdgeColor = new Color(0.45f, 0.47f, 0.5f, 1f);
        private static readonly Color BrokenBubbleColor = new Color(0.72f, 0.74f, 0.78f, 0.95f);
        private static readonly Color PortraitColor = new Color(0.25f, 0.22f, 0.18f, 1f);
        private static readonly Color NameColor = new Color(0.92f, 0.9f, 0.85f, 1f);
        private static readonly Color BubbleColor = new Color(1f, 1f, 1f, 0.95f);
        private static readonly Color BubbleTextColor = new Color(0.15f, 0.1f, 0.05f, 1f);
        private static readonly Color RowColor = new Color(0.08f, 0.07f, 0.05f, 0.75f);
        private static readonly Color RowTextColor = new Color(0.95f, 0.95f, 0.95f, 1f);

        private sealed class Card
        {
            public RectTransform Root;
            public CanvasGroup Group;
            public int UnitId = BattleUnit.NoId;
            public Image Edge;
            public Image BubbleBody;
            public TextMeshProUGUI Initial;
            public RawImage Face;
            public RectTransform BubbleRect;
            public float PopAge = -1f;
            public TextMeshProUGUI Name;
            public TextMeshProUGUI Bubble;
            public readonly List<TextMeshProUGUI> RowTexts = new List<TextMeshProUGUI>(MaxRows);
            public readonly List<GameObject> Rows = new List<GameObject>(MaxRows);
            public int RowCount;
            public float Age = -1f;
            public float Side;   // -1 왼쪽(우리 편) · +1 오른쪽(적)
        }

        private IBattleManager _battleManager = null;
        private TMP_FontAsset _font = null;
        private GameObject _root = null;
        private Image _flash = null;
        private float _flashAge = -1f;
        private Card _allyCard = null;
        private Card _enemyCard = null;
        private int _shownFrame = -1;
        private BattleTeam _shownTeam = BattleTeam.Ally;

        public void Initialize(IBattleManager battleManager, TMP_FontAsset font)
        {
            _battleManager = battleManager;
            _font = font;

            _root = new GameObject("BattleUltimateCutIn");
            var canvas = _root.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = CanvasSortingOrder;
            var scaler = _root.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = ReferenceResolution;
            scaler.matchWidthOrHeight = 0.5f;

            _flash = CreateImage("Flash", (RectTransform)_root.transform, FlashColor);
            Stretch(_flash.rectTransform);
            _flash.gameObject.SetActive(false);

            var safeArea = ScreenSafeArea.Create(_root.transform);
            _allyCard = CreateCard(-1f, safeArea);
            _enemyCard = CreateCard(1f, safeArea);
        }

        public override void Activate()
        {
            if (_battleManager != null)
            {
                _battleManager.OnBattleEvent -= OnBattleEvent;
                _battleManager.OnBattleEvent += OnBattleEvent;
            }

            base.Activate();
        }

        public override void Deactivate()
        {
            if (_battleManager != null)
                _battleManager.OnBattleEvent -= OnBattleEvent;

            HideAll();
            base.Deactivate();
        }

        public override void ChainUpdate()
        {
            base.ChainUpdate();
            if (!IsActive || _root == null)
                return;

            float readingDeltaTime = BattleClock.ReadingDeltaTime;
            AdvanceCard(_allyCard, readingDeltaTime);
            AdvanceCard(_enemyCard, readingDeltaTime);

            if (_flashAge >= 0f)
            {
                _flashAge += Time.deltaTime;
                float t = _flashAge / FlashSec;
                if (t >= 1f)
                {
                    _flashAge = -1f;
                    _flash.gameObject.SetActive(false);
                }
                else
                {
                    _flash.color = new Color(FlashColor.r, FlashColor.g, FlashColor.b, FlashAlpha * (1f - t));
                }
            }

        }

        private void OnBattleEvent(BattleEvent battleEvent)
        {
            // 판이 끝난 뒤에도 틱은 돌아 예고하던 궁극기가 떨어진다 — 결과를 읽는 동안에는 띄우지 않는다.
            if (!IsActive || _battleManager == null || _battleManager.Outcome != BattleOutcome.Ongoing)
                return;

            switch (battleEvent.Kind)
            {
                case BattleEventKind.UltStart:
                    ShowCard(battleEvent.SourceId, flash: true);
                    return;

                case BattleEventKind.UltBroken:
                    ShowBroken(battleEvent.TargetId);
                    return;

                // 예고하다 쓰러지면 궁극기도 나가지 않는다 — 기술 이름이 그대로 남지 않게 한다.
                case BattleEventKind.Down:
                    if (_battleManager.TryGetUnit(battleEvent.TargetId, out var fallen) && fallen != null && fallen.IsUltTelegraphing)
                        ShowBroken(battleEvent.TargetId);
                    return;

                case BattleEventKind.Combo:
                    AddComboRow(battleEvent.SourceId, battleEvent.TargetId, (ComboAction)battleEvent.Value);
                    return;
            }
        }

        // 카드 하나만 보인다: 다른 편 카드는 지운다. 같은 프레임에 우리 편 카드가 막 떴으면 적 카드는 띄우지 않는다(⚑ — 내 기사가 먼저).
        private bool ShowCard(int unitId, bool flash)
        {
            if (!_battleManager.TryGetUnit(unitId, out var unit) || unit == null)
                return false;

            var card = unit.Team == BattleTeam.Ally ? _allyCard : _enemyCard;
            var other = unit.Team == BattleTeam.Ally ? _enemyCard : _allyCard;
            if (unit.Team == BattleTeam.Enemy && _shownFrame == Time.frameCount && _shownTeam == BattleTeam.Ally && _allyCard.Age >= 0f)
                return false;

            HideCard(other);
            _shownFrame = Time.frameCount;
            _shownTeam = unit.Team;

            string name = _battleManager.TryGetUnitName(unitId, out var unitName) ? unitName : string.Empty;
            bool hasCharacter = _battleManager.TryGetCharacter(unitId, out var character) && character != null;
            string ultimateName = hasCharacter ? character.BattleStats?.UltimateName : null;

            card.UnitId = unitId;
            card.Edge.color = unit.Team == BattleTeam.Ally ? AllyEdgeColor : EnemyEdgeColor;
            card.BubbleBody.color = BubbleColor;
            bool hasFace = hasCharacter && PortraitBattleHud.TryGetFace(character, out var face) && (card.Face.texture = face) != null;
            card.Face.gameObject.SetActive(hasFace);
            card.Initial.gameObject.SetActive(!hasFace);
            card.Initial.text = name.Length > 0 ? name.Substring(0, 1) : "?";
            card.Name.text = name;
            card.Bubble.text = string.IsNullOrEmpty(ultimateName) ? "궁극기!" : ultimateName + "!";
            card.BubbleRect.localScale = Vector3.one;
            card.PopAge = -1f;
            for (int i = 0; i < card.Rows.Count; i++)
                card.Rows[i].SetActive(false);
            card.RowCount = 0;
            card.Age = 0f;
            card.Root.gameObject.SetActive(true);
            PlaceCard(card, 0f);

            if (!flash)
                return true;

            _flashAge = 0f;
            _flash.color = new Color(FlashColor.r, FlashColor.g, FlashColor.b, FlashAlpha);
            _flash.gameObject.SetActive(true);
            return true;
        }

        // 끊긴 기사의 카드가 떠 있으면 잿빛으로 바꾸고 «끊겼다!»를 읽을 만큼만 남긴다.
        private void ShowBroken(int unitId)
        {
            var card = _allyCard.Age >= 0f && _allyCard.UnitId == unitId ? _allyCard
                : _enemyCard.Age >= 0f && _enemyCard.UnitId == unitId ? _enemyCard : null;
            if (card == null)
                return;

            card.Edge.color = BrokenEdgeColor;
            card.BubbleBody.color = BrokenBubbleColor;
            card.Bubble.text = "끊겼다!";
            card.PopAge = 0f;
            card.Age = Mathf.Max(SlideSec, ShowSec - BrokenHoldSec);
        }

        private static void HideCard(Card card)
        {
            card.Age = -1f;
            card.PopAge = -1f;
            card.Root.gameObject.SetActive(false);
        }

        // 호응: 궁극기를 쓴 기사(caster)의 카드 밑에 한 줄(카드가 지워졌으면 섬광 없이 다시 띄운다). 특화 짝이면 말풍선이 전용 이름으로 바뀐다.
        private void AddComboRow(int responderId, int casterId, ComboAction action)
        {
            if (!_battleManager.TryGetUnit(casterId, out var caster) || caster == null)
                return;

            var card = caster.Team == BattleTeam.Ally ? _allyCard : _enemyCard;
            if (card.Age < 0f && !ShowCard(casterId, flash: false))
                return;

            string responderName = _battleManager.TryGetUnitName(responderId, out var name) ? name : "?";
            string actionText = action == ComboAction.Widen ? "넓히기" : "따라 찍기";
            if (card.RowCount < MaxRows)
            {
                var text = card.RowTexts[card.RowCount];
                text.text = $"+ {responderName} 호응 — {actionText}";
                card.Rows[card.RowCount].SetActive(true);
                card.RowCount++;
            }

            // 줄이 붙으면 카드를 다시 다 보여 준다(호응은 발동 틱 — 예고 뒤라 카드가 흐려지는 중일 수 있다).
            card.Age = Mathf.Min(card.Age, SlideSec);

            if (_battleManager.TryGetComboName(casterId, responderId, out var comboName))
            {
                card.Bubble.text = comboName + "!";
                card.PopAge = 0f;
            }
        }

        private void AdvanceCard(Card card, float deltaTime)
        {
            if (card.Age < 0f)
                return;

            card.Age += deltaTime;
            if (card.Age >= ShowSec)
            {
                HideCard(card);
                return;
            }

            PlaceCard(card, card.Age);
            if (card.PopAge >= 0f)
            {
                card.PopAge += deltaTime;
                float pop = Mathf.Clamp01(card.PopAge / PopSec);
                card.BubbleRect.localScale = Vector3.one * Mathf.Lerp(1.25f, 1f, pop);
                if (pop >= 1f)
                    card.PopAge = -1f;
            }
        }

        // 옆에서 미끄러져 들어와 머물다가 흐려진다.
        private static void PlaceCard(Card card, float age)
        {
            float slide = Mathf.Clamp01(age / SlideSec);
            slide = 1f - (1f - slide) * (1f - slide);
            float x = (CardMarginX + (1f - slide) * -SlideDistance) * -card.Side;
            card.Root.anchoredPosition = new Vector2(x, -CardMarginY);
            float fadeStart = ShowSec - FadeSec;
            card.Group.alpha = age <= fadeStart ? slide : Mathf.Clamp01((ShowSec - age) / FadeSec);
        }

        private void HideAll()
        {
            if (_root == null)
                return;

            HideCard(_allyCard);
            HideCard(_enemyCard);
            _flashAge = -1f;
            _flash.gameObject.SetActive(false);
        }

        // 카드: [초상 자리] [이름 / 궁극기 이름 말풍선] + 밑으로 호응 줄.
        private Card CreateCard(float side, RectTransform parent)
        {
            var card = new Card { Side = side };

            var rootObject = new GameObject(side < 0f ? "AllyCard" : "EnemyCard", typeof(RectTransform));
            card.Root = (RectTransform)rootObject.transform;
            card.Root.SetParent(parent, false);
            var anchor = side < 0f ? new Vector2(0f, 1f) : new Vector2(1f, 1f);
            card.Root.anchorMin = card.Root.anchorMax = anchor;
            card.Root.pivot = anchor;
            card.Root.sizeDelta = new Vector2(CardWidth, CardHeight);
            card.Group = rootObject.AddComponent<CanvasGroup>();
            card.Group.blocksRaycasts = false;
            card.Group.interactable = false;

            card.Edge = CreateImage("Edge", card.Root, AllyEdgeColor);
            Stretch(card.Edge.rectTransform);
            var body = CreateImage("Body", card.Root, CardColor);
            Stretch(body.rectTransform, 4f);

            var portrait = CreateImage("Portrait", card.Root, PortraitColor);
            var portraitRect = portrait.rectTransform;
            portraitRect.anchorMin = portraitRect.anchorMax = new Vector2(side < 0f ? 0f : 1f, 0.5f);
            portraitRect.pivot = new Vector2(side < 0f ? 0f : 1f, 0.5f);
            portraitRect.sizeDelta = new Vector2(CardHeight - 24f, CardHeight - 24f);
            portraitRect.anchoredPosition = new Vector2(side < 0f ? 12f : -12f, 0f);
            card.Initial = CreateText("Initial", portraitRect, 64f, NameColor, TextAlignmentOptions.Center);
            Stretch(card.Initial.rectTransform);
            var faceObject = new GameObject("Face", typeof(RectTransform));
            ((RectTransform)faceObject.transform).SetParent(portraitRect, false);
            card.Face = faceObject.AddComponent<RawImage>();
            card.Face.raycastTarget = false;
            Stretch(card.Face.rectTransform);   // 옆 초상화 덧층과 같은 그림 그대로(뒤집지 않는다)

            float textLeft = side < 0f ? CardHeight : 16f;
            float textRight = side < 0f ? 16f : CardHeight;
            card.Name = CreateText("Name", card.Root, 30f, NameColor, side < 0f ? TextAlignmentOptions.Left : TextAlignmentOptions.Right);
            PlaceRow(card.Name.rectTransform, textLeft, textRight, -14f, 40f);

            var bubble = CreateImage("Bubble", card.Root, BubbleColor);
            PlaceRow(bubble.rectTransform, textLeft, textRight, -60f, 56f);
            card.BubbleBody = bubble;
            card.BubbleRect = bubble.rectTransform;
            card.Bubble = CreateText("BubbleText", bubble.rectTransform, 40f, BubbleTextColor, TextAlignmentOptions.Center);
            card.Bubble.fontStyle = FontStyles.Bold;
            Stretch(card.Bubble.rectTransform);

            for (int i = 0; i < MaxRows; i++)
            {
                var row = CreateImage("ComboRow", card.Root, RowColor);
                var rowRect = row.rectTransform;
                rowRect.anchorMin = new Vector2(0f, 0f);
                rowRect.anchorMax = new Vector2(1f, 0f);
                rowRect.pivot = new Vector2(0.5f, 1f);
                rowRect.sizeDelta = new Vector2(0f, RowHeight - 4f);
                rowRect.anchoredPosition = new Vector2(0f, -4f - i * RowHeight);
                var rowText = CreateText("ComboText", rowRect, 26f, RowTextColor, side < 0f ? TextAlignmentOptions.Left : TextAlignmentOptions.Right);
                Stretch(rowText.rectTransform);
                rowText.rectTransform.offsetMin = new Vector2(14f, 0f);   // 옆만 띄운다(위아래를 줄이면 글자가 잘려 사라진다)
                rowText.rectTransform.offsetMax = new Vector2(-14f, 0f);
                card.Rows.Add(row.gameObject);
                card.RowTexts.Add(rowText);
                row.gameObject.SetActive(false);
            }

            rootObject.SetActive(false);
            return card;
        }

        private static void PlaceRow(RectTransform rect, float left, float right, float top, float height)
        {
            rect.anchorMin = new Vector2(0f, 1f);
            rect.anchorMax = new Vector2(1f, 1f);
            rect.pivot = new Vector2(0.5f, 1f);
            rect.offsetMin = new Vector2(left, top - height);
            rect.offsetMax = new Vector2(-right, top);
        }

        private static Image CreateImage(string name, RectTransform parent, Color color)
        {
            var imageObject = new GameObject(name, typeof(RectTransform));
            var rect = (RectTransform)imageObject.transform;
            rect.SetParent(parent, false);
            var image = imageObject.AddComponent<Image>();
            image.color = color;
            image.raycastTarget = false;
            return image;
        }

        private TextMeshProUGUI CreateText(string name, RectTransform parent, float fontSize, Color color, TextAlignmentOptions alignment)
        {
            var textObject = new GameObject(name, typeof(RectTransform));
            var rect = (RectTransform)textObject.transform;
            rect.SetParent(parent, false);
            var text = textObject.AddComponent<TextMeshProUGUI>();
            if (_font != null)
                text.font = _font;
            text.fontSize = fontSize;
            text.color = color;
            text.alignment = alignment;
            text.textWrappingMode = TextWrappingModes.NoWrap;
            text.overflowMode = TextOverflowModes.Ellipsis;
            text.raycastTarget = false;
            return text;
        }

        private static void Stretch(RectTransform rect, float inset = 0f)
        {
            rect.anchorMin = Vector2.zero;
            rect.anchorMax = Vector2.one;
            rect.pivot = new Vector2(0.5f, 0.5f);
            rect.offsetMin = new Vector2(inset, inset);
            rect.offsetMax = new Vector2(-inset, -inset);
        }
    }
}

using System.Collections.Generic;
using TMPro;
using UnityEngine;

using Battles.Simulation;
using Battles.Speech;
using Characters;
using Commons;
using Managers;

namespace Battles
{
    /// <summary>
    /// 까닭 말풍선(표현 전용 · «판단이 읽히게 한 장» 시험 A ⚑) — 우리 기사의 판단이 바뀐 순간(Intent · RetreatStart · RetreatEnd)에
    /// 그 까닭을 성향의 말투로 짧게 띄운다. 차례 · 상한은 ReasonSpeechDirector 가 정하고, 여기서는 그리기만 한다. 시뮬은 모른다.
    /// - 말풍선은 말한 기사의 머리 위, 우리 진영 쪽(왼쪽)으로 비켜 선다 — 피해 숫자(머리 바로 위)와 싸움 한가운데를 덜 가리게. 꼬리는 기사를 가리킨다.
    /// - 꼴 셋: 보통(둥근 풍선 + 꼬리) · 외침(가시 풍선 · 굵은 글씨 · 튀어나올 때 커졌다 줄어듦) · 속말(점선 풍선 · 작은 동그라미 셋 · 흐린 글씨).
    /// - 풍선 그림은 처음에 한 번 만들고(새 텍스처 다섯), 말풍선 오브젝트는 미리 만들어 돌려 쓴다(전투 중 새로 만들지 않음).
    /// </summary>
    public sealed class BattleSpeechBubbles : Entity
    {
        // ── ⚑ 임시값 ──
        private const int PoolSize = 4;
        private const float FallbackHeight = 2.2f;
        private const float HeadGap = 0.95f;        // 머리 위 끝에서 풍선 아래 끝까지
        private const float TipGap = 0.5f;          // 꼬리 · 동그라미 끝은 머리 위 끝에서 이만큼 위(HP 바를 덮지 않게)
        private const float SideShift = 0.45f;      // 풍선의 진영 쪽 끝이 기사 가운데에서 이만큼 진영 쪽으로 비켜 선다(아군 = 왼쪽)
        private const float PopSec = 0.15f;
        private const float FadeSec = 0.3f;
        private const float StackGap = 0.15f;       // 두 풍선이 겹치면 나중 풍선을 먼저 풍선 위로 이만큼 띄워 올린다 ⚑
        private const string SortingLayerName = "Character";
        private const int SortingOrder = 32020;     // 피해 숫자(32010)보다 위

        private static readonly Color FillColor = new Color(1f, 1f, 1f, 0.96f);
        private static readonly Color LineColor = new Color(0.12f, 0.12f, 0.16f, 1f);
        private static readonly Color TextColor = new Color(0.1f, 0.1f, 0.13f, 1f);
        private static readonly Color WhisperTextColor = new Color(0.3f, 0.3f, 0.36f, 1f);

        private sealed class Style
        {
            public float FontSize;
            public FontStyles FontStyle;
            public Color TextColor;
            public Vector2 Padding;       // 글 둘레 여백(보통) — 외침 · 속말은 글 크기에 곱한다
            public Vector2 BodyScale;
            public float PopFrom;         // 튀어나올 때 처음 크기(1 = 그대로)
        }

        private static readonly Style NormalStyle = new Style
            { FontSize = 8f, FontStyle = FontStyles.Normal, TextColor = TextColor, Padding = new Vector2(0.35f, 0.22f), PopFrom = 0.7f };
        private static readonly Style ShoutStyle = new Style
            { FontSize = 8.5f, FontStyle = FontStyles.Bold, TextColor = TextColor, BodyScale = new Vector2(1.75f, 2.6f), PopFrom = 1.35f };
        private static readonly Style WhisperStyle = new Style
            { FontSize = 7.2f, FontStyle = FontStyles.Normal, TextColor = WhisperTextColor, BodyScale = new Vector2(1.35f, 1.9f), PopFrom = 0.9f };

        private sealed class Bubble
        {
            public GameObject Root;
            public SpriteRenderer Body;
            public SpriteRenderer Tail;
            public SpriteRenderer[] Dots;
            public TextMeshPro Text;
            public int UnitId = BattleUnit.NoId;
            public SpeechForm Form;
            public Vector2 BodySize;
            public float Age;
            public float Life;
            public int ShowOrder;      // 띄운 차례(작을수록 먼저) — 겹치면 나중 것이 비켜 선다
            public Vector2 Center;     // 마지막으로 놓은 자리(풍선 가운데)
        }

        private readonly List<Bubble> _bubbles = new List<Bubble>(PoolSize);

        private IBattleManager _battleManager = null;
        private ReasonSpeechDirector _director = null;
        private int _ticksPerSecond = 60;
        private TMP_FontAsset _font = null;
        private GameObject _root = null;
        private int _lastTick = -1;
        private int _showCounter = 0;

        private Sprite _roundBody;
        private Sprite _spikyBody;
        private Sprite _dottedBody;
        private Sprite _tail;
        private Sprite _dot;

        /// <summary>맞는 순간의 조용함(0 = 평소 · 1 = 맞는 순간). 클수록 말풍선이 투명하다.</summary>
        public float Hush { get; set; } = 0f;

        /// <param name="font">한글 글리프가 있는 글꼴. null 이면 TMP 기본 글꼴(한글이 네모로 보일 수 있음).</param>
        public void Initialize(IBattleManager battleManager, TMP_FontAsset font, int ticksPerSecond)
        {
            _battleManager = battleManager;
            _font = font;
            _ticksPerSecond = Mathf.Max(1, ticksPerSecond);
            _director = new ReasonSpeechDirector(_ticksPerSecond);

            _roundBody = SpeechBubbleSprites.CreateRoundBody();
            _spikyBody = SpeechBubbleSprites.CreateSpikyBody();
            _dottedBody = SpeechBubbleSprites.CreateDottedBody();
            _tail = SpeechBubbleSprites.CreateTail();
            _dot = SpeechBubbleSprites.CreateDot();

            _root = new GameObject("BattleSpeechBubbles");
            for (int i = 0; i < PoolSize; i++)
                _bubbles.Add(CreateBubble());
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

            base.Deactivate();
        }

        /// <summary>프레임마다(표현 시간): 말한 기사를 따라가고, 튀어나오고, 끝 무렵에 흐려진다.</summary>
        public override void ChainUpdate()
        {
            base.ChainUpdate();

            float deltaTime = Time.deltaTime;
            for (int i = 0; i < _bubbles.Count; i++)
            {
                var bubble = _bubbles[i];
                if (bubble.Root == null || !bubble.Root.activeSelf)
                    continue;

                bubble.Age += deltaTime;
                if (bubble.Age >= bubble.Life || !Place(bubble))
                {
                    Hide(bubble);
                    continue;
                }

                var style = StyleOf(bubble.Form);
                float pop = Mathf.Clamp01(bubble.Age / PopSec);
                float scale = Mathf.Lerp(style.PopFrom, 1f, 1f - (1f - pop) * (1f - pop));
                bubble.Root.transform.localScale = new Vector3(scale, scale, 1f);

                float fadeStart = bubble.Life - FadeSec;
                float alpha = bubble.Age <= fadeStart ? 1f : Mathf.Clamp01((bubble.Life - bubble.Age) / FadeSec);
                if (bubble.Form == SpeechForm.Whisper)
                    alpha *= Mathf.Clamp01(bubble.Age / (PopSec * 3f));   // 속말은 천천히 나타난다
                SetAlpha(bubble, alpha * (1f - Mathf.Clamp01(Hush)));
            }
        }

        private void OnBattleEvent(BattleEvent battleEvent)
        {
            if (!IsActive || _director == null)
                return;

            // 다시 하기: 틱이 거꾸로 가면 떠 있던 것을 다 거둔다(차례 셈은 director 가 처음부터).
            if (battleEvent.Tick < _lastTick)
                HideAll();
            _lastTick = battleEvent.Tick;

            switch (battleEvent.Kind)
            {
                case BattleEventKind.Intent:
                    Speak(battleEvent, battleEvent.SourceId, unit => ReasonSpeechTable.TriggerOf((IntentReason)battleEvent.Value, unit.Disposition));
                    return;

                case BattleEventKind.RetreatStart:
                    Speak(battleEvent, battleEvent.SourceId, _ => SpeechTrigger.Retreat);
                    return;

                case BattleEventKind.RetreatEnd:
                    Speak(battleEvent, battleEvent.SourceId, _ => SpeechTrigger.Return);
                    return;

                case BattleEventKind.Down:
                    _director.Remove(battleEvent.TargetId);
                    HideUnit(battleEvent.TargetId);
                    return;
            }
        }

        private void Speak(BattleEvent battleEvent, int unitId, System.Func<BattleUnit, SpeechTrigger> triggerOf)
        {
            if (!_battleManager.TryGetUnit(unitId, out var unit) || unit.IsDown)
                return;

            var trigger = triggerOf(unit);
            if (!_director.TryStart(battleEvent.Tick, unitId, unit.Team, unit.Disposition, trigger, out var command))
                return;

            if (command.EvictedUnitId != BattleUnit.NoId)
                HideUnit(command.EvictedUnitId);

            Show(command);
        }

        private void Show(in SpeechCommand command)
        {
            var bubble = FindBubble(command.UnitId) ?? GetFreeBubble();
            if (bubble == null)
                return;

            var style = StyleOf(command.Form);
            bubble.UnitId = command.UnitId;
            bubble.Form = command.Form;
            bubble.ShowOrder = ++_showCounter;
            bubble.Age = 0f;
            bubble.Life = Mathf.Max(0.1f, (command.EndTick - _lastTick) / (float)_ticksPerSecond);

            bubble.Text.fontSize = style.FontSize;
            bubble.Text.fontStyle = style.FontStyle;
            bubble.Text.color = style.TextColor;
            bubble.Text.SetText(command.Text);

            Vector2 textSize = bubble.Text.GetPreferredValues(command.Text);
            switch (command.Form)
            {
                case SpeechForm.Shout:
                    bubble.Body.sprite = _spikyBody;
                    bubble.Body.drawMode = SpriteDrawMode.Sliced;
                    bubble.BodySize = Vector2.Scale(textSize, style.BodyScale);
                    break;
                case SpeechForm.Whisper:
                    bubble.Body.sprite = _dottedBody;
                    bubble.Body.drawMode = SpriteDrawMode.Sliced;
                    bubble.BodySize = Vector2.Scale(textSize, style.BodyScale);
                    break;
                default:
                    bubble.Body.sprite = _roundBody;
                    bubble.Body.drawMode = SpriteDrawMode.Sliced;
                    bubble.BodySize = textSize + style.Padding * 2f;
                    break;
            }

            bubble.Body.size = bubble.BodySize;
            bubble.Tail.gameObject.SetActive(command.Form != SpeechForm.Whisper);
            for (int i = 0; i < bubble.Dots.Length; i++)
                bubble.Dots[i].gameObject.SetActive(command.Form == SpeechForm.Whisper);

            bubble.Root.SetActive(true);
            if (!Place(bubble))
                Hide(bubble);
        }

        // 말한 기사의 머리 위 · 진영 쪽에 놓는다. 기사가 없으면 false.
        private bool Place(Bubble bubble)
        {
            if (!_battleManager.TryGetCharacter(bubble.UnitId, out Character character))
                return false;

            Vector3 feet = character.transform.position;
            float headY = character.TryGetVisualTop(out float topY) ? topY : feet.y + FallbackHeight;
            float side = character.BattleTeam == BattleTeam.Ally ? -1f : 1f;

            Vector2 size = bubble.BodySize;
            float centerX = feet.x + side * (SideShift + size.x * 0.5f);
            float centerY = LiftAboveEarlierBubbles(bubble, centerX, headY + HeadGap + size.y * 0.5f);
            bubble.Center = new Vector2(centerX, centerY);
            bubble.Root.transform.position = new Vector3(centerX, centerY, 0f);

            // 꼬리 · 동그라미: 풍선의 기사 쪽 아래에서 머리를 가리킨다(풍선 가운데 기준 지역 좌표).
            Vector2 tip = new Vector2(feet.x - centerX, headY + TipGap - centerY);
            Vector2 root = new Vector2(-side * (size.x * 0.5f - Mathf.Min(0.35f, size.x * 0.25f)), -size.y * 0.5f + 0.06f);
            if (bubble.Tail.gameObject.activeSelf)
            {
                Vector2 along = tip - root;
                float length = along.magnitude;
                bubble.Tail.transform.localPosition = root + along * 0.5f;
                bubble.Tail.transform.localRotation = Quaternion.FromToRotation(Vector3.down, along);
                bubble.Tail.size = new Vector2(0.32f, Mathf.Max(0.05f, length));
            }

            for (int i = 0; i < bubble.Dots.Length; i++)
            {
                float t = (i + 1f) / (bubble.Dots.Length + 1f);
                bubble.Dots[i].transform.localPosition = Vector2.Lerp(root, tip, t);
                float dotSize = Mathf.Lerp(0.42f, 0.22f, t);
                bubble.Dots[i].transform.localScale = new Vector3(dotSize, dotSize, 1f);
            }

            return true;
        }

        // 먼저 뜬 풍선과 겹치면 그 위로 올린다(꼬리는 늘어나 그대로 머리를 가리킨다). 먼저 풍선의 자리는 지난 프레임 값이어도 된다.
        private float LiftAboveEarlierBubbles(Bubble bubble, float centerX, float centerY)
        {
            Vector2 size = bubble.BodySize;
            for (int pass = 0; pass < PoolSize; pass++)
            {
                bool moved = false;
                for (int i = 0; i < _bubbles.Count; i++)
                {
                    var other = _bubbles[i];
                    if (other == bubble || other.Root == null || !other.Root.activeSelf || other.ShowOrder >= bubble.ShowOrder)
                        continue;

                    float halfWidths = (size.x + other.BodySize.x) * 0.5f + StackGap;
                    float halfHeights = (size.y + other.BodySize.y) * 0.5f + StackGap;
                    if (Mathf.Abs(other.Center.x - centerX) < halfWidths && Mathf.Abs(other.Center.y - centerY) < halfHeights)
                    {
                        centerY = other.Center.y + halfHeights;
                        moved = true;
                    }
                }

                if (!moved)
                    break;
            }

            return centerY;
        }

        private static Style StyleOf(SpeechForm form)
        {
            switch (form)
            {
                case SpeechForm.Shout: return ShoutStyle;
                case SpeechForm.Whisper: return WhisperStyle;
                default: return NormalStyle;
            }
        }

        private static void SetAlpha(Bubble bubble, float alpha)
        {
            bubble.Body.color = new Color(FillColor.r, FillColor.g, FillColor.b, FillColor.a * alpha);
            bubble.Tail.color = bubble.Body.color;
            for (int i = 0; i < bubble.Dots.Length; i++)
                bubble.Dots[i].color = bubble.Body.color;
            bubble.Text.alpha = alpha;
        }

        private Bubble FindBubble(int unitId)
        {
            for (int i = 0; i < _bubbles.Count; i++)
            {
                if (_bubbles[i].Root != null && _bubbles[i].Root.activeSelf && _bubbles[i].UnitId == unitId)
                    return _bubbles[i];
            }

            return null;
        }

        private Bubble GetFreeBubble()
        {
            for (int i = 0; i < _bubbles.Count; i++)
            {
                if (_bubbles[i].Root != null && !_bubbles[i].Root.activeSelf)
                    return _bubbles[i];
            }

            if (_root == null)
                return null;

            var created = CreateBubble();
            _bubbles.Add(created);
            return created;
        }

        private void HideUnit(int unitId)
        {
            var bubble = FindBubble(unitId);
            if (bubble != null)
                Hide(bubble);
        }

        private void HideAll()
        {
            for (int i = 0; i < _bubbles.Count; i++)
            {
                if (_bubbles[i].Root != null)
                    Hide(_bubbles[i]);
            }
        }

        private static void Hide(Bubble bubble)
        {
            bubble.Root.SetActive(false);
            bubble.UnitId = BattleUnit.NoId;
        }

        private Bubble CreateBubble()
        {
            var root = new GameObject("SpeechBubble");
            root.transform.SetParent(_root.transform, false);
            root.SetActive(false);

            var tail = NewRenderer("Tail", root.transform, _tail, SortingOrder);
            tail.drawMode = SpriteDrawMode.Sliced;
            var body = NewRenderer("Body", root.transform, _roundBody, SortingOrder + 1);
            body.drawMode = SpriteDrawMode.Sliced;

            var dots = new SpriteRenderer[3];
            for (int i = 0; i < dots.Length; i++)
                dots[i] = NewRenderer("Dot", root.transform, _dot, SortingOrder + 1);

            var textObject = new GameObject("Text");
            textObject.transform.SetParent(root.transform, false);
            var text = textObject.AddComponent<TextMeshPro>();
            if (_font != null)
                text.font = _font;
            text.alignment = TextAlignmentOptions.Center;
            text.textWrappingMode = TextWrappingModes.NoWrap;
            text.outlineWidth = 0f;
            var textRenderer = text.GetComponent<MeshRenderer>();
            textRenderer.sortingLayerName = SortingLayerName;
            textRenderer.sortingOrder = SortingOrder + 2;

            return new Bubble { Root = root, Body = body, Tail = tail, Dots = dots, Text = text };
        }

        private static SpriteRenderer NewRenderer(string name, Transform parent, Sprite sprite, int order)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var renderer = go.AddComponent<SpriteRenderer>();
            renderer.sprite = sprite;
            renderer.color = FillColor;
            renderer.sortingLayerName = SortingLayerName;
            renderer.sortingOrder = order;
            return renderer;
        }
    }
}

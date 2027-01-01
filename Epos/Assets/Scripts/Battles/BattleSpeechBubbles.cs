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
    /// - 말풍선은 말한 기사의 머리 위, 우리 진영 쪽(왼쪽)으로 비켜 선다 — 피해 숫자(머리 바로 위)와 싸움 한가운데를 덜 가리게. 꼬리가 없는 대신 머리 가까이 붙어 누구 말인지 보인다.
    ///   거기가 옆 기사를 가리면 얼굴 옆 · 맞은쪽 · 조금 더 높은 자리 가운데 덜 가리는 곳에 서고, 떠 있는 동안에도 필요하면 미끄러져 옮긴다(SpeechBubblePlacement).
    /// - 꼴 셋: 보통(둥근 풍선) · 외침(가시 풍선 · 굵은 글씨 · 살짝 기울임 · 튀어나올 때 커졌다 줄어듦) · 속말(구름 풍선 · 작은 동그라미 셋 · 흐린 글씨).
    /// - 궁극기 · 연계기가 맞는 순간에는 잠깐 비킨다(Hush — 맞는 기사를 가리지 않게). 시간은 그대로 흘러 다시 나타나거나 그대로 끝난다.
    /// - 풍선 그림은 처음에 한 번 만들고(가시 · 구름은 넓이마다 하나), 말풍선 오브젝트는 미리 만들어 돌려 쓴다(전투 중 새로 만들지 않음).
    /// </summary>
    public sealed class BattleSpeechBubbles : Entity
    {
        // ── ⚑ 임시값 ──
        private const int PoolSize = 4;
        private const float FallbackHeight = 2.2f;
        private const float HeadGap = 0.6f;         // 머리 위 끝에서 풍선 아래 끝까지(HP 바 바로 위)
        private const float DotsGap = 0.95f;        // 속말은 동그라미가 들어갈 만큼 더 띄운다
        private const float HeadPointGap = 0.5f;    // 동그라미 끝 · 튀어나오는 점은 머리 위 끝에서 이만큼 위(HP 바를 덮지 않게)
        private const float DotsInset = 0.6f;       // 첫 동그라미는 풍선의 기사 쪽 끝에서 이만큼 안쪽
        private const float SpotHoldSec = 0.5f;     // 자리를 한 번 옮기면 이만큼은 그대로(왔다 갔다 하지 않게)
        private const float SlideRate = 12f;        // 옮긴 자리로 미끄러지는 빠르기(1초에 남은 거리가 e^-12 로 준다)
        private const float SlideMaxSpeed = 20f;    // 그래도 1초에 이만큼(유니티 단위)을 넘지 않는다
        private const float PopSec = 0.2f;
        private const float PopOvershoot = 1.7f;    // 튀어나올 때 제 크기를 살짝 지나쳤다 돌아오는 정도(0 = 지나치지 않음)
        private const float WavyWidthStep = 0.5f;   // 가시 · 구름 풍선의 넓이는 이 단위로 맞춘다(그림 수를 줄이게)
        private const float TextDrop = 0.06f;       // 글꼴이 줄 가운데보다 조금 위에 앉아 그만큼 내린다
        private const float FadeSec = 0.3f;
        private const float StackGap = 0.15f;       // 두 풍선이 겹치면 나중 풍선을 먼저 풍선 위로 이만큼 띄워 올린다 ⚑
        private const string SortingLayerName = "Character";
        private const int SortingOrder = 32020;     // 피해 숫자(32010)보다 위

        private static readonly Color TextColor = new Color(0.12f, 0.13f, 0.24f, 1f);
        private static readonly Color WhisperTextColor = new Color(0.36f, 0.38f, 0.5f, 1f);

        private sealed class Style
        {
            public float FontSize;
            public FontStyles FontStyle;
            public Color TextColor;
            public Vector2 Padding;       // 글 둘레 여백(외침 · 속말은 가시 · 물결까지 넣은 값)
            public float PopFrom;         // 튀어나올 때 처음 크기(1 = 그대로)
            public float Tilt;            // 풍선과 글을 기울이는 각도(도)
        }

        private static readonly Style NormalStyle = new Style
            { FontSize = 8f, FontStyle = FontStyles.Normal, TextColor = TextColor, Padding = new Vector2(0.4f, 0.16f), PopFrom = 0.6f };
        private static readonly Style ShoutStyle = new Style
            { FontSize = 8.5f, FontStyle = FontStyles.Bold, TextColor = TextColor, Padding = new Vector2(0.66f, 0.4f), PopFrom = 1.35f, Tilt = 3f };
        private static readonly Style WhisperStyle = new Style
            { FontSize = 7.2f, FontStyle = FontStyles.Normal, TextColor = WhisperTextColor, Padding = new Vector2(0.5f, 0.24f), PopFrom = 0.9f };

        private sealed class Bubble
        {
            public GameObject Root;
            public SpriteRenderer Body;
            public SpriteRenderer[] Dots;
            public TextMeshPro Text;
            public int UnitId = BattleUnit.NoId;
            public SpeechForm Form;
            public Vector2 BodySize;
            public float Age;
            public float Life;
            public int ShowOrder;      // 띄운 차례(작을수록 먼저) — 겹치면 나중 것이 비켜 선다
            public Vector2 Center;     // 마지막으로 놓은 자리(풍선 가운데)
            public Vector2 Offset;     // 기사 발에서 풍선 가운데까지(자리를 옮길 때 이것이 미끄러진다)
            public SpeechSpot? Spot;   // 지금 자리(막 띄웠으면 없음)
            public float SpotAge;
            public Vector2 Head;       // 기사 머리 바로 위 — 여기서 튀어나온다
        }

        private readonly List<Bubble> _bubbles = new List<Bubble>(PoolSize);
        private readonly List<Vector2> _otherFeet = new List<Vector2>();
        private readonly List<Rect> _bubbleRects = new List<Rect>(PoolSize);

        private IBattleManager _battleManager = null;
        private ReasonSpeechDirector _director = null;
        private int _ticksPerSecond = 60;
        private TMP_FontAsset _font = null;
        private GameObject _root = null;
        private int _lastTick = -1;
        private int _showCounter = 0;

        // 풍선 그림은 한 번 만들어 다음 전투도 이어 쓴다(장면이 바뀌어도 지워지지 않는 그림이라 전투마다 새로 만들면 쌓인다).
        private static Sprite _roundBody;
        private static readonly Dictionary<(SpeechForm, int), Sprite> _wavyBodies = new Dictionary<(SpeechForm, int), Sprite>();
        private static Sprite _dot;

        /// <summary>맞는 순간의 조용함(0 = 평소 · 1 = 맞는 순간). 클수록 말풍선이 투명하다.</summary>
        public float Hush { get; set; } = 0f;

        /// <param name="font">한글 글리프가 있는 글꼴. null 이면 TMP 기본 글꼴(한글이 네모로 보일 수 있음).</param>
        public void Initialize(IBattleManager battleManager, TMP_FontAsset font, int ticksPerSecond)
        {
            _battleManager = battleManager;
            _font = font;
            _ticksPerSecond = Mathf.Max(1, ticksPerSecond);
            _director = new ReasonSpeechDirector(_ticksPerSecond);

            if (_roundBody == null)
                _roundBody = SpeechBubbleSprites.CreateRoundBody();
            if (_dot == null)
                _dot = SpeechBubbleSprites.CreateDot();

            _root = new GameObject("BattleSpeechBubbles");
            for (int i = 0; i < PoolSize; i++)
                _bubbles.Add(CreateBubble());

            PrepareBodies(_bubbles[0]);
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
                bubble.SpotAge += deltaTime;
                if (bubble.Age >= bubble.Life || !Place(bubble))
                {
                    Hide(bubble);
                    continue;
                }

                float pop = Mathf.Clamp01(bubble.Age / PopSec) - 1f;
                float eased = 1f + (PopOvershoot + 1f) * pop * pop * pop + PopOvershoot * pop * pop;
                float scale = Mathf.LerpUnclamped(StyleOf(bubble.Form).PopFrom, 1f, eased);
                bubble.Root.transform.localScale = new Vector3(scale, scale, 1f);
                bubble.Root.transform.position = Vector2.LerpUnclamped(bubble.Head, bubble.Center, scale);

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
                    Speak(battleEvent, battleEvent.SourceId, unit => ReasonSpeechTable.TriggerOf((IntentReason)battleEvent.Value, unit.Disposition, JoinsTeammate(unit, battleEvent.TargetId)));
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

        // 유연형 방침의 기사가 고른 적을 동료도 이미 노리고 있는가.
        private bool JoinsTeammate(BattleUnit self, int targetId)
        {
            if (self.Policy != TeamPolicy.Flexible || targetId == BattleUnit.NoId)
                return false;

            for (int unitId = 0; _battleManager.TryGetUnit(unitId, out var unit); unitId++)
            {
                if (unit.Id != self.Id && unit.Team == self.Team && !unit.IsDown && unit.TargetId == targetId)
                    return true;
            }

            return false;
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

            bubble.UnitId = command.UnitId;
            bubble.ShowOrder = ++_showCounter;
            bubble.Age = 0f;
            bubble.Spot = null;
            bubble.Life = Mathf.Max(0.1f, (command.EndTick - _lastTick) / (float)_ticksPerSecond);
            Dress(bubble, command.Form, command.Text);

            bubble.Root.SetActive(true);
            if (!Place(bubble))
                Hide(bubble);
        }

        // 꼴과 글을 입힌다(글 크기에 맞춰 풍선 크기를 정한다).
        private void Dress(Bubble bubble, SpeechForm form, string line)
        {
            var style = StyleOf(form);
            bubble.Form = form;
            bubble.Text.fontSize = style.FontSize;
            bubble.Text.fontStyle = style.FontStyle;
            bubble.Text.color = style.TextColor;
            bubble.Text.SetText(line);

            bubble.BodySize = bubble.Text.GetPreferredValues(line) + style.Padding * 2f;
            if (form == SpeechForm.Normal)
            {
                bubble.Body.sprite = _roundBody;
            }
            else
            {
                int steps = Mathf.CeilToInt(bubble.BodySize.x / WavyWidthStep);
                bubble.BodySize.x = steps * WavyWidthStep;
                bubble.Body.sprite = GetWavyBody(form, steps, bubble.BodySize);
            }

            bubble.Body.size = bubble.BodySize + Vector2.one * (SpeechBubbleSprites.Margin * 2f);
            var tilt = Quaternion.Euler(0f, 0f, style.Tilt);
            bubble.Body.transform.localRotation = tilt;
            bubble.Text.transform.localRotation = tilt;
            bubble.Text.transform.localPosition = new Vector3(0f, -TextDrop, 0f);

            for (int i = 0; i < bubble.Dots.Length; i++)
                bubble.Dots[i].gameObject.SetActive(form == SpeechForm.Whisper);
        }

        // 가시 · 구름 풍선은 넓이마다 하나씩 만들어 돌려 쓴다.
        private Sprite GetWavyBody(SpeechForm form, int widthSteps, Vector2 size)
        {
            if (_wavyBodies.TryGetValue((form, widthSteps), out var body) && body != null)
                return body;

            body = form == SpeechForm.Shout ? SpeechBubbleSprites.CreateSpikyBody(size.x, size.y) : SpeechBubbleSprites.CreateCloudBody(size.x, size.y);
            _wavyBodies[(form, widthSteps)] = body;
            return body;
        }

        // 문구 표의 모든 말을 한 번씩 입혀 필요한 풍선 그림을 미리 만든다(전투 중 새로 만들지 않게).
        private void PrepareBodies(Bubble bubble)
        {
            foreach (BattleDisposition disposition in System.Enum.GetValues(typeof(BattleDisposition)))
            {
                foreach (SpeechTrigger trigger in System.Enum.GetValues(typeof(SpeechTrigger)))
                {
                    var form = ReasonSpeechTable.FormOf(trigger);
                    if (form == SpeechForm.Normal)
                        continue;

                    foreach (string line in ReasonSpeechTable.Lines(disposition, trigger))
                        Dress(bubble, form, line);
                }
            }
        }

        // 말한 기사의 머리 곁에 놓는다(기본 = 위 · 진영 쪽). 기사가 없으면 false.
        private bool Place(Bubble bubble)
        {
            if (!_battleManager.TryGetCharacter(bubble.UnitId, out Character character))
                return false;

            Vector3 feet = character.transform.position;
            float headY = character.TryGetVisualTop(out float topY) ? topY : feet.y + FallbackHeight;
            PlaceAt(bubble, feet, headY, character.BattleTeam == BattleTeam.Ally ? -1f : 1f);
            return true;
        }

        private void PlaceAt(Bubble bubble, Vector2 feet, float headY, float ownSide)
        {
            Vector2 size = bubble.BodySize;
            bool isWhisper = bubble.Form == SpeechForm.Whisper;
            float headGap = isWhisper ? DotsGap : HeadGap;
            bool isNew = !bubble.Spot.HasValue;
            if (isNew || bubble.SpotAge >= SpotHoldSec)
            {
                CollectObstacles(bubble);
                var spot = SpeechBubblePlacement.Choose(bubble.Spot, feet, headY, size, ownSide, headGap, isWhisper, _otherFeet, _bubbleRects, ReadableView());
                if (spot != bubble.Spot)
                {
                    bubble.Spot = spot;
                    bubble.SpotAge = 0f;
                }
            }

            Vector2 target = SpeechBubblePlacement.RectOf(bubble.Spot.Value, feet.x, headY, size, ownSide, headGap).center;
            target.y = LiftAboveEarlierBubbles(bubble, target.x, target.y);
            Vector2 left = target - feet - bubble.Offset;
            bubble.Offset += isNew ? left : Vector2.ClampMagnitude(left * (1f - Mathf.Exp(-SlideRate * Time.deltaTime)), SlideMaxSpeed * Time.deltaTime);
            bubble.Center = feet + bubble.Offset;
            bubble.Head = new Vector2(feet.x, headY + HeadPointGap);
            bubble.Root.transform.position = bubble.Center;
            float side = SpeechBubblePlacement.SideOf(bubble.Spot.Value, ownSide);

            // 속말의 동그라미: 풍선의 기사 쪽 아래에서 머리로 작아지며 이어진다(풍선 가운데 기준 지역 좌표).
            Vector2 from = new Vector2(-side * (size.x * 0.5f - Mathf.Min(DotsInset, size.x * 0.25f)), -size.y * 0.5f);
            for (int i = 0; i < bubble.Dots.Length; i++)
            {
                float t = (i + 0.6f) / bubble.Dots.Length;
                bubble.Dots[i].transform.localPosition = Vector2.Lerp(from, bubble.Head - bubble.Center, t);
                bubble.Dots[i].transform.localScale = Vector3.one * Mathf.Lerp(0.36f, 0.14f, t);
            }
        }

        // 가리면 안 되는 것: 말한 기사를 뺀 서 있는 기사들 · 먼저 뜬 말풍선.
        private void CollectObstacles(Bubble bubble)
        {
            _otherFeet.Clear();
            for (int unitId = 0; _battleManager.TryGetUnit(unitId, out var unit); unitId++)
            {
                if (unitId != bubble.UnitId && !unit.IsDown && _battleManager.TryGetCharacter(unitId, out var character))
                    _otherFeet.Add(character.transform.position);
            }

            _bubbleRects.Clear();
            for (int i = 0; i < _bubbles.Count; i++)
            {
                var other = _bubbles[i];
                if (other != bubble && other.Root != null && other.Root.activeSelf && other.ShowOrder < bubble.ShowOrder)
                    _bubbleRects.Add(new Rect(other.Center - other.BodySize * 0.5f, other.BodySize));
            }
        }

        // 글이 가려지지 않는 화면 네모(양옆 초상화 · 스킬 칸 띠를 뺀 카메라 네모). 카메라가 없으면 끝없는 네모.
        private static Rect ReadableView()
        {
            var camera = Camera.main;
            if (camera == null)
                return new Rect(-10000f, -10000f, 20000f, 20000f);

            float halfHeight = camera.orthographicSize;
            float sideWidth = halfHeight * 2f * Mathf.Max(camera.aspect * BattleCameraFraming.SideUiShare, BattleSkillHud.SideStripPerHeight)
                + halfHeight * 2f * camera.aspect * ScreenSafeArea.SideInsetShare;
            float halfWidth = halfHeight * camera.aspect - sideWidth;
            Vector2 center = camera.transform.position;
            return new Rect(center.x - halfWidth, center.y - halfHeight, halfWidth * 2f, halfHeight * 2f);
        }

        // 먼저 뜬 풍선과 겹치면 그 위로 올린다. 먼저 풍선의 자리는 지난 프레임 값이어도 된다.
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
            var white = new Color(1f, 1f, 1f, alpha);
            bubble.Body.color = white;
            for (int i = 0; i < bubble.Dots.Length; i++)
                bubble.Dots[i].color = white;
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

            var body = NewRenderer("Body", root.transform, _roundBody, SortingOrder);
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

            return new Bubble { Root = root, Body = body, Dots = dots, Text = text };
        }

        private static SpriteRenderer NewRenderer(string name, Transform parent, Sprite sprite, int order)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var renderer = go.AddComponent<SpriteRenderer>();
            renderer.sprite = sprite;
            renderer.sortingLayerName = SortingLayerName;
            renderer.sortingOrder = order;
            return renderer;
        }
    }
}

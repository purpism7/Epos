using System.Collections.Generic;
using UnityEngine;

using Battles.HitFeel;
using Battles.Simulation;
using Commons;
using Managers;

namespace Battles
{
    /// <summary>
    /// 궁극기 · 호응의 바닥 그림(표현 전용 — 시뮬을 읽기만 한다 · 시뮬 불변).
    /// - 예고: 내려찍기 · 광역 마법 = 조준점 둘레 원(차오르는 안쪽 원) · 관통 돌진 = 쓴 유닛에서 조준점까지의 띠(차오르는 띠). 우리 편 금색 · 적 붉은 주황(⚑).
    /// - 발동: 내려찍기 착지 · 광역 마법 = 퍼지는 고리 + 짧은 섬광.
    /// - 끊김: 예고가 사라진 자리(돌진은 쓴 유닛)에서 잿빛 고리가 오그라든다(타격감 7가지는 쓰지 않는다 — 궁극기 · 연계기 적중에만 🔵).
    /// - 호응: 두 기사 사이 금색 끈(스킬 · 연계 한 장 3절 «두 기사 사이 금색 끈») · 따라 찍기는 조준점에 작은 고리.
    /// - 아끼는 중(🔵 «둔다» · 자리 · 모양 ⚑): 액티브가 준비됐는데 궁극기 때문에 아끼는 우리 기사의 체력 막대 왼쪽 끝에 «준비됨» 구슬 하나가 숨쉰다.
    /// - 한 번 내려찍을 때 퍼지는 고리는 하나만: 넓히기 호응이면 같은 고리를 넓히고, 내려찍기에 따라 찍으면 작은 고리를 더 내지 않는다(⚑ 겹치면 누가 맞았는지 안 보인다).
    ///   타격감의 충격파가 나오면 그 하나만 남긴다(HideRings). 맞는 순간에는 다른 궁극기의 예고도 흐리게 한다(Hush).
    /// 금색은 호응 끈 한 곳만 쓴다(원리 3절 «금색 한 곳» — 우리 편 예고 · 퍼짐은 편 색).
    /// 예고의 차오름은 UltStart 를 받은 때부터 표현 시간으로 잰다(틱을 묻지 않는다).
    /// </summary>
    public sealed class BattleUltimateVisuals : Entity
    {
        // ── ⚑ 임시값 ──
        private const int MaxUnits = 64;
        private const int InitialEffects = 8;
        private const int TextureSize = 64;
        private const float RingThickness = 0.1f;            // 고리 굵기(반지름의 몫)
        private const float BurstSec = 0.45f;
        private const float FlashSec = 0.15f;
        private const float ComboLineSec = 0.9f;
        private const float ComboLineWidth = 0.35f;
        private const float FollowRingRadius = 1.6f;
        private const string GroundLayerName = "Field";
        private const string EffectLayerName = "Effect";
        private const int GroundSortingOrder = 32002;          // 캐릭터 아래 · 강공격 예고(32000 · 32001) 위
        private const int EffectSortingOrder = 120;            // 캐릭터 위(막기 고리 100 위)

        private static readonly Color AllyColor = new Color(0.3f, 0.6f, 1f, 1f);          // 초상화 덧층의 우리 편 색에 가깝게
        private static readonly Color ComboLineColor = new Color(1f, 0.82f, 0.25f, 1f);   // 호응 끈(스킬 · 연계 한 장 3절 «금색 끈»)
        private static readonly Color SavingColor = new Color(0.7f, 0.95f, 1f, 1f);
        private static readonly Color SavingRingColor = new Color(0.08f, 0.16f, 0.3f, 0.95f);
        private const float SavingSize = 0.5f;
        private const float SavingGap = 0.08f;              // 체력 막대 왼쪽 끝에서 띄우는 틈
        private const float SavingPulseHz = 1.6f;
        private const float SavingAppearSec = 0.2f;         // 이보다 짧게 스친 아낌은 띄우지 않는다
        private const float SavingHoldSec = 0.8f;           // 기본 공격에 잠깐 끊긴 아낌은 이만큼까지 이어 보인다
        private static readonly Color EnemyColor = new Color(1f, 0.38f, 0.18f, 1f);
        private static readonly Color BrokenColor = new Color(0.82f, 0.85f, 0.9f, 1f);
        private const float BrokenBodyRadius = 2f;
        private const float BrokenEndShare = 0.3f;           // 고리가 이 몫까지 오그라든다
        private static readonly Color WidenColor = new Color(0.55f, 0.95f, 1f, 1f);
        private const float TelegraphRingAlpha = 0.7f;
        private const float TelegraphFillAlpha = 0.18f;

        private enum EffectKind
        {
            Burst,
            Flash,
            Line,
        }

        private sealed class Effect
        {
            public GameObject GameObject;
            public SpriteRenderer Renderer;
            public EffectKind Kind;
            public float Age;
            public float Life;
            public float FromRadius;
            public float ToRadius;
            public int UnitA;
            public int UnitB;
            public Color Color;
            public bool InUse;
        }

        private sealed class Telegraph
        {
            public GameObject Root;
            public SpriteRenderer Ring;
            public SpriteRenderer Fill;
            public SpriteRenderer Band;
            public SpriteRenderer BandFill;
            public float StartTime;
            public float Duration;
        }

        private readonly List<Effect> _effects = new List<Effect>(InitialEffects);
        private readonly Telegraph[] _telegraphs = new Telegraph[MaxUnits];
        private readonly Effect[] _landingRings = new Effect[MaxUnits];   // [궁극기를 쓴 유닛] 마지막 착지의 고리
        private readonly int[] _landingTicks = new int[MaxUnits];
        private readonly SpriteRenderer[] _savingMarks = new SpriteRenderer[MaxUnits];
        private readonly SavingMarkState[] _savingStates = new SavingMarkState[MaxUnits];
        private readonly Transform[] _hpBars = new Transform[MaxUnits];
        private readonly float[] _hpBarLeft = new float[MaxUnits];   // 체력 막대 왼쪽 끝 - 막대 자리(x)

        private IBattleManager _battleManager = null;
        private int _ticksPerSecond = 60;
        private GameObject _root = null;
        private Sprite _ringSprite = null;
        private Sprite _discSprite = null;
        private Sprite _squareSprite = null;
        private int _groundLayerId = 0;
        private int _effectLayerId = 0;

        /// <summary>맞는 순간의 조용함(0 = 평소 · 1 = 맞는 순간). 예고 원 · 띠를 흐리게 한다.</summary>
        public float Hush { get; set; } = 0f;

        /// <summary>퍼지고 있는 고리를 모두 거둔다(더 큰 충격파 하나만 남길 때).</summary>
        public void HideRings()
        {
            for (int i = 0; i < _effects.Count; i++)
            {
                var effect = _effects[i];
                if (!effect.InUse || effect.Kind != EffectKind.Burst)
                    continue;

                effect.InUse = false;
                effect.GameObject.SetActive(false);
            }
        }

        public void Initialize(IBattleManager battleManager, int ticksPerSecond)
        {
            _battleManager = battleManager;
            _ticksPerSecond = Mathf.Max(1, ticksPerSecond);
            _groundLayerId = SortingLayer.NameToID(GroundLayerName);
            _effectLayerId = SortingLayer.NameToID(EffectLayerName);
            _ringSprite = CreateCircleSprite("UltRing", ring: true);
            _discSprite = CreateCircleSprite("UltDisc", ring: false);
            _squareSprite = CreateSquareSprite();

            _root = new GameObject("BattleUltimateVisuals");
            for (int i = 0; i < InitialEffects; i++)
                _effects.Add(CreateEffect());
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

        public override void ChainUpdate()
        {
            base.ChainUpdate();
            if (!IsActive || _battleManager == null || _root == null)
                return;

            PresentTelegraphs();
            PresentSaving();

            float deltaTime = Time.deltaTime;
            for (int i = 0; i < _effects.Count; i++)
            {
                var effect = _effects[i];
                if (effect.InUse)
                    Advance(effect, deltaTime);
            }
        }

        private void OnBattleEvent(BattleEvent battleEvent)
        {
            // 판이 끝난 뒤에도 틱은 돌아 예고하던 궁극기가 떨어진다 — 결과를 읽는 동안에는 그리지 않는다.
            if (!IsActive || _battleManager.Outcome != BattleOutcome.Ongoing)
                return;

            switch (battleEvent.Kind)
            {
                case BattleEventKind.UltStart:
                    if ((uint)battleEvent.SourceId < MaxUnits)
                    {
                        var telegraph = GetTelegraph(battleEvent.SourceId);
                        telegraph.StartTime = Time.time;
                        telegraph.Duration = Mathf.Max(0.01f, battleEvent.Value / (float)_ticksPerSecond);
                    }
                    return;

                case BattleEventKind.UltFire:
                    if (_battleManager.TryGetUnit(battleEvent.SourceId, out var caster) && caster.Ultimate.StrikesAroundAim)
                    {
                        Color color = TeamColor(caster.Team);
                        float radius = caster.Ultimate.Radius;
                        RememberLandingRing(battleEvent, SpawnBurst(battleEvent.Position, radius * 0.5f, radius * 1.1f, color));
                        SpawnFlash(battleEvent.Position, radius, color);
                    }
                    return;

                case BattleEventKind.UltBroken:
                    if (_battleManager.TryGetUnit(battleEvent.TargetId, out var broken))
                    {
                        bool isAround = broken.Ultimate.StrikesAroundAim;
                        float fromRadius = isAround ? broken.Ultimate.Radius : BrokenBodyRadius;
                        SpawnBurst(isAround ? broken.UltAim : battleEvent.Position, fromRadius, fromRadius * BrokenEndShare, BrokenColor);
                    }
                    return;

                case BattleEventKind.Combo:
                    SpawnLine(battleEvent.SourceId, battleEvent.TargetId);
                    if (battleEvent.Value == (int)ComboAction.Widen &&
                        _battleManager.TryGetUnit(battleEvent.TargetId, out var widened) && widened.Ultimate.StrikesAroundAim)
                    {
                        float radius = widened.Ultimate.Radius;
                        HideLandingRing(battleEvent);
                        RememberLandingRing(battleEvent, SpawnBurst(battleEvent.Position, radius, radius * 1.6f, WidenColor));
                    }
                    else if (battleEvent.Value == (int)ComboAction.Follow && !HasLandingRing(battleEvent))
                    {
                        SpawnBurst(battleEvent.Position, FollowRingRadius * 0.5f, FollowRingRadius * 1.6f, AllyColor);
                    }
                    return;
            }
        }

        // 궁극기를 쓴 유닛: UltFire 는 Source, 호응(Combo)은 Target.
        private static int CasterOf(BattleEvent battleEvent)
            => battleEvent.Kind == BattleEventKind.Combo ? battleEvent.TargetId : battleEvent.SourceId;

        private void RememberLandingRing(BattleEvent battleEvent, Effect ring)
        {
            int casterId = CasterOf(battleEvent);
            if ((uint)casterId >= MaxUnits)
                return;

            _landingRings[casterId] = ring;
            _landingTicks[casterId] = battleEvent.Tick;
        }

        // 호응은 궁극기와 같은 틱에 온다 → 같은 틱의 고리만 이번 착지의 것이다.
        private bool HasLandingRing(BattleEvent battleEvent)
        {
            int casterId = CasterOf(battleEvent);
            return (uint)casterId < MaxUnits && _landingRings[casterId] != null && _landingTicks[casterId] == battleEvent.Tick;
        }

        private void HideLandingRing(BattleEvent battleEvent)
        {
            if (!HasLandingRing(battleEvent))
                return;

            var ring = _landingRings[CasterOf(battleEvent)];
            ring.InUse = false;
            ring.GameObject.SetActive(false);
        }

        // 예고 중인 유닛마다 원 · 띠를 그린다(예고가 끝나거나 판이 끝나면 숨긴다).
        private void PresentTelegraphs()
        {
            bool isFighting = _battleManager.Outcome == BattleOutcome.Ongoing;
            float strength = HitFeelTuning.TelegraphStrength(Hush);
            for (int unitId = 0; unitId < MaxUnits; unitId++)
            {
                var telegraph = _telegraphs[unitId];
                bool known = _battleManager.TryGetUnit(unitId, out var unit) && unit != null;
                bool show = known && isFighting && unit.IsUltTelegraphing && !unit.IsDown;
                if (!show)
                {
                    if (telegraph != null && telegraph.Root.activeSelf)
                        telegraph.Root.SetActive(false);
                    if (!known)
                        break;
                    continue;
                }

                telegraph ??= GetTelegraph(unitId);
                if (!telegraph.Root.activeSelf)
                {
                    telegraph.Root.SetActive(true);
                    if (telegraph.Duration <= 0f)
                    {
                        telegraph.StartTime = Time.time;
                        telegraph.Duration = 1f;
                    }
                }

                float progress = Mathf.Clamp01((Time.time - telegraph.StartTime) / telegraph.Duration);
                Color color = TeamColor(unit.Team);
                var aim = new Vector3(unit.UltAim.x, unit.UltAim.y, 0f);
                bool isCharge = unit.Ultimate.Kind == UltimateKind.Charge;

                telegraph.Ring.gameObject.SetActive(!isCharge);
                telegraph.Fill.gameObject.SetActive(!isCharge);
                telegraph.Band.gameObject.SetActive(isCharge);
                telegraph.BandFill.gameObject.SetActive(isCharge);

                if (!isCharge)
                {
                    float diameter = unit.Ultimate.Radius * 2f;
                    telegraph.Ring.transform.position = aim;
                    telegraph.Ring.transform.localScale = new Vector3(diameter, diameter, 1f);
                    telegraph.Ring.color = WithAlpha(color, TelegraphRingAlpha * strength);
                    telegraph.Fill.transform.position = aim;
                    telegraph.Fill.transform.localScale = new Vector3(diameter * progress, diameter * progress, 1f);
                    telegraph.Fill.color = WithAlpha(color, (TelegraphFillAlpha + 0.15f * progress) * strength);
                    continue;
                }

                Vector2 from = unit.Position;
                Vector2 path = unit.UltAim - from;
                float length = path.magnitude;
                float width = unit.Ultimate.Radius * 2f;
                float angle = Mathf.Atan2(path.y, path.x) * Mathf.Rad2Deg;
                PlaceBand(telegraph.Band, from, path, length, width, angle);
                telegraph.Band.color = WithAlpha(color, TelegraphFillAlpha * strength);
                PlaceBand(telegraph.BandFill, from, path * progress, length * progress, width, angle);
                telegraph.BandFill.color = WithAlpha(color, (TelegraphFillAlpha + 0.25f) * strength);
            }
        }

        // 아끼는 중: 우리 편만(내 기사의 판단 — 1초 층을 늘리지 않게 ⚑). 체력 막대가 없으면 발 위 2칸.
        private void PresentSaving()
        {
            float pulse = 0.5f + 0.5f * Mathf.Sin(Time.time * SavingPulseHz * Mathf.PI * 2f);
            int now = _battleManager.CurrentTick;
            int appearTicks = Mathf.RoundToInt(SavingAppearSec * _ticksPerSecond);
            int holdTicks = Mathf.RoundToInt(SavingHoldSec * _ticksPerSecond);
            for (int unitId = 0; unitId < MaxUnits; unitId++)
            {
                var mark = _savingMarks[unitId];
                bool known = _battleManager.TryGetUnit(unitId, out var unit) && unit != null;
                bool show = known && unit.Team == BattleTeam.Ally && _savingStates[unitId].Advance(unit, now, appearTicks, holdTicks);
                if (!show)
                {
                    if (mark != null && mark.transform.parent.gameObject.activeSelf)
                        mark.transform.parent.gameObject.SetActive(false);
                    if (!known)
                        break;
                    continue;
                }

                if (mark == null)
                {
                    // 바탕(어두운 원) 위에 밝은 구슬 — 붐비는 자리에서도 보이게.
                    var back = AddRenderer(_root.transform, "UltSaving", _discSprite, _effectLayerId, EffectSortingOrder + 1);
                    back.transform.localScale = new Vector3(SavingSize, SavingSize, 1f);
                    back.color = SavingRingColor;
                    var ring = AddRenderer(back.transform, "Ring", _ringSprite, _effectLayerId, EffectSortingOrder + 2);
                    ring.color = SavingColor;
                    mark = AddRenderer(back.transform, "Core", _discSprite, _effectLayerId, EffectSortingOrder + 3);
                    mark.transform.localScale = new Vector3(0.6f, 0.6f, 1f);
                    _savingMarks[unitId] = mark;
                }

                if (_hpBars[unitId] == null && _battleManager.TryGetCharacter(unitId, out var character) && character != null)
                {
                    _hpBars[unitId] = character.transform.Find("HpBar");
                    var barRenderer = _hpBars[unitId] != null ? _hpBars[unitId].GetComponentInChildren<SpriteRenderer>(true) : null;
                    _hpBarLeft[unitId] = barRenderer != null ? barRenderer.bounds.min.x - _hpBars[unitId].position.x : -0.6f;
                }

                var hpBar = _hpBars[unitId];
                Vector3 position = hpBar != null && hpBar.gameObject.activeInHierarchy
                    ? hpBar.position + new Vector3(_hpBarLeft[unitId] - SavingGap - SavingSize * 0.5f, 0f, 0f)
                    : new Vector3(unit.Position.x, unit.Position.y + 2f, 0f);
                var root = mark.transform.parent;
                root.position = position;
                mark.color = WithAlpha(SavingColor, 0.45f + 0.55f * pulse);
                if (!root.gameObject.activeSelf)
                    root.gameObject.SetActive(true);
            }
        }

        private static void PlaceBand(SpriteRenderer band, Vector2 from, Vector2 path, float length, float width, float angle)
        {
            Vector2 middle = from + path * 0.5f;
            band.transform.position = new Vector3(middle.x, middle.y, 0f);
            band.transform.rotation = Quaternion.Euler(0f, 0f, angle);
            band.transform.localScale = new Vector3(Mathf.Max(0.001f, length), width, 1f);
        }

        private void Advance(Effect effect, float deltaTime)
        {
            effect.Age += deltaTime;
            float t = effect.Age / effect.Life;
            if (t >= 1f)
            {
                effect.InUse = false;
                effect.GameObject.SetActive(false);
                return;
            }

            switch (effect.Kind)
            {
                case EffectKind.Burst:
                {
                    float eased = 1f - (1f - t) * (1f - t);
                    float diameter = Mathf.Lerp(effect.FromRadius, effect.ToRadius, eased) * 2f;
                    effect.GameObject.transform.localScale = new Vector3(diameter, diameter, 1f);
                    effect.Renderer.color = WithAlpha(effect.Color, 1f - t);
                    break;
                }

                case EffectKind.Flash:
                    effect.Renderer.color = WithAlpha(effect.Color, 0.55f * (1f - t));
                    break;

                case EffectKind.Line:
                {
                    if (!TryGetPosition(effect.UnitA, out Vector2 a) || !TryGetPosition(effect.UnitB, out Vector2 b))
                    {
                        effect.InUse = false;
                        effect.GameObject.SetActive(false);
                        return;
                    }

                    // 몸 가운데쯤(발에서 조금 위)을 잇는다.
                    a.y += 1f;
                    b.y += 1f;
                    Vector2 path = b - a;
                    float angle = Mathf.Atan2(path.y, path.x) * Mathf.Rad2Deg;
                    PlaceBand(effect.Renderer, a, path, path.magnitude, ComboLineWidth, angle);
                    effect.Renderer.color = WithAlpha(effect.Color, t < 0.7f ? 0.9f : 0.9f * (1f - t) / 0.3f);
                    break;
                }
            }
        }

        private bool TryGetPosition(int unitId, out Vector2 position)
        {
            if (_battleManager.TryGetUnit(unitId, out var unit) && unit != null)
            {
                position = unit.Position;
                return true;
            }

            position = Vector2.zero;
            return false;
        }

        private Effect SpawnBurst(Vector2 center, float fromRadius, float toRadius, Color color)
        {
            var effect = Rent(EffectKind.Burst, _ringSprite, _effectLayerId, EffectSortingOrder, BurstSec, color);
            effect.FromRadius = fromRadius;
            effect.ToRadius = toRadius;
            effect.GameObject.transform.position = new Vector3(center.x, center.y, 0f);
            effect.GameObject.transform.rotation = Quaternion.identity;
            effect.GameObject.transform.localScale = new Vector3(fromRadius * 2f, fromRadius * 2f, 1f);
            effect.GameObject.SetActive(true);
            return effect;
        }

        private void SpawnFlash(Vector2 center, float radius, Color color)
        {
            var effect = Rent(EffectKind.Flash, _discSprite, _groundLayerId, GroundSortingOrder + 1, FlashSec, color);
            effect.GameObject.transform.position = new Vector3(center.x, center.y, 0f);
            effect.GameObject.transform.rotation = Quaternion.identity;
            effect.GameObject.transform.localScale = new Vector3(radius * 2f, radius * 2f, 1f);
            effect.GameObject.SetActive(true);
        }

        private void SpawnLine(int unitA, int unitB)
        {
            var effect = Rent(EffectKind.Line, _squareSprite, _effectLayerId, EffectSortingOrder - 1, ComboLineSec, ComboLineColor);
            effect.UnitA = unitA;
            effect.UnitB = unitB;
            effect.GameObject.SetActive(true);
            Advance(effect, 0f);
        }

        private Effect Rent(EffectKind kind, Sprite sprite, int layerId, int sortingOrder, float life, Color color)
        {
            Effect effect = null;
            for (int i = 0; i < _effects.Count; i++)
            {
                if (!_effects[i].InUse)
                {
                    effect = _effects[i];
                    break;
                }
            }

            if (effect == null)
            {
                effect = CreateEffect();
                _effects.Add(effect);
            }

            effect.InUse = true;
            effect.Kind = kind;
            effect.Age = 0f;
            effect.Life = life;
            effect.Color = color;
            effect.Renderer.sprite = sprite;
            effect.Renderer.sortingLayerID = layerId;
            effect.Renderer.sortingOrder = sortingOrder;
            effect.Renderer.color = color;
            return effect;
        }

        private Effect CreateEffect()
        {
            var gameObject = new GameObject("UltEffect");
            gameObject.transform.SetParent(_root.transform, false);
            gameObject.SetActive(false);
            return new Effect { GameObject = gameObject, Renderer = gameObject.AddComponent<SpriteRenderer>() };
        }

        private Telegraph GetTelegraph(int unitId)
        {
            var telegraph = _telegraphs[unitId];
            if (telegraph != null)
                return telegraph;

            var root = new GameObject("UltTelegraph");
            root.transform.SetParent(_root.transform, false);
            root.SetActive(false);
            telegraph = new Telegraph
            {
                Root = root,
                Ring = AddRenderer(root.transform, "Ring", _ringSprite, _effectLayerId, EffectSortingOrder - 2),
                Fill = AddRenderer(root.transform, "Fill", _discSprite, _groundLayerId, GroundSortingOrder),
                Band = AddRenderer(root.transform, "Band", _squareSprite, _groundLayerId, GroundSortingOrder),
                BandFill = AddRenderer(root.transform, "BandFill", _squareSprite, _groundLayerId, GroundSortingOrder + 1),
            };
            _telegraphs[unitId] = telegraph;
            return telegraph;
        }

        private static SpriteRenderer AddRenderer(Transform parent, string name, Sprite sprite, int layerId, int sortingOrder)
        {
            var child = new GameObject(name);
            child.transform.SetParent(parent, false);
            var renderer = child.AddComponent<SpriteRenderer>();
            renderer.sprite = sprite;
            renderer.sortingLayerID = layerId;
            renderer.sortingOrder = sortingOrder;
            return renderer;
        }

        private static Color TeamColor(BattleTeam team) => team == BattleTeam.Ally ? AllyColor : EnemyColor;

        private static Color WithAlpha(Color color, float alpha) => new Color(color.r, color.g, color.b, Mathf.Clamp01(alpha));

        // 지름 1 월드 단위의 원(고리 또는 부드러운 가장자리의 원판).
        internal static Sprite CreateCircleSprite(string name, bool ring)
        {
            var texture = new Texture2D(TextureSize, TextureSize, TextureFormat.RGBA32, false)
            {
                wrapMode = TextureWrapMode.Clamp,
                filterMode = FilterMode.Bilinear,
                name = name,
            };

            var pixels = new Color32[TextureSize * TextureSize];
            float half = TextureSize * 0.5f;
            float edge = 1.5f / half;
            for (int y = 0; y < TextureSize; y++)
            {
                for (int x = 0; x < TextureSize; x++)
                {
                    float distance = Mathf.Sqrt((x + 0.5f - half) * (x + 0.5f - half) + (y + 0.5f - half) * (y + 0.5f - half)) / half;
                    float alpha = ring
                        ? Mathf.Clamp01((1f - distance) / edge) * Mathf.Clamp01((distance - (1f - RingThickness)) / edge)
                        : Mathf.Clamp01((1f - distance) / (edge * 4f));
                    pixels[y * TextureSize + x] = new Color32(255, 255, 255, (byte)Mathf.RoundToInt(alpha * 255f));
                }
            }

            texture.SetPixels32(pixels);
            texture.Apply(false, true);
            return Sprite.Create(texture, new Rect(0, 0, TextureSize, TextureSize), new Vector2(0.5f, 0.5f), TextureSize);
        }

        // 1 × 1 월드 단위의 흰 네모(띠 · 끈).
        internal static Sprite CreateSquareSprite()
        {
            const int size = 4;
            var texture = new Texture2D(size, size, TextureFormat.RGBA32, false)
            {
                wrapMode = TextureWrapMode.Clamp,
                filterMode = FilterMode.Bilinear,
                name = "UltSquare",
            };

            var pixels = new Color32[size * size];
            for (int i = 0; i < pixels.Length; i++)
                pixels[i] = new Color32(255, 255, 255, 255);
            texture.SetPixels32(pixels);
            texture.Apply(false, true);
            return Sprite.Create(texture, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f), size);
        }
    }
}

using UnityEngine;

using Battles.HitFeel;
using Battles.Simulation;
using Characters;

namespace Battles
{
    /// <summary>
    /// 강공격 · 막기 · 대시의 가장 싼 표현(표현 전용 — 시뮬을 읽기만 한다 · 결정론 규약 1-1). BattleUnitPresenter 가 틱마다(ObserveTick) · 프레임마다(Present) 부른다.
    /// - 강공격 예고: 공격자 발밑에 닿는 거리만 한 붉은 원 + 맞는 때로 차오르는 안쪽 원(바닥 층).
    ///   원거리(사거리 RangedMinRange 이상)는 닿는 거리 원이 화면을 다 덮으므로 노린 표적의 발밑에 작은 원으로 그린다(⚑ 2026-12-19 «표적 발밑에 작게»).
    /// - 막기: 막는 동안 몸을 감싸는 굵은 하늘색 고리 + 옅은 하늘색 막(이펙트 층 — 은빛 갑옷 위에서도 보이게). 막는 모션 · 이펙트는 아트가 정할 자리(🔵 판 K «나중에 막기 이펙트와 막는 모션»).
    /// - 대시: 대시 동안 몸에 붙어 움직이는 가속선 셋(🔵 3-38 «가속선은 유닛 몸 위에») + 출발 자리의 작은 먼지(🔵 3-38 «약한 바닥 차기»).
    ///   먼지는 이펙트 층(캐릭터 위)에 그린다 — 바닥 층이면 출발 자리에 선 캐릭터의 발에 가려 보이지 않는다.
    ///   가속선의 길이는 대시 거리를 따라간다(⚑ 3-32 팀장 읽기 «민첩이 더 멀리»가 눈에 보이게). 세로로 달릴 때는 선 묶음을 몸 높이 안으로 옮겨 담는다
    ///   (길이 · 방향은 그대로 — 몸이 아주 작을 때만 세로를 줄이고, 줄이는 비율은 민첩과 상관없이 같다).
    ///   출발 자리 · 달린 쪽은 틱마다 읽는다(한 프레임에 틱이 여럿 돌아도 어긋나지 않게 · 프레임 사이에 끝난 대시도 한 번은 보인다).
    /// 오브젝트는 처음에 만들어 두고 켜고 끄기만 한다(전투 중 새로 만들지 않음 — 결정론 규약 3-2).
    /// </summary>
    public sealed class BattleDefenseVisuals
    {
        // ── ⚑ 임시값(카메라 정사영 크기 20 에서 읽히는 정도) ──
        private const int CircleTextureSize = 128;
        private const float RingThicknessRatio = 0.06f;      // 고리 굵기 = 반지름의 이만큼
        private const float BlockRingRadius = 1.6f;           // 몸 전체를 감싸게(몸 가운데 기준)
        private const float BlockRingThicknessRatio = 0.15f;  // 막기 고리는 예고 원보다 굵게(작은 화면에서 1~2픽셀로 묻히지 않게)
        private const float DashLineLength = 1.4f;
        private const float DashLineWidth = 0.08f;
        private const float DashLineGap = 0.35f;              // 가속선 셋의 위아래 간격
        private const float DashLineBodyGap = 0.2f;           // 가운데 줄의 앞 끝과 몸 가운데 사이
        private const float ReferenceDashDistance = 1.5f;     // 이 대시 거리에서 가속선이 DashLineLength(기본 대시 거리 ⚑ 1.5 와 같게)
        private const float MinDashLineRatio = 0.5f;
        private const float MaxDashLineRatio = 1.5f;          // 기본 규칙에서 민첩 20 = 1.3 · 민첩 1 = 0.73
        private const float DashLineVerticalRatio = 0.7f;     // 몸 가운데에서 위아래로 몸 절반 높이의 이만큼까지만(발밑 · HP 바에 닿지 않게)
        private const float MinDashLineVertical = 0.3f;
        private const float DustSec = 0.4f;                   // 먼지가 퍼지며 사라지는 시간
        private const float DustStartDiameter = 0.5f;
        private const float DustEndDiameter = 1.2f;
        private const float DustBackOffset = 0.3f;            // 먼지 셋이 출발 자리에서 달리는 반대쪽으로
        private const float DustSpread = 0.45f;               // 먼지 셋의 옆 간격
        private const float DustRise = 0.3f;                  // 차 올린 먼지가 사라지며 이만큼 떠오른다
        private const float FallbackBodyHeight = 1.5f;        // 그림 높이를 못 읽으면 발에서 이만큼 위를 몸 가운데로
        private const float RangedMinRange = 5f;              // 이 사거리 이상이면 원거리(탄 그림 · 거리 두기와 같은 문턱)
        private const float TargetMarkRadius = 1.4f;          // 원거리 예고: 표적 발밑 원의 반지름(몸 반경 1 둘레 ⚑)
        private const float MinMoveSqr = 0.000001f;
        private const float MinScale = 0.0001f;

        // 바닥 층(Field)에서는 맵 위 · 캐릭터 아래, 이펙트 층(Effect)에서는 캐릭터 위.
        private const string GroundLayerName = "Field";
        private const string EffectLayerName = "Effect";
        private const int GroundSortingOrder = 32000;
        private const int EffectSortingOrder = 100;

        private static readonly Color TelegraphRingColor = new Color(1f, 0.2f, 0.15f, 0.45f);   // ⚑ 0.85 → 0.45(«너무 진하다» — 셋이 다 강공격을 하니 자주 · 겹쳐 뜬다)
        private static readonly Color TelegraphFillColor = new Color(1f, 0.2f, 0.15f, 0.12f);   // ⚑ 0.28 → 0.12
        private static readonly Color BlockRingColor = new Color(0.45f, 0.85f, 1f, 0.95f);
        private static readonly Color BlockFillColor = new Color(0.45f, 0.85f, 1f, 0.22f);
        private static readonly Color DashLineColor = new Color(1f, 1f, 1f, 0.85f);
        private static readonly Color DustColor = new Color(0.95f, 0.92f, 0.82f, 0.55f);  // 약하게(🔵 3-38 «바닥 차기는 너무 과하다») · 풀밭 위에서 보이게 밝게

        private static Sprite _discSprite = null;
        private static Sprite _ringSprite = null;
        private static Sprite _blockRingSprite = null;
        private static Sprite _lineSprite = null;

        private readonly Character _character = null;
        private readonly Transform _characterTransform = null;
        private readonly GameObject _root = null;
        private readonly Transform _telegraphRing = null;
        private readonly SpriteRenderer _telegraphRingRenderer = null;
        private readonly int _groundLayerId = 0;
        private readonly int _effectLayerId = 0;
        private readonly Transform _telegraphFill = null;
        private readonly SpriteRenderer _telegraphFillRenderer = null;
        private readonly Transform _blockRing = null;
        private readonly Transform _blockFill = null;
        private readonly Transform[] _dashLines = new Transform[3];
        private readonly Transform[] _dustPuffs = new Transform[3];
        private readonly SpriteRenderer[] _dustRenderers = new SpriteRenderer[3];
        private readonly int _ticksPerSecond = 1;

        private const int NoDust = -1;

        // 틱 단위로 읽은 것: 지난 틱의 자리 · 지난 틱에 대시 중이었나 · 이번 대시의 달린 쪽 · 지난 Present 뒤로 대시가 시작됐나.
        private Vector2 _tickPosition = Vector2.zero;
        private bool _hasTickPosition = false;
        private bool _wasDashingTick = false;
        private Vector2 _dashDirection = Vector2.zero;
        private bool _dashStartedSincePresent = false;

        // 먼지: 대시를 시작한 뒤 지난 틱 수(없으면 NoDust) · 출발 자리(월드 — 캐릭터가 움직여도 그 자리에 남는다) · 달린 쪽.
        private int _dustTicks = NoDust;
        private Vector2 _dustOrigin = Vector2.zero;
        private Vector2 _dustDirection = Vector2.zero;

        /// <param name="ticksPerSecond">시뮬의 1초 틱 수(먼지가 사라지는 시간을 틱으로 잰다).</param>
        public BattleDefenseVisuals(Character character, int ticksPerSecond)
        {
            _character = character;
            _ticksPerSecond = Mathf.Max(1, ticksPerSecond);
            _characterTransform = character != null ? character.Transform : null;
            if (_characterTransform == null)
                return;

            _root = new GameObject("DefenseVisuals");
            var root = _root.transform;
            root.SetParent(_characterTransform, false);
            root.localScale = InverseScale(_characterTransform.lossyScale);   // 캐릭터 크기와 상관없이 월드 크기로.

            int groundLayer = LayerOrDefault(GroundLayerName);
            int effectLayer = LayerOrDefault(EffectLayerName);
            _groundLayerId = groundLayer;
            _effectLayerId = effectLayer;

            _telegraphFill = CreateSprite("TelegraphFill", root, GetDiscSprite(), TelegraphFillColor, groundLayer, GroundSortingOrder);
            _telegraphRing = CreateSprite("TelegraphRing", root, GetRingSprite(), TelegraphRingColor, groundLayer, GroundSortingOrder + 1);
            _telegraphRingRenderer = _telegraphRing.GetComponent<SpriteRenderer>();
            _telegraphFillRenderer = _telegraphFill.GetComponent<SpriteRenderer>();
            _blockFill = CreateSprite("BlockFill", root, GetDiscSprite(), BlockFillColor, effectLayer, EffectSortingOrder - 1);
            _blockFill.localScale = new Vector3(BlockRingRadius * 2f, BlockRingRadius * 2f, 1f);
            _blockRing = CreateSprite("BlockRing", root, GetBlockRingSprite(), BlockRingColor, effectLayer, EffectSortingOrder);
            _blockRing.localScale = new Vector3(BlockRingRadius * 2f, BlockRingRadius * 2f, 1f);

            for (int i = 0; i < _dashLines.Length; i++)
                _dashLines[i] = CreateSprite("DashLine", root, GetLineSprite(), DashLineColor, effectLayer, EffectSortingOrder + 1);

            for (int i = 0; i < _dustPuffs.Length; i++)
            {
                _dustPuffs[i] = CreateSprite("DashDust", root, GetDiscSprite(), DustColor, effectLayer, EffectSortingOrder - 2);
                _dustRenderers[i] = _dustPuffs[i].GetComponent<SpriteRenderer>();
            }

            HideAll();
        }

        /// <summary>다시 하기(새 판): 모두 숨기고 지난 자리를 잊는다.</summary>
        public void Reset()
        {
            _hasTickPosition = false;
            _wasDashingTick = false;
            _dashDirection = Vector2.zero;
            _dashStartedSincePresent = false;
            HideAll();
        }

        /// <summary>
        /// 시뮬 틱이 하나 끝날 때마다 부른다(그림은 바꾸지 않는다). 대시의 출발 자리 · 달린 쪽 · 먼지의 나이를 틱 단위로 센다
        /// — 한 프레임에 틱이 여럿 돌면 프레임 단위로는 대시 앞의 걸음이 섞이거나 짧은 대시를 통째로 놓친다.
        /// </summary>
        public void ObserveTick(BattleUnit unit)
        {
            if (unit == null)
                return;

            Vector2 position = unit.Position;
            Vector2 moved = _hasTickPosition ? position - _tickPosition : Vector2.zero;
            bool isDashing = unit.Activity == BattleUnitActivity.Dashing;

            if (_dustTicks != NoDust)
                _dustTicks++;

            if (isDashing)
            {
                if (!_wasDashingTick)
                {
                    // 대시 첫 틱(이 틱부터 대시 걸음으로 움직인다): 이 틱 앞의 자리가 출발 자리.
                    _dashDirection = Vector2.zero;
                    _dustTicks = 0;
                    _dustOrigin = _hasTickPosition ? _tickPosition : position;
                    _dustDirection = Vector2.zero;
                    _dashStartedSincePresent = true;
                }

                if (moved.sqrMagnitude > MinMoveSqr)
                {
                    _dashDirection = moved.normalized;
                    if (_dustDirection.sqrMagnitude <= 0f)
                        _dustDirection = _dashDirection;
                }
            }

            _tickPosition = position;
            _hasTickPosition = true;
            _wasDashingTick = isDashing;
        }

        /// <summary>프레임마다(위치를 옮긴 뒤) 부른다. currentTick = 시뮬의 마지막 틱 · target = 지금 표적(원거리 강공격 예고 자리 — 없으면 null).</summary>
        public void Present(BattleUnit unit, int currentTick, BattleUnit target = null, float hush = 0f)
        {
            if (unit == null || _root == null)
                return;

            if (unit.IsDown)
            {
                _dashStartedSincePresent = false;
                HideAll();
                return;
            }

            PresentDust();
            PresentTelegraph(unit, currentTick, target, HitFeelTuning.TelegraphStrength(hush));
            bool isBlocking = unit.Activity == BattleUnitActivity.Blocking;
            SetActive(_blockRing, isBlocking);
            SetActive(_blockFill, isBlocking);
            if (isBlocking)
            {
                var center = new Vector3(0f, BodyCenterOffset(), 0f);
                _blockRing.localPosition = center;
                _blockFill.localPosition = center;
            }

            PresentDash(unit);
            _dashStartedSincePresent = false;
        }

        // 강공격 준비 중이면 닿는 거리 원 + 맞는 때로 차오르는 안쪽 원. 맞으면(또는 끊기면) 사라진다.
        // 원거리는 노린 표적 발밑에 작은 원(표적 자리는 틱마다 시뮬 자리 = 그 캐릭터의 그림 자리). 표적을 못 읽으면 예전처럼 공격자 발밑.
        // strength = 진하기 몫(궁극기 · 연계기가 맞는 순간에는 흐리게).
        private void PresentTelegraph(BattleUnit unit, int currentTick, BattleUnit target, float strength)
        {
            int hitTick = unit.HeavyHitTick;
            bool show = hitTick != BattleUnit.NoTick;
            SetActive(_telegraphRing, show);
            SetActive(_telegraphFill, show);
            if (!show)
                return;

            float progress = Mathf.Clamp01(1f - (float)(hitTick - currentTick) / Mathf.Max(1, unit.HeavyHitTicks));
            float diameter;
            bool atTarget = unit.AttackRange >= RangedMinRange && target != null;
            // 작은 표적 원은 막기 고리만큼 굵게(반지름 비례 굵기라 작으면 2~3픽셀로 묻힌다).
            var ringSprite = atTarget ? GetBlockRingSprite() : GetRingSprite();
            if (_telegraphRingRenderer != null && _telegraphRingRenderer.sprite != ringSprite)
                _telegraphRingRenderer.sprite = ringSprite;

            // 표적 원은 고리만 캐릭터 위 층에(앞에 선 기사 · 표적 몸에 가려 안 보이던 것 — 12-19). 안쪽 채움은 바닥 그대로(몸을 물들이지 않게).
            int ringLayer = atTarget ? _effectLayerId : _groundLayerId;
            if (_telegraphRingRenderer != null && _telegraphRingRenderer.sortingLayerID != ringLayer)
            {
                _telegraphRingRenderer.sortingLayerID = ringLayer;
                _telegraphRingRenderer.sortingOrder = atTarget ? EffectSortingOrder - 3 : GroundSortingOrder + 1;
            }

            if (atTarget)
            {
                diameter = TargetMarkRadius * 2f;
                float z = _root.transform.position.z;
                var feet = new Vector3(target.Position.x, target.Position.y, z);
                _telegraphRing.position = feet;
                _telegraphFill.position = feet;
            }
            else
            {
                diameter = unit.HeavyReach * 2f;
                _telegraphRing.localPosition = Vector3.zero;
                _telegraphFill.localPosition = Vector3.zero;
            }

            SetStrength(_telegraphRingRenderer, TelegraphRingColor, strength);
            SetStrength(_telegraphFillRenderer, TelegraphFillColor, strength);
            _telegraphRing.localScale = new Vector3(diameter, diameter, 1f);
            _telegraphFill.localScale = new Vector3(diameter * progress, diameter * progress, 1f);
        }

        // 대시 중이면 달린 쪽의 반대로 몸에 붙은 가속선 셋. 지난 Present 뒤로 시작해 벌써 끝난 대시도 이번 한 프레임은 보인다.
        // 길이는 대시 거리를 따라간다. 세로로 달리면 선이 몸 위아래로 나가므로 묶음을 몸 높이 안으로 옮긴다(길이 · 방향은 그대로).
        private void PresentDash(BattleUnit unit)
        {
            bool show = (unit.Activity == BattleUnitActivity.Dashing || _dashStartedSincePresent) && _dashDirection.sqrMagnitude > 0f;
            for (int i = 0; i < _dashLines.Length; i++)
                SetActive(_dashLines[i], show);
            if (!show)
                return;

            float center = BodyCenterOffset();
            float ratio = Mathf.Clamp(unit.DashDistance / ReferenceDashDistance, MinDashLineRatio, MaxDashLineRatio);
            Vector2 side = new Vector2(-_dashDirection.y, _dashDirection.x);

            // 몸 가운데를 0 으로 한 세로 한계(발밑 · 머리 위로 나가지 않게).
            float verticalLimit = Mathf.Max(MinDashLineVertical, center * DashLineVerticalRatio);

            // 몸이 아주 작아 가장 긴 묶음(MaxDashLineRatio)도 한계 안에 못 담기면 세로를 줄인다.
            // 이 비율은 방향 · 몸 높이로만 정해 모든 민첩에 같게 건다(민첩마다 따로 줄이면 «민첩이 더 멀리»의 길이 차가 사라진다).
            GetDashBundleSpan(DashLineLength * MaxDashLineRatio, side, out float maxTop, out float maxBottom);
            float maxSpan = maxTop - maxBottom;
            float squash = maxSpan > verticalLimit * 2f ? verticalLimit * 2f / maxSpan : 1f;

            // 이 유닛의 묶음을 한계 안으로 옮긴다(넘친 만큼만 위 · 아래로).
            float mainLength = DashLineLength * ratio;
            GetDashBundleSpan(mainLength, side, out float top, out float bottom);
            top *= squash;
            bottom *= squash;
            float shift = 0f;
            if (top > verticalLimit)
                shift = verticalLimit - top;
            else if (bottom < -verticalLimit)
                shift = -verticalLimit - bottom;

            for (int i = 0; i < _dashLines.Length; i++)
            {
                GetDashLine(i, mainLength, side, out Vector2 middle, out Vector2 half);
                middle.y = middle.y * squash + shift;
                half.y *= squash;

                var line = _dashLines[i];
                line.localPosition = new Vector3(middle.x, center + middle.y, 0f);
                line.localRotation = Quaternion.Euler(0f, 0f, Mathf.Atan2(half.y, half.x) * Mathf.Rad2Deg);
                line.localScale = new Vector3(Mathf.Max(MinScale, half.magnitude * 2f), DashLineWidth, 1f);
            }
        }

        // 가속선 i 의 가운데(몸 가운데 기준)와 반 길이 벡터. 가운데 줄이 가장 길고, 앞 끝이 몸 가운데에서 DashLineBodyGap 뒤에 온다.
        private void GetDashLine(int index, float mainLength, Vector2 side, out Vector2 middle, out Vector2 half)
        {
            float length = mainLength * (index == 1 ? 1f : 0.7f);
            Vector2 back = -_dashDirection * (mainLength * 0.5f + DashLineBodyGap);
            middle = back + side * ((index - 1) * DashLineGap);
            half = _dashDirection * (length * 0.5f);
        }

        // 가속선 셋의 세로 범위(몸 가운데 기준 · 줄이기 전).
        private void GetDashBundleSpan(float mainLength, Vector2 side, out float top, out float bottom)
        {
            top = float.MinValue;
            bottom = float.MaxValue;
            for (int i = 0; i < _dashLines.Length; i++)
            {
                GetDashLine(i, mainLength, side, out Vector2 middle, out Vector2 half);
                float reach = Mathf.Abs(half.y);
                top = Mathf.Max(top, middle.y + reach);
                bottom = Mathf.Min(bottom, middle.y - reach);
            }
        }

        // 먼지: DustSec 동안 커지며 흐려진다. 자리는 출발 자리에 머문다(캐릭터를 따라가지 않는다). 나이는 ObserveTick 이 틱으로 센다.
        // 달린 쪽을 아직 모르면(움직임 없음) 옆으로만 벌린다.
        private void PresentDust()
        {
            if (_dustTicks == NoDust)
                return;

            float age = (float)_dustTicks / _ticksPerSecond;
            if (age >= DustSec)
            {
                _dustTicks = NoDust;
                HideDust();
                return;
            }

            float progress = age / DustSec;
            Vector2 side = _dustDirection.sqrMagnitude > 0f ? new Vector2(-_dustDirection.y, _dustDirection.x) : Vector2.right;
            Vector2 back = -_dustDirection * DustBackOffset;
            float z = _root.transform.position.z;
            for (int i = 0; i < _dustPuffs.Length; i++)
            {
                var puff = _dustPuffs[i];
                SetActive(puff, true);

                // 가운데 먼지가 가장 크고, 양옆은 퍼지며 조금 벌어진다.
                float spread = DustSpread * (0.6f + 0.4f * progress);
                Vector2 at = _dustOrigin + back + side * ((i - 1) * spread) + Vector2.up * (DustRise * progress);
                float diameter = Mathf.Lerp(DustStartDiameter, DustEndDiameter, progress) * (i == 1 ? 1f : 0.7f);
                puff.position = new Vector3(at.x, at.y, z);
                puff.localScale = new Vector3(diameter, diameter, 1f);

                var color = DustColor;
                color.a *= 1f - progress;
                _dustRenderers[i].color = color;
            }
        }

        private void HideDust()
        {
            for (int i = 0; i < _dustPuffs.Length; i++)
                SetActive(_dustPuffs[i], false);
        }

        // 발(시뮬 자리) → 몸 가운데까지의 높이(월드 단위).
        private float BodyCenterOffset()
        {
            if (_character != null && _character.TryGetVisualTop(out float topY))
                return Mathf.Max(0f, (topY - _characterTransform.position.y) * 0.5f);

            return FallbackBodyHeight;
        }

        private void HideAll()
        {
            SetActive(_telegraphRing, false);
            SetActive(_telegraphFill, false);
            SetActive(_blockRing, false);
            SetActive(_blockFill, false);
            for (int i = 0; i < _dashLines.Length; i++)
                SetActive(_dashLines[i], false);
            _dustTicks = NoDust;
            HideDust();
        }

        private static void SetStrength(SpriteRenderer renderer, Color color, float strength)
        {
            if (renderer == null)
                return;

            color.a *= strength;
            renderer.color = color;
        }

        private static void SetActive(Transform target, bool active)
        {
            if (target != null && target.gameObject.activeSelf != active)
                target.gameObject.SetActive(active);
        }

        private static Transform CreateSprite(string name, Transform parent, Sprite sprite, Color color, int sortingLayerId, int sortingOrder)
        {
            var spriteObject = new GameObject(name);
            var spriteTransform = spriteObject.transform;
            spriteTransform.SetParent(parent, false);

            var spriteRenderer = spriteObject.AddComponent<SpriteRenderer>();
            spriteRenderer.sprite = sprite;
            spriteRenderer.color = color;
            spriteRenderer.sortingLayerID = sortingLayerId;
            spriteRenderer.sortingOrder = sortingOrder;

            return spriteTransform;
        }

        private static int LayerOrDefault(string layerName)
        {
            int id = SortingLayer.NameToID(layerName);
            return SortingLayer.IsValid(id) ? id : 0;
        }

        // 지름 1 짜리 꽉 찬 원(가장자리를 1픽셀 부드럽게).
        private static Sprite GetDiscSprite()
        {
            if (_discSprite == null)
                _discSprite = CreateCircleSprite("BattleDisc", 0f);

            return _discSprite;
        }

        // 지름 1 짜리 고리.
        private static Sprite GetRingSprite()
        {
            if (_ringSprite == null)
                _ringSprite = CreateCircleSprite("BattleRing", RingThicknessRatio);

            return _ringSprite;
        }

        // 지름 1 짜리 굵은 고리(막기).
        private static Sprite GetBlockRingSprite()
        {
            if (_blockRingSprite == null)
                _blockRingSprite = CreateCircleSprite("BattleBlockRing", BlockRingThicknessRatio);

            return _blockRingSprite;
        }

        // 1 × 1 흰 사각형(가운데가 기준점) — 가속선.
        private static Sprite GetLineSprite()
        {
            if (_lineSprite == null)
            {
                var texture = Texture2D.whiteTexture;
                _lineSprite = Sprite.Create(texture, new Rect(0f, 0f, texture.width, texture.height), new Vector2(0.5f, 0.5f), texture.width);
                _lineSprite.name = "BattleLine";
            }

            return _lineSprite;
        }

        // thicknessRatio 0 = 꽉 찬 원 · 0 보다 크면 바깥 테두리만(반지름에 대한 굵기).
        internal static Sprite CreateCircleSprite(string name, float thicknessRatio)
        {
            int size = CircleTextureSize;
            var texture = new Texture2D(size, size, TextureFormat.RGBA32, false)
            {
                name = name,
                wrapMode = TextureWrapMode.Clamp,
                filterMode = FilterMode.Bilinear,
            };

            float radius = size * 0.5f;
            float inner = thicknessRatio > 0f ? radius * (1f - thicknessRatio) : -1f;
            var pixels = new Color32[size * size];
            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    float dx = x + 0.5f - radius;
                    float dy = y + 0.5f - radius;
                    float distance = Mathf.Sqrt(dx * dx + dy * dy);

                    // 바깥 가장자리 1픽셀 · 안쪽 가장자리 1픽셀을 부드럽게.
                    float alpha = Mathf.Clamp01(radius - distance);
                    if (inner >= 0f)
                        alpha *= Mathf.Clamp01(distance - inner);

                    pixels[y * size + x] = new Color32(255, 255, 255, (byte)Mathf.RoundToInt(alpha * 255f));
                }
            }

            texture.SetPixels32(pixels);
            texture.Apply(false, true);

            var sprite = Sprite.Create(texture, new Rect(0f, 0f, size, size), new Vector2(0.5f, 0.5f), size);
            sprite.name = name;
            return sprite;
        }

        private static Vector3 InverseScale(Vector3 scale)
        {
            return new Vector3(1f / Mathf.Max(MinScale, Mathf.Abs(scale.x)), 1f / Mathf.Max(MinScale, Mathf.Abs(scale.y)), 1f);
        }
    }
}

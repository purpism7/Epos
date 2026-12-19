using System.Collections.Generic;
using UnityEngine;

using Battles.Simulation;
using Characters;
using Commons;
using Managers;
using Spine.Unity;

namespace Battles
{
    /// <summary>
    /// 가려진 기사의 윤곽만 비치기(표현 전용 ⚑ — 배운 원리 3-7 «가려진 유닛은 사라지지 않게»).
    /// 앞에 선 유닛(발이 화면 아래쪽 — 3-6)에 그림이 OccludedShowShare 넘게 가려진 기사는 같은 그림의 윤곽만 편 색으로 모든 기사 위에 한 번 더 그린다.
    /// - 늘 켜지 않는다(3-8): 가림이 풀려도 MinShowSec 동안은 남기고, OccludedHideShare 아래로 내려가야 끈다(깜빡이지 않게).
    /// - 윤곽은 HP 바 · 피해 숫자 · 말풍선 아래에 그린다.
    /// - 바깥 테두리만: 셰이더 EposOcclusionOutline 로 ① 자기 그림 자리를 스텐실 비트로 표시하고(색 없음) ② 같은 그림을 여덟 방향으로
    ///   몇 픽셀 밀어 편 색으로 칠하되 ①의 자리는 건너뛴다. 스파인의 부위 조각마다 선이 생기지 않는다(조각별 윤곽 셰이더는 앞 기사 위에 낙서처럼 겹쳤다).
    /// - 윤곽 그림은 스파인이 그 프레임의 메시를 다 만든 뒤(OnMeshAndMaterialsUpdated) 같은 메시를 받아 그린다(한 프레임 늦지 않게).
    /// 시뮬은 모른다(읽기만).
    /// </summary>
    public sealed class BattleOcclusionOutlines : Entity
    {
        private const string OutlineShaderName = "Epos/Battle/OcclusionOutline";   // Resources/BattleView/EposOcclusionOutline.shader
        private const int StencilBits = 8;               // 기사마다 한 비트(한 화면에 여덟까지 — 넘으면 비트를 나눠 쓴다)
        private const int MaskPart = 0;                  // 그림 조각: 0 = 표시, 1..8 = 여덟 방향 윤곽
        private const int PartCount = 9;
        private static readonly Vector2[] Directions =
        {
            new Vector2(1f, 0f), new Vector2(-1f, 0f), new Vector2(0f, 1f), new Vector2(0f, -1f),
            new Vector2(0.7071f, 0.7071f), new Vector2(-0.7071f, 0.7071f), new Vector2(0.7071f, -0.7071f), new Vector2(-0.7071f, -0.7071f),
        };

        // ── ⚑ 임시값 ──
        private const float OccludedShowShare = 0.25f;   // 그림 상자의 이만큼이 앞 유닛에 가리면 윤곽을 켠다
        private const float OccludedHideShare = 0.1f;    // 이 아래로 내려가면 끈다(켜고 끄는 문턱을 달리해 떨지 않게)
        private const float MinShowSec = 0.5f;           // 켠 뒤 적어도 이만큼은 둔다
        private const float WidthPerHeight = 0.32f;      // 그림 반 너비 ÷ 키(BattleCameraFraming 과 같은 상자)
        private const float FallbackHeight = 3.3f;
        public const float DefaultOutlineWidthShare = 0.006f;   // 윤곽 굵기 = 화면 세로의 몫(720 줄 화면에서 약 4픽셀) — 0.003(약 2픽셀)은 가늘다(12-19)
        private const float MaxOutlineWidthShare = 0.02f;
        private const int MaskSortingOrder = 30999;      // 모든 기사(발 자리로 ±수천) 위 — 모든 표시가 모든 윤곽보다 먼저
        private const int SortingOrder = 31000;          // HP 바(32000)보다 아래
        private static readonly Color AllyOutlineColor = new Color(0.25f, 0.55f, 1f, 1f);   // HP 바와 같은 편 색(3-5 한 색에 한 뜻)
        private static readonly Color EnemyOutlineColor = new Color(0.95f, 0.25f, 0.25f, 1f);

        private sealed class Outline
        {
            public int UnitId;
            public Character Character;
            public ISkeletonRenderer Source;
            public MeshFilter SourceFilter;
            public MeshRenderer SourceRenderer;
            public int StencilBit;
            public GameObject Root;
            public readonly MeshFilter[] Filters = new MeshFilter[PartCount];
            public readonly MeshRenderer[] Renderers = new MeshRenderer[PartCount];
            public readonly Material[][] Materials = new Material[PartCount][];
            public Color Color;
            public bool Shown;
            public float ShownSec;
            public SkeletonRendererDelegate OnMeshUpdated;
            // 그 프레임의 그림 상자(발 기준).
            public bool Standing;
            public Vector2 Min;
            public Vector2 Max;
        }

        private readonly List<Outline> _outlines = new List<Outline>();
        private readonly Dictionary<(Texture, int, int, Color), Material> _materials = new Dictionary<(Texture, int, int, Color), Material>();
        private readonly List<Material> _sourceMaterials = new List<Material>();
        private IBattleManager _battleManager = null;
        private Shader _shader = null;
        private bool _built = false;
        private float _outlineWidthShare = DefaultOutlineWidthShare;

        /// <summary>윤곽 굵기(화면 세로의 몫). 플레이 중에 바꾸면 이미 만든 윤곽 재질에도 바로 적용한다(잘못된 값은 기본값 · 범위 안으로).</summary>
        public float OutlineWidthShare
        {
            get => _outlineWidthShare;
            set
            {
                float width = float.IsNaN(value) || float.IsInfinity(value)
                    ? DefaultOutlineWidthShare
                    : Mathf.Clamp(value, 0f, MaxOutlineWidthShare);
                if (Mathf.Approximately(width, _outlineWidthShare))
                    return;

                _outlineWidthShare = width;
                foreach (var pair in _materials)
                {
                    int part = pair.Key.Item2;
                    if (part != MaskPart && pair.Value != null)
                        pair.Value.SetVector("_Offset", EdgeOffset(part));
                }
            }
        }

        public void Initialize(IBattleManager battleManager)
        {
            _battleManager = battleManager;
            _shader = Shader.Find(OutlineShaderName);
            if (_shader == null)
                Debug.LogWarning($"[BattleOcclusionOutlines] 윤곽 셰이더를 찾지 못해 가려진 기사 윤곽을 끕니다: {OutlineShaderName}");
        }

        public override void Deactivate()
        {
            for (int i = 0; i < _outlines.Count; i++)
                SetShown(_outlines[i], false);

            base.Deactivate();
        }

        /// <summary>프레임마다 부른다(캐릭터 그림을 옮긴 뒤).</summary>
        public override void ChainUpdate()
        {
            base.ChainUpdate();

            if (!IsActive || _battleManager == null || _shader == null)
                return;

            if (!_built)
                Build();

            for (int i = 0; i < _outlines.Count; i++)
                MeasureBox(_outlines[i]);

            float deltaTime = Time.deltaTime;
            for (int i = 0; i < _outlines.Count; i++)
            {
                var outline = _outlines[i];
                if (!outline.Standing || outline.Character == null)
                {
                    SetShown(outline, false);
                    continue;
                }

                float covered = CoveredShare(outline);
                if (!outline.Shown)
                {
                    if (covered >= OccludedShowShare)
                        SetShown(outline, true);
                }
                else
                {
                    outline.ShownSec += deltaTime;
                    if (covered < OccludedHideShare && outline.ShownSec >= MinShowSec)
                        SetShown(outline, false);
                }
            }
        }

        // 기사(플레이어 캐릭터)마다 윤곽 그림 하나를 스켈레톤 아래에 만든다. 몬스터는 하지 않는다.
        private void Build()
        {
            _built = true;
            for (int unitId = 0; _battleManager.TryGetUnit(unitId, out BattleUnit unit); unitId++)
            {
                if (!_battleManager.TryGetCharacter(unitId, out Character character) || character is not PlayerCharacter)
                    continue;

                var skeleton = character.SkeletonAnimation;
                if (skeleton == null)
                    continue;

                var source = skeleton.GetComponent<ISkeletonRenderer>();
                var sourceFilter = skeleton.GetComponent<MeshFilter>();
                var sourceRenderer = skeleton.GetComponent<MeshRenderer>();
                if (source == null || sourceFilter == null || sourceRenderer == null)
                    continue;

                var root = new GameObject("OcclusionOutline");
                root.transform.SetParent(skeleton.transform, false);
                root.SetActive(false);

                var outline = new Outline
                {
                    UnitId = unitId,
                    Character = character,
                    Source = source,
                    SourceFilter = sourceFilter,
                    SourceRenderer = sourceRenderer,
                    StencilBit = 1 << (_outlines.Count % StencilBits),
                    Root = root,
                    Color = unit.Team == BattleTeam.Ally ? AllyOutlineColor : EnemyOutlineColor,
                };

                for (int part = 0; part < PartCount; part++)
                {
                    var partObject = new GameObject(part == MaskPart ? "Mask" : $"Edge{part}");
                    partObject.transform.SetParent(root.transform, false);
                    var renderer = partObject.AddComponent<MeshRenderer>();
                    renderer.sortingLayerID = sourceRenderer.sortingLayerID;
                    renderer.sortingOrder = part == MaskPart ? MaskSortingOrder : SortingOrder;
                    renderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                    renderer.receiveShadows = false;
                    outline.Filters[part] = partObject.AddComponent<MeshFilter>();
                    outline.Renderers[part] = renderer;
                    outline.Materials[part] = new Material[0];
                }

                outline.OnMeshUpdated = _ => CopyMesh(outline);
                _outlines.Add(outline);
            }
        }

        private void SetShown(Outline outline, bool shown)
        {
            if (outline.Shown == shown)
                return;

            outline.Shown = shown;
            outline.ShownSec = 0f;
            if (outline.Source != null)
            {
                // 켜 있는 동안만 스파인의 «메시를 다 만들었다» 알림을 받는다.
                outline.Source.OnMeshAndMaterialsUpdated -= outline.OnMeshUpdated;
                if (shown)
                    outline.Source.OnMeshAndMaterialsUpdated += outline.OnMeshUpdated;
            }

            if (shown)
                CopyMesh(outline);   // 이번 프레임에 이미 만든 메시로 바로 맞춘다.
            if (outline.Root != null)
                outline.Root.SetActive(shown);
        }

        // 스켈레톤이 이번 프레임에 만든 메시 · 재질(아틀라스 장)을 그대로 받고, 조각마다 같은 아틀라스의 표시 · 윤곽 재질로 바꾼다.
        private void CopyMesh(Outline outline)
        {
            if (outline.SourceFilter == null || outline.SourceRenderer == null)
                return;

            var mesh = outline.SourceFilter.sharedMesh;
            outline.SourceRenderer.GetSharedMaterials(_sourceMaterials);

            for (int part = 0; part < PartCount; part++)
            {
                var filter = outline.Filters[part];
                var renderer = outline.Renderers[part];
                if (filter == null || renderer == null)
                    continue;

                filter.sharedMesh = mesh;

                var materials = outline.Materials[part];
                if (materials.Length != _sourceMaterials.Count)
                    outline.Materials[part] = materials = new Material[_sourceMaterials.Count];

                bool changed = false;
                for (int i = 0; i < _sourceMaterials.Count; i++)
                {
                    var material = MaterialFor(_sourceMaterials[i], part, outline.StencilBit, outline.Color);
                    if (materials[i] != material)
                    {
                        materials[i] = material;
                        changed = true;
                    }
                }

                if (changed)
                    renderer.sharedMaterials = materials;
            }
        }

        // 표시(part 0): 색 없이 자기 비트를 켠다. 윤곽(part 1..8): 그 방향으로 밀어 편 색으로 칠하되 자기 비트가 켜진 자리는 건너뛴다.
        private Material MaterialFor(Material source, int part, int stencilBit, Color color)
        {
            Texture texture = source != null ? source.mainTexture : null;
            var key = (texture, part, stencilBit, part == MaskPart ? Color.clear : color);
            if (_materials.TryGetValue(key, out var material))
                return material;

            material = new Material(_shader) { name = part == MaskPart ? "OcclusionMask (runtime)" : "OcclusionEdge (runtime)" };
            if (texture != null)
                material.mainTexture = texture;

            if (part == MaskPart)
            {
                material.SetFloat("_ColorMask", 0f);
                material.SetFloat("_StencilRef", 255f);
                material.SetFloat("_StencilReadMask", 255f);
                material.SetFloat("_StencilWriteMask", stencilBit);
                material.SetFloat("_StencilComp", (float)UnityEngine.Rendering.CompareFunction.Always);
                material.SetFloat("_StencilPass", (float)UnityEngine.Rendering.StencilOp.Replace);
                material.SetVector("_Offset", Vector4.zero);
            }
            else
            {
                material.SetColor("_Color", color);
                material.SetFloat("_ColorMask", 15f);
                material.SetFloat("_StencilRef", stencilBit);
                material.SetFloat("_StencilReadMask", stencilBit);
                material.SetFloat("_StencilWriteMask", 0f);
                material.SetFloat("_StencilComp", (float)UnityEngine.Rendering.CompareFunction.NotEqual);
                material.SetFloat("_StencilPass", (float)UnityEngine.Rendering.StencilOp.Keep);
                material.SetVector("_Offset", EdgeOffset(part));
            }

            _materials.Add(key, material);
            return material;
        }

        private Vector4 EdgeOffset(int part)
        {
            Vector2 offset = Directions[part - 1] * _outlineWidthShare;
            return new Vector4(offset.x, offset.y, 0f, 0f);
        }

        private void MeasureBox(Outline outline)
        {
            outline.Standing = false;
            if (outline.Character == null || !_battleManager.TryGetUnit(outline.UnitId, out BattleUnit unit) || unit.IsDown)
                return;

            Vector3 feet = outline.Character.transform.position;
            float height = outline.Character.TryGetVisualTop(out float topY) ? Mathf.Max(0.1f, topY - feet.y) : FallbackHeight;
            float halfWidth = height * WidthPerHeight;
            outline.Min = new Vector2(feet.x - halfWidth, feet.y);
            outline.Max = new Vector2(feet.x + halfWidth, feet.y + height);
            outline.Standing = true;
        }

        // 앞에 선 유닛(발이 더 아래)들의 상자가 내 상자를 덮는 몫(겹친 넓이의 합 · 1까지).
        private float CoveredShare(Outline behind)
        {
            Vector2 size = behind.Max - behind.Min;
            float area = size.x * size.y;
            if (area <= 0f)
                return 0f;

            float covered = 0f;
            for (int i = 0; i < _outlines.Count; i++)
            {
                var front = _outlines[i];
                if (front == behind || !front.Standing || front.Min.y >= behind.Min.y)
                    continue;

                float overlapX = Mathf.Min(behind.Max.x, front.Max.x) - Mathf.Max(behind.Min.x, front.Min.x);
                float overlapY = Mathf.Min(behind.Max.y, front.Max.y) - Mathf.Max(behind.Min.y, front.Min.y);
                if (overlapX > 0f && overlapY > 0f)
                    covered += overlapX * overlapY;
            }

            return Mathf.Min(1f, covered / area);
        }
    }
}

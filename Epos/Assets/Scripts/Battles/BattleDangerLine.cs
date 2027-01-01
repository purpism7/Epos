using System.Collections.Generic;
using UnityEngine;

using Battles.HitFeel;
using Battles.Simulation;
using Characters;
using Commons;
using Managers;

namespace Battles
{
    /// <summary>
    /// «지금 위험한 한 쌍»을 잇는 선 하나(🔵 전투 1초 층 넷의 셋째 — 표현 전용 · 시뮬 불변): 노리는 적에게서 체력이 가장 낮은 우리 기사에게로 화살표.
    /// 누구를 잇는지는 DangerPair 가 정한다. 체력이 낮을수록 진해지고 · 쌍이 바뀌면 잠깐 굵어지고 · 노리는 적이 없으면 사라진다.
    /// 궁극기 · 연계기가 맞는 순간에는 물러난다(Hush). 지켜보는 판(우리 편이 둘 이상)에만 그린다. 굵기 · 색 · 때는 ⚑ 임시값.
    /// 그리기 순서는 이은 둘의 바로 앞 — 더 앞에 선 다른 기사는 화살표를 가린다(그 기사를 가리키는 것처럼 보이지 않게). 때는 모두 눈으로 읽는 시간이라 배속을 올려도 짧아지지 않는다.
    /// </summary>
    public sealed class BattleDangerLine : Entity
    {
        // ── ⚑ 임시값(길이 = 월드 단위) ──
        private const float LineWidth = 0.16f;
        private const float RimWidth = 0.07f;                // 어두운 테두리 — 밝은 바닥 · 갑옷 위에서도 보이게
        private const float HeadLength = 0.7f;
        private const float HeadWidth = 0.75f;
        private const float EndGap = 0.7f;                   // 양 끝을 기사에게서 띄우는 거리
        private const float MaxGapShare = 0.22f;             // 붙어 싸울 때: 한쪽 틈은 거리의 이 몫까지만
        private const float FootLift = 0.25f;
        private const float KeepSec = 0.5f;
        private const float FadeInSec = 0.15f;
        private const float FadeOutSec = 0.25f;
        private const float PulseSec = 0.3f;
        private const float PulseScale = 1.8f;
        private const float FaintAlpha = 0.45f;              // 체력이 가득할 때의 진하기
        private const float StrongAlpha = 0.95f;
        private const float StrongHpShare = 0.3f;            // 이 몫 아래면 가장 진하다
        private const int HeadTextureSize = 64;
        private const string SortingLayerName = "Character";

        private static readonly Color LineColor = new Color(1f, 0.36f, 0.3f, 1f);
        private static readonly Color RimColor = new Color(0.12f, 0.02f, 0.02f, 0.75f);

        private readonly DangerPair _pair = new DangerPair();
        private readonly List<BattleUnit> _units = new List<BattleUnit>();

        private IBattleManager _battleManager = null;
        private int _keepTicks = 0;
        private GameObject _root = null;
        private SpriteRenderer _body = null;
        private SpriteRenderer _bodyRim = null;
        private SpriteRenderer _head = null;
        private SpriteRenderer _headRim = null;
        private int _shownAllyId = BattleUnit.NoId;
        private int _shownEnemyId = BattleUnit.NoId;
        private float _shownSec = 0f;
        private float _visibility = 0f;

        /// <summary>맞는 순간의 조용함(0 = 평소 · 1 = 맞는 순간).</summary>
        public float Hush { get; set; } = 0f;

        public void Initialize(IBattleManager battleManager, int ticksPerSecond)
        {
            _battleManager = battleManager;
            _keepTicks = Mathf.RoundToInt(KeepSec * Mathf.Max(1, ticksPerSecond));
            if (_root != null || !BattleHudParts.IsTeamBattle(battleManager))
                return;

            _root = new GameObject("BattleDangerLine");
            var square = BattleUltimateVisuals.CreateSquareSprite();
            var triangle = CreateTriangleSprite();
            _bodyRim = AddRenderer("BodyRim", square);
            _headRim = AddRenderer("HeadRim", triangle);
            _body = AddRenderer("Body", square);
            _head = AddRenderer("Head", triangle);
            _root.SetActive(false);
        }

        public override void Deactivate()
        {
            if (_root != null)
                _root.SetActive(false);

            _visibility = 0f;
            base.Deactivate();
        }

        public override void ChainUpdate()
        {
            base.ChainUpdate();
            if (!IsActive || _root == null)
                return;

            _units.Clear();
            for (int unitId = 0; _battleManager.TryGetUnit(unitId, out var unit); unitId++)
                _units.Add(unit);

            _pair.Advance(_units, _battleManager.CurrentTick, Mathf.RoundToInt(_keepTicks * Mathf.Max(1f, Time.timeScale)));

            bool isFighting = _battleManager.Outcome == BattleOutcome.Ongoing;
            bool isWanted = isFighting && _pair.Exists;
            if (isWanted && (_pair.AllyId != _shownAllyId || _pair.EnemyId != _shownEnemyId))
            {
                _shownAllyId = _pair.AllyId;
                _shownEnemyId = _pair.EnemyId;
                _shownSec = 0f;
                _visibility = 0f;
            }

            float readingDeltaTime = BattleClock.ReadingDeltaTime;
            _shownSec += readingDeltaTime;
            // 판을 끝낸 한 방의 느린 장면에는 남기지 않는다.
            _visibility = isFighting
                ? Mathf.MoveTowards(_visibility, isWanted ? 1f : 0f, readingDeltaTime / (isWanted ? FadeInSec : FadeOutSec))
                : 0f;

            bool isShown = _visibility > 0f && TryPlace();
            if (_root.activeSelf != isShown)
                _root.SetActive(isShown);
        }

        // 두 기사의 지금 그림 자리를 잇는다. 어느 한쪽 그림이 없으면 false.
        private bool TryPlace()
        {
            if (_shownAllyId >= _units.Count ||
                !_battleManager.TryGetCharacter(_shownEnemyId, out var enemy) || !_battleManager.TryGetCharacter(_shownAllyId, out var ally))
                return false;

            Vector2 from = FootOf(enemy);
            Vector2 to = FootOf(ally);
            Vector2 path = to - from;
            float distance = path.magnitude;
            if (distance <= Mathf.Epsilon)
                return false;

            Vector2 direction = path / distance;
            float gap = Mathf.Min(EndGap, distance * MaxGapShare);
            from += direction * gap;
            to -= direction * gap;

            float length = distance - gap * 2f;
            float headLength = Mathf.Min(HeadLength, length * 0.6f);
            float bodyLength = length - headLength;
            float width = LineWidth * Mathf.Lerp(PulseScale, 1f, _shownSec / PulseSec);
            var rotation = Quaternion.Euler(0f, 0f, Mathf.Atan2(direction.y, direction.x) * Mathf.Rad2Deg);
            Vector2 bodyCenter = from + direction * (bodyLength * 0.5f);
            Vector2 headCenter = to - direction * (headLength * 0.5f);
            Place(_body, bodyCenter, rotation, bodyLength, width);
            Place(_bodyRim, bodyCenter, rotation, bodyLength + RimWidth * 2f, width + RimWidth * 2f);
            Place(_head, headCenter, rotation, headLength, HeadWidth);
            Place(_headRim, headCenter, rotation, headLength + RimWidth * 4f, HeadWidth + RimWidth * 4f);

            _bodyRim.sortingOrder = _headRim.sortingOrder = Mathf.Max(ally.SortingOrder, enemy.SortingOrder) + 1;
            _body.sortingOrder = _head.sortingOrder = _bodyRim.sortingOrder + 1;

            var allyUnit = _units[_shownAllyId];
            float danger = Mathf.InverseLerp(1f, StrongHpShare, allyUnit.Hp / (float)allyUnit.MaxHp);
            float alpha = _visibility * Mathf.Lerp(FaintAlpha, StrongAlpha, danger) * HitFeelTuning.TelegraphStrength(Hush);
            _body.color = _head.color = WithAlpha(LineColor, alpha);
            _bodyRim.color = _headRim.color = WithAlpha(RimColor, RimColor.a * alpha);
            return true;
        }

        private static Vector2 FootOf(Character character)
        {
            Vector2 foot = character.Transform.position;
            foot.y += FootLift;
            return foot;
        }

        private static void Place(SpriteRenderer renderer, Vector2 center, Quaternion rotation, float length, float width)
        {
            var transform = renderer.transform;
            transform.SetPositionAndRotation(center, rotation);
            transform.localScale = new Vector3(Mathf.Max(0.001f, length), width, 1f);
        }

        private SpriteRenderer AddRenderer(string name, Sprite sprite)
        {
            var renderer = new GameObject(name).AddComponent<SpriteRenderer>();
            renderer.transform.SetParent(_root.transform, false);
            renderer.sprite = sprite;
            renderer.sortingLayerName = SortingLayerName;
            return renderer;
        }

        private static Color WithAlpha(Color color, float alpha) => new Color(color.r, color.g, color.b, alpha);

        // 1 × 1 월드 단위에 꽉 찬 오른쪽을 보는 세모.
        private static Sprite CreateTriangleSprite()
        {
            var texture = new Texture2D(HeadTextureSize, HeadTextureSize, TextureFormat.RGBA32, false)
            {
                wrapMode = TextureWrapMode.Clamp,
                filterMode = FilterMode.Bilinear,
                name = "DangerLineHead",
            };

            var pixels = new Color32[HeadTextureSize * HeadTextureSize];
            float half = HeadTextureSize * 0.5f;
            for (int y = 0; y < HeadTextureSize; y++)
            {
                float reach = HeadTextureSize * (1f - Mathf.Abs(y + 0.5f - half) / half);   // 이 줄에서 세모가 끝나는 곳
                for (int x = 0; x < HeadTextureSize; x++)
                    pixels[y * HeadTextureSize + x] = new Color32(255, 255, 255, (byte)Mathf.RoundToInt(Mathf.Clamp01((reach - x) * 0.5f) * 255f));
            }

            texture.SetPixels32(pixels);
            texture.Apply(false, true);
            return Sprite.Create(texture, new Rect(0, 0, HeadTextureSize, HeadTextureSize), new Vector2(0.5f, 0.5f), HeadTextureSize);
        }
    }
}

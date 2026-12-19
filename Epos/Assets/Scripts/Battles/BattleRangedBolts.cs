using System.Collections.Generic;
using UnityEngine;

using Battles.Simulation;
using Characters;
using Commons;
using Managers;

namespace Battles
{
    /// <summary>
    /// 원거리 공격의 탄(표현 전용 — 시뮬을 읽기만 한다 · 시뮬 불변). 시뮬의 원거리 공격은 맞는 틱에 바로 맞는다 —
    /// 그 순간에 닿도록 공격자의 손에서 표적까지 작은 빛 덩이를 날려 «누가 누구를 쏘았나»를 읽히게 한다.
    /// - 원거리 = 사거리가 RangedMinRange 이상인 유닛(직업 이름이 아니라 값으로 가른다 ⚑).
    /// - 휘두르기가 시작되면(AttackSerial 이 바뀜) 맞는 순간보다 FlightSec 앞서 떠나 그 순간에 닿는다. 맞으면(Hit) 그 자리에서 사라진다.
    /// - 휘두르기가 끊기면(대시로 끊김 · 쓰러짐 · 새 판) 날던 탄은 그 자리에서 흐려진다.
    ///   표적이 대시로 피하면 더 쫓지 않고 그때의 자리로 날아가 빗나간 뒤 흐려진다.
    /// - 탄은 처음에 미리 만들어 돌려 쓴다(전투 중 새로 만들지 않음 — 모자라면 하나씩 늘린다).
    /// </summary>
    public sealed class BattleRangedBolts : Entity
    {
        // ── ⚑ 임시값 ──
        private const float RangedMinRange = 5f;        // 이 사거리 이상이면 탄을 쏜다(기사 2.5 · 랜서 3.5 · 메이지 9)
        private const float FlightSec = 0.22f;
        private const float FadeSec = 0.15f;
        private const float ArriveGraceSec = 0.12f;     // 닿은 뒤 맞음(Hit)을 기다리는 시간(프레임 · 틱 어긋남)
        private const float BoltSize = 1.2f;            // 0.6 은 작아 붐빌 때 안 읽혔다(12-19)
        private const float HeavyScale = 1.6f;           // 강공격 탄은 이만큼 크게
        private const float SkillFlightSec = 0.12f;      // 액티브 스킬(얼음 화살)은 시뮬에서 바로 맞는다 — 짧게 날려 숫자와 거의 같이 닿게 ⚑
        private const float SkillScale = 1.4f;
        private const int TailCount = 4;
        private const float TailGapShare = 0.08f;       // 꼬리 조각 사이(날아갈 길의 몫)
        private const float MuzzleForward = 0.8f;        // 손(지팡이 끝) = 발에서 앞으로 · 몸 높이의 몫만큼 위
        private const float MuzzleHeightShare = 0.6f;
        private const float AimHeightShare = 0.45f;     // 맞는 자리 = 표적 몸 높이의 이 몫
        private const float FallbackBodyHeight = 3f;
        private const float MinBodyHeight = 1f;
        private const float MaxBodyHeight = 6f;
        private const int InitialPoolSize = 4;
        private const int MaxUnits = 64;
        private const int TextureSize = 32;
        private const float SolidCoreShare = 0.35f;     // 빛 덩이의 가운데 이만큼은 꽉 찬 색(가장자리만 부드럽게)
        private const int SortingOrder = 31500;         // 가려진 윤곽(31000)보다 위 · HP 바(32000)보다 아래
        private const string SortingLayerName = "Character";

        private static readonly Color AllyColor = new Color(0.45f, 0.75f, 1f, 1f);
        private static readonly Color EnemyColor = new Color(1f, 0.45f, 0.4f, 1f);
        private static readonly Color SkillColor = new Color(0.75f, 0.97f, 1f, 1f);   // 얼음 빛(두 편 같은 색 — 누가 쐈는지는 머리 위 스킬 이름이 알린다) ⚑

        private sealed class Bolt
        {
            public GameObject GameObject;
            public SpriteRenderer Core;
            public SpriteRenderer[] Tail;
            public int ShooterId;
            public int Serial;
            public int TargetId;
            public float LaunchDelay;
            public float FlightDuration;
            public float FlightAge;
            public float FadeAge;
            public bool Launched;
            public bool Homing;
            public bool Fading;
            public Vector3 From;
            public Vector3 Aim;
            public Color Color;
            public float Scale;
            public bool InUse;
            public bool IsSkill;   // 액티브 스킬 탄: 휘두르기와 상관없이 바로 날아가고, 기본 공격의 맞음으로 거두지 않는다
        }

        private readonly List<Bolt> _bolts = new List<Bolt>(InitialPoolSize);
        private readonly BattleUnit[] _seenUnits = new BattleUnit[MaxUnits];
        private readonly int[] _seenSerials = new int[MaxUnits];
        private readonly float[] _bodyHeights = new float[MaxUnits];

        private IBattleManager _battleManager = null;
        private float _ticksPerSecond = 60f;
        private GameObject _root = null;
        private Sprite _sprite = null;
        private int _sortingLayerId = 0;

        /// <param name="ticksPerSecond">시뮬의 1초 틱 수(맞는 순간까지의 틱을 초로 바꾼다).</param>
        public void Initialize(IBattleManager battleManager, int ticksPerSecond)
        {
            _battleManager = battleManager;
            _ticksPerSecond = Mathf.Max(1, ticksPerSecond);
            _sortingLayerId = SortingLayer.NameToID(SortingLayerName);
            _sprite = CreateGlowSprite();

            _root = new GameObject("BattleRangedBolts");
            for (int i = 0; i < InitialPoolSize; i++)
                _bolts.Add(CreateBolt());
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

        /// <summary>프레임마다(캐릭터 그림을 옮긴 뒤) 새 휘두르기를 찾고 날던 탄을 옮긴다.</summary>
        public override void ChainUpdate()
        {
            base.ChainUpdate();
            if (!IsActive || _battleManager == null || _root == null)
                return;

            ScanUnits();

            float deltaTime = Time.deltaTime;
            for (int i = 0; i < _bolts.Count; i++)
            {
                var bolt = _bolts[i];
                if (bolt.InUse)
                    Advance(bolt, deltaTime);
            }
        }

        // 원거리 유닛의 새 휘두르기를 찾아 탄을 준비한다. 몸 높이는 처음 서 있을 때 한 번 잰다(공격 그림의 효과 조각이 끼지 않게).
        private void ScanUnits()
        {
            for (int unitId = 0; unitId < MaxUnits; unitId++)
            {
                if (!_battleManager.TryGetUnit(unitId, out BattleUnit unit) || unit == null)
                    break;

                // 새 판이면 유닛이 새로 만들어진다 — 본 휘두르기 번호를 잊는다.
                if (!ReferenceEquals(_seenUnits[unitId], unit))
                {
                    _seenUnits[unitId] = unit;
                    _seenSerials[unitId] = unit.AttackSerial;
                }

                if (_bodyHeights[unitId] <= 0f && !unit.IsSwinging)
                    _bodyHeights[unitId] = MeasureBodyHeight(unitId, unit.Position);

                if (unit.AttackSerial == _seenSerials[unitId])
                    continue;

                _seenSerials[unitId] = unit.AttackSerial;
                if (unit.IsDown || !unit.IsSwinging || unit.AttackRange < RangedMinRange || unit.TargetId == BattleUnit.NoId)
                    continue;

                int hitTicks = unit.IsHeavySwing ? unit.HeavyHitTicks : unit.AttackHitTicks;
                float timeToHit = Mathf.Max(0f, hitTicks / _ticksPerSecond);
                var bolt = Rent();
                bolt.ShooterId = unitId;
                bolt.Serial = unit.AttackSerial;
                bolt.TargetId = unit.TargetId;
                bolt.FlightDuration = Mathf.Max(0.01f, Mathf.Min(FlightSec, timeToHit));
                bolt.LaunchDelay = Mathf.Max(0f, timeToHit - bolt.FlightDuration);
                bolt.FlightAge = 0f;
                bolt.FadeAge = 0f;
                bolt.Launched = false;
                bolt.Homing = true;
                bolt.Fading = false;
                bolt.Color = unit.Team == BattleTeam.Ally ? AllyColor : EnemyColor;
                bolt.Scale = BoltSize * (unit.IsHeavySwing ? HeavyScale : 1f);
                bolt.IsSkill = false;
                bolt.GameObject.SetActive(false);
            }
        }

        private void Advance(Bolt bolt, float deltaTime)
        {
            bool shooterKnown = _battleManager.TryGetUnit(bolt.ShooterId, out BattleUnit shooter) && shooter != null;
            bool cancelled = bolt.IsSkill
                ? !shooterKnown
                : !shooterKnown || shooter.IsDown || shooter.AttackSerial != bolt.Serial || !shooter.IsSwinging;

            if (!bolt.Launched)
            {
                if (cancelled)
                {
                    Release(bolt);
                    return;
                }

                bolt.LaunchDelay -= deltaTime;
                if (bolt.LaunchDelay > 0f)
                    return;

                bolt.Launched = true;
                bolt.From = MuzzlePoint(bolt.ShooterId, shooter);
                bolt.Aim = TryAimPoint(bolt.TargetId, out Vector3 aim) ? aim : bolt.From;
                bolt.GameObject.SetActive(true);
            }

            if (bolt.Fading)
            {
                bolt.FadeAge += deltaTime;
                float fade = 1f - bolt.FadeAge / FadeSec;
                if (fade <= 0f)
                {
                    Release(bolt);
                    return;
                }

                Draw(bolt, Mathf.Clamp01(bolt.FlightAge / bolt.FlightDuration), fade);
                return;
            }

            if (cancelled)
            {
                bolt.Fading = true;
                return;
            }

            bolt.FlightAge += deltaTime;
            if (bolt.Homing && TryAimPoint(bolt.TargetId, out Vector3 newAim))
                bolt.Aim = newAim;

            // 닿았는데 맞음이 오지 않으면(빗나감 · 틱 어긋남) 잠깐 기다린 뒤 흐려진다.
            if (bolt.FlightAge >= bolt.FlightDuration + ArriveGraceSec)
                bolt.Fading = true;

            Draw(bolt, Mathf.Clamp01(bolt.FlightAge / bolt.FlightDuration), 1f);
        }

        private void OnBattleEvent(BattleEvent battleEvent)
        {
            if (!IsActive)
                return;

            switch (battleEvent.Kind)
            {
                // 맞음 — 공격자 = Source. 그 공격자의 탄을 거둔다(피해 숫자가 같은 자리에 뜬다).
                case BattleEventKind.Hit:
                    for (int i = 0; i < _bolts.Count; i++)
                    {
                        var bolt = _bolts[i];
                        if (bolt.InUse && !bolt.IsSkill && bolt.ShooterId == battleEvent.SourceId)
                            Release(bolt);
                    }
                    return;

                // 액티브 스킬 — 쓴 유닛 = Source. 원거리면 표적에게 짧게 날아가는 얼음 빛 탄.
                case BattleEventKind.Skill:
                    SpawnSkillBolt(battleEvent.SourceId, battleEvent.TargetId);
                    return;

                // 대시 시작 · 빗나감 — 공격자 = Target. 더 쫓지 않는다(그때의 자리로 날아가 빗나간다).
                case BattleEventKind.Dash:
                case BattleEventKind.Evaded:
                    for (int i = 0; i < _bolts.Count; i++)
                    {
                        var bolt = _bolts[i];
                        if (bolt.InUse && bolt.ShooterId == battleEvent.TargetId)
                            bolt.Homing = false;
                    }
                    return;
            }
        }

        private void SpawnSkillBolt(int shooterId, int targetId)
        {
            if (!_battleManager.TryGetUnit(shooterId, out BattleUnit shooter) || shooter == null || shooter.AttackRange < RangedMinRange)
                return;

            var bolt = Rent();
            bolt.ShooterId = shooterId;
            bolt.Serial = shooter.AttackSerial;
            bolt.TargetId = targetId;
            bolt.FlightDuration = SkillFlightSec;
            bolt.LaunchDelay = 0f;
            bolt.FlightAge = 0f;
            bolt.FadeAge = 0f;
            bolt.Launched = false;
            bolt.Homing = true;
            bolt.Fading = false;
            bolt.Color = SkillColor;
            bolt.Scale = BoltSize * SkillScale;
            bolt.IsSkill = true;
            bolt.GameObject.SetActive(false);
        }

        private void Draw(Bolt bolt, float progress, float alpha)
        {
            Vector3 position = Vector3.Lerp(bolt.From, bolt.Aim, progress);
            bolt.GameObject.transform.position = position;
            bolt.GameObject.transform.localScale = new Vector3(bolt.Scale, bolt.Scale, 1f);

            var coreColor = Color.Lerp(bolt.Color, Color.white, 0.6f);
            coreColor.a = alpha;
            bolt.Core.color = coreColor;

            for (int i = 0; i < bolt.Tail.Length; i++)
            {
                float tailProgress = Mathf.Max(0f, progress - TailGapShare * (i + 1));
                var tail = bolt.Tail[i];
                tail.transform.position = Vector3.Lerp(bolt.From, bolt.Aim, tailProgress);
                var tailColor = bolt.Color;
                tailColor.a = alpha * (1f - (i + 1f) / (TailCount + 1f)) * (progress > TailGapShare * (i + 1) ? 1f : 0f);
                tail.color = tailColor;
            }
        }

        // 손(지팡이 끝): 발에서 바라보는 쪽으로 조금 · 몸 높이의 몫만큼 위.
        private Vector3 MuzzlePoint(int unitId, BattleUnit unit)
        {
            float height = BodyHeight(unitId);
            float side = unit.LookDirection.x < 0f ? -1f : 1f;
            Vector2 feet = unit.Position;
            return new Vector3(feet.x + side * MuzzleForward, feet.y + height * MuzzleHeightShare, 0f);
        }

        private bool TryAimPoint(int unitId, out Vector3 aim)
        {
            aim = Vector3.zero;
            if (!_battleManager.TryGetUnit(unitId, out BattleUnit target) || target == null)
                return false;

            Vector2 feet = target.Position;
            aim = new Vector3(feet.x, feet.y + BodyHeight(unitId) * AimHeightShare, 0f);
            return true;
        }

        private float BodyHeight(int unitId)
        {
            return unitId >= 0 && unitId < MaxUnits && _bodyHeights[unitId] > 0f ? _bodyHeights[unitId] : FallbackBodyHeight;
        }

        private float MeasureBodyHeight(int unitId, Vector2 feet)
        {
            if (!_battleManager.TryGetCharacter(unitId, out Character character) || character == null || !character.TryGetVisualTop(out float topY))
                return 0f;

            return Mathf.Clamp(topY - feet.y, MinBodyHeight, MaxBodyHeight);
        }

        private Bolt Rent()
        {
            for (int i = 0; i < _bolts.Count; i++)
            {
                if (!_bolts[i].InUse)
                {
                    _bolts[i].InUse = true;
                    return _bolts[i];
                }
            }

            var bolt = CreateBolt();
            _bolts.Add(bolt);
            bolt.InUse = true;
            return bolt;
        }

        private static void Release(Bolt bolt)
        {
            bolt.InUse = false;
            if (bolt.GameObject != null)
                bolt.GameObject.SetActive(false);
        }

        private Bolt CreateBolt()
        {
            var gameObject = new GameObject("RangedBolt");
            gameObject.transform.SetParent(_root.transform, false);
            gameObject.SetActive(false);

            var bolt = new Bolt
            {
                GameObject = gameObject,
                Core = AddSprite(gameObject.transform, "Core", SortingOrder + TailCount, 1f),
                Tail = new SpriteRenderer[TailCount],
            };

            // 꼬리는 탄을 따라 같은 크기로 줄어드는 조각 — 부모의 크기를 따르되 자리는 Draw 가 월드로 놓는다.
            for (int i = 0; i < TailCount; i++)
                bolt.Tail[i] = AddSprite(gameObject.transform, "Tail", SortingOrder + TailCount - 1 - i, 1f - (i + 1f) / (TailCount + 2f));

            return bolt;
        }

        private SpriteRenderer AddSprite(Transform parent, string name, int sortingOrder, float scale)
        {
            var child = new GameObject(name);
            child.transform.SetParent(parent, false);
            child.transform.localScale = new Vector3(scale, scale, 1f);
            var renderer = child.AddComponent<SpriteRenderer>();
            renderer.sprite = _sprite;
            renderer.sortingLayerID = _sortingLayerId;
            renderer.sortingOrder = sortingOrder;
            return renderer;
        }

        // 가운데가 밝고 가장자리로 사라지는 둥근 빛(한 번만 만든다).
        private static Sprite CreateGlowSprite()
        {
            var texture = new Texture2D(TextureSize, TextureSize, TextureFormat.RGBA32, false)
            {
                wrapMode = TextureWrapMode.Clamp,
                filterMode = FilterMode.Bilinear,
                name = "RangedBoltGlow",
            };

            var pixels = new Color32[TextureSize * TextureSize];
            float half = (TextureSize - 1) * 0.5f;
            for (int y = 0; y < TextureSize; y++)
            {
                for (int x = 0; x < TextureSize; x++)
                {
                    float distance = Mathf.Sqrt((x - half) * (x - half) + (y - half) * (y - half)) / half;
                    float alpha = Mathf.Clamp01((1f - distance) / (1f - SolidCoreShare));
                    alpha = alpha * alpha * (3f - 2f * alpha);   // 부드러운 가장자리
                    pixels[y * TextureSize + x] = new Color32(255, 255, 255, (byte)Mathf.RoundToInt(alpha * 255f));
                }
            }

            texture.SetPixels32(pixels);
            texture.Apply(false, true);
            return Sprite.Create(texture, new Rect(0f, 0f, TextureSize, TextureSize), new Vector2(0.5f, 0.5f), TextureSize);
        }
    }
}

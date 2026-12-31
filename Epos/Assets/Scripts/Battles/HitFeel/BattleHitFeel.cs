using System.Collections.Generic;

using UnityEngine;

using Battles.Simulation;
using Characters;
using Commons;
using Managers;
using Spine.Unity;

namespace Battles.HitFeel
{
    /// <summary>
    /// 타격감(확정 원리 5절 🔵 — 궁극기 · 연계기 적중에만 · 전부 표현 계층). 시뮬은 읽기만 한다(자리 · 판정 · 틱 불변).
    /// - 멈칫: 때린 기사와 맞은 기사의 그림만 그 자리에 잠깐 멈춘다(화면 전체를 멈추면 상관없는 기사까지 굳어 끊김처럼 보인다). 시뮬은 계속 가고, 풀리면 그림이 부드럽게 따라잡는다.
    ///   이어 맞아도 멈칫을 더하지 않는다. 달리는 중인 돌진 기사는 멈추지 않는다(뚝뚝 끊겨 보인다).
    /// - 하얀 번쩍임 · 밀려 보임(멈칫이 끝난 뒤) · 화면 흔들림 · 파편 · 충격파 · 결정타(우리 편이 마지막 적을 쓰러뜨린 한 방: 느린 장면 + 큰 물결).
    /// - 피해 숫자의 크기 · 색 · 늦게 뜨기는 BattleDamageNumbers 에 넘긴다.
    /// 그림 · 카메라에 얹은 어긋남은 다음 프레임 처음(BeginFrame)에 걷는다 → 다른 표현(성향 몸짓 · 카메라)은 얹힌 값을 모른다.
    /// - 효과음: 한 프레임에 하나(가장 센 것) — HitFeelSoundPlayer.
    /// </summary>
    public sealed class BattleHitFeel : Entity
    {
        private const int MaxUnits = 64;
        private const int MaxShards = 80;
        private const string FlashShaderName = "Epos/Battle/OcclusionOutline";   // 밀기 0 · 흰색으로 쓰면 그림 꼴 그대로 하얗게 덮는다
        private const int FlashRenderQueue = 3001;           // 자기 그림(3000) 바로 위 · 그리기 순서는 자기 그림과 같게
        private const string EffectLayerName = "Effect";
        private const int WaveSortingOrder = 118;            // 호응 끈(119) · 퍼지는 고리(120) 아래
        private const int ShardSortingOrder = 124;

        // ── ⚑ 임시값 ──
        private const float BodyCenter = 1.5f;               // 발에서 몸 가운데까지(몸 높이 ≈ 3)
        private const float MaxHeldOffset = 4f;              // 이보다 어긋나면 옮겨진 것(다시 하기 등) — 붙잡지 않는다
        private const float ShardSec = 0.5f;
        private const float ShardSpeed = 7f;
        private const float ShardUp = 8f;
        private const float ShardGravity = 30f;
        private const float ShardSize = 0.22f;
        private const float WaveAlpha = 0.65f;
        private static readonly Color UltimateShardColor = new Color(1f, 0.96f, 0.88f, 1f);
        private static readonly Color ComboShardColor = new Color(0.7f, 0.92f, 1f, 1f);
        private static readonly int ColorId = Shader.PropertyToID("_Color");

        private sealed class Reaction
        {
            public Character Character;
            public SkeletonAnimation Skeleton;
            public Transform Body;
            // 멈칫 · 따라잡기
            public float StopLeft;
            public float TimeScaleBeforeStop = 1f;
            public Vector2 HeldAt;
            public Vector2 CatchUpFrom;
            public float CatchUpAge = -1f;
            // 밀려 보임
            public float KnockAge = -1f;
            public float KnockSec;
            public Vector2 KnockBy;
            // 번쩍임
            public float FlashAge = -1f;
            public float FlashSec;
            public float FlashPeak;
            public GameObject FlashObject;
            public MeshFilter FlashFilter;
            public MeshRenderer FlashRenderer;
            public MeshFilter SourceFilter;
            public MeshRenderer SourceRenderer;
            public ISkeletonRenderer Source;
            public SkeletonRendererDelegate OnMeshUpdated;
            public Material[] FlashMaterials = new Material[0];
            // 그림에 얹은 어긋남
            public bool IsOffset;
            public Vector3 LocalBeforeOffset;
        }

        private sealed class Shard
        {
            public Transform Transform;
            public SpriteRenderer Renderer;
            public Vector2 Velocity;
            public float GroundY;
            public float Spin;
            public float Age = -1f;   // 0 보다 작으면 쉬는 중
            public Color Color;
        }

        private sealed class Wave
        {
            public Transform Transform;
            public SpriteRenderer Renderer;
            public float Age = -1f;
            public float Sec;
            public float Radius;
            public HitFeelTier Tier;
        }

        private readonly List<Reaction> _reactions = new List<Reaction>(8);   // [유닛 번호]
        private readonly List<Shard> _shards = new List<Shard>(MaxShards);
        private readonly Dictionary<Texture, Material> _flashMaterials = new Dictionary<Texture, Material>();
        private readonly List<Material> _sourceMaterials = new List<Material>();
        private readonly HitFeelRecorder _recorder = new HitFeelRecorder();

        private IBattleManager _battleManager = null;
        private BattleDamageNumbers _damageNumbers = null;
        private BattleUltimateVisuals _ultimateVisuals = null;
        private HitFeelSoundPlayer _sounds = null;
        private Wave _wave = null;   // 한 번에 하나만 퍼진다
        private BigMomentBudget _bigMoments = null;
        private HitFeelSettings _settings = new HitFeelSettings();
        private Shader _flashShader = null;
        private MaterialPropertyBlock _flashBlock = null;
        private GameObject _root = null;
        private bool _built = false;
        private int _lastTick = 0;
        private int _shardCount = 0;

        // 결정타
        private Vector2 _lastDownAt = Vector2.zero;
        private bool _hasFinisher = false;
        private float _slowLeft = 0f;
        private float _timeScaleBeforeSlow = 1f;

        // 화면 흔들림
        private float _shakeAge = -1f;
        private float _shakeSec = 0f;
        private float _shakeShare = 0f;
        private Camera _shakenCamera = null;
        private Vector3 _shakeOffset = Vector3.zero;

        private float _hushLeft = 0f;

        /// <summary>맞는 순간의 조용함(0 = 평소 · 1 = 맞는 순간). 말풍선 · 예고가 이만큼 물러난다. 효과를 모두 꺼도 움직인다(읽기를 돕는 것이라 세기와 상관없다).</summary>
        public float Hush { get; private set; } = 0f;

        /// <summary>효과마다의 세기. 플레이 중에 바꾸면 다음 적중부터 바뀐다.</summary>
        public HitFeelSettings Settings
        {
            get => _settings;
            set => _settings = value ?? _settings;
        }

        /// <summary>이긴 판의 결과 창을 이만큼(실제 시간 초) 늦춘다 — 결정타의 느린 장면을 가리지 않게. 결정타를 끄면 0.</summary>
        public float VictoryResultDelaySec
        {
            get
            {
                float slowSec = HitFeelTuning.SlowSec(_settings.shockwave);
                return slowSec > 0f ? slowSec + HitFeelTuning.ResultAfterSlowSec : 0f;
            }
        }

        public void Initialize(IBattleManager battleManager, BattleDamageNumbers damageNumbers, BattleUltimateVisuals ultimateVisuals, HitFeelSoundBank soundBank, int ticksPerSecond)
        {
            _battleManager = battleManager;
            _damageNumbers = damageNumbers;
            _ultimateVisuals = ultimateVisuals;
            _bigMoments = new BigMomentBudget(ticksPerSecond);
            _flashBlock = new MaterialPropertyBlock();
            _flashShader = Shader.Find(FlashShaderName);
            if (_flashShader == null)
                Debug.LogWarning($"[BattleHitFeel] 셰이더를 찾지 못해 하얀 번쩍임을 끕니다: {FlashShaderName}");

            CreatePools();
            _sounds = new HitFeelSoundPlayer(soundBank, _root.transform);
        }

        public override void Activate()
        {
            if (_battleManager != null)
            {
                _battleManager.OnBattleEvent -= OnBattleEvent;
                _battleManager.OnBattleEvent += OnBattleEvent;
                _battleManager.OnBattleEnded -= OnBattleEnded;
                _battleManager.OnBattleEnded += OnBattleEnded;
            }

            base.Activate();
        }

        public override void Deactivate()
        {
            if (_battleManager != null)
            {
                _battleManager.OnBattleEvent -= OnBattleEvent;
                _battleManager.OnBattleEnded -= OnBattleEnded;
            }

            BeginFrame();
            EndSlow();
            _recorder.Clear();
            _hasFinisher = false;
            _shakeAge = -1f;
            for (int i = 0; i < _reactions.Count; i++)
                ClearReaction(_reactions[i]);
            for (int i = 0; i < _shards.Count; i++)
                HideShard(_shards[i]);
            HideWave();
            _sounds?.Stop();
            _hushLeft = 0f;
            Hush = 0f;

            base.Deactivate();
        }

        /// <summary>프레임의 맨 처음(다른 표현이 그림 · 카메라 자리를 읽기 전): 지난 프레임에 얹은 어긋남을 걷는다.</summary>
        public void BeginFrame()
        {
            for (int i = 0; i < _reactions.Count; i++)
            {
                var reaction = _reactions[i];
                if (!reaction.IsOffset)
                    continue;

                reaction.IsOffset = false;
                if (reaction.Body != null)
                    reaction.Body.localPosition = reaction.LocalBeforeOffset;
            }

            if (_shakeOffset != Vector3.zero)
            {
                if (_shakenCamera != null)
                    _shakenCamera.transform.position -= _shakeOffset;
                _shakeOffset = Vector3.zero;
            }
        }

        /// <summary>프레임마다: 그림을 옮기고 성향 몸짓을 얹은 뒤.</summary>
        public override void ChainUpdate()
        {
            base.ChainUpdate();
            if (!IsActive || _battleManager == null || _root == null)
                return;

            if (!_built)
                BuildReactions();

            StepSlow();
            PresentStrikes();
            PresentFinisher();

            float deltaTime = Time.deltaTime;
            for (int i = 0; i < _reactions.Count; i++)
                StepReaction(_reactions[i], deltaTime);
            for (int i = 0; i < _shards.Count; i++)
                StepShard(_shards[i], deltaTime);
            StepWave(deltaTime);
            Hush = HitFeelTuning.StepHush(Hush, _hushLeft, deltaTime);
            _hushLeft = Mathf.Max(0f, _hushLeft - deltaTime);
            if (_shakeAge >= 0f)
                _shakeAge += deltaTime;
        }

        /// <summary>LateUpdate 에서 카메라가 자리를 잡은 뒤: 흔들림을 얹는다.</summary>
        public void ChainLateUpdate()
        {
            if (!IsActive || _shakeAge < 0f)
                return;

            Vector2 shake = HitFeelTuning.Shake(_shakeAge, _shakeSec);
            if (shake == Vector2.zero)
            {
                _shakeAge = -1f;
                return;
            }

            if (_shakenCamera == null)
                _shakenCamera = Camera.main;
            if (_shakenCamera == null || !_shakenCamera.orthographic)
                return;

            _shakeOffset = shake * (_shakeShare * _shakenCamera.orthographicSize * 2f);
            _shakenCamera.transform.position += _shakeOffset;
        }

        private void OnBattleEvent(BattleEvent battleEvent)
        {
            // 틱이 되돌아갔으면 새 판(다시 하기).
            if (battleEvent.Tick < _lastTick)
            {
                _bigMoments.Reset();
                _recorder.Clear();
                _hasFinisher = false;
            }
            _lastTick = battleEvent.Tick;

            // 판이 끝난 뒤의 일은 보여 주지 않는다.
            if (_battleManager.Outcome != BattleOutcome.Ongoing)
                return;

            if (battleEvent.Kind == BattleEventKind.Down)
                _lastDownAt = battleEvent.Position;
            _recorder.Record(battleEvent);
        }

        private void OnBattleEnded(BattleOutcome outcome)
        {
            _hasFinisher = outcome == BattleOutcome.Victory;
        }

        // 이번 프레임에 모인 적중: 기사마다의 반응은 모두 보이고, 흔들림 · 충격파는 가장 센 것 하나만 낸다.
        private void PresentStrikes()
        {
            var strikes = _recorder.Strikes;
            if (strikes.Count == 0)
                return;

            _hushLeft = HitFeelTuning.HushSec;
            bool hasCombo = false;
            bool isAllyStrike = false;
            Vector2 center = Vector2.zero;
            for (int i = 0; i < strikes.Count; i++)
            {
                hasCombo |= strikes[i].IsCombo;
                center += strikes[i].Position;
                isAllyStrike |= _battleManager.TryGetUnit(strikes[i].SourceId, out var source) && source.Team == BattleTeam.Ally;
            }

            center /= strikes.Count;
            var tier = hasCombo && _bigMoments.TryTakeCombo(strikes[strikes.Count - 1].Tick) ? HitFeelTier.Combo : HitFeelTier.Ultimate;
            float stopSec = HitFeelTuning.StopSec(_settings.hitStop, tier);
            float numberScale = HitFeelTuning.NumberScale(_settings.debris);
            float numberDelay = _settings.debris == HitFeelLevel.Off ? 0f : HitFeelTuning.NumberDelaySec;

            for (int i = 0; i < strikes.Count; i++)
            {
                var strike = strikes[i];
                _damageNumbers?.ShowStrongHit(strike.TargetId, strike.Position, strike.Damage, strike.IsCombo, numberScale, numberDelay);

                Vector2 sourceAt = _battleManager.TryGetUnit(strike.SourceId, out var source) ? source.Position : center;
                if (TryGetReaction(strike.TargetId, out var target))
                {
                    StartStop(target, stopSec);
                    StartKnock(target, HitFeelTuning.KnockDirection(strike.Center ?? sourceAt, sourceAt, strike.Position));
                    StartFlash(target);
                }

                // 때린 기사: 궁극기를 쓴 기사만(호응 기사는 제 일을 하고 있다) · 돌진으로 달리는 동안은 멈추지 않는다.
                if (!strike.IsFollowUp && source != null && !source.IsCharging(strike.Tick + 1) && TryGetReaction(strike.SourceId, out var striker))
                    StartStop(striker, stopSec);

                // 한 기사가 한 프레임에 둘(궁극기 + 따라 찍기)에게 맞으면 파편은 한 번.
                if (!WasStruckBefore(strikes, i))
                    SpawnShards(strike.Position, HitFeelTuning.DebrisCount(_settings.debris, tier), strike.IsCombo ? ComboShardColor : UltimateShardColor);
            }

            // 같은 프레임에 결정타가 이어지면 그 소리 하나만 낸다.
            if (!_hasFinisher || _settings.shockwave == HitFeelLevel.Off)
                _sounds?.Play(tier, _settings.sound, isAllyStrike ? 1f : HitFeelTuning.EnemySoundShare, Time.unscaledTime);
            SpawnWave(center, tier);
            StartShake(tier, isAllyStrike ? 1f : HitFeelTuning.EnemyShakeShare);
            _recorder.Clear();
        }

        private static bool WasStruckBefore(IReadOnlyList<HitFeelStrike> strikes, int index)
        {
            for (int i = 0; i < index; i++)
            {
                if (strikes[i].TargetId == strikes[index].TargetId)
                    return true;
            }

            return false;
        }

        private void PresentFinisher()
        {
            if (!_hasFinisher)
                return;

            _hasFinisher = false;
            _hushLeft = HitFeelTuning.HushSec;
            if (_settings.shockwave == HitFeelLevel.Off)
                return;

            _sounds?.Play(HitFeelTier.Finisher, _settings.sound, 1f, Time.unscaledTime);
            SpawnWave(_lastDownAt, HitFeelTier.Finisher);
            SpawnShards(_lastDownAt, HitFeelTuning.DebrisCount(_settings.debris, HitFeelTier.Finisher), UltimateShardColor);
            StartShake(HitFeelTier.Finisher, 1f);
            StartSlow(HitFeelTuning.SlowScale(_settings.shockwave), HitFeelTuning.SlowSec(_settings.shockwave));
        }

        // ── 느린 장면(결정타) — 판이 끝난 뒤라 승패와 상관없다. 시간은 실제 시간으로 잰다 ──

        private void StartSlow(float scale, float sec)
        {
            if (sec <= 0f)
                return;

            if (_slowLeft <= 0f)
                _timeScaleBeforeSlow = Time.timeScale;
            _slowLeft = sec;
            Time.timeScale = _timeScaleBeforeSlow * scale;
        }

        private void StepSlow()
        {
            if (_slowLeft <= 0f)
                return;

            _slowLeft -= Time.unscaledDeltaTime;
            if (_slowLeft <= 0f)
            {
                _slowLeft = 0f;
                Time.timeScale = _timeScaleBeforeSlow;
            }
        }

        private void EndSlow()
        {
            if (_slowLeft <= 0f)
                return;

            _slowLeft = 0f;
            Time.timeScale = _timeScaleBeforeSlow;
        }

        // ── 흔들림 ──

        private void StartShake(HitFeelTier tier, float strength)
        {
            float share = HitFeelTuning.ShakeShare(_settings.shake, tier) * strength;
            float current = _shakeAge >= 0f ? _shakeShare * HitFeelTuning.ShakeLeft(_shakeAge, _shakeSec) : 0f;
            if (share <= current)
                return;   // 약한 것이 진행 중인 센 흔들림을 끊지 못한다

            _shakeShare = share;
            _shakeSec = HitFeelTuning.ShakeSec(tier);
            _shakeAge = 0f;
        }

        // ── 기사마다의 반응 ──

        private static void StartStop(Reaction reaction, float sec)
        {
            // 멈춰 있거나 막 풀린 기사는 다시 멈추지 않는다(이어 맞으면 버벅여 보인다).
            if (sec <= 0f || reaction.StopLeft > 0f || reaction.CatchUpAge >= 0f || reaction.Skeleton == null)
                return;

            reaction.StopLeft = sec;
            reaction.HeldAt = reaction.Character.transform.position;
            reaction.TimeScaleBeforeStop = reaction.Skeleton.timeScale;
            reaction.Skeleton.timeScale = 0f;
        }

        private void StartKnock(Reaction reaction, Vector2 direction)
        {
            float distance = HitFeelTuning.KnockDistance(_settings.knockback);
            if (distance <= 0f || reaction.KnockAge >= 0f)
                return;

            reaction.KnockAge = 0f;
            reaction.KnockSec = HitFeelTuning.KnockSec(_settings.knockback);
            reaction.KnockBy = direction * distance;
        }

        private void StartFlash(Reaction reaction)
        {
            float sec = HitFeelTuning.FlashSec(_settings.flash);
            // 이미 하얀 기사는 다시 번쩍이지 않는다(잇따라 맞으면 하얀 채로 굳어 누구인지 안 보인다).
            if (sec <= 0f || reaction.FlashObject == null || reaction.FlashAge >= 0f)
                return;

            reaction.FlashAge = 0f;
            reaction.FlashSec = sec;
            reaction.FlashPeak = HitFeelTuning.FlashPeak(_settings.flash);
        }

        private void StepReaction(Reaction reaction, float deltaTime)
        {
            if (reaction.Character == null || reaction.Body == null)
                return;

            Vector2 at = reaction.Character.transform.position;
            Vector2 offset = Vector2.zero;

            if (reaction.StopLeft > 0f)
            {
                offset = reaction.HeldAt - at;
                reaction.StopLeft -= deltaTime;
                if (reaction.StopLeft <= 0f)
                {
                    EndStop(reaction);
                    reaction.CatchUpFrom = offset;
                    reaction.CatchUpAge = 0f;
                }
            }
            else
            {
                if (reaction.CatchUpAge >= 0f)
                {
                    reaction.CatchUpAge += deltaTime;
                    offset = reaction.CatchUpFrom * HitFeelTuning.CatchUpLeft(reaction.CatchUpAge);
                    if (reaction.CatchUpAge >= HitFeelTuning.CatchUpSec)
                        reaction.CatchUpAge = -1f;
                }

                // 밀려 보임은 멈칫이 끝난 뒤에(두 효과가 따로 또렷하게).
                if (reaction.KnockAge >= 0f)
                {
                    reaction.KnockAge += deltaTime;
                    if (reaction.KnockAge >= reaction.KnockSec)
                        reaction.KnockAge = -1f;
                    else
                        offset += reaction.KnockBy.normalized * HitFeelTuning.Knock(reaction.KnockAge, reaction.KnockSec, reaction.KnockBy.magnitude);
                }
            }

            if (offset != Vector2.zero && offset.sqrMagnitude <= MaxHeldOffset * MaxHeldOffset)
            {
                reaction.IsOffset = true;
                reaction.LocalBeforeOffset = reaction.Body.localPosition;
                reaction.Body.position += (Vector3)offset;
            }

            StepFlash(reaction, deltaTime);
        }

        private void StepFlash(Reaction reaction, float deltaTime)
        {
            if (reaction.FlashAge < 0f)
                return;

            float white = HitFeelTuning.Flash(reaction.FlashAge, reaction.FlashSec, reaction.FlashPeak);
            reaction.FlashAge += deltaTime;
            if (white <= 0f)
            {
                HideFlash(reaction);
                return;
            }

            if (!reaction.FlashObject.activeSelf)
            {
                if (reaction.Source != null)
                {
                    reaction.Source.OnMeshAndMaterialsUpdated -= reaction.OnMeshUpdated;
                    reaction.Source.OnMeshAndMaterialsUpdated += reaction.OnMeshUpdated;
                }
                CopyMesh(reaction);
                reaction.FlashObject.SetActive(true);
            }

            reaction.FlashRenderer.sortingLayerID = reaction.SourceRenderer.sortingLayerID;
            reaction.FlashRenderer.sortingOrder = reaction.SourceRenderer.sortingOrder;
            _flashBlock.SetColor(ColorId, new Color(1f, 1f, 1f, white));
            reaction.FlashRenderer.SetPropertyBlock(_flashBlock);
        }

        private static void HideFlash(Reaction reaction)
        {
            reaction.FlashAge = -1f;
            if (reaction.Source != null && reaction.OnMeshUpdated != null)
                reaction.Source.OnMeshAndMaterialsUpdated -= reaction.OnMeshUpdated;
            if (reaction.FlashObject != null)
                reaction.FlashObject.SetActive(false);
        }

        private static void EndStop(Reaction reaction)
        {
            reaction.StopLeft = 0f;
            if (reaction.Skeleton != null)
                reaction.Skeleton.timeScale = reaction.TimeScaleBeforeStop;
        }

        private static void ClearReaction(Reaction reaction)
        {
            if (reaction.StopLeft > 0f)
                EndStop(reaction);
            reaction.CatchUpAge = -1f;
            reaction.KnockAge = -1f;
            HideFlash(reaction);
        }

        private bool TryGetReaction(int unitId, out Reaction reaction)
        {
            reaction = (uint)unitId < (uint)_reactions.Count ? _reactions[unitId] : null;
            return reaction != null && reaction.Character != null && reaction.Body != null;
        }

        // 기사마다 하얀 덮개를 미리 만들어 둔다(전투 중에 만들지 않게).
        private void BuildReactions()
        {
            _built = true;
            for (int unitId = 0; unitId < MaxUnits && _battleManager.TryGetUnit(unitId, out _); unitId++)
            {
                var reaction = new Reaction();
                _reactions.Add(reaction);
                if (!_battleManager.TryGetCharacter(unitId, out var character) || character.SkeletonAnimation == null)
                    continue;

                var skeleton = character.SkeletonAnimation;
                reaction.Character = character;
                reaction.Skeleton = skeleton;
                reaction.Body = skeleton.transform;
                reaction.Source = skeleton.GetComponent<ISkeletonRenderer>();
                reaction.SourceFilter = skeleton.GetComponent<MeshFilter>();
                reaction.SourceRenderer = skeleton.GetComponent<MeshRenderer>();
                if (_flashShader == null || reaction.Source == null || reaction.SourceFilter == null || reaction.SourceRenderer == null)
                    continue;

                var flashObject = new GameObject("HitFlash");
                flashObject.transform.SetParent(skeleton.transform, false);
                flashObject.SetActive(false);
                reaction.FlashFilter = flashObject.AddComponent<MeshFilter>();
                reaction.FlashRenderer = flashObject.AddComponent<MeshRenderer>();
                reaction.FlashRenderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                reaction.FlashRenderer.receiveShadows = false;
                reaction.FlashObject = flashObject;
                reaction.OnMeshUpdated = _ => CopyMesh(reaction);
            }
        }

        // 스파인이 이번 프레임에 만든 메시를 그대로 받고, 같은 아틀라스의 하얀 재질로 그린다.
        private void CopyMesh(Reaction reaction)
        {
            if (reaction.FlashFilter == null || reaction.SourceFilter == null || reaction.SourceRenderer == null)
                return;

            reaction.FlashFilter.sharedMesh = reaction.SourceFilter.sharedMesh;
            reaction.SourceRenderer.GetSharedMaterials(_sourceMaterials);
            if (reaction.FlashMaterials.Length != _sourceMaterials.Count)
                reaction.FlashMaterials = new Material[_sourceMaterials.Count];

            bool changed = false;
            for (int i = 0; i < _sourceMaterials.Count; i++)
            {
                var material = FlashMaterialFor(_sourceMaterials[i]);
                if (reaction.FlashMaterials[i] == material)
                    continue;

                reaction.FlashMaterials[i] = material;
                changed = true;
            }

            if (changed)
                reaction.FlashRenderer.sharedMaterials = reaction.FlashMaterials;
        }

        private Material FlashMaterialFor(Material source)
        {
            Texture texture = source != null ? source.mainTexture : Texture2D.whiteTexture;
            texture = texture != null ? texture : Texture2D.whiteTexture;
            if (_flashMaterials.TryGetValue(texture, out var material))
                return material;

            material = new Material(_flashShader) { name = "HitFlash (runtime)", mainTexture = texture, renderQueue = FlashRenderQueue };
            _flashMaterials.Add(texture, material);
            return material;
        }

        // ── 파편 · 충격파 ──

        private void CreatePools()
        {
            _root = new GameObject("BattleHitFeel");
            int layerId = SortingLayer.NameToID(EffectLayerName);
            var shardSprite = BattleUltimateVisuals.CreateSquareSprite();
            var waveSprite = BattleUltimateVisuals.CreateCircleSprite("HitWave", ring: true);

            for (int i = 0; i < MaxShards; i++)
            {
                var renderer = CreateRenderer("Shard", shardSprite, layerId, ShardSortingOrder);
                _shards.Add(new Shard { Transform = renderer.transform, Renderer = renderer });
            }

            var waveRenderer = CreateRenderer("Wave", waveSprite, layerId, WaveSortingOrder);
            _wave = new Wave { Transform = waveRenderer.transform, Renderer = waveRenderer };
        }

        private SpriteRenderer CreateRenderer(string name, Sprite sprite, int layerId, int sortingOrder)
        {
            var child = new GameObject(name);
            child.transform.SetParent(_root.transform, false);
            child.SetActive(false);
            var renderer = child.AddComponent<SpriteRenderer>();
            renderer.sprite = sprite;
            renderer.sortingLayerID = layerId;
            renderer.sortingOrder = sortingOrder;
            return renderer;
        }

        // 맞은 몸 가운데에서 둥글게 튀어 올랐다가 발 높이까지 떨어진다. 흩어지는 모양은 난수 없이 차례 번호로 고르게 나눈다. 쉬는 조각이 모자라면 덜 낸다.
        private void SpawnShards(Vector2 feet, int count, Color color)
        {
            const float goldenAngle = 2.39996f;
            for (int i = 0; i < _shards.Count && count > 0; i++)
            {
                var shard = _shards[i];
                if (shard.Age >= 0f)
                    continue;

                count--;
                int index = _shardCount++ & 0xFFFF;
                float angle = index * goldenAngle;
                float power = 0.3f + 0.7f * Mathf.Repeat(index * 0.7549f, 1f);   // 각도와 엮이지 않는 간격(엮이면 조각이 한 줄로 늘어선다)
                shard.Velocity = new Vector2(Mathf.Cos(angle) * ShardSpeed, ShardUp * (0.45f + 0.55f * Mathf.Abs(Mathf.Sin(angle)))) * power;
                shard.GroundY = feet.y + Mathf.Sin(angle) * 0.5f;
                shard.Spin = Mathf.Cos(angle) * -720f;
                shard.Age = 0f;
                shard.Color = color;
                shard.Transform.position = new Vector3(feet.x, feet.y + BodyCenter, 0f);
                shard.Transform.rotation = Quaternion.Euler(0f, 0f, angle * Mathf.Rad2Deg);
                float size = ShardSize * (0.7f + 0.6f * power);
                shard.Transform.localScale = new Vector3(size, size * 0.6f, 1f);
                shard.Renderer.color = color;
                shard.Transform.gameObject.SetActive(true);
            }
        }

        private static void StepShard(Shard shard, float deltaTime)
        {
            if (shard.Age < 0f || shard.Transform == null)
                return;

            shard.Age += deltaTime;
            float t = shard.Age / ShardSec;
            if (t >= 1f)
            {
                HideShard(shard);
                return;
            }

            Vector3 position = shard.Transform.position;
            shard.Velocity.y -= ShardGravity * deltaTime;
            position += (Vector3)(shard.Velocity * deltaTime);
            if (position.y <= shard.GroundY && shard.Velocity.y < 0f)
            {
                position.y = shard.GroundY;
                shard.Velocity = Vector2.zero;
            }
            else
            {
                shard.Transform.Rotate(0f, 0f, shard.Spin * deltaTime);
            }

            shard.Transform.position = position;
            shard.Renderer.color = new Color(shard.Color.r, shard.Color.g, shard.Color.b, t < 0.6f ? 1f : (1f - t) / 0.4f);
        }

        private static void HideShard(Shard shard)
        {
            shard.Age = -1f;
            if (shard.Transform != null)
                shard.Transform.gameObject.SetActive(false);
        }

        // 물결은 한 번에 하나: 퍼지는 중에 같거나 약한 것이 오면 그대로 두고(잇따라 맞는 돌진), 더 센 것이 오면 갈음한다.
        // 물결이 나오면 궁극기의 퍼지는 고리는 거둔다(동그라미가 겹치면 누가 맞았는지 안 보인다).
        private void SpawnWave(Vector2 center, HitFeelTier tier)
        {
            float radius = HitFeelTuning.WaveRadius(_settings.shockwave, tier);
            if (radius <= 0f || _wave == null)
                return;

            _ultimateVisuals?.HideRings();
            if (_wave.Age >= 0f && _wave.Tier >= tier)
                return;

            _wave.Age = 0f;
            _wave.Tier = tier;
            _wave.Sec = HitFeelTuning.WaveSec(tier);
            _wave.Radius = radius;
            _wave.Transform.position = new Vector3(center.x, center.y + BodyCenter * 0.5f, 0f);
            StepWave(0f);
            _wave.Transform.gameObject.SetActive(true);
        }

        private void StepWave(float deltaTime)
        {
            if (_wave == null || _wave.Age < 0f || _wave.Transform == null)
                return;

            _wave.Age += deltaTime;
            float t = _wave.Age / _wave.Sec;
            if (t >= 1f)
            {
                HideWave();
                return;
            }

            float eased = 1f - (1f - t) * (1f - t);
            float diameter = Mathf.Lerp(0.2f, 1f, eased) * _wave.Radius * 2f;
            _wave.Transform.localScale = new Vector3(diameter, diameter, 1f);
            _wave.Renderer.color = new Color(1f, 1f, 1f, WaveAlpha * (1f - t));
        }

        private void HideWave()
        {
            if (_wave == null)
                return;

            _wave.Age = -1f;
            if (_wave.Transform != null)
                _wave.Transform.gameObject.SetActive(false);
        }
    }
}

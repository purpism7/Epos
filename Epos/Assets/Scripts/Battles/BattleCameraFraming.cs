using UnityEngine;

using Battles.Simulation;
using Characters;
using Commons;
using Managers;

namespace Battles
{
    /// <summary>
    /// 싸움을 담는 카메라(표현 전용 ⚑) — 기사끼리 맞붙는 판(양 편 모두 플레이어 캐릭터)에서 서 있는 유닛 모두를 한 화면에 담고, 그 안에서 가장 가까이 다가간다.
    /// 원리(배운 원리 2절): 왼쪽 아군 · 오른쪽 적이 한 화면에 함께 읽혀야 한다(아군만 따라가지 않는다) · 크기는 화면 세로에 대한 비율로(2-4) ·
    /// 양옆 초상화 띠 안쪽에 담는다(2-5) · 카메라는 아껴 움직인다(2-3 — 부드럽게 · 작은 흔들림은 무시).
    /// - 가장 가까이: 가장 큰 기사의 키가 화면 세로의 MaxUnitScreenShare 를 넘지 않는 데까지.
    /// - 가장 멀리: 장면에 놓인 카메라의 처음 크기(장면이 정한 전체 화면)까지.
    /// - 첫 프레임은 바로 맞추고, 그 뒤로는 부드럽게 따라간다(멀어질 때는 빨리 · 다가갈 때는 천천히 — 유닛이 화면 밖으로 나가지 않게). 다시 하기도 부드럽게 따라간다.
    /// 시뮬은 모른다(읽기만).
    /// </summary>
    public sealed class BattleCameraFraming : Entity
    {
        // ── ⚑ 임시값 ──
        public const float DefaultMaxUnitScreenShare = 0.15f;   // 기사 키 ÷ 화면 세로의 상한(통의 선례: 싸움을 따라가는 카메라로 10~11% → 14~16%) — 20%는 너무 가깝다(12-19 플레이 판정)
        private const float MinUnitScreenShare = 0.05f;
        private const float MaxUnitScreenShareLimit = 0.5f;
        public const float SideUiShare = 0.11f;          // 양옆 초상화 띠가 덮는 화면 가로의 몫(한쪽)
        private const float MarginX = 0.8f;              // 그림 상자 둘레 여유(유니티 단위)
        private const float MarginY = 0.6f;
        private const float HeadRoom = 1.2f;             // 머리 위 여유(HP 바 · 말풍선)
        private const float WidthPerHeight = 0.32f;      // 그림 반 너비 ÷ 키(기사 그림 2.8 × 4.4 에서)
        private const float FallbackHeight = 3.3f;       // 그림 높이를 못 읽으면
        private const float MoveSec = 0.45f;
        private const float ZoomOutSec = 0.3f;
        private const float ZoomInSec = 1.0f;
        private const float SizeDeadZone = 0.04f;        // 크기 차이가 이 비율보다 작으면 그대로(숨 쉬듯 떨지 않게)

        private IBattleManager _battleManager = null;
        private Camera _camera = null;
        private float _maxSize = 0f;
        private float _unitHeight = 0f;
        private bool _hasFramed = false;
        private bool _wasBattleOver = false;
        private Vector2 _moveVelocity = Vector2.zero;
        private float _sizeVelocity = 0f;
        private float _maxUnitScreenShare = DefaultMaxUnitScreenShare;

        /// <summary>가장 가까이 다가갔을 때 기사 키 ÷ 화면 세로. 플레이 중에 바꿔도 부드럽게 따라간다(잘못된 값은 기본값 · 범위 안으로).</summary>
        public float MaxUnitScreenShare
        {
            get => _maxUnitScreenShare;
            set => _maxUnitScreenShare = float.IsNaN(value) || float.IsInfinity(value)
                ? DefaultMaxUnitScreenShare
                : Mathf.Clamp(value, MinUnitScreenShare, MaxUnitScreenShareLimit);
        }

        /// <summary>이 판을 이 카메라가 맡는가(기사끼리 맞붙는 판 · 켜 둠). Initialize 때 한 번 정한다.</summary>
        public bool IsFramingBattle { get; private set; } = false;

        public void Initialize(IBattleManager battleManager, bool enabled)
        {
            _battleManager = battleManager;
            IsFramingBattle = enabled && battleManager != null && IsKnightBattle(battleManager);
        }

        /// <summary>LateUpdate 에서(캐릭터 그림을 옮긴 뒤).</summary>
        public void ChainLateUpdate()
        {
            if (!IsActive || !IsFramingBattle)
                return;

            if (_camera == null)
            {
                _camera = Camera.main;
                if (_camera == null || !_camera.orthographic)
                    return;

                _maxSize = _camera.orthographicSize;
            }

            // 다시 하기: 앞 판의 끝자리에서 미끄러져 오지 않고 새 판의 자리에서 바로 시작한다.
            // 다시 한 프레임에는 캐릭터가 아직 앞 판의 자리에 있어(다음 프레임에 옮겨진다) 한 프레임 기다린다.
            bool isBattleOver = _battleManager.Outcome != BattleOutcome.Ongoing;
            bool isRestarted = _wasBattleOver && !isBattleOver;
            _wasBattleOver = isBattleOver;
            if (isRestarted)
            {
                _hasFramed = false;
                return;
            }

            if (!TryGetFightBox(out Vector2 min, out Vector2 max, out float tallest))
                return;

            if (_unitHeight <= 0f)
                _unitHeight = tallest;

            float aspect = Mathf.Max(0.1f, _camera.aspect);
            float usableWidthShare = Mathf.Max(0.2f, 1f - (SideUiShare + ScreenSafeArea.SideInsetShare) * 2f);
            float sizeForHeight = (max.y - min.y) * 0.5f;
            float sizeForWidth = (max.x - min.x) * 0.5f / (aspect * usableWidthShare);
            float minSize = Mathf.Min(_maxSize, _unitHeight / (2f * _maxUnitScreenShare));
            float targetSize = Mathf.Clamp(Mathf.Max(sizeForHeight, sizeForWidth), minSize, _maxSize);
            Vector2 targetCenter = (min + max) * 0.5f;

            var cameraTransform = _camera.transform;
            float z = cameraTransform.position.z;
            if (!_hasFramed)
            {
                // 첫 프레임은 바로 맞춘다.
                _hasFramed = true;
                _moveVelocity = Vector2.zero;
                _sizeVelocity = 0f;
                _camera.orthographicSize = targetSize;
                cameraTransform.position = new Vector3(targetCenter.x, targetCenter.y, z);
                return;
            }

            // 일시정지: SmoothDamp 는 흐른 시간이 0 이면 빠르기를 0 ÷ 0 으로 셈해 자리가 숫자가 아니게 된다.
            float deltaTime = Time.deltaTime;
            if (deltaTime <= 0f)
                return;

            float size = _camera.orthographicSize;
            if (Mathf.Abs(targetSize - size) < size * SizeDeadZone)
                targetSize = size;

            _camera.orthographicSize = Mathf.SmoothDamp(size, targetSize, ref _sizeVelocity, targetSize > size ? ZoomOutSec : ZoomInSec,
                Mathf.Infinity, deltaTime);

            Vector2 position = cameraTransform.position;
            Vector2 next = Vector2.SmoothDamp(position, targetCenter, ref _moveVelocity, MoveSec, Mathf.Infinity, deltaTime);
            cameraTransform.position = new Vector3(next.x, next.y, z);
        }

        // 서 있는(쓰러지지 않은) 유닛 모두의 그림 상자(발 · 머리 · 반 너비 + 여유). 없으면 false. tallest = 가장 큰 그림의 키.
        private bool TryGetFightBox(out Vector2 min, out Vector2 max, out float tallest)
        {
            min = new Vector2(float.MaxValue, float.MaxValue);
            max = new Vector2(float.MinValue, float.MinValue);
            tallest = 0f;
            bool any = false;

            for (int unitId = 0; _battleManager.TryGetUnit(unitId, out BattleUnit unit); unitId++)
            {
                if (unit.IsDown || !_battleManager.TryGetCharacter(unitId, out Character character))
                    continue;

                Vector3 feet = character.transform.position;
                float height = character.TryGetVisualTop(out float topY) ? Mathf.Max(0.1f, topY - feet.y) : FallbackHeight;
                float halfWidth = height * WidthPerHeight;
                tallest = Mathf.Max(tallest, height);

                min.x = Mathf.Min(min.x, feet.x - halfWidth - MarginX);
                max.x = Mathf.Max(max.x, feet.x + halfWidth + MarginX);
                min.y = Mathf.Min(min.y, feet.y - MarginY);
                max.y = Mathf.Max(max.y, feet.y + height + HeadRoom);
                any = true;
            }

            return any;
        }

        // 양 편 모두에 플레이어 캐릭터(기사)가 있는 판인가(몬스터 판은 조종하는 기사를 따라가는 옛 카메라).
        private static bool IsKnightBattle(IBattleManager battleManager)
        {
            bool allyKnight = false;
            bool enemyKnight = false;
            for (int unitId = 0; battleManager.TryGetUnit(unitId, out BattleUnit unit); unitId++)
            {
                if (!battleManager.TryGetCharacter(unitId, out Character character) || character is not PlayerCharacter)
                    continue;

                if (unit.Team == BattleTeam.Ally)
                    allyKnight = true;
                else
                    enemyKnight = true;
            }

            return allyKnight && enemyKnight;
        }
    }
}

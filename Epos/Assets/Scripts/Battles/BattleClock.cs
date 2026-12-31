using System.Collections.Generic;
using UnityEngine;

using Battles.Simulation;
using Commons;
using Managers;

namespace Battles
{
    /// <summary>
    /// 전투의 시간 빠르기(보기 도구 — 배속 · 일시정지 · 결정타의 느린 장면). Time.timeScale 을 바꾸는 곳은 여기뿐이라 셋이 서로의 값을 덮지 않는다.
    /// 틱을 얼마나 빨리 내주는가만 바뀐다 — 시뮬은 빠르기를 모르고, 같은 판은 어느 배속에서도 같게 끝난다.
    /// </summary>
    public sealed class BattleClock : Entity
    {
        /// <summary>고를 수 있는 배속 ⚑. 팀 합의는 «최대 8배»인데, 3대3 한 판은 18초쯤이라 8배면 2초 남짓에 끝나 4배까지만 둔다.</summary>
        public static readonly IReadOnlyList<int> Speeds = new[] { 1, 2, 4 };

        // 고른 배속은 다시 하기 · 편성 바꾸기(장면을 다시 읽음) 뒤에도 남는다.
        private static int _speedIndex = 0;

        private IBattleManager _battleManager = null;
        private bool _isTeamBattle = false;
        private float _slowScale = 1f;
        private float _slowLeftSec = 0f;
        private float _appliedScale = 1f;

        /// <summary>잠깐 떴다 사라지는 읽을거리(궁극기 이름표 · 방침 안내)가 쓸 흐른 시간. 배속에서도 읽을 시간이 남는다.</summary>
        public static float ReadingDeltaTime => ReadingDelta(Time.deltaTime, Time.timeScale);

        public int Speed => Speeds[_speedIndex];
        public bool IsPaused { get; private set; } = false;
        public bool IsFighting => _battleManager != null && _battleManager.Outcome == BattleOutcome.Ongoing;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        private static void ResetStatics()
        {
            _speedIndex = 0;
        }

        public void Initialize(IBattleManager battleManager)
        {
            _battleManager = battleManager;
            // 배속 단추가 없는 판(한 명을 조종)에는 앞 판에서 고른 배속이 따라오지 않게.
            _isTeamBattle = BattleHudParts.IsTeamBattle(battleManager);
        }

        public override void Deactivate()
        {
            IsPaused = false;
            EndSlow();
            Apply(1f);

            base.Deactivate();
        }

        /// <summary>프레임의 맨 끝에서: 이 프레임에 바뀐 것을 모아 다음 프레임의 빠르기를 정한다.</summary>
        public override void ChainUpdate()
        {
            base.ChainUpdate();
            if (!IsActive)
                return;

            bool isFighting = IsFighting;
            if (isFighting)
                EndSlow();
            else
                IsPaused = false;

            Apply(ScaleOf(isFighting, IsPaused, _isTeamBattle ? Speed : Speeds[0], _slowScale));

            if (_slowLeftSec > 0f)
            {
                _slowLeftSec -= Time.unscaledDeltaTime;
                if (_slowLeftSec <= 0f)
                    EndSlow();
            }
        }

        public void TogglePause()
        {
            IsPaused = IsFighting && !IsPaused;
        }

        /// <summary>다음 배속으로(끝이면 처음으로). 멈춰 있었으면 다시 흐른다.</summary>
        public void CycleSpeed()
        {
            _speedIndex = (_speedIndex + 1) % Speeds.Count;
            IsPaused = false;
        }

        /// <summary>판이 끝난 뒤의 느린 장면. sec 는 실제 시간(배속과 상관없다).</summary>
        public void StartSlow(float scale, float sec)
        {
            if (sec <= 0f)
                return;

            _slowScale = Mathf.Clamp01(scale);
            _slowLeftSec = sec;
        }

        public void EndSlow()
        {
            _slowScale = 1f;
            _slowLeftSec = 0f;
        }

        /// <summary>싸우는 동안은 멈춤 · 배속만, 끝난 뒤에는 느린 장면만 듣는다(배속 4에서 느린 장면이 보통 빠르기로 보이지 않게).</summary>
        public static float ScaleOf(bool isFighting, bool isPaused, int speed, float slowScale)
        {
            if (!isFighting)
                return slowScale;

            return isPaused ? 0f : speed;
        }

        /// <summary>빠를 때만 실제 시간으로 되돌린다 — 멈추면 함께 멈추고(0), 느린 장면이면 함께 느려진다.</summary>
        public static float ReadingDelta(float deltaTime, float timeScale) => deltaTime / Mathf.Max(1f, timeScale);

        private void Apply(float scale)
        {
            if (Mathf.Approximately(scale, _appliedScale))
                return;

            _appliedScale = scale;
            Time.timeScale = scale;
        }
    }
}

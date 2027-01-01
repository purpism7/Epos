using TMPro;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.InputSystem;
using UnityEngine.UI;

using Commons;
using Managers;

namespace Battles
{
    /// <summary>
    /// 전투 중 일시정지 · 배속 단추(보기 도구). 방침 단추의 오른쪽 · 누르거나 Space(멈춤) · Tab(배속).
    /// 멈춘 동안에도 방침은 바꿀 수 있다(다시 흐르면 그때부터 움직인다). 끝난 판에서는 숨는다.
    /// 크기 · 색 · 자리는 ⚑ 임시값(1920×1080 기준).
    /// </summary>
    public sealed class BattleClockHud : Entity
    {
        // ── ⚑ 임시값 ──
        private const float PolicyGap = 24f;         // 방침 단추 셋과의 사이
        private const float PauseWidth = 96f;
        private const float SpeedWidth = 140f;
        private const float NoticeTop = 64f;

        private static readonly Vector2 BottomCenter = new Vector2(0.5f, 0f);
        private static readonly Vector2 TopCenter = new Vector2(0.5f, 1f);
        private static readonly Vector2 Middle = new Vector2(0.5f, 0.5f);

        private BattleClock _clock = null;
        private GameObject _root = null;
        private RectTransform _safeArea = null;
        private Image _pauseButton = null;
        private GameObject _pauseIcon = null;
        private GameObject _playIcon = null;
        private Image _speedButton = null;
        private TextMeshProUGUI _speedLabel = null;
        private GameObject _notice = null;
        // 이미 그려 둔 상태(바뀔 때만 다시 쓴다).
        private int _shownSpeed = 0;
        private bool _shownPaused = false;

        public void Initialize(IBattleManager battleManager, BattleClock clock, TMP_FontAsset font)
        {
            _clock = clock;
            if (_root != null || clock == null || !BattleHudParts.IsTeamBattle(battleManager))
                return;

            BattlePolicyHud.EnsureEventSystem();
            Build(font);
            Refresh();
        }

        public override void Deactivate()
        {
            if (_root != null)
                _root.SetActive(false);

            base.Deactivate();
        }

        public override void ChainUpdate()
        {
            base.ChainUpdate();
            if (!IsActive || _root == null)
                return;

            bool isFighting = _clock.IsFighting;
            if (_root.activeSelf != isFighting)
                _root.SetActive(isFighting);
            if (!isFighting)
                return;

            var keyboard = Keyboard.current;
            if (keyboard != null && keyboard.spaceKey.wasPressedThisFrame)
                _clock.TogglePause();
            else if (keyboard != null && keyboard.tabKey.wasPressedThisFrame)
                _clock.CycleSpeed();

            if (_clock.Speed != _shownSpeed || _clock.IsPaused != _shownPaused)
                Refresh();
        }

        private void Refresh()
        {
            _shownSpeed = _clock.Speed;
            _shownPaused = _clock.IsPaused;

            _speedLabel.text = $"{_shownSpeed}배속";
            _speedButton.color = _shownSpeed > BattleClock.Speeds[0] ? BattleHudParts.ActiveButtonColor : BattleHudParts.ButtonColor;
            _pauseButton.color = _shownPaused ? BattleHudParts.ActiveButtonColor : BattleHudParts.ButtonColor;
            _pauseIcon.SetActive(!_shownPaused);
            _playIcon.SetActive(_shownPaused);
            _notice.SetActive(_shownPaused);
        }

        // ── 만들기 ──

        private void Build(TMP_FontAsset font)
        {
            _root = BattleHudParts.CreateCanvas("BattleClockHud");
            _safeArea = ScreenSafeArea.Create(_root.transform);

            float left = BattlePolicyHud.TotalWidth * 0.5f + PolicyGap;
            _pauseButton = CreateButton("Pause", left, PauseWidth, () => _clock.TogglePause());
            _pauseIcon = CreatePauseIcon(_pauseButton.transform);
            _playIcon = CreatePlayIcon(_pauseButton.transform);

            _speedButton = CreateButton("Speed", left + PauseWidth + BattleHudParts.ButtonGap, SpeedWidth, () => _clock.CycleSpeed());
            _speedLabel = BattleHudParts.CreateText("Label", _speedButton.transform, font, 32f, Middle, Vector2.zero, new Vector2(SpeedWidth, BattleHudParts.ButtonHeight));

            var notice = BattleHudParts.CreateImage("PausedNotice", _safeArea, BattleHudParts.ButtonColor, TopCenter, new Vector2(0f, -NoticeTop), new Vector2(200f, 56f));
            BattleHudParts.CreateText("Label", notice.transform, font, 32f, Middle, Vector2.zero, new Vector2(200f, 56f)).text = "일시정지";
            _notice = notice.gameObject;
        }

        // left = 화면 가운데에서 단추의 왼쪽 끝까지.
        private Image CreateButton(string name, float left, float width, UnityAction onClick)
        {
            return BattleHudParts.CreateButton(name, _safeArea, BattleHudParts.ButtonColor, BottomCenter,
                new Vector2(left + width * 0.5f, BattleHudParts.ButtonBottomMargin), new Vector2(width, BattleHudParts.ButtonHeight), onClick);
        }

        // 글꼴에 없는 그림 글자(⏸ ▶)라 네모로 그린다.
        private static GameObject CreatePauseIcon(Transform parent)
        {
            var icon = CreateIconRoot("PauseIcon", parent);
            BattleHudParts.CreateImage("Left", icon.transform, Color.white, Middle, new Vector2(-9f, 0f), new Vector2(9f, 34f));
            BattleHudParts.CreateImage("Right", icon.transform, Color.white, Middle, new Vector2(9f, 0f), new Vector2(9f, 34f));
            return icon;
        }

        // 세모: 오른쪽으로 갈수록 낮아지는 가는 줄들(화면 크기에 따라 줄 사이가 벌어지지 않게 조금씩 겹친다).
        private static GameObject CreatePlayIcon(Transform parent)
        {
            const int columns = 16;
            const float width = 2f;
            const float overlap = 1f;
            const float height = 36f;

            var icon = CreateIconRoot("PlayIcon", parent);
            for (int i = 0; i < columns; i++)
            {
                float x = (i - (columns - 1) * 0.5f) * width + 2f;
                BattleHudParts.CreateImage("Column", icon.transform, Color.white, Middle, new Vector2(x, 0f), new Vector2(width + overlap, height * (1f - (i + 0.5f) / columns)));
            }

            return icon;
        }

        private static GameObject CreateIconRoot(string name, Transform parent)
        {
            var icon = new GameObject(name, typeof(RectTransform));
            icon.transform.SetParent(parent, false);
            return icon;
        }
    }
}

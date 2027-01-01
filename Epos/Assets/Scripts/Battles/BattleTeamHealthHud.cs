using UnityEngine;
using UnityEngine.UI;

using Commons;
using Managers;

namespace Battles
{
    /// <summary>
    /// 위 가운데의 «팀 체력 대 체력» 줄(🔵 전투 1초 층 넷의 첫째). 가운데에서 왼쪽 = 우리 편 · 오른쪽 = 적 — 남은 만큼 길고, 긴 쪽이 앞선 쪽이다.
    /// 숫자는 두지 않는다(시험판에서 통과한 꼴 — 길이로 견준다). 크기 · 색 · 자리는 ⚑ 임시값(1920×1080 기준).
    /// </summary>
    public sealed class BattleTeamHealthHud : Entity
    {
        // ── ⚑ 임시값 ──
        private const float TopMargin = 12f;
        private const float BarLength = 560f;        // 한쪽(양옆 초상화 띠에 닿지 않게 — 4:3 화면에서도)
        private const float BarHeight = 18f;
        private const float CenterGap = 6f;          // 두 줄 사이
        private const float Frame = 3f;
        private const float FollowPerSec = 1.5f;     // 줄어드는 빠르기(줄 전체 = 1)

        private static readonly Color FrameColor = new Color(0.05f, 0.06f, 0.09f, 0.85f);
        private static readonly Vector2 TopCenter = new Vector2(0.5f, 1f);

        private sealed class Bar
        {
            public RectTransform Fill;
            public float Shown = 1f;
        }

        private IBattleManager _battleManager = null;
        private GameObject _root = null;
        private RectTransform _safeArea = null;
        private Bar _ally = null;
        private Bar _enemy = null;

        public void Initialize(IBattleManager battleManager)
        {
            _battleManager = battleManager;
            if (_root != null || !BattleHudParts.IsTeamBattle(battleManager))
                return;

            _root = BattleHudParts.CreateCanvas("BattleTeamHealthHud");
            _safeArea = ScreenSafeArea.Create(_root.transform);
            BattleHudParts.CreateImage("Frame", _safeArea, FrameColor, TopCenter, new Vector2(0f, Frame - TopMargin),
                new Vector2(BarLength * 2f + CenterGap + Frame * 2f, BarHeight + Frame * 2f));
            _ally = CreateBar("Ally", BattleHudParts.AllyColor, -1f);
            _enemy = CreateBar("Enemy", BattleHudParts.EnemyColor, 1f);
        }

        public override void Activate()
        {
            if (_root != null)
                _root.SetActive(true);

            base.Activate();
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

            var share = new TeamHealthShare();
            for (int unitId = 0; _battleManager.TryGetUnit(unitId, out var unit); unitId++)
                share.Add(unit.Team, unit.Hp, unit.MaxHp);

            float step = FollowPerSec * Time.deltaTime;
            Follow(_ally, share.Ally, step);
            Follow(_enemy, share.Enemy, step);
        }

        private static void Follow(Bar bar, float share, float step)
        {
            if (Mathf.Approximately(bar.Shown, share))
                return;

            bar.Shown = Mathf.MoveTowards(bar.Shown, share, step);
            bar.Fill.sizeDelta = new Vector2(BarLength * bar.Shown, BarHeight);
        }

        // side = 왼쪽 -1 · 오른쪽 +1. 채움은 가운데 끝에 붙어 있어 바깥쪽부터 줄어든다.
        private Bar CreateBar(string name, Color color, float side)
        {
            var fill = BattleHudParts.CreateImage(name, _safeArea, color, TopCenter, Vector2.zero, new Vector2(BarLength, BarHeight)).rectTransform;
            fill.pivot = new Vector2(side < 0f ? 1f : 0f, 1f);
            fill.anchoredPosition = new Vector2(side * CenterGap * 0.5f, -TopMargin);
            return new Bar { Fill = fill };
        }
    }
}

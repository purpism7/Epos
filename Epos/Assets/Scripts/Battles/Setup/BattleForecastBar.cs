using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace Battles.Setup
{
    /// <summary>
    /// 편성 화면 위쪽의 «예상» 줄(표시만 — 전투 결과에 영향이 없다): 왼쪽 = 우리 · 오른쪽 = 적으로 맞붙은 막대 하나와 낱말 하나(유리 · 비등 · 불리).
    /// 좌우는 전투 중의 «팀 체력 대 체력» 줄과 같고, 색은 아래 기사 카드와 같다. 편성 · 방침 · 임무 · 성향을 바꾸면 다시 셈해 막대가 움직인다.
    /// 셈은 프레임마다 조금씩 나눠 하고, 끝날 때까지는 앞의 막대를 둔 채 낱말만 흐리게 한다. 크기 · 색 · 자리는 ⚑ 임시값(1920×1080 기준).
    /// </summary>
    public sealed class BattleForecastBar : MonoBehaviour
    {
        // ── ⚑ 임시값 ──
        private const float Top = 44f;
        private const float TitleX = 580f;
        private const float TitleWidth = 90f;
        private const float BarX = 680f;
        private const float BarWidth = 1000f;
        private const float BarHeight = 32f;
        private const float Frame = 3f;
        private const float SideTextPad = 12f;
        private const float MiddleMarkWidth = 3f;
        private const float WordX = 1700f;
        private const float WordWidth = 160f;
        private const float WordHeight = 52f;

        private const float FollowPerSec = 1.2f;            // 막대가 움직이는 빠르기(막대 전체 = 1)
        private const float FrameBudgetSec = 0.006f;        // 한 프레임에 셈에 쓰는 시간
        private const int TicksPerStep = 30;                // 이만큼 돌릴 때마다 시간을 본다
        private const float PendingAlpha = 0.35f;

        private static readonly Vector2 TopLeft = new Vector2(0f, 1f);
        private static readonly Color FrameColor = new Color(0f, 0f, 0f, 0.55f);
        private static readonly Color AllyColor = new Color(0.18f, 0.39f, 0.78f, 1f);      // 아래 기사 카드와 같은 밝기
        private static readonly Color EnemyColor = new Color(0.55f, 0.19f, 0.2f, 1f);
        private static readonly Color MiddleMarkColor = new Color(1f, 1f, 1f, 0.7f);
        private static readonly Color DimTextColor = new Color(1f, 1f, 1f, 0.55f);
        private static readonly Color FavorableColor = new Color(0.62f, 0.81f, 1f, 1f);
        private static readonly Color EvenColor = Color.white;
        private static readonly Color UnfavorableColor = new Color(1f, 0.7f, 0.66f, 1f);

        private BattleSetupForecaster _forecaster = null;
        private BattleForecast _forecast = null;
        private RectTransform _board = null;
        private RectTransform _allyFill = null;
        private TextMeshProUGUI _word = null;
        private float _shownShare = 0.5f;
        private float _targetShare = 0.5f;

        /// <param name="board">1920×1080 판(왼쪽 위 기준으로 그린다).</param>
        public void Initialize(RectTransform board, BattleSetupForecaster forecaster, TMP_FontAsset font)
        {
            _forecaster = forecaster;
            _board = board;

            CreateText("Title", font, 30f, DimTextColor, TitleX, TitleWidth, TextAlignmentOptions.Left).text = "예상";

            CreateBox("Frame", FrameColor, BarX - Frame, BarWidth + Frame * 2f, BarHeight + Frame * 2f);
            CreateBox("Enemy", EnemyColor, BarX, BarWidth, BarHeight);
            _allyFill = CreateBox("Ally", AllyColor, BarX, BarWidth * _shownShare, BarHeight).rectTransform;
            CreateBox("Middle", MiddleMarkColor, BarX + (BarWidth - MiddleMarkWidth) * 0.5f, MiddleMarkWidth, BarHeight + Frame * 2f);
            CreateText("AllySide", font, 20f, Color.white, BarX + SideTextPad, BarWidth * 0.5f, TextAlignmentOptions.Left).text = "우리";
            CreateText("EnemySide", font, 20f, Color.white, BarX + BarWidth * 0.5f - SideTextPad, BarWidth * 0.5f, TextAlignmentOptions.Right).text = "적";

            _word = CreateText("Word", font, 42f, EvenColor, WordX, WordWidth, TextAlignmentOptions.Center);
        }

        /// <summary>고른 것이 바뀌었다 — 처음부터 다시 셈한다. 고른 기사가 없으면 줄을 감춘다.</summary>
        public void Refresh(BattleSetupSelection selection)
        {
            _forecast = _forecaster?.Begin(selection);
            _board.gameObject.SetActive(_forecast != null);
            _word.alpha = PendingAlpha;
        }

        private void Update()
        {
            if (_forecast != null)
                Calculate();

            if (Mathf.Approximately(_shownShare, _targetShare))
                return;

            _shownShare = Mathf.MoveTowards(_shownShare, _targetShare, FollowPerSec * Time.unscaledDeltaTime);
            _allyFill.sizeDelta = new Vector2(BarWidth * _shownShare, BarHeight);
        }

        private void Calculate()
        {
            double endTime = Time.realtimeSinceStartupAsDouble + FrameBudgetSec;
            while (!_forecast.IsDone && Time.realtimeSinceStartupAsDouble < endTime)
                _forecast.Advance(TicksPerStep);

            if (!_forecast.IsDone)
                return;

            _targetShare = _forecast.AllyShare;
            (_word.text, _word.color) = WordOf(_forecast.Grade);
            _forecast = null;
        }

        private static (string, Color) WordOf(ForecastGrade grade) => grade switch
        {
            ForecastGrade.Favorable => ("유리", FavorableColor),
            ForecastGrade.Unfavorable => ("불리", UnfavorableColor),
            _ => ("비등", EvenColor),
        };

        // 줄의 한가운데(세로)를 맞춘다.
        private Image CreateBox(string name, Color color, float x, float width, float height)
        {
            return BattleHudParts.CreateImage(name, _board, color, TopLeft, new Vector2(x, -Top + (height - BarHeight) * 0.5f), new Vector2(width, height));
        }

        private TextMeshProUGUI CreateText(string name, TMP_FontAsset font, float fontSize, Color color, float x, float width, TextAlignmentOptions alignment)
        {
            var text = BattleHudParts.CreateText(name, _board, font, fontSize, TopLeft,
                new Vector2(x, -Top + (WordHeight - BarHeight) * 0.5f), new Vector2(width, WordHeight));
            text.color = color;
            text.alignment = alignment;
            return text;
        }
    }
}

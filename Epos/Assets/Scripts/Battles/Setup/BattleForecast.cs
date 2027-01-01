using System;
using UnityEngine;

using Battles.Simulation;

namespace Battles.Setup
{
    /// <summary>전투 전 예상 한 낱말(확정 원리 3절 «유리 / 비등 / 불리 막대» ⚑).</summary>
    public enum ForecastGrade
    {
        Unfavorable,
        Even,
        Favorable,
    }

    /// <summary>
    /// 전투 전 예상(순수 — 장면 · 화면을 모른다): 지금 편성과 조금씩 다른 판 여럿을 화면 없이 끝까지 돌려, 끝났을 때 남은 체력의 차이를 모은다.
    /// 이긴 판의 수로 그리면 한 판에 막대가 크게 튄다 — 남은 체력의 차이가 더 고르고 진짜 승패와도 더 잘 맞았다(247 편성에서 잼).
    /// 한꺼번에 돌리면 화면이 멈추므로 Advance 로 조금씩 나아간다. 나눠 돌려도 답은 같다.
    /// </summary>
    public sealed class BattleForecast
    {
        // ── ⚑ 임시값 ──
        private const float MarginScale = 1.5f;      // 남은 체력의 차이를 막대 길이로 키우는 배수
        private const float EvenBand = 0.14f;        // 가운데에서 이만큼까지는 «비등»(855판에서 진짜로 이긴 몫: 불리 10% · 비등 49% · 유리 89%)

        private readonly Func<int, BattleSimulation> _createBattle;
        private readonly int _battleCount;
        private readonly int _maxTicks;

        private BattleSimulation _battle = null;
        private int _finishedCount = 0;
        private float _marginSum = 0f;

        /// <param name="createBattle">몇 번째 판인지(0부터)를 받아 그 판을 차린다.</param>
        /// <param name="maxTicks">한 판을 이만큼 돌려도 끝나지 않으면 그때 남은 체력으로 셈한다.</param>
        public BattleForecast(Func<int, BattleSimulation> createBattle, int battleCount, int maxTicks)
        {
            _createBattle = createBattle ?? throw new ArgumentNullException(nameof(createBattle));
            _battleCount = Mathf.Max(1, battleCount);
            _maxTicks = Mathf.Max(1, maxTicks);
        }

        public bool IsDone => _finishedCount >= _battleCount;

        /// <summary>우리 쪽으로 기운 정도(0 = 불리 · 0.5 = 비등 · 1 = 유리). 끝난 판까지의 값이고, 끝난 판이 없으면 0.5.</summary>
        public float AllyShare => _finishedCount > 0 ? Mathf.Clamp01(0.5f + 0.5f * MarginScale * _marginSum / _finishedCount) : 0.5f;

        public ForecastGrade Grade => AllyShare >= 0.5f + EvenBand ? ForecastGrade.Favorable
            : AllyShare <= 0.5f - EvenBand ? ForecastGrade.Unfavorable
            : ForecastGrade.Even;

        /// <summary>ticks 만큼 더 돌린다. 모두 끝났으면 아무것도 하지 않는다.</summary>
        public void Advance(int ticks)
        {
            for (int i = 0; i < ticks && !IsDone; i++)
            {
                _battle ??= _createBattle(_finishedCount);
                _battle.Tick();
                if (_battle.CurrentTick < _maxTicks && BattleOutcomeJudge.Evaluate(_battle.Units) == BattleOutcome.Ongoing)
                    continue;

                _marginSum += MarginOf(_battle);
                _finishedCount++;
                _battle = null;
            }
        }

        // 남은 체력의 차이(우리 − 적 · −1~1).
        private static float MarginOf(BattleSimulation battle)
        {
            var share = new TeamHealthShare();
            foreach (var unit in battle.Units)
                share.Add(unit.Team, unit.Hp, unit.MaxHp);

            return share.Ally - share.Enemy;
        }
    }
}

using System.Collections.Generic;

using Battles.Simulation;

namespace Battles
{
    /// <summary>
    /// «지금 위험한 한 쌍»(🔵 전투 1초 층 — 체력이 가장 낮은 우리 기사 ↔ 그를 노리는 적 · 없으면 없음). 순수 셈 — 시뮬을 읽기만 한다.
    /// 체력은 몫(지금 ÷ 최대)으로 견주고 같으면 번호가 작은 기사 · 노리는 적이 여럿이면 가장 가까운 적(시험판과 같다). 물러서는 적은 노리는 것으로 치지 않는다.
    /// 아무도 다치지 않았으면 없다 ⚑. 붙어 싸우면 «가장 가까운 적»이 자꾸 뒤바뀌므로, 고른 적이 계속 노리는 동안에는 그 적을 지킨다 ⚑.
    /// </summary>
    public sealed class DangerPair
    {
        private int _sinceTick;

        public int AllyId { get; private set; } = BattleUnit.NoId;
        public int EnemyId { get; private set; } = BattleUnit.NoId;
        public bool Exists => AllyId != BattleUnit.NoId;

        /// <param name="units">판의 모든 유닛([유닛 번호]).</param>
        /// <param name="keepTicks">새로 고른 쌍은 이만큼은 지킨다(두 기사의 체력이 엎치락뒤치락해도 깜빡이지 않게).</param>
        public void Advance(IReadOnlyList<BattleUnit> units, int now, int keepTicks)
        {
            bool isNewBattle = now < _sinceTick;   // 다시 하기로 틱이 처음으로 돌아감
            var weakest = WeakestAlly(units);
            if (Exists && !isNewBattle && IsThreat(units[EnemyId], units[AllyId]) &&
                (weakest == units[AllyId] || now - _sinceTick < keepTicks))
                return;

            var threat = weakest != null ? NearestThreat(units, weakest) : null;
            int allyId = threat != null ? weakest.Id : BattleUnit.NoId;
            int enemyId = threat != null ? threat.Id : BattleUnit.NoId;
            if (!isNewBattle && allyId == AllyId && enemyId == EnemyId)
                return;

            AllyId = allyId;
            EnemyId = enemyId;
            _sinceTick = now;
        }

        private static BattleUnit WeakestAlly(IReadOnlyList<BattleUnit> units)
        {
            BattleUnit weakest = null;
            for (int i = 0; i < units.Count; i++)
            {
                var unit = units[i];
                if (unit.Team != BattleTeam.Ally || unit.IsDown || unit.Hp >= unit.MaxHp)
                    continue;

                if (weakest == null || (long)unit.Hp * weakest.MaxHp < (long)weakest.Hp * unit.MaxHp)
                    weakest = unit;
            }

            return weakest;
        }

        private static BattleUnit NearestThreat(IReadOnlyList<BattleUnit> units, BattleUnit ally)
        {
            BattleUnit nearest = null;
            float nearestSqr = 0f;
            for (int i = 0; i < units.Count; i++)
            {
                var unit = units[i];
                if (!IsThreat(unit, ally))
                    continue;

                float distanceSqr = (unit.Position - ally.Position).sqrMagnitude;
                if (nearest != null && distanceSqr >= nearestSqr)
                    continue;

                nearest = unit;
                nearestSqr = distanceSqr;
            }

            return nearest;
        }

        private static bool IsThreat(BattleUnit unit, BattleUnit ally)
        {
            return unit.Team != ally.Team && !unit.IsDown && !unit.IsRetreating && unit.TargetId == ally.Id && !ally.IsDown;
        }
    }
}

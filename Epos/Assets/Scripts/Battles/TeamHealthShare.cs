using UnityEngine;

using Battles.Simulation;

namespace Battles
{
    /// <summary>
    /// 두 팀에 남은 체력(순수 셈): 유닛마다 «남은 체력 ÷ 최대 체력»(쓰러졌으면 0)을 더해 큰 팀의 유닛 수로 나눈다(0~1).
    /// 두 팀의 수가 달라도 앞선 쪽이 길다.
    /// </summary>
    public struct TeamHealthShare
    {
        private float _allySum;
        private float _enemySum;
        private int _allyCount;
        private int _enemyCount;

        public float Ally => _allySum / Mathf.Max(1, _allyCount, _enemyCount);
        public float Enemy => _enemySum / Mathf.Max(1, _allyCount, _enemyCount);

        public void Add(BattleTeam team, int hp, int maxHp)
        {
            float ratio = maxHp > 0 ? Mathf.Clamp01((float)hp / maxHp) : 0f;
            if (team == BattleTeam.Ally)
            {
                _allySum += ratio;
                _allyCount++;
            }
            else
            {
                _enemySum += ratio;
                _enemyCount++;
            }
        }
    }
}

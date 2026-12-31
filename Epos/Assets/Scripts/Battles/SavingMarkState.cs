using Battles.Simulation;

namespace Battles
{
    /// <summary>
    /// «아끼는 중» 표식을 지금 보일지(유닛 하나 · 순수 셈 — 시뮬을 읽기만 한다).
    /// 시뮬의 IsSavingSkill 은 «이 틱에 아꼈나»라 기본 공격을 휘두를 때마다 꺼진다. 그대로 그리면 깜빡이므로, 잠깐 끊긴 것은 이어서 보인다.
    /// 아낌이 정말 끝나면(액티브를 씀 · 궁극기를 시작함 · 쓰러짐) 바로 끈다.
    /// </summary>
    public struct SavingMarkState
    {
        private int _firstTick;
        private int _lastTick;
        private bool _isRunning;

        /// <param name="appearTicks">아끼기 시작하고 이만큼 지나야 보인다(스치듯 아낀 것은 띄우지 않는다).</param>
        /// <param name="holdTicks">마지막으로 아낀 뒤 이만큼까지는 이어진 것으로 본다.</param>
        public bool Advance(BattleUnit unit, int now, int appearTicks, int holdTicks)
        {
            bool isOver = unit.IsDown || unit.IsUltTelegraphing || now < unit.NextSkillTick;
            bool isStale = now < _lastTick || now - _lastTick > holdTicks;   // 앞쪽 = 다시 하기로 틱이 처음으로 돌아감
            if (isOver || isStale)
                _isRunning = false;

            if (!isOver && unit.IsSavingSkill)
            {
                if (!_isRunning)
                    _firstTick = now;

                _isRunning = true;
                _lastTick = now;
            }

            return _isRunning && now - _firstTick >= appearTicks;
        }
    }
}

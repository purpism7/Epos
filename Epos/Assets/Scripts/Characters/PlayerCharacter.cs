using UnityEngine;

using Battles.Simulation;

namespace Characters
{
    public class PlayerCharacter : Character
    {
        protected override BattleTeam DefaultBattleTeam => BattleTeam.Ally;

        public override void Initialize()
        {
            base.Initialize();
            
            Debug.Log("PlayerCharacter Initialize");
        }
    }
}


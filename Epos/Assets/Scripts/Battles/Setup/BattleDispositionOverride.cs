using UnityEngine;

using Battles.Simulation;

namespace Battles.Setup
{
    /// <summary>편성 화면에서 고른 성향(⚑ 시험용)과 임무(우리 편만 — 적은 없음). 전투가 판을 차릴 때 데이터의 성향보다 앞선다. 편성 화면이 장면을 읽은 직후에 붙인다.</summary>
    [DisallowMultipleComponent]
    public sealed class BattleDispositionOverride : MonoBehaviour
    {
        public BattleDisposition Disposition = BattleDisposition.None;
        public BattleMission Mission = BattleMission.None;
    }
}

using Battles.Simulation;

namespace Battles
{
    /// <summary>임무의 보이는 이름 · 한 줄 설명. 설명은 시뮬이 실제로 바꾸는 것만 적는다 ⚑.</summary>
    public static class BattleMissionTexts
    {
        public static string NameOf(BattleMission mission) => mission switch
        {
            BattleMission.Vanguard => "선봉장",
            BattleMission.LineGuard => "라인 가드",
            BattleMission.Guardians => "수호대",
            BattleMission.Marksman => "사수",
            BattleMission.Cover => "엄호대",
            BattleMission.FireCoordinator => "사격조율관",
            _ => "없음",
        };

        public static string EffectOf(BattleMission mission) => mission switch
        {
            BattleMission.Vanguard => "맨 앞에서 가장 먼저 닿아요",
            BattleMission.LineGuard => "자리를 지키고 쫓아가지 않아요",
            BattleMission.Guardians => "약한 아군 곁의 적부터 쳐요",
            BattleMission.Marksman => "뒤에서 싸우고 앞으로 나서지 않아요",
            BattleMission.Cover => "뒷자리에서 약한 아군 곁의 적을 쳐요",
            BattleMission.FireCoordinator => "가까운 아군을 내 표적으로 모아요",
            _ => "임무 없이 성향대로 싸워요",
        };
    }
}

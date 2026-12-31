using UnityEngine;

namespace Battles.Simulation
{
    /// <summary>
    /// 임무(🔵 6종 — 설정 3층 한 장 3절). 선 열이 고를 수 있는 임무를 정하고(Setup.FormationMissions), 임무가 행동 반경과 표적 우선순위를 정한다.
    /// 성향은 임무 구역을 넘지 못한다 🔵. 기록에 쓰일 수 있으므로 있는 값을 바꾸지 말고 뒤에 더한다.
    /// </summary>
    public enum BattleMission
    {
        /// <summary>임무 없음 — 임무를 넣기 전과 같다(적 편 · 편성을 거치지 않은 판).</summary>
        None = 0,
        /// <summary>선봉장 — 최전열에서 가장 먼저 닿는다. 구역도 표적 기울임도 없다(자리가 곧 임무 ⚑).</summary>
        Vanguard = 1,
        /// <summary>라인 가드 — 진형 안의 내 칸 둘레만 지키고 쫓아가지 않는다.</summary>
        LineGuard = 2,
        /// <summary>수호대 — 구역 없이 약한 아군을 노리는 적부터 친다.</summary>
        Guardians = 3,
        /// <summary>사수 — 내 칸 둘레에서 쏘고 앞으로 나서지 않는다.</summary>
        Marksman = 4,
        /// <summary>엄호대 — 내 칸 둘레에서 약한 아군을 노리는 적을 맞받는다(근접도 할 수 있다).</summary>
        Cover = 5,
        /// <summary>사격조율관 — 내 칸 둘레에서 싸우며, 가까운 아군이 자기 표적을 함께 치게 이끈다.</summary>
        FireCoordinator = 6,
    }

    /// <summary>임무 하나가 정하는 것(판단 명세 111줄 { leash, wAdd }).</summary>
    public readonly struct MissionEffect
    {
        /// <summary>진형 안의 내 칸 둘레 행동 반경(유니티 단위 · 원거리는 표적을 고를 때 사거리를 더한다). 0 = 구역 없음.</summary>
        public float Leash { get; }
        /// <summary>«아군 위협» 축 가중에 더하는 값.</summary>
        public float AllyThreatAdd { get; }

        public bool HasZone => Leash > 0f;

        public MissionEffect(float leash, float allyThreatAdd)
        {
            Leash = leash > 0f && !float.IsInfinity(leash) ? leash : 0f;
            AllyThreatAdd = allyThreatAdd > 0f && !float.IsInfinity(allyThreatAdd) ? allyThreatAdd : 0f;
        }
    }

    /// <summary>임무 규칙(⚑ 임시값). 임무 없음 · 선봉장은 더하는 것이 없어 칸이 없다.</summary>
    public readonly struct MissionRules
    {
        public MissionEffect LineGuard { get; }
        public MissionEffect Guardians { get; }
        public MissionEffect Marksman { get; }
        public MissionEffect Cover { get; }
        public MissionEffect FireCoordinator { get; }
        /// <summary>사격조율관에게서 이 거리 안에 있는 아군만 이끈다(🔵 범위를 엄격히 제한).</summary>
        public float FocusRadius { get; }
        /// <summary>이끌린 아군이 사격조율관의 표적에 더하는 가중.</summary>
        public float FocusWeight { get; }

        public MissionRules(MissionEffect lineGuard, MissionEffect guardians, MissionEffect marksman, MissionEffect cover,
            MissionEffect fireCoordinator, float focusRadius, float focusWeight)
        {
            LineGuard = lineGuard;
            Guardians = guardians;
            Marksman = marksman;
            Cover = cover;
            FireCoordinator = fireCoordinator;
            FocusRadius = focusRadius > 0f && !float.IsInfinity(focusRadius) ? focusRadius : 0f;
            FocusWeight = focusWeight > 0f && !float.IsInfinity(focusWeight) ? focusWeight : 0f;
        }

        public MissionEffect EffectOf(BattleMission mission)
        {
            switch (mission)
            {
                case BattleMission.LineGuard: return LineGuard;
                case BattleMission.Guardians: return Guardians;
                case BattleMission.Marksman: return Marksman;
                case BattleMission.Cover: return Cover;
                case BattleMission.FireCoordinator: return FireCoordinator;
                default: return default;
            }
        }

        /// <summary>
        /// ⚑ 반경은 통의 값(라인 가드 3.0 · 엄호대 · 사격조율관 4.0)을 몸 반경 비 1.78 로 늘린 값.
        /// 사수만 그 절반(3.5) — 7.1 이면 메이지 사거리 9 와 더해 전장이 다 구역이라 임무가 없을 때와 똑같이 싸운다.
        /// 표적 기울임(수호대 · 엄호대의 아군 위협)과 사격조율관의 범위 · 가중은 통에 없어 새로 둔 값이다. 조율관의 범위 9 = 메이지 사거리
        /// (7.1 이면 앞줄이 늘 범위 밖이라 거의 모이지 않는다).
        /// 깨지는 조건: 유니티의 몸 · 사거리 눈금이 바뀌면 다시 잰다.
        /// </summary>
        public static MissionRules Default => new MissionRules(
            new MissionEffect(5.3f, 0f), new MissionEffect(0f, 0.6f), new MissionEffect(3.5f, 0f), new MissionEffect(7.1f, 0.6f),
            new MissionEffect(7.1f, 0f), 9f, 0.6f);
    }
}

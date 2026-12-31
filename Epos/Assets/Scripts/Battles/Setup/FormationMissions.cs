using System;
using System.Collections.Generic;

using Battles.Simulation;

namespace Battles.Setup
{
    /// <summary>임무와 성향의 궁합(🔵 편성 화면에서 맞으면 +, 어긋나면 − — 성향 판단 한 장 4절). 보여 주기만 하고 싸움은 바꾸지 않는다.</summary>
    public enum MissionFit
    {
        Neutral = 0,
        Good = 1,
        Bad = 2,
    }

    /// <summary>
    /// 선 열이 고를 수 있는 임무와 처음 임무(🔵 임무는 선 열이 정한다 — 설정 3층 한 장 3절). 순수 규칙 — 화면을 모른다.
    /// ⚑ 전열의 맨 위 · 맨 아래 칸은 척후대가 보류라 가운데 세 칸과 같은 임무를 쓴다. 최후열은 후열과 같다.
    /// </summary>
    public static class FormationMissions
    {
        private static readonly BattleMission[] Frontmost = { BattleMission.Vanguard };
        private static readonly BattleMission[] Front = { BattleMission.LineGuard, BattleMission.Guardians };
        private static readonly BattleMission[] Back = { BattleMission.Marksman, BattleMission.Cover, BattleMission.FireCoordinator };

        /// <summary>그 열에서 고를 수 있는 임무(없는 열이면 빈 목록).</summary>
        public static IReadOnlyList<BattleMission> OpenFor(int column)
        {
            switch (column)
            {
                case FormationGrid.FrontmostColumn: return Frontmost;
                case FormationGrid.FrontColumn: return Front;
                case FormationGrid.BackColumn:
                case FormationGrid.RearmostColumn: return Back;
                default: return Array.Empty<BattleMission>();
            }
        }

        /// <summary>그 열에 처음 설 때의 임무 ⚑: 전열 = 라인 가드(보호 우선이면 수호대) · 후열 = 원거리면 사수, 근접이면 엄호대.</summary>
        public static BattleMission DefaultFor(int column, BattleDisposition disposition, bool isRanged)
        {
            switch (column)
            {
                case FormationGrid.FrontmostColumn: return BattleMission.Vanguard;
                case FormationGrid.FrontColumn: return disposition == BattleDisposition.Protect ? BattleMission.Guardians : BattleMission.LineGuard;
                case FormationGrid.BackColumn:
                case FormationGrid.RearmostColumn: return isRanged ? BattleMission.Marksman : BattleMission.Cover;
                default: return BattleMission.None;
            }
        }

        /// <summary>열을 옮긴 뒤의 임무: 새 열에서도 고를 수 있으면(또는 없음이면) 그대로, 아니면 새 열의 처음 임무.</summary>
        public static BattleMission AfterMove(BattleMission mission, int column, BattleDisposition disposition, bool isRanged)
        {
            return mission == BattleMission.None || IndexIn(OpenFor(column), mission) >= 0 ? mission : DefaultFor(column, disposition, isRanged);
        }

        /// <summary>누를 때마다 그 열의 다음 임무 → … → 없음(⚑ 견줘 보는 시험용) → 첫 임무.</summary>
        public static BattleMission Next(BattleMission mission, int column)
        {
            var open = OpenFor(column);
            int next = IndexIn(open, mission) + 1;
            return next < open.Count ? open[next] : BattleMission.None;
        }

        /// <summary>⚑ 임무가 시키는 일과 성향이 바라는 일이 같은 쪽이면 맞음, 반대면 어긋남.</summary>
        public static MissionFit FitOf(BattleMission mission, BattleDisposition disposition)
        {
            bool rushes = disposition == BattleDisposition.Breakthrough || disposition == BattleDisposition.Pursuit;
            switch (mission)
            {
                case BattleMission.Vanguard:
                    if (rushes || disposition == BattleDisposition.Duel)
                        return MissionFit.Good;
                    return disposition == BattleDisposition.Rearguard || disposition == BattleDisposition.Evasive ? MissionFit.Bad : MissionFit.Neutral;
                case BattleMission.LineGuard:
                    return Judge(disposition == BattleDisposition.HoldLine || disposition == BattleDisposition.NoRetreat, rushes);
                case BattleMission.Guardians:
                    return Judge(disposition == BattleDisposition.Protect, rushes);
                case BattleMission.Marksman:
                case BattleMission.FireCoordinator:
                    return Judge(disposition == BattleDisposition.Rearguard, rushes);
                case BattleMission.Cover:
                    return Judge(disposition == BattleDisposition.Protect || disposition == BattleDisposition.HoldLine, rushes);
                default:
                    return MissionFit.Neutral;
            }
        }

        private static MissionFit Judge(bool isGood, bool isBad)
        {
            return isGood ? MissionFit.Good : isBad ? MissionFit.Bad : MissionFit.Neutral;
        }

        private static int IndexIn(IReadOnlyList<BattleMission> missions, BattleMission mission)
        {
            for (int i = 0; i < missions.Count; i++)
            {
                if (missions[i] == mission)
                    return i;
            }

            return -1;
        }
    }
}

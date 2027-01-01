using NUnit.Framework;
using UnityEngine;

using Battles.Setup;
using Battles.Simulation;

namespace Battles.Tests
{
    /// <summary>편성 · 배치(포메이션 4열 × 5칸 · 고르기 · 옮기기 · 성향 돌리기) 시험 — 장면 없이 고른 것만 본다.</summary>
    public sealed class BattleSetupSelectionTests
    {
        private static readonly int FrontMiddle = FormationGrid.Cell(FormationGrid.FrontColumn, 2);

        [Test]
        public void Grid_OnlyBackAndFrontColumnsAreOpen_AndSceneLayoutMapsToFrontCells()
        {
            for (int row = 0; row < FormationGrid.RowsPerColumn; row++)
            {
                Assert.IsFalse(FormationGrid.IsOpen(FormationGrid.Cell(FormationGrid.RearmostColumn, row)));
                Assert.IsTrue(FormationGrid.IsOpen(FormationGrid.Cell(FormationGrid.BackColumn, row)));
                Assert.IsTrue(FormationGrid.IsOpen(FormationGrid.Cell(FormationGrid.FrontColumn, row)));
                Assert.IsFalse(FormationGrid.IsOpen(FormationGrid.Cell(FormationGrid.FrontmostColumn, row)));
            }

            Assert.IsFalse(FormationGrid.IsOpen(FormationGrid.NoCell));
            Assert.IsFalse(FormationGrid.IsOpen(FormationGrid.CellCount));

            // 지금 3대3 장면의 아군 자리(x −6 · y 4.5 / 0 / −4.5) = 전열 0 · 2 · 4칸
            Assert.AreEqual(FormationGrid.Cell(FormationGrid.FrontColumn, 0), FormationGrid.NearestOpenCell(new Vector2(-6f, 4.5f)));
            Assert.AreEqual(FrontMiddle, FormationGrid.NearestOpenCell(new Vector2(-6f, 0f)));
            Assert.AreEqual(FormationGrid.Cell(FormationGrid.FrontColumn, 4), FormationGrid.NearestOpenCell(new Vector2(-6f, -4.5f)));
            Assert.AreEqual(new Vector2(-6f, 4.5f), FormationGrid.AllyPosition(FormationGrid.Cell(FormationGrid.FrontColumn, 0)));
        }

        [Test]
        public void Toggle_FillsFrontMiddleFirst_CapsAtThree_AndRemoves()
        {
            var selection = new BattleSetupSelection();
            Assert.IsTrue(selection.Toggle("a"));
            Assert.IsTrue(selection.Toggle("b"));
            Assert.IsTrue(selection.Toggle("c"));
            Assert.AreEqual(FrontMiddle, selection.Allies[0].Cell);
            Assert.AreEqual(FormationGrid.Cell(FormationGrid.FrontColumn, 0), selection.Allies[1].Cell);
            Assert.AreEqual(FormationGrid.Cell(FormationGrid.FrontColumn, 4), selection.Allies[2].Cell);

            Assert.IsFalse(selection.Toggle("d"), "3명까지");
            Assert.AreEqual(3, selection.Allies.Count);

            Assert.IsTrue(selection.Toggle("b"));
            Assert.AreEqual(-1, selection.IndexOf("b"));
            Assert.IsTrue(selection.Toggle("d"));
            Assert.AreEqual(FormationGrid.Cell(FormationGrid.FrontColumn, 0), selection.Allies[2].Cell, "빈 칸을 다시 채운다");
        }

        [Test]
        public void Toggle_PutsRangedKnightsInTheBackColumnFirst()
        {
            var selection = new BattleSetupSelection();
            selection.Toggle("mage", BattleDisposition.None, true);
            selection.Toggle("fighter");
            selection.Toggle("mage2", BattleDisposition.None, true);

            Assert.AreEqual(FormationGrid.Cell(FormationGrid.BackColumn, 2), selection.Allies[0].Cell);
            Assert.AreEqual(BattleMission.Marksman, selection.Allies[0].Mission);
            Assert.AreEqual(FrontMiddle, selection.Allies[1].Cell);
            Assert.AreEqual(FormationGrid.Cell(FormationGrid.BackColumn, 0), selection.Allies[2].Cell);
        }

        [Test]
        public void MoveTo_SwapsWhenOccupied_AndRefusesLockedCells()
        {
            var selection = new BattleSetupSelection();
            selection.Toggle("a");
            selection.Toggle("b");
            int cellA = selection.Allies[0].Cell;
            int cellB = selection.Allies[1].Cell;
            int back = FormationGrid.Cell(FormationGrid.BackColumn, 1);

            Assert.IsTrue(selection.MoveTo(0, back));
            Assert.AreEqual(back, selection.Allies[0].Cell);

            Assert.IsTrue(selection.MoveTo(0, cellB));
            Assert.AreEqual(cellB, selection.Allies[0].Cell);
            Assert.AreEqual(back, selection.Allies[1].Cell, "차 있으면 자리를 바꾼다");

            Assert.IsFalse(selection.MoveTo(0, FormationGrid.Cell(FormationGrid.FrontmostColumn, 2)), "닫힌 칸");
            Assert.IsFalse(selection.Add("c", cellB), "찬 칸에는 넣지 않는다");
            Assert.AreNotEqual(cellA, -1);
        }

        [Test]
        public void DropAt_PlacesSwapsOrReplaces_AndRefusesTheRest()
        {
            var selection = new BattleSetupSelection();
            int back = FormationGrid.Cell(FormationGrid.BackColumn, 2);
            int empty = FormationGrid.Cell(FormationGrid.BackColumn, 4);

            Assert.AreEqual(FormationDrop.Place, selection.DropOf("a", back));
            Assert.IsTrue(selection.DropAt("a", back, BattleDisposition.Aoe, true), "목록에서 끌어온 기사");
            Assert.AreEqual(BattleMission.Marksman, selection.Allies[0].Mission);
            selection.Toggle("b");
            selection.Toggle("c");
            int cellB = selection.Allies[1].Cell;

            Assert.AreEqual(FormationDrop.Swap, selection.DropOf("a", cellB));
            Assert.IsTrue(selection.DropAt("a", cellB));
            Assert.AreEqual(cellB, selection.Allies[0].Cell);
            Assert.AreEqual(back, selection.Allies[1].Cell);
            Assert.AreEqual(BattleDisposition.Aoe, selection.Allies[0].Disposition, "옮길 때는 고른 성향 그대로");

            Assert.AreEqual(FormationDrop.Full, selection.DropOf("d", empty));
            Assert.IsFalse(selection.DropAt("d", empty), "세 명이 찼으면 빈 칸에는 못 넣는다");
            Assert.AreEqual(FormationDrop.Replace, selection.DropOf("d", back));
            Assert.IsTrue(selection.DropAt("d", back, BattleDisposition.Protect));
            Assert.AreEqual(3, selection.Allies.Count);
            Assert.AreEqual(-1, selection.IndexOf("b"), "거기 있던 기사는 빠진다");
            Assert.AreEqual(BattleMission.Cover, selection.Allies[selection.IndexOf("d")].Mission);

            Assert.IsFalse(selection.DropAt("d", back), "제자리");
            Assert.IsFalse(selection.DropAt("a", FormationGrid.Cell(FormationGrid.FrontmostColumn, 2)), "닫힌 칸");
            Assert.IsFalse(selection.DropAt("a", FormationGrid.NoCell));
            Assert.IsTrue(selection.DropAt("a", empty), "든 기사는 차 있어도 빈 칸으로 옮긴다");
        }

        [Test]
        public void Dispositions_CycleThroughAllAndBackToNone()
        {
            var selection = new BattleSetupSelection();
            selection.Toggle("a");
            for (int i = 0; i < JudgementRules.DispositionCount - 1; i++)
                selection.CycleAllyDisposition(0);
            Assert.AreEqual(BattleDisposition.HoldLine, selection.Allies[0].Disposition);
            selection.CycleAllyDisposition(0);
            Assert.AreEqual(BattleDisposition.None, selection.Allies[0].Disposition);

            selection.CycleEnemyDisposition("Enemy_Mage");
            Assert.AreEqual(BattleDisposition.Duel, selection.EnemyDisposition("Enemy_Mage"));
            Assert.AreEqual(BattleDisposition.None, selection.EnemyDisposition("Enemy_Lancer"));
        }

        [Test]
        public void Dispositions_StartFromGivenValue_AndReturnToItWhenPickedAgain()
        {
            var selection = new BattleSetupSelection();
            selection.Toggle("a", BattleDisposition.HoldLine);
            Assert.AreEqual(BattleDisposition.HoldLine, selection.Allies[0].Disposition);

            selection.CycleAllyDisposition(0);
            Assert.AreEqual(BattleDisposition.None, selection.Allies[0].Disposition, "라인 고수 다음은 없음");

            selection.Toggle("a", BattleDisposition.HoldLine);
            selection.Toggle("a", BattleDisposition.HoldLine);
            Assert.AreEqual(BattleDisposition.HoldLine, selection.Allies[0].Disposition, "뺐다 다시 넣으면 처음 값");

            selection.SetEnemyDisposition("Enemy_Lancer", BattleDisposition.Protect);
            Assert.AreEqual(BattleDisposition.Protect, selection.EnemyDisposition("Enemy_Lancer"));
            selection.CycleEnemyDisposition("Enemy_Lancer");
            Assert.AreEqual(BattleDisposition.Rearguard, selection.EnemyDisposition("Enemy_Lancer"));
        }

        [Test]
        public void AllyPolicy_StartsFlexible_AndKeepsChoice()
        {
            var selection = new BattleSetupSelection();
            Assert.AreEqual(TeamPolicy.Flexible, selection.AllyPolicy);

            selection.AllyPolicy = TeamPolicy.Defensive;
            selection.Toggle("a");
            Assert.AreEqual(TeamPolicy.Defensive, selection.AllyPolicy, "기사를 바꿔도 방침은 그대로");
        }

        // ── 임무(설정 3층 한 장 3절 🔵 — 선 열이 정한다) ──

        [TestCase(FormationGrid.FrontColumn, BattleDisposition.HoldLine, false, BattleMission.LineGuard)]
        [TestCase(FormationGrid.FrontColumn, BattleDisposition.Protect, false, BattleMission.Guardians)]
        [TestCase(FormationGrid.BackColumn, BattleDisposition.Aoe, true, BattleMission.Marksman)]
        [TestCase(FormationGrid.BackColumn, BattleDisposition.Protect, false, BattleMission.Cover)]
        public void Mission_StartsFromColumn(int column, BattleDisposition disposition, bool isRanged, BattleMission expected)
        {
            var selection = new BattleSetupSelection();
            Assert.IsTrue(selection.Add("a", FormationGrid.Cell(column, 2), disposition, isRanged));
            Assert.AreEqual(expected, selection.Allies[0].Mission);
        }

        [Test]
        public void Mission_CyclesOnlyThroughOwnColumn_ThenNone()
        {
            var selection = new BattleSetupSelection();
            selection.Add("front", FrontMiddle);
            selection.Add("back", FormationGrid.Cell(FormationGrid.BackColumn, 2), BattleDisposition.None, true);

            AssertMissionCycle(selection, 0, BattleMission.Guardians, BattleMission.None, BattleMission.LineGuard);
            AssertMissionCycle(selection, 1, BattleMission.Cover, BattleMission.FireCoordinator, BattleMission.None, BattleMission.Marksman);
        }

        [Test]
        public void Mission_ChangesWhenColumnChanges_ButKeepsNoneAndSameColumnChoice()
        {
            var selection = new BattleSetupSelection();
            selection.Add("a", FrontMiddle, BattleDisposition.Aoe, true);
            selection.Add("b", FormationGrid.Cell(FormationGrid.BackColumn, 2), BattleDisposition.Protect);
            selection.CycleAllyMission(0);
            Assert.AreEqual(BattleMission.Guardians, selection.Allies[0].Mission);

            selection.MoveTo(0, FormationGrid.Cell(FormationGrid.FrontColumn, 0));
            Assert.AreEqual(BattleMission.Guardians, selection.Allies[0].Mission, "같은 열이면 고른 임무 그대로");

            selection.MoveTo(0, selection.Allies[1].Cell);
            Assert.AreEqual(BattleMission.Marksman, selection.Allies[0].Mission, "자리를 바꾸면 새 열의 처음 임무");
            Assert.AreEqual(BattleMission.Guardians, selection.Allies[1].Mission, "자리를 내준 기사도 같다");

            selection.CycleAllyMission(1);
            Assert.AreEqual(BattleMission.None, selection.Allies[1].Mission);
            selection.MoveTo(1, FormationGrid.Cell(FormationGrid.BackColumn, 0));
            Assert.AreEqual(BattleMission.None, selection.Allies[1].Mission, "끈 임무는 옮겨도 꺼진 채");
        }

        [TestCase(BattleMission.LineGuard, BattleDisposition.HoldLine, MissionFit.Good)]
        [TestCase(BattleMission.LineGuard, BattleDisposition.Breakthrough, MissionFit.Bad)]
        [TestCase(BattleMission.Guardians, BattleDisposition.Protect, MissionFit.Good)]
        [TestCase(BattleMission.Marksman, BattleDisposition.Pursuit, MissionFit.Bad)]
        [TestCase(BattleMission.Marksman, BattleDisposition.Aoe, MissionFit.Neutral)]
        [TestCase(BattleMission.Vanguard, BattleDisposition.Rearguard, MissionFit.Bad)]
        [TestCase(BattleMission.None, BattleDisposition.Breakthrough, MissionFit.Neutral)]
        public void Mission_FitWithDisposition(BattleMission mission, BattleDisposition disposition, MissionFit expected)
        {
            Assert.AreEqual(expected, FormationMissions.FitOf(mission, disposition));
        }

        private static void AssertMissionCycle(BattleSetupSelection selection, int index, params BattleMission[] expected)
        {
            foreach (var mission in expected)
            {
                selection.CycleAllyMission(index);
                Assert.AreEqual(mission, selection.Allies[index].Mission);
            }
        }
    }
}

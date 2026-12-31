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
    }
}

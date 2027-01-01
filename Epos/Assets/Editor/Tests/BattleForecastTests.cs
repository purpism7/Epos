using NUnit.Framework;
using UnityEditor.SceneManagement;
using UnityEngine;

using Battles.Setup;
using Battles.Simulation;

namespace Battles.Tests
{
    /// <summary>전투 전 예상(유리 · 비등 · 불리) 시험: 셈(나눠 돌려도 같은 답 · 센 쪽으로 기움 · 끝나지 않는 판)과 3대3 장면의 편성 읽기.</summary>
    public sealed class BattleForecastTests
    {
        private const string ScenePath = "Assets/1_Scenes/Battle3v3Scene.unity";
        private const int TicksPerSecond = 60;
        private const int LongEnough = 1000000;

        [Test]
        public void Advance_InSmallSteps_GivesTheSameAnswer()
        {
            var atOnce = new BattleForecast(index => Duel(12, 10, index), 3, 3600);
            atOnce.Advance(LongEnough);
            var inSteps = new BattleForecast(index => Duel(12, 10, index), 3, 3600);
            while (!inSteps.IsDone)
                inSteps.Advance(7);

            Assert.IsTrue(atOnce.IsDone);
            Assert.AreEqual(atOnce.AllyShare, inSteps.AllyShare);
            Assert.AreEqual(atOnce.Grade, inSteps.Grade);
        }

        [Test]
        public void Share_LeansToTheStrongerSide()
        {
            var favorable = Finish(index => Duel(30, 10, index));
            var even = Finish(index => Duel(10, 10, index));
            var unfavorable = Finish(index => Duel(10, 30, index));

            Assert.AreEqual(ForecastGrade.Favorable, favorable.Grade);
            Assert.AreEqual(ForecastGrade.Even, even.Grade);
            Assert.AreEqual(ForecastGrade.Unfavorable, unfavorable.Grade);
            Assert.Greater(favorable.AllyShare, even.AllyShare);
            Assert.Greater(even.AllyShare, unfavorable.AllyShare);
        }

        [Test]
        public void BattleThatNeverEnds_StopsAtTheLimit()
        {
            var forecast = new BattleForecast(index => Duel(0, 0, index), 2, 100);
            Assert.AreEqual(0.5f, forecast.AllyShare, "돌리기 전 = 가운데");

            forecast.Advance(199);
            Assert.IsFalse(forecast.IsDone);
            forecast.Advance(1);
            Assert.IsTrue(forecast.IsDone);
            Assert.AreEqual(0.5f, forecast.AllyShare);
        }

        [Test]
        public void Scene_SameSelectionSameAnswer_FewerKnightsWorse_NoKnightsNone()
        {
            var scene = EditorSceneManager.OpenPreviewScene(ScenePath);
            try
            {
                var data = BattleSetupSpawner.LoadData();
                var forecaster = new BattleSetupForecaster(scene, data, null);
                var selection = BattleSetupSpawner.ReadDefault(scene, data);
                Assert.AreEqual(BattleSetupSelection.MaxKnights, selection.Allies.Count);
                foreach (var slot in selection.Allies)
                    Assert.AreEqual(slot.IsRanged ? FormationGrid.BackColumn : FormationGrid.FrontColumn, FormationGrid.ColumnOf(slot.Cell), "장면의 원거리는 뒷줄에서 시작한다");

                float three = Finish(forecaster.Begin(selection)).AllyShare;
                Assert.AreEqual(three, Finish(forecaster.Begin(selection)).AllyShare, "같은 편성이면 늘 같은 답");

                selection.Toggle(selection.Allies[0].DataId);
                Assert.Less(Finish(forecaster.Begin(selection)).AllyShare, three, "한 명을 빼면 불리해진다");

                while (selection.Allies.Count > 0)
                    selection.Toggle(selection.Allies[0].DataId);
                Assert.IsNull(forecaster.Begin(selection));
            }
            finally
            {
                EditorSceneManager.ClosePreviewScene(scene);
            }
        }

        [Test]
        public void Scene_BattleUsesPickedCellsChoicesAndPolicy()
        {
            var scene = EditorSceneManager.OpenPreviewScene(ScenePath);
            try
            {
                var data = BattleSetupSpawner.LoadData();
                var forecaster = new BattleSetupForecaster(scene, data, null);
                var selection = BattleSetupSpawner.ReadDefault(scene, data);
                int back = FormationGrid.Cell(FormationGrid.BackColumn, 1);
                selection.MoveTo(0, back);
                selection.CycleAllyDisposition(0);
                selection.AllyPolicy = TeamPolicy.Defensive;

                var battle = forecaster.CreateBattle(selection, 0f, 0);
                Assert.AreEqual(6, battle.UnitCount);
                Assert.AreEqual(FormationGrid.AllyPosition(back), battle.Units[0].Position);
                Assert.AreEqual(selection.Allies[0].Disposition, battle.Units[0].Disposition);
                Assert.AreEqual(TeamPolicy.Defensive, battle.GetPolicy(BattleTeam.Ally));
                Assert.AreNotEqual(TeamPolicy.Defensive, battle.GetPolicy(BattleTeam.Enemy), "적은 우리 방침을 따르지 않는다");

                var moved = forecaster.CreateBattle(selection, 0.25f, 1);
                for (int i = 0; i < battle.UnitCount; i++)
                {
                    var gap = moved.Units[i].Position - battle.Units[i].Position;
                    Assert.AreNotEqual(Vector2.zero, gap, "진짜 배치를 그대로 돌리지 않는다");
                    Assert.LessOrEqual(Mathf.Max(Mathf.Abs(gap.x), Mathf.Abs(gap.y)), 0.2501f);
                }
            }
            finally
            {
                EditorSceneManager.ClosePreviewScene(scene);
            }
        }

        [Test]
        public void Scene_FirstTargets_AreTheEnemiesReallyAttackedFirst()
        {
            var scene = EditorSceneManager.OpenPreviewScene(ScenePath);
            try
            {
                var data = BattleSetupSpawner.LoadData();
                var forecaster = new BattleSetupForecaster(scene, data, null);
                var selection = BattleSetupSpawner.ReadDefault(scene, data);
                string[] targets = forecaster.FindFirstTargets(selection);
                Assert.AreEqual(selection.Allies.Count, targets.Length);

                var enemies = BattleSetupSpawner.CollectCharacters(scene, BattleTeam.Enemy);
                enemies.Sort((a, b) => string.CompareOrdinal(a.name, b.name));
                for (int i = 0; i < targets.Length; i++)
                    Assert.AreEqual(enemies[FirstAttackedId(forecaster.CreateBattle(selection, 0f, 0), i) - targets.Length].name, targets[i]);

                while (selection.Allies.Count > 0)
                    selection.Toggle(selection.Allies[0].DataId);
                Assert.IsEmpty(forecaster.FindFirstTargets(selection));
            }
            finally
            {
                EditorSceneManager.ClosePreviewScene(scene);
            }
        }

        // 이벤트로 본 첫 공격의 표적(맞음 · 강공격 예고 · 스킬 · 궁극기 예고).
        private static int FirstAttackedId(BattleSimulation battle, int unitId)
        {
            while (battle.CurrentTick < LongEnough)
            {
                battle.Tick();
                for (int i = 0; i < battle.EventCount; i++)
                {
                    var battleEvent = battle.GetEvent(i);
                    bool isAttack = battleEvent.Kind == BattleEventKind.Hit || battleEvent.Kind == BattleEventKind.HeavyStart
                        || battleEvent.Kind == BattleEventKind.Skill || battleEvent.Kind == BattleEventKind.UltStart;
                    if (isAttack && battleEvent.SourceId == unitId)
                        return battleEvent.TargetId;
                }
            }

            return BattleUnit.NoId;
        }

        private static BattleForecast Finish(System.Func<int, BattleSimulation> createBattle) => Finish(new BattleForecast(createBattle, 3, 3600));

        private static BattleForecast Finish(BattleForecast forecast)
        {
            forecast.Advance(LongEnough);
            Assert.IsTrue(forecast.IsDone);
            return forecast;
        }

        // 1대1: 공격력만 다르다. 판마다 시작 거리가 조금씩 다르다.
        private static BattleSimulation Duel(int allyDamage, int enemyDamage, int index)
        {
            var battle = new BattleSimulation(new BattleRules(TicksPerSecond, 0.4f), new NearestEnemySelector());
            battle.AddUnit(BattleTeam.Ally, new Vector2(-2f - index * 0.1f, 0f), Stats(allyDamage));
            battle.AddUnit(BattleTeam.Enemy, new Vector2(2f + index * 0.1f, 0f), Stats(enemyDamage));
            return battle;
        }

        private static BattleUnitStats Stats(int damage) => new BattleUnitStats(100, damage, 1.5f, 3f, 0.2f, 0.5f, 1f, 0.5f, 1f);
    }
}

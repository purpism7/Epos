using System.Collections.Generic;
using UnityEngine;

using Battles.Simulation;
using Characters;
using Characters.Data;

namespace Battles.Setup
{
    /// <summary>
    /// 편성 화면에서 고른 것으로 예상 판(BattleForecast)을 차린다. 능력치 · 자리 · 짝은 «전투 시작» 뒤의 진짜 판
    /// (BattleSetupSpawner.Apply → BattleManager.StartNewBattle)과 같은 차례로 읽는다 — 그쪽을 고치면 여기도 고친다.
    /// 시작 자리만 판마다 조금씩 옮긴다: 같은 배치는 결과도 늘 같아서(결정론) 그대로 돌리면 승패를 미리 알려 주게 된다.
    /// </summary>
    public sealed class BattleSetupForecaster
    {
        // ── ⚑ 임시값 ──
        private const int BattleCount = 11;          // 3판이면 같은 편성에서도 유리 · 불리가 20% 뒤집힌다 — 11판에서는 뒤집히지 않았다
        private const float StartOffset = 0.25f;     // 시작 자리를 옮기는 가장 큰 폭(유니티 단위 · 가로세로 따로) — 넓힐수록 진짜 승패와 덜 맞는다
        private const float MaxBattleSec = 120f;

        private readonly struct Entry
        {
            public readonly BattleTeam Team;
            public readonly string DataId;
            public readonly Vector2 Position;
            public readonly BattleUnitStats Stats;

            public Entry(BattleTeam team, string dataId, Vector2 position, BattleUnitStats stats)
            {
                Team = team;
                DataId = dataId;
                Position = position;
                Stats = stats;
            }
        }

        private readonly CharacterDataTable _data;
        private readonly BondTable _bonds;
        private readonly Dictionary<string, Character> _templates;
        private readonly List<Character> _enemies;
        private readonly BattleRules _rules;
        private readonly HeavyAttackRules _heavyRules;
        private readonly JudgementRules _judgementRules;
        private readonly ITargetSelector _targetSelector;

        public BattleSetupForecaster(UnityEngine.SceneManagement.Scene scene, CharacterDataTable data, BattleRulesSettings rulesSettings)
        {
            rulesSettings ??= new BattleRulesSettings();
            _data = data ?? CharacterDataTable.Empty;
            _bonds = BondTable.LoadFromResources();
            _templates = BattleSetupSpawner.FindTemplates(scene, _data);
            _enemies = BattleSetupSpawner.CollectCharacters(scene, BattleTeam.Enemy);
            _enemies.Sort((a, b) => string.CompareOrdinal(a.name, b.name));   // 전투의 유닛 차례와 같게
            _rules = rulesSettings.ToBattleRules();
            _heavyRules = rulesSettings.ToHeavyAttackRules();
            _judgementRules = rulesSettings.ToJudgementRules();
            _targetSelector = new TargetScoreSelector(rulesSettings.ToTargetScoreRules());
        }

        /// <summary>지금 고른 것의 예상을 시작한다(그 뒤에 편성을 바꿔도 이 예상은 그대로다). 어느 한 편이 비었으면 null.</summary>
        public BattleForecast Begin(BattleSetupSelection selection)
        {
            var entries = ReadEntries(selection, out int allyCount);
            if (allyCount == 0 || allyCount == entries.Count)
                return null;

            var policy = selection.AllyPolicy;
            return new BattleForecast(index => CreateBattle(entries, policy, StartOffset, index), BattleCount,
                Mathf.CeilToInt(MaxBattleSec * _rules.TicksPerSecond));
        }

        /// <summary>판 하나를 차린다. offset 0 이면 «전투 시작» 뒤의 진짜 판과 같은 배치다.</summary>
        internal BattleSimulation CreateBattle(BattleSetupSelection selection, float offset, int index)
        {
            return CreateBattle(ReadEntries(selection, out _), selection.AllyPolicy, offset, index);
        }

        private List<Entry> ReadEntries(BattleSetupSelection selection, out int allyCount)
        {
            var entries = new List<Entry>(BattleSetupSelection.MaxKnights * 2);
            foreach (var slot in selection.Allies)
            {
                string kind = BattleSetupSpawner.KindOf(slot.DataId, _data);
                if (kind != null && _templates.TryGetValue(kind, out var template) && template != null)
                    entries.Add(CreateEntry(template, slot.DataId, BattleTeam.Ally, FormationGrid.AllyPosition(slot.Cell), slot.Disposition, slot.Mission));
            }

            allyCount = entries.Count;
            foreach (var enemy in _enemies)
            {
                if (enemy != null)
                    entries.Add(CreateEntry(enemy, enemy.DataId, BattleTeam.Enemy, enemy.transform.position, selection.EnemyDisposition(enemy.name), BattleMission.None));
            }

            return entries;
        }

        // 능력치: 데이터 값 → 데이터의 빈 칸은 캐릭터 인스펙터 → 고른 성향 · 임무.
        private Entry CreateEntry(Character body, string dataId, BattleTeam team, Vector2 position, BattleDisposition disposition, BattleMission mission)
        {
            var stats = (body.BattleStats ?? new BattleStatsSettings()).ToBattleUnitStats();
            if (_data.TryResolveBattleStats(dataId, stats, out var resolvedStats))
                stats = resolvedStats;

            return new Entry(team, dataId, position, stats.WithDisposition(disposition).WithMission(mission));
        }

        private BattleSimulation CreateBattle(List<Entry> entries, TeamPolicy policy, float offset, int index)
        {
            var battle = new BattleSimulation(_rules, _targetSelector, _heavyRules, _judgementRules);
            for (int i = 0; i < entries.Count; i++)
                battle.AddUnit(entries[i].Team, entries[i].Position + offset * new Vector2(Scatter(index, i * 2), Scatter(index, i * 2 + 1)), entries[i].Stats);

            battle.SetStartPolicy(BattleTeam.Ally, policy);
            AddBonds(battle, entries);
            return battle;
        }

        // 호응 짝은 우리 편끼리만(적은 호응하지 않는다 🔵).
        private void AddBonds(BattleSimulation battle, List<Entry> entries)
        {
            for (int a = 0; a < entries.Count; a++)
            {
                for (int b = a + 1; b < entries.Count; b++)
                {
                    if (entries[a].Team != BattleTeam.Ally || entries[b].Team != BattleTeam.Ally
                        || !_bonds.TryFind(_data, entries[a].DataId, entries[b].DataId, out var bond) || !bond.On)
                        continue;

                    int specialFrom = BondTable.IsSpecialFrom(_data, bond.Special, entries[a].DataId) ? a
                        : BondTable.IsSpecialFrom(_data, bond.Special, entries[b].DataId) ? b : BattleUnit.NoId;
                    battle.AddBond(a, b, bond.Near ?? 0f, specialFrom, bond.Special != null && bond.Special.Widens);
                }
            }
        }

        // 판 번호 · 칸마다 정해진 −1~1 의 값(섞기 셈 — 난수를 쓰지 않아 같은 편성이면 예상도 늘 같다).
        private static float Scatter(int index, int slot)
        {
            unchecked
            {
                uint hash = (uint)(index * 8191 + slot + 1) * 2654435769u;
                hash = (hash ^ (hash >> 15)) * 2246822519u;
                hash = (hash ^ (hash >> 13)) * 3266489917u;
                hash ^= hash >> 16;
                return hash / (float)uint.MaxValue * 2f - 1f;
            }
        }
    }
}

using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;

using Battles.Simulation;
using Characters;
using Characters.Data;

namespace Battles.Setup
{
    /// <summary>편성 목록 한 줄: 고를 수 있는 기사(또는 장면에 서 있던 종류).</summary>
    public sealed class SetupRosterEntry
    {
        public string DataId;
        public string Name;
        public string KindName;
        /// <summary>원거리 기사인가(후열의 처음 임무를 가른다).</summary>
        public bool IsRanged;
    }

    /// <summary>편성 화면이 보여 주는 적 하나(장면에 서 있는 그대로 — 자리는 바꾸지 않는다).</summary>
    public sealed class SetupEnemy
    {
        /// <summary>장면 오브젝트 이름(적 성향을 적어 두는 열쇠).</summary>
        public string Key;
        public string Name;
        public string KindName;
    }

    /// <summary>
    /// 장면을 읽고 고친다: 장면의 우리 편 캐릭터를 종류마다 «본»으로 삼아, 고른 기사를 그 본으로 새로 세우고 본은 지운다.
    /// 그래서 종류마다 장면에 우리 편 본이 하나는 있어야 하고(지금 3대3 장면 = 파이터 · 랜서 · 메이지), 그 종류의 기사만 고를 수 있다.
    /// 전투가 캐릭터를 모으기 전(장면을 읽은 직후)에만 부른다.
    /// </summary>
    public static class BattleSetupSpawner
    {
        public static CharacterDataTable LoadData() => new ResourcesCharacterDataSource().Load() ?? CharacterDataTable.Empty;

        /// <summary>데이터 id 의 종류(기사면 그 기사의 종류 · 종류면 그대로). 모르면 null.</summary>
        public static string KindOf(string dataId, CharacterDataTable data)
        {
            if (data.TryGetKnight(dataId, out var knight))
                return string.IsNullOrEmpty(knight.Kind) ? null : knight.Kind;

            return data.TryGetKind(dataId, out _) ? dataId : null;
        }

        /// <summary>보이는 이름: 기사 → 종류 → 대신 쓸 이름(전투의 이름과 같은 차례).</summary>
        public static string NameOf(string dataId, CharacterDataTable data, string fallback)
        {
            if (data.TryGetKnight(dataId, out var knight) && !string.IsNullOrEmpty(knight.Name))
                return knight.Name;

            if (data.TryGetKind(dataId, out var kind) && !string.IsNullOrEmpty(kind.Name))
                return kind.Name;

            return fallback ?? dataId ?? string.Empty;
        }

        public static string KindNameOf(string dataId, CharacterDataTable data)
        {
            string kindId = KindOf(dataId, data);
            return kindId != null && data.TryGetKind(kindId, out var kind) && !string.IsNullOrEmpty(kind.Name) ? kind.Name : string.Empty;
        }

        /// <summary>기사 데이터의 성향. 기사가 아니거나(종류로만 서 있음) 칸이 비었으면 없음.</summary>
        public static BattleDisposition DispositionOf(string dataId, CharacterDataTable data)
        {
            return data.TryResolveBattleStats(dataId, default, out var stats) ? stats.Disposition : BattleDisposition.None;
        }

        // 원거리 기사인가 — 전투와 같은 차례(데이터 → 비면 캐릭터 인스펙터)의 사거리로 가린다. body = 장면에 선 그 종류의 캐릭터.
        private static bool IsRanged(string dataId, Character body, CharacterDataTable data)
        {
            var inspectorStats = (body.BattleStats ?? new BattleStatsSettings()).ToBattleUnitStats();
            data.TryResolveBattleStats(dataId, inspectorStats, out var stats);
            return stats.AttackRange >= KiteRules.Default.RangedMinRange;
        }

        /// <summary>장면에 처음 서 있는 우리 편을 편성으로 옮겨 적는다(가장 가까운 열린 칸 · 원거리는 그 줄의 후열 · 위에서 아래 차례). 성향은 우리 편 · 적 모두 데이터 값에서 시작한다.</summary>
        public static BattleSetupSelection ReadDefault(UnityEngine.SceneManagement.Scene scene, CharacterDataTable data)
        {
            var selection = new BattleSetupSelection();
            var allies = CollectCharacters(scene, BattleTeam.Ally);
            allies.Sort((a, b) => b.transform.position.y.CompareTo(a.transform.position.y));

            var taken = new HashSet<int>();
            foreach (var ally in allies)
            {
                if (selection.IsFull)
                    break;

                string dataId = ally.DataId;
                if (KindOf(dataId, data) == null)
                    continue;

                bool isRanged = IsRanged(dataId, ally, data);
                Vector2 position = ally.transform.position;
                if (isRanged)
                    position.x = FormationGrid.AllyPosition(FormationGrid.Cell(FormationGrid.BackColumn, 0)).x;

                int cell = FormationGrid.NearestOpenCell(position, taken);
                if (selection.Add(dataId, cell, DispositionOf(dataId, data), isRanged))
                    taken.Add(cell);
            }

            foreach (var enemy in CollectCharacters(scene, BattleTeam.Enemy))
                selection.SetEnemyDisposition(enemy.name, DispositionOf(enemy.DataId, data));

            return selection;
        }

        /// <summary>고를 수 있는 목록: 장면에 본이 있는 종류의 기사(파일 차례) + 장면에 종류로만 서 있던 것.</summary>
        public static List<SetupRosterEntry> BuildRoster(UnityEngine.SceneManagement.Scene scene, CharacterDataTable data)
        {
            var templates = FindTemplates(scene, data);
            var roster = new List<SetupRosterEntry>();
            var seen = new HashSet<string>();

            foreach (var knight in data.Knights)
            {
                if (string.IsNullOrEmpty(knight.Kind) || !templates.TryGetValue(knight.Kind, out var template) || !seen.Add(knight.Id))
                    continue;

                roster.Add(new SetupRosterEntry
                {
                    DataId = knight.Id, Name = NameOf(knight.Id, data, knight.Id), KindName = KindNameOf(knight.Id, data), IsRanged = IsRanged(knight.Id, template, data),
                });
            }

            foreach (var ally in CollectCharacters(scene, BattleTeam.Ally))
            {
                string dataId = ally.DataId;
                if (KindOf(dataId, data) == null || !seen.Add(dataId))
                    continue;

                // 종류로만 서 있던 것은 이름이 곧 종류라 종류를 한 번만 쓴다.
                string name = NameOf(dataId, data, ally.name);
                string kindName = KindNameOf(dataId, data);
                roster.Add(new SetupRosterEntry
                {
                    DataId = dataId, Name = name, KindName = kindName == name ? string.Empty : kindName, IsRanged = IsRanged(dataId, ally, data),
                });
            }

            return roster;
        }

        public static List<SetupEnemy> ReadEnemies(UnityEngine.SceneManagement.Scene scene, CharacterDataTable data)
        {
            var enemies = CollectCharacters(scene, BattleTeam.Enemy);
            enemies.Sort((a, b) => b.transform.position.y.CompareTo(a.transform.position.y));

            var list = new List<SetupEnemy>(enemies.Count);
            foreach (var enemy in enemies)
                list.Add(new SetupEnemy { Key = enemy.name, Name = NameOf(enemy.DataId, data, enemy.name), KindName = KindNameOf(enemy.DataId, data) });

            return list;
        }

        /// <summary>고른 편성대로 우리 편을 새로 세우고(본은 지움) 고른 성향 · 임무를 붙인다.</summary>
        public static void Apply(UnityEngine.SceneManagement.Scene scene, BattleSetupSelection selection, CharacterDataTable data)
        {
            if (selection == null)
                return;

            var templates = FindTemplates(scene, data);
            var originals = CollectCharacters(scene, BattleTeam.Ally);

            for (int i = 0; i < selection.Allies.Count; i++)
            {
                var slot = selection.Allies[i];
                string kind = KindOf(slot.DataId, data);
                if (kind == null || !templates.TryGetValue(kind, out var template))
                {
                    Debug.LogWarning($"[BattleSetup] '{slot.DataId}' 의 종류({kind ?? "없음"})에 맞는 우리 편 본이 장면에 없어 세우지 못했습니다.");
                    continue;
                }

                var source = template.transform;
                Vector2 position = FormationGrid.AllyPosition(slot.Cell);
                var clone = Object.Instantiate(source.gameObject, new Vector3(position.x, position.y, source.position.z), source.rotation, source.parent);
                if (clone.scene != scene)
                    SceneManager.MoveGameObjectToScene(clone, scene);

                clone.name = $"Ally_{i + 1}_{slot.DataId}";
                clone.SetActive(true);
                clone.GetComponent<Character>().SetDataId(slot.DataId);
                SetChoices(clone, slot.Disposition, slot.Mission);
            }

            // 본은 지운다(꺼 두기만 하면 조종 기사 · 캐릭터 목록에 남는다). 전투가 모으기 전이라 바로 지운다.
            foreach (var original in originals)
                Object.DestroyImmediate(original.gameObject);

            foreach (var enemy in CollectCharacters(scene, BattleTeam.Enemy))
                SetChoices(enemy.gameObject, selection.EnemyDisposition(enemy.name), BattleMission.None);
        }

        // «없음»도 붙인다 — 붙이지 않으면 화면에는 «없음»인데 전투는 데이터의 성향을 쓴다.
        private static void SetChoices(GameObject target, BattleDisposition disposition, BattleMission mission)
        {
            var mark = target.GetComponent<BattleDispositionOverride>() ?? target.AddComponent<BattleDispositionOverride>();
            mark.Disposition = disposition;
            mark.Mission = mission;
        }

        // 종류마다 본 하나(이름 차례로 첫 것 — 실행마다 같게).
        internal static Dictionary<string, Character> FindTemplates(UnityEngine.SceneManagement.Scene scene, CharacterDataTable data)
        {
            var allies = CollectCharacters(scene, BattleTeam.Ally);
            allies.Sort((a, b) => string.CompareOrdinal(a.name, b.name));

            var templates = new Dictionary<string, Character>();
            foreach (var ally in allies)
            {
                string kind = KindOf(ally.DataId, data);
                if (kind != null && !templates.ContainsKey(kind))
                    templates.Add(kind, ally);
            }

            return templates;
        }

        // 그 장면의 켜진 캐릭터 가운데 한 편(꺼진 것은 전투에도 들지 않는다).
        internal static List<Character> CollectCharacters(UnityEngine.SceneManagement.Scene scene, BattleTeam team)
        {
            var list = new List<Character>();
            if (!scene.IsValid() || !scene.isLoaded)
                return list;

            foreach (var root in scene.GetRootGameObjects())
            {
                foreach (var character in root.GetComponentsInChildren<Character>(false))
                {
                    if (character != null && character.BattleTeam == team)
                        list.Add(character);
                }
            }

            return list;
        }
    }
}

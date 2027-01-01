using System;
using System.Collections.Generic;
using System.Text;

using Battles.Simulation;

namespace Battles.Result
{
    /// <summary>결과 창이 읽는 유닛 한 명(번호 · 편 · 보이는 이름 · 성향 꼬리표 · 궁극기가 있나).</summary>
    public readonly struct ResultUnit
    {
        public readonly int Id;
        public readonly BattleTeam Team;
        public readonly string Name;
        public readonly string DispositionTag;
        public readonly bool HasUltimate;

        public ResultUnit(int id, BattleTeam team, string name, string dispositionTag, bool hasUltimate = true)
        {
            Id = id;
            Team = team;
            Name = string.IsNullOrEmpty(name) ? "?" : name;
            DispositionTag = dispositionTag ?? string.Empty;
            HasUltimate = hasUltimate;
        }
    }

    /// <summary>결과 표의 기사 한 줄(센 숫자만 — 칸 이름 · 차례 · 색은 화면이 정한다).</summary>
    public sealed class BattleResultRow
    {
        public int Id;
        public BattleTeam Team;
        public string Name = string.Empty;
        public string DispositionTag = string.Empty;
        /// <summary>이름 곁의 표시(이긴 판 «MVP» · 진 판 우리 쪽 «으뜸» · 나머지는 빈 글).</summary>
        public string Badge = string.Empty;
        public int Kills;
        public int Deaths;
        public int Assists;
        public int Dealt;
        public int Taken;
        /// <summary>강공격을 막은 횟수(받아치기 포함) — 체간이 없어 통의 «그로기 유발» 자리에 막음 · 피함을 둔다 ⚑.</summary>
        public int Guards;
        /// <summary>강공격 · 궁극기를 피한 횟수.</summary>
        public int Evades;
        public bool HasUltimate;
        public int UltCasts;
        /// <summary>궁극기로 맞힌 적 수의 합(따라 찍기 타격은 세지 않는다).</summary>
        public int UltHits;
        /// <summary>내 궁극기가 끊긴 횟수.</summary>
        public int UltBroken;
        /// <summary>상대 궁극기를 끊은 횟수.</summary>
        public int UltBreaks;
        /// <summary>서 있던 시간(초 — 끝까지 서 있었으면 판 길이).</summary>
        public float AliveSec;
    }

    /// <summary>결과 창에 띄울 것(확정 원리 3절 순서: 승패 → MVP 크게 → 이긴 이유 3줄 → 결정적 장면). 글은 모두 여기서 만든다.</summary>
    public sealed class BattleResultSummary
    {
        public int MvpId = -1;
        public string MvpBadge = string.Empty;
        public string MvpName = string.Empty;
        public string MvpLine = string.Empty;
        public BattleTeam MvpTeam = BattleTeam.Ally;
        public int ComboCount;
        public string ReasonTitle = string.Empty;
        public readonly List<string> Lines = new List<string>(3);
        /// <summary>줄마다 «누구 이야기인가»(편 색 막대).</summary>
        public readonly List<BattleTeam> LineTeams = new List<BattleTeam>(3);
        /// <summary>표(우리 편 먼저 · 편 안에서는 받은 차례).</summary>
        public readonly List<BattleResultRow> Rows = new List<BattleResultRow>(6);
    }

    /// <summary>
    /// 한 판의 이벤트를 세어 결과 창의 «MVP · 이긴 이유 3줄 · 결정적 장면 · 연계 n회 · 기사별 표»를 만든다(순수 — 유니티 화면 없음 · 시험 가능 · 시뮬을 읽지 않는다).
    /// 규칙은 시험판(통)의 결과 창을 옮긴 것(⚑ 값 · 문구 그대로):
    /// ① 이기거나 비기면 첫 격파 · 지면 우리 쪽 첫 쓰러짐 ② 이긴 쪽에서 가장 많이 준 기사(비기면 모두) · 지면 우리 쪽에서 가장 많이 맞은 기사
    /// ③ 결정적 장면 — 이긴 쪽(비기면 모두)의 연계 장면이 맨 위(스킬 · 연계 한 장 3절), 없으면 점수가 가장 큰 장면(궁극기 다중 명중 · 상대 궁극기 끊음 · 물러섰다가 살아남음).
    ///    ①과 같은 순간(같은 기사가 1초 안에 한 일)은 다시 쓰지 않는다. 장면이 없으면 판을 끝낸 마지막 쓰러짐 → 끝까지 버틴 기사 → 짧은 한 줄.
    /// MVP = 준 피해 + 처치 × 60 + 도움 × 25 + 궁극기 끊기 × 40 + 생존 몫 × 50 이 가장 큰 기사(이긴 쪽 · 비기면 모두 · 같으면 번호가 작은 쪽) — 지면 우리 쪽 으뜸.
    /// 아직 없는 장면(지켜 냄)은 시뮬에 그 사건이 생기면 더한다.
    /// </summary>
    public sealed class BattleResultTally
    {
        // ── ⚑ 임시값(통의 값 그대로) ──
        private const float KillWeight = 60f;
        private const float AssistWeight = 25f;
        private const float UltBreakWeight = 40f;
        private const float SurviveWeight = 50f;
        /// <summary>도움으로 치는 시간(초): 내가 때린 적이 이 안에 다른 기사에게 쓰러짐.</summary>
        public const float AssistSec = 5f;
        private const float SameMomentSec = 1f;
        private const int SweepMin = 2;
        private const float UltMultiPerHit = 12f;
        private const float RetreatSurviveScore = 16f;
        private const float UltBreakScore = 20f;   // 둘을 맞힌 궁극기(24)보다 아래 · 물러섬보다 위 — 끊기는 거의 판마다 나와, 더 높이면 진 판의 열에 여덟이 이 한 줄이 된다
        private const int NoTick = -1;

        private sealed class Row
        {
            public int Kills;
            public int Deaths;
            public int Assists;
            public int Dealt;
            public int Taken;
            public int Guards;
            public int Evades;
            public int UltCasts;
            public int UltBroken;
            public int UltBreaks;
            public int DiedAt = NoTick;
            public int RetreatAt = NoTick;
        }

        private readonly struct Death
        {
            public readonly int Tick;
            public readonly int Id;
            public readonly int By;

            public Death(int tick, int id, int by)
            {
                Tick = tick;
                Id = id;
                By = by;
            }
        }

        private readonly struct ComboScene
        {
            public readonly int Tick;
            public readonly int CasterId;
            public readonly int ResponderId;
            public readonly ComboAction Action;

            public ComboScene(int tick, int casterId, int responderId, ComboAction action)
            {
                Tick = tick;
                CasterId = casterId;
                ResponderId = responderId;
                Action = action;
            }
        }

        private sealed class UltSession
        {
            public int Tick;
            public int CasterId;
            public readonly HashSet<int> Targets = new HashSet<int>();
        }

        private struct Scene
        {
            public int Tick;
            public int By;
            public BattleTeam Team;
            public float Score;
            public bool IsCombo;
            public string Text;
        }

        private readonly int _ticksPerSecond;
        private readonly Dictionary<int, Row> _rows = new Dictionary<int, Row>();
        private readonly Dictionary<(int target, int attacker), int> _lastHitTick = new Dictionary<(int, int), int>();
        private readonly List<Death> _deaths = new List<Death>();
        private readonly List<ComboScene> _combos = new List<ComboScene>();
        private readonly List<UltSession> _ultSessions = new List<UltSession>();
        private readonly List<(int tick, int breakerId, int brokenId)> _ultBreaks = new List<(int, int, int)>();
        private readonly Dictionary<int, UltSession> _openUlt = new Dictionary<int, UltSession>();

        public BattleResultTally(int ticksPerSecond)
        {
            _ticksPerSecond = Math.Max(1, ticksPerSecond);
        }

        /// <summary>마지막으로 센 이벤트의 틱(판이 끝난 틱으로 쓴다).</summary>
        public int LastTick { get; private set; }

        public int ComboCount => _combos.Count;

        public void Reset()
        {
            _rows.Clear();
            _lastHitTick.Clear();
            _deaths.Clear();
            _combos.Clear();
            _ultSessions.Clear();
            _ultBreaks.Clear();
            _openUlt.Clear();
            LastTick = 0;
        }

        public void Record(in BattleEvent battleEvent)
        {
            LastTick = Math.Max(LastTick, battleEvent.Tick);
            switch (battleEvent.Kind)
            {
                case BattleEventKind.Hit:
                case BattleEventKind.Skill:
                case BattleEventKind.UltHit:
                    RecordDamage(battleEvent);
                    return;

                case BattleEventKind.Down:
                    RecordDown(battleEvent);
                    return;

                case BattleEventKind.RetreatStart:
                {
                    var row = RowOf(battleEvent.SourceId);
                    if (row.RetreatAt == NoTick)
                        row.RetreatAt = battleEvent.Tick;
                    return;
                }

                case BattleEventKind.UltStart:
                    _openUlt.Remove(battleEvent.SourceId);
                    return;

                case BattleEventKind.UltFire:
                {
                    var session = new UltSession { Tick = battleEvent.Tick, CasterId = battleEvent.SourceId };
                    _ultSessions.Add(session);
                    RowOf(battleEvent.SourceId).UltCasts++;
                    _openUlt[battleEvent.SourceId] = session;
                    return;
                }

                case BattleEventKind.UltBroken:
                {
                    _ultBreaks.Add((battleEvent.Tick, battleEvent.SourceId, battleEvent.TargetId));
                    RowOf(battleEvent.SourceId).UltBreaks++;
                    RowOf(battleEvent.TargetId).UltBroken++;
                    return;
                }

                case BattleEventKind.Guarded:
                case BattleEventKind.Parried:
                    RowOf(battleEvent.SourceId).Guards++;
                    return;

                case BattleEventKind.Evaded:
                case BattleEventKind.UltDodged:
                    RowOf(battleEvent.SourceId).Evades++;
                    return;

                case BattleEventKind.Combo:
                    // 호응 기사의 따라 찍기 타격(UltHit · Source = 호응 기사)이 그의 예전 궁극기 묶음에 들지 않게 닫는다.
                    _openUlt.Remove(battleEvent.SourceId);
                    _combos.Add(new ComboScene(battleEvent.Tick, battleEvent.TargetId, battleEvent.SourceId, (ComboAction)battleEvent.Value));
                    return;
            }
        }

        /// <param name="comboName">caster · responder 가 특화 짝이면 그 전용 이름(없으면 null) — 장면 글에 쓴다.</param>
        public BattleResultSummary Summarize(BattleOutcome outcome, IReadOnlyList<ResultUnit> units, Func<int, int, string> comboName = null)
        {
            var summary = new BattleResultSummary { ComboCount = _combos.Count };
            if (units == null || units.Count == 0)
                return summary;

            var byId = new Dictionary<int, ResultUnit>(units.Count);
            for (int i = 0; i < units.Count; i++)
                byId[units[i].Id] = units[i];

            bool isLoss = outcome == BattleOutcome.Defeat;
            BattleTeam? winner = outcome == BattleOutcome.Victory ? BattleTeam.Ally : outcome == BattleOutcome.Defeat ? BattleTeam.Enemy : (BattleTeam?)null;
            int endTick = Math.Max(1, LastTick);

            PickMvp(summary, units, winner, isLoss, endTick);
            AddRows(summary, units, BattleTeam.Ally, isLoss, endTick);
            AddRows(summary, units, BattleTeam.Enemy, isLoss, endTick);

            summary.ReasonTitle = outcome == BattleOutcome.Victory ? "이긴 이유" : isLoss ? "진 이유" : "승부를 가른 장면";

            // ① 첫 격파 · 우리 쪽 첫 쓰러짐
            Death? first = null;
            if (isLoss)
            {
                foreach (var death in _deaths)
                {
                    if (byId.TryGetValue(death.Id, out var victim) && victim.Team == BattleTeam.Ally)
                    {
                        first = death;
                        break;
                    }
                }

                if (first.HasValue)
                {
                    var d = first.Value;
                    summary.Lines.Add($"우리 쪽 첫 쓰러짐 — {Clock(d.Tick)} {Who(byId, d.Id)}{Josa(NameOf(byId, d.Id), "이", "가")} {Who(byId, d.By)}에게 쓰러짐");
                }
                else
                {
                    summary.Lines.Add("우리 쪽 첫 쓰러짐 — 쓰러진 기사 없음");
                }

                summary.LineTeams.Add(BattleTeam.Ally);
            }
            else
            {
                first = _deaths.Count > 0 ? _deaths[0] : (Death?)null;
                if (first.HasValue)
                {
                    summary.Lines.Add(KillLine("첫 격파", byId, first.Value));
                    summary.LineTeams.Add(TeamOf(byId, first.Value.By));
                }
                else
                {
                    summary.Lines.Add("첫 격파 — 끝까지 아무도 쓰러지지 않음");
                    summary.LineTeams.Add(BattleTeam.Ally);
                }
            }

            // ② 가장 많이 준 기사 · 가장 많이 맞은 기사
            int topId = -1;
            int topValue = int.MinValue;
            foreach (var unit in units)
            {
                if (isLoss ? unit.Team != BattleTeam.Ally : winner.HasValue && unit.Team != winner.Value)
                    continue;

                var row = RowOf(unit.Id);
                int value = isLoss ? row.Taken : row.Dealt;
                if (value > topValue || (value == topValue && unit.Id < topId))
                {
                    topValue = value;
                    topId = unit.Id;
                }
            }

            if (topId >= 0)
            {
                summary.Lines.Add(isLoss
                    ? $"가장 많이 맞은 기사 — {Who(byId, topId)} • 받은 피해 {topValue}"
                    : $"가장 많이 준 기사 — {Who(byId, topId)} • 준 피해 {topValue}");
                summary.LineTeams.Add(TeamOf(byId, topId));
            }

            // ③ 결정적 장면(이긴 쪽 · 비기면 모두 — 지면 상대의 장면)
            var scene = PickScene(byId, winner, first, comboName);
            if (scene.HasValue)
            {
                summary.Lines.Add($"결정적 장면 — {Clock(scene.Value.Tick)} {scene.Value.Text}");
                summary.LineTeams.Add(scene.Value.Team);
            }
            else
            {
                AddFallbackLine(summary, byId, units, outcome, winner, first);
            }

            return summary;
        }

        private void RecordDamage(in BattleEvent battleEvent)
        {
            if (battleEvent.Value <= 0)
                return;

            RowOf(battleEvent.SourceId).Dealt += battleEvent.Value;
            RowOf(battleEvent.TargetId).Taken += battleEvent.Value;
            _lastHitTick[(battleEvent.TargetId, battleEvent.SourceId)] = battleEvent.Tick;

            if (battleEvent.Kind == BattleEventKind.UltHit && _openUlt.TryGetValue(battleEvent.SourceId, out var session))
                session.Targets.Add(battleEvent.TargetId);
        }

        private void RecordDown(in BattleEvent battleEvent)
        {
            int victimId = battleEvent.TargetId;
            int killerId = battleEvent.SourceId;
            var victim = RowOf(victimId);
            victim.Deaths++;
            if (victim.DiedAt == NoTick)
                victim.DiedAt = battleEvent.Tick;

            _deaths.Add(new Death(battleEvent.Tick, victimId, killerId));
            if (killerId >= 0 && killerId != victimId)
                RowOf(killerId).Kills++;

            // 도움: 쓰러지기 전 AssistSec 안에 그 유닛을 친 다른 유닛(처치한 유닛 빼고).
            int since = battleEvent.Tick - (int)Math.Round(AssistSec * _ticksPerSecond);
            foreach (var pair in _lastHitTick)
            {
                if (pair.Key.target != victimId || pair.Key.attacker == killerId || pair.Key.attacker == victimId || pair.Value < since)
                    continue;

                RowOf(pair.Key.attacker).Assists++;
            }
        }

        private void PickMvp(BattleResultSummary summary, IReadOnlyList<ResultUnit> units, BattleTeam? winner, bool isLoss, int endTick)
        {
            // 지면 우리 쪽에서 고른다(«우리 쪽 으뜸»).
            BattleTeam? side = isLoss ? BattleTeam.Ally : winner;
            int bestId = -1;
            float bestScore = float.MinValue;
            ResultUnit best = default;
            foreach (var unit in units)
            {
                if (side.HasValue && unit.Team != side.Value)
                    continue;

                var row = RowOf(unit.Id);
                float score = row.Dealt + row.Kills * KillWeight + row.Assists * AssistWeight + row.UltBreaks * UltBreakWeight + AliveShare(row, endTick) * SurviveWeight;
                if (score > bestScore || (score == bestScore && unit.Id < bestId))
                {
                    bestScore = score;
                    bestId = unit.Id;
                    best = unit;
                }
            }

            if (bestId < 0)
                return;

            var bestRow = RowOf(bestId);
            summary.MvpId = bestId;
            summary.MvpTeam = best.Team;
            summary.MvpBadge = isLoss ? "우리 쪽 으뜸" : "MVP";
            summary.MvpName = DisplayName(best);
            summary.MvpLine = $"처치 {bestRow.Kills} • 준 피해 {bestRow.Dealt} • 생존 {AliveSec(bestRow, endTick):0.0}초";
        }

        private void AddRows(BattleResultSummary summary, IReadOnlyList<ResultUnit> units, BattleTeam team, bool isLoss, int endTick)
        {
            foreach (var unit in units)
            {
                if (unit.Team != team)
                    continue;

                var row = RowOf(unit.Id);
                summary.Rows.Add(new BattleResultRow
                {
                    Id = unit.Id,
                    Team = unit.Team,
                    Name = DisplayName(unit),
                    DispositionTag = unit.DispositionTag,
                    Badge = unit.Id != summary.MvpId ? string.Empty : isLoss ? "으뜸" : "MVP",
                    Kills = row.Kills,
                    Deaths = row.Deaths,
                    Assists = row.Assists,
                    Dealt = row.Dealt,
                    Taken = row.Taken,
                    Guards = row.Guards,
                    Evades = row.Evades,
                    HasUltimate = unit.HasUltimate,
                    UltCasts = row.UltCasts,
                    UltHits = CountUltHits(unit.Id),
                    UltBroken = row.UltBroken,
                    UltBreaks = row.UltBreaks,
                    AliveSec = AliveSec(row, endTick),
                });
            }
        }

        private int CountUltHits(int casterId)
        {
            int hits = 0;
            foreach (var session in _ultSessions)
            {
                if (session.CasterId == casterId)
                    hits += session.Targets.Count;
            }

            return hits;
        }

        private Scene? PickScene(Dictionary<int, ResultUnit> byId, BattleTeam? side, Death? first, Func<int, int, string> comboName)
        {
            int sameTicks = (int)Math.Round(SameMomentSec * _ticksPerSecond);
            bool SameMomentAsFirst(int by, int tick) => first.HasValue && by == first.Value.By && Math.Abs(tick - first.Value.Tick) <= sameTicks;

            Scene? best = null;
            void Consider(Scene scene)
            {
                if ((side.HasValue && scene.Team != side.Value) || SameMomentAsFirst(scene.By, scene.Tick))
                    return;

                if (!best.HasValue)
                {
                    best = scene;
                    return;
                }

                var current = best.Value;
                // 연계 장면이 맨 위(특화 이름이 있는 것 먼저는 점수로) → 점수 → 먼저 일어난 것 → 번호.
                bool better = scene.IsCombo != current.IsCombo ? scene.IsCombo
                    : scene.Score != current.Score ? scene.Score > current.Score
                    : scene.Tick != current.Tick ? scene.Tick < current.Tick
                    : scene.By < current.By;
                if (better)
                    best = scene;
            }

            foreach (var combo in _combos)
            {
                string special = comboName?.Invoke(combo.CasterId, combo.ResponderId);
                string caster = NameOf(byId, combo.CasterId);
                string responder = NameOf(byId, combo.ResponderId);
                string what = combo.Action == ComboAction.Widen ? "넓히기" : "따라 찍기";
                Consider(new Scene
                {
                    Tick = combo.Tick,
                    By = combo.CasterId,
                    Team = TeamOf(byId, combo.CasterId),
                    Score = string.IsNullOrEmpty(special) ? 0f : 1f,
                    IsCombo = true,
                    Text = string.IsNullOrEmpty(special) ? $"{caster} & {responder} 연계 — {what}" : $"{caster} & {responder} 연계 “{special}”",
                });
            }

            foreach (var session in _ultSessions)
            {
                if (session.Targets.Count < SweepMin)
                    continue;

                Consider(new Scene
                {
                    Tick = session.Tick,
                    By = session.CasterId,
                    Team = TeamOf(byId, session.CasterId),
                    Score = session.Targets.Count * UltMultiPerHit,
                    Text = $"{Who(byId, session.CasterId)}의 궁극기가 {session.Targets.Count}명을 맞힘",
                });
            }

            foreach (var (tick, breakerId, brokenId) in _ultBreaks)
            {
                Consider(new Scene
                {
                    Tick = tick,
                    By = breakerId,
                    Team = TeamOf(byId, breakerId),
                    Score = UltBreakScore,
                    Text = $"{Who(byId, breakerId)}{Josa(NameOf(byId, breakerId), "이", "가")} {Who(byId, brokenId)}의 궁극기를 끊음",
                });
            }

            foreach (var pair in _rows)
            {
                var row = pair.Value;
                if (row.RetreatAt == NoTick || row.Deaths > 0 || !byId.ContainsKey(pair.Key))
                    continue;

                Consider(new Scene
                {
                    Tick = row.RetreatAt,
                    By = pair.Key,
                    Team = TeamOf(byId, pair.Key),
                    Score = RetreatSurviveScore,
                    Text = $"{Who(byId, pair.Key)}{Josa(NameOf(byId, pair.Key), "이", "가")} 물러섰다가 살아남음",
                });
            }

            return best;
        }

        // 장면이 없던 판: 판을 끝낸 마지막 쓰러짐(①과 다른 것) → 가장 많이 맞고도 서 있던 기사 → 짧은 한 줄.
        private void AddFallbackLine(BattleResultSummary summary, Dictionary<int, ResultUnit> byId, IReadOnlyList<ResultUnit> units,
            BattleOutcome outcome, BattleTeam? winner, Death? first)
        {
            BattleTeam? loser = outcome == BattleOutcome.Victory ? BattleTeam.Enemy : outcome == BattleOutcome.Defeat ? BattleTeam.Ally : (BattleTeam?)null;
            Death? last = null;
            foreach (var death in _deaths)
            {
                if (!loser.HasValue || TeamOf(byId, death.Id) == loser.Value)
                    last = death;
            }

            if (last.HasValue && !(first.HasValue && last.Value.Id == first.Value.Id && last.Value.Tick == first.Value.Tick))
            {
                summary.Lines.Add(KillLine("판을 끝낸 한 방", byId, last.Value));
                summary.LineTeams.Add(TeamOf(byId, last.Value.By));
                return;
            }

            int stoodId = -1;
            int stoodTaken = 0;
            foreach (var unit in units)
            {
                var row = RowOf(unit.Id);
                if (row.Deaths > 0 || row.Taken <= 0 || (winner.HasValue && unit.Team != winner.Value))
                    continue;

                if (row.Taken > stoodTaken || (row.Taken == stoodTaken && unit.Id < stoodId))
                {
                    stoodTaken = row.Taken;
                    stoodId = unit.Id;
                }
            }

            if (stoodId >= 0)
            {
                summary.Lines.Add($"끝까지 버틴 기사 — {Who(byId, stoodId)} • 받은 피해 {stoodTaken}에도 서 있었음");
                summary.LineTeams.Add(TeamOf(byId, stoodId));
                return;
            }

            summary.Lines.Add("큰 장면 없이 끝까지 맞붙음");
            summary.LineTeams.Add(BattleTeam.Ally);
        }

        private string KillLine(string head, Dictionary<int, ResultUnit> byId, Death death)
        {
            return $"{head} — {Clock(death.Tick)} {Who(byId, death.By)}{Josa(NameOf(byId, death.By), "이", "가")} {Who(byId, death.Id)}{Josa(NameOf(byId, death.Id), "을", "를")} 쓰러뜨림";
        }

        private Row RowOf(int unitId)
        {
            if (!_rows.TryGetValue(unitId, out var row))
            {
                row = new Row();
                _rows[unitId] = row;
            }

            return row;
        }

        private float AliveSec(Row row, int endTick) => (row.DiedAt == NoTick ? endTick : row.DiedAt) / (float)_ticksPerSecond;

        private static float AliveShare(Row row, int endTick)
        {
            int alive = row.DiedAt == NoTick ? endTick : row.DiedAt;
            return Math.Min(1f, alive / (float)Math.Max(1, endTick));
        }

        private string Clock(int tick)
        {
            int seconds = Math.Max(0, tick / _ticksPerSecond);
            return $"{seconds / 60}:{seconds % 60:00}";
        }

        private static string NameOf(Dictionary<int, ResultUnit> byId, int id) => byId.TryGetValue(id, out var unit) ? DisplayName(unit) : "?";

        // 양 편에 같은 기사가 설 수 있다 — 상대는 이름 앞에 «적»을 붙여 우리끼리 싸운 것처럼 읽히지 않게 한다.
        private static string DisplayName(in ResultUnit unit) => unit.Team == BattleTeam.Enemy ? $"적 {unit.Name}" : unit.Name;

        private static BattleTeam TeamOf(Dictionary<int, ResultUnit> byId, int id) => byId.TryGetValue(id, out var unit) ? unit.Team : BattleTeam.Ally;

        // «이름(성향)» — 조사는 이름 끝 글자로 고른다(괄호는 읽지 않는다).
        private static string Who(Dictionary<int, ResultUnit> byId, int id)
        {
            if (!byId.TryGetValue(id, out var unit))
                return "?";

            return string.IsNullOrEmpty(unit.DispositionTag) ? DisplayName(unit) : $"{DisplayName(unit)}({unit.DispositionTag})";
        }

        /// <summary>성향의 짧은 꼬리표(통의 꼬리표 그대로) — 없으면 빈 글.</summary>
        public static string DispositionTag(BattleDisposition disposition) => disposition switch
        {
            BattleDisposition.Duel => "결투",
            BattleDisposition.Protect => "보호",
            BattleDisposition.Rearguard => "후방",
            BattleDisposition.Breakthrough => "돌파",
            BattleDisposition.Evasive => "회피",
            BattleDisposition.Aoe => "광역",
            BattleDisposition.SaveSkill => "아낌",
            BattleDisposition.NoRetreat => "거부",
            BattleDisposition.Pursuit => "추격",
            BattleDisposition.HoldLine => "고수",
            _ => string.Empty,
        };

        /// <summary>받침이 있으면 withFinal(이 · 을), 없으면 withoutFinal(가 · 를). 한글이 아니면 숫자 읽기로, 그 밖은 받침 없음.</summary>
        public static string Josa(string word, string withFinal, string withoutFinal)
        {
            if (string.IsNullOrEmpty(word))
                return withoutFinal;

            char last = word[word.Length - 1];
            if (last >= '\uAC00' && last <= '\uD7A3')
                return (last - 0xAC00) % 28 != 0 ? withFinal : withoutFinal;

            // 0 영 · 1 일 · 3 삼 · 6 육 · 7 칠 · 8 팔 = 받침 있음
            if (last >= '0' && last <= '9')
                return "013678".IndexOf(last) >= 0 ? withFinal : withoutFinal;

            return withoutFinal;
        }
    }
}

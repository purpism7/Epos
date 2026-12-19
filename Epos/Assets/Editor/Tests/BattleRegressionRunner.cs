using System;
using System.Collections.Generic;
using UnityEngine;

using Battles.Simulation;

namespace Battles.Tests
{
    /// <summary>회귀 시험의 기준 판 하나: 유닛을 넣는 순서(= 유닛 번호)대로 편 · 자리 · 능력치.</summary>
    public sealed class BattleScenario
    {
        public readonly struct Unit
        {
            public readonly BattleTeam Team;
            public readonly Vector2 Position;
            public readonly BattleUnitStats Stats;

            public Unit(BattleTeam team, Vector2 position, BattleUnitStats stats)
            {
                Team = team;
                Position = position;
                Stats = stats;
            }
        }

        public string Name { get; }
        public BattleRules Rules { get; }
        public IReadOnlyList<Unit> Units { get; }

        public BattleScenario(string name, BattleRules rules, IReadOnlyList<Unit> units)
        {
            Name = name;
            Rules = rules;
            Units = units ?? Array.Empty<Unit>();
        }
    }

    /// <summary>기준 판을 끝까지 돌린 결과. TraceHash 가 모든 이벤트와 끝 상태를 바이트까지 담는다.</summary>
    public sealed class BattleRunResult
    {
        public ulong TraceHash { get; }
        public BattleOutcome Outcome { get; }
        /// <summary>판이 끝난 틱(끝나지 않았으면 -1).</summary>
        public int OutcomeTick { get; }
        /// <summary>전투 불능이 된 (틱, 유닛 번호) — 생긴 순서.</summary>
        public IReadOnlyList<(int Tick, int UnitId)> Downs { get; }
        /// <summary>끝났을 때의 HP — 유닛 번호 순.</summary>
        public IReadOnlyList<int> FinalHp { get; }

        public BattleRunResult(ulong traceHash, BattleOutcome outcome, int outcomeTick,
            IReadOnlyList<(int Tick, int UnitId)> downs, IReadOnlyList<int> finalHp)
        {
            TraceHash = traceHash;
            Outcome = outcome;
            OutcomeTick = outcomeTick;
            Downs = downs;
            FinalHp = finalHp;
        }
    }

    /// <summary>
    /// 회귀 시험의 판 돌리개(결정론 규약 1-7 🔵 «같은 입력 → 같은 결과(바이트까지)»). 장면 · 그림 · 시간 없이 시뮬만 돌린다.
    /// - 판 끝은 BattleManager 와 같은 규칙으로 가린다: 누가 쓰러진 틱에만 BattleOutcomeJudge 로 본다.
    /// - 기록 = 틱마다 생긴 이벤트(키 · 틱 · 주체 · 대상 · 값 · 좌표의 비트) + 끝났을 때 유닛 상태(자리 비트 · HP · 불능 · 하는 일 · 표적)를 FNV-1a 64비트로 접는다.
    ///   같은 빌드 · 같은 플랫폼에서 같아야 한다(실수 계산이 플랫폼마다 다를 수 있다 — 시뮬 머리말).
    /// </summary>
    public static class BattleRegressionRunner
    {
        private const ulong FnvOffsetBasis = 14695981039346656037UL;
        private const ulong FnvPrime = 1099511628211UL;

        /// <summary>판을 끝(승패)까지 돌린다. maxTicks 안에 끝나지 않으면 그때까지의 기록을 돌려준다(Outcome = Ongoing).</summary>
        public static BattleRunResult Run(BattleScenario scenario, int maxTicks)
        {
            return Run(scenario, maxTicks, null);
        }

        /// <param name="judgementRules">성향 판단 규칙(BattleManager 는 인스펙터 값을 준다). null 이면 성향을 쓰지 않는다.</param>
        public static BattleRunResult Run(BattleScenario scenario, int maxTicks, JudgementRules judgementRules)
        {
            // BattleManager 와 같은 표적 고르기 · 같은 값(인스펙터 기본값 = 판단 명세 ⑥).
            var simulation = new BattleSimulation(scenario.Rules, new TargetScoreSelector(TargetScoreRules.Default), HeavyAttackRules.Default,
                judgementRules);
            for (int i = 0; i < scenario.Units.Count; i++)
            {
                var unit = scenario.Units[i];
                simulation.AddUnit(unit.Team, unit.Position, unit.Stats);
            }

            ulong hash = FnvOffsetBasis;
            var downs = new List<(int Tick, int UnitId)>();
            var outcome = BattleOutcome.Ongoing;
            int outcomeTick = -1;

            for (int step = 0; step < maxTicks && outcome == BattleOutcome.Ongoing; step++)
            {
                simulation.Tick();

                bool hasDown = false;
                for (int i = 0; i < simulation.EventCount; i++)
                {
                    var battleEvent = simulation.GetEvent(i);
                    hash = AddEvent(hash, battleEvent);

                    if (battleEvent.Kind == BattleEventKind.Down)
                    {
                        hasDown = true;
                        downs.Add((battleEvent.Tick, battleEvent.TargetId));
                    }
                }

                if (!hasDown)
                    continue;

                outcome = BattleOutcomeJudge.Evaluate(simulation.Units);
                if (outcome != BattleOutcome.Ongoing)
                    outcomeTick = simulation.CurrentTick;
            }

            var finalHp = new List<int>(simulation.UnitCount);
            for (int i = 0; i < simulation.UnitCount; i++)
            {
                simulation.TryGetUnit(i, out var unit);
                hash = AddFinalState(hash, unit);
                finalHp.Add(unit.Hp);
            }

            return new BattleRunResult(hash, outcome, outcomeTick, downs, finalHp);
        }

        private static ulong AddEvent(ulong hash, BattleEvent battleEvent)
        {
            hash = AddInt(hash, (int)battleEvent.Kind);
            hash = AddInt(hash, battleEvent.Tick);
            hash = AddInt(hash, battleEvent.SourceId);
            hash = AddInt(hash, battleEvent.TargetId);
            hash = AddInt(hash, battleEvent.Value);
            hash = AddInt(hash, BitConverter.SingleToInt32Bits(battleEvent.Position.x));
            return AddInt(hash, BitConverter.SingleToInt32Bits(battleEvent.Position.y));
        }

        private static ulong AddFinalState(ulong hash, BattleUnit unit)
        {
            hash = AddInt(hash, unit.Id);
            hash = AddInt(hash, unit.Hp);
            hash = AddInt(hash, unit.IsDown ? 1 : 0);
            hash = AddInt(hash, (int)unit.Activity);
            hash = AddInt(hash, unit.TargetId);
            hash = AddInt(hash, BitConverter.SingleToInt32Bits(unit.Position.x));
            return AddInt(hash, BitConverter.SingleToInt32Bits(unit.Position.y));
        }

        // 정수를 작은 끝 바이트 순서로 하나씩 접는다(FNV-1a).
        private static ulong AddInt(ulong hash, int value)
        {
            unchecked
            {
                for (int shift = 0; shift < 32; shift += 8)
                {
                    hash ^= (byte)(value >> shift);
                    hash *= FnvPrime;
                }
            }

            return hash;
        }
    }
}

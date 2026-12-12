// 리플레이 — seed + 규칙 해시 + 명령 기록(틱 번호 붙은 것)만으로 같은 전투를 다시 돌린다(결정론 규약 조5 «시드 + 입력 로그», 영상 0바이트).
// 쓰임: ① AI 가 규칙을 고친 뒤 대표 전투를 다시 돌려 «예전과 같은가» 확인 ② 플레이 기록을 파일로 남겨 버그 재현.
import type { Rules } from './rules.ts';
import type { World, SimEvent } from './types.ts';
import type { Command, StampedCommand } from './commands.ts';
import { createWorld, step, stateHash } from './world.ts';
import { Hasher } from './hash.ts';

export type ReplayLog = { version: 1; seed: number; rulesHash: string; commands: StampedCommand[]; endTick: number };

export type BattleSummary = {
  outcome: string; endTick: number; stateHash: string; eventsHash: string;
  commander: { hp: number; posture: number; alive: boolean }; deputy: { hp: number; alive: boolean };
  order: number; allyAlive: number; enemyAlive: number; enemyHeroesDown: number;
  counts: Record<string, number>;   // 의미 이벤트 종류별 개수(hit·death·groggy·tactic·deputySkill·order·dodge·tacticMode·end)
  tactics: string[];                // 쓴 전법 차례
};

export function rulesHash(rules: Rules): string { return new Hasher().str(JSON.stringify(rules)).hex(); }

/** 이벤트 흐름 해시를 이어 붙인다(같은 틱 안 순서까지 같아야 같은 값). */
export function hashEvents(h: Hasher, events: readonly SimEvent[]): void {
  for (const e of events) { h.num(e.t).str(e.type); for (const [k, v] of Object.entries(e)) if (k !== 't' && k !== 'type') typeof v === 'number' ? h.num(v) : h.str(typeof v === 'string' ? v : JSON.stringify(v)); }
}

export class Recorder {
  readonly log: ReplayLog;
  readonly eh = new Hasher();
  readonly counts: Record<string, number> = {};
  readonly tactics: string[] = [];
  constructor(rules: Rules, seed: number) { this.log = { version: 1, seed, rulesHash: rulesHash(rules), commands: [], endTick: 0 }; }
  /** step 을 감싼다: 적용된 명령을 기록하고 이벤트를 해시한다. */
  step(w: World, cmds: readonly Command[]): void {
    const tickBefore = w.tick;
    const applied = step(w, cmds);
    for (const c of applied) this.log.commands.push({ tick: tickBefore, cmd: c });
    hashEvents(this.eh, w.events);
    for (const e of w.events) { this.counts[e.type] = (this.counts[e.type] ?? 0) + 1; if (e.type === 'tactic') this.tactics.push(e.tactic); if (e.type === 'deputySkill') this.tactics.push('deputy:' + e.skill); }
    this.log.endTick = w.tick;
  }
}

export function summarize(w: World, rec: Recorder): BattleSummary {
  const c = w.units[w.commanderId], d = w.units[w.deputyId];
  let ally = 0, enemy = 0; for (const u of w.units) if (u.state !== 'dead') { if (u.team === 0) ally++; else enemy++; }
  return {
    outcome: w.result?.outcome ?? 'running', endTick: w.tick, stateHash: stateHash(w), eventsHash: rec.eh.hex(),
    commander: { hp: round(c.hp), posture: round(c.posture), alive: c.state !== 'dead' }, deputy: { hp: round(d.hp), alive: d.state !== 'dead' },
    order: w.order, allyAlive: ally, enemyAlive: enemy, enemyHeroesDown: w.enemyHeroesDown, counts: { ...rec.counts }, tactics: [...rec.tactics],
  };
}
const round = (v: number) => Math.round(v * 1000) / 1000;

/** 기록을 다시 돌린다. 정지(전법 조준) 중인데 그 틱에 남은 명령이 없으면 기록이 깨진 것 → 오류. */
export function runReplay(rules: Rules, log: ReplayLog): { world: World; summary: BattleSummary } {
  if (rulesHash(rules) !== log.rulesHash) throw new Error(`규칙이 기록 때와 다르다(${rulesHash(rules)} ≠ ${log.rulesHash}) — 같은 규칙으로만 리플레이`);
  const w = createWorld(rules, log.seed); const rec = new Recorder(rules, log.seed);
  let i = 0, guard = 0;
  while (!w.result && w.tick < log.endTick) {
    const batch: Command[] = [];
    while (i < log.commands.length && log.commands[i].tick === w.tick) batch.push(log.commands[i++].cmd);
    const before = w.tick; rec.step(w, batch);
    if (w.tick === before && batch.length === 0) { if (++guard > 2) throw new Error(`틱 ${w.tick} 에서 정지했는데 기록에 풀어 줄 명령이 없다`); } else guard = 0;
  }
  return { world: w, summary: summarize(w, rec) };
}

/** 봇으로 한 판을 끝까지(또는 maxTicks) 돌리고 기록·요약을 돌려준다. */
export function runBotBattle(rules: Rules, seed: number, bot: (w: World) => Command[], maxTicks = Infinity): { world: World; log: ReplayLog; summary: BattleSummary } {
  const w = createWorld(rules, seed); const rec = new Recorder(rules, seed);
  let stuck = 0;
  while (!w.result && w.tick < maxTicks) {
    const before = w.tick; rec.step(w, bot(w));
    if (w.tick === before) { if (++stuck > 5) throw new Error(`틱 ${w.tick}: 전법 정지에서 빠져나오지 못함(봇 명령이 모두 무효) — 봇 또는 명령 규칙 버그`); } else stuck = 0;
  }
  return { world: w, log: rec.log, summary: summarize(w, rec) };
}

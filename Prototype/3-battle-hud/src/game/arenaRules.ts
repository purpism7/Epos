// 아레나 규칙 만들기·돌리기(v0) — 게임 층(읽고 잇기만, 규칙은 시뮬).
// ① mergeRules: rules.json 위에 src/data/arena.json 을 덮어쓴다(지시서 1절 — 시뮬은 합쳐진 규칙만 안다). 화면·시험·도구가 같은 함수를 쓴다.
//    합치는 법: 객체(평범한 {})는 키마다 깊게 합치고 · 배열·숫자·글자는 덮어쓰는 쪽으로 바꿔 끼운다(squads: [] = 분대 없음) · 바탕은 건드리지 않는다(사본).
// ② runArena: 한 판을 끝까지(명령 = 틱별 목록 또는 함수) 돌리고 요약·기록·격파 순서·기사별 집계를 돌려준다(밸런스 도구·시험·골든).
import arenaJson from '../data/arena.json' with { type: 'json' };
import bondsJson from '../data/arenaBonds.json' with { type: 'json' };
import specJson from '../data/arenaSpec.json' with { type: 'json' };
import type { Rules } from '../sim/rules.ts';
import type { World } from '../sim/types.ts';
import type { Command } from '../sim/commands.ts';
import { createWorld } from '../sim/world.ts';
import { Recorder, summarize, type BattleSummary, type ReplayLog } from '../sim/replay.ts';
import { arenaKnights, dispositionName } from '../sim/arena.ts';

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/** 깊은 덮어쓰기(바탕은 그대로 — 새 객체). 객체 ↔ 객체만 합치고, 그 밖(배열 포함)은 덮어쓰는 값으로 바꾼다. */
export function mergeRules<T>(base: T, over: unknown): T {
  const merge = (a: unknown, b: unknown): unknown => {
    if (!isObj(a) || !isObj(b)) return clone(b);
    const out: Record<string, unknown> = { ...a };
    for (const [k, v] of Object.entries(b)) out[k] = k in a ? merge(a[k], v) : clone(v);
    return out;
  };
  return merge(clone(base), over) as T;
}

/** 아레나 규칙 = 바탕 규칙(보통 rules.json) + arena.json(또는 다른 덮개). */
export function arenaRulesFrom(base: Rules, overlay: unknown = arenaJson): Rules { return mergeRules(base, overlay); }

/** 시연 덮개(9단계 2026-11-06 — 연계 = 호응 · 일반기): arena.json 위에 한 번 더 덮는다. 화면(arenaApp)만 덮는다 — arenaRulesFrom(base) 만 쓰는 옛 Node 시험·골든·밸런스 도구는 덮개 없이 = 옛 판 그대로.
 *  덮은 판의 시험·골든 = tests/arenaCombo.test.ts(tests/fixtures/golden-combo.json). */
export const ARENA_PLAY: unknown = bondsJson;
/** 아레나 규칙 + 시연 덮개(화면이 실제로 돌리는 판). */
export function arenaPlayRules(base: Rules, play: unknown = ARENA_PLAY): Rules { return overlayRules(arenaRulesFrom(base), play); }

/** 명세 맞춤 덮개(2026-11-16 밤샘 시험판 — src/data/arenaSpec.json): 시연 덮개 위에 한 번 더(세 인물 + 적 3 · 물러섬 15% · 임무 구역 · 상성 · 호응 동시 · 판단력 아낌).
 *  화면은 기본으로 이것(주소 ?spec=0 = 옛 시연 판) · Node 시험 = tests/arenaSpec.test.ts. 옛 시험·골든은 이것을 모른다. */
export const ARENA_SPEC: unknown = mergeRules(bondsJson as unknown, specJson);
/** 아레나 규칙 + 명세 맞춤 덮개. */
export function arenaSpecRules(base: Rules): Rules { return overlayRules(arenaRulesFrom(base), ARENA_SPEC); }

/** 덮개 씌우기: mergeRules + 덮개의 deputySkillsAdd(배열은 통째로 바뀌므로 궁극기 정의는 «끝에 덧붙이기»로 — 같은 id 가 이미 있으면 건너뜀). */
export function overlayRules(r: Rules, over: unknown): Rules {
  if (!isObj(over)) return mergeRules(r, over);
  const { deputySkillsAdd, ...rest } = over as Record<string, unknown> & { deputySkillsAdd?: Rules['deputy']['skills'] };
  const out = mergeRules(r, rest);
  for (const k of deputySkillsAdd ?? []) if (!out.deputy.skills.some(d => d.id === k.id)) out.deputy.skills.push(clone(k));
  return out;
}

export type KnightStat = { id: number; team: 0 | 1; slot: number; type: string; name: string; disp: string; alive: boolean; hp: number; hpMax: number; kills: number; dmg: number; retreats: number; ults: number; ultBreaks: number; holds: number; intents: number; diedAt: number };
export type ArenaRun = { world: World; log: ReplayLog; summary: BattleSummary; deaths: { t: number; id: number; by: number }[]; knights: KnightStat[]; key: string };

/** 결과 비교용 열쇠(시험 4 «성향만 바꾸면 결과가 달라지나»): 승패 · 끝난 틱 · 격파 순서(쓰러진 id 순서). */
export function resultKey(r: { summary: BattleSummary; deaths: { id: number }[] }): string {
  return `${r.summary.outcome}|${r.summary.endTick}|${r.deaths.map(d => d.id).join(',')}`;
}

/** 한 판(명령 없음이 기본). cmds = 틱(명령을 넣을 때의 w.tick) → 명령 목록 · 또는 세계를 보고 명령을 내는 함수. */
export function runArena(rules: Rules, seed: number, cmds?: Record<number, Command[]> | ((w: World) => Command[]), maxTicks = Infinity): ArenaRun {
  const w = createWorld(rules, seed), rec = new Recorder(rules, seed);
  const names = rules.arena?.teams ?? [[], []];
  const knights: KnightStat[] = arenaKnights(w).map(u => {
    const slot = arenaKnights(w, u.team).indexOf(u), k = names[u.team]?.[slot];
    return { id: u.id, team: u.team, slot, type: u.type, name: k?.name ?? u.type, disp: dispositionName(rules, u.disp), alive: true, hp: u.hp, hpMax: rules.unitTypes[u.type].hp, kills: 0, dmg: 0, retreats: 0, ults: 0, ultBreaks: 0, holds: 0, intents: 0, diedAt: -1 };
  });
  const byId = new Map(knights.map(k => [k.id, k]));
  const deaths: ArenaRun['deaths'] = [];
  let guard = 0;
  while (!w.result && w.tick < maxTicks) {
    const before = w.tick;
    const list = typeof cmds === 'function' ? cmds(w) : cmds?.[w.tick] ?? [];
    rec.step(w, list);
    for (const e of w.events) {
      if (e.type === 'death') { deaths.push({ t: e.t, id: e.id, by: e.by }); const k = byId.get(e.id); if (k) k.diedAt = e.t; const b = byId.get(e.by); if (b && b.team !== w.units[e.id].team) b.kills++; }
      else if (e.type === 'hit') { const b = byId.get(e.src); if (b && w.units[e.dst].team !== b.team) b.dmg += e.dmg; }
      else if (e.type === 'retreat' && e.phase === 'start') { const k = byId.get(e.id); if (k) k.retreats++; }
      else if (e.type === 'enemyUlt') { const k = byId.get(e.id); if (k) k.ults++; }
      else if (e.type === 'ultBreak') { const k = byId.get(e.by); if (k) k.ultBreaks++; }
      else if (e.type === 'ultHold') { const k = byId.get(e.id); if (k) k.holds++; }
      else if (e.type === 'intent') { const k = byId.get(e.id); if (k) k.intents++; }
    }
    if (w.tick === before) { if (++guard > 2) throw new Error(`틱 ${w.tick} 에서 시뮬이 진행하지 않는다(아레나엔 정지가 없어야 한다)`); } else guard = 0;
  }
  for (const k of knights) { const u = w.units[k.id]; k.alive = u.state !== 'dead'; k.hp = Math.max(0, u.hp); }
  const run: ArenaRun = { world: w, log: rec.log, summary: summarize(w, rec), deaths, knights, key: '' };
  run.key = resultKey(run);
  return run;
}

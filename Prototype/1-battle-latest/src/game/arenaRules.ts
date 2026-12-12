// 아레나 규칙 만들기·돌리기(v0) — 게임 층(읽고 잇기만, 규칙은 시뮬).
// ① mergeRules: rules.json 위에 src/data/arena.json 을 덮어쓴다(지시서 1절 — 시뮬은 합쳐진 규칙만 안다). 화면·시험·도구가 같은 함수를 쓴다.
//    합치는 법: 객체(평범한 {})는 키마다 깊게 합치고 · 배열·숫자·글자는 덮어쓰는 쪽으로 바꿔 끼운다(squads: [] = 분대 없음) · 바탕은 건드리지 않는다(사본).
// ② runArena: 한 판을 끝까지(명령 = 틱별 목록 또는 함수) 돌리고 요약·기록·격파 순서·기사별 집계를 돌려준다(밸런스 도구·시험·골든).
import arenaJson from '../data/arena.json' with { type: 'json' };
import bondsJson from '../data/arenaBonds.json' with { type: 'json' };
import specJson from '../data/arenaSpec.json' with { type: 'json' };
import mentalJson from '../data/arenaMental.json' with { type: 'json' };
import type { ArenaKnight, MentalStats, Rules } from '../sim/rules.ts';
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

/** 정신 능력치 볼 판(둘째 판 2026-11-28 — src/data/arenaMental.json): 판 A = 궁수 둘의 사격 자리(활동력 18 / 3) · 판 B = 근접 둘의 물러섬(승부욕 18 / 3).
 *  두 판 모두 적 팀 명단을 바꿔 끼운다(아군 명단은 편성 창에서 다시 만들어져 기사마다의 능력치 · 이름이 남지 않는다) · 아군 = 명세 맞춤 판 그대로 · spot 이 true 면 사격 자리 규칙을 켠다. */
export type MentalBoard = { spot: boolean; spot3?: boolean; refresh?: boolean; eye?: boolean; formation?: boolean; help?: boolean; front?: boolean; threat?: boolean; block?: boolean; evade?: boolean; choose?: boolean; passive?: boolean; parry?: boolean; types?: Record<string, MentalStats>; enemy?: ArenaKnight[] };   // threat = 비켜섬 규칙(판단력의 첫 판) · types = 종류마다 능력치(우리 명단은 편성 창이 다시 만들어 기사 값이 안 남음 — 종류로 넣음)
export const MENTAL_BOARDS = (mentalJson as unknown as { boards: Record<string, MentalBoard> }).boards;
/** 궁수의 사격 자리 규칙 값(⚑ 명세 2′-1 — 볼 판 · 셈 도구가 켠다 · 기본 판엔 없음). */
export const SPOT_RULE = (mentalJson as unknown as { spot: NonNullable<Rules['spot']> }).spot;
/** 셋째 판 차례 ①의 값(⚑ 명세 2″-2 — 안전 · 진형 · 뒤 칸만 · SPOT_RULE 과 함께 켠다 · 기본 판엔 없음). */
export const SPOT3_RULE = (mentalJson as unknown as { spot3: NonNullable<Rules['spot3']> }).spot3;
/** 셋째 판 차례 ②의 값(⚑ 명세 2″-2 — gate3 · refreshMin · refreshMax · urgentCdSec · SPOT3_RULE 에 덧붙임 · 볼 판 D). */
export const SPOT3_REFRESH = (mentalJson as unknown as { spot3refresh: { gate3: number; refreshMin: number; refreshMax: number; urgentCdSec: number } }).spot3refresh;
/** 셋째 판 차례 ③의 값(⚑ 명세 2″-2 — lookSec · eyeMin · eyeNear · SPOT3_RULE 에 덧붙임 · 볼 판 E). */
export const SPOT3_EYE = (mentalJson as unknown as { spot3eye: { lookSec: number; eyeMin: number; eyeNear: number } }).spot3eye;
/** 진형 안의 내 칸 값(⚑ 판단 명세 2-10 ② ③ — 진형 이동량 + 함께 나아감 · arena.formation · 볼 판 F · 셈 도구가 켠다 · 기본 판엔 없음). */
export const FORMATION_RULE = (mentalJson as unknown as { formation: NonNullable<NonNullable<Rules['arena']>['formation']> }).formation;
/** 이웃 돕기 값(⚑ 판단 명세 2-10 ④ — FORMATION_RULE 에 덧붙임 · 볼 판 FH). */
export const FORMATION_HELP_RULE = (mentalJson as unknown as { formationHelp: { helpRadius: number } }).formationHelp;
/** 보호 우선 곁 / 앞줄 값(⚑ 판단 명세 2-11 — 떨림 막이 guardHyst · FORMATION_RULE 에 덧붙임 · 볼 판 FG). */
export const FORMATION_GUARD_RULE = (mentalJson as unknown as { formationGuard: { guardHyst: number } }).formationGuard;
/** 판단력의 첫 판 — 필살기 예고 영역에서 비켜섬(⚑ 기준 한 장 3-4 · rules.threat · 볼 판 J · 셈 도구가 켠다 · 기본 판엔 없음). */
export const THREAT_RULE = (mentalJson as unknown as { threat: NonNullable<Rules['threat']> }).threat;
/** 막기를 스스로 고르는 첫 판(⚑ 전수 한 장 3-2 · C2 · rules.block · 볼 판 K · 셈 도구가 켠다 · 기본 판엔 없음). */
export const BLOCK_RULE = (mentalJson as unknown as { block: NonNullable<Rules['block']> }).block;
/** 대시로 피하기의 첫 판(⚑ 항목 정의 3-30 · 전수 한 장 3-2 · B4 · rules.evade · 볼 판 W · 셈 도구가 켠다 · 기본 판엔 없음). */
export const EVADE_RULE = (mentalJson as unknown as { evade: NonNullable<Rules['evade']> }).evade;
/** 패시브 기술의 1단계(⚑ 항목 정의 3-34 ~ 3-37 · rules.evade.passive — 한 고름과 함께 · 볼 판 L · P · 조각 passive · 셈 도구가 켠다 · 기본 판엔 없음). */
export const PASSIVE_RULE = (mentalJson as unknown as { passive: NonNullable<NonNullable<Rules['evade']>['passive']> }).passive;
/** 패링(2단계 ⚑ 항목 정의 3-40 · 3-41 · rules.evade.passive.parry — 볼 판 PR · 조각 parry · 셈 도구). */
export const PARRY_RULE = (mentalJson as unknown as { parry: NonNullable<NonNullable<NonNullable<Rules['evade']>['passive']>['parry']> }).parry;
/** 볼 판 하나 → 덮개(명세 맞춤 덮개 위에 한 번 더). 팀 0 = 명세 판의 아군 그대로(덮개의 배열은 통째로 바뀌므로 다시 적어 넣음). */
export function boardOverlay(key: string): Record<string, unknown> {
  const B = MENTAL_BOARDS[key]; if (!B) return {};
  const ally = (specJson as unknown as { arena: { teams: ArenaKnight[][] } }).arena.teams[0];
  const arena: Record<string, unknown> = { ...(B.enemy ? { teams: [ally, B.enemy] } : {}), ...(B.formation ? { formation: { ...FORMATION_RULE, ...(B.help ? FORMATION_HELP_RULE : {}), ...(B.front ? FORMATION_GUARD_RULE : {}) } } : {}) };   // 적 명단이 없는 판(F · F0) = 명세 판의 «기본» 그대로
  return { ...(B.threat ? { threat: THREAT_RULE } : {}), ...(B.block ? { block: BLOCK_RULE } : {}), ...(B.evade ? { evade: B.choose ? { ...EVADE_RULE, choose: true, ...(B.passive ? { passive: B.parry ? { ...PASSIVE_RULE, parry: PARRY_RULE } : PASSIVE_RULE } : {}) } : EVADE_RULE } : {}), ...(B.types ? { unitTypes: Object.fromEntries(Object.entries(B.types).map(([k, v]) => [k, { stats: v }])) } : {}), ...(B.spot ? { spot: SPOT_RULE } : {}), ...(B.spot && B.spot3 ? { spot3: { ...SPOT3_RULE, ...(B.refresh ? SPOT3_REFRESH : {}), ...(B.eye ? SPOT3_EYE : {}) } } : {}), arena };
}

/** 시험용 입구(정신 능력치 2026-11-26 — 화면 파일을 고치지 않고 «한 기사의 능력치만 바꾼 판»을 띄우는 길): 주소 ?mental=norte.boldness=4,foeFighter.tenacity=3
 *  → 그 기사 종류(unitTypes 키)의 능력치만 바꾼 덮개. «all» = 명세 맞춤 판의 기사 여섯 모두. 키 = boldness · activity · tenacity · 값 = 1 이상 숫자. 맞지 않는 조각은 버린다.
 *  둘째 판(2026-11-28): 조각 «A» · «B» = 볼 판(boardOverlay) · «spot» = 사격 자리 규칙만 켬. 셋째 판 ①: «C» · «C0» = 볼 판(C0 = 같은 판 둘째 판) · «spot3» = 사격 자리 + 셋째 판 ①. 진형 칸(판단 2-10 ② ③ 2026-11-28): «F» · «F0» = «기본» 판(사격 자리 끔 · F0 = 같은 판 옛 처음 자리) · «form» = 진형 칸만 켬. 이웃 돕기(2-10 ④): «FH» = 판 F + 돕기 · «help» = 칸 + 돕기. 곁 / 앞줄(2-11): «FG» = 판 FH + 곁 / 앞줄 · «front» = 칸 + 돕기 + 곁 / 앞줄. 셋째 판 ②: «D» · «D0» = 볼 판(판 A 의 적 명단 · D0 = 같은 판 차례 ①) · «refresh» = 사격 자리 + 셋째 판 ① + ②. 셋째 판 ③: «E» · «E0» = 볼 판(같은 활동력 18 궁수 둘 · 눈 좋음 / 나쁨 · E0 = 같은 판 ① + ②) · «eye» = ① + ② + ③. 판단력의 첫 판: «J» · «J0» = 볼 판(«기본» 명단 · 우리 판단력 18 · 적 4 · J0 = 같은 판 비켜섬 끔) · «threat» = 비켜섬 규칙만. 막기를 스스로 고르는 첫 판(2026-11-30): «K» · «K0» = 볼 판(적 검 · 방패 둘 방어술 18 / 3 · 판단력 18 · K0 = 같은 판 막기 끔) · «block» = 막기 규칙만 · 능력치 키에 guardArt(방어술). 대시로 피하기의 첫 판(2026-11-30): «W» · «W0» = 볼 판(적 창 기사 둘 민첩 18 / 3 · 판단력 18 · W0 = 같은 판 대시 끔) · «evade» = 대시 피하기 규칙만 · 능력치 키에 nimble(민첩). 막기와 대시를 한 고름으로(2026-11-30 둘째): «W» · «W0» 를 고쳐 씀(적 창 기사 둘 민첩 18 · 방어술 3 / 민첩 3 · 방어술 2 — 둘 다 대시) · «X» · «X0»(방어술 18 · 민첩 3 / 방어술 3 · 민첩 18 — 하나는 막고 하나는 대시) · «choose» = 막기 + 대시 + 한 고름. 패시브 기술의 1단계(2026-11-30 셋째): «L» · «L0»(적 창 기사 둘 대시 패시브 · 판단력 18 / 4 · 시작 HP 40% · L0 = 같은 판 패시브 끔) · «P» · «P0»(명세 판 기본 편성 + 패시브 / 한 고름만) · «passive» = 막기 + 대시 + 한 고름 + 패시브. 패링(2단계): «PR» · «PR0»(적 검 · 방패 셋 방어술 20 · 민첩 20 / 10 / 3 · PR0 = 같은 판 패링 끔) · «parry» = 한 고름 + 패시브 + 패링. Node(주소 없음)·주소에 값이 없으면 빈 덮개 = 옛 판. 시뮬은 주소를 모른다(덮개 = 데이터일 뿐). */
export function mentalOverlay(search: string): Record<string, unknown> {
  const q = new URLSearchParams(search).get('mental'); if (!q) return {};
  const known = new Set([...Object.keys((specJson as { unitTypes?: object }).unitTypes ?? {}), ...Object.keys((arenaJson as { unitTypes?: object }).unitTypes ?? {})]);
  const all = Object.keys((specJson as { unitTypes?: object }).unitTypes ?? {}), out: Record<string, { stats: Record<string, number> }> = {};
  let board: Record<string, unknown> = {};
  for (const part of q.split(',')) {
    const p = part.trim();
    if (MENTAL_BOARDS[p]) { board = mergeRules(board, boardOverlay(p)); continue; }
    if (p === 'spot') { board = mergeRules(board, { spot: SPOT_RULE }); continue; }
    if (p === 'threat') { board = mergeRules(board, { threat: THREAT_RULE }); continue; }   // 비켜섬 규칙만 켬(판단력의 첫 판)
    if (p === 'block') { board = mergeRules(board, { block: BLOCK_RULE }); continue; }
    if (p === 'evade') { board = mergeRules(board, { evade: EVADE_RULE }); continue; }
    if (p === 'parry') { board = mergeRules(board, { block: BLOCK_RULE, evade: { ...EVADE_RULE, choose: true, passive: { ...PASSIVE_RULE, parry: PARRY_RULE } } }); continue; }   // 한 고름 + 패시브 + 패링(항목 정의 3-40 · 3-41)
    if (p === 'passive') { board = mergeRules(board, { block: BLOCK_RULE, evade: { ...EVADE_RULE, choose: true, passive: PASSIVE_RULE } }); continue; }   // 막기 + 대시 + 한 고름 + 패시브(항목 정의 3-34 ~ 3-37)
    if (p === 'choose') { board = mergeRules(board, { block: BLOCK_RULE, evade: { ...EVADE_RULE, choose: true } }); continue; }   // 막기 + 대시 + 한 고름(항목 정의 3-31)   // 대시 피하기 규칙만 켬(대시로 피하기의 첫 판)   // 막기 규칙만 켬(막기를 스스로 고르는 첫 판)
    if (p === 'help') { board = mergeRules(board, { arena: { formation: { ...FORMATION_RULE, ...FORMATION_HELP_RULE } } }); continue; }
    if (p === 'front') { board = mergeRules(board, { arena: { formation: { ...FORMATION_RULE, ...FORMATION_HELP_RULE, ...FORMATION_GUARD_RULE } } }); continue; }
    if (p === 'form') { board = mergeRules(board, { arena: { formation: FORMATION_RULE } }); continue; }
    if (p === 'spot3') { board = mergeRules(board, { spot: SPOT_RULE, spot3: SPOT3_RULE }); continue; }
    if (p === 'eye') { board = mergeRules(board, { spot: SPOT_RULE, spot3: { ...SPOT3_RULE, ...SPOT3_REFRESH, ...SPOT3_EYE } }); continue; }
    if (p === 'refresh') { board = mergeRules(board, { spot: SPOT_RULE, spot3: { ...SPOT3_RULE, ...SPOT3_REFRESH } }); continue; }
    const m = /^([A-Za-z0-9_]+)\.(boldness|activity|tenacity|intellect|judgment|guardArt|nimble)=(\d+(?:\.\d+)?)$/.exec(p); if (!m) continue;
    const v = Number(m[3]); if (!(v >= 1)) continue;
    for (const t of m[1] === 'all' ? all : known.has(m[1]) ? [m[1]] : []) (out[t] ??= { stats: {} }).stats[m[2]] = v;
  }
  return Object.keys(out).length ? mergeRules(board, { unitTypes: out }) : board;
}
/** (위 주석의 덮개 — 볼 판 상수 MENTAL_BOARDS · SPOT_RULE 가 먼저 만들어져야 해서 여기에 둔다: 주소 ?mental=A 가 있으면 그것까지 덮음.) */
export const ARENA_SPEC: unknown = mergeRules(mergeRules(bondsJson as unknown, specJson), mentalOverlay((globalThis as { location?: { search?: string } }).location?.search ?? ''));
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

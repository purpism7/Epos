// 아레나 편성(v0 화면 1단계 — 지시서 2절 «편성 창»): 고른 편성 → 규칙(rules.json + arena.json 덮개 + 팀 명단·인원). 순수 함수(Node 시험).
// 편성 = 아군 칸 4개(3 대 3 이면 앞 3칸만 씀 — 4 대 4 로 바꿨다 돌아와도 넷째 칸이 남게) · 적 방식(기본 / 무작위(시드) / 거울) · 시드 · 인원(3·4) · 팀 전술 버튼 켜기.
// 시뮬은 합쳐진 규칙의 arena.teams·teamSize 만 읽는다 — 여기서는 그 명단을 만들 뿐 수치는 바꾸지 않는다.
// «팀 전술 버튼 켜기»는 화면 스위치(끄면 전투 중 입력 0)라 규칙에 넣지 않는다: 켜든 끄든 같은 편성·시드는 같은 판(시작 전술 유연형 = 효과 없음).
import type { ArenaKnight, Rules } from '../sim/rules.ts';
import { createRng, int } from '../sim/rng.ts';
import { arenaRulesFrom, arenaSpecRules, overlayRules } from './arenaRules.ts';
import type { ArenaText, EnemyMode, Row } from './arenaText.ts';
import { initialTactics, moveKnight, placedRoster, TACTICS_DATA, type Placed, type TacticsState } from './arenaTactics.ts';

export type SlotPick = { type: string; disp: string; row: Row };
export type Formation = { ally: SlotPick[]; enemy: EnemyMode; seed: number; size: 3 | 4; tactics: boolean };
/** 브라우저 기억 열쇠(localStorage) — 모양이 바뀌면 끝 번호를 올린다(옛 값은 parseFormation 이 칸마다 걸러 기본으로). */
export const FORMATION_STORE_KEY = 'epos-arena-formation-v1';
export const ENEMY_MODES: readonly EnemyMode[] = ['default', 'random', 'mirror'];
const SEED_MAX = 2147483647;

/** 고를 수 있는 기사 종류(문구 표 순서 — 규칙에도 있는 것만). */
export function knightTypes(arena: Rules, text: ArenaText): string[] { return Object.keys(text.types).filter(k => !!arena.unitTypes[k]); }
/** 고를 수 있는 성향(규칙 dispositions 키 순서 = 볼트 10종 순서). */
export function dispositionKeysOf(arena: Rules): string[] { return Object.keys(arena.dispositions ?? {}); }

/** 기본 편성 = arena.json 의 팀 0 명단(4칸) · 적 기본 · 시드 1 · 규칙의 인원 · 전술 버튼 켬(규칙에서 전술이 켜져 있을 때). arena = 덮개를 합친 규칙. */
export function defaultFormation(arena: Rules): Formation {
  const A = arena.arena!;
  return { ally: A.teams[0].slice(0, 4).map(k => ({ type: k.type, disp: k.disp, row: k.row })), enemy: 'default', seed: 1, size: A.teamSize >= 4 ? 4 : 3, tactics: A.tactics?.enabled ?? false };
}

/** 저장된 값(무엇이든) → 편성. 칸마다 검사해 틀린 칸만 기본값으로(기억이 망가져도 기본 편성으로 열린다). */
export function parseFormation(raw: unknown, arena: Rules, text: ArenaText): Formation {
  const f = defaultFormation(arena);
  if (!raw || typeof raw !== 'object') return f;
  const o = raw as Record<string, unknown>, types = knightTypes(arena, text), disps = dispositionKeysOf(arena);
  if (Array.isArray(o.ally)) o.ally.slice(0, 4).forEach((s, i) => {
    if (!s || typeof s !== 'object') return;
    const p = s as Record<string, unknown>;
    if (typeof p.type === 'string' && types.includes(p.type)) f.ally[i].type = p.type;
    if (typeof p.disp === 'string' && disps.includes(p.disp)) f.ally[i].disp = p.disp;
    if (p.row === 'front' || p.row === 'back') f.ally[i].row = p.row;
  });
  if (typeof o.enemy === 'string' && (ENEMY_MODES as readonly string[]).includes(o.enemy)) f.enemy = o.enemy as EnemyMode;
  if (typeof o.seed === 'number' && Number.isInteger(o.seed) && o.seed >= 1 && o.seed <= SEED_MAX) f.seed = o.seed;
  if (o.size === 3 || o.size === 4) f.size = o.size;
  if (typeof o.tactics === 'boolean') f.tactics = o.tactics;
  return f;
}

/** 시드 칸 입력 → 1 이상 정수(틀리면 null). */
export function cleanSeed(v: unknown): number | null { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= SEED_MAX ? n : null; }

/** 같은 이름이 겹치면 뒤의 것에 « 2»·« 3»을 붙인다(카드·결과표에서 누가 누군지 읽히게). */
function dedupe(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map(n => { const k = (seen.get(n) ?? 0) + 1; seen.set(n, k); return k === 1 ? n : `${n} ${k}`; });
}

/** 아군 명단(앞 size 칸): 이름 = 기본 명단의 같은 칸이 같은 종류면 그 이름(예: «방패 기사»), 아니면 종류 이름(«검 기사»). */
export function allyRoster(f: Formation, arena: Rules, text: ArenaText): ArenaKnight[] {
  const base = arena.arena!.teams[0], picks = f.ally.slice(0, f.size);
  const names = dedupe(picks.map((p, i) => (base[i] && base[i].type === p.type ? base[i].name : text.types[p.type]?.label ?? p.type)));
  // 임무(명세 맞춤 2026-11-16): 기본 명단의 같은 칸이 같은 종류면 그 임무를 이어받는다(인물마다 임무 — 종류를 바꾸면 임무 없음 = 전장 전체)
  return picks.map((p, i) => ({ type: p.type, name: names[i], disp: p.disp, row: p.row, ...(base[i] && base[i].type === p.type && base[i].mission ? { mission: base[i].mission } : {}) }));
}

/** 무작위 적(시드): 칸마다 종류·성향을 고른다(줄 = 종류의 자리 — 마법 기사 뒷줄). 늘 4칸을 같은 차례로 뽑아 앞 size 칸만 쓴다(3 ↔ 4 를 바꿔도 앞 3칸은 같게).
 *  난수 = 시드에서 따로 만든 것(시뮬 세계 난수 world.rng 와 섞이지 않음 — 화면·편성 몫). */
export function randomEnemy(seed: number, arena: Rules, text: ArenaText, size: number): ArenaKnight[] {
  const types = knightTypes(arena, text), disps = dispositionKeysOf(arena), rng = createRng((Math.imul(seed, 0x9e3779b1) ^ 0x51ed270b) >>> 0);
  const picks: SlotPick[] = [];
  for (let i = 0; i < 4; i++) { const type = types[int(rng, types.length)], disp = disps[int(rng, disps.length)]; picks.push({ type, disp, row: text.types[type].row }); }
  const use = picks.slice(0, size), names = dedupe(use.map(p => `${text.ui.enemyPrefix}${text.types[p.type].label}`));
  return use.map((p, i) => ({ type: p.type, name: names[i], disp: p.disp, row: p.row }));
}

/** 적 명단(앞 size 칸): 기본 = arena.json 팀 1 · 무작위 = 시드 · 거울 = 아군과 같은 종류·성향·줄(이름 앞에 «적»). */
export function enemyRoster(f: Formation, arena: Rules, text: ArenaText): ArenaKnight[] {
  if (f.enemy === 'mirror') return allyRoster(f, arena, text).map(k => ({ ...k, name: `${text.ui.enemyPrefix}${k.name}` }));
  if (f.enemy === 'random') return randomEnemy(f.seed, arena, text, f.size);
  return arena.arena!.teams[1].slice(0, f.size).map(k => ({ ...k }));
}

/** 던전 흐름의 적 명단(7단계 2026-11-03 — 제제 «던전은 몬스터를 만들어서 배치»): arena.json arena.dungeon 의 잡몹 목록(+ 보스 칸이면 보스). 같은 이름은 « 2»·« 3» 으로 구분(카드·결과표). 데이터가 없으면 빈 목록. */
export function dungeonEnemies(arena: Rules, boss: boolean): ArenaKnight[] {
  const D = arena.arena?.dungeon; if (!D) return [];
  const list = [...D.mobs, ...(boss ? D.boss : [])], names = dedupe(list.map(k => k.name));
  return list.map((k, i) => ({ ...k, name: names[i] }));
}

/** 편성 → 이번 판 규칙. base = rules.json(덮개 전) · 결과 = 덮개(arena.json) + 두 팀 명단 + 인원. 바탕은 건드리지 않는다(사본).
 *  enemies = 적 명단을 바꿔 끼우기(던전 흐름의 몬스터 — 없으면 편성의 적 방식 그대로 = 옛 판 그대로). 인원은 두 팀 중 많은 쪽(아군 명단은 size 만큼이라 아군 수는 안 바뀐다). */
export function formationRules(base: Rules, f: Formation, text: ArenaText, enemies?: ArenaKnight[], play?: unknown, placed?: readonly Placed[]): Rules {
  // play = 시연 덮개(9단계 — 연계·일반기 · arenaRules.ARENA_PLAY): 화면만 넘긴다. 없으면 옛 판 그대로(옛 시험·골든 불변)
  const r = play ? overlayRules(arenaRulesFrom(base), play) : arenaRulesFrom(base), A = r.arena!;
  // 2차(명세 판만 — placed 를 넘길 때): 팀 전술 칸 → 시작 자리·임무(placedRoster)
  const ally = allyRoster(f, r, text);
  A.teams = [placed ? placedRoster(TACTICS_DATA, ally, placed) : ally, enemies && enemies.length ? enemies.map(k => ({ ...k })) : enemyRoster(f, r, text)];
  A.teamSize = enemies && enemies.length ? Math.max(f.size, enemies.length) : f.size;
  return r;
}

/** 명세 판 + 팀 전술 칸(2차 — 도구·시험용, 화면 arenaApp 과 같은 길): 기본 명단(arenaSpec teams)에 기본 자리(initialTactics)를 놓고 place 로 칸을 옮긴 뒤 placedRoster. edit = 규칙 한 칸 바꾸기(성향 등 — 칸보다 먼저). */
export function specPlacedRules(base: Rules, edit: (R: Rules) => void = () => {}, place: (st: TacticsState) => void = () => {}): Rules {
  const R = arenaSpecRules(base); edit(R);
  const ally = R.arena!.teams[0], st = initialTactics(TACTICS_DATA, ally.map(k => k.type)); place(st);
  R.arena!.teams[0] = placedRoster(TACTICS_DATA, ally, st.placed);
  return R;
}
/** 칸 옮기기 도우미(시험·도구): slot 번 기사를 고르고 (열 이름, 줄)로. */
export function moveSlot(st: TacticsState, slot: number, colKey: string, row: number): boolean {
  st.sel = slot; return moveKnight(TACTICS_DATA, st, TACTICS_DATA.columns.findIndex(c => c.key === colKey), row);
}

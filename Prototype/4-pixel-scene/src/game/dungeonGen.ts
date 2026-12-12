// 던전 칸의 적 무리 고르기(추측판 2단계 2026-11-16 — «판마다 달라지는 것»): 판 번호(run) · 칸 번호 · 스테이지 → 무리 틀(src/data/dungeonFoes.json) 하나와 적 명단.
// 순수 · 결정론: 같은 판 번호 · 같은 칸 = 같은 무리(난수는 여기서 만든 작은 섞기 — 시뮬 world.rng 와 무관). 새 몬스터 종류(잡몹 궁수 · 큰 놈)는 있던 종류의 사본(foeTypes)이라 규칙에 덮어 넣는다.
// 화면용: 적 명단 → 인카운트·팀 전술 화면의 적 칸(foeCells — 줄 = 앞/뒤 · 칸 = 시작 z) · 예상 막대(simOdds — 지금 세팅으로 다른 시드 몇 판을 화면 없이 돌린 실제 결과).
import foesJson from '../data/dungeonFoes.json' with { type: 'json' };
import type { ArenaKnight, Rules, UnitType } from '../sim/rules.ts';
import type { NodeKind, TacticsData } from './arenaTactics.ts';
import { runArena } from './arenaRules.ts';

type FoeRow = [type: string, name: string, disp: string, row: 'front' | 'back', z: number];
export type FoeTemplate = { key: string; name: string; tip: string; foes: FoeRow[] };
export type FoesData = {
  types: Record<string, Record<string, unknown> & { from: string; noUlt?: boolean }>;
  eliteDisps: string[];
  stageExtra: { max: number; foe: { type: string; name: string; disp: string; row: 'front' | 'back' } };
  templates: Partial<Record<NodeKind, FoeTemplate[]>>;
};
export const FOES_DATA = foesJson as unknown as FoesData;

/** 작은 섞기(정수 → 0 이상 정수): 판 번호·칸 번호·자리로 고르는 데만 쓴다. */
export function mix(a: number, b: number, c = 0): number {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b) ^ Math.imul((c | 0) + 0x165667b1, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12; h = Math.imul(h, 0x297a2d39) >>> 0; h ^= h >>> 15;
  return h >>> 0;
}
/** 새 몬스터 종류를 규칙에 넣는다(있던 종류의 사본 + 바꿀 값). 이미 있으면 그대로. */
export function addFoeTypes(R: Rules, F: FoesData = FOES_DATA): Rules {
  for (const [key, def] of Object.entries(F.types)) {
    const base = R.unitTypes[def.from]; if (!base || R.unitTypes[key]) continue;
    const { from: _f, noUlt, ...over } = def; const t = { ...base, ...over } as UnitType & Record<string, unknown>;
    if (noUlt) delete t.enemyUlt;
    R.unitTypes[key] = t;
  }
  return R;
}
export type Encounter = { key: string; name: string; tip: string; foes: ArenaKnight[] };
/** 이 칸의 무리: 틀 = (판·칸)으로 고름 · «@n» 성향 = eliteDisps 에서 (판·칸·n)으로 · 스테이지(1부터)가 오르면 잡몹을 하나씩 더(최대 stageExtra.max) · 같은 이름엔 번호. 전투 칸이 아니면 null. */
export function encounterFor(kind: NodeKind, run: number, node: number, stage: number, F: FoesData = FOES_DATA): Encounter | null {
  const list = F.templates[kind]; if (!list || !list.length) return null;
  const t = list[(run + mix(node, 0)) % list.length];   // 판 번호가 하나 오를 때마다 다음 틀(같은 칸에서 연달아 같은 무리가 나오지 않게 — 여러 판 돌림에서 한 틀로 쏠렸다) · 칸마다 시작이 다르다
  const foes: ArenaKnight[] = t.foes.map(([type, name, disp, row, z], i) => ({ type, name, disp: disp.startsWith('@') ? F.eliteDisps[mix(run, node, 10 + Number(disp.slice(1)) + i) % F.eliteDisps.length] : disp, row, z }));
  const extra = kind === 'practice' ? 0 : Math.min(F.stageExtra.max, Math.max(0, stage - 1));
  for (let i = 0; i < extra; i++) foes.push({ ...F.stageExtra.foe, z: (i % 2 ? 1 : -1) * (4 + i * 0.6) });
  const seen = new Map<string, number>(), total = new Map<string, number>();
  for (const f of foes) total.set(f.name, (total.get(f.name) ?? 0) + 1);
  for (const f of foes) { if ((total.get(f.name) ?? 0) > 1) { const n = (seen.get(f.name) ?? 0) + 1; seen.set(f.name, n); f.name = `${f.name} ${n}`; } }
  return { key: t.key, name: t.name, tip: t.tip, foes };
}

export type FoeAt = Map<string, { name: string; tag: string; boss: boolean; mob: boolean }>;
/** 적 명단 → 인카운트·팀 전술 화면의 적 칸(열 = 앞줄 → 최전열 · 뒷줄 → 후열, 차면 그 뒤 열 · 줄 = 시작 z 에 가장 가까운 칸, 차면 옆 칸). tagOf = 꼬리표 글(성향 이름 등). */
export function foeCells(D: TacticsData, R: Rules, foes: readonly ArenaKnight[], tagOf: (k: ArenaKnight) => string): FoeAt {
  const out: FoeAt = new Map(), mid = (D.rows - 1) / 2, step = D.battleMap?.zStep ?? 2.2;
  const cols = (row: 'front' | 'back') => (row === 'front' ? ['frontmost', 'front'] : ['rear', 'rearmost']).map(k => D.columns.findIndex(c => c.key === k)).filter(i => i >= 0);
  for (const k of foes) {
    const want = Math.max(0, Math.min(D.rows - 1, Math.round(mid - (k.z ?? 0) / step)));
    let placed = false;
    for (const col of cols(k.row)) { for (let d = 0; d < D.rows && !placed; d++) for (const r of [want - d, want + d]) { if (r < 0 || r >= D.rows || out.has(`${col}:${r}`)) continue; const mon = R.unitTypes[k.type]?.monster; out.set(`${col}:${r}`, { name: k.name, tag: tagOf(k), boss: mon === 'boss', mob: !!mon && mon !== 'boss' }); placed = true; break; } if (placed) break; }
  }
  return out;
}

export type Odds = { v: number; cls: 'good' | 'even' | 'bad'; wins: number; n: number; margin: number };
/** 예상(정직한 값 — 지금 세팅 그대로 «다른 시드» n 판을 화면 없이 돌린 결과): margin = (아군 남은 체력 비율 − 적 남은 체력 비율)의 평균(−1..1) · v = 0~100(오른쪽이 유리).
 *  유리 = 다 이기고 여유(margin ≥ goodMargin) · 불리 = 반도 못 이김 · 그 밖 = 비등. 실제 판(그 칸의 시드)은 넣지 않는다 — 결과를 미리 알려 주지 않게. */
export function simOdds(rules: Rules, seed: number, n = 3, goodMargin = 0.45): Odds {
  let wins = 0, margin = 0;
  for (let i = 0; i < n; i++) {
    const r = runArena(rules, seed + 1009 * (i + 1));
    if (r.summary.outcome === 'win') wins++;
    const frac = (team: number) => { const ks = r.knights.filter(k => k.team === team); return ks.length ? ks.reduce((s, k) => s + k.hp / k.hpMax, 0) / ks.length : 0; };
    margin += frac(0) - frac(1);
  }
  margin /= n;
  const cls: Odds['cls'] = wins === n && margin >= goodMargin ? 'good' : wins * 2 < n ? 'bad' : 'even';
  return { v: Math.round(50 + 50 * Math.max(-1, Math.min(1, margin))), cls, wins, n, margin };
}

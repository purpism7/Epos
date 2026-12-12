// 던전 무리 표([전투] 다듬기 2026-11-16 — tools/dungeonTune.ts 와 같은 재기를 한 표로): 무리 틀 × 세팅 6 × 시드 → 승 수 / 아군 남은 체력 / 전투 길이.
//   쓰임: node tools/dungeonMatrix.ts [스테이지=1] [--seeds=6] [--foes=다른-무리-파일.json] [--only=틀열쇠,틀열쇠] [--json]
//   끝에 요약: 틀마다 «가장 좋은 세팅»(승 수 → 남은 체력) · 세팅 사이 벌어짐(승 수 차 · 체력 차) · 방침 셋 가운데 으뜸 · 평균 전투 길이.
//   재는 법은 dungeonTune.ts 와 같다(기본 = 유연형 · 기본 칸 / 공격형 / 방어형 / 노르테 최후열 / 포치 후열 / 라디아 최전열 · 시드 11부터) — 숫자가 서로 맞는다.
import { readFileSync } from 'node:fs';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { moveSlot, specPlacedRules } from '../src/game/arenaFormation.ts';
import { runArena } from '../src/game/arenaRules.ts';
import { addFoeTypes, FOES_DATA, type FoesData } from '../src/game/dungeonGen.ts';
import type { TacticsState } from '../src/game/arenaTactics.ts';

const opt = (k: string, d: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const base = rulesJson as unknown as Rules, stage = Number(process.argv.slice(2).find(a => !a.startsWith('--')) ?? 1);
const SEEDS = Array.from({ length: Number(opt('seeds', '6')) }, (_, i) => 11 + i);
const F: FoesData = opt('foes', '') ? JSON.parse(readFileSync(opt('foes', ''), 'utf8')) as FoesData : FOES_DATA;
const only = opt('only', '').split(',').filter(Boolean);
export const SETTINGS: [string, string, (st: TacticsState) => void][] = [
  ['기본', 'flex', () => {}], ['공격형', 'attack', () => {}], ['방어형', 'defend', () => {}],
  ['노르테 최후열', 'flex', st => { moveSlot(st, 2, 'rearmost', 2); }],
  ['포치 후열', 'flex', st => { moveSlot(st, 0, 'rear', 1); }],
  ['라디아 최전열', 'flex', st => { moveSlot(st, 1, 'frontmost', 2); }],
];
type Cell = { wins: number; hp: number; sec: number };
const rows: { kind: string; key: string; name: string; cells: Cell[] }[] = [];
for (const [kind, list] of Object.entries(F.templates)) for (const t of list ?? []) {
  if (only.length && !only.includes(t.key)) continue;
  const cells: Cell[] = [];
  for (const [, policy, place] of SETTINGS) {
    let wins = 0, hp = 0, sec = 0;
    for (const seed of SEEDS) {
      const R = addFoeTypes(specPlacedRules(base, () => {}, place), F), A = R.arena!;
      const foes = t.foes.map(([type, name, disp, r, z], i) => ({ type, name: `${name}${i}`, disp: disp.startsWith('@') ? F.eliteDisps[(seed + i) % F.eliteDisps.length] : disp, row: r, z }));
      for (let i = 0; i < Math.min(F.stageExtra.max, stage - 1); i++) foes.push({ ...F.stageExtra.foe, name: `더${i}`, z: (i % 2 ? 1 : -1) * (4 + i * 0.6) });
      A.teams[1] = foes; A.teamSize = Math.max(3, foes.length); A.tactics!.start = policy;
      const r = runArena(R, seed); if (r.summary.outcome === 'win') wins++;
      const mine = r.knights.filter(k => k.team === 0); hp += mine.reduce((s, k) => s + Math.max(0, k.hp) / k.hpMax, 0) / mine.length; sec += r.summary.endTick / 60;
    }
    cells.push({ wins, hp: hp / SEEDS.length, sec: sec / SEEDS.length });
  }
  rows.push({ kind, key: t.key, name: t.name, cells });
}
/** 더 좋은 칸인가(승 수 → 남은 체력 1%p 넘게) */
const better = (a: Cell, b: Cell) => a.wins > b.wins || (a.wins === b.wins && a.hp > b.hp + 0.01);
const bestOf = (cells: Cell[], idx: number[]) => { let b = idx[0]; for (const i of idx) if (better(cells[i], cells[b])) b = i; return b; };
if (process.argv.includes('--json')) console.log(JSON.stringify({ stage, seeds: SEEDS.length, settings: SETTINGS.map(s => s[0]), rows }));
else {
  const n = SEEDS.length, pad = (s: string, w: number) => s + ' '.repeat(Math.max(0, w - [...s].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 2 : 1), 0)));
  console.log(`스테이지 ${stage} · 시드 ${n}판 — 칸 = 승 수/${n} · 아군 남은 체력 · 전투 길이`);
  console.log(`| ${pad('무리', 22)} | ${SETTINGS.map(s => pad(s[0], 14)).join(' | ')} | 으뜸 방침 | 으뜸 세팅 |`);
  console.log(`|${'-'.repeat(24)}|${SETTINGS.map(() => '-'.repeat(16)).join('|')}|---|---|`);
  const top: Record<string, number> = {}; let secAll = 0, cellsAll = 0;
  for (const r of rows) {
    const bp = bestOf(r.cells, [0, 1, 2]), ba = bestOf(r.cells, [0, 1, 2, 3, 4, 5]);
    const tie = [0, 1, 2].filter(i => !better(r.cells[bp], r.cells[i]) && i !== bp);
    const polName = tie.length ? '비슷' : SETTINGS[bp][0]; top[polName] = (top[polName] ?? 0) + 1;
    for (const c of r.cells) { secAll += c.sec; cellsAll++; }
    console.log(`| ${pad(`[${r.kind}] ${r.name}`, 22)} | ${r.cells.map(c => pad(`${c.wins}/${n} ${(c.hp * 100).toFixed(0)}% ${c.sec.toFixed(0)}초`, 14)).join(' | ')} | ${polName} | ${SETTINGS[ba][0]} |`);
  }
  const wins = rows.map(r => r.cells.map(c => c.wins)), spread = rows.map((r, i) => `${r.key} 승 ${Math.min(...wins[i])}~${Math.max(...wins[i])} · 체력 ${(Math.min(...r.cells.map(c => c.hp)) * 100).toFixed(0)}~${(Math.max(...r.cells.map(c => c.hp)) * 100).toFixed(0)}%`);
  console.log(`으뜸 방침(틀 수): ${Object.entries(top).map(([k, v]) => `${k} ${v}`).join(' · ')} · 평균 전투 ${(secAll / Math.max(1, cellsAll)).toFixed(0)}초`);
  console.log(`세팅 사이 벌어짐: ${spread.join(' / ')}`);
}

// 막기를 스스로 고르는 첫 판(rules.block · 2026-11-30) 셈: 명세 맞춤 판 «기본» 바탕 × CONDS 8 × 시드 1~N · 꼴 6.
// 막기를 고를 수 있는 기사 = 검 · 방패(라디아 · 적 A). 판단력 · 방어술은 세계를 만든 뒤 그 두 기사의 judg · gArt 만 바꾼다(종류의 stats 는 그대로 — 액티브 아낌 식이 섞이지 않게 · threatCompare.ts 와 같은 바탕).
// 셈의 정의(⚑): 막기 고름 = block start · 막아 냄 = block held · 줄인 피해 = held 의 saved 합 · 막고 받은 피해 = held 와 같은 틱 · 같은 공격자의 hit 피해 ·
//   받은 피해 = 검 · 방패 기사가 받은 hit 피해 모두 · 못 친 시간 = 막는 중이고 예비동작이 없고 닿는 적(사거리 + 두 반경)이 있는 틱 ·
//   교전 중 닿는 적 없이 섬 = threatCompare.ts 와 같음(모든 기사 · 교전 의도 · 표적 있음 · 걸음 0 · 닿는 적 없음 · 예비동작 · 그로기 · 공중 · 경직은 뺌).
// 쓰임: node tools/blockCompare.ts [N=20] [--only=키]
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { Unit, World } from '../src/sim/types.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { BLOCK_RULE } from '../src/game/arenaRules.ts';
import { createWorld, step, stateHash } from '../src/sim/world.ts';
import { CONDS } from './mentalDist.ts';
import { MODE_ENGAGE } from '../src/sim/arena.ts';

const args = process.argv.slice(2), N = Number(args.find(a => /^\d+$/.test(a)) ?? 20), ONLY = args.find(a => a.startsWith('--only='))?.slice(7);
const base = rulesJson as unknown as Rules;
type Form = { key: string; name: string; on: boolean; judg?: number; art?: number };
const FORMS: Form[] = [
  { key: 'none', name: '규칙 없음', on: false },
  { key: 'on', name: '막기 켬(판단력 · 방어술 = 종류 값 → 판단력 라디아 16 · 적 A 10 · 방어술 10)', on: true },
  { key: 'j18', name: '막기 · 판단력 18', on: true, judg: 18 },
  { key: 'j4', name: '막기 · 판단력 4', on: true, judg: 4 },
  { key: 'a18', name: '막기 · 판단력 18 · 방어술 18', on: true, judg: 18, art: 18 },
  { key: 'a3', name: '막기 · 판단력 18 · 방어술 3', on: true, judg: 18, art: 3 },
];
const SHIELD = (w: World, u: Unit) => u.disp >= 0 && w.rules.unitTypes[u.type].weapon === 'enemySwordShield';
function reachOf(w: World, u: Unit, o: Unit): number { const ut = w.rules.unitTypes[u.type]; return ut.range + ut.radius + w.rules.unitTypes[o.type].radius; }
function nearFoe(w: World, K: Unit[], u: Unit): boolean {
  for (const o of K) if (o.team !== u.team && o.state !== 'dead') { const dx = o.x - u.x, dz = o.z - u.z, r = reachOf(w, u, o); if (dx * dx + dz * dz <= r * r) return true; }
  return false;
}

type Acc = { games: number; win: number; timeout: number; sec: number; start: number[]; held: number[]; saved: number[]; got: number[]; taken: number[]; noHit: number[]; idle: number[]; blockTicks: number[]; hashes: string[] };
function runForm(f: Form): Acc {
  const z = () => [0, 0];
  const a: Acc = { games: 0, win: 0, timeout: 0, sec: 0, start: z(), held: z(), saved: z(), got: z(), taken: z(), noHit: z(), idle: z(), blockTicks: z(), hashes: [] };
  for (const c of CONDS) for (let seed = 1; seed <= N; seed++) {
    const R = specPlacedRules(base, r => { c.edit(r); if (f.on) r.block = { ...BLOCK_RULE }; });
    const w = createWorld(R, seed), K = w.units.filter(u => u.disp >= 0);
    for (const u of K) if (SHIELD(w, u)) { if (f.judg !== undefined) u.judg = f.judg; if (f.art !== undefined) u.gArt = f.art; }
    while (!w.result) {
      step(w, []);
      for (const e of w.events) {
        if (e.type === 'block') {
          const t = w.units[e.id].team;
          if (e.phase === 'start') a.start[t]++;
          else { a.held[t]++; a.saved[t] += e.saved ?? 0; for (const h of w.events) if (h.type === 'hit' && h.dst === e.id && h.src === e.src) { a.got[t] += h.dmg; break; } }
        }
        if (e.type === 'hit' && SHIELD(w, w.units[e.dst])) a.taken[w.units[e.dst].team] += e.dmg;
      }
      for (const u of K) {
        if (u.state === 'dead') continue;
        if (u.blk >= 0) { a.blockTicks[u.team]++; if (u.atkWind === 0 && nearFoe(w, K, u)) a.noHit[u.team]++; }
        if (u.mode !== MODE_ENGAGE || u.target < 0 || u.atkWind > 0 || u.groggy > 0 || u.airborne > 0 || u.stun > 0) continue;
        if (Math.abs(u.x - u.px) >= 1e-6 || Math.abs(u.z - u.pz) >= 1e-6 || w.enemyUlts.some(e => e.id === u.id)) continue;
        if (!nearFoe(w, K, u)) a.idle[u.team]++;
      }
    }
    a.games++; a.sec += w.tick / 60; if (w.result!.outcome === 'win') a.win++; if (w.result!.judged || w.result!.outcome === 'timeout') a.timeout++;
    if (seed <= 2) a.hashes.push(stateHash(w));
  }
  return a;
}

const g = (x: number, n: number) => (x / n).toFixed(2), p2 = (v: number[], n: number, d = 1) => `${g(v[0] / d, n)} / ${g(v[1] / d, n)}`;
console.log(`판 = 조건 ${CONDS.length} × 시드 1~${N} (꼴마다 ${CONDS.length * N}판) · 명세 맞춤 판 «기본» 바탕(사격 자리 · 진형 칸 · 비켜섬 끔) · 막는 기사 = 검 · 방패(라디아 / 적 A) · 값 = 한 판 우리 / 적\n`);
console.log('| 꼴 | 막기 고름 | 막아 냄 | 줄인 피해 | 막고 받은 피해 | 검 · 방패 기사가 받은 피해 | 막는 초 | 막는 동안 못 친 초 | 교전 중 닿는 적 없이 섬 초 | 아군 승 | 시간 끝 | 한 판 초 |\n|---|---|---|---|---|---|---|---|---|---|---|---|');
const out: Record<string, Acc> = {};
for (const f of FORMS) {
  if (ONLY && f.key !== ONLY) continue;
  const a = runForm(f), n = a.games; out[f.key] = a;
  console.log(`| ${f.name} | ${p2(a.start, n)} | ${p2(a.held, n)} | ${p2(a.saved, n)} | ${p2(a.got, n)} | ${p2(a.taken, n)} | ${p2(a.blockTicks, n, 60)} | ${p2(a.noHit, n, 60)} | ${p2(a.idle, n, 60)} | ${a.win} | ${a.timeout} | ${(a.sec / n).toFixed(1)} |`);
}
if (out.none) console.log(`\n규칙 없음 해시(조건마다 시드 1 · 2 — 앞 판 01e662d 와 같아야 함): ${out.none.hashes.slice(0, 4).join(' ')} …`);

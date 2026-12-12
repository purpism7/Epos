// 판단력의 첫 판 — 필살기 예고 영역에서 비켜섬(rules.threat · 2026-11-28) 셈: 명세 맞춤 판 × CONDS 8 × 시드 1~N · 꼴 5(규칙 없음 / 우리 18 · 적 규칙 없음 / 우리 4 · 적 규칙 없음 / 우리 18 · 적 4 / 우리 4 · 적 18).
// 판단력은 세계를 만든 뒤 기사의 judg 만 바꾼다(종류의 stats.judgment 는 그대로 — 액티브 아낌 식이 같은 값을 읽어 섞이지 않게 · 바깥 흉내 threatCount.ts 와 같은 바탕). «규칙 없음» 팀 = rules.threat.teams 에서 뺌.
// 셈의 정의(⚑ 바깥 흉내와 같게): 필살기 맞음 = 범위 착탄 틱의 그 시전자 «deputy» 타격 + 관통 돌진의 길 타격(dashHit — 종점 충격은 안 셈) · 옆 동료를 노린 원 = 맞은 기사 ≠ 그 예고의 표적 ·
//   교전 중 닿는 적 없이 섬 = 모든 기사(규칙과 상관없이 — 바탕과 견줌) · 교전 의도에 표적이 있는데 걸음 0 · 닿는 적 없음(제 필살기 예고 · 예비동작 · 그로기 · 공중 · 경직 · 비켜서는 중은 뺌) ·
//   비켜선 초 = 비켜서기로 한 뒤 영역 안에서 자리로 가는 틱 · 기다림 = 비켜서기로 한 위협이 아직 살아 있고 영역 밖인데, 그 틱에 걸음이 0(넉백 없음)이고 닿는 적(내 사거리 + 두 반경 안 상대 기사)이 없는 틱.
// 쓰임: node tools/threatCompare.ts [N=20] [--only=a18]
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { Unit, World } from '../src/sim/types.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { THREAT_RULE } from '../src/game/arenaRules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { dodgingIn } from '../src/sim/systems/threat.ts';
import { CONDS } from './mentalDist.ts';
import { MODE_ENGAGE } from '../src/sim/arena.ts';

const args = process.argv.slice(2), N = Number(args.find(a => /^\d+$/.test(a)) ?? 20), ONLY = args.find(a => a.startsWith('--only='))?.slice(7);
const base = rulesJson as unknown as Rules;
type Form = { key: string; name: string; j: [number, number] | null; teams: number[] };
const FORMS: Form[] = [
  { key: 'none', name: '규칙 없음', j: null, teams: [] },
  { key: 'a18', name: '우리 18 · 적 규칙 없음', j: [18, 0], teams: [0] },
  { key: 'a4', name: '우리 4 · 적 규칙 없음', j: [4, 0], teams: [0] },
  { key: 'mix', name: '우리 18 · 적 4', j: [18, 4], teams: [0, 1] },
  { key: 'xim', name: '우리 4 · 적 18', j: [4, 18], teams: [0, 1] },
];
const ROLE = ['pochi', 'radia', 'norte', 'foeFighter', 'foeLancer', 'foeArcher'];
const NAME: Record<string, string> = { pochi: '포치', radia: '라디아', norte: '노르테', foeFighter: '적 A', foeLancer: '적 B', foeArcher: '적 C' };

function reachOf(w: World, u: Unit, o: Unit): number { const ut = w.rules.unitTypes[u.type]; return ut.range + ut.radius + w.rules.unitTypes[o.type].radius; }

type Acc = { games: number; win: number; timeout: number; sec: number; hit: [number, number]; side: [number, number]; dodge: [number, number]; wait: [number, number]; idle: [number, number]; byType: Record<string, number>; casts: [number, number] };
function runForm(f: Form): Acc {
  const a: Acc = { games: 0, win: 0, timeout: 0, sec: 0, hit: [0, 0], side: [0, 0], dodge: [0, 0], wait: [0, 0], idle: [0, 0], byType: {}, casts: [0, 0] };
  for (const c of CONDS) for (let seed = 1; seed <= N; seed++) {
    const R = specPlacedRules(base, r => { c.edit(r); if (f.j) r.threat = { ...THREAT_RULE, teams: f.teams }; });
    const w = createWorld(R, seed); const K = w.units.filter(u => u.disp >= 0);
    if (f.j) for (const u of K) u.judg = f.j[u.team];
    const tgt = new Map<number, number>();   // 시전자 → 그 예고의 표적
    while (!w.result) {
      step(w, []);
      for (const e of w.events) {
        if (e.type === 'enemyUlt') { tgt.set(e.id, e.target); a.casts[w.units[e.id].team]++; }
        const hitBy = (src: number, dst: number) => { const v = w.units[dst]; if (v.disp < 0) return; a.hit[v.team]++; a.byType[v.type] = (a.byType[v.type] ?? 0) + 1; if (tgt.get(src) !== dst) a.side[v.team]++; };
        if (e.type === 'ultLand') for (const h of w.events) if (h.type === 'hit' && h.kind === 'deputy' && h.src === e.id) hitBy(e.id, h.dst);
        if (e.type === 'dashHit' && w.units[e.id].disp >= 0) hitBy(e.id, e.target);
      }
      for (const u of K) {   // 모든 기사(규칙과 상관없이 — 바탕과 견줌): 교전 의도 · 표적 있음인데 걸음 0 · 닿는 적 없음
        if (u.state === 'dead' || u.mode !== MODE_ENGAGE || u.target < 0 || u.atkWind > 0 || u.groggy > 0 || u.airborne > 0 || u.stun > 0 || u.thr >= 0 && dodgingIn(w, u)) continue;
        if (Math.abs(u.x - u.px) >= 1e-6 || Math.abs(u.z - u.pz) >= 1e-6 || w.enemyUlts.some(e => e.id === u.id)) continue;
        let near = false; for (const o of K) if (o.team !== u.team && o.state !== 'dead') { const dx = o.x - u.x, dz = o.z - u.z, r = reachOf(w, u, o); if (dx * dx + dz * dz <= r * r) { near = true; break; } }
        if (!near) a.idle[u.team]++;
      }
      for (const u of K) {
        if (u.state === 'dead' || u.thr < 0) continue;
        if (dodgingIn(w, u)) { a.dodge[u.team]++; continue; }
        const still = Math.abs(u.x - u.px) < 1e-6 && Math.abs(u.z - u.pz) < 1e-6;
        if (!still || u.atkWind > 0 || u.groggy > 0 || u.airborne > 0 || u.stun > 0) continue;
        let near = false; for (const o of K) if (o.team !== u.team && o.state !== 'dead') { const dx = o.x - u.x, dz = o.z - u.z, r = reachOf(w, u, o); if (dx * dx + dz * dz <= r * r) { near = true; break; } }
        if (!near) a.wait[u.team]++;
      }
    }
    a.games++; a.sec += w.tick / 60; if (w.result!.outcome === 'win') a.win++; if (w.result!.judged || w.result!.outcome === 'timeout') a.timeout++;
  }
  return a;
}

const g = (x: number, n: number) => (x / n).toFixed(2);
console.log(`판 = 조건 ${CONDS.length} × 시드 1~${N} (꼴마다 ${CONDS.length * N}판) · 명세 맞춤 판 «기본» 바탕(사격 자리 · 진형 칸 끔)\n`);
console.log('| 꼴 | 필살기 맞음 한 판 우리 / 적 | 그 가운데 옆 동료를 노린 원 우리 / 적 | 비켜선 초 우리 / 적 | 기다림 초 우리 / 적 | 교전 중 닿는 적 없이 섬 초 우리 / 적 | 아군 승 | 시간 끝 | 한 판 초 | 기사별 맞음(한 판) |\n|---|---|---|---|---|---|---|---|---|---|');
for (const f of FORMS) {
  if (ONLY && f.key !== ONLY) continue;
  const a = runForm(f), n = a.games;
  console.log(`| ${f.name} | ${g(a.hit[0], n)} / ${g(a.hit[1], n)} | ${g(a.side[0], n)} / ${g(a.side[1], n)} | ${g(a.dodge[0] / 60, n)} / ${g(a.dodge[1] / 60, n)} | ${g(a.wait[0] / 60, n)} / ${g(a.wait[1] / 60, n)} | ${g(a.idle[0] / 60, n)} / ${g(a.idle[1] / 60, n)} | ${a.win} | ${a.timeout} | ${(a.sec / n).toFixed(1)} | ${ROLE.map(t => `${NAME[t]} ${g(a.byType[t] ?? 0, n)}`).join(' · ')} |`);
}

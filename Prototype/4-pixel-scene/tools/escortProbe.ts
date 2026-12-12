// 호위 교전 측정(Round 15): 지휘관이 적 검·방패 병사와 근접 교전하는 동안 부관(1~3명)이 실제로 공격하는지 — 부관별 타격 수·적중 수·적과의 최소 거리·지휘관과의 평균 거리.
// 쓰임: node tools/escortProbe.ts [--deps=3] [--sec=12] [--foes=6] [--json]   (규칙은 HEAD 그대로 · 봇 없음 · 지휘관은 적 쪽으로 걸어가 자동 공격)
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { secToTicks } from '../src/sim/time.ts';
const args = process.argv.slice(2), opt = (k: string, d: string) => (args.find(a => a.startsWith(`--${k}=`))?.split('=')[1]) ?? d;
const nDep = Number(opt('deps', '3')), sec = Number(opt('sec', '12')), nFoe = Number(opt('foes', '6'));
const r = JSON.parse(JSON.stringify(rulesJson)) as Rules; r.deputy.count = nDep;
const w = createWorld(r, 1), C = w.units[w.commanderId], deps = w.deputyIds.map(id => w.units[id]);
for (const u of w.units) { if (u === C || deps.includes(u)) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.ord = 0; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(120, 1), x: u.x, z: u.z, source: 'guardWall' }]; continue; } if (u.type === 'hero') { u.x = u.px = 15; u.z = u.pz = 7; continue; } u.hp = 0; u.state = 'dead'; }
const foes = w.units.filter(u => u.team === 1 && u.type === 'soldier').slice(0, nFoe);
C.x = C.px = -2; C.z = C.pz = 0; w.cmdHead = [1, 0]; deps.forEach((d, i) => { const F = r.deputy.formation!; const s = F.slots[i] ?? [-1.2 - i, 0]; d.x = d.px = C.x + s[0]; d.z = d.pz = C.z + s[1]; });
foes.forEach((f, i) => { f.hp = 400; f.state = 'idle'; f.ord = 0; f.buffs = []; f.squad = -1; f.x = f.px = 1.2 + (i % 3) * 0.7; f.z = f.pz = (i < 3 ? 0.5 : -0.5); f.homeZ = f.z; });
const st = deps.map(() => ({ strikes: 0, hits: 0, casts: 0, minFoe: Infinity, sumC: 0, n: 0, idleTicks: 0 }));
const T = secToTicks(sec, 1); let cmdHits = 0;
for (let i = 0; i < T; i++) {
  step(w, i === 0 ? [{ type: 'move', x: 1, z: 0 }] : i === secToTicks(1.2, 1) ? [{ type: 'move', x: 0, z: 0 }] : []);   // 1.2초 걸어가 적과 붙은 뒤 멈춤
  for (const e of w.events) { if (e.type === 'hit' && e.src === C.id) cmdHits++; deps.forEach((d, k) => { if (e.type === 'strike' && e.id === d.id) st[k].strikes++; if (e.type === 'hit' && e.src === d.id) st[k].hits++; if (e.type === 'fireball' && e.src === d.id) st[k].casts++; }); }
  deps.forEach((d, k) => { let m = Infinity; for (const f of foes) if (f.state !== 'dead') { const dd = Math.hypot(f.x - d.x, f.z - d.z); if (dd < m) m = dd; } st[k].minFoe = Math.min(st[k].minFoe, m); st[k].sumC += Math.hypot(C.x - d.x, C.z - d.z); st[k].n++; if (d.target < 0) st[k].idleTicks++; });
}
const rows = deps.map((d, k) => ({ deputy: k + 1, type: d.type, strikes: st[k].strikes, hitsDealt: st[k].hits, fireballs: st[k].casts, minFoeDist: +st[k].minFoe.toFixed(2), meanCmdDist: +(st[k].sumC / st[k].n).toFixed(2), noTargetPct: Math.round(st[k].idleTicks / st[k].n * 100) }));
const out = { deps: nDep, sec, foes: nFoe, commanderHits: cmdHits, foesAlive: foes.filter(f => f.state !== 'dead').length, rows };
if (args.includes('--json')) console.log(JSON.stringify(out)); else { console.log(`부관 ${nDep} · ${sec}초 · 적 ${nFoe} · 지휘관 타격 ${cmdHits} · 적 생존 ${out.foesAlive}`); console.table(rows); }

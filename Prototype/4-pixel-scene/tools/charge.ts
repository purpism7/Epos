// 돌파 전법 효과 측정(제제 Round 19, 2026-10-14) — 같은 시드에서 전투가 붙은 뒤 지휘관 앞 적 무리로 «돌파»를 한 번 걸고 2초 동안
//   전법 피해(kind tactic) 명중 수·피해 합·명중 대상 수 · 돌파 병사 이동거리 · 전법 뒤 부대 이탈 을 잰다. 변형 JSON 으로 frontHold 켬/끔 비교.
// 쓰임: node tools/charge.ts [N] [변형 JSON]
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { botCommands } from '../src/sim/bot.ts';
import { squadCentroid } from '../src/sim/systems/orders.ts';

const N = Number(process.argv[2] ?? 10);
const rules = JSON.parse(JSON.stringify(rulesJson)) as Rules;
const over = process.argv[3] ? JSON.parse(process.argv[3]) as Record<string, unknown> : {};
for (const [k, v] of Object.entries(over)) { const ks = k.split('.'); let t: any = rules; for (let i = 0; i < ks.length - 1; i++) t = t[ks[i]]; t[ks[ks.length - 1]] = v; }
const slot = rules.tactics.slots.indexOf('charge'); if (slot < 0) throw new Error('charge 슬롯 없음');
const acc = { hits: 0, dmg: 0, targets: 0, moved: 0, movers: 0, drift: 0, casts: 0 };
for (let seed = 1; seed <= N; seed++) {
  const w = createWorld(rules, seed); let stuck = 0;
  for (let i = 0; i < 60 * 8; i++) { const b = w.tick; step(w, botCommands(w).filter(c => c.type === 'move')); if (w.tick === b && ++stuck > 5) throw new Error('stuck'); }   // 8초: 봇 이동만(전법은 우리가 건다)
  const c = w.units[w.commanderId]; let fx = 0, fz = 0, n = 0; for (const u of w.units) if (u.team === 1 && u.state !== 'dead' && Math.hypot(u.x - c.x, u.z - c.z) < 7) { fx += u.x; fz += u.z; n++; }
  if (!n) continue; fx /= n; fz /= n;
  const before = new Map<number, [number, number]>(); for (const u of w.units) if (u.team === 0 && u.role === 'soldier' && u.state !== 'dead' && Math.hypot(u.x - c.x, u.z - c.z) <= rules.tactics.defs.find(d => d.id === 'charge')!.radius) before.set(u.id, [u.x, u.z]);
  w.order = 100; step(w, [{ type: 'tacticMode', on: true }]); const ok = step(w, [{ type: 'tactic', slot, x: fx, z: fz }]).length; if (!ok) continue; acc.casts++;
  const tg = new Set<number>(); let hits = 0, dmg = 0;
  for (let i = 0; i < 60 * 2.5; i++) { step(w); for (const e of w.events) if (e.type === 'hit' && e.kind === 'tactic') { hits++; dmg += e.dmg; tg.add(e.dst); } }
  acc.hits += hits; acc.dmg += dmg; acc.targets += tg.size;
  for (const [id, [x0, z0]] of before) { const u = w.units[id]; if (u.state === 'dead') continue; acc.moved += Math.hypot(u.x - x0, u.z - z0); acc.movers++; }
  for (const u of w.units) if (before.has(u.id) && u.state !== 'dead') { const sc = squadCentroid(w, u.squad); if (sc) acc.drift += Math.hypot(u.x - sc[0], u.z - sc[1]); }
}
console.log(JSON.stringify({ variant: over, casts: acc.casts, hitsPerCast: +(acc.hits / Math.max(1, acc.casts)).toFixed(1), dmgPerCast: +(acc.dmg / Math.max(1, acc.casts)).toFixed(0), targetsPerCast: +(acc.targets / Math.max(1, acc.casts)).toFixed(1), movedAvg: +(acc.moved / Math.max(1, acc.movers)).toFixed(2), driftAfter: +(acc.drift / Math.max(1, acc.movers)).toFixed(2) }));

// 병사 간격·전선 측정(제제 Round 13, 2026-10-14) — 봇으로 시드 1..N 을 돌리며 15초·30초 시점과 전투 전체에서
//   병사 평균 «가장 가까운 아군 거리» · 겹침 비율(아군이 반지름 합 안) · 전선 폭(줄마다 아군 병사 x 의 표준편차) · 부대 중심 이탈 평균 · 강공격(큰 휘두르기) 1회 평균 피격 · 승패·시간
// 쓰임: node tools/spacing.ts [N] [변형 JSON]   예) node tools/spacing.ts 10 '{"combat.separation":0.8}'
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { botCommands } from '../src/sim/bot.ts';
import { ticksToSec } from '../src/sim/time.ts';
import { squadCentroid } from '../src/sim/systems/orders.ts';

const N = Number(process.argv[2] ?? 10);
const rules = JSON.parse(JSON.stringify(rulesJson)) as Rules;
const over = process.argv[3] ? JSON.parse(process.argv[3]) as Record<string, unknown> : {};
for (const [k, v] of Object.entries(over)) { const ks = k.split('.'); let t: any = rules; for (let i = 0; i < ks.length - 1; i++) t = t[ks[i]]; t[ks[ks.length - 1]] = v; }
const acc = { near: 0, overlap: 0, width: 0, drift: 0, n: 0, sweepHits: 0, sweeps: 0, secs: 0, wins: 0, allyAlive: 0 };
for (let seed = 1; seed <= N; seed++) {
  const w = createWorld(rules, seed); let stuck = 0;
  while (!w.result && w.tick < 60 * 120) {
    const before = w.tick; step(w, botCommands(w)); if (w.tick === before) { if (++stuck > 5) throw new Error('stuck'); } else stuck = 0;
    for (const e of w.events) if (e.type === 'strike' && e.step === 'sweep') { acc.sweeps++; acc.sweepHits += e.hits; }
    if (w.tick % 60 === 0 && w.tick >= 300) {   // 5초부터 1초마다 표본
      const sol = w.units.filter(u => u.role === 'soldier' && u.state !== 'dead');
      const byTeam = [sol.filter(u => u.team === 0), sol.filter(u => u.team === 1)];
      for (const team of byTeam) {
        for (const u of team) {
          let bd = Infinity, ov = 0; const r = rules.unitTypes[u.type].radius;
          for (const o of team) { if (o === u) continue; const d = Math.hypot(o.x - u.x, o.z - u.z); if (d < bd) bd = d; if (d < r + rules.unitTypes[o.type].radius - 0.02) ov++; }
          if (bd < Infinity) { acc.near += bd; acc.overlap += ov > 0 ? 1 : 0; acc.n++; }
          const c = squadCentroid(w, u.squad); if (c) acc.drift += Math.hypot(u.x - c[0], u.z - c[1]);
        }
      }
      for (const sq of w.squads) { const m = sol.filter(u => u.squad === sq.id); if (m.length < 3) continue; const mx = m.reduce((a, u) => a + u.x, 0) / m.length; acc.width += Math.sqrt(m.reduce((a, u) => a + (u.x - mx) * (u.x - mx), 0) / m.length) / w.squads.length; }
    }
  }
  acc.secs += ticksToSec(w.tick); if (w.result?.outcome === 'win') acc.wins++; acc.allyAlive += w.units.filter(u => u.team === 0 && u.role === 'soldier' && u.state !== 'dead').length;
}
const samples = acc.n || 1;
console.log(JSON.stringify({ variant: over, seeds: N, nearestAlly: +(acc.near / samples).toFixed(3), overlapFrac: +(acc.overlap / samples).toFixed(3), driftFromSquad: +(acc.drift / samples).toFixed(3), laneWidthX: +(acc.width / (samples / 10)).toFixed(3), sweepAvgHits: +(acc.sweepHits / Math.max(1, acc.sweeps)).toFixed(2), sweeps: acc.sweeps, avgSec: +(acc.secs / N).toFixed(1), wins: acc.wins, allyAliveAvg: +(acc.allyAlive / N).toFixed(1) }));

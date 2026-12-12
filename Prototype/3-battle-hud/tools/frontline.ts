// 전선 자동 압박 측정(제제 Round 16, 2026-10-14) — 같은 시드에서 병력 비율을 바꿔(적 병사 ×1 / ×1.2 / ×2, 아군 ×2) 봇 전투를 돌리고
//   줄(위/아래)마다 «접점 x»(아군 병사 85% 분위 x 와 적 병사 15% 분위 x 의 가운데)를 5초마다 기록 → 시작 대비 이동(+ = 적 쪽으로 밀림)
//   + 후열 압박: 표적이 없는데 앞(진행 방향 0.9 유닛 안)에 아군이 있는 채로 전진 속도를 내는 병사 비율
// 쓰임: node tools/frontline.ts [N] [변형 JSON]
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { botCommands } from '../src/sim/bot.ts';
import { ticksToSec } from '../src/sim/time.ts';

const N = Number(process.argv[2] ?? 5);
const over = process.argv[3] ? JSON.parse(process.argv[3]) as Record<string, unknown> : {};
function mk(scaleEnemy: number, scaleAlly: number): Rules {
  const r = JSON.parse(JSON.stringify(rulesJson)) as Rules;
  for (const [k, v] of Object.entries(over)) { const ks = k.split('.'); let t: any = r; for (let i = 0; i < ks.length - 1; i++) t = t[ks[i]]; t[ks[ks.length - 1]] = v; }
  for (const sq of r.squads) if ((sq as any).type !== 'archer') sq.count = Math.round(sq.count * (sq.team === 1 ? scaleEnemy : scaleAlly));
  return r;
}
const q = (xs: number[], p: number) => { if (!xs.length) return NaN; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]; };
for (const [label, se, sa] of [['비슷(1:1)', 1, 1], ['적 조금 많음(1.2:1)', 1.2, 1], ['적 크게 많음(2:1)', 2, 1], ['아군 크게 많음(1:2)', 1, 2]] as [string, number, number][]) {
  const rules = mk(se, sa); const acc = { drift: [0, 0], n: 0, pushFrac: 0, pushN: 0, secs: 0, wins: 0, samples: [] as number[][] };
  for (let seed = 1; seed <= N; seed++) {
    const w = createWorld(rules, seed); let stuck = 0; const start: number[] = [NaN, NaN]; const series: number[] = [];
    while (!w.result && w.tick < 60 * 90) {
      const before = w.tick; step(w, botCommands(w)); if (w.tick === before) { if (++stuck > 5) throw new Error('stuck'); } else stuck = 0;
      if (w.tick % 300 === 0) {
        const lanes = [1, -1].map(sg => { const a = w.units.filter(u => u.role === 'soldier' && u.state !== 'dead' && u.team === 0 && Math.sign(u.z) === sg).map(u => u.x), e = w.units.filter(u => u.role === 'soldier' && u.state !== 'dead' && u.team === 1 && Math.sign(u.z) === sg).map(u => u.x); return (q(a, 0.85) + q(e, 0.15)) / 2; });
        lanes.forEach((x, i) => { if (Number.isNaN(start[i]) && !Number.isNaN(x)) start[i] = x; });
        series.push(lanes[0]);
        // 후열 압박
        let pushing = 0, cand = 0;
        for (const u of w.units) { if (u.role !== 'soldier' || u.state === 'dead' || u.target >= 0) continue; const dir = u.team === 0 ? 1 : -1, vx = (u.x - u.px) * 60; cand++;
          const blocked = w.units.some(o => o !== u && o.team === u.team && o.role === 'soldier' && o.state !== 'dead' && (o.x - u.x) * dir > 0 && (o.x - u.x) * dir < 0.9 && Math.abs(o.z - u.z) < 0.5);
          if (blocked && vx * dir > 0.3) pushing++; }
        if (cand) { acc.pushFrac += pushing / cand; acc.pushN++; }
      }
    }
    const lanesEnd = [1, -1].map(sg => { const a = w.units.filter(u => u.role === 'soldier' && u.state !== 'dead' && u.team === 0 && Math.sign(u.z) === sg).map(u => u.x), e = w.units.filter(u => u.role === 'soldier' && u.state !== 'dead' && u.team === 1 && Math.sign(u.z) === sg).map(u => u.x); return (q(a, 0.85) + q(e, 0.15)) / 2; });
    lanesEnd.forEach((x, i) => { if (!Number.isNaN(x) && !Number.isNaN(start[i])) { acc.drift[i] += x - start[i]; } }); acc.n++;
    acc.secs += ticksToSec(w.tick); if (w.result?.outcome === 'win') acc.wins++; acc.samples.push(series.map(v => +v.toFixed(1)));
  }
  console.log(JSON.stringify({ case: label, seeds: N, contactDriftUpper: +(acc.drift[0] / acc.n).toFixed(2), contactDriftLower: +(acc.drift[1] / acc.n).toFixed(2), rearPushFrac: +(acc.pushFrac / Math.max(1, acc.pushN)).toFixed(3), avgSec: +(acc.secs / N).toFixed(1), wins: acc.wins, upperLineSeed1: acc.samples[0] }));
}

// 적 기사 HP 비교(제제 Round 13 7절): 같은 시드 1..N 에서 적 기사 hp 100/150/200 만 바꿔 봇 전투 — 적 기사 생존시간 · 아군 부관 생존시간 · 병사 손실 · 종료시간 · 기사끼리 교전 시간 · 승패
// 쓰임: node tools/hpCompare.ts [N]
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { botCommands } from '../src/sim/bot.ts';
import { ticksToSec } from '../src/sim/time.ts';

const N = Number(process.argv[2] ?? 10);
for (const hp of [100, 150, 200]) {
  const rules = JSON.parse(JSON.stringify(rulesJson)) as Rules; rules.unitTypes.hero.hp = hp;
  const a = { heroLife: 0, heroes: 0, depLife: 0, deps: 0, soldierLoss: 0, secs: 0, kvk: 0, wins: 0, groggy: 0 };
  for (let seed = 1; seed <= N; seed++) {
    const w = createWorld(rules, seed); const dead = new Map<number, number>(); let stuck = 0;
    while (!w.result && w.tick < 60 * 120) {
      const before = w.tick; step(w, botCommands(w)); if (w.tick === before) { if (++stuck > 5) throw new Error('stuck'); } else stuck = 0;
      for (const e of w.events) { if (e.type === 'death') dead.set(e.id, w.tick); if (e.type === 'groggy' && w.units[e.id].type === 'hero') a.groggy++; }
      for (const u of w.units) if ((u.role === 'knight' || u.role === 'deputy') && u.state !== 'dead' && u.target >= 0) { const t = w.units[u.target]; if (t.role === 'knight' || t.role === 'deputy') a.kvk++; }
    }
    for (const u of w.units) {
      if (u.type === 'hero') { a.heroes++; a.heroLife += ticksToSec(dead.get(u.id) ?? w.tick); }
      if (u.role === 'deputy') { a.deps++; a.depLife += ticksToSec(dead.get(u.id) ?? w.tick); }
      if (u.team === 0 && u.role === 'soldier' && u.state === 'dead') a.soldierLoss++;
    }
    a.secs += ticksToSec(w.tick); if (w.result?.outcome === 'win') a.wins++;
  }
  console.log(JSON.stringify({ heroHp: hp, seeds: N, enemyKnightLifeSec: +(a.heroLife / a.heroes).toFixed(1), deputyLifeSec: +(a.depLife / a.deps).toFixed(1), soldierLossAvg: +(a.soldierLoss / N).toFixed(1), endSecAvg: +(a.secs / N).toFixed(1), knightVsKnightSecAvg: +(a.kvk / 60 / N).toFixed(1), heroGroggyAvg: +(a.groggy / N).toFixed(1), wins: a.wins }));
}

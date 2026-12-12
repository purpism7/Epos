// 일반 병사 HP/공격력 비교(제제 Round 19): 90/5(기준) vs 50/3(제제 시험값) — 같은 시드 봇 전투. 확정 아님(시험 뒤 제제가 정함).
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { botCommands } from '../src/sim/bot.ts';
import { ticksToSec } from '../src/sim/time.ts';
const N = Number(process.argv[2] ?? 10);
for (const [label, hp, atk] of [['90/5(기준)', 90, 5], ['50/3(제제 시험)', 50, 3]] as [string, number, number][]) {
  const rules = JSON.parse(JSON.stringify(rulesJson)) as Rules; rules.unitTypes.soldier.hp = hp; rules.unitTypes.soldier.atk = atk;
  const a = { solLife: 0, sols: 0, allyLoss: 0, heroLife: 0, heroes: 0, depLife: 0, deps: 0, killsPerKnight: 0, knights: 0, secs: 0, timeouts: 0, wins: 0, order: 0 };
  for (let seed = 1; seed <= N; seed++) {
    const w = createWorld(rules, seed); const dead = new Map<number, number>(); const kills = new Map<number, number>(); let stuck = 0;
    while (!w.result && w.tick < 60 * 120) { const b = w.tick; step(w, botCommands(w)); if (w.tick === b) { if (++stuck > 5) throw new Error('stuck'); } else stuck = 0; for (const e of w.events) { if (e.type === 'death') { dead.set(e.id, w.tick); if (w.units[e.id].role === 'soldier') kills.set(e.by, (kills.get(e.by) ?? 0) + 1); } if (e.type === 'order' && e.amount > 0) a.order += e.amount; } }
    for (const u of w.units) {
      if (u.role === 'soldier') { a.sols++; a.solLife += ticksToSec(dead.get(u.id) ?? w.tick); if (u.team === 0 && u.state === 'dead') a.allyLoss++; }
      if (u.type === 'hero') { a.heroes++; a.heroLife += ticksToSec(dead.get(u.id) ?? w.tick); }
      if (u.role === 'deputy') { a.deps++; a.depLife += ticksToSec(dead.get(u.id) ?? w.tick); }
      if (u.role === 'knight' || u.role === 'deputy') { a.knights++; a.killsPerKnight += kills.get(u.id) ?? 0; }
    }
    a.secs += ticksToSec(w.tick); if (w.result?.outcome === 'win') a.wins++; if (!w.result || w.result.outcome === 'timeout') a.timeouts++;
  }
  console.log(JSON.stringify({ case: label, seeds: N, soldierLifeSec: +(a.solLife / a.sols).toFixed(1), allySoldierLossAvg: +(a.allyLoss / N).toFixed(1), enemyKnightLifeSec: +(a.heroLife / a.heroes).toFixed(1), deputyLifeSec: +(a.depLife / a.deps).toFixed(1), soldierKillsPerKnight: +(a.killsPerKnight / a.knights).toFixed(1), endSecAvg: +(a.secs / N).toFixed(1), timeouts: a.timeouts, wins: a.wins, orderGainedAvg: +(a.order / N).toFixed(0) }));
}

// 여러 판 밸런스 점검 — 봇(사람과 같은 명령 경로)으로 시드 1..N 을 돌려 승패·시간·생존·전법 사용을 표로.
// 골든(시드 1 한 판)은 «바뀌었나»만 알려 주고 «얼마나 기울었나»는 못 알려 준다(AI 수정성 시험 T1·T2 지적).
// 쓰임: npm run balance            (시드 10판)   ·   node tools/balance.ts 30   (30판)
//       npm run balance -- --arena (아레나 v0 — 시드 20판, tools/arenaBalance.ts 와 같음 · 숫자를 주면 그 판 수)
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { runBotBattle } from '../src/sim/replay.ts';
import { botCommands } from '../src/sim/bot.ts';
import { ticksToSec } from '../src/sim/time.ts';
import { arenaBalance, parseArenaArgs } from './arenaBalance.ts';

const args = process.argv.slice(2);
if (args.includes('--arena')) { const o = parseArenaArgs(args); arenaBalance(o.N, o.size, o.swap); process.exit(0); }
const N = Number(args.find(a => /^\d+$/.test(a)) ?? 10);
const rules = rulesJson as unknown as Rules;
const rows: string[] = []; const tally: Record<string, number> = {}; let secSum = 0;
for (let seed = 1; seed <= N; seed++) {
  const s = runBotBattle(rules, seed, botCommands).summary;
  tally[s.outcome] = (tally[s.outcome] ?? 0) + 1; const sec = ticksToSec(s.endTick); secSum += sec;
  const used: Record<string, number> = {}; for (const t of s.tactics) used[t] = (used[t] ?? 0) + 1;
  rows.push(`| ${seed} | ${s.outcome} | ${sec.toFixed(0)}초 | ${s.allyAlive} | ${s.enemyAlive} | ${s.enemyHeroesDown} | ${s.commander.alive ? '생존' : '쓰러짐'} | ${Object.entries(used).map(([k, v]) => `${k}×${v}`).join(' ')} |`);
}
console.log(`| 시드 | 결과 | 시간 | 아군 생존 | 적 생존 | 적 기사 격파 | 지휘관 | 쓴 전법 |\n|---|---|---|---|---|---|---|---|\n${rows.join('\n')}`);
console.log(`\n합계 ${N}판: 승 ${tally.win ?? 0} · 패 ${tally.lose ?? 0} · 시간 초과 ${tally.timeout ?? 0} · 평균 ${(secSum / N).toFixed(0)}초  (rules.json _source 의 balance 메모와 맞는지 확인)`);

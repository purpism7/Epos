// 명세 맞춤 판 훑어보기(밤샘 시험판 — 개발용): 시드 1..N 한 판씩 결과·시간·호응·궁극기·물러섬·쓰러짐 순서.
// 쓰임: node tools/specProbe.ts 10
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { arenaSpecRules } from '../src/game/arenaRules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { ticksToSec } from '../src/sim/time.ts';
const N = Number(process.argv[2] ?? 10);
const R = arenaSpecRules(rulesJson as unknown as Rules);
const names = R.arena!.teams.flat().map(k => k.name);
for (let s = 1; s <= N; s++) {
  const w = createWorld(R, s); const c = { combo: 0, ult: 0, ret: 0, skill: 0, arrow: 0, arrowHit: 0 }; const deaths: string[] = []; let firstCombo = -1;
  while (!w.result) { step(w, []); for (const e of w.events) {
    if (e.type === 'combo') { c.combo++; if (firstCombo < 0) firstCombo = e.t; }
    else if (e.type === 'ultLand' || (e.type === 'dashStart' as string)) c.ult++;
    else if (e.type === 'retreat' && e.phase === 'start') c.ret++;
    else if (e.type === 'skill') c.skill++;
    else if (e.type === 'arrowLand') { c.arrow++; if (e.hit >= 0) c.arrowHit++; }
    else if (e.type === 'death') deaths.push(`${names[e.id - (w.units.length - names.length)] ?? e.id}@${ticksToSec(e.t).toFixed(0)}`);
  } }
  const hp = w.units.filter(u => u.disp >= 0).map(u => u.state === 'dead' ? 'X' : String(Math.round(u.hp)));
  console.log(s, w.result.outcome, ticksToSec(w.result.tick).toFixed(1) + '초', JSON.stringify(c), '첫호응', firstCombo < 0 ? '-' : ticksToSec(firstCombo).toFixed(0), '쓰러짐', deaths.join(','), 'hp', hp.join('/'));
}

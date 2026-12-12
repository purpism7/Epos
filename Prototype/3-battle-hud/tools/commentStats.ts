// 해설 덜어내기 재기([통] 2026-11-28): 상대 16가지 × 시드 — 한 판에 해설이 몇 줄 나오나 · 줄이 떠 있는 시간 몫 · 줄 종류별 수.
//   쓰임: node tools/commentStats.ts [--seeds=3]   (말풍선·조언 없이 해설만)
import textJson from '../src/data/arenaText.json' with { type: 'json' };
import { createWorld, step } from '../src/sim/world.ts';
import { Commentary } from '../src/game/arenaCommentary.ts';
import { DEFAULT_VIEW } from '../src/game/present.ts';
import type { ArenaText } from '../src/game/arenaText.ts';
import { coachMatchups } from './coachRun.ts';

const N = Number(process.argv.find(a => a.startsWith('--seeds='))?.slice(8) ?? 3);
let battles = 0, lines = 0, shown = 0, ticks = 0, kills = 0, max = 0;
for (const m of coachMatchups()) for (let seed = 11; seed < 11 + N; seed++) {
  const w = createWorld(m.rules(seed, 'flex'), seed), talk = new Commentary(textJson as unknown as ArenaText, DEFAULT_VIEW.arena.clean);
  talk.begin(w); let last = '', beats: readonly string[] = [], n = 0;
  while (!w.result) {
    step(w, []); const t = talk.feed(w, w.events, false); ticks++; if (t) shown++;
    // 한 줄 = 한 번의 말(두 박자는 하나로)
    if (t && t !== last && !beats.includes(t)) { n++; beats = (talk as unknown as { cur: { beats: string[] } }).cur.beats; if (t.startsWith('하나 쓰러뜨렸어')) kills++; }
    last = t;
  }
  battles++; lines += n; max = Math.max(max, n);
}
console.log(`${battles}판 · 한 판 평균 ${(lines / battles).toFixed(1)}줄(가장 많은 판 ${max}) · 줄이 떠 있는 몫 ${(shown / ticks * 100).toFixed(0)}% · «하나 쓰러뜨렸어!» ${kills}번 · 평균 판 길이 ${(ticks / battles / 60).toFixed(0)}초`);

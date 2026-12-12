// 조언을 화면 없이 한 판 돌려 보기(시험 tests/arenaCoach.test.ts · 재기 tools/coachEffect.ts 가 같이 쓴다) — 앱과 같은 차례: 틱 → 리더의 말 → 단서면 돌려 보기(조금씩) → 말 끝에 단추.
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import textJson from '../src/data/arenaText.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { Command } from '../src/sim/commands.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { arenaKnights } from '../src/sim/arena.ts';
import { secToTicks } from '../src/sim/time.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { addFoeTypes, FOES_DATA } from '../src/game/dungeonGen.ts';
import { Commentary } from '../src/game/arenaCommentary.ts';
import { Coach, COACH_DATA, type CoachCfg, type Option } from '../src/game/arenaCoach.ts';
import { DEFAULT_VIEW } from '../src/game/present.ts';
import type { ArenaText } from '../src/game/arenaText.ts';

const base = rulesJson as unknown as Rules, TEXT = textJson as unknown as ArenaText;
/** 상대 16가지: 기사 대 기사 + 던전 무리 15 */
export function coachMatchups(): { key: string; name: string; rules: (seed: number, start: string) => Rules }[] {
  const knights = { key: 'duel', name: '기사 대 기사', rules: (_: number, start: string) => { const R = specPlacedRules(base); R.arena!.tactics!.start = start; return R; } };
  return [knights, ...Object.values(FOES_DATA.templates).flatMap(l => l ?? []).map(t => ({ key: t.key, name: t.name, rules: (seed: number, start: string) => {
    const R = addFoeTypes(specPlacedRules(base), FOES_DATA), A = R.arena!;
    A.teams[1] = t.foes.map(([type, name, disp, r, z], i) => ({ type, name: `${name}${i}`, disp: disp.startsWith('@') ? FOES_DATA.eliteDisps[(seed + i) % FOES_DATA.eliteDisps.length] : disp, row: r, z }));
    A.teamSize = Math.max(3, A.teams[1].length); A.tactics!.start = start; return R;
  } }))];
}
/** shown = 나온 제안(틱 · 방침 · 그때 바꿀 수 있었나 · 고를 때의 점수) · slices = 계산을 나눠 돌린 화면 수 */
export type Coached = { win: boolean; margin: number; endTick: number; shown: { tick: number; key: string; canPress: boolean; wasCur: boolean; wait: number; opt: Option }[]; slices: number; jobs: number };
/** follow = 단추가 나오고 pressSec 뒤에 누른다. 한 화면(틱)에 계산 조각 perTick 개 — 핸드폰 어림(조각 20틱 × 3 = 60틱/화면). */
export function playCoached(rules: Rules, seed: number, skill: number, follow: boolean, C: CoachCfg = COACH_DATA, pressSec = 1.5, perTick = 3): Coached {
  const w = createWorld(rules, seed), talk = new Commentary(TEXT, DEFAULT_VIEW.arena.clean), coach = new Coach(skill, C, TEXT);
  talk.begin(w); coach.begin();
  const shown: Coached['shown'] = []; let slices = 0, jobs = 0, since = 0, last: Option | null = null, press = -1, pressKey = '', cmds: Command[] = [];
  while (!w.result) {
    step(w, cmds); cmds = [];
    talk.feed(w, w.events, false, coach.thinking);
    if (talk.fresh) coach.clue(w);
    let left = perTick; const busy = coach.thinking;
    const pick = coach.work(w, () => left-- > 0); if (busy || coach.thinking) slices++;
    if (!busy && coach.thinking) { jobs++; since = w.tick; }
    if (pick) last = pick;
    if (pick && !talk.advise(pick.key, pick.why.line, w.tick)) coach.count--;
    const o = talk.offered;
    if (o) {
      if (shown[shown.length - 1]?.tick !== o.since) {
        const keys = Object.keys(rules.arena!.tactics!.defs);
        shown.push({ tick: o.since, key: o.key, canPress: w.tick >= w.arenaTacticCd[0], wasCur: keys[w.arenaTactic[0]] === o.key, wait: o.since - since, opt: last! });
        if (follow) { press = o.since + secToTicks(pressSec); pressKey = o.key; }
      }
      if (!coach.valid(w, o.key, o.since)) { talk.drop(); press = -1; }
      else if (press >= 0 && w.tick >= press) { cmds = [{ type: 'teamTactic', tactic: pressKey }]; coach.accept(pressKey); talk.drop(); press = -1; }
    }
  }
  const frac = (team: number) => { const ks = arenaKnights(w, team); return ks.reduce((s, u) => s + Math.max(0, u.hp) / rules.unitTypes[u.type].hp, 0) / ks.length; };
  return { win: w.result.outcome === 'win', margin: frac(0) - frac(1), endTick: w.tick, shown, slices, jobs };
}

// 정신 능력치 값의 근거 — 고치기 전 분포(2026-11-26): 모든 기사 20(옛 판)으로 돌려
//  ① 표적을 고른 순간 그 표적 둘레(clusterRadius 안) 적 수(자기 포함) 분포 — 맞붙은 표적 / 안 맞붙은 표적(대담성이 걸리는 쪽)
//  ② 궁극기를 쓴 순간 그 팀의 체력 차(적 평균 − 우리 평균) 분포(0.1 단위) — 이긴 판 / 진 판
// 쓰임: node tools/mentalDist.ts [N=20] [--r=2]   (--r = 둘레 반경을 바꿔 셈 · 기본 = 규칙 값)
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { Unit, World } from '../src/sim/types.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { engagedWith } from '../src/sim/systems/disposition.ts';

const args = process.argv.slice(2), N = Number(args.find(a => /^\d+$/.test(a)) ?? 20), RA = args.find(a => a.startsWith('--r='));
const base = rulesJson as unknown as Rules;
export type Cond = { key: string; edit: (R: Rules) => void };
const T = (R: Rules, t: 0 | 1) => R.arena!.teams[t];
/** 편성 · 성향 · 전술을 바꾼 판(같은 시드) — 값이 기본 편성에만 맞춰지지 않게. */
export const CONDS: Cond[] = [
  { key: '기본', edit: () => {} },
  { key: '포치 돌파', edit: R => { T(R, 0)[0].disp = 'breakthrough'; } },
  { key: '라디아 결투', edit: R => { T(R, 0)[1].disp = 'duel'; } },
  { key: '노르테 회피', edit: R => { T(R, 0)[2].disp = 'evasive'; } },
  { key: '적 성향 바꿈', edit: R => { const t = T(R, 1); t[0].disp = 'holdLine'; t[1].disp = 'protect'; t[2].disp = 'rearguard'; } },
  { key: '아군 공격형', edit: R => { R.arena!.tactics!.start = 'attack'; } },
  { key: '아군 방어형', edit: R => { R.arena!.tactics!.start = 'defend'; } },
  { key: '적 공격형', edit: R => { R.arena!.tactics!.enemy = 'attack'; } },
];
export function teamAvg(w: World, team: number): number { let s = 0, n = 0; for (const o of w.units) { if (o.disp < 0 || o.team !== team) continue; n++; if (o.state !== 'dead') s += Math.max(0, o.hp) / w.rules.unitTypes[o.type].hp; } return n ? s / n : 0; }
export function aroundOf(w: World, e: Unit, r = w.rules.arena!.axes.clusterRadius): number { let n = 0; for (const o of w.units) if (o.disp >= 0 && o.team === e.team && o.state !== 'dead' && Math.sqrt((o.x - e.x) * (o.x - e.x) + (o.z - e.z) * (o.z - e.z)) <= r) n++; return n; }

if (import.meta.main) {
  const aE = [0, 0, 0], aF = [0, 0, 0];   // around 1 · 2 · 3+ (E = 맞붙은 표적 · F = 안 맞붙은 표적)
  const gapWin = new Array(11).fill(0), gapLose = new Array(11).fill(0), gapAll = new Array(11).fill(0);
  let games = 0, lost = 0;
  const bucket = (g: number) => Math.max(-1, Math.min(9, Math.floor(g * 10)));   // −1 = 우리가 앞섬(차 < 0)
  for (const c of CONDS) for (let seed = 1; seed <= N; seed++) {
    const R = specPlacedRules(base, c.edit); if (RA) R.arena!.axes.clusterRadius = Number(RA.slice(4));
    const w = createWorld(R, seed), ults: { team: number; gap: number }[] = [];
    while (!w.result) {
      step(w, []);
      for (const e of w.events) {
        if (e.type === 'intent' && e.target >= 0) { const u = w.units[e.id], t = w.units[e.target], n = Math.min(3, aroundOf(w, t)) - 1; (engagedWith(w, u, t, R.arena!.counter?.slack ?? 0) ? aE : aF)[n]++; }
        if (e.type === 'enemyUlt') { const u = w.units[e.id]; ults.push({ team: u.team, gap: teamAvg(w, 1 - u.team) - teamAvg(w, u.team) }); }
      }
    }
    games++; const out = w.result!.outcome; if (out === 'lose') lost++;
    for (const x of ults) { const b = bucket(x.gap) + 1; gapAll[b]++; const won = out === (x.team === 0 ? 'win' : 'lose'), lo = out === (x.team === 0 ? 'lose' : 'win'); if (won) gapWin[b]++; if (lo) gapLose[b]++; }
  }
  const pc = (a: number[], i: number) => `${a[i]} (${Math.round(100 * a[i] / Math.max(1, a.reduce((s, v) => s + v, 0)))}%)`;
  console.log(`판 ${games}(조건 ${CONDS.length} × 시드 1~${N}) · 둘레 반경 ${RA ? RA.slice(4) : '규칙 값'} · 아군 패 ${lost}\n`);
  console.log('① 표적을 고른 순간의 둘레 적 수(자기 포함)\n\n| 표적 | 1(혼자) | 2 | 3+ |\n|---|---|---|---|');
  console.log(`| 안 맞붙은 표적(대담성이 걸림) | ${pc(aF, 0)} | ${pc(aF, 1)} | ${pc(aF, 2)} |`);
  console.log(`| 맞붙은 표적(안 깎음) | ${pc(aE, 0)} | ${pc(aE, 1)} | ${pc(aE, 2)} |`);
  console.log('\n② 궁극기를 쓴 순간 쓴 팀의 체력 차(적 평균 − 우리 평균)\n\n| 차 | 모든 궁극기 | 그 팀이 이긴 판 | 그 팀이 진 판 |\n|---|---|---|---|');
  for (let i = 0; i < 11; i++) console.log(`| ${i === 0 ? '< 0(앞섬)' : `${((i - 1) / 10).toFixed(1)}~${(i / 10).toFixed(1)}`} | ${pc(gapAll, i)} | ${pc(gapWin, i)} | ${pc(gapLose, i)} |`);
}

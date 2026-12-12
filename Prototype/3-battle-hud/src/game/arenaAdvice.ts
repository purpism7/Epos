// 진 판의 «다음엔 이렇게» 처방을 숫자로 고르기([전투] 다듬기 2차 2026-11-16 ⚑ — 검수 «처방대로 해도 승 수가 안 오른다»):
//   처방을 말로 짐작하지 않는다 — 바꿔 볼 수 있는 세팅(다른 방침 · 기사 한 명을 한 줄 뒤/앞으로)을 **실제로 화면 없이 돌려 보고**(그 판의 시드가 아닌 다른 시드 n 판),
//   지금 세팅보다 승 수가 오르는 것(같으면 남은 체력 차가 minMargin 넘게 벌어지는 것) 가운데 가장 좋은 하나만 권한다. 오르는 것이 없으면 «없다»고 말한다.
//   인카운트의 «예상» 막대(dungeonGen.simOdds)와 같은 정직한 값이다. 순수(DOM·three 없음 — Node 시험) · 시뮬은 읽기만(새 세계를 따로 만들어 돌린다 — 진행 중인 판과 무관).
import type { Rules } from '../sim/rules.ts';
import { runArena } from './arenaRules.ts';

/** 바꿔 볼 세팅 하나: kind = policy(방침) · back(한 줄 뒤로) · forward(한 줄 앞으로) · label = 방침 이름 또는 기사 이름 · rules = 그 세팅으로 지은 규칙 */
export type AdviceCand = { key: string; kind: 'policy' | 'back' | 'forward'; label: string; rules: Rules };
export type AdviceScore = { wins: number; margin: number; n: number };
export type Advice = { key: string; kind: AdviceCand['kind']; label: string; base: AdviceScore; got: AdviceScore };

/** 처방 하나를 재는 판 수 ⚑. 2026-11-28 3 → 5: 방침 효과를 키우자 3판으로는 운 좋은 처방이 뽑혔다(안 쓴 시드 8판에서 6승 → 4승인 처방 1건). */
export const ADVICE_SEEDS = 5;
/** 처방을 재는 시드(그 판의 시드와 겹치지 않게 — «예상» 막대의 시드와도 다르게). */
export function adviceSeeds(seed: number, n: number): number[] { return Array.from({ length: Math.max(1, n) }, (_, i) => (seed + 2003 * (i + 1)) % 2147483647 || 1); }
/** 그 규칙으로 seeds 판을 돌린 결과: 승 수 · margin = (아군 남은 체력 비율 − 적 남은 체력 비율)의 평균. */
export function scoreRules(rules: Rules, seeds: readonly number[]): AdviceScore {
  let wins = 0, margin = 0;
  for (const s of seeds) {
    const r = runArena(rules, s); if (r.summary.outcome === 'win') wins++;
    const frac = (team: number) => { const ks = r.knights.filter(k => k.team === team); return ks.length ? ks.reduce((a, k) => a + Math.max(0, k.hp) / k.hpMax, 0) / ks.length : 0; };
    margin += frac(0) - frac(1);
  }
  return { wins, margin: margin / seeds.length, n: seeds.length };
}
/** a 가 b 보다 나은가(승 수 → 남은 체력 차 minMargin 넘게). */
export function betterScore(a: AdviceScore, b: AdviceScore, minMargin: number): boolean { return a.wins > b.wins || (a.wins === b.wins && a.margin >= b.margin + minMargin); }
/** 다른 방침 후보(지금 방침 말고 · labels 에 있는 것만): 규칙 사본의 시작 방침만 바꾼다. */
export function policyCands(rules: Rules, labels: Readonly<Record<string, string>>): AdviceCand[] {
  const T = rules.arena?.tactics; if (!T?.enabled) return [];
  return Object.keys(T.defs).filter(k => k !== T.start && labels[k] !== undefined).map(k => { const r = JSON.parse(JSON.stringify(rules)) as Rules; r.arena!.tactics!.start = k; return { key: `policy:${k}`, kind: 'policy' as const, label: labels[k], rules: r }; });
}
/** 숫자로 고른 처방: 지금 세팅(baseRules)보다 나은 후보 가운데 으뜸 하나(같으면 앞에 온 후보) — 없으면 null(그때도 base 는 돌려준다). */
export function adviseBySim(baseRules: Rules, cands: readonly AdviceCand[], seed: number, n = ADVICE_SEEDS, minMargin = 0.1): { advice: Advice | null; base: AdviceScore } {
  const seeds = adviceSeeds(seed, n), base = scoreRules(baseRules, seeds);
  let best: Advice | null = null;
  for (const c of cands) {
    const got = scoreRules(c.rules, seeds);
    if (!betterScore(got, base, minMargin)) continue;
    if (!best || got.wins > best.got.wins || (got.wins === best.got.wins && got.margin > best.got.margin + 1e-9)) best = { key: c.key, kind: c.kind, label: c.label, base, got };
  }
  return { advice: best, base };
}

// 싸움 중 조언(2026-11-28 — 🔵 «단서 뒤에 할 일을 제안한다»): 리더의 말 끝에 붙는 «방침 바꾸기» 하나를 고른다. 순수(DOM·three 없음 — Node 시험 tests/arenaCoach.test.ts).
//   말로 짐작하지 않는다 — 지금 세계의 사본에서 방침만 바꿔 앞으로 실제로 돌려 보고, 그대로 두는 것보다 나은 것만 남긴다(arenaAdvice.ts 와 같은 잣대).
//   승 수와 남은 체력 차가 어느 것도 떨어지지 않고 뚜렷이 나아야 남는다. 판마다 난수와 «누르는 때»를 달리한다(진행 중인 판의 앞날을 미리 보지 않는다).
//   진행 중인 세계는 읽기만 한다. 계산은 조금씩(제너레이터) — 화면 층이 한 프레임에 정한 시간만큼 돌린다.
//   리더의 솜씨(arenaCoach.json): 낮으면 틀린 말이 아니라 «그다음으로 좋은 것»을, 더 늦게, 더 적게 말한다.
import coachJson from '../data/arenaCoach.json' with { type: 'json' };
import type { World } from '../sim/types.ts';
import { cloneWorld, step } from '../sim/world.ts';
import { createRng } from '../sim/rng.ts';
import { arenaKnights, tacticKeys } from '../sim/arena.ts';
import { secToTicks } from '../sim/time.ts';
import { betterScore, type AdviceScore } from './arenaAdvice.ts';
import { reasonFor, type Reason } from './arenaWhyNow.ts';
import textJson from '../data/arenaText.json' with { type: 'json' };
import type { ArenaText } from './arenaText.ts';

export type CoachCfg = typeof coachJson;
export const COACH_DATA: CoachCfg = coachJson;
export type CoachTier = CoachCfg['tiers'][number];
/** 나은 후보 하나: key = 방침 · base = 그대로 둘 때 · got = 바꿀 때(두 묶음 합) */
export type Option = { key: string; base: AdviceScore; got: AdviceScore };
/** 낼 제안 = 나은 후보 + 지금 판에서 댈 수 있는 까닭 */
export type Pick = Option & { why: Reason };
const OPPOSITE: Record<string, string> = { attack: 'defend', defend: 'attack' };

export function skillOf(leader: string, C: CoachCfg = COACH_DATA): number { return (C.leaders as Record<string, number>)[leader] ?? C.defaultSkill; }
export function tierOf(skill: number, C: CoachCfg = COACH_DATA): CoachTier { return C.tiers.find(t => skill >= t.min) ?? C.tiers[C.tiers.length - 1]; }
/** 지금 방침을 바꿀 수 있나(누를 수 있는 것만 제안한다): 판이 안 끝남 · 방침 켬 · 쉬는 시간 아님 · 조작 기사 판 아님 */
export function canSwitch(w: World): boolean { return !w.result && !w.pilot && !!w.rules.arena?.tactics?.enabled && w.tick >= w.arenaTacticCd[0]; }
function currentKey(w: World): string { return tacticKeys(w.rules.arena!)[w.arenaTactic[0]] ?? ''; }

/** 사본 한 판을 끝까지: press 틱 뒤에 key 로 바꾼다(key = null 이면 그대로). 조금씩 내놓는다. */
function* rollout(snap: World, salt: number, key: string | null, press: number, slice: number): Generator<number, { win: number; margin: number }> {
  const w = cloneWorld(snap); w.rng = createRng((snap.rng.state ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0);
  const at = w.tick + press; let n = 0, sent = key === null;
  while (!w.result) {
    const send = !sent && w.tick >= at; if (send) sent = true;
    const before = w.tick; step(w, send ? [{ type: 'teamTactic', tactic: key! }] : []);
    if (w.tick === before && !w.result) break;   // 틱이 안 가는 상태(아레나에는 없음)
    if (++n >= slice) { yield n; n = 0; }
  }
  if (n) yield n;
  const frac = (team: number) => { const ks = arenaKnights(w, team); return ks.length ? ks.reduce((s, u) => s + Math.max(0, u.hp) / w.rules.unitTypes[u.type].hp, 0) / ks.length : 0; };
  return { win: w.result?.outcome === 'win' ? 1 : 0, margin: frac(0) - frac(1) };
}
/** 한 묶음. mustWin = 이 승 수에 못 미칠 것이 뻔해지면 거기서 그만둔다(null) — 계산을 아낀다. */
function* batch(snap: World, key: string | null, from: number, C: CoachCfg, mustWin = 0): Generator<number, (AdviceScore & { worst: number }) | null> {
  let wins = 0, margin = 0, worst = Infinity;
  for (let i = 0; i < C.samples; i++) {
    if (wins + (C.samples - i) < mustWin) return null;
    const r = yield* rollout(snap, from + i, key, secToTicks(C.pressFromSec + C.pressStepSec * i, 0), C.ticksPerSlice);
    wins += r.win; margin += r.margin; worst = Math.min(worst, r.margin);
  }
  return { wins, margin: margin / C.samples, n: C.samples, worst };
}
const notWorse = (a: AdviceScore, b: AdviceScore): boolean => a.wins >= b.wins && a.margin >= b.margin - 1e-9;
/** 지금보다 나은 방침들(좋은 차례). 없으면 빈 목록. snap 은 읽기만. 그대로 둘 때보다 승 수와 남은 체력 차가 어느 것도 떨어지지 않고, 뚜렷이 나아야 남는다. */
export function* evaluate(snap: World, C: CoachCfg = COACH_DATA): Generator<number, Option[]> {
  const cur = currentKey(snap), keys = tacticKeys(snap.rules.arena!).filter(k => k !== cur);
  const base = (yield* batch(snap, null, 0, C))!, out: Option[] = [];
  for (const key of keys) { const got = yield* batch(snap, key, 0, C, base.wins); if (got && notWorse(got, base) && got.worst >= base.worst - C.worstSlack && betterScore(got, base, C.minMargin)) out.push({ key, base, got }); }
  return out.sort((a, b) => b.got.wins - a.got.wins || b.got.margin - a.got.margin);
}
/** 한 번에 끝까지(시험·도구용). */
export function evaluateNow(snap: World, C: CoachCfg = COACH_DATA): Option[] { const g = evaluate(snap, C); for (;;) { const s = g.next(); if (s.done) return s.value; } }
/** 솜씨에 따라 고르기: rank 번째(그만큼 없으면 있는 것 가운데 마지막) — 어느 것이든 «나은 것» 안에서만. */
export function pickBySkill<T extends Option>(list: readonly T[], tier: CoachTier): T | null { return list.length ? list[Math.min(tier.rank, list.length - 1)] : null; }

export class Coach {
  readonly tier: CoachTier;
  private C: CoachCfg;
  /** 이번 판에 낸 제안 수 */
  count = 0;
  private job: { gen: Generator<number, Option[]>; at: number; out: Option[] | null } | null = null;
  private due = -1; private nextAsk = 0; private missed = 0;
  /** 이번 판에서 따른(누른) 방침 */
  private followed = new Set<string>();
  private text: ArenaText;
  constructor(skill: number, C: CoachCfg = COACH_DATA, text: ArenaText = textJson as unknown as ArenaText) { this.text = text; this.C = C; this.tier = tierOf(skill, C); }
  begin(): void { this.count = 0; this.job = null; this.due = -1; this.nextAsk = 0; this.missed = 0; this.followed.clear(); }
  /** 생각 중(리더의 말을 지우지 않고 잠깐 기다린다) */
  get thinking(): boolean { return !!this.job; }
  /** 리더가 단서를 말했다 — 제안할 여지가 있으면 솜씨만큼 뒤에 돌려 보기 시작. */
  clue(w: World): void {
    if (this.job || this.due >= 0 || this.count >= this.tier.perBattle || w.tick < this.nextAsk || !canSwitch(w)) return;
    if (this.missed < this.tier.miss) { this.missed++; this.nextAsk = w.tick + secToTicks(this.C.retrySec); return; }   // 솜씨가 낮으면 처음 단서는 놓친다
    this.due = w.tick + secToTicks(this.tier.lagSec, 0);
  }
  /** more() 가 참인 동안 조금씩 계산 → 제안이 나온 순간에만 돌려준다. w 는 읽기만. */
  work(w: World, more: () => boolean): Pick | null {
    if (this.due >= 0 && w.tick >= this.due) {
      this.due = -1;
      if (canSwitch(w)) this.job = { gen: evaluate(cloneWorld(w), this.C), at: w.tick, out: null };
    }
    const j = this.job; if (!j) return null;
    if (w.result || w.tick - j.at > secToTicks(this.C.staleSec)) { this.job = null; return null; }   // 낡은 판단은 버린다
    while (!j.out && more()) { const s = j.gen.next(); if (s.done) j.out = s.value; }
    if (!j.out) return null;
    this.job = null; this.nextAsk = w.tick + secToTicks(this.C.retrySec);
    const pick = canSwitch(w) ? pickBySkill(this.eligible(w, j.out), this.tier) : null;
    if (!pick) return null;
    this.count++; this.nextAsk = w.tick + secToTicks(this.C.gapSec); return pick;
  }
  /** 제안을 눌러 따랐다 */
  accept(key: string): void { this.followed.add(key); }
  /** 나은 것들 가운데 지금 낼 수 있는 것: 사실로 댈 까닭이 있고, 따른 방침의 정반대라면 이득이 훨씬 클 때만. */
  eligible(w: World, list: readonly Option[]): Pick[] {
    const cur = currentKey(w);
    return list.flatMap(o => {
      if (o.key === cur) return [];
      if (this.followed.has(OPPOSITE[o.key] ?? '') && o.got.margin - o.base.margin < this.C.reverseMargin) return [];
      const why = reasonFor(w, o.key, this.C.why, this.text); return why ? [{ ...o, why }] : [];
    });
  }
  /** «✕»로 닫음: 벌은 없다 — 낸 것으로는 세고(count 는 낼 때 올랐다), 닫은 때부터 다시 틈(gapSec)을 둔다. */
  dismiss(w: World): void { this.job = null; this.due = -1; this.nextAsk = w.tick + secToTicks(this.C.gapSec); }
  /** 떠 있는 제안이 아직 누를 만한가 */
  valid(w: World, key: string, since: number): boolean { return canSwitch(w) && currentKey(w) !== key && w.tick - since < secToTicks(this.C.showSec); }
}

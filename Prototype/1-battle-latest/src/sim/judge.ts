// 판단 6단계 + 호응 판정 — 명세 기준 구현(순수 함수 · 2026-11-16 밤샘 시험판).
// 정본(읽기만): Epos/Docs/20_시스템/판단-6단계-명세-한장.md(함수 7 · 점수식 · 난수 규칙 · 시험 20) · 호응-연계-판정-명세-한장.md(C1 · C2 · 시험 15).
// 이 파일은 명세의 «부작용 없는 함수»를 말 그대로 옮긴 것이다 — 입력 = 명세 ④의 state·rules 꼴(평평한 자료), 출력 = 새 값(입력을 고치지 않음).
// 유니티로 옮길 때 이 파일 하나를 보면 된다(★ 옮기는 것은 규칙). 아레나 시뮬(systems/*)은 같은 뜻을 v0 세계 위에서 돌린다 — 둘이 같은 답을 내는지는 tests/specJudge.test.ts 끝 «대조»가 본다.
// 지킬 것(명세 ② 부작용 없음 조건 1~6): 입력 불변 · 시계·전역 없음 · 난수는 resolve 하나만(인자 rng) · 순회 id 오름차순 · 이벤트는 돌려주는 목록에만 · 표현 스위치 입력 없음.
// 눈금: 능력치 1~20 🔵(제제 2026-11-16) — 아낌 식의 «판단력/100» 을 «판단력/20» 으로 읽는다. 사기·자신감·긴장은 쓰지 않는다 🔵.
import { next, type Rng } from './rng.ts';
import { secToTicks } from './time.ts';
import { MENTAL_FULL, TENACITY_MID, boldPenalty, retreatMul, retreatThreshold, riskOf } from './mental.ts';

export type JAxis = 'dist' | 'hpLack' | 'keep' | 'cluster' | 'depth' | 'allyThreat' | 'strength' | 'fleeing' | 'ranged' | 'affinity';
export const J_AXES: readonly JAxis[] = ['dist', 'hpLack', 'keep', 'cluster', 'depth', 'allyThreat', 'strength', 'fleeing', 'ranged', 'affinity'];
export type JW = Partial<Record<JAxis, number>>;
export type Vec = [number, number];

export type JUlt = { id: string; cdSec: number; readySec: number; range: number; manaCost?: number };
export type JActive = { id: string; cdSec: number; range: number; manaCost?: number };
export type JKnight = {
  id: number; team: 0 | 1; key?: string; branch?: string; disposition: string; mission?: string | null;
  /** 판단력 + 정신 능력치 셋(2026-11-26 · 둘째 판 2026-11-28): boldness 대담성(없으면 20) · activity 활동력(사격 자리 — 이 구현엔 자리 고르기가 없어 안 읽음) · tenacity 승부욕(없으면 10 = 옛 판) */
  stats: { judgment: number; boldness?: number; activity?: number; tenacity?: number };
  hp: number; hpMax: number; mana?: number; pos: Vec; anchor: Vec;
  meleeRange: number; attackRange: number; radius: number; ranged: boolean;
  active?: JActive | null; ult?: JUlt | null;
  targetId: number; lastReason: string | null; lastAction?: string | null; decideAt: number;
  retreatCdUntil: number; retreating?: boolean; groggy?: boolean; busy?: boolean; guardOf?: number; fatigueTemp?: number;
};
export type JState = { tick: number; timeLeftFrac: number; field: { halfW: number; halfD: number }; policy: [string, string]; knights: JKnight[]; rngDraws: number };

export type JDisp = {
  wMul?: JW; wAdd?: JW; move?: 'guard' | 'rear' | 'hold' | 'chase';
  anchorRadius?: number; engageRadius?: number; threatRadius?: number;
  retreatHp?: number; noRetreat?: boolean;
  /** 3단계 성향 가산(chase 후보에만): chase = 늘 · chaseFleeing = 표적이 물러서는 중일 때 */
  trait?: { chase?: number; chaseFleeing?: number };
  ult?: 'now' | 'cluster' | 'save'; ultMin?: number; ultWaitSec?: number; saveHp?: number; saveTimeFrac?: number;
};
export type JMission = { leash?: number | null; chase?: boolean; wAdd?: JW };
export type JPolicy = { w?: JW; leashAdd?: number; retreatHpAdd?: number };
export type JUltDef = { kind: 'strike' | 'protect'; radius: number; endRadius?: number; path?: boolean; dmg: number; postureDmg: number; knockback: number; shield?: number };
export type JBond = { id: string; a: string; b: string; on: boolean; near?: number; special?: { id: string; from: string; action: 'follow' | 'widen'; axis?: 'person' | 'tech' } };
export type JCombo = { enabled: boolean; near: number; followMul: number; widenMul: number; enemy: boolean; maxResponders?: number; ultKinds?: Record<string, 'strike' | 'protect'> };
export type JRules = {
  decisionSec: number; margin: number;
  axes: { base: JW; clusterRadius: number; clusterMax: number; depthMinSpan: number; weakRangedMul: number };
  retreat: { triggerDist: number; baseHp: number; score: number };
  counter: { slack: number };
  skill: { saveSec: number; reserveK: number; activeValue: number; ultValue: number };
  kindOrder: JKind[];
  dispositions: Record<string, JDisp>;
  missions?: Record<string, JMission>;
  policies?: Record<string, JPolicy>;
  affinity?: { enabled: boolean; w: number; adv: number; dis: number; neutral: number; beats: Record<string, string> };
  combo?: JCombo; bonds?: JBond[]; ults?: Record<string, JUltDef>;
  /** 정신 능력치 계수(2026-11-26 · ⚑ 명세 값 · 없음 = 깎음 0): bold = 대담성 위험 깎음 */
  bold?: { K: number; crowdMax: number };
};

export type JKind = 'retreat' | 'ult' | 'active' | 'attack' | 'chase' | 'stay';
export type PEnemy = { id: number; d: number; dAnchor: number; dWeak: number; engaged: boolean; around: number; risk: number; inActiveRange: boolean; inUltRange: boolean; ultAimCount: number; hpRatio: number; fleeing: boolean; x: Record<JAxis, number> };
export type Percept = { selfId: number; hpRatio: number; threat: boolean; weakAllyId: number; hasFrontAlly: boolean; counts: { ally: number; enemy: number }; timeLeftFrac: number; tick: number; enemies: PEnemy[] };
export type Candidate = { kind: JKind; targets?: number[]; form?: 'hold' | 'guard' | 'rear'; skillId?: string; forced?: string | null; zone?: number[] };
export type Ranked = { kind: JKind; targetId: number; gate: number; base: number; trait: number; instr: number; score: number; reason: string; skillId?: string; form?: string };
export type Decision = { knightId: number; action: JKind | 'none'; targetId: number; skillId: string | null; reason: string | null; score: number; trace: { ranked: Ranked[]; hold: string | null } };
export type Strike = { src: number; kind: 'basic' | 'active' | 'ult' | 'combo'; skillId?: string; by?: number; targets: number[]; dmg: number; postureDmg?: number; knockback?: number; radius?: number };
export type Outcome = { src: number; dst: number; kind: Strike['kind']; by?: number; result: 'hit'; dmg: number; roll: [number, number]; down: boolean };
export type JEvent = { key: string; tick: number; src: number; dst?: number; pos?: Vec; [k: string]: unknown };
/** 이벤트 키 목록(명세 «표현 계층으로 나가는 것» + 호응 combo). 이 밖의 키는 내지 않는다(시험 20 · 호응 15). */
export const EVENT_KEYS: readonly string[] = ['intent', 'retreatStart', 'retreatEnd', 'guard', 'activeCast', 'ultCast', 'hit', 'down', 'end', 'combo'];

const dist = (a: Vec, b: Vec) => Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]));
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const byId = (a: { id: number }, b: { id: number }) => a.id - b.id;
const sorted = (ks: readonly JKnight[]) => [...ks].sort(byId);
const alive = (k: JKnight) => k.hp > 0;

/** 1단계 지각(명세 ③ 1-1~1-7). given = «1단계 출력값으로 준다»(시험이 축 값을 직접 줄 때 — 명세 ⑤ 공통). 난수 0번. */
export function perceive(state: JState, knightId: number, rules: JRules, given: Record<number, Partial<Record<JAxis, number>> & { ultAimCount?: number; around?: number }> = {}): Percept {
  const ks = sorted(state.knights), me = ks.find(k => k.id === knightId)!;
  const foes = ks.filter(k => k.team !== me.team && alive(k)), allies = ks.filter(k => k.team === me.team && alive(k));
  const R = Math.sqrt(4 * state.field.halfW * state.field.halfW + 4 * state.field.halfD * state.field.halfD);
  // 약한 아군(1-5): hp 비율 × (원거리면 weakRangedMul) 최소 · 자기 제외 · 동점 id
  let weak: JKnight | null = null, wk = Infinity;
  for (const a of allies) { if (a.id === me.id) continue; const v = (a.hp / a.hpMax) * (a.ranged ? rules.axes.weakRangedMul : 1); if (v < wk) { wk = v; weak = a; } }
  let minX = Infinity, maxX = -Infinity, maxStr = 0;
  for (const e of foes) { if (e.pos[0] < minX) minX = e.pos[0]; if (e.pos[0] > maxX) maxX = e.pos[0]; if (e.hpMax > maxStr) maxStr = e.hpMax; }
  const span = Math.max(maxX - minX, rules.axes.depthMinSpan), F = rules.affinity;
  const enemies: PEnemy[] = foes.map(e => {
    const d = dist(me.pos, e.pos);
    const reach = Math.max(me.ranged ? 0 : me.meleeRange, e.ranged ? 0 : e.meleeRange) + me.radius + e.radius + rules.counter.slack;
    const engaged = d <= reach;
    let n = 0; for (const o of foes) if (dist(o.pos, e.pos) <= rules.axes.clusterRadius) n++;
    let aff = 0;
    if (F?.enabled) { const close = me.ranged ? d <= me.attackRange : engaged; aff = !close || !me.branch || !e.branch ? F.neutral : F.beats[me.branch] === e.branch ? F.adv : F.beats[e.branch] === me.branch ? F.dis : F.neutral; }
    const x: Record<JAxis, number> = {
      dist: clamp01(1 - d / R), hpLack: clamp01(1 - e.hp / e.hpMax), keep: e.id === me.targetId ? 1 : 0,
      cluster: clamp01(n / rules.axes.clusterMax), depth: clamp01(me.team === 0 ? (e.pos[0] - minX) / span : (maxX - e.pos[0]) / span),
      allyThreat: weak ? clamp01(1 - dist(e.pos, weak.pos) / R) : 0, strength: maxStr > 0 ? clamp01(e.hpMax / maxStr) : 0,
      fleeing: e.retreating ? 1 : 0, ranged: e.ranged && d <= me.attackRange ? 1 : 0, affinity: aff,
      ...Object.fromEntries(Object.entries(given[e.id] ?? {}).filter(([k]) => k !== 'ultAimCount' && k !== 'around')),
    };
    const around = given[e.id]?.around ?? n;   // 대담성(2026-11-26): 둘레 적 수(자기 포함 — cluster 를 셀 때 센 n) → 위험 0~1
    return { id: e.id, d, dAnchor: dist(me.anchor, e.pos), dWeak: weak ? dist(weak.pos, e.pos) : Infinity, engaged, around, risk: rules.bold ? riskOf(around, rules.bold) : 0,
      inActiveRange: !!me.active && d <= me.active.range, inUltRange: !!me.ult && d <= me.ult.range, ultAimCount: given[e.id]?.ultAimCount ?? 1,
      hpRatio: e.hp / e.hpMax, fleeing: !!e.retreating, x };
  });
  const threat = enemies.some(e => e.d <= rules.retreat.triggerDist || e.engaged);
  const hasFrontAlly = allies.some(a => a.id !== me.id && !a.retreating);
  return { selfId: me.id, hpRatio: me.hp / me.hpMax, threat, weakAllyId: weak ? weak.id : -1, hasFrontAlly, counts: { ally: allies.length, enemy: foes.length }, timeLeftFrac: state.timeLeftFrac, tick: state.tick, enemies };
}

/** 2단계 후보 생성(명세 ③ 2-1~2-9). policy = 그 팀 방침. 난수 0번. */
export function generate(p: Percept, k: JKnight, rules: JRules, policy: JPolicy = {}): Candidate[] {
  if (!alive(k)) return [];
  const D = rules.dispositions[k.disposition] ?? {}, M = k.mission ? rules.missions?.[k.mission] ?? null : null, add = policy.leashAdd ?? 0, out: Candidate[] = [];
  // 후퇴(2-6): 문턱 > 0 · hp 비율 < 문턱 · 위협 · 물러섬 쿨 끝. 후퇴 거부 = 문턱 0(방침 가산도 무시)
  // 승부욕(둘째 판 2026-11-28 — 정신 능력치 명세 3′-1 retreatMul): 기본 문턱에만 m = (20 − 승부욕)/10 · 성향 가산은 남김 · 승부욕 10(없음) = 옛 식 그대로
  const tn = k.stats.tenacity ?? TENACITY_MID;
  const thr = tn !== TENACITY_MID ? retreatThreshold(rules.retreat.baseHp, D.retreatHp, policy.retreatHpAdd ?? 0, !!D.noRetreat, retreatMul(tn)) : D.noRetreat ? 0 : (D.retreatHp ?? rules.retreat.baseHp) + (policy.retreatHpAdd ?? 0);
  if (thr > 0 && p.hpRatio < thr && p.threat && p.tick >= k.retreatCdUntil) out.push({ kind: 'retreat' });
  // 구역(2-3): 성향 구역 그리고 임무 구역 · 맞붙은 적은 구역 밖이어도 공격 폭(2-4 — 보호 우선 갈래는 v0대로 반격 없음)
  const es = p.enemies, rng = k.ranged ? k.attackRange : 0;
  let inZone: (e: PEnemy) => boolean = () => true, dispZone = false, counter = true, form: 'hold' | 'guard' | 'rear' = 'hold', forced: string | null = null, guardEmpty = false;
  if (D.move === 'hold') { dispZone = true; form = 'hold'; inZone = e => e.dAnchor <= Math.max(0, (D.anchorRadius ?? 0) + add) + rng; }
  else if (D.move === 'rear' && !k.ranged) { dispZone = true; form = 'rear'; inZone = e => e.d <= Math.max(0, (D.engageRadius ?? 0) + add); if (!es.some(inZone) && !es.some(e => e.engaged) && !p.hasFrontAlly) { dispZone = false; inZone = () => true; } }
  else if (D.move === 'guard' && p.weakAllyId >= 0) { dispZone = true; form = 'guard'; counter = false; forced = 'protect'; inZone = e => e.dWeak <= Math.max(0, (D.threatRadius ?? 0) + add); guardEmpty = !es.some(inZone); }
  const mz = M && typeof M.leash === 'number' ? (e: PEnemy) => e.dAnchor <= Math.max(0, (M.leash as number) + add) + rng : null;
  const zoneOk = (e: PEnemy) => inZone(e) && (!mz || mz(e));
  const atk = es.filter(e => zoneOk(e) || (counter && e.engaged)).map(e => e.id);
  if (atk.length) out.push({ kind: 'attack', targets: atk, forced, zone: es.filter(zoneOk).map(e => e.id) });
  // 추격(2-5): 구역 밖의 적 · 임무가 chase:true 이고 성향 구역이 없을 때만(성향 가산으로 만들지 않는다 🔵 ⑧-2)
  if (mz && M!.chase === true && !dispZone) { const ch = es.filter(e => !mz(e) && !atk.includes(e.id)).map(e => e.id); if (ch.length) out.push({ kind: 'chase', targets: ch }); }
  out.push({ kind: 'stay', form: guardEmpty ? 'guard' : form });
  // 스킬(2-8): 쿨 0 · 쓸 수 없는 상태 아님(그로기·물러섬·예고 중 = busy)
  const can = !k.groggy && !k.retreating && !k.busy;
  if (can && k.active && k.active.cdSec <= 0 && (k.mana ?? 0) >= (k.active.manaCost ?? 0)) out.push({ kind: 'active', skillId: k.active.id });
  if (can && k.ult && k.ult.cdSec <= 0 && (k.mana ?? 0) >= (k.ult.manaCost ?? 0)) out.push({ kind: 'ult', skillId: k.ult.id });
  return out;
}

/** 축 가중치(3-5): max(0, 기본 × 성향 곱 + 성향 더함 + 임무 더함 + 방침 더함) × 외침 곱(지금 1). 상성 축은 기본에 affinity.w 를 더한 것. */
export function weights(k: JKnight, rules: JRules, policy: JPolicy = {}): Record<JAxis, number> {
  const D = rules.dispositions[k.disposition] ?? {}, M = k.mission ? rules.missions?.[k.mission] ?? null : null, aff = rules.affinity?.enabled ? rules.affinity.w : 0, out = {} as Record<JAxis, number>;
  for (const a of J_AXES) { const v = ((rules.axes.base[a] ?? 0) + (a === 'affinity' ? aff : 0)) * (D.wMul?.[a] ?? 1) + (D.wAdd?.[a] ?? 0) + (M?.wAdd?.[a] ?? 0) + (policy.w?.[a] ?? 0); out[a] = v > 0 ? v : 0; }
  return out;
}
const AXIS_REASON: Record<JAxis, string> = { dist: 'nearest', keep: 'nearest', hpLack: 'weakest', cluster: 'cluster', depth: 'backline', allyThreat: 'protect', strength: 'duel', fleeing: 'fleeing', ranged: 'ranged', affinity: 'affinity' };
const r2 = (v: number) => Math.round(v * 100) / 100;

/** 3단계 선택 점수(명세 ③ 3-1~3-8): (행동 × 표적) 쌍을 점수 내림차순으로 · 히스테리시스(더함) · 스킬은 공격·추격 1순위 표적과만. 난수 0번(3-9 🔵). */
export function score(cands: readonly Candidate[], p: Percept, k: JKnight, rules: JRules, policy: JPolicy = {}): Ranked[] {
  const wt = weights(k, rules, policy), D = rules.dispositions[k.disposition] ?? {}, eOf = (id: number) => p.enemies.find(e => e.id === id)!;
  const axisScore = (e: PEnemy) => { let num = 0, den = 0; for (const a of J_AXES) if (wt[a] > 0) { num += wt[a] * e.x[a]; den += wt[a]; } return den > 0 ? 100 * num / den : 0; };
  const pool = cands.filter(c => c.kind === 'attack' || c.kind === 'chase').flatMap(c => c.targets!.map(eOf));
  let near: PEnemy | null = null; for (const e of pool) if (!near || e.x.dist > near.x.dist || (e.x.dist === near.x.dist && e.id < near.id)) near = e;
  const reasonOf = (e: PEnemy) => { if (e === near) return 'nearest'; let best: JAxis | null = null, bv = 0; for (const a of J_AXES) { if (a === 'keep' || a === 'dist') continue; const v = wt[a] * (e.x[a] - near!.x[a]); if (v > bv) { bv = v; best = a; } } return best ? AXIS_REASON[best] : 'nearest'; };
  const pairs: Ranked[] = [];
  for (const c of cands) {
    if (c.kind === 'attack' || c.kind === 'chase') for (const id of c.targets!) {
      // 대담성(2026-11-26 — 정신 능력치 명세 1-1): 맞붙지 않은 표적이면 «위험 깎음»을 가중합 밖에서 뺀다(0 아래는 0) · 성향 가산(trait)은 그 뒤에 더한다
      const e = eOf(id), bd = k.stats.boldness ?? MENTAL_FULL, raw = axisScore(e), base = rules.bold && bd < MENTAL_FULL && !e.engaged ? Math.max(0, raw - boldPenalty(e.risk, bd, rules.bold)) : raw, trait = c.kind === 'chase' ? (D.trait?.chase ?? 0) + (e.fleeing ? D.trait?.chaseFleeing ?? 0 : 0) : 0;
      let reason = c.forced ?? reasonOf(e);
      if (c.kind === 'attack' && c.zone && !c.zone.includes(id)) reason = 'counter';
      if (id === k.targetId && k.lastReason && Object.values(AXIS_REASON).includes(k.lastReason) && !c.forced && reason !== 'counter') reason = k.lastReason;
      pairs.push({ kind: c.kind, targetId: id, gate: 1, base, trait, instr: 0, score: base + trait, reason });
    }
  }
  // 히스테리시스(3-6): 지금 표적이 후보에 남아 있으면 «새 점수 > 지금 + margin» 일 때만 바꾼다 → 1순위 표적 쌍 고르기
  const ord = (a: Ranked, b: Ranked) => b.score - a.score || rules.kindOrder.indexOf(a.kind) - rules.kindOrder.indexOf(b.kind) || a.targetId - b.targetId;
  pairs.sort(ord);
  const cur = pairs.find(q => q.targetId === k.targetId) ?? null;
  let top = pairs[0] ?? null;
  if (top && cur && top !== cur && top.score <= cur.score + rules.margin) top = cur;
  const out: Ranked[] = [...pairs];
  for (const c of cands) {
    if (c.kind === 'retreat') out.push({ kind: 'retreat', targetId: -1, gate: 1, base: rules.retreat.score, trait: 0, instr: 0, score: rules.retreat.score, reason: 'retreat' });
    else if (c.kind === 'stay') out.push({ kind: 'stay', targetId: -1, gate: 1, base: 0, trait: 0, instr: 0, score: 0, reason: c.form === 'guard' ? 'guard' : 'hold', form: c.form });
    else if ((c.kind === 'active' || c.kind === 'ult') && top) {
      // 3-7: 1순위 표적 하나와만 · 게이트 = 사거리 안 · 표적 생존
      const e = eOf(top.targetId), inRange = c.kind === 'active' ? e.inActiveRange : e.inUltRange; if (!inRange) continue;
      const v = c.kind === 'active' ? rules.skill.activeValue : rules.skill.ultValue;
      out.push({ kind: c.kind, targetId: top.targetId, gate: 1, base: top.base + v, trait: 0, instr: 0, score: top.base + v, reason: top.reason, skillId: c.skillId });
    }
  }
  out.sort(ord);
  // 1순위 표적 쌍이 히스테리시스로 남았으면 그 쌍을 다른 표적 쌍보다 앞에 둔다(다른 종류 차례는 그대로)
  if (top && pairs[0] && top !== pairs[0]) { const i = out.indexOf(top), j = out.indexOf(pairs[0]); if (i > j) { out.splice(i, 1); out.splice(j, 0, top); } }
  return out.map(q => ({ ...q, base: r2(q.base), score: r2(q.score) }));
}

/** 4단계 보류/발동(명세 ③ 4-1~4-7). 보류는 이벤트를 내지 않는다 — trace.hold 에만(4-7 🔵). 난수 0번. */
export function holdOrFire(ranked: readonly Ranked[], p: Percept, k: JKnight, rules: JRules): Decision {
  const D = rules.dispositions[k.disposition] ?? {}, holdBase = ranked.find(q => q.kind !== 'active' && q.kind !== 'ult');
  let hold: string | null = null;
  for (const q of ranked) {
    if (q.kind === 'active') {
      const reserve = !!k.ult && k.ult.cdSec <= rules.skill.saveSec;
      const pen = reserve ? 1 - rules.skill.reserveK * k.stats.judgment / 20 : 1;   // 🔵 눈금 1~20
      if (q.score * pen > (holdBase?.score ?? -Infinity)) return dec(k, q, ranked, hold);
      hold = hold ?? 'reserve'; continue;
    }
    if (q.kind === 'ult') {
      const pol = D.ult ?? 'now', e = p.enemies.find(x => x.id === q.targetId)!;
      if (pol === 'cluster' && !(e.ultAimCount >= (D.ultMin ?? 1) || (k.ult?.readySec ?? 0) >= (D.ultWaitSec ?? 0))) { hold = hold ?? 'cluster'; continue; }
      if (pol === 'save' && !(e.hpRatio <= (D.saveHp ?? 0) || p.counts.ally < p.counts.enemy || p.timeLeftFrac <= (D.saveTimeFrac ?? 0))) { hold = hold ?? 'save'; continue; }
      return dec(k, q, ranked, hold);
    }
    return dec(k, q, ranked, hold);
  }
  return { knightId: k.id, action: 'none', targetId: -1, skillId: null, reason: null, score: 0, trace: { ranked: [...ranked], hold } };
}
function dec(k: JKnight, q: Ranked, ranked: readonly Ranked[], hold: string | null): Decision {
  return { knightId: k.id, action: q.kind, targetId: q.targetId, skillId: q.skillId ?? null, reason: q.reason, score: q.score, trace: { ranked: [...ranked], hold } };
}

const KIND_ORDER: Record<Strike['kind'], number> = { ult: 0, combo: 1, active: 2, basic: 3 };
/** 5단계 실행 성공 판정(명세 ③ 5-1~5-4 · 난수 규칙 1~5): 타격 1쌍마다 정확히 2번(① 성패 ② 품질) · 순서 = 공격자 id → 궁극기·호응(시전자 id)·액티브·기본 → 표적 id.
 *  수식은 자리만 — v0 처럼 굴림 없는 단순 피해(타격 값 그대로). 같은 틱 타격은 동시(틱 시작 때 살아 있던 표적이면 판정 · 쓰러짐은 한 번만). 성향은 입력에 없다(5-1 🔵). */
export function resolve(strikes: readonly Strike[], state: JState, _rules: JRules, rng: Rng): { outcomes: Outcome[]; draws: number } {
  const hp = new Map(state.knights.map(k => [k.id, k.hp])), aliveAtStart = new Set(state.knights.filter(alive).map(k => k.id));
  const list = [...strikes].sort((a, b) => a.src - b.src || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.by ?? 0) - (b.by ?? 0));
  const outcomes: Outcome[] = []; let draws = 0;
  for (const s of list) for (const dst of [...s.targets].sort((a, b) => a - b)) {
    if (!aliveAtStart.has(dst)) continue;
    const r1 = next(rng), r2v = next(rng); draws += 2;
    const before = hp.get(dst)!, after = before - s.dmg; hp.set(dst, after);
    outcomes.push({ src: s.src, dst, kind: s.kind, ...(s.by !== undefined ? { by: s.by } : {}), result: 'hit', dmg: s.dmg, roll: [r1, r2v], down: before > 0 && after <= 0 });
  }
  return { outcomes, draws };
}

/** 6단계 결과 피드백(명세 ③ 6-1~6-4): 다음 판단 캐시 · hp · 이벤트(intent 는 바뀔 때만). 사기·신뢰·숙련은 비워 둔다 🔵. 난수 0번. */
export function feedback(state: JState, decisions: readonly Decision[], outcomes: readonly Outcome[], rules: JRules): { patch: Record<number, Partial<JKnight>>; events: JEvent[] } {
  const patch: Record<number, Partial<JKnight>> = {}, events: JEvent[] = [], ks = new Map(state.knights.map(k => [k.id, k])), period = secToTicks(rules.decisionSec, 1);
  for (const d of [...decisions].sort((a, b) => a.knightId - b.knightId)) {
    const k = ks.get(d.knightId)!;
    patch[k.id] = { ...(patch[k.id] ?? {}), decideAt: state.tick + period };
    if (d.action === 'none') continue;
    const changed = d.action !== (k.lastAction ?? null) || d.targetId !== k.targetId || d.reason !== k.lastReason;
    Object.assign(patch[k.id], { targetId: d.targetId, lastReason: d.reason, lastAction: d.action });
    if (d.action === 'retreat' && k.lastAction !== 'retreat') events.push({ key: 'retreatStart', tick: state.tick, src: k.id, pos: k.pos });
    if (d.action === 'ult') events.push({ key: 'ultCast', tick: state.tick, src: k.id, dst: d.targetId });
    if (d.action === 'active') events.push({ key: 'activeCast', tick: state.tick, src: k.id, dst: d.targetId });
    if (changed) events.push({ key: 'intent', tick: state.tick, src: k.id, dst: d.targetId, pos: k.pos, reason: d.reason });
  }
  const hp = new Map(state.knights.map(k => [k.id, k.hp]));
  for (const o of outcomes) {
    hp.set(o.dst, hp.get(o.dst)! - o.dmg);
    events.push({ key: 'hit', tick: state.tick, src: o.src, dst: o.dst, kind: o.kind, result: o.result, dmg: o.dmg });
    if (o.down) events.push({ key: 'down', tick: state.tick, src: o.src, dst: o.dst });
  }
  for (const [id, v] of hp) if (v !== ks.get(id)!.hp) patch[id] = { ...(patch[id] ?? {}), hp: v };
  return { patch, events };
}

/** 판단 차례인가(㉮): tick ≥ decideAt 이거나 지금 표적이 HP 0 · 그로기·예고 중이면 미룸. */
export function due(state: JState, k: JKnight): boolean {
  if (!alive(k) || k.groggy || k.busy) return false;
  const t = state.knights.find(o => o.id === k.targetId);
  return state.tick >= k.decideAt || (!!t && !alive(t));
}

export type Fire = { casterId: number; ultId: string; aim: Vec; tick: number };
/** 묶는 함수 한 틱(명세 ② ㉮~㉱ · 호응 ㉱-1~4): 판단 차례인 기사만 1→4 · 틱 시작 state 만 읽음 → 발동(fires)마다 C1 → C2 → 5단계 → 6단계 → nextState. */
export function stepJudgment(state: JState, rules: JRules, rng: Rng, input: { strikes?: Strike[]; fires?: Fire[]; given?: Record<number, Record<number, Partial<Record<JAxis, number>> & { ultAimCount?: number }>> } = {}):
  { nextState: JState; decisions: Decision[]; outcomes: Outcome[]; events: JEvent[] } {
  const decisions: Decision[] = [];
  for (const k of sorted(state.knights)) {
    if (!alive(k)) { decisions.push({ knightId: k.id, action: 'none', targetId: -1, skillId: null, reason: null, score: 0, trace: { ranked: [], hold: null } }); continue; }
    if (!due(state, k)) continue;
    const pol = rules.policies?.[state.policy[k.team]] ?? {}, p = perceive(state, k.id, rules, input.given?.[k.id]);
    decisions.push(holdOrFire(score(generate(p, k, rules, pol), p, k, rules, pol), p, k, rules));
  }
  // ㉱ 착탄: 호응(C1 → C2)은 시전자 id 오름차순 · 틱 시작 state 만 읽음
  let strikes = [...(input.strikes ?? [])]; const comboEvents: JEvent[] = [];
  for (const f of [...(input.fires ?? [])].sort((a, b) => a.casterId - b.casterId)) {
    const picks = comboResponders(f, state, rules), r = comboApply(f, picks, state, rules);
    strikes = strikes.filter(s => !(s.src === f.casterId && s.kind === 'ult')); strikes.push(r.ultStrike, ...r.strikes); comboEvents.push(...r.events);
  }
  const { outcomes, draws } = resolve(strikes, state, rules, rng);
  const fb = feedback(state, decisions, outcomes, rules);
  const knights = state.knights.map(k => ({ ...k, ...(fb.patch[k.id] ?? {}) }));
  // 이벤트는 틱 끝에 한꺼번에(조건 5): 판단(의도·시전) → 호응(order 순) → 타격·쓰러짐
  const isHit = (e: JEvent) => e.key === 'hit' || e.key === 'down';
  return { nextState: { ...state, tick: state.tick + 1, knights, rngDraws: state.rngDraws + draws }, decisions, outcomes, events: [...fb.events.filter(e => !isHit(e)), ...comboEvents, ...fb.events.filter(isHit)] };
}

// ── 호응(호응-연계-판정-명세 C1 · C2) ──
export type Pick = { knightId: number; bondId: string; special: string; action: 'follow' | 'widen'; dist: number; order: number };
/** 관계 1건(순서 무관 — 인물 키). */
export function bondOf(rules: JRules, a: string, b: string): JBond | null { for (const x of rules.bonds ?? []) if ((x.a === a && x.b === b) || (x.a === b && x.b === a)) return x; return null; }
export function ultKindOf(rules: JRules, ultId: string): 'strike' | 'protect' { return rules.combo?.ultKinds?.[ultId] ?? rules.ults?.[ultId]?.kind ?? 'strike'; }
export function responseOf(bond: JBond, casterKey: string, kind: 'strike' | 'protect'): { special: string; action: 'follow' | 'widen' } {
  return bond.special && bond.special.from === casterKey ? { special: bond.special.id, action: bond.special.action } : { special: '', action: kind === 'protect' ? 'widen' : 'follow' };
}
/** C1 누가 호응하나(③ 1~3): 같은 편 · 관계 켜짐 · 살아 있고 그로기 아님(물러섬·예고 중은 막지 않음 🔵 2026-11-16) · near 안(같으면 들어감) · 순서 = 특화 → 거리 → id · 상한. 적은 호응 안 함 🔵. 난수 0번. */
export function comboResponders(fire: Fire, state: JState, rules: JRules): Pick[] {
  const C = rules.combo; if (!C?.enabled) return [];
  const ks = sorted(state.knights), A = ks.find(k => k.id === fire.casterId)!; if (!A || (!C.enemy && A.team !== 0)) return [];
  const kind = ultKindOf(rules, fire.ultId), out: Omit<Pick, 'order'>[] = [];
  for (const b of ks) {
    if (b.id === A.id || b.team !== A.team || !alive(b) || b.groggy) continue;
    const bond = bondOf(rules, A.key ?? '', b.key ?? ''); if (!bond || !bond.on) continue;
    const near = bond.near ?? C.near, dx = b.pos[0] - A.pos[0], dz = b.pos[1] - A.pos[1], d2 = dx * dx + dz * dz; if (d2 > near * near) continue;
    out.push({ knightId: b.id, bondId: bond.id, ...responseOf(bond, A.key ?? '', kind), dist: Math.sqrt(d2) });
  }
  out.sort((p, q) => (p.special ? 0 : 1) - (q.special ? 0 : 1) || p.dist - q.dist || p.knightId - q.knightId);
  return out.slice(0, Math.max(0, Math.floor(C.maxResponders ?? out.length))).map((p, i) => ({ ...p, order: i }));
}
/** 범위 표적(③ 2-7): 틱 시작 HP > 0 인 상대 팀 · 중심 거리 ≤ 반경 · id 오름차순. path = A → 조준점 선분 둘레(관통 돌진). */
function gather(state: JState, team: number, aim: Vec, radius: number, from?: Vec): number[] {
  return sorted(state.knights).filter(k => k.team !== team && alive(k) && (from ? segDist(k.pos, from, aim) : dist(k.pos, aim)) <= radius).map(k => k.id);
}
function segDist(p: Vec, a: Vec, b: Vec): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz; if (l2 < 1e-12) return dist(p, a);
  const t = clamp01(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2); return dist(p, [a[0] + dx * t, a[1] + dz * t]);
}
/** C2 호응 결과(③ 2-1~2-7 · 5): fireDef = 넓히기면 범위 × widenMul(여럿이어도 한 번) · strikes = 따라 찍기(주체 B · 원래 반경 · × followMul) · events = combo. B 의 값은 하나도 안 바꾼다(비용 0 🔵). 난수 0번. */
export function comboApply(fire: Fire, picks: readonly Pick[], state: JState, rules: JRules): { fireDef: JUltDef; ultStrike: Strike; strikes: Strike[]; events: JEvent[] } {
  const C = rules.combo!, def = rules.ults![fire.ultId], A = state.knights.find(k => k.id === fire.casterId)!;
  const widen = picks.some(p => p.action === 'widen'), fireDef: JUltDef = widen ? { ...def, radius: def.radius * C.widenMul } : def;
  const aTargets = def.path ? gather(state, A.team, fire.aim, fireDef.radius, A.pos) : gather(state, A.team, fire.aim, fireDef.radius);
  const extra = widen && !def.path ? aTargets.length - gather(state, A.team, fire.aim, def.radius).length : 0;
  const ultStrike: Strike = { src: A.id, kind: 'ult', skillId: fire.ultId, targets: def.kind === 'protect' ? [] : aTargets, dmg: def.dmg, postureDmg: def.postureDmg, knockback: def.knockback, radius: fireDef.radius };
  const fr = def.path ? def.endRadius ?? def.radius : def.radius, strikes: Strike[] = [], events: JEvent[] = [];
  let widened = false;
  for (const p of picks) {
    if (p.action === 'widen') { events.push({ key: 'combo', tick: state.tick, src: A.id, dst: p.knightId, pos: fire.aim, kind: 'widen', special: p.special, order: p.order, radius: fireDef.radius, extra: widened ? 0 : extra }); widened = true; continue; }
    strikes.push({ src: p.knightId, kind: 'combo', skillId: fire.ultId, by: A.id, targets: gather(state, A.team, fire.aim, fr), dmg: def.dmg * C.followMul, postureDmg: def.postureDmg * C.followMul, knockback: def.knockback * C.followMul, radius: fr });
    events.push({ key: 'combo', tick: state.tick, src: A.id, dst: p.knightId, pos: fire.aim, kind: 'follow', special: p.special, order: p.order, radius: fr, extra: 0 });
  }
  return { fireDef, ultStrike, strikes, events };
}

// ── v0 규칙 표 → 명세 규칙 꼴(대조용 — 시험이 «v0 데이터 = 명세 값»을 이 함수로 본다) ──
import type { Rules } from './rules.ts';
/** 아레나 규칙(arena.json + 덮개)에서 명세 ④ 의 rules 를 만든다. 명세의 «새 값»(점수 눈금 100 · 스킬 값어치 · 성향 가산 · 종류 순서 · 후퇴 점수)은 arena.judgeSpec(덮개 데이터)에서 읽는다. */
export function jRulesFrom(r: Rules): JRules {
  const A = r.arena!, J = A.judgeSpec!, S = A.skill, ds: Record<string, JDisp> = {};
  for (const [k, d] of Object.entries(r.dispositions ?? {})) ds[k] = {
    wMul: d.wMul, wAdd: d.wAdd, move: d.move === 'guard' || d.move === 'rear' || d.move === 'hold' ? d.move : 'chase',
    anchorRadius: d.anchorRadius, engageRadius: d.engageRadius, threatRadius: d.threatRadius, retreatHp: d.retreatHp, noRetreat: d.noRetreat,
    trait: J.trait[k], ult: d.ult ?? 'now', ultMin: d.ultMin, ultWaitSec: d.ultWaitSec, saveHp: d.saveHp, saveTimeFrac: d.saveTimeFrac,
  };
  const pol: Record<string, JPolicy> = {}; for (const [k, t] of Object.entries(A.tactics?.defs ?? {})) pol[k] = { w: t.w, leashAdd: t.leashAdd, retreatHpAdd: t.retreatHpAdd };
  const C = A.combo, ults: Record<string, JUltDef> = {};
  for (const d of r.deputy.skills) ults[d.id] = { kind: C?.ultKinds?.[d.id] ?? (d.effect === 'areaShield' || d.effect === 'areaHeal' ? 'protect' : 'strike'), radius: d.radius, endRadius: d.endRadius, path: d.effect === 'pathStrike', dmg: d.dmg, postureDmg: d.postureDmg, knockback: d.knockback, shield: d.shield };
  return {
    decisionSec: A.decisionSec, margin: A.margin * J.scale,
    axes: { base: A.axes.base, clusterRadius: A.axes.clusterRadius, clusterMax: A.axes.clusterMax, depthMinSpan: A.axes.depthMinSpan, weakRangedMul: A.axes.weakRangedMul },
    retreat: { triggerDist: A.retreat.triggerDist, baseHp: A.retreat.baseHp ?? 0, score: J.retreatScore },
    counter: { slack: A.counter?.slack ?? 0 },
    skill: { saveSec: S?.saveSec ?? 0, reserveK: S?.reserveK ?? 1, activeValue: S?.activeValue ?? J.activeValue, ultValue: J.ultValue },
    kindOrder: J.kindOrder as JKind[], dispositions: ds,
    missions: A.missions ? Object.fromEntries(Object.entries(A.missions).map(([k, m]) => [k, { leash: m.leash ?? null, chase: m.chase, wAdd: m.wAdd }])) : {},
    policies: pol, affinity: A.affinity,
    combo: C ? { enabled: C.enabled, near: C.near, followMul: C.followMul, widenMul: C.widenMul, enemy: !!C.enemy, maxResponders: C.maxResponders, ultKinds: C.ultKinds } : undefined,
    bonds: C?.bonds.map(b => ({ id: `${b.a}×${b.b}`, a: b.a, b: b.b, on: b.on, near: b.near, special: b.special })), ults,
    bold: r.bold ? { K: r.bold.K, crowdMax: r.bold.crowdMax } : undefined,
  };
}

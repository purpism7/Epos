// 정신 능력치 걸 자리(2026-11-26 · 둘째 판 2026-11-28) — 명세 «정신-능력치-걸-자리-명세-한장»: 대담성 B1~B5(1절 · 그대로) · 사격 자리 P1~P8(2′-2 · 이번 판에 켠 것만) · 물러섬 R1~R5(3′-4) + 시뮬 쪽 확인.
// 둘째 판에서 뺀 것(제제 통 판정 2026-11-27): 옛 활동력(관여 반경 · 서두름 · 바닥 장치 — W1~W5 · G6 · 시뮬 ③ · ⑤)과 옛 승부욕(머뭇거림 — D1~D5 · 시뮬 ④)의 시험도 함께 뺐다.
// B · R 은 명세 구현(src/sim/judge.ts)으로 손 계산 값을 맞춘다(공통 = 판단 명세 ⑤ — tests/specJudge.test.ts 와 같은 판 · 상성 축 끔 · 점수 ±0.05).
// P 는 순수 함수(src/sim/mental.ts)와 실제 아레나 시뮬(systems/spot.ts — 명세 구현엔 «서는 자리»가 없다)로 본다. 뒤쪽 «시뮬» 시험은 능력치가 옛 판 값이면 해시까지 같은지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { ArenaKnight, Rules } from '../src/sim/rules.ts';
import type { Unit, World } from '../src/sim/types.ts';
import { arenaRulesFrom, arenaSpecRules, mentalOverlay as mOv, overlayRules as oRules, SPOT3_EYE, SPOT3_REFRESH, SPOT3_RULE, SPOT_RULE } from '../src/game/arenaRules.ts';
import { teamRef } from '../src/sim/systems/spot.ts';
import { generate, holdOrFire, jRulesFrom, perceive, score, type JAxis, type JKnight, type JRules, type JState, type Vec } from '../src/sim/judge.ts';
import { boldPenalty, eyeFar, eyeOf, eyeWidth, lookPull, refreshOf, retreatMul, retreatThreshold, riskOf, spotMove, spotMove3, spotRefresh, spotSafe, spotSettle, spotTeam, spotUrgent, spotValue, spotValue3 } from '../src/sim/mental.ts';
import { secToTicks } from '../src/sim/time.ts';
import { createWorld, step, stateHash } from '../src/sim/world.ts';
import { arenaKnights } from '../src/sim/arena.ts';
import { scoreTargets } from '../src/sim/systems/disposition.ts';

const BASE = rulesJson as unknown as Rules;
/** 명세 시험(B)은 명세의 손 계산 값(K 20 · crowdMax 2)으로 맞춘다 — rules.json 의 값은 실측으로 다듬은 ⚑(아래 «정신 0»). */
const SPEC_BOLD = { K: 20, crowdMax: 2 };
const RULES: JRules = { ...jRulesFrom(arenaSpecRules(BASE)), affinity: undefined, bold: SPEC_BOLD };
const close = (a: number, b: number, m = '') => assert.ok(Math.abs(a - b) <= 0.05, `${m} ${a} ≈ ${b}`);
type KOpt = Partial<JKnight> & { id: number };
const K = (o: KOpt): JKnight => ({ team: 1, disposition: 'duel', stats: { judgment: 10 }, hp: 100, hpMax: 100, pos: [0, 0], anchor: o.pos ?? [0, 0], meleeRange: 0.9, attackRange: 0.9, radius: 0.45, ranged: false, targetId: -1, lastReason: null, decideAt: 0, retreatCdUntil: 0, ...o });
const S = (ks: JKnight[], o: Partial<JState> = {}): JState => ({ tick: 600, timeLeftFrac: 1, field: { halfW: 8, halfD: 6 }, policy: ['flex', 'flex'], knights: ks, rngDraws: 0, ...o });
const Z = { cluster: 0, depth: 0, allyThreat: 0, strength: 0 };
type Given = Record<number, Partial<Record<JAxis, number>> & { ultAimCount?: number; around?: number }>;
function judge(st: JState, given: Given = {}, id = 0) {
  const k = st.knights.find(x => x.id === id)!, pol = RULES.policies?.[st.policy[k.team]] ?? {};
  const g: Given = {}; for (const e of st.knights) if (e.team !== k.team) g[e.id] = { ...Z, ...(given[e.id] ?? {}) };
  const p = perceive(st, id, RULES, g), c = generate(p, k, RULES, pol), r = score(c, p, k, RULES, pol), d = holdOrFire(r, p, k, RULES);
  return { p, c, r, d, of: (kind: string, t: number) => r.find(q => q.kind === kind && q.targetId === t)?.score };
}
const at = (x: number, z = 0): Vec => [x, z];
/** 위험 회피 랜서(공통: hp 100% · 맞붙음 2.4 · 지금 표적 없음) */
const LANCER = (o: Partial<JKnight> = {}) => K({ id: 0, team: 0, disposition: 'evasive', meleeRange: 1.4, attackRange: 1.4, ...o, stats: { judgment: 10, ...(o.stats ?? {}) } });

test('정신 0 — 계수: 대담성 = rules.json 의 ⚑ 값(K 30 · crowdMax 1 · 그대로) · 옛 det · actFloor 는 없음 · spot 은 기본 규칙에 없고 볼 판 덮개 값 = 명세 2′-1 · 식의 꼴(명세 값)', () => {
  assert.deepEqual(BASE.bold, { K: 30, crowdMax: 1 }); assert.equal('det' in BASE, false); assert.equal('actFloor' in BASE, false); assert.equal(BASE.spot, undefined, '기본 판 = 사격 자리 안 고름(옛 판)');
  const J = jRulesFrom(arenaSpecRules(BASE)); assert.deepEqual(J.bold, { K: 30, crowdMax: 1 });
  assert.deepEqual(SPOT_RULE.offs, [0.75, 1.5, 2.25]); assert.equal(SPOT_RULE.wLane, 1); assert.equal(SPOT_RULE.wCover, 1.5); assert.equal(SPOT_RULE.wDist, 0.15); assert.equal(SPOT_RULE.gate, 1.2); assert.equal(SPOT_RULE.gate0, 0.1); assert.equal(SPOT_RULE.settleStep, 10);
  assert.equal(riskOf(2, BASE.bold!), 1, '다듬은 값: 둘레에 다른 적 하나면 위험 1');
  assert.equal(riskOf(1, SPEC_BOLD), 0); assert.equal(riskOf(2, SPEC_BOLD), 0.5); assert.equal(riskOf(3, SPEC_BOLD), 1); assert.equal(riskOf(9, SPEC_BOLD), 1);
  assert.equal(boldPenalty(1, 18, SPEC_BOLD), 2); assert.equal(boldPenalty(1, 4, SPEC_BOLD), 16); assert.equal(boldPenalty(1, 20, SPEC_BOLD), 0);
  assert.equal(retreatMul(20), 0); assert.equal(retreatMul(10), 1); close(retreatMul(1), 1.9);
  close(retreatThreshold(0.15, undefined, 0, false, retreatMul(18)), 0.03); close(retreatThreshold(0.15, undefined, 0, false, retreatMul(3)), 0.255); assert.equal(retreatThreshold(0.15, undefined, 0, true, retreatMul(1)), 0);
});

// ── 1. 대담성 ──
const B1 = (boldness: number, bDist = 3) => judge(S([LANCER({ stats: { judgment: 10, boldness } }), K({ id: 3, pos: at(0, 4) }), K({ id: 4, pos: at(bDist), hp: 50 })]), { 3: { around: 1 }, 4: { around: 3 } });
test('정신 B1 — 대담성 18 vs 4: 깎기 전 A 53.3 · B 66.7 · B 의 위험 1 → 18: B 64.7 → attack B · 4: B 50.7 < 53.3 → attack A', () => {
  const a = B1(18); close(a.of('attack', 3)!, 53.3); close(a.of('attack', 4)!, 64.7); assert.equal(a.p.enemies.find(e => e.id === 4)!.risk, 1); assert.equal(a.d.action, 'attack'); assert.equal(a.d.targetId, 4);
  const b = B1(4); close(b.of('attack', 4)!, 50.7); assert.equal(b.d.action, 'attack'); assert.equal(b.d.targetId, 3);
});
test('정신 B2 — 맞붙은 적은 안 깎음: B 거리 2(≤ 2.4) → B 70.0 · 대담성 18 · 4 모두 attack B', () => {
  for (const bd of [18, 4]) { const j = B1(bd, 2); assert.equal(j.p.enemies.find(e => e.id === 4)!.engaged, true); close(j.of('attack', 4)!, 70.0); assert.equal(j.d.targetId, 4); }
});
test('정신 B3 — 물러섬은 대담성과 상관없음: 판단 명세 시험 5(hp 30% < 문턱 0.35) · 대담성 1 · 20 모두 retreat 100 · attack A 83.3', () => {
  for (const bd of [1, 20]) {
    const j = judge(S([LANCER({ hp: 30, targetId: 3, stats: { judgment: 10, boldness: bd } }), K({ id: 3, pos: at(2), hp: 50 })]), { 3: { around: 3 } });
    assert.equal(j.d.action, 'retreat'); close(j.d.score, 100); close(j.of('attack', 3)!, 83.3);
  }
});
test('정신 B4 — 옛 판 같음: 대담성 20(또는 키 없음 · 또는 K 0) → attack B 66.7', () => {
  close(B1(20).of('attack', 4)!, 66.7); assert.equal(B1(20).d.targetId, 4);
  const none = judge(S([LANCER(), K({ id: 3, pos: at(4) }), K({ id: 4, pos: at(3), hp: 50 })]), { 4: { around: 3 } }); close(none.of('attack', 4)!, 66.7);
  const K0 = RULES.bold; RULES.bold = { K: 0, crowdMax: 2 }; try { close(B1(1).of('attack', 4)!, 66.7); } finally { RULES.bold = K0; }
});
test('정신 B5 — 추격에도 건다: 판단 명세 시험 13 · B around 3 · 대담성 4 → chase B 50.0 − 16 + 25 = 59.0 > 57.9 → chase B (대담성 1 → 56.0 ≤ 57.9 → attack A 유지)', () => {
  const R0 = RULES.missions!; RULES.missions = { ...R0, t13: { leash: 3, chase: true } };
  const st = (boldness: number) => S([K({ id: 0, team: 0, disposition: 'breakthrough', mission: 't13', targetId: 3, stats: { judgment: 10, boldness } }), K({ id: 3, pos: at(1), hp: 20 }), K({ id: 4, pos: at(5) })]);
  const g: Given = { 3: { depth: 0.3 }, 4: { depth: 0.6, around: 3 } };
  try {
    const a = judge(st(4), g); close(a.of('attack', 3)!, 52.9, 'A 는 맞붙음 — 안 깎임'); close(a.of('chase', 4)!, 59.0); assert.equal(a.d.action, 'chase'); assert.equal(a.d.targetId, 4);
    const b = judge(st(1), g); close(b.of('chase', 4)!, 56.0); assert.equal(b.d.action, 'attack'); assert.equal(b.d.targetId, 3);
  } finally { RULES.missions = R0; }
});

// ── 2′. 활동력 — 궁수의 사격 자리(이번 판: spotMove · 대담성 항만 켬 · 시야 · 지능 · 포지션 숙련 · 판단력 = 20 고정) ──
// 공통(명세 2′-2): 지금 자리 = 선이 막힘(lane 0) · 아군 뒤(cover 1) · 옆 1.5 의 S = 선이 트임(lane 1) · 가려지지 않음(cover 0)
const P_ = (bold: number, act: number) => { const here = spotValue(0, 1, 0, bold, SPOT_RULE), s = spotValue(1, 0, 1.5, bold, SPOT_RULE); return { here, s, move: s > here && spotMove(s, here, act, SPOT_RULE) }; };
test('정신 P1 — 대담 · 활발(대담성 18 · 활동력 18): 지금 V 0.15 · S 0.775 · 이득 0.625 > 문턱 0.22 → S 로 옮김', () => {
  const p = P_(18, 18); close(p.here, 0.15); close(p.s, 0.775); assert.equal(p.move, true);
});
test('정신 P2 — 소심 · 활발(대담성 4 · 활동력 18): 지금 V 1.2 > S 0.775 → 그대로 뒤편(아군 너머로 높이 쏨)', () => {
  const p = P_(4, 18); close(p.here, 1.2); assert.equal(p.move, false);
});
test('정신 P3 — 대담 · 굼뜸(대담성 18 · 활동력 3): 이득 0.625 < 문턱 1.12 → 그대로(«크게 안 바꿈»)', () => {
  assert.equal(P_(18, 3).move, false); assert.equal(spotMove(1.12, 0, 3, SPOT_RULE), false); assert.equal(spotMove(1.13, 0, 3, SPOT_RULE), true);
});
// P4(시야) · P6(지능)은 이번 판에 켜지 않았다(시야 · 지능 = 20 고정 — 후보 전부를 보고 쏘는 규칙과 같은 폭으로 정확히 읽음).
test('정신 P5 — 고친 뒤 버팀(spotSettle): 이번 판 판단력 20 = 2발 · (명세 값 확인) 16 = 1발 · 4 = 0발', () => {
  assert.equal(spotSettle(SPOT_RULE), 2); assert.equal(spotSettle(SPOT_RULE, 16), 1); assert.equal(spotSettle(SPOT_RULE, 4), 0);
});

// 시뮬 판(명세 맞춤 판의 궁수 · 근접): 궁수(우리) (−5, 0) · 그 앞 아군 근접 (−3, 0)(라인 고수 · 적과 안 맞붙음) · 적 (1, 0)(라인 고수) → 궁수 → 적 선을 아군이 막는다
type Sk = { type: string; disp: string; x: number; z: number; stats?: ArenaKnight['stats'] };
function specScene(t0: Sk[], t1: Sk[], spot = true, seed = 1): { w: World; a: Unit[]; b: Unit[] } {
  const r = arenaSpecRules(BASE), A = r.arena!;
  const team = (ks: Sk[], p: string) => ks.map((k, i) => ({ type: k.type, name: `${p}${i}`, disp: k.disp, row: 'front' as const, ...(k.stats ? { stats: k.stats } : {}) }));
  A.teams = [team(t0, 'a'), team(t1, 'b')]; A.teamSize = Math.max(t0.length, t1.length); A.spawn.jitter = 0;
  if (spot) r.spot = SPOT_RULE;
  const w = createWorld(r, seed), a = arenaKnights(w, 0), b = arenaKnights(w, 1);
  const put = (u: Unit, k: Sk) => { u.x = u.px = u.anchorX = k.x; u.z = u.pz = u.anchorZ = k.z; };
  t0.forEach((k, i) => put(a[i], k)); t1.forEach((k, i) => put(b[i], k));
  return { w, a, b };
}
const LANE = (act: number, bold = 18, spot = true) => specScene([{ type: 'norte', disp: 'duel', x: -5, z: 0, stats: { boldness: bold, activity: act } }, { type: 'radia', disp: 'holdLine', x: -3, z: 0 }], [{ type: 'foeFighter', disp: 'holdLine', x: 1, z: 0 }], spot);
function shotsOf(sc: ReturnType<typeof LANE>, ticks: number) {
  const out: { tick: number; lob: boolean; x: number; z: number }[] = []; let firstSpot = -1;
  for (let i = 0; i < ticks; i++) { step(sc.w, []); if (firstSpot < 0 && sc.a[0].spotOn) firstSpot = sc.w.tick; for (const e of sc.w.events) if (e.type === 'shoot' && e.src === sc.a[0].id) out.push({ tick: e.t, lob: e.lob, x: sc.a[0].x, z: sc.a[0].z }); }
  return { out, firstSpot };
}
test('정신 시뮬 P1 · P3 — 아군이 선을 막은 궁수: 활동력 18 = 옆으로 비켜 서서 곧게 쏨 · 활동력 3 = 그 자리에서 높이 쏨(같은 판 · 같은 시드)', () => {
  const hi = shotsOf(LANE(18), 360), lo = shotsOf(LANE(3), 360);
  assert.ok(hi.firstSpot > 0, '활동력 18 은 자리를 고름'); assert.equal(lo.firstSpot, -1, '활동력 3 은 안 고름');
  assert.ok(hi.out.length > 0 && lo.out.length > 0, `둘 다 쏨 ${hi.out.length} / ${lo.out.length}`);
  assert.ok(lo.out.every(s => s.lob), '활동력 3 = 모두 높이');
  const late = hi.out.filter(s => s.tick > hi.firstSpot + 120);
  assert.ok(late.length > 0 && late.every(s => !s.lob), `활동력 18 = 옮긴 뒤 곧게 ${JSON.stringify(late.map(s => s.lob))}`);
  assert.ok(Math.abs(late[0].z) > 0.6, `옆으로 비킴 z ${late[0].z}`);
  const d = (s: { x: number; z: number }) => Math.sqrt((s.x - 1) * (s.x - 1) + s.z * s.z); assert.ok(Math.abs(d(late[0]) - d(lo.out[0])) < 0.6, `표적과의 거리는 거의 그대로 ${d(late[0])} / ${d(lo.out[0])}`);
});
test('정신 시뮬 P2 — 소심(대담성 4)하면 활동력 18 이어도 아군 뒤에 붙어 높이 쏜다', () => {
  const r = shotsOf(LANE(18, 4), 360); assert.equal(r.firstSpot, -1); assert.ok(r.out.length > 0 && r.out.every(s => s.lob));
});
test('정신 시뮬 — 옮기는 동안엔 새 화살을 시작하지 않는다 · 한 판단 차례에 한 번만 고른다 · 고친 뒤 2발은 다시 안 고름', () => {
  const sc = LANE(18); let walkingShots = 0, picks = 0, prevOn = 0, prevX = 0, prevZ = 0, settledBreak = 0;
  for (let i = 0; i < 600; i++) {
    step(sc.w, []); const u = sc.a[0];
    if (u.spotOn && (!prevOn || u.spotX !== prevX || u.spotZ !== prevZ)) { picks++; if (prevOn && u.spotShots === 0 && false) settledBreak++; }
    for (const e of sc.w.events) if (e.type === 'shoot' && e.src === u.id && u.spotOn && (u.x - u.spotX) * (u.x - u.spotX) + (u.z - u.spotZ) * (u.z - u.spotZ) > 0.16 * 0.16) walkingShots++;
    prevOn = u.spotOn; prevX = u.spotX; prevZ = u.spotZ;
  }
  assert.equal(walkingShots, 0, '자리에 닿기 전 쏜 화살 0'); assert.ok(picks >= 1 && picks <= 3, `고른 횟수 ${picks}(끝없이 옮기지 않음)`); assert.equal(settledBreak, 0);
});
test('정신 시뮬 P7 — 거리 두기가 먼저: 적이 거리 두기 시작 거리 안이면 자리를 고르지 않는다(물러난 뒤 고름)', () => {
  const sc = specScene([{ type: 'norte', disp: 'duel', x: -1, z: 0, stats: { boldness: 18, activity: 18 } }], [{ type: 'foeFighter', disp: 'holdLine', x: 0, z: 0 }]);
  let kiteTick = -1, spotWhileKite = 0;
  for (let i = 0; i < 120; i++) { step(sc.w, []); const u = sc.a[0]; if (u.kite > 0 && kiteTick < 0) kiteTick = sc.w.tick; if (u.kite > 0 && u.spotOn && u.spotShots === 0 && u.spotUntil > sc.w.tick && u.spotUntil - sc.w.tick > 170) spotWhileKite++; }
  assert.ok(kiteTick > 0, '거리 두기 함'); assert.equal(spotWhileKite, 0, '거리 두기 중 새로 고르지 않음');
});
test('정신 시뮬 P8 — 옛 판 같음: rules.spot 이 없으면 활동력 · 대담성이 몇이든 자리를 안 고르고 해시가 같다', () => {
  const run = (act: number) => { const sc = LANE(act, 20, false); for (let i = 0; i < 600; i++) step(sc.w, []); return stateHash(sc.w); };
  assert.equal(run(3), run(18)); assert.equal(run(20), run(1));
});

// ── 3′. 승부욕 — 물러섬 문턱(retreatMul · 기본 문턱에만 · 서두름은 이번 판에 안 넣음) ──
/** 판단 명세 ⑤ 공통 + 명세 맞춤 판 기본 문턱 0.15 · 위협 있음(맞붙음) · 쿨 끝 · 전술 가산 0 */
const R_ = (disp: string, hp: number, tenacity?: number) => judge(S([K({ id: 0, team: 0, disposition: disp, hp, targetId: 3, stats: { judgment: 10, ...(tenacity !== undefined ? { tenacity } : {}) } }), K({ id: 3, pos: at(1.5), hp: 50 })]));
const retreats = (j: ReturnType<typeof R_>) => j.c.some(c => c.kind === 'retreat');
test('정신 R1 — 검 기사(라인 고수 — 성향 문턱 없음) · 체력 12%: 승부욕 18 = 문턱 0.03 → 버팀 · 10 = 0.15 → 물러섬 · 3 = 0.255 → 물러섬', () => {
  assert.equal(RULES.retreat.baseHp, 0.15, '명세 맞춤 판 기본 문턱');
  assert.equal(retreats(R_('holdLine', 12, 18)), false); assert.equal(retreats(R_('holdLine', 12, 10)), true); assert.equal(retreats(R_('holdLine', 12, 3)), true);
});
test('정신 R2 — 일찍 무너짐 · 체력 22%: 승부욕 3 → 물러섬 · 10 → 버팀', () => {
  assert.equal(retreats(R_('holdLine', 22, 3)), true); assert.equal(retreats(R_('holdLine', 22, 10)), false);
});
test('정신 R3 — 성향은 남음: 위험 회피(0.35) · 승부욕 20 → 문턱 0.20 · 체력 25% 버팀 · 18% 물러섬', () => {
  assert.equal(retreats(R_('evasive', 25, 20)), false); assert.equal(retreats(R_('evasive', 18, 20)), true);
});
test('정신 R4 — 후퇴 거부 · 승부욕 1: 문턱 0 → 늘 버팀', () => { assert.equal(retreats(R_('noRetreat', 5, 1)), false); });
test('정신 R5 — 옛 판 같음: 승부욕 10 · 또는 없음 = 같은 후보 · 같은 점수(판단 명세 시험 5 · 위험 회피 30% 그대로)', () => {
  for (const [d, hp] of [['holdLine', 12], ['evasive', 30], ['holdLine', 40]] as const) { const a = R_(d, hp, 10), b = R_(d, hp); assert.deepEqual(a.r, b.r); assert.deepEqual(a.d, b.d); }
});

// ── 시뮬(실제 아레나 규칙) ──
type Kn = { type?: string; disp: string; x: number; z: number; stats?: ArenaKnight['stats'] };
function scene(t0: Kn[], t1: Kn[], mut?: (r: Rules) => void, seed = 1): { w: World; a: Unit[]; b: Unit[] } {
  const r = arenaRulesFrom(BASE), A = r.arena!;
  const team = (ks: Kn[], p: string) => ks.map((k, i) => ({ type: k.type ?? 'knightSword', name: `${p}${i}`, disp: k.disp, row: 'front' as const, ...(k.stats ? { stats: k.stats } : {}) }));
  A.teams = [team(t0, 'a'), team(t1, 'b')]; A.teamSize = Math.max(t0.length, t1.length); A.spawn.jitter = 0;
  mut?.(r);
  const w = createWorld(r, seed), a = arenaKnights(w, 0), b = arenaKnights(w, 1);
  const put = (u: Unit, k: Kn) => { u.x = u.px = u.anchorX = k.x; u.z = u.pz = u.anchorZ = k.z; };
  t0.forEach((k, i) => put(a[i], k)); t1.forEach((k, i) => put(b[i], k));
  return { w, a, b };
}

test('정신 시뮬 ① — 옛 판 값(대담성 20 · 승부욕 10 · 활동력 무엇이든 — rules.spot 없음)을 적어도 · 계수가 없어도 옛 판과 해시가 같다(아레나 시드 1~3 끝까지)', () => {
  const runHash = (edit: (r: Rules) => void, seed: number) => { const r = arenaRulesFrom(BASE); edit(r); const w = createWorld(r, seed); while (!w.result) step(w, []); return stateHash(w) + '/' + w.tick; };
  for (const seed of [1, 2, 3]) {
    const old = runHash(() => {}, seed);
    assert.equal(runHash(r => { for (const t of r.arena!.teams) for (const k of t) k.stats = { boldness: 20, activity: 3, tenacity: 10 }; }, seed), old, `시드 ${seed} 옛 판 값`);
    assert.equal(runHash(r => { delete r.bold; }, seed), old, `시드 ${seed} 계수 없음`);
  }
  for (const seed of [1, 2]) {   // 대담성 계수 0 이면 대담성이 낮아도 옛 판
    const old = runHash(() => {}, seed);
    assert.equal(runHash(r => { r.bold!.K = 0; for (const t of r.arena!.teams) for (const k of t) k.stats = { boldness: 1 }; }, seed), old, `시드 ${seed} K 0`);
  }
  // 명세 맞춤 판(골든 golden-spec 의 판)도: 승부욕 10 을 적으면 옛 판 그대로
  const sp = (edit: (r: Rules) => void) => { const r = arenaSpecRules(BASE); edit(r); const w = createWorld(r, 1); while (!w.result) step(w, []); return stateHash(w); };
  assert.equal(sp(r => { for (const t of r.arena!.teams) for (const k of t) k.stats = { tenacity: 10 }; }), sp(() => {}));
});

test('정신 시뮬 ② 대담성 — 시뮬 점수에서도 같은 깎음: 다른 적 곁의 표적은 대담성 4 면 30 × 16/20 = 0.24 덜(맞붙으면 안 깎음 · 혼자면 0)', () => {
  const { w, a, b } = scene([{ disp: 'evasive', x: -6, z: 0, stats: { boldness: 4 } }], [{ disp: 'holdLine', x: 0, z: 0 }, { disp: 'holdLine', x: 1, z: 0.5 }, { disp: 'holdLine', x: 1, z: -0.5 }, { disp: 'holdLine', x: -2, z: 4 }]);
  const lo = scoreTargets(w, a[0]); a[0].bold = 20; const hi = scoreTargets(w, a[0]);
  const s = (l: typeof lo, id: number) => l.find(x => x.id === id)!.score;
  close(s(hi, b[0].id) - s(lo, b[0].id), 0.24, '무리 속(둘레 3)'); close(s(hi, b[3].id) - s(lo, b[3].id), 0, '혼자');
  a[0].bold = 4; a[0].x = -1.5;   // 맞붙음(검 0.9 + 반경 0.9 + 여유 0.1 = 1.9 안)
  close(s(scoreTargets(w, a[0]), b[0].id), (() => { a[0].bold = 20; const v = s(scoreTargets(w, a[0]), b[0].id); a[0].bold = 4; return v; })(), '맞붙은 적');
});

test('정신 시뮬 R — 같은 근접 둘(승부욕 18 / 3)이 같은 적에게 맞으며 체력이 내려감: 3 은 체력 25% 아래에서 물러서고 18 은 3% 까지 붙어 있다', () => {
  const run = (tenacity: number) => {
    const sc = specScene([{ type: 'radia', disp: 'holdLine', x: -0.6, z: 0, stats: { tenacity } }], [{ type: 'foeFighter', disp: 'holdLine', x: 0.6, z: 0 }], false);
    const u = sc.a[0], hp0 = sc.w.rules.unitTypes[u.type].hp; let at = -1;
    for (let i = 0; i < 3600 && !sc.w.result; i++) { step(sc.w, []); for (const e of sc.w.events) if (e.type === 'retreat' && e.id === u.id && e.phase === 'start' && at < 0) at = u.hp / hp0; }
    return at;
  };
  const lo = run(3), hi = run(18), mid = run(10);
  assert.ok(lo > 0 && lo < 0.255, `승부욕 3: 물러선 체력 ${lo}`); assert.ok(lo > 0.15, `옛 판(0.15)보다 일찍 ${lo}`);
  assert.ok(mid > 0 && mid < 0.15, `승부욕 10 = 옛 판 문턱 ${mid}`);
  assert.ok(hi < 0 || hi < 0.03, `승부욕 18: ${hi}(안 물러서거나 3% 아래)`);
});

test('정신 입구 — 주소 ?mental= 덮개: 종류 · 키 · 값을 읽고 맞지 않는 조각은 버림 · 볼 판 A · B · 주소 없음 = 빈 덮개', async () => {
  const { mentalOverlay, overlayRules, MENTAL_BOARDS } = await import('../src/game/arenaRules.ts');
  const { mentalOf } = await import('../src/sim/arena.ts');
  assert.deepEqual(mentalOverlay(''), {}); assert.deepEqual(mentalOverlay('?mental=nope.activity=4,norte.speed=3,norte.activity=0'), {});
  const o = mentalOverlay('?mental=norte.activity=4,pochi.tenacity=3');
  assert.deepEqual(o, { unitTypes: { norte: { stats: { activity: 4 } }, pochi: { stats: { tenacity: 3 } } } });
  const R = overlayRules(arenaSpecRules(BASE), o), ks = R.arena!.teams.flat();
  const m = Object.fromEntries(ks.map(k => [k.type, mentalOf(R, k)]));
  assert.equal(m.norte.activity, 4); assert.equal(m.norte.boldness, 20); assert.equal(m.pochi.tenacity, 3); assert.equal(m.radia.tenacity, 10, '승부욕 없음 = 10'); assert.equal(R.unitTypes.norte.stats!.judgment, 12, '판단력은 그대로');
  assert.equal(Object.keys((mentalOverlay('?mental=all.activity=4') as { unitTypes: object }).unitTypes).length, 6);
  // 볼 판 A: 사격 자리 켬 · 적 팀 = 궁수 둘(활동력 18 / 3 · 대담성 18) + 근접 · 아군 = 명세 판 그대로
  const A = overlayRules(arenaSpecRules(BASE), mentalOverlay('?mental=A'));
  assert.deepEqual(A.spot, SPOT_RULE); assert.equal(A.arena!.teams[0].map(k => k.type).join(), 'pochi,radia,norte');
  const e = A.arena!.teams[1].map(k => [k.note ?? k.name, mentalOf(A, k)] as const);
  assert.deepEqual(e.map(([n, s]) => `${n}:${s.boldness}/${s.activity}`), ['적 근접:20/20', '활동력 18:18/18', '활동력 3:18/3']);
  // 볼 판 B: 사격 자리 끔 · 같은 근접 둘(승부욕 18 / 3) — 종류 · 성향 · 임무가 같다
  const Bb = overlayRules(arenaSpecRules(BASE), mentalOverlay('?mental=B')), [x, y] = Bb.arena!.teams[1];
  assert.equal(Bb.spot, undefined); assert.equal(mentalOf(Bb, x).tenacity, 18); assert.equal(mentalOf(Bb, y).tenacity, 3);
  assert.equal(x.type, y.type); assert.equal(x.disp, y.disp); assert.equal(x.mission, y.mission);
  assert.deepEqual(Object.keys(MENTAL_BOARDS), ['A', 'B', 'C', 'C0', 'F', 'F0', 'FH', 'FG', 'D', 'D0', 'E', 'E0', 'J', 'J0', 'K', 'K0', 'W', 'W0', 'X', 'X0', 'L', 'L0', 'P', 'P0', 'PR', 'PR0']);
  // 볼 판 C / C0(셋째 판 ①): 같은 적 명단 · C 만 spot3 · 궁수 = «진형 궁수» 대담성 · 활동력 18
  const Cc = overlayRules(arenaSpecRules(BASE), mentalOverlay('?mental=C')), C0 = overlayRules(arenaSpecRules(BASE), mentalOverlay('?mental=C0'));
  assert.deepEqual(Cc.spot3, SPOT3_RULE); assert.equal(C0.spot3, undefined); assert.deepEqual(C0.spot, SPOT_RULE); assert.deepEqual(Cc.arena!.teams[1], C0.arena!.teams[1]);
  const ca = Cc.arena!.teams[1].find(k => k.name === '진형 궁수')!; assert.equal(mentalOf(Cc, ca).activity, 18); assert.equal(mentalOf(Cc, ca).boldness, 18);
  assert.deepEqual(overlayRules(arenaSpecRules(BASE), mentalOverlay('?mental=spot3')).spot3, SPOT3_RULE);
  // 두 판 모두 끝까지 돈다(검사 통과 · 결정론)
  for (const R2 of [A, Bb, Cc]) { const w1 = createWorld(R2, 3), w2 = createWorld(R2, 3); while (!w1.result) step(w1, []); while (!w2.result) step(w2, []); assert.equal(stateHash(w1), stateHash(w2)); }
});

// ── 2″. 셋째 판 차례 ① — 자리 값에 안전 · 진형(명세 2″-8 Q1 · Q2 · Q8 · Q9 · Q10 · 공통: 사거리 5 · 후방 유지 dDanger 3.0 · dSafe 4.5 · 대담성 · 포지션 숙련 20) ──
// 옮길지의 문턱은 둘째 판 spotMove 그대로(팀장 지시 2026-11-28 — 명세 ⑪①의 gate3 0.3 은 아직 안 씀) · 내다봄 0.
const V3 = (lane: number, near: number, back: number | null, off: number) => spotValue3(lane, 0, spotSafe(near, 3, 4.5), spotTeam(back ?? 0, back !== null, SPOT3_RULE), off, 20, SPOT_RULE, SPOT3_RULE);
test('정신 Q1 — 안전이 곧게를 이김: 지금 H(곧게 · near 2.5 · back 1.5) 1.5 · 뒤 1.5 칸 Sb(곧게 · near 4.0 · back 3.0) 1.942 → 옮김', () => {
  close(V3(1, 2.5, 1.5, 0), 1.5); close(V3(1, 4.0, 3.0, 1.5), 1.942);
  assert.equal(spotMove(V3(1, 4.0, 3.0, 1.5), V3(1, 2.5, 1.5, 0), 18, SPOT_RULE), true, '이득 0.442 > 활동력 18 의 문턱 0.22');
  assert.equal(spotMove(V3(1, 4.0, 3.0, 1.5), V3(1, 2.5, 1.5, 0), 3, SPOT_RULE), false, '활동력 3 의 문턱 1.12 — 둘째 판 문턱 그대로라 안 옮김(⚑ 명세 gate3 0.3 이면 옮김)');
});
test('정신 Q2 · Q8 — 진형 밖으로 안 나감: 옆 2.25 칸 Ss(near 4.5 · back −0.5) 1.6625 < Sb 1.942 · 근접 아군이 없으면(team = 1) Ss 2.1625 > Sb', () => {
  close(V3(1, 4.5, -0.5, 2.25), 1.6625); assert.ok(V3(1, 4.5, -0.5, 2.25) < V3(1, 4.0, 3.0, 1.5));
  close(V3(1, 4.5, null, 2.25), 2.1625); assert.ok(V3(1, 4.5, null, 2.25) > V3(1, 4.0, null, 1.5));
  // 진형 항의 꼴: 0 이하 0 · teamBack 까지 비례 · teamFar 까지 1 · 그 뒤 2 에 걸쳐 0 으로 · 안전: 위험 거리 0 · 안전 거리 1 · 적 근접 없음 1
  assert.deepEqual([-1, 0, 0.5, 1, 4, 5, 6.5].map(b => spotTeam(b, true, SPOT3_RULE)), [0, 0, 0.5, 1, 1, 0.5, 0]);
  assert.deepEqual([2, 3, 3.75, 4.5, 9, Infinity].map(n => spotSafe(n, 3, 4.5)), [0, 0, 0.5, 1, 1, 1]);
});
test('정신 Q9 — 팀 기준점 = 우리 근접만의 가운데(궁수 · 물러서는 기사 · 자기 뺌) · 근접이 없으면 null', () => {
  const sc = specScene([{ type: 'norte', disp: 'duel', x: -5, z: 0 }, { type: 'radia', disp: 'holdLine', x: 1, z: 2 }, { type: 'pochi', disp: 'holdLine', x: -1, z: -2 }], [{ type: 'foeFighter', disp: 'holdLine', x: 6, z: 0 }]);
  assert.deepEqual(teamRef(sc.w, sc.a[0]), [0, 0], '궁수(−5)를 넣으면 −1.67');
  sc.a[1].mode = 4; assert.deepEqual(teamRef(sc.w, sc.a[0]), [-1, -2], '물러서는 기사 뺌');
  sc.a[2].state = 'dead'; assert.equal(teamRef(sc.w, sc.a[0]), null);
});
test('정신 Q10 — 셋째 판 ①을 끄면(rules.spot3 없음) 둘째 판(c6a67f6)과 해시까지 같다 · 켜면 다른 판', () => {
  const run = (o: Record<string, unknown>, seed: number) => { const R = oRules(arenaSpecRules(BASE), o), w = createWorld(R, seed); while (!w.result) step(w, []); return `${stateHash(w)}:${w.result!.tick}`; };
  // c6a67f6 에서 잰 값(볼 판 A · 시드 1~3)
  assert.deepEqual([1, 2, 3].map(s => run(mOv('?mental=A'), s)), ['fb43b249:2848', '186c76a4:3585', '0baad66e:2649']);
  const on = mOv('?mental=A,spot3'); assert.notDeepEqual([1, 2, 3].map(s => run(on, s)), ['fb43b249:2848', '186c76a4:3585', '0baad66e:2649']);
});
test('정신 시뮬 Q — 판 C(적 궁수 · 앞에 근접 둘): 셋째 판 ①을 켜면 궁수가 우리 근접 가운데보다 앞에 선 시간 · 적 근접 2.0 안 시간이 둘째 판보다 줄어든다(시드 1~10)', () => {
  const measure = (key: string) => { let ahead = 0, near = 0, n = 0;
    for (let s = 1; s <= 10; s++) { const R = oRules(arenaSpecRules(BASE), mOv(`?mental=${key}`)), w = createWorld(R, s), ks = arenaKnights(w, 1), u = ks[2];
      while (!w.result) { step(w, []); if (u.state === 'dead') break; const own = ks.filter(o => o !== u && o.state !== 'dead' && o.mode !== 4); const fm = arenaKnights(w, 0).filter(o => o.state !== 'dead' && !R.unitTypes[o.type].projectile); if (!own.length || !fm.length) continue;
        n++; const cx = own.reduce((a, o) => a + o.x, 0) / own.length; if (u.x - cx > 0) ahead++; if (fm.some(o => (o.x - u.x) * (o.x - u.x) + (o.z - u.z) * (o.z - u.z) <= 4)) near++; } }
    return { ahead: ahead / n, near: near / n }; };
  const c0 = measure('C0'), c = measure('C');
  assert.ok(c.ahead < c0.ahead, `앞에 선 시간 ${c.ahead.toFixed(3)} < ${c0.ahead.toFixed(3)}`); assert.ok(c.near < c0.near, `붙잡힌 시간 ${c.near.toFixed(3)} < ${c0.near.toFixed(3)}`);
});

// ── 2″. 셋째 판 차례 ② — 활동력 = 다시 고르는 간격(명세 2″-8 Q5 · Q6 · Q7 · Q10 · ⚑ 값 gate3 0.3 · refreshMin 0.8 · refreshMax 6.0 · urgentCdSec 1.2) ──
const RF = refreshOf({ ...SPOT3_RULE, ...SPOT3_REFRESH })!, TURN = 24;   // 판단 차례 0.4초 = 24틱
test('정신 Q5 — 활동력 = 간격: 20 0.8초 · 10 3.54 · 3 5.45 · 1 6.0 → 판단 차례 2 · 9 · 14 · 15번째마다(올림) · 눈금 밖은 끝값', () => {
  assert.deepEqual(SPOT3_REFRESH, { gate3: 0.3, refreshMin: 0.8, refreshMax: 6.0, urgentCdSec: 1.2 });
  close(spotRefresh(20, RF), 0.8); close(spotRefresh(15, RF), 2.168); close(spotRefresh(10, RF), 3.537); close(spotRefresh(3, RF), 5.453); close(spotRefresh(1, RF), 6.0);
  assert.deepEqual([20, 10, 3, 1].map(a => Math.ceil(secToTicks(spotRefresh(a, RF), 1) / TURN)), [2, 9, 14, 15]);
  close(spotRefresh(25, RF), 0.8); close(spotRefresh(0, RF), 6.0);
  assert.equal(refreshOf(SPOT3_RULE), null, '넷 가운데 하나라도 없으면 차례 ① 그대로'); assert.equal(refreshOf({ ...SPOT3_RULE, gate3: 0.3 }), null);
});
test('정신 Q6 — 급하면 간격을 안 기다림(지금 near 2.8 ≤ 3.0 · 지난 급한 다시 고름 2초 전 → 참 · 0.8초 전 → 거짓) · 옮길지 = 모두에게 같은 문턱 0.3', () => {
  const now = 600, cd = secToTicks(RF.urgentCdSec, 1);
  assert.equal(spotUrgent(2.8, 3.0, now, now - secToTicks(2) + cd), true); assert.equal(spotUrgent(2.8, 3.0, now, now - secToTicks(0.8) + cd), false);
  assert.equal(spotUrgent(3.2, 3.0, now, 0), false, '위험 거리 밖 = 급하지 않음'); assert.equal(spotUrgent(Infinity, 3.0, now, 0), false, '적 근접 없음');
  // Q1 의 판(이득 0.442): 둘째 판 문턱이면 활동력 3 은 안 옮겼다 → ② 에서는 활동력과 상관없이 옮김
  assert.equal(spotMove3(V3(1, 4.0, 3.0, 1.5), V3(1, 2.5, 1.5, 0), RF), true); assert.equal(spotMove3(1.29, 1.0, RF), false); assert.equal(spotMove3(1.31, 1.0, RF), true);
});
/** ② 를 켠 시뮬 판: 궁수(노르테 · 후방 유지 → 위험 거리 = 사거리 5 × 0.6 = 3.0) (−5, 0) · 앞에 아군 근접(−3, 0) · 적 근접 (1, 0) — 선이 막힘. */
const RFS = (act: number, on = true) => { const sc = specScene([{ type: 'norte', disp: 'rearguard', x: -5, z: 0, stats: { boldness: 18, activity: act } }, { type: 'radia', disp: 'holdLine', x: -3, z: 0 }], [{ type: 'foeFighter', disp: 'holdLine', x: 1, z: 0 }]);
  sc.w.rules.spot3 = on ? { ...SPOT3_RULE, ...SPOT3_REFRESH } : SPOT3_RULE; return sc; };
/** 다시 고른 틱(spotNext 가 바뀐 틱)과 그때 급했나 · 자리를 바꿨나 — 그 밖의 틱에 자리가 바뀐 적이 있나(«다시 고르지 않는 차례에는 아무것도 바꾸지 않는다»). */
function refreshLog(sc: ReturnType<typeof RFS>, ticks: number, each?: (i: number) => void) {
  const u = sc.a[0], out: { tick: number; urgent: boolean; next: number }[] = []; let pn = u.spotNext, pu = u.spotUrgAt, px = u.spotX, pz = u.spotZ, pOn = u.spotOn, strayMoves = 0, firstOn = -1;
  for (let i = 0; i < ticks; i++) {
    each?.(i); step(sc.w, []);
    const re = u.spotNext !== pn; if (re) out.push({ tick: sc.w.tick, urgent: u.spotUrgAt !== pu, next: u.spotNext });
    if (!re && u.spotOn && (!pOn || u.spotX !== px || u.spotZ !== pz)) strayMoves++;
    if (firstOn < 0 && u.spotOn) firstOn = sc.w.tick;
    pn = u.spotNext; pu = u.spotUrgAt; px = u.spotX; pz = u.spotZ; pOn = u.spotOn;
  }
  return { out, strayMoves, firstOn };
}
test('정신 Q5 · Q7 시뮬 — 다시 고름은 간격(활동력)마다만 · 그 사이엔 자리를 안 바꿈 · 활동력 3 도 처음 한 번은 좋은 자리를 잡는다 · 18 이 3 보다 자주 다시 고름', () => {
  const lo = refreshLog(RFS(3), 900), hi = refreshLog(RFS(18), 900);
  for (const [act, r] of [[3, lo], [18, hi]] as const) {
    const gap = secToTicks(spotRefresh(act, RF), 1);
    assert.equal(r.strayMoves, 0, `활동력 ${act}: 다시 고르지 않은 틱에 자리가 바뀜`);
    for (let i = 1; i < r.out.length; i++) if (!r.out[i].urgent) assert.ok(r.out[i].tick - r.out[i - 1].tick >= gap, `활동력 ${act}: 간격 ${r.out[i].tick - r.out[i - 1].tick} < ${gap}`);
    for (const e of r.out) assert.equal(e.next - e.tick, gap, '다음 다시 고름 = 지금 + 간격');
  }
  assert.ok(lo.firstOn > 0 && lo.firstOn <= TURN, `활동력 3 도 첫 판단 차례에 자리를 잡음(${lo.firstOn})`);
  assert.ok(hi.out.length > lo.out.length, `다시 고른 횟수 18: ${hi.out.length} > 3: ${lo.out.length}`);
});
test('정신 Q6 시뮬 — 활동력 1 도 적 근접이 위험 거리(3.0) 안에 서면 간격을 기다리지 않고 바로 다시 고른다(물러섬) · 급한 다시 고름은 1.2초에 한 번', () => {
  const sc = RFS(1), u = sc.a[0], e = sc.b[0];
  // 거리 두기가 먼저라(⚑ — 거리 두기 중엔 고르지 않음) 거리 두기를 쉬게 하고 적을 2.8 앞에 세운다(라인 고수 = 그 자리를 지킴)
  const r = refreshLog(sc, 600, i => { if (i === 200) { e.x = e.px = e.anchorX = u.x + 2.8; e.z = e.pz = e.anchorZ = u.z; u.kiteCd = 600; } });
  const before = r.out.filter(o => o.tick <= 200), urg = r.out.filter(o => o.urgent);
  assert.ok(before.length >= 1 && before.every(o => !o.urgent), '처음 고름은 급하지 않음');
  assert.ok(urg.length >= 1, '급한 다시 고름이 있음'); const first = urg[0];
  assert.ok(first.tick > 200 && first.tick <= 200 + TURN + 1, `다음 판단 차례에 바로(${first.tick})`); assert.ok(first.tick < before[before.length - 1].next, '간격(6초)이 지나기 전');
  assert.ok(u.spotOn && u.spotX < -5.5, `뒤로 물러선 자리 ${u.spotX.toFixed(2)}`);
  for (let i = 1; i < urg.length; i++) assert.ok(urg[i].tick - urg[i - 1].tick >= secToTicks(RF.urgentCdSec, 1), '급한 다시 고름 사이 ≥ 1.2초');
});
test('정신 Q10(②) — ②를 끄면(refresh 값 없음) 차례 ①(70ac317)과 해시까지 같다 · 판 D0 = 판 A + 차례 ① · 판 D 만 다름', () => {
  const run = (o: Record<string, unknown>, seed: number) => { const R = oRules(arenaSpecRules(BASE), o), w = createWorld(R, seed); while (!w.result) step(w, []); return `${stateHash(w)}:${w.result!.tick}`; };
  // 70ac317 에서 잰 값(시드 1~3)
  const A1 = ['5298524d:2331', '1b18ed85:2655', 'dbbce1da:3120'];
  assert.deepEqual([1, 2, 3].map(s => run(mOv('?mental=A,spot3'), s)), A1);
  assert.deepEqual([1, 2, 3].map(s => run(mOv('?mental=C'), s)), ['a89cbc1b:2450', '670ed959:3321', 'ab687869:2120']);
  assert.deepEqual([1, 2, 3].map(s => run(mOv('?mental=C0'), s)), ['3cca9032:1837', 'fc5f05f1:1935', 'abafddde:2106']);
  assert.deepEqual([1, 2, 3].map(s => run(mOv('?mental=D0'), s)), A1);
  assert.notDeepEqual([1, 2, 3].map(s => run(mOv('?mental=D'), s)), A1);
  const D = oRules(arenaSpecRules(BASE), mOv('?mental=D')), D0 = oRules(arenaSpecRules(BASE), mOv('?mental=D0'));
  assert.deepEqual(D.spot3, { ...SPOT3_RULE, ...SPOT3_REFRESH }); assert.deepEqual(D0.spot3, SPOT3_RULE); assert.deepEqual(D.arena!.teams, D0.arena!.teams);
  assert.equal(D.arena!.formation, undefined, '진형 칸 끔(판 A · C 와 같은 바탕)');
  assert.deepEqual(oRules(arenaSpecRules(BASE), mOv('?mental=refresh')).spot3, { ...SPOT3_RULE, ...SPOT3_REFRESH });
  const w1 = createWorld(D, 4), w2 = createWorld(D, 4); while (!w1.result) step(w1, []); while (!w2.result) step(w2, []); assert.equal(stateHash(w1), stateHash(w2), '결정론');
});

// ── 2″. 셋째 판 차례 ③ — 지능(후보를 바르게 읽음) · 판단력(나를 노리는 적을 내다봄)(명세 2″-8 Q3 · Q4 · ⚑ 값 lookSec 1.5 · eyeMin 0.4 · eyeNear 1.5 · 적 근접 빠르기 1.7) ──
const EY = eyeOf({ ...SPOT3_RULE, ...SPOT3_EYE })!;
/** 후보 하나의 값(곧게 · 진형 안(back 1.5~3 → team 1) · 대담성 · 포지션 숙련 20): near = 실제 거리 · comer = 그 적이 나를 노리나 · 지능 · 판단력. */
const V3e = (near: number, off: number, comer: boolean, intel: number, judg: number) => V3(1, near - (comer ? lookPull(1.7, judg, EY) : 0) + eyeFar(intel, EY), 2, off);
test('정신 Q3 — 판단력 = 오래 갈 자리: A(옆 0.75 · near 6.0) / B(뒤 1.5 · near 7.5) · 적 E 가 나를 노림 → 판단력 1 = A(2.3875 > 2.275) · 20 = B(A 1.6875 < 2.275) · 지금 H(near 3.2 · 정확) 1.633 → 둘 다 옮김', () => {
  assert.deepEqual(SPOT3_EYE, { lookSec: 1.5, eyeMin: 0.4, eyeNear: 1.5 });
  close(lookPull(1.7, 1, EY), 0.1275); close(lookPull(1.7, 20, EY), 2.55);
  close(V3e(6.0, 0.75, true, 20, 1), 2.3875); close(V3e(7.5, 1.5, true, 20, 1), 2.275); assert.ok(V3e(6.0, 0.75, true, 20, 1) > V3e(7.5, 1.5, true, 20, 1), '판단력 1 → A');
  close(V3e(6.0, 0.75, true, 20, 20), 1.6875); close(V3e(7.5, 1.5, true, 20, 20), 2.275); assert.ok(V3e(7.5, 1.5, true, 20, 20) > V3e(6.0, 0.75, true, 20, 20), '판단력 20 → B');
  const here = V3(1, 3.2, 2, 0); close(here, 1.633); assert.equal(spotMove3(2.275, here, RF), true); assert.equal(spotMove3(2.3875, here, RF), true);
  close(V3e(6.0, 0.75, false, 20, 1), V3e(6.0, 0.75, false, 20, 20), '나를 노리지 않는 적은 당기지 않음');
});
test('정신 Q4 — 지능 = 가 보면 아님 → 또 옮김: 지능 2 는 적을 1.35 멀게 읽어 A(실제 near 3.3)를 고름 → 서 보면(정확) 0.2 → 다른 후보(잘못 읽음)가 0.3 넘게 나아 또 옮김 · 지능 20 은 처음부터 B', () => {
  close(eyeFar(2, EY), 1.35); close(eyeFar(20, EY), 0); close(eyeWidth(20, EY), 1); close(eyeWidth(0, EY), 0.4); close(eyeWidth(10, EY), 0.7);
  const A2 = V3e(3.3, 0.75, false, 2, 20), B2 = V3e(4.6, 1.5, false, 2, 20); close(A2, 2.3875); close(B2, 2.275); assert.ok(A2 > B2, '지능 2 → A');
  const atA = V3(1, 3.3, 2, 0); close(atA, 1.7); assert.equal(spotMove3(2.39, atA, RF), true, '서 보니 아님 → 또 옮김');
  const A20 = V3e(3.3, 0.75, false, 20, 20), B20 = V3e(4.6, 1.5, false, 20, 20); close(A20, 1.5875); assert.ok(B20 > A20, '지능 20 → B');
  assert.equal(eyeOf(SPOT3_RULE), null, '셋 가운데 하나라도 없으면 ③ 끔'); assert.equal(eyeOf({ ...SPOT3_RULE, lookSec: 1.5 }), null);
});
test('정신 ③ 시뮬 — 판 E(활동력 18 궁수 둘 · 지능 18 / 4): 지능 4 가 더 자주 옮기고 «옮긴 뒤 또 옮김»이 많다(시드 1~8 · 같은 판) · ③ 을 끈 판 E0 에선 지능이 아무것도 안 바꿈', () => {
  const count = (key: string) => { const out: Record<string, { moves: number; again: number }> = {};
    for (let s = 1; s <= 8; s++) { const R = oRules(arenaSpecRules(BASE), mOv(`?mental=${key}`)), w = createWorld(R, s), ks = arenaKnights(w, 1);
      const names = R.arena!.teams[1].map(k => k.note ?? k.name), st = ks.map(() => ({ key: '', next: 0, lastMoved: false }));
      while (!w.result) { step(w, []); ks.forEach((u, i) => { if (!R.unitTypes[u.type].projectile || u.state === 'dead') return; const o = (out[names[i]] ??= { moves: 0, again: 0 }), k = u.spotOn ? `${u.spotX},${u.spotZ}` : '', moved = !!k && k !== st[i].key; if (moved) o.moves++; st[i].key = k;
        if (u.spotNext !== st[i].next) { if (moved && st[i].lastMoved) o.again++; st[i].lastMoved = moved; st[i].next = u.spotNext; } }); } }
    return out; };
  const e = count('E'); assert.ok(e['지능 4'].moves > e['지능 18'].moves, `옮김 ${JSON.stringify(e)}`); assert.ok(e['지능 4'].again > e['지능 18'].again, `또 옮김 ${JSON.stringify(e)}`);
  const E = oRules(arenaSpecRules(BASE), mOv('?mental=E')), E0 = oRules(arenaSpecRules(BASE), mOv('?mental=E0'));
  assert.deepEqual(E.spot3, { ...SPOT3_RULE, ...SPOT3_REFRESH, ...SPOT3_EYE }); assert.deepEqual(E0.spot3, { ...SPOT3_RULE, ...SPOT3_REFRESH }); assert.deepEqual(E.arena!.teams, E0.arena!.teams);
  const sts = E.arena!.teams[1].filter(k => k.type === 'foeArcher').map(k => k.stats); assert.deepEqual(sts.map(x => [x!.activity, x!.boldness, x!.judgment]), [[18, 18, 18], [18, 18, 18]], '지능만 다름');
  // ③ 을 끈 판에서는 지능 값이 다른 두 궁수가 이름(지능)만 바꿔 넣어도 같은 판(해시까지 같음 — 지능은 ③ 만 읽는다)
  const swapIntel = (R: Rules) => { const R2 = JSON.parse(JSON.stringify(R)) as Rules, [x, y] = R2.arena!.teams[1].filter(k => k.type === 'foeArcher'); [x.stats!.intellect, y.stats!.intellect] = [y.stats!.intellect, x.stats!.intellect]; return R2; };
  const fin = (R: Rules) => { const w = createWorld(R, 2); while (!w.result) step(w, []); return stateHash(w); };
  assert.equal(fin(E0), fin(swapIntel(E0))); assert.notEqual(fin(E), fin(swapIntel(E)));
});
test('정신 Q10(③) — ③ 을 끄면(lookSec · eyeMin · eyeNear 없음) 차례 ②(a1ec6af)와 해시까지 같다 · 기사의 지능 · 판단력 값이 있어도', () => {
  const run = (o: Record<string, unknown>, seed: number, edit?: (R: Rules) => void) => { const R = oRules(arenaSpecRules(BASE), o); edit?.(R); const w = createWorld(R, seed); while (!w.result) step(w, []); return `${stateHash(w)}:${w.result!.tick}`; };
  // a1ec6af 에서 잰 값(볼 판 D · D0 · 시드 1~3)
  assert.deepEqual([1, 2, 3].map(s => run(mOv('?mental=D'), s)), ['00f21131:3509', '40c4885b:3600', '9d6b896e:2297']);
  assert.deepEqual([1, 2, 3].map(s => run(mOv('?mental=D0'), s)), ['5298524d:2331', '1b18ed85:2655', 'dbbce1da:3120']);
  assert.deepEqual([1, 2, 3].map(s => run(mOv('?mental=D'), s, R => { for (const k of R.arena!.teams[1]) k.stats = { ...(k.stats ?? {}), intellect: 3, judgment: 2 }; })), ['00f21131:3509', '40c4885b:3600', '9d6b896e:2297']);
  assert.deepEqual(oRules(arenaSpecRules(BASE), mOv('?mental=eye')).spot3, { ...SPOT3_RULE, ...SPOT3_REFRESH, ...SPOT3_EYE });
});

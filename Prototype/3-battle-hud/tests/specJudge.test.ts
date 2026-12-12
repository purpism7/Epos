// 판단 6단계 명세 ⑤ 시험 20개(Epos/Docs/20_시스템/판단-6단계-명세-한장.md) — 명세 기준 구현 src/sim/judge.ts 로 손 계산 값을 그대로 맞춘다.
// 규칙 값은 손으로 적지 않고 v0 데이터(arena.json + 명세 맞춤 덮개 arenaSpec.json)에서 읽는다(jRulesFrom) — 그래서 이 시험은 «v0 데이터 = 명세 값»도 함께 본다.
// 눈금: 판단력 1~20 🔵(2026-11-16) — 명세 시험 14 · 15 의 «판단력 80 · 10»(옛 0~100 가정) = 16 · 2(옛 → 새 대조: 02_시스템설계/명세-시험-대조-2026-11-16.md).
// 상성 축은 명세 시험에 없어 끈다(affinity 없음 = 옛 축 9개). 점수 비교는 ±0.05(명세 ⑤ 공통).
import test from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { arenaSpecRules } from '../src/game/arenaRules.ts';
import { EVENT_KEYS, generate, holdOrFire, jRulesFrom, perceive, resolve, score, stepJudgment, type JAxis, type JKnight, type JRules, type JState, type Strike, type Vec } from '../src/sim/judge.ts';
import { createRng, next } from '../src/sim/rng.ts';

const SPEC = arenaSpecRules(rulesJson as unknown as Rules);
const RULES: JRules = { ...jRulesFrom(SPEC), affinity: undefined };
const close = (a: number, b: number, m = '') => assert.ok(Math.abs(a - b) <= 0.05, `${m} ${a} ≈ ${b}`);

type KOpt = Partial<JKnight> & { id: number };
const K = (o: KOpt): JKnight => ({ team: 1, disposition: 'duel', stats: { judgment: 10 }, hp: 100, hpMax: 100, pos: [0, 0], anchor: o.pos ?? [0, 0], meleeRange: 0.9, attackRange: 0.9, radius: 0.45, ranged: false, targetId: -1, lastReason: null, decideAt: 0, retreatCdUntil: 0, ...o });
const ME = (o: Partial<JKnight> = {}): JKnight => K({ id: 0, team: 0, ...o });
const S = (ks: JKnight[], o: Partial<JState> = {}): JState => ({ tick: 600, timeLeftFrac: 1, field: { halfW: 8, halfD: 6 }, policy: ['flex', 'flex'], knights: ks, rngDraws: 0, ...o });
const Z = { cluster: 0, depth: 0, allyThreat: 0, strength: 0 };
type Given = Record<number, Partial<Record<JAxis, number>> & { ultAimCount?: number }>;
/** 한 기사 판단 1→4 (방침 = state.policy[팀]). */
function judge(st: JState, given: Given = {}, id = 0) {
  const k = st.knights.find(x => x.id === id)!, pol = RULES.policies?.[st.policy[k.team]] ?? {};
  const g: Given = {}; for (const e of st.knights) if (e.team !== k.team) g[e.id] = { ...Z, ...(given[e.id] ?? {}) };
  const p = perceive(st, id, RULES, g), c = generate(p, k, RULES, pol), r = score(c, p, k, RULES, pol), d = holdOrFire(r, p, k, RULES);
  return { p, c, r, d, of: (kind: string, t: number) => r.find(q => q.kind === kind && q.targetId === t)?.score };
}
const at = (x: number, z = 0): Vec => [x, z];

test('명세 대조 0 — v0 데이터 = 명세 값(⑥ 임시값 표): 판단 주기 0.4 · margin 5 · 기본 축 1.0/0.3/0.2 · 물러섬 1.5/0.15 · 맞붙음 여유 0.1 · 아낌 3초 · 성향 10종 곱·더함·구역·문턱', () => {
  assert.equal(RULES.decisionSec, 0.4); close(RULES.margin, 5); assert.deepEqual(RULES.axes.base, { dist: 1, hpLack: 0.3, keep: 0.2 });
  assert.equal(RULES.retreat.triggerDist, 1.5); assert.equal(RULES.retreat.baseHp, 0.15); assert.equal(RULES.counter.slack, 0.1); assert.equal(RULES.skill.saveSec, 3);
  const D = RULES.dispositions;
  assert.equal(D.duel.wMul?.keep, 4); assert.equal(D.duel.wAdd?.strength, 1.2); assert.equal(D.protect.wMul?.dist, 0.6); assert.equal(D.protect.wAdd?.allyThreat, 1.5); assert.equal(D.protect.threatRadius, 2.5);
  assert.equal(D.rearguard.wAdd?.ranged, 0.6); assert.equal(D.rearguard.engageRadius, 2.5); assert.equal(D.breakthrough.wMul?.dist, 0.4); assert.equal(D.breakthrough.wAdd?.depth, 1.5); assert.equal(D.breakthrough.trait?.chase, 25);
  assert.equal(D.evasive.retreatHp, 0.35); assert.equal(D.aoe.wAdd?.cluster, 1.2); assert.equal(D.aoe.ultMin, 2); assert.equal(D.aoe.ultWaitSec, 8); assert.equal(D.saveSkill.saveHp, 0.4); assert.equal(D.saveSkill.saveTimeFrac, 0.25);
  assert.equal(D.noRetreat.noRetreat, true); assert.equal(D.noRetreat.wMul?.keep, 1.5); assert.equal(D.pursuit.wAdd?.fleeing, 1.5); assert.equal(D.pursuit.trait?.chaseFleeing, 25); assert.equal(D.holdLine.anchorRadius, 2.0); assert.equal(D.holdLine.wMul?.dist, 1.2);
});

test('판단 1 — 결투 선호: A = 60.6 · B = 50.0 → attack A · 이유 duel (성향 가중을 빼면 A 53.3 < B 70.0 → B)', () => {
  const st = S([ME({ disposition: 'duel' }), K({ id: 3, pos: at(4) }), K({ id: 4, pos: at(2), hp: 25, hpMax: 50 })]);
  const j = judge(st, { 3: { strength: 1 }, 4: { strength: 0.5 } });
  close(j.of('attack', 3)!, 60.6); close(j.of('attack', 4)!, 50.0);
  assert.equal(j.d.action, 'attack'); assert.equal(j.d.targetId, 3); assert.equal(j.d.reason, 'duel');
  const plain = judge(S([ME({ disposition: 'evasive' }), K({ id: 3, pos: at(4) }), K({ id: 4, pos: at(2), hp: 25, hpMax: 50 })]));
  close(plain.of('attack', 3)!, 53.3); close(plain.of('attack', 4)!, 70.0); assert.equal(plain.d.targetId, 4);
});

test('판단 2 — 보호 우선: 약한 아군 = 메이지(1.0×0.5 < 0.8) · 폭 = 메이지 둘레 2.5 → A 70.7 · B 는 후보 아님 · 이유 protect', () => {
  const mage = K({ id: 1, team: 0, pos: at(5), ranged: true, attackRange: 3.5 }), lancer = K({ id: 2, team: 0, pos: at(-3), hp: 80 });
  const st = S([ME({ disposition: 'protect' }), mage, lancer, K({ id: 3, pos: [4.775, Math.sqrt(25 - 4.775 * 4.775)] }), K({ id: 4, pos: at(-1) })]);
  const j = judge(st, { 3: { allyThreat: 1 - 1.5 / 20 }, 4: { allyThreat: 1 - 6 / 20 } });
  assert.equal(j.p.weakAllyId, 1); close(j.p.enemies.find(e => e.id === 3)!.dWeak, 1.5); close(j.p.enemies.find(e => e.id === 4)!.dWeak, 6);
  assert.equal(j.of('attack', 4), undefined, 'B 는 후보가 아니다'); close(j.of('attack', 3)!, 70.7);
  assert.equal(j.d.action, 'attack'); assert.equal(j.d.targetId, 3); assert.equal(j.d.reason, 'protect');
});

test('판단 3 — 후방 유지(원거리 · 사거리 3.5): A 42.9 · B 69.0 → attack B · 이유 ranged', () => {
  const st = S([ME({ disposition: 'rearguard', ranged: true, attackRange: 3.5 }), K({ id: 3, pos: at(2) }), K({ id: 4, pos: at(3), ranged: true, attackRange: 3.5 })]);
  const j = judge(st);
  close(j.of('attack', 3)!, 42.9); close(j.of('attack', 4)!, 69.0); assert.equal(j.d.targetId, 4); assert.equal(j.d.reason, 'ranged');
});

test('판단 4 — 전방 돌파: A 14.2 · B 73.3 → attack B · 이유 backline', () => {
  const j = judge(S([ME({ disposition: 'breakthrough' }), K({ id: 3, pos: at(3) }), K({ id: 4, pos: at(7) })]), { 3: { depth: 0 }, 4: { depth: 1 } });
  close(j.of('attack', 3)!, 14.2); close(j.of('attack', 4)!, 73.3); assert.equal(j.d.targetId, 4); assert.equal(j.d.reason, 'backline');
});

test('판단 5 — 위험 회피 랜서: 맞붙음 2.4 · hp 30% < 35% → retreat 100 > attack 83.3 (40% → attack · 결투 선호 30% → attack 56.1 · 결투 선호 10% → retreat)', () => {
  const me = (hp: number, disposition = 'evasive') => ME({ disposition, hp, meleeRange: 1.4, attackRange: 1.4, targetId: 3 });
  const foe = K({ id: 3, pos: at(2), hp: 50 });
  const a = judge(S([me(30), foe]));
  assert.equal(a.p.enemies[0].engaged, true); assert.equal(a.p.threat, true); close(a.of('attack', 3)!, 83.3);
  assert.equal(a.d.action, 'retreat'); assert.equal(a.d.reason, 'retreat'); close(a.d.score, 100);
  const b = judge(S([me(40), foe])); assert.equal(b.d.action, 'attack'); close(b.d.score, 83.3);
  const c = judge(S([me(30, 'duel'), foe]), { 3: { strength: 0 } }); assert.equal(c.d.action, 'attack'); close(c.d.score, 56.1);
  const d = judge(S([me(10, 'duel'), foe]), { 3: { strength: 0 } }); assert.equal(d.d.action, 'retreat');
});

test('판단 6 — 광역 스킬 선호(표적): A 48.1 · B 74.1 → attack B · 이유 cluster', () => {
  const j = judge(S([ME({ disposition: 'aoe' }), K({ id: 3, pos: at(2) }), K({ id: 4, pos: at(4) })]), { 3: { cluster: 1 / 3 }, 4: { cluster: 1 } });
  close(j.of('attack', 3)!, 48.1); close(j.of('attack', 4)!, 74.1); assert.equal(j.d.targetId, 4); assert.equal(j.d.reason, 'cluster');
});

const ULT = (o: Partial<{ cdSec: number; readySec: number; range: number }> = {}) => ({ id: 'smash', cdSec: 0, readySec: 0, range: 6, ...o });
const ACT = (o: Partial<{ cdSec: number; range: number }> = {}) => ({ id: 'pierce', cdSec: 0, range: 2.4, ...o });
test('판단 7 — 광역 스킬 선호(궁극기 때): ult B 134.1 → 1 < 2 · 3 < 8 → 보류 → attack B (8초면 ult · 2명이면 ult)', () => {
  const st = (readySec: number) => S([ME({ disposition: 'aoe', ult: ULT({ readySec }), active: ACT({ cdSec: 2 }) }), K({ id: 3, pos: at(2) }), K({ id: 4, pos: at(4) })]);
  const g = (n: number) => ({ 3: { cluster: 1 / 3 }, 4: { cluster: 1, ultAimCount: n } });
  const a = judge(st(3), g(1));
  close(a.of('ult', 4)!, 134.1); assert.equal(a.r[0].kind, 'ult'); assert.equal(a.d.action, 'attack'); assert.equal(a.d.targetId, 4); assert.equal(a.d.trace.hold, 'cluster');
  assert.equal(judge(st(8), g(1)).d.action, 'ult'); assert.equal(judge(st(3), g(2)).d.action, 'ult');
});

test('판단 8 — 스킬 아끼기: attack A 82.3 · ult A 142.3 → 0.55 > 0.40 · 3:3 · 0.60 > 0.25 → 보류 → attack A (A hp 40% → ult)', () => {
  const st = (hp: number, o: Partial<JState> = {}) => S([ME({ disposition: 'saveSkill', ult: ULT(), active: ACT({ cdSec: 2 }), targetId: 3 }), K({ id: 1, team: 0, pos: at(-3) }), K({ id: 2, team: 0, pos: at(-4) }), K({ id: 3, pos: at(2), hp }), K({ id: 4, pos: at(7) }), K({ id: 5, pos: at(7, 3) })], { timeLeftFrac: 0.6, ...o });
  const a = judge(st(55));
  close(a.of('attack', 3)!, 82.3); close(a.of('ult', 3)!, 142.3); assert.equal(a.d.action, 'attack'); assert.equal(a.d.targetId, 3); assert.equal(a.d.trace.hold, 'save');
  assert.equal(judge(st(40)).d.action, 'ult');
});

test('판단 9 — 후퇴 거부: hp 5% · 방어형(+0.1 · allyThreat +1.0) → 문턱 0 · A 81.15 → attack A (결투 선호면 0.25 > 0.05 → retreat · 유연형이어도 0.15 > 0.05 → retreat)', () => {
  const st = (disposition: string, pol = 'defend') => S([ME({ disposition, hp: 5, targetId: 3 }), K({ id: 3, pos: at(1), hp: 80 })], { policy: [pol, 'flex'] });
  assert.equal(RULES.policies!.defend.retreatHpAdd, 0.1); assert.equal(RULES.policies!.defend.w?.allyThreat, 1.0);
  const a = judge(st('noRetreat'), { 3: { allyThreat: 0.8 } });
  assert.ok(!a.c.some(c => c.kind === 'retreat'), 'retreat 후보 없음'); close(a.of('attack', 3)!, 81.15); assert.equal(a.d.action, 'attack');
  assert.equal(judge(st('duel'), { 3: { allyThreat: 0.8 } }).d.action, 'retreat');
  assert.equal(judge(st('duel', 'flex'), { 3: { allyThreat: 0.8 } }).d.action, 'retreat');
});

test('판단 10 — 추격 집착: A 31.1 · B 76.3 > 31.1 + 5 → attack B(표적 바꿈) · 이유 fleeing', () => {
  const j = judge(S([ME({ disposition: 'pursuit', targetId: 3 }), K({ id: 3, pos: at(1), hp: 90 }), K({ id: 4, pos: at(5), hp: 30, retreating: true })]));
  close(j.of('attack', 3)!, 31.1); close(j.of('attack', 4)!, 76.3); assert.equal(j.d.targetId, 4); assert.equal(j.d.reason, 'fleeing');
});

test('판단 11 — 라인 고수: 배치 자리 3.0 · 나 3.0 > 맞붙음 1.9 → stay(hold) (나에게서 1.8 → attack A 64.2 · 이유 counter)', () => {
  const a = judge(S([ME({ disposition: 'holdLine' }), K({ id: 3, pos: at(3) })]));
  assert.ok(!a.c.some(c => c.kind === 'attack' || c.kind === 'chase')); assert.equal(a.d.action, 'stay'); assert.equal(a.d.reason, 'hold');
  const b = judge(S([ME({ disposition: 'holdLine', pos: at(1.2), anchor: at(0) }), K({ id: 3, pos: at(3) })]));
  close(b.p.enemies[0].d, 1.8); close(b.of('attack', 3)!, 64.2); assert.equal(b.d.action, 'attack'); assert.equal(b.d.reason, 'counter');
});

test('판단 12 — 임무가 폭을 정함: leash 3 · 추격 불가 → attack A 45.5 · 이유 nearest (추격 허용이면 chase B 57.6 · 이유 duel)', () => {
  const R0 = RULES.missions!;
  const st = (m: string) => S([ME({ disposition: 'duel', mission: m }), K({ id: 3, pos: at(2) }), K({ id: 4, pos: at(6) })]);
  RULES.missions = { ...R0, t12no: { leash: 3, chase: false }, t12ok: { leash: 3, chase: true } };
  try {
    const a = judge(st('t12no'), { 3: { strength: 0.5 }, 4: { strength: 1 } });
    assert.ok(!a.c.some(c => c.kind === 'chase')); close(a.of('attack', 3)!, 45.5); assert.equal(a.d.targetId, 3); assert.equal(a.d.reason, 'nearest');
    const b = judge(st('t12ok'), { 3: { strength: 0.5 }, 4: { strength: 1 } });
    close(b.of('chase', 4)!, 57.6); assert.equal(b.d.action, 'chase'); assert.equal(b.d.targetId, 4); assert.equal(b.d.reason, 'duel');
  } finally { RULES.missions = R0; }
});

test('판단 13 — 점수식 3항 + 히스테리시스: attack A 52.9 · chase B 50.0 + 25 = 75.0 > 57.9 → chase B · 이유 backline (가산 0 → A 유지 · 추격 불가 → A)', () => {
  const R0 = RULES.missions!, T0 = RULES.dispositions.breakthrough.trait;
  RULES.missions = { ...R0, t13: { leash: 3, chase: true }, t13no: { leash: 3, chase: false } };
  const st = (m: string) => S([ME({ disposition: 'breakthrough', mission: m, targetId: 3 }), K({ id: 3, pos: at(1), hp: 20 }), K({ id: 4, pos: at(5) })]);
  const g = { 3: { depth: 0.3 }, 4: { depth: 0.6 } };
  try {
    const a = judge(st('t13'), g);
    close(a.of('attack', 3)!, 52.9); const ch = a.r.find(q => q.kind === 'chase')!; close(ch.base, 50.0); assert.equal(ch.trait, 25); close(ch.score, 75.0);
    assert.equal(a.d.action, 'chase'); assert.equal(a.d.targetId, 4); assert.equal(a.d.reason, 'backline');
    RULES.dispositions.breakthrough.trait = { chase: 0 };
    const b = judge(st('t13'), g); assert.equal(b.d.action, 'attack'); assert.equal(b.d.targetId, 3);
    RULES.dispositions.breakthrough.trait = T0;
    const c = judge(st('t13no'), g); assert.ok(!c.c.some(x => x.kind === 'chase')); assert.equal(c.d.action, 'attack'); close(c.d.score, 52.9);
  } finally { RULES.missions = R0; RULES.dispositions.breakthrough.trait = T0; }
});

const LANCER14 = (judgment: number, ultCd: number) => S([ME({ disposition: 'evasive', meleeRange: 1.4, attackRange: 1.4, targetId: 3, stats: { judgment }, ult: ULT({ cdSec: ultCd }), active: ACT() }), K({ id: 3, pos: at(2), hp: 50 })]);
test('판단 14 — 아낌(판단력 높음 16/20 = 옛 80/100): active 113.3 × (1 − 16/20 = 0.20) = 22.7 ≤ 83.3 → attack (궁극기 쿨 5초면 페널티 1 → active)', () => {
  const a = judge(LANCER14(16, 2));
  close(a.of('attack', 3)!, 83.3); close(a.of('active', 3)!, 113.3); assert.equal(a.d.action, 'attack'); assert.equal(a.d.trace.hold, 'reserve');
  close(a.of('active', 3)! * (1 - 16 / 20), 22.7);
  assert.equal(judge(LANCER14(16, 5)).d.action, 'active');
});

test('판단 15 — 아낌(판단력 낮음 2/20 = 옛 10/100): 113.3 × 0.90 = 102.0 > 83.3 → active(궁극기 직전에 써 버림 = 능력치 차이)', () => {
  const a = judge(LANCER14(2, 2));
  close(a.of('active', 3)! * (1 - 2 / 20), 102.0); assert.equal(a.d.action, 'active'); assert.equal(a.d.targetId, 3);
});

const STATE16 = () => S([ME(), K({ id: 1, team: 0, pos: at(-1) }), K({ id: 2, team: 0, pos: at(-2) }), K({ id: 3, pos: at(3) }), K({ id: 4, pos: at(4) })], { tick: 1 });
const STRIKES16: Strike[] = [{ src: 2, kind: 'ult', targets: [4, 3], dmg: 30 }, { src: 0, kind: 'basic', targets: [3], dmg: 14 }, { src: 1, kind: 'active', targets: [4], dmg: 14 }];
const hashOf = (o: unknown) => JSON.stringify(o);
test('판단 16 — 결정론(같은 시드 두 번): 착탄 4쌍 × 2 = 8번 · 순서 (0→3)(1→4)(2→3)(2→4) · 결과·해시·난수 상태 같음 · 착탄 없는 틱은 +0', () => {
  const run = () => { const rng = createRng(12345), r = stepJudgment(STATE16(), RULES, rng, { strikes: STRIKES16 }); return { r, rng: rng.state }; };
  const a = run(), b = run();
  assert.equal(a.r.nextState.rngDraws, 8); assert.deepEqual(a.r.outcomes.map(o => `${o.src}>${o.dst}`), ['0>3', '1>4', '2>3', '2>4']);
  assert.equal(hashOf(a.r), hashOf(b.r)); assert.equal(a.rng, b.rng);
  const rng = createRng(12345), c = stepJudgment(STATE16(), RULES, rng); assert.equal(c.nextState.rngDraws, 0); assert.equal(rng.state, createRng(12345).state);
});

test('판단 17 — 결정론(표현 켬/끔): 화면이 표현 난수를 몇 번 뽑든 시뮬 난수 상태·굴림 수·해시는 같다(시뮬 함수 입력에 표현 스위치가 없다)', () => {
  const sim1 = createRng(12345), view = createRng(999), a = stepJudgment(STATE16(), RULES, sim1, { strikes: STRIKES16 });
  for (let i = 0; i < 37; i++) next(view);   // ㉠ 화면이 이벤트를 받아 표현 난수로 그림
  const sim2 = createRng(12345), b = stepJudgment(STATE16(), RULES, sim2, { strikes: STRIKES16 });   // ㉡ 이벤트를 버림
  assert.equal(a.nextState.rngDraws, 8); assert.equal(b.nextState.rngDraws, 8); assert.equal(sim1.state, sim2.state); assert.equal(hashOf(a), hashOf(b));
  assert.equal(stepJudgment.length, 3, '묶는 함수 인자에 표현 스위치 자리가 없다(state · rules · rng + 입력)');
});

test('판단 18 — 금지선(성향은 능력치를 안 바꿈): 성향만 결투 → 추격으로 바꿔 같은 state·난수로 resolve → outcome 완전히 같음 · 판단 앞뒤 stats·hpMax·사거리 불변', () => {
  const st = (d: string) => S([ME({ disposition: d, stats: { judgment: 14 } }), K({ id: 3, pos: at(1) })]);
  const go = (d: string) => resolve([{ src: 0, kind: 'basic', targets: [3], dmg: 14 }], st(d), RULES, createRng(7));
  assert.deepEqual(go('duel'), go('pursuit')); assert.equal(go('duel').draws, 2);
  const s0 = st('pursuit'), before = hashOf(s0.knights[0]); const r = stepJudgment(s0, RULES, createRng(7));
  assert.equal(hashOf(s0.knights[0]), before, '입력 불변'); const k = r.nextState.knights[0];
  assert.deepEqual([k.stats, k.hpMax, k.meleeRange, k.attackRange], [s0.knights[0].stats, s0.knights[0].hpMax, s0.knights[0].meleeRange, s0.knights[0].attackRange]);
});

test('판단 19 — 금지선(HP 0 은 후보 없음): generate(X) = [] · action none · 이벤트 0 · 굴림 +0 · hp 0 인 적은 지각에 없음(3 − 1 = 2) · X 는 목록에 남는다', () => {
  const st = S([ME({ hp: 0 }), K({ id: 1, team: 0, pos: at(-1) }), K({ id: 3, pos: at(2) }), K({ id: 4, pos: at(3), hp: 0 }), K({ id: 5, pos: at(4) })]);
  const p = perceive(st, 0, RULES); assert.deepEqual(generate(p, st.knights[0], RULES), []);
  assert.equal(perceive(st, 1, RULES).enemies.length, 2);
  const r = stepJudgment(st, RULES, createRng(1));
  const d0 = r.decisions.find(d => d.knightId === 0)!; assert.equal(d0.action, 'none');
  assert.ok(!r.events.some(e => e.src === 0)); assert.equal(r.nextState.rngDraws, 0);
  assert.ok(!r.decisions.some(d => d.targetId === 4), 'hp 0 인 적을 겨눈 결정 없음'); assert.ok(r.nextState.knights.some(k => k.id === 0 && k.hp === 0));
});

test('판단 20 — 금지선(«아끼는 중» 이벤트 없음): 7 · 8 · 14 를 돌린 이벤트에 보류 키 0 · 목록 밖 키 0 · 보류한 틱에 행동·표적·이유가 그대로면 intent 새로 안 나감', () => {
  const runs: JState[] = [
    S([ME({ disposition: 'aoe', ult: ULT({ readySec: 3 }), active: ACT({ cdSec: 2 }) }), K({ id: 3, pos: at(2) }), K({ id: 4, pos: at(4) })]),
    S([ME({ disposition: 'saveSkill', ult: ULT(), active: ACT({ cdSec: 2 }), targetId: 3 }), K({ id: 3, pos: at(2), hp: 55 })], { timeLeftFrac: 0.6 }),
    LANCER14(16, 2),
  ];
  for (const st of runs) {
    const given = { [0]: Object.fromEntries(st.knights.filter(k => k.team === 1).map(k => [k.id, { ...Z }])) };
    const r = stepJudgment(st, RULES, createRng(3), { given });
    assert.ok(r.decisions[0].trace.hold, '보류가 일어났다(trace 에만)');
    for (const e of r.events) assert.ok(EVENT_KEYS.includes(e.key), `목록 밖 키 ${e.key}`);
    assert.ok(!r.events.some(e => /hold|save|reserve|cluster/i.test(e.key)));
    // 같은 결정이 이어지면 intent 없음
    const again = stepJudgment({ ...r.nextState, tick: r.nextState.tick + 30, knights: r.nextState.knights.map(k => ({ ...k, decideAt: 0 })) }, RULES, createRng(3), { given });
    assert.equal(again.decisions[0].action, r.decisions[0].action); assert.ok(!again.events.some(e => e.key === 'intent' && e.src === 0), '바뀐 것이 없으면 intent 없음');
  }
});

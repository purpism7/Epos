// 호응·연계 판정 명세 ⑤ 시험 15개(Epos/Docs/20_시스템/호응-연계-판정-명세-한장.md) — 명세 기준 구현 src/sim/judge.ts(C1 comboResponders · C2 comboApply)로.
// 규칙 값은 v0 시연 덮개(arenaBonds.json — 검 × 마법 특화 넓히기 near 4 · 검 × 창 범용 · 창 × 마법 꺼짐)와 rules.json 궁극기(smash · lanceCharge · barrier)에서 읽는다.
// 인물 키 = 기사 종류 키(호응 명세 «어긋난 곳» 1 — v0 는 종류마다 1명). 마법 기사의 보호형 궁극기 barrier 는 명세대로 «시험 입력».
import test from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import specJson from '../src/data/arenaSpec.json' with { type: 'json' };
import { arenaPlayRules, overlayRules } from '../src/game/arenaRules.ts';
import { comboApply, comboResponders, EVENT_KEYS, jRulesFrom, stepJudgment, type Fire, type JKnight, type JRules, type JState, type Strike, type Vec } from '../src/sim/judge.ts';
import { createRng } from '../src/sim/rng.ts';

// 시연 덮개(호응 규칙) + 명세 «새 값»(judgeSpec — 점수 눈금 등, 호응 판정엔 안 쓰임)만 빌림
const BASE = jRulesFrom(overlayRules(arenaPlayRules(rulesJson as unknown as Rules), { arena: { judgeSpec: specJson.arena.judgeSpec } }));
const RULES: JRules = { ...BASE, affinity: undefined };
const close = (a: number, b: number, m = '') => assert.ok(Math.abs(a - b) <= 1e-9, `${m} ${a} = ${b}`);
const SW = 'knightSword', LA = 'knightLance', MA = 'knightSorc';

const K = (o: Partial<JKnight> & { id: number }): JKnight => ({ team: 0, disposition: 'evasive', stats: { judgment: 10 }, hp: 100, hpMax: 100, pos: [0, 0], anchor: [0, 0], meleeRange: 0.9, attackRange: 0.9, radius: 0.45, ranged: false, targetId: -1, lastReason: null, decideAt: 99999, retreatCdUntil: 0, ...o });
const sword = (o: Partial<JKnight> = {}) => K({ id: 0, key: SW, pos: [0, 0], ult: { id: 'smash', cdSec: 0, readySec: 0, range: 6 }, ...o });
const lance = (pos: Vec, o: Partial<JKnight> = {}) => K({ id: 1, key: LA, pos, ult: { id: 'lanceCharge', cdSec: 0, readySec: 0, range: 6 }, ...o });
const mage = (pos: Vec, o: Partial<JKnight> = {}) => K({ id: 2, key: MA, pos, ranged: true, attackRange: 3.5, ult: { id: 'barrier', cdSec: 0, readySec: 0, range: 6 }, ...o });
const foe = (id: number, pos: Vec, o: Partial<JKnight> = {}) => K({ id, team: 1, key: 'foe', pos, ...o });
const S = (ks: JKnight[]): JState => ({ tick: 600, timeLeftFrac: 1, field: { halfW: 8, halfD: 6 }, policy: ['flex', 'flex'], knights: ks, rngDraws: 0 });
const F = (casterId = 0, ultId = 'smash', aim: Vec = [2, 0]): Fire => ({ casterId, ultId, aim, tick: 600 });
const brief = (ps: ReturnType<typeof comboResponders>) => ps.map(p => `${p.knightId}:${p.action}:${p.special}:${p.order}`);
const SPEC = 'resonance';

test('호응 0 — 데이터 대조(⑥): near 3.0 · 검×마법 4.0 · 따라 찍기 0.5 · 넓히기 1.5 · 상한 2 · 적 false · smash 1.6/30/30/3.4 · lanceCharge 0.6/26/26/2.2/종점 1.4 · barrier 2.0/45 · 분류(타격·타격·보호)', () => {
  const C = RULES.combo!, U = RULES.ults!;
  assert.deepEqual([C.near, C.followMul, C.widenMul, C.maxResponders, C.enemy], [3, 0.5, 1.5, 2, false]);
  assert.equal(RULES.bonds!.find(b => b.special)!.near, 4);
  assert.deepEqual([U.smash.radius, U.smash.dmg, U.smash.postureDmg, U.smash.knockback, U.smash.kind], [1.6, 30, 30, 3.4, 'strike']);
  assert.deepEqual([U.lanceCharge.radius, U.lanceCharge.dmg, U.lanceCharge.postureDmg, U.lanceCharge.knockback, U.lanceCharge.endRadius, U.lanceCharge.kind], [0.6, 26, 26, 2.2, 1.4, 'strike']);
  assert.deepEqual([U.barrier.radius, U.barrier.shield, U.barrier.kind], [2.0, 45, 'protect']);
});

test('호응 1 — 범용 따라 찍기: lance 2.0 ≤ 3.0 → follow · mage 6.0 > 4.0 → 없음 · 따라 찍기 주체 1 · 중심 (2,0) · 반경 1.6 · 피해 15 · 체간 15 · 밀침 1.7 · A 반경 그대로', () => {
  const st = S([sword(), lance([0, 2]), mage([0, 6])]), ps = comboResponders(F(), st, RULES), r = comboApply(F(), ps, st, RULES);
  assert.deepEqual(brief(ps), ['1:follow::0']);
  const s = r.strikes[0]; assert.equal(r.strikes.length, 1); assert.equal(s.src, 1); assert.equal(s.radius, 1.6); assert.equal(s.dmg, 15); assert.equal(s.postureDmg, 15); close(s.knockback!, 1.7);
  assert.equal(r.fireDef.radius, 1.6);
});

test('호응 2 — 특화 넓히기 + 따라 찍기: mage 3.5 ≤ 4.0 · 특화 먼저 → [mage widen resonance 0, lance follow 1] · A 반경 2.4 · A 피해 30 · 따라 찍기 반경 1.6 · 피해 15', () => {
  const st = S([sword(), lance([0, 2]), mage([0, -3.5])]), ps = comboResponders(F(), st, RULES), r = comboApply(F(), ps, st, RULES);
  assert.deepEqual(brief(ps), [`2:widen:${SPEC}:0`, '1:follow::1']);
  close(r.fireDef.radius, 2.4); assert.equal(r.fireDef.dmg, 30); assert.equal(r.strikes[0].radius, 1.6); assert.equal(r.strikes[0].dmg, 15);
});

test('호응 3 — 근처 경계 · 짝마다 near: lance 3.0 들어감 · 3.01 · 3.5 빠짐 / mage 4.0 들어감 · 4.01 빠짐 · 3.5 들어감', () => {
  const has = (k: JKnight, id: number) => comboResponders(F(), S([sword(), k]), RULES).some(p => p.knightId === id);
  assert.deepEqual([3.0, 3.01, 3.5].map(z => has(lance([0, z]), 1)), [true, false, false]);
  assert.deepEqual([-4.0, -4.01, -3.5].map(z => has(mage([0, z]), 2)), [true, false, true]);
});

test('호응 4 — 반대 방향 = 범용 · 꺼진 짝: mage barrier 발동 → sword 범용 widen(특화 \'\') · barrier 반경 3.0 · 보호막 45 · lance 1.0 이어도 없음 · 따라 찍기 0', () => {
  const st = S([sword({ pos: [2, 0] }), lance([1, 0]), mage([0, 0])]), f = F(2, 'barrier', [0, 0]), ps = comboResponders(f, st, RULES), r = comboApply(f, ps, st, RULES);
  assert.deepEqual(brief(ps), ['0:widen::0']); close(r.fireDef.radius, 3.0); assert.equal(r.fireDef.shield, 45); assert.equal(r.strikes.length, 0);
});

test('호응 5 — 관통 돌진의 따라 찍기: lance 발동(조준 (5,0)) → sword 2.5 → follow · 반경 = 종점 1.4 · 피해 13 · 체간 13 · 밀침 1.1 · mage 짝 꺼짐', () => {
  const st = S([sword({ pos: [2.5, 0] }), lance([0, 0]), mage([1, 0])]), f = F(1, 'lanceCharge', [5, 0]), ps = comboResponders(f, st, RULES), r = comboApply(f, ps, st, RULES);
  assert.deepEqual(brief(ps), ['0:follow::0']);
  const s = r.strikes[0]; assert.equal(s.src, 0); assert.equal(s.radius, 1.4); assert.equal(s.dmg, 13); assert.equal(s.postureDmg, 13); close(s.knockback!, 1.1);
  assert.deepEqual(r.events.map(e => e.tick), [600], '발동 틱(= 출발 틱)에 친다');
});

test('호응 6 — 상태로 빠짐: ㉠ mage hp 0 → [lance] · A 1.6 ㉡ lance 그로기 → [mage widen] · 따라 찍기 0 ㉢ 둘 다 → [] ㉣ lance 물러서는 중 → 2 와 같음(🔵 2026-11-16)', () => {
  const go = (l: Partial<JKnight>, m: Partial<JKnight>) => { const st = S([sword(), lance([0, 2], l), mage([0, -3.5], m)]), ps = comboResponders(F(), st, RULES); return { ps: brief(ps), r: comboApply(F(), ps, st, RULES) }; };
  const a = go({}, { hp: 0 }); assert.deepEqual(a.ps, ['1:follow::0']); assert.equal(a.r.fireDef.radius, 1.6);
  const b = go({ groggy: true }, {}); assert.deepEqual(b.ps, [`2:widen:${SPEC}:0`]); assert.equal(b.r.strikes.length, 0);
  assert.deepEqual(go({ groggy: true }, { hp: 0 }).ps, []);
  assert.deepEqual(go({ retreating: true }, { busy: true }).ps, [`2:widen:${SPEC}:0`, '1:follow::1'], '물러섬·예고 중은 막지 않는다');
});

test('호응 7 — 순서 · 상한: 특화 먼저 → 거리 2.0 동점 → id 1 < 3 → 상한 2 = [mage 0, lance 1] · archer 잘림 (상한 없으면 archer 2 · 따라 찍기 2건)', () => {
  const R7: JRules = { ...RULES, bonds: [...RULES.bonds!, { id: 'sa', a: SW, b: 'archer', on: true }] };
  const st = S([sword(), lance([0, 2]), mage([0, -3.9]), K({ id: 3, key: 'archer', pos: [0, -2] })]);
  assert.deepEqual(brief(comboResponders(F(), st, R7)), [`2:widen:${SPEC}:0`, '1:follow::1']);
  const R7b: JRules = { ...R7, combo: { ...R7.combo!, maxResponders: undefined } }, ps = comboResponders(F(), st, R7b);
  assert.deepEqual(brief(ps), [`2:widen:${SPEC}:0`, '1:follow::1', '3:follow::2']); assert.equal(comboApply(F(), ps, st, R7b).strikes.length, 2);
  // 입력 목록 순서에 기대지 않는다
  assert.deepEqual(brief(comboResponders(F(), S([...st.knights].reverse()), R7)), [`2:widen:${SPEC}:0`, '1:follow::1']);
});

test('호응 8 — 금지선(적은 호응 안 함): 2 의 배치를 team 1 로 · team 0 lance 를 1.0 에 → [] · 이벤트 0 (enemy true 면 그 팀 것으로 2 와 같음)', () => {
  const t1 = (k: JKnight) => ({ ...k, team: 1 as const });
  const st = S([t1(sword()), t1(lance([0, 2])), t1(mage([0, -3.5])), K({ id: 4, key: LA, pos: [1, 0] })]);
  assert.deepEqual(comboResponders(F(), st, RULES), []);
  const r = stepJudgment(st, RULES, createRng(1), { fires: [F()] }); assert.ok(!r.events.some(e => e.key === 'combo'));
  const RE: JRules = { ...RULES, combo: { ...RULES.combo!, enemy: true } };
  assert.deepEqual(brief(comboResponders(F(), st, RE)), [`2:widen:${SPEC}:0`, '1:follow::1']);
});

const ST9 = (lanceO: Partial<JKnight> = {}) => S([sword(), lance([0, 2], { mana: 40, active: { id: 'pierce', cdSec: 2.5, range: 2.4 }, ult: { id: 'lanceCharge', cdSec: 9, readySec: 0, range: 6 }, targetId: 7, decideAt: 130, ...lanceO }), mage([0, 6]), foe(5, [2.5, 0]), foe(7, [6, 0])]);
const OFF: JRules = { ...RULES, combo: { ...RULES.combo!, enabled: false } };
const lanceOf = (st: JState) => { const k = st.knights.find(x => x.id === 1)!; return [k.mana, k.active, k.ult, k.pos, k.targetId, k.decideAt]; };
test('호응 9 — 금지선(비용·쿨 0): 켠 판 ↔ 끈 판(같은 시드)의 lance 마나 40 · 액티브 쿨 2.5 · 궁극기 쿨 9 · 자리 · 표적 · 다음 판단 = 같다 · patch 에 lance 키 0 · lance 의 ultCast·activeCast 0', () => {
  const on = stepJudgment(ST9(), RULES, createRng(5), { fires: [F()] }), off = stepJudgment(ST9(), OFF, createRng(5), { fires: [F()] });
  assert.deepEqual(lanceOf(on.nextState), lanceOf(off.nextState));
  assert.ok(on.events.some(e => e.key === 'combo' && e.dst === 1), '켠 판에선 호응이 일어났다');
  const r = comboApply(F(), comboResponders(F(), ST9(), RULES), ST9(), RULES); assert.ok(!('patch' in r), 'C2 는 B 의 값을 돌려주지 않는다');
  assert.ok(!on.events.some(e => (e.key === 'ultCast' || e.key === 'activeCast') && e.src === 1));
});

test('호응 10 — 금지선(B 의 궁극기 쿨이 안 바뀜): lance 궁극기 준비됨(쿨 0 · 4초) / 쿨 9초 → 켬·끔 같음 · 준비됨이면 그 틱 4단계 결정도 같다', () => {
  for (const ult of [{ id: 'lanceCharge', cdSec: 0, readySec: 4, range: 6 }, { id: 'lanceCharge', cdSec: 9, readySec: 0, range: 6 }]) {
    const st = ST9({ ult, decideAt: 0 }), on = stepJudgment(st, RULES, createRng(5), { fires: [F()] }), off = stepJudgment(st, OFF, createRng(5), { fires: [F()] });
    assert.deepEqual(on.nextState.knights.find(k => k.id === 1)!.ult, off.nextState.knights.find(k => k.id === 1)!.ult);
    const d = (x: typeof on) => x.decisions.find(q => q.knightId === 1);
    assert.deepEqual(d(on), d(off));
  }
});

const ST11 = () => S([sword(), lance([0, 2]), mage([0, 6]), foe(5, [2.5, 0]), foe(6, [3.2, 0])]);
const BASIC11: Strike = { src: 1, kind: 'basic', targets: [5], dmg: 14 };
test('호응 11 — 결정론(굴림 순서·수): rngDraws 10 = A 2쌍 × 2 + 호응 2쌍 × 2 + 기본 1쌍 × 2 · 순서 (0→5)(0→6)(1→5 호응)(1→6 호응)(1→5 기본)', () => {
  const r = stepJudgment(ST11(), RULES, createRng(12345), { fires: [F()], strikes: [BASIC11] });
  assert.equal(r.nextState.rngDraws, 10);
  assert.deepEqual(r.outcomes.map(o => `${o.src}>${o.dst}:${o.kind}`), ['0>5:ult', '0>6:ult', '1>5:combo', '1>6:combo', '1>5:basic']);
});

test('호응 12 — 결정론(같은 시드 · 목록 순서): ㉠ 두 번 ㉡ knights [2,1,0] 순 → picks·이벤트·굴림 10·해시·난수 상태 같음 ㉢ 스위치 끔 → picks [] · 굴림 6 · 호응 이벤트 0', () => {
  const run = (st: JState, R = RULES) => { const rng = createRng(12345), r = stepJudgment(st, R, rng, { fires: [F()], strikes: [BASIC11] }); return { r, rng: rng.state }; };
  const a = run(ST11()), b = run(ST11()), rev = ST11(); rev.knights = [rev.knights[2], rev.knights[1], rev.knights[0], rev.knights[3], rev.knights[4]];
  const c = run(rev);
  assert.equal(JSON.stringify(a.r.events), JSON.stringify(b.r.events)); assert.equal(a.rng, b.rng); assert.equal(a.r.nextState.rngDraws, 10);
  assert.equal(JSON.stringify(a.r.events), JSON.stringify(c.r.events)); assert.equal(JSON.stringify(a.r.outcomes), JSON.stringify(c.r.outcomes)); assert.equal(a.rng, c.rng);
  const off = run(ST11(), OFF); assert.deepEqual(comboResponders(F(), ST11(), OFF), []); assert.equal(off.r.nextState.rngDraws, 6); assert.ok(!off.r.events.some(e => e.key === 'combo'));
});

test('호응 13 — 넓혀서 더 맞음: 조준점 거리 1.0 · 2.0 · 2.6 → A 표적 [5,6] · extra 1 · 따라 찍기 [5] · 굴림 6 · combo 2건(widen extra 1 · follow extra 0)', () => {
  const st = S([sword(), lance([0, 2]), mage([0, -3.5]), foe(5, [3, 0]), foe(6, [4, 0]), foe(7, [4.6, 0])]);
  const ps = comboResponders(F(), st, RULES), c = comboApply(F(), ps, st, RULES);
  assert.deepEqual(c.ultStrike.targets, [5, 6]); assert.deepEqual(c.strikes[0].targets, [5]);
  const r = stepJudgment(st, RULES, createRng(1), { fires: [F()] });
  assert.equal(r.nextState.rngDraws, 6);
  assert.deepEqual(r.events.filter(e => e.key === 'combo').map(e => `${e.order}:${e.kind}:${e.extra}`), ['0:widen:1', '1:follow:0']);
});

test('호응 14 — 동시(A 가 쓰러뜨린 적): 적 5 hp 20 · A 피해 30 → 쓰러짐 · 따라 찍기 표적 [5] 그대로 · 굴림 4 · (1→5 호응) 줄 있음 · down 1번', () => {
  const st = S([sword(), lance([0, 2]), mage([0, 6]), foe(5, [2.5, 0], { hp: 20 })]);
  const r = stepJudgment(st, RULES, createRng(1), { fires: [F()] });
  assert.equal(r.nextState.rngDraws, 4); assert.ok(r.outcomes.some(o => o.src === 1 && o.dst === 5 && o.kind === 'combo'));
  assert.equal(r.events.filter(e => e.key === 'down' && e.dst === 5).length, 1);
});

test('호응 15 — 금지선(호응은 B 의 궁극기가 아님 · 이벤트 키): 2 를 돌린 틱 → combo 2건(src 0 · dst 2 order 0 / dst 1 order 1) · src 1·2 의 ultCast·activeCast 0 · 목록 밖 키 0 · 연출 값 0', () => {
  const st = S([sword(), lance([0, 2]), mage([0, -3.5])]), r = stepJudgment(st, RULES, createRng(1), { fires: [F()] });
  assert.deepEqual(r.events.filter(e => e.key === 'combo').map(e => `${e.src}>${e.dst}:${e.order}`), ['0>2:0', '0>1:1']);
  assert.ok(!r.events.some(e => (e.key === 'ultCast' || e.key === 'activeCast') && (e.src === 1 || e.src === 2)));
  for (const e of r.events) { assert.ok(EVENT_KEYS.includes(e.key), e.key); for (const k of Object.keys(e)) assert.ok(!/text|line|color|banner|cutin|speech|shake/i.test(k), `연출 값 ${k}`); }
});

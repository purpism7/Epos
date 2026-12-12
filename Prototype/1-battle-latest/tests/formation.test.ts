// 진형 안의 내 칸(판단 명세 2-10 ② 진형 이동량 · ③ 함께 나아감 — 2026-11-28 · arena.formation 스위치 · 값 ⚑ 명세 그대로).
// 정본(읽기만): Epos/Docs/20_시스템/판단-6단계-명세-한장.md 2-10 · 시험 11(다시 쓴 것) · 22. 명세 시험을 «통의 시뮬»(disposition.ts tickDisposition)로 돌린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { Unit, World } from '../src/sim/types.ts';
import { arenaSpecRules, boardOverlay, FORMATION_GUARD_RULE, FORMATION_HELP_RULE, FORMATION_RULE, mentalOverlay, overlayRules } from '../src/game/arenaRules.ts';
import { createWorld, step, stateHash } from '../src/sim/world.ts';
import { arenaKnights, REASONS, MODE_ENGAGE, MODE_GUARD, MODE_HOLD } from '../src/sim/arena.ts';
import { formationShift, guardFront, helpTarget, slotOf, teamContact, tickDisposition, weakAlly } from '../src/sim/systems/disposition.ts';
import type { Grid } from '../src/sim/grid.ts';

const BASE = rulesJson as unknown as Rules;
const near = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
/** 명세 판(포치 · 라디아 · 노르테 vs 적 A · B · C)을 만들고, 살려 둘 기사만 남긴 뒤 자리를 놓는다(나머지는 쓰러짐). */
function board(on: boolean | 'help' | 'front', place: Record<string, { at: [number, number]; anchor?: [number, number]; mission?: string | null }>): { w: World; by: (n: string) => Unit } {
  const r = arenaSpecRules(BASE); if (on) r.arena!.formation = on === 'front' ? { ...FORMATION_RULE, ...FORMATION_HELP_RULE, ...FORMATION_GUARD_RULE } : on === 'help' ? { ...FORMATION_RULE, ...FORMATION_HELP_RULE } : { ...FORMATION_RULE };
  const w = createWorld(r, 1), names = [...r.arena!.teams[0], ...r.arena!.teams[1]].map(k => k.name ?? k.type), ks = [...arenaKnights(w, 0), ...arenaKnights(w, 1)];
  const by = (n: string) => ks[names.indexOf(n)];
  for (const [i, u] of ks.entries()) {
    const p = place[names[i]];
    if (!p) { u.state = 'dead'; u.hp = 0; continue; }
    [u.x, u.z] = p.at; [u.px, u.pz] = p.at; [u.anchorX, u.anchorZ] = p.anchor ?? p.at; u.decideAt = 0;
    if (p.mission !== undefined) u.mission = p.mission === null ? -1 : Object.keys(r.arena!.missions!).indexOf(p.mission);
  }
  return { w, by };
}
const decideNow = (w: World) => { for (const u of w.units) u.decideAt = 0; tickDisposition(w, null as unknown as Grid); };
const why = (u: Unit) => REASONS[u.why];

test('진형 0 — 값 = 명세 ⑥ 그대로(advanceStep 0.5) · 기본 판 · 명세 판엔 키가 없다(옛 판) · 볼 판 F = 켬 · F0 = 끔 · 사격 자리는 둘 다 끔', () => {
  assert.deepEqual(FORMATION_RULE, { advanceStep: 0.5 });
  assert.equal(arenaSpecRules(BASE).arena!.formation, undefined);
  assert.deepEqual((boardOverlay('F') as { arena: { formation?: unknown } }).arena.formation, FORMATION_RULE);
  assert.equal((boardOverlay('F0') as { arena: { formation?: unknown } }).arena.formation, undefined);
  for (const k of ['F', 'F0']) { const o = boardOverlay(k) as { spot?: unknown; arena: { teams?: unknown } }; assert.equal(o.spot, undefined); assert.equal(o.arena.teams, undefined, '적 명단은 «기본» 그대로'); }
  assert.deepEqual((mentalOverlay('?mental=form') as { arena: { formation?: unknown } }).arena.formation, FORMATION_RULE);
});

test('진형 11 — 라인 고수(검): 처음 자리 (−5, 0)에 서 있음 · 근접 아군 없음 · 적 A (−2, 0) · 아무도 맞붙지 않음 → 칸 (−4.5, 0) · stay(hold) = 칸으로 걸어감 → (−4.5, 0)에 오면 칸 (−4, 0) · A 와 2.0 → attack A · nearest (옛 판: 칸 = 처음 자리 · 서 있음)', () => {
  const { w, by } = board(true, { '라디아': { at: [-5, 0], mission: null }, '적 기사 A': { at: [-2, 0] } });
  const me = by('라디아');
  assert.deepEqual(formationShift(w, 0), [0, 0]); assert.equal(teamContact(w, 0), false);
  decideNow(w);
  near(me.slotX, -4.5); near(me.slotZ, 0); assert.equal(me.mode, MODE_HOLD); assert.equal(why(me), 'hold');
  step(w, []); assert.ok(me.x > -5, `칸 쪽으로 걸음(서 있지 않음) — x ${me.x}`);
  const b = board(true, { '라디아': { at: [-4.5, 0], anchor: [-5, 0], mission: null }, '적 기사 A': { at: [-2, 0] } }), m2 = b.by('라디아');
  decideNow(b.w);
  near(m2.slotX, -4); assert.equal(m2.mode, MODE_ENGAGE); assert.equal(m2.target, b.by('적 기사 A').id); assert.equal(why(m2), 'nearest');
  const o = board(false, { '라디아': { at: [-5, 0], mission: null }, '적 기사 A': { at: [-2, 0] } }), m0 = o.by('라디아');
  decideNow(o.w); assert.equal(m0.mode, MODE_HOLD); step(o.w, []); near(m0.x, -5, 1e-6);   // 옛 판: 처음 자리에 서 있음
});

test('진형 22 — 임무 반경 · 근접이 다 쓰러진 궁수(사거리 5 · marksman leash 4 · chase 불가): 처음 (−6, 0) → 지금 (−2, 0) · 적 A (6, 0) → 칸 (−1.5, 0) · A 와 7.5 ≤ 9 → attack A · nearest (옛 판: 12 > 9 → hold = 처음 자리로 4 걸어 돌아감)', () => {
  const pl = { '노르테': { at: [-2, 0] as [number, number], anchor: [-6, 0] as [number, number], mission: 'marksman' }, '적 기사 A': { at: [6, 0] as [number, number] } };
  const { w, by } = board(true, pl), me = by('노르테');
  assert.equal(w.rules.unitTypes[me.type].projectile ? 5 : 0, 5); assert.deepEqual(w.rules.arena!.missions!.marksman, { leash: 4, chase: false });
  assert.deepEqual(formationShift(w, 0), [4, 0], '근접 없음 → 살아 있는 팀원(나) 평균');
  decideNow(w);
  near(me.slotX, -1.5); assert.equal(me.mode, MODE_ENGAGE); assert.equal(me.target, by('적 기사 A').id); assert.equal(why(me), 'nearest');
  const o = board(false, pl), m0 = o.by('노르테'); decideNow(o.w);
  assert.equal(m0.mode, MODE_HOLD); assert.equal(REASONS[m0.why], 'hold');
});

test('진형 ② — 이동량 = 살아 있는 근접(자기 포함)의 평균 · 쓰러진 기사 · 원거리는 빠짐 · 맞붙으면 나아가지 않음(칸 = 이동량만)', () => {
  const { w, by } = board(true, { '포치': { at: [-2, 1.5], anchor: [-5, 2] }, '라디아': { at: [-5, 0] }, '노르테': { at: [0, 0], anchor: [-7, 0] }, '적 기사 A': { at: [-0.5, 1.5] } });
  const [dx, dz] = formationShift(w, 0); near(dx, 1.5); near(dz, -0.25);   // 명세 시험 21 의 이동량 · 노르테(원거리) 빠짐
  assert.equal(teamContact(w, 0), true, '포치–A 1.5 ≤ 1.4 + 0.4 + 0.45 + 0.1');
  const s = slotOf(w, by('라디아'), [dx, dz], true, 0.5); near(s[0], -3.5); near(s[1], -0.25);
});

/** 판 하나 끝까지 · 닿는 적 없이 서 있는 시간(초 — 라디아). */
function stand(on: boolean, seed: number): { hash: string; radia: number } {
  const r = overlayRules(arenaSpecRules(BASE), on ? boardOverlay('F') : boardOverlay('F0')) as Rules, w = createWorld(r, seed);
  const ks = arenaKnights(w, 0), me = ks[1]; let st = 0;
  while (!w.result) {
    step(w, []);
    if (me.state === 'dead') continue;
    const still = (me.x - me.px) * (me.x - me.px) + (me.z - me.pz) * (me.z - me.pz) <= 0.005 * 0.005;
    const ut = r.unitTypes[me.type], reach = (e: Unit) => { const d = Math.sqrt((e.x - me.x) * (e.x - me.x) + (e.z - me.z) * (e.z - me.z)); return d <= ut.range + ut.radius + r.unitTypes[e.type].radius + 0.1; };
    if (still && me.mode !== 4 && !arenaKnights(w, 1).some(e => e.state !== 'dead' && reach(e))) st++;
  }
  return { hash: stateHash(w) + ':' + w.tick, radia: st / 60 };
}
test('진형 시뮬 — 기본 판 시드 1~6: 같은 시드 두 번 = 같은 해시 · 끔(F0) = 명세 판 그대로 · 켜면 라디아가 닿는 적 없이 서 있는 시간이 준다', () => {
  let off = 0, on = 0;
  for (let s = 1; s <= 6; s++) {
    const a = stand(true, s), b = stand(true, s), c = stand(false, s); assert.equal(a.hash, b.hash);
    const plain = createWorld(arenaSpecRules(BASE), s); while (!plain.result) step(plain, []); assert.equal(c.hash, stateHash(plain) + ':' + plain.tick, 'F0 = 덮개 없는 명세 판');
    off += c.radia; on += a.radia;
  }
  assert.ok(on < off, `켬 ${on.toFixed(1)}초 < 끔 ${off.toFixed(1)}초`);
});

test('돕기 0 — 값 = 명세 ⑥ 그대로(helpRadius 4.0) · 판 F 엔 없음(칸만) · 판 FH = 칸 + 돕기 · 주소 조각 help', () => {
  assert.deepEqual(FORMATION_HELP_RULE, { helpRadius: 4 });
  assert.deepEqual((boardOverlay('F') as { arena: { formation?: unknown } }).arena.formation, { advanceStep: 0.5 });
  assert.deepEqual((boardOverlay('FH') as { arena: { formation?: unknown } }).arena.formation, { advanceStep: 0.5, helpRadius: 4 });
  assert.deepEqual((mentalOverlay('?mental=help') as { arena: { formation?: unknown } }).arena.formation, { advanceStep: 0.5, helpRadius: 4 });
});

test('진형 21 — 이웃 돕기: 나(검) (−5, 0) · 근접 아군 B 처음 (−5, 2) → (−2, 1.5) · 적 A (−0.5, 1.5) — B 와 맞붙음 → 칸 (−3.5, −0.25) · A 와 3.47 > 2.0 · ≤ 4.0 → attack A · help (돕기 끔 = hold · B 가 (−2, 4)면 아무도 안 맞붙음 → 칸 (−3.01, 1.08) · 2.54 > 2.0 → hold)', () => {
  const pl = (b: [number, number]) => ({ '라디아': { at: [-5, 0] as [number, number], mission: null }, '포치': { at: b, anchor: [-5, 2] as [number, number], mission: null }, '적 기사 A': { at: [-0.5, 1.5] as [number, number] } });
  const { w, by } = board('help', pl([-2, 1.5])), me = by('라디아'), A = by('적 기사 A');
  assert.equal(teamContact(w, 0), true);
  decideNow(w); assert.equal(helpTarget(w, me, 4)?.id, A.id, '칸은 틱 시작에 셈 — 판단 뒤에 봄');
  near(me.slotX, -3.5); near(me.slotZ, -0.25); assert.equal(me.mode, MODE_ENGAGE); assert.equal(me.target, A.id); assert.equal(why(me), 'help');
  const f = board(true, pl([-2, 1.5])), m1 = f.by('라디아'); decideNow(f.w); assert.equal(m1.mode, MODE_HOLD, '돕기 끔(칸만) = 자리 지킴');
  const n = board('help', pl([-2, 4])), m2 = n.by('라디아');
  assert.equal(teamContact(n.w, 0), false);
  decideNow(n.w); assert.equal(helpTarget(n.w, m2, 4), null);
  near(m2.slotX, -3.0068, 1e-3); near(m2.slotZ, 1.0821, 1e-3); assert.equal(m2.mode, MODE_HOLD); assert.equal(why(m2), 'hold');
});

test('돕기 시뮬 — 기본 판 시드 1~6: FH 같은 시드 두 번 = 같은 해시 · help 를 고른 일이 있다 · F(칸만)와 다르다', () => {
  let helps = 0;
  for (let s = 1; s <= 6; s++) {
    const go = (k: string) => { const w = createWorld(overlayRules(arenaSpecRules(BASE), boardOverlay(k)) as Rules, s); let h = 0; while (!w.result) { step(w, []); for (const e of w.events) if (e.type === 'intent' && e.reason === 'help') h++; } return { hash: stateHash(w) + ':' + w.tick, h }; };
    const a = go('FH'), b = go('FH'), f = go('F'); assert.equal(a.hash, b.hash); assert.equal(f.h, 0); helps += a.h;
  }
  assert.ok(helps > 0, `help ${helps}`);
});

// ── 보호 우선의 곁 / 앞줄(판단 명세 2-11 — arena.formation.guardHyst · 2026-11-28 넷째) ──
test('곁·앞줄 0 — 값 = 명세 ⑥ 그대로(guardHyst 1.0 · 위협 = 성향 threatRadius 2.5) · 판 FH 엔 없음 · 판 FG = 칸 + 돕기 + 곁 / 앞줄 · 주소 조각 front · 상태 바꿈 표', () => {
  assert.deepEqual(FORMATION_GUARD_RULE, { guardHyst: 1 });
  assert.equal(arenaSpecRules(BASE).dispositions!.protect.threatRadius, 2.5);
  assert.deepEqual((boardOverlay('FH') as { arena: { formation?: unknown } }).arena.formation, { advanceStep: 0.5, helpRadius: 4 });
  assert.deepEqual((boardOverlay('FG') as { arena: { formation?: unknown } }).arena.formation, { advanceStep: 0.5, helpRadius: 4, guardHyst: 1 });
  assert.deepEqual((mentalOverlay('?mental=front') as { arena: { formation?: unknown } }).arena.formation, { advanceStep: 0.5, helpRadius: 4, guardHyst: 1 });
  // guardState: 앞줄 → 곁 = 위협 · 곁 → 앞줄 = 3.5 안에 아무도 없음 · 사이(위협 없음 · 3.5 안에 있음)는 지금 상태
  assert.equal(guardFront(1, true, true), 0); assert.equal(guardFront(1, false, true), 1); assert.equal(guardFront(1, false, false), 1);
  assert.equal(guardFront(0, true, true), 0); assert.equal(guardFront(0, false, true), 0); assert.equal(guardFront(0, false, false), 1);
});

/** 시험 2 · 23 · 24 의 자리: 포치 (0, 0) · 지킬 아군 = 노르테 (−5, 0)(원거리 hp 100% — 라디아는 쓰러짐) · 적 B: 나와 1 · 노르테와 6 = (1, 0) · 적 A: 나와 5 · 노르테와 dA. */
function guardBoard(on: boolean, dA: number, front: number) {
  const x = (dA * dA - 25 - 25) / 10, z = Math.sqrt(25 - x * x);   // 나와 5 · (−5, 0)과 dA
  const b = board(on ? 'front' : 'help', { '포치': { at: [0, 0], mission: null }, '노르테': { at: [-5, 0], mission: null }, '적 기사 A': { at: [x, z] }, '적 기사 B': { at: [1, 0] } });
  const me = b.by('포치'), A = b.by('적 기사 A'), W = b.by('노르테');
  near(Math.sqrt(A.x * A.x + A.z * A.z), 5); near(Math.sqrt((A.x + 5) * (A.x + 5) + A.z * A.z), dA);
  assert.equal(weakAlly(b.w, me)?.id, W.id, '지킬 아군 = 노르테');
  me.guardFront = front; decideNow(b.w);
  return { me, A, B: b.by('적 기사 B'), W };
}
test('곁·앞줄 23 — 위협 없음 → 앞줄: 지난 상태 곁 · A 노르테와 4.0 · B 노르테와 6 → 3.5 안에 적 없음 → 앞줄 · attack A · protect(B 가 더 가까워도 allyThreat 로 앞섬) (끔 = 옛 판: stay(guard) — 곁에 서 있음)', () => {
  const g = guardBoard(true, 4, 0);
  assert.equal(g.me.guardFront, 1); assert.equal(g.me.mode, MODE_ENGAGE); assert.equal(g.me.target, g.A.id); assert.equal(why(g.me), 'protect');
  assert.equal(g.me.guardOf, g.W.id, '앞줄이어도 지킬 아군은 그대로');
  const o = guardBoard(false, 4, 1); assert.equal(o.me.mode, MODE_GUARD); assert.equal(why(o.me), 'guard');
});
test('곁·앞줄 24 — 떨림 막이: A 노르테와 3.0 · ㉠ 지난 앞줄 → 앞줄 그대로 · attack A · protect ㉡ 지난 곁 → 곁 그대로 · stay(guard) ㉢ A 노르테와 2.0 → 어느 상태든 곁 · attack A · protect', () => {
  const a = guardBoard(true, 3, 1);
  assert.equal(a.me.guardFront, 1); assert.equal(a.me.mode, MODE_ENGAGE); assert.equal(a.me.target, a.A.id); assert.equal(why(a.me), 'protect');
  const b = guardBoard(true, 3, 0);
  assert.equal(b.me.guardFront, 0); assert.equal(b.me.mode, MODE_GUARD); assert.equal(why(b.me), 'guard');
  for (const prev of [1, 0]) {
    const c = guardBoard(true, 2, prev);
    assert.equal(c.me.guardFront, 0); assert.equal(c.me.mode, MODE_ENGAGE); assert.equal(c.me.target, c.A.id); assert.equal(why(c.me), 'protect');
  }
});
test('곁·앞줄 — 상태 바꿈은 판단 차례에만: 판단 사이 틱에 위협이 생겨도 다음 판단 차례까지 앞줄 · 지킬 아군이 없으면(혼자 남음) 앞줄', () => {
  // 판단 차례가 아닌 틱: decideAt 이 남아 있으면 decide 를 안 부른다 → 상태 그대로
  const b2 = board('front', { '포치': { at: [0, 0], mission: null }, '노르테': { at: [-5, 0], mission: null }, '적 기사 A': { at: [-3.4, 3.666] }, '적 기사 B': { at: [1, 0] } });
  const me = b2.by('포치'), A = b2.by('적 기사 A'); me.guardFront = 0; decideNow(b2.w); assert.equal(me.guardFront, 1);
  A.x = -5; A.z = 1; me.decideAt = b2.w.tick + 10; tickDisposition(b2.w, null as unknown as Grid); assert.equal(me.guardFront, 1, '사이 틱 = 그대로');
  decideNow(b2.w); assert.equal(me.guardFront, 0, '다음 판단 차례에 곁');
  const solo = board('front', { '포치': { at: [0, 0], mission: null }, '적 기사 B': { at: [3, 0] } }), p = solo.by('포치'); p.guardFront = 0; decideNow(solo.w);
  assert.equal(p.guardFront, 1); assert.equal(p.mode, MODE_ENGAGE);
});

test('곁·앞줄 시뮬 — 기본 판 시드 1~6: 판 FG 같은 시드 두 번 = 같은 해시 · 판 FH 와 다르다 · 포치가 앞줄로 나간 판단이 있다 · 끄면(FH) guardFront 를 해시에 안 섞음', () => {
  let fronts = 0, diff = 0;
  for (let s = 1; s <= 6; s++) {
    const go = (k: string) => { const w = createWorld(overlayRules(arenaSpecRules(BASE), boardOverlay(k)) as Rules, s), po = arenaKnights(w, 0)[0]; let f = 0; while (!w.result) { step(w, []); if (po.state !== 'dead' && po.guardOf >= 0 && po.guardFront && po.mode === MODE_ENGAGE) f++; } return { hash: stateHash(w) + ':' + w.tick, f, w }; };
    const a = go('FG'), b = go('FG'), h = go('FH'); assert.equal(a.hash, b.hash); if (a.hash !== h.hash) diff++; fronts += a.f;
    for (const u of h.w.units) u.guardFront = 0; assert.equal(stateHash(h.w) + ':' + h.w.tick, h.hash, '끔 = guardFront 가 해시 밖');
  }
  assert.ok(diff > 0 && fronts > 0, `다른 판 ${diff} · 앞줄 틱 ${fronts}`);
});

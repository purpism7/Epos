// 9단계(2026-11-06) 연계 = 호응 시험 — 제제 확정 규칙: «A가 필살기를 쓰는 순간, 관계가 있는 B가 근처에 있으면 동시에 호응 동작 · B의 필살기가 아니다 · 비용·쿨타임 없음 ·
// 근처에 없으면 발동하지 않는다 · 타격형 → 따라 찍기 = 원 필살기의 0.5배 / 보호형 → 넓히기 = 더 넓은 범위».
// 제제 확정 2차(2026-11-06): 특화 짝 = 검 기사 × 마법 기사 — «검 기사 필살기 → 마법 기사 호응» 방향에서 «피해 영역 확장(넓히기 1.5배)»(따라 찍기가 아니다) · 검 × 창 = 범용(따라 찍기 0.5배) · 창 × 마법 = 꺼짐 · 적은 호응하지 않는다.
// 시연 덮개(src/data/arenaBonds.json)를 덮은 판 = arenaPlayRules. 덮개 없는 옛 판(arenaRulesFrom)은 tests/arena.test.ts 의 옛 골든이 그대로 지킨다(이 파일은 옛 기대값을 건드리지 않는다).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { ComboRule, Rules } from '../src/sim/rules.ts';
import type { SimEvent, Unit, World } from '../src/sim/types.ts';
import { createWorld, step, stateHash } from '../src/sim/world.ts';
import { runReplay } from '../src/sim/replay.ts';
import { arenaKnights } from '../src/sim/arena.ts';
import { areaAllies } from '../src/sim/systems/tactics.ts';
import { bondOf, bondResponse, comboEffect, comboResponders, followDef, genericAction, ultKindOf, widenDef, type ComboUnit } from '../src/sim/systems/combo.ts';
import { arenaPlayRules, arenaRulesFrom, runArena } from '../src/game/arenaRules.ts';
import { ComboTracker, scenesComboFirst } from '../src/game/arenaCombo.ts';
import { ARENA_SPEEDS, maxTicksFor } from '../src/game/arenaApp.ts';
import { ARENA_TEXT } from '../src/game/arenaText.ts';
import { DEFAULT_VIEW } from '../src/game/present.ts';
import { ICONS } from '../src/ui/arenaIcons.ts';
import { portLinks, portStates } from '../src/game/arenaPorts.ts';

const base = rulesJson as unknown as Rules;
const play = (): Rules => arenaPlayRules(base);
const GOLDEN = new URL('./fixtures/golden-combo.json', import.meta.url);
/** 대표 판 시드(기본 편성 — 호응이 두 종류 다 나오는 판을 고름) */
const GOLD_SEED = 7;
const C0 = (): ComboRule => play().arena!.combo!;
const ku = (id: number, type: string, x: number, z: number, o: Partial<ComboUnit> = {}): ComboUnit => ({ id, type, team: 0, x, z, alive: true, groggy: false, ...o });

type K = { type?: string; disp: string; x: number; z: number };
/** 작은 장면(자리 흔들림 0 · 필살기 첫 사용 대기 0 · 일반기 끔 — 호응만 본다): 팀마다 기사(종류 · 성향 · 자리). */
function scene(t0: K[], t1: K[], mut?: (r: Rules) => void): { w: World; a: Unit[]; b: Unit[] } {
  const r = play(), A = r.arena!;
  const team = (ks: K[], p: string) => ks.map((k, i) => ({ type: k.type ?? 'knightSword', name: `${p}${i}`, disp: k.disp, row: 'front' as const }));
  A.teams = [team(t0, 'a'), team(t1, 'b')]; A.teamSize = Math.max(t0.length, t1.length); A.spawn.jitter = 0; r.enemyUlt!.firstUseSec = 0;
  if (A.skill) A.skill.enabled = false;
  mut?.(r);
  const w = createWorld(r, 1), a = arenaKnights(w, 0), b = arenaKnights(w, 1);
  const put = (u: Unit, k: K) => { u.x = u.px = u.anchorX = k.x; u.z = u.pz = u.anchorZ = k.z; };
  t0.forEach((k, i) => put(a[i], k)); t1.forEach((k, i) => put(b[i], k));
  return { w, a, b };
}
function run(w: World, ticks: number): SimEvent[] {
  const ev: SimEvent[] = [];
  for (let i = 0; i < ticks && !w.result; i++) { step(w, []); ev.push(...w.events); }
  return ev;
}
const of = <K2 extends SimEvent['type']>(ev: SimEvent[], t: K2) => ev.filter(e => e.type === t) as Extract<SimEvent, { type: K2 }>[];
/** 검 기사(A · 팀 0)가 스매싱을 쓰고, 곁에 둘째 기사(B)가 있는 장면. 적 둘은 A 앞 2칸에(스매싱은 조준점으로 뛰어들어 터진다 — «근처»는 터지는 틱의 A 자리 기준). */
const smashScene = (bType: string, bz: number, mut?: (r: Rules) => void) => scene(
  [{ type: 'knightSword', disp: 'holdLine', x: -1.0, z: 0 }, { type: bType, disp: 'holdLine', x: -1.0, z: bz }],
  [{ type: 'knightSword', disp: 'holdLine', x: 1.0, z: 0 }, { type: 'knightSword', disp: 'holdLine', x: 1.0, z: 0.9 }], mut);

test('연계 ① 관계 + 근처 → 호응(순수): 검 × 마법 = 특화 짝(resonance — 검 기사 필살기에 마법 기사가 «넓히기») · 검 × 창 = 범용(따라 찍기) · 순서 = 특화 짝 먼저 → 가까운 순 · 짝마다 «근처» · 경계 포함 · 특화는 한 방향만(반대는 범용) · 쓰러짐·그로기는 빠짐 · 최대 수', () => {
  const C = C0();
  assert.equal(C.enabled, true, '시연 덮개 기본 = 켬'); assert.equal(C.followMul, 0.5, '따라 찍기 0.5배(제제 확정)'); assert.equal(C.widenMul, 1.5, '넓히기 1.5배(제제 확정)'); assert.equal(C.enemy, false, '적은 호응하지 않는다(제제 확정)');
  const sp = bondOf(C, 'knightSorc', 'knightSword')!;
  assert.deepEqual(sp.special, { id: 'resonance', from: 'knightSword', action: 'widen' }, '특화 짝 = 검 기사 필살기 → 마법 기사 넓히기(관계는 순서 무관)');
  assert.equal(bondOf(C, 'knightSword', 'knightLance')?.on, true); assert.equal(bondOf(C, 'knightSword', 'knightLance')?.special, undefined, '검 × 창 = 범용');
  const A = ku(1, 'knightSword', 0, 0), pick = (ps: ReturnType<typeof comboResponders>) => ps.map(p => [p.id, p.special, p.action]);
  assert.deepEqual(pick(comboResponders(C, A, [A, ku(2, 'knightLance', 1, 0)])), [[2, '', 'follow']], '범용 = 따라 찍기');
  assert.deepEqual(pick(comboResponders(C, A, [A, ku(3, 'knightSorc', 1, 0)])), [[3, 'resonance', 'widen']], '특화 짝 = 넓히기');
  assert.deepEqual(pick(comboResponders(C, A, [A, ku(2, 'knightLance', 0.5, 0), ku(3, 'knightSorc', 2.5, 0)])), [[3, 'resonance', 'widen'], [2, '', 'follow']], '특화 짝이 더 멀어도 먼저');
  // 짝마다 «근처»: 검 × 마법은 near(4.0 ⚑C) · 검 × 창은 공통 near
  assert.ok((sp.near ?? C.near) > C.near, '마법 기사 짝의 «근처»가 더 넓다(뒤에 서는 기사)');
  assert.equal(comboResponders(C, A, [A, ku(3, 'knightSorc', sp.near!, 0)]).length, 1, '경계(딱 near) 포함'); assert.equal(comboResponders(C, A, [A, ku(3, 'knightSorc', sp.near! + 0.01, 0)]).length, 0);
  assert.equal(comboResponders(C, A, [A, ku(2, 'knightLance', C.near, 0)]).length, 1); assert.equal(comboResponders(C, A, [A, ku(2, 'knightLance', C.near + 0.01, 0)]).length, 0);
  // 특화는 한 방향만: 마법 기사가 필살기를 쓰는 쪽이면(나중에 필살기가 생기면) 검 기사는 범용으로 호응 — 타격형 = 따라 찍기 · 보호형 = 넓히기
  const M = ku(3, 'knightSorc', 0, 0), S2 = ku(1, 'knightSword', 1, 0);
  assert.deepEqual(pick(comboResponders(C, M, [M, S2], 'strike')), [[1, '', 'follow']], '반대 방향 = 범용(따라 찍기)');
  assert.deepEqual(pick(comboResponders(C, M, [M, S2], 'protect')), [[1, '', 'widen']], '반대 방향 · 보호형 필살기 = 범용 넓히기');
  assert.deepEqual(bondResponse(sp, 'knightSword', 'strike'), { special: 'resonance', action: 'widen' }); assert.deepEqual(bondResponse(sp, 'knightSorc', 'strike'), { special: '', action: 'follow' });
  assert.equal(genericAction('strike'), 'follow'); assert.equal(genericAction('protect'), 'widen');
  assert.deepEqual(comboResponders(C, A, [A, ku(2, 'knightLance', 1, 0, { alive: false })]), [], '쓰러진 기사는 호응 안 함');
  assert.deepEqual(comboResponders(C, A, [A, ku(2, 'knightLance', 1, 0, { groggy: true })]), [], '그로기 기사는 호응 안 함');
  assert.equal(comboResponders({ ...C, maxResponders: 1 }, A, [A, ku(2, 'knightLance', 1, 0), ku(3, 'knightSorc', 1, 0)]).length, 1);
  assert.deepEqual(comboResponders({ ...C, enabled: false }, A, [A, ku(2, 'knightLance', 1, 0)]), [], '스위치 끔 = 없음');
  assert.deepEqual(comboResponders(undefined, A, [A, ku(2, 'knightLance', 1, 0)]), [], '규칙 없음(옛 판) = 없음');
});

test('연계 ② 관계 없음 → 호응 없음: 창 × 마법 = 꺼짐(제제 확정) · 같은 종류끼리 = 줄 없음 · 다른 팀 · 적 팀 시전(적은 호응하지 않는다) — 시뮬에서도 창 기사 필살기에 마법 기사는 안 따라온다', () => {
  const C = C0(), L = ku(1, 'knightLance', 0, 0);
  assert.equal(bondOf(C, 'knightLance', 'knightSorc')?.on, false, '창 × 마법 = 꺼짐(«관계가 없으면 안 따라온다»)');
  assert.deepEqual(comboResponders(C, L, [L, ku(3, 'knightSorc', 0.5, 0)]), []);
  const M = ku(3, 'knightSorc', 0, 0); assert.deepEqual(comboResponders(C, M, [M, ku(1, 'knightLance', 0.5, 0)]), [], '반대 방향도 없음');
  assert.equal(bondOf(C, 'knightSword', 'knightSword'), null);
  const S = ku(1, 'knightSword', 0, 0);
  assert.deepEqual(comboResponders(C, S, [S, ku(4, 'knightSword', 0.5, 0)]), [], '같은 종류 = 관계 없음');
  assert.deepEqual(comboResponders(C, S, [S, ku(2, 'knightLance', 0.5, 0, { team: 1 })]), [], '다른 팀은 호응 안 함');
  const E = ku(5, 'knightSword', 0, 0, { team: 1 });
  assert.deepEqual(comboResponders(C, E, [E, ku(6, 'knightLance', 0.5, 0, { team: 1 })]), [], '적은 호응하지 않는다(스위치 enemy false)');
  assert.equal(comboResponders({ ...C, enemy: true }, E, [E, ku(6, 'knightLance', 0.5, 0, { team: 1 })]).length, 1, 'enemy 스위치를 켜면 적도');
  // 시뮬: 창 기사(A)가 관통 돌진을 쓰는데 곁엔 마법 기사뿐 → 필살기는 나가고 호응은 없다
  const { w } = scene([{ type: 'knightLance', disp: 'holdLine', x: -2, z: 0 }, { type: 'knightSorc', disp: 'holdLine', x: -2.5, z: 0.8 }], [{ type: 'knightSword', disp: 'holdLine', x: 1.5, z: 0 }]);
  const ev = run(w, 60 * 6);
  assert.ok(of(ev, 'dashStart').some(e => e.id === arenaKnights(w, 0)[0].id), '창 기사 필살기(관통 돌진)는 나갔다');
  assert.equal(of(ev, 'combo').length, 0, '관계가 꺼진 마법 기사는 따라오지 않는다');
});

test('연계 ③ 멀면 호응 없음: near 밖(순수) · 시뮬(범용 — 검 × 창) — 같은 장면에서 B 를 곁(1.2칸)에 두면 호응 · 멀리(4칸) 두면 없음 · 호응 이벤트 = A·B·범용·따라 찍기·같은 틱', () => {
  const C = C0(), A = ku(1, 'knightSword', 0, 0);
  assert.deepEqual(comboResponders(C, A, [A, ku(2, 'knightLance', C.near + 0.01, 0)]), []);
  const nearRun = smashScene('knightLance', 1.2), evN = run(nearRun.w, 60 * 5);
  const land = of(evN, 'ultLand').find(e => e.id === nearRun.a[0].id), combo = of(evN, 'combo')[0];
  assert.ok(land, '검 기사 스매싱 착탄'); assert.ok(combo, '곁의 창 기사가 호응');
  assert.equal(combo.id, nearRun.a[0].id); assert.equal(combo.by, nearRun.a[1].id); assert.equal(combo.special, '', '검 × 창 = 범용'); assert.equal(combo.kind, 'follow'); assert.equal(combo.order, 0);
  assert.equal(combo.t, land!.t, '호응 = 필살기가 터지는 그 틱(동시)'); assert.equal(combo.x, land!.x); assert.equal(combo.z, land!.z);
  assert.ok(evN.indexOf(combo) > evN.indexOf(land!), '이벤트 순서 = 필살기 착탄 → 호응');
  const farRun = smashScene('knightLance', 4.2), evF = run(farRun.w, 60 * 3.2);
  assert.ok(of(evF, 'ultLand').some(e => e.id === farRun.a[0].id), '멀리 둔 장면도 필살기는 터진다');
  assert.equal(of(evF, 'combo').filter(e => e.id === farRun.a[0].id).length, 0, '멀면 호응 없음');
});

test('연계 ④ 따라 찍기 = 원 필살기의 0.5배(범용): 피해·체간·밀침 × 0.5(순수) · 시뮬 — 같은 틱 같은 적에게 B 의 타격 = A 의 타격 × 0.5 · 호응이 켜지면 그 틱 피해 합 = 1.5배 · 관통 돌진의 따라 찍기 범위 = 종점 충격 반경', () => {
  const r = play(), C = r.arena!.combo!, smash = r.deputy.skills.find(k => k.id === 'smash')!, lance = r.deputy.skills.find(k => k.id === 'lanceCharge')!;
  assert.equal(ultKindOf(C, smash), 'strike'); assert.equal(ultKindOf(C, lance), 'strike');
  const f = followDef(C, smash);
  assert.equal(f.dmg, smash.dmg * 0.5); assert.equal(f.postureDmg, smash.postureDmg * 0.5); assert.equal(f.knockback, smash.knockback * 0.5); assert.equal(f.radius, smash.radius, '따라 찍기 범위 = 원 필살기 범위');
  const fl = followDef(C, lance); assert.equal(fl.dmg, lance.dmg * 0.5); assert.equal(fl.radius, lance.endRadius, '관통 돌진 → 조준점 둘레(종점 충격 반경)'); assert.equal(fl.effect, 'areaDamage');
  const on = smashScene('knightLance', 1.2), ev = run(on.w, 60 * 5), combo = of(ev, 'combo')[0], t = combo.t;
  const hitsA = of(ev, 'hit').filter(e => e.t === t && e.src === on.a[0].id && e.kind === 'deputy'), hitsB = of(ev, 'hit').filter(e => e.t === t && e.src === on.a[1].id && e.kind === 'deputy');
  assert.ok(hitsA.length >= 1 && hitsB.length === hitsA.length, `A 가 맞힌 적을 B 도 맞힌다(${hitsA.length} · ${hitsB.length})`); assert.equal(combo.hits, hitsB.length);
  for (const h of hitsA) { const g = hitsB.find(x => x.dst === h.dst)!; assert.equal(g.dmg, h.dmg * 0.5, '따라 찍기 피해 = 0.5배'); assert.equal(g.posture, h.posture * 0.5); }
  const off = smashScene('knightLance', 1.2, r2 => { r2.arena!.combo!.enabled = false; }), ev0 = run(off.w, 60 * 5);
  const mine = new Set(on.a.map(u => u.id));
  const sum = (e: SimEvent[], tt: number) => of(e, 'hit').filter(x => x.t === tt && x.kind === 'deputy' && mine.has(x.src)).reduce((s, x) => s + x.dmg, 0);
  assert.equal(of(ev0, 'combo').length, 0); assert.equal(sum(ev, t), sum(ev0, t) * 1.5, '켜면 그 틱 필살기 피해 합 = 1.5배');
});

test('연계 ⑤ 넓히기 = 범위 1.5배: 특화 짝(검 기사 필살기 → 마법 기사) — 시뮬에서 내려찍기 범위가 1.5배로 넓어져 원래 범위 밖의 적도 «온전한 피해»로 맞는다 · 마법 기사는 따라 찍지 않는다 · 끈 판에선 그 적이 안 맞는다 · 보호형(베리어)의 범용 넓히기 = 범위만 1.5배(순수)', () => {
  const r = play(), C = r.arena!.combo!, smash = r.deputy.skills.find(k => k.id === 'smash')!, barrier = r.deputy.skills.find(k => k.id === 'barrier')!;
  const E = comboEffect(C, 'widen'); assert.equal(E.radiusMul, 1.5); assert.equal(E.dmgMul, 0, '넓히기 = 호응 기사의 타격 없음'); assert.equal(E.cost, 0); assert.equal(E.cooldownSec, 0);
  const ws = widenDef(C, smash); assert.equal(ws.radius, smash.radius * 1.5); assert.equal(ws.dmg, smash.dmg, '넓혀도 피해는 그대로'); assert.equal(ws.postureDmg, smash.postureDmg);
  // 시뮬: 검 기사(A) + 마법 기사(B · 뒤) · 적 둘 — 하나는 조준점, 하나는 조준점에서 2.2칸(원래 범위 1.6 밖 · 넓힌 범위 2.4 안 · 제자리 지킴)
  const mk = (mut?: (rr: Rules) => void) => scene(
    [{ type: 'knightSword', disp: 'holdLine', x: -1.0, z: 0 }, { type: 'knightSorc', disp: 'holdLine', x: -1.8, z: -0.8 }],
    [{ type: 'knightSword', disp: 'holdLine', x: 1.0, z: 0 }, { type: 'knightSword', disp: 'holdLine', x: 1.0, z: 2.2 }], mut);
  const on = mk(), off = mk(rr => { rr.arena!.combo!.enabled = false; });
  let evOn: SimEvent[] = [], evOff: SimEvent[] = [], fired = -1, far = -1;
  for (let i = 0; i < 60 * 5 && fired < 0; i++) {
    const d2 = (u: Unit) => { const dx = u.x - 1.0, dz = u.z - 0; return Math.sqrt(dx * dx + dz * dz); }; far = d2(on.b[1]);
    step(on.w, []); step(off.w, []); evOn = [...on.w.events]; evOff = [...off.w.events];
    if (evOn.some(e => e.type === 'ultLand' && e.id === on.a[0].id)) fired = on.w.tick;
  }
  assert.ok(fired > 0, '검 기사 스매싱 착탄'); assert.ok(far > smash.radius && far <= ws.radius, `둘째 적은 원래 범위 밖 · 넓힌 범위 안(조준점에서 ${far.toFixed(2)}칸)`);
  const combo = of(evOn, 'combo')[0]; assert.ok(combo, '마법 기사가 호응');
  assert.equal(combo.by, on.a[1].id); assert.equal(combo.special, 'resonance'); assert.equal(combo.kind, 'widen'); assert.equal(combo.radius, smash.radius * 1.5, '넓힌 범위 = 1.5배');
  const hitA = (ev: SimEvent[], id: number) => of(ev, 'hit').filter(h => h.src === id && h.kind === 'deputy');
  const onA = hitA(evOn, on.a[0].id), offA = hitA(evOff, off.a[0].id);
  assert.ok(offA.every(h => onA.some(g => g.dst === h.dst)), '원래 맞던 적은 그대로 맞는다');
  assert.equal(offA.some(h => h.dst === off.b[1].id), false, '끈 판: 범위 밖 적은 안 맞는다'); assert.equal(onA.some(h => h.dst === on.b[1].id), true, '켠 판: 넓힌 범위의 적도 맞는다');
  assert.equal(onA.find(h => h.dst === on.b[1].id)!.dmg, smash.dmg, '넓힌 자리의 피해 = 원 필살기 그대로(0.5배가 아니다)');
  assert.equal(combo.hits, onA.length - offA.length, '호응 이벤트의 hits = 넓혀서 더 맞은 수'); assert.ok(combo.hits >= 1);
  assert.equal(hitA(evOn, on.a[1].id).length, 0, '마법 기사는 따라 찍지 않는다(넓히기만)');
  assert.equal(of(evOn, 'ultLand')[0].hits, onA.length);
  // 보호형(범용 넓히기 — v0 아레나 기사에겐 없어 데이터·순수 함수로만): 베리어 = 보호형 · 범위 × 1.5 · 보호막 양 그대로 · 넓힌 범위에만 드는 아군이 실제 대상 함수에 잡힌다
  assert.equal(ultKindOf(C, barrier), 'protect'); assert.equal(genericAction(ultKindOf(C, barrier)), 'widen');
  assert.equal(ultKindOf({ ...C, ultKinds: {} }, barrier), 'protect', '표에 없으면 효과(보호막)로'); assert.equal(ultKindOf({ ...C, ultKinds: {} }, { id: 'x', effect: 'areaHeal' }), 'protect'); assert.equal(ultKindOf({ ...C, ultKinds: {} }, { id: 'x' }), 'strike');
  const wide = widenDef(C, barrier); assert.equal(wide.radius, barrier.radius * 1.5); assert.equal(wide.shield, barrier.shield, '넓히기는 범위만 — 보호막 양은 그대로');
  const { w, a } = scene([{ disp: 'holdLine', x: 0, z: 0 }, { type: 'knightLance', disp: 'holdLine', x: barrier.radius + 0.5, z: 0 }], [{ disp: 'holdLine', x: 7, z: 0 }]);
  assert.deepEqual(areaAllies(w, 0, 0, barrier.radius, 0).map(u => u.id), [a[0].id], '원 범위엔 시전자만');
  assert.deepEqual(areaAllies(w, 0, 0, wide.radius, 0).map(u => u.id), [a[0].id, a[1].id], '넓힌 범위엔 곁의 아군도');
});

test('연계 ⑥ 비용·쿨타임 0: 호응한 B 의 필살기 쿨·공격 쿨·예비동작·자리·체력·체간이 호응 전후로 그대로(끈 판과 같은 값) · A 의 쿨도 같다 · 효과 값 cost 0 · cooldownSec 0', () => {
  const E = comboEffect(C0(), 'follow'); assert.equal(E.cost, 0); assert.equal(E.cooldownSec, 0);
  const on = smashScene('knightLance', 1.2), off = smashScene('knightLance', 1.2, r => { r.arena!.combo!.enabled = false; });
  let fired = -1;
  for (let i = 0; i < 60 * 5 && fired < 0; i++) { step(on.w, []); step(off.w, []); if (on.w.events.some(e => e.type === 'combo')) fired = on.w.tick; }
  assert.ok(fired > 0, '호응이 일어났다');
  const snap = (u: Unit) => ({ ultCd: u.ultCd, atkCd: u.atkCd, atkWind: u.atkWind, atkStep: u.atkStep, dashCd: u.dashCd, x: u.x, z: u.z, hp: u.hp, posture: u.posture, state: u.state, groggy: u.groggy, stun: u.stun });
  assert.deepEqual(snap(on.a[1]), snap(off.a[1]), 'B(호응한 창 기사)의 상태는 호응을 끈 판과 같다 — 비용·쿨타임 없음');
  assert.deepEqual(snap(on.a[0]), snap(off.a[0]), 'A(필살기를 쓴 검 기사)도 같다');
  assert.equal(on.a[1].ultCd, 0, 'B 의 필살기는 그대로 준비 상태(쓰지 않았다)');
});

test('연계 ⑦ 결정론·골든: 같은 시드 = 같은 해시 · 기록을 다시 돌려도 같음 · 덮개의 스위치를 끄면 옛 판(arenaRulesFrom)과 같은 판 · 대표 판(기본 편성 · 시드 7 — 검 기사 필살기에 창 기사 호응 · 창 기사 필살기에 검 기사 호응) 요약 = tests/fixtures/golden-combo.json(의도한 변경이면 GOLDEN_UPDATE=1)', () => {
  const R = play(), a = runArena(R, GOLD_SEED), b = runArena(R, GOLD_SEED);
  assert.equal(a.summary.stateHash, b.summary.stateHash); assert.equal(a.summary.eventsHash, b.summary.eventsHash);
  const again = runReplay(R, JSON.parse(JSON.stringify(a.log)));
  assert.equal(again.summary.stateHash, a.summary.stateHash); assert.equal(again.summary.eventsHash, a.summary.eventsHash);
  assert.ok((a.summary.counts.combo ?? 0) >= 2, '대표 판에 호응이 있다'); assert.ok((a.summary.counts.skill ?? 0) >= 1, '대표 판에 일반기가 있다');
  const offR = play(); offR.arena!.combo!.enabled = false; if (offR.arena!.skill) offR.arena!.skill.enabled = false;
  for (const seed of [1, GOLD_SEED]) { const o = runArena(offR, seed), old = runArena(arenaRulesFrom(base), seed); assert.equal(o.key, old.key, `시드 ${seed}: 스위치 끔 = 옛 판`); assert.equal(o.summary.eventsHash, old.summary.eventsHash); assert.equal(stateHash(o.world), stateHash(old.world)); }
  const s = { outcome: a.summary.outcome, endTick: a.summary.endTick, stateHash: a.summary.stateHash, eventsHash: a.summary.eventsHash, counts: a.summary.counts,
    knights: a.knights.map(k => ({ id: k.id, team: k.team, name: k.name, disp: k.disp, alive: k.alive, hp: Math.round(k.hp * 1000) / 1000, kills: k.kills })), deaths: a.deaths };
  if (process.env.GOLDEN_UPDATE === '1' || !existsSync(GOLDEN)) { writeFileSync(GOLDEN, JSON.stringify(s, null, 2) + '\n'); return; }
  assert.deepEqual(s, JSON.parse(readFileSync(GOLDEN, 'utf8')), '연계 대표 판이 바뀌었다. 의도한 규칙 변경이면 GOLDEN_UPDATE=1 node --test tests/arenaCombo.test.ts, 아니면 회귀(버그)다.');
});

test('연계 ⑧ 연출 판정(순수 ComboTracker): 내 기사 필살기 예고 = 컷인 1줄(그 기사 말) → 호응 = 줄이 쌓임(필살기 기사 → 호응 기사 · 참여 순서) + 연계 전용 말 + 금색 끈 + 섬광 + 배너 · 특화 짝(검 → 마법) = 전용 이름·전용 말·넓히기 고리 / 범용(검 × 창) = «연계!»·따라 찍기 · 연계 횟수 = 호응이 붙은 필살기 수 · 적 필살기엔 컷인 없음 · 문구·그림이 표에 다 있다', () => {
  const T = ARENA_TEXT, L = DEFAULT_VIEW.arena.combo, C = T.combo;
  for (const d of Object.keys(play().dispositions!)) assert.ok(C.speech[d], `성향 ${d} 연계 말 한 줄`);
  assert.ok(ICONS[C.generic.icon] && ICONS[T.logIcon.combo], '연계 그림'); assert.equal(L.speechSec, 4, '말풍선 4초(제제)');
  for (const b of play().arena!.combo!.bonds) if (b.special) { const S = C.special[b.special.id]; assert.ok(S && S.name && S.title && S.speech && ICONS[S.icon], `특화 짝 ${b.special.id} 이름·말·그림`); }
  // 범용(검 × 창): 따라 찍기
  const { w, a, b } = smashScene('knightLance', 1.2), tr = new ComboTracker(T, L); tr.begin(w);
  let rowsBefore = 0, rowsAfter: string[] = [], banners: string[] = [], says: string[] = [], firedAt = -1, enemyCut = 0;
  for (let i = 0; i < 60 * 5 && firedAt < 0; i++) {
    step(w, []); const out = tr.feed(w, w.events), vis = tr.visible(w.tick);
    if (vis.some(r => r.team === 1)) enemyCut++;
    if (tr.count === 0) rowsBefore = Math.max(rowsBefore, vis.length);
    for (const s of out.says) says.push(`${s.kind}:${s.id}:${s.line}`); for (const x of out.banners) banners.push(`${x.title}|${x.special}|${x.sub}`);
    if (tr.count >= 1) { firedAt = w.tick; rowsAfter = vis.map(r => `${r.role}:${r.id}:${r.skill}`); assert.equal(out.flash, true, '호응 틱에 섬광'); }
  }
  assert.ok(firedAt > 0); assert.equal(rowsBefore, 1, '예고 중 = 컷인 1줄'); assert.equal(enemyCut, 0, '적 필살기엔 컷인 없음(내 팀만)');
  assert.deepEqual(rowsAfter, [`ult:${a[0].id}:스매싱`, `combo:${a[1].id}:${C.follow}`], '필살기 기사 → 호응 기사 순서로 쌓인다(호응 줄 = 따라 찍기)');
  assert.ok(says.some(x => x.startsWith(`ult:${a[0].id}:`)) && says.includes(`combo:${a[1].id}:${C.speech.holdLine}`), '필살기 기사 말 + 호응 기사 연계 말(성향 한 줄)');
  assert.deepEqual(banners, [`${C.generic.title}|false|a0 × a1`], '범용 연계 배너');
  const tg = tr.liveTethers(firedAt); assert.equal(tg.length, 1); assert.equal(tg[0].special, false); assert.equal(tg[0].kind, 'follow'); assert.equal(tr.flashing(firedAt), true);
  assert.equal(tr.count, 1); const st = tr.sceneText(tr.scenes[0]); assert.ok(st.includes(C.generic.name) && st.includes('a0') && st.includes('따라 찍기'), st);
  assert.ok(b.length === 2);
  // 특화 짝(검 기사 필살기 → 마법 기사): 전용 이름 배너 · 전용 말 · 넓히기 고리(원래 범위 → 1.5배)
  const g = smashScene('knightSorc', 1.2), ts = new ComboTracker(T, L); ts.begin(g.w); const gb: string[] = [], gs: string[] = []; let gRows: string[] = [];
  for (let i = 0; i < 60 * 5 && ts.count === 0; i++) { step(g.w, []); const out = ts.feed(g.w, g.w.events); for (const x of out.banners) gb.push(`${x.title}|${x.special}`); for (const s of out.says) gs.push(`${s.kind}:${s.line}`); gRows = ts.visible(g.w.tick).map(r => `${r.role}:${r.skill}:${r.line}`); }
  assert.deepEqual(gb, [`${C.special.resonance.title}|true`], '특화 짝 배너 = 전용 이름');
  assert.ok(gs.includes(`combo:${C.special.resonance.speech}`), '특화 짝 전용 말'); assert.equal(gRows[1], `combo:${C.widen}:${C.special.resonance.speech}`, '호응 줄 = 넓히기 + 전용 말');
  const tw = ts.liveTethers(g.w.tick)[0], smash = play().deputy.skills.find(k => k.id === 'smash')!;
  assert.equal(tw.kind, 'widen'); assert.equal(tw.special, true); assert.equal(tw.radius, smash.radius * 1.5); assert.ok(Math.abs(tw.base - smash.radius) < 1e-9, '고리는 원래 범위에서 넓힌 범위로 커진다');
  const sw = ts.sceneText(ts.scenes[0]); assert.ok(sw.includes(C.special.resonance.name) && sw.includes('넓히기'), sw);
  // 한 판 전체: 연계 횟수 = (틱, 필살기 기사)가 다른 호응 묶음 수
  const R = play(), w2 = createWorld(R, GOLD_SEED), t2 = new ComboTracker(T, L); t2.begin(w2); const keys = new Set<string>();
  while (!w2.result) { step(w2, []); for (const e of w2.events) if (e.type === 'combo') keys.add(`${e.t}:${e.id}`); t2.feed(w2, w2.events); t2.visible(w2.tick); }
  assert.ok(keys.size >= 1); assert.equal(t2.count, keys.size);
});

test('연계 ⑨ 왼쪽 포트레이트 판정(순수): 필살기 칸 «준비» = 실제 준비 상태(살아 있음 · 필살기 있음 · 쿨 0 · 쓰는 중·아끼는 중 아님)와 한 판 내내 일치 · 쿨 비율 0~1 로 줄어듦 · 마법 기사 = 없음 · 관계 끈 = 관계가 켜진 쌍만(검×창 범용 · 검×마법 특화) · 가까움 = 지금 거리 ≤ near · 쓰러지면 끈이 사라짐 · 연계 규칙이 꺼지면 끈 없음', () => {
  const R = play(), w = createWorld(R, 8), ids = arenaKnights(w, 0).map(u => u.id), C = R.arena!.combo!;
  assert.deepEqual(portLinks(w, ids).map(l => [l.a, l.b, l.special]), [[0, 1, false], [0, 2, true]], '기본 편성: 검×창(범용) · 검×마법(특화) — 창×마법은 줄 없음');
  let ready = 0, cool = 0, casting = 0, lastFrac = 1, nearSeen = 0, farSeen = 0;
  while (!w.result) {
    step(w, []);
    const st = portStates(w, ids, ARENA_TEXT);
    ids.forEach((id, i) => {
      const u = w.units[id], real = u.state !== 'dead' && !!R.unitTypes[u.type].enemyUlt && u.ultCd === 0 && u.holdWhy < 0 && !w.enemyUlts.some(e => e.id === id) && !w.dashes.some(d => d.id === id && d.d === -1);
      assert.equal(st[i].ult.kind === 'ready', real, `틱 ${w.tick} 기사 ${i}: 준비 표시 = 실제 준비`);
      assert.ok(st[i].ult.frac >= 0 && st[i].ult.frac <= 1); assert.equal(st[i].dead, u.state === 'dead');
      if (st[i].ult.kind === 'ready') ready++; else if (st[i].ult.kind === 'cool') cool++; else if (st[i].ult.kind === 'casting') casting++;
      if (R.unitTypes[u.type].enemyUlt === undefined && u.state !== 'dead') assert.equal(st[i].ult.kind, 'none', '마법 기사 = 필살기 없음');
    });
    if (w.tick < 500 && st[0].ult.kind === 'cool') { assert.ok(st[0].ult.frac <= lastFrac, '개전 쿨 고리는 줄어든다'); lastFrac = st[0].ult.frac; }
    for (const l of portLinks(w, ids)) {
      const a = w.units[ids[l.a]], b = w.units[ids[l.b]]; assert.ok(a.state !== 'dead' && b.state !== 'dead', '쓰러진 기사와의 끈은 없다');
      const d2 = (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z), nr = bondOf(C, a.type, b.type)!.near ?? C.near; assert.equal(l.near, d2 <= nr * nr, '가까움 = 그 짝의 «근처»'); if (l.near) nearSeen++; else farSeen++;
    }
  }
  assert.ok(ready > 0 && cool > 0 && casting > 0, `준비 ${ready} · 쿨 ${cool} · 쓰는 중 ${casting} 이 다 나왔다`); assert.ok(lastFrac < 1); assert.ok(nearSeen > 0 && farSeen > 0, `가까움 ${nearSeen} · 멂 ${farSeen}`);
  const off = play(); off.arena!.combo!.enabled = false; assert.deepEqual(portLinks(createWorld(off, 1), ids), []);
});

test('연계 ⑩ 결과 창 재료 · 배속: 결정적 장면 = 연계 장면이 맨 위(시간 순) → 그 밖 · 모두 max 줄까지 · 연계 횟수 글 «연계 n회» · 배속 0.5 / 1 / 2 / 4 / 8 · 빠른 배속은 한 프레임 최대 틱을 올린다(8배가 6배로 돌지 않게)', () => {
  assert.deepEqual(scenesComboFirst(['c1', 'c2'], ['m1', 'm2', 'm3'], 4), ['c1', 'c2', 'm1', 'm2']);
  assert.deepEqual(scenesComboFirst([], ['m1'], 6), ['m1']); assert.deepEqual(scenesComboFirst(['c1', 'c2', 'c3'], ['m1'], 2), ['c1', 'c2']);
  assert.ok(ARENA_TEXT.combo.count.includes('{n}')); assert.ok(ARENA_TEXT.combo.scene.includes('{a}') && ARENA_TEXT.combo.scene.includes('{b}'));
  assert.deepEqual([...ARENA_SPEEDS], [0.5, 1, 2, 4, 8]);
  assert.equal(maxTicksFor(1), 6); assert.equal(maxTicksFor(0.5), 6); assert.equal(maxTicksFor(4), 8); assert.equal(maxTicksFor(8), 16);
  for (const v of ARENA_SPEEDS) assert.ok(maxTicksFor(v) >= v, `배속 ${v}: 60Hz 한 프레임 몫(${v}틱)을 다 돌릴 수 있다`);
});

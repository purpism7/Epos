// 패시브 기술의 1단계(2026-11-30 셋째 · rules.evade.passive) — «능력치-항목-정의-한장»(Epos/Docs/20_시스템 · 읽기만) 3-34 ~ 3-37:
//   막기는 모든 기사 · 대시는 대시 패시브를 가진 기사만 · 패링 패시브는 1단계에선 막기 · 대시 패시브 기사는 HP 가 문턱(0.3 × min(1, 판단력 / 15)) 아래면 대시.
import test from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { World } from '../src/sim/types.ts';
import { arenaSpecRules, BLOCK_RULE, boardOverlay, EVADE_RULE, overlayRules, PARRY_RULE, PASSIVE_RULE } from '../src/game/arenaRules.ts';
import { blockMul, parryRate } from '../src/sim/mental.ts';
import { lowHpLine, prefersBlock } from '../src/sim/systems/block.ts';
import { createWorld, step, stateHash } from '../src/sim/world.ts';

const BASE = rulesJson as unknown as Rules;
const offGate = (R: Rules): Rules => (R.block ? { ...R, block: { ...R.block, minArt: 0 } } : R);   // 막기 문턱(3-49 · 기본 12)을 끈 판 = 문턱 전 동작 — 이 파일의 옛 시험은 그 판을 본다
const oldArts = (R: Rules): Rules => overlayRules(R, { unitTypes: Object.fromEntries(['pochi', 'radia', 'norte', 'foeFighter'].map(t => [t, { stats: { guardArt: 10 } }])) });   // 3-52 전 바탕값(방어술 모두 10) — 옛 커밋 해시와 맞대는 시험만
const boardRules = (k: string) => offGate(overlayRules(arenaSpecRules(BASE), boardOverlay(k)));
const close = (a: number, b: number, m = '') => assert.ok(Math.abs(a - b) <= 1e-9, `${m} ${a} ≈ ${b}`);

test('패시브 ① — 패시브 키 없음(판 P0 = 명세 판 + 418e3b4 한 고름) = 418e3b4 와 해시까지 같음 · 패시브는 정해지지 않음', () => {
  const want = ['11c19b72', '9fbb63f0', '272065aa'];   // 418e3b4 에서 셈한 값(명세 판 + 막기 + 대시 + choose · 시드 1 · 2 · 3)
  for (let s = 1; s <= 3; s++) {
    const w = createWorld(oldArts(boardRules('P0')), s); assert.ok(w.units.every(u => u.pas === 0));
    while (!w.result) step(w, []);
    assert.equal(stateHash(w), want[s - 1], `시드 ${s}`);
  }
  assert.equal(BASE.evade, undefined); assert.ok(!boardRules('P0').evade?.passive && !boardRules('L0').evade?.passive, 'P0 · L0 = 패시브 끔');
  assert.ok(boardRules('P').evade?.passive && boardRules('L').evade?.passive, 'P · L = 패시브 켬');
});

test('패시브 ② — 클래스 → 패시브(검 · 방패 = 패링 · 창 · 궁수 = 대시) · 명단의 passive 가 덮어씀 · 문턱 = 0.3 × min(1, 판단력 / 15) · 문턱 위 / 아래의 고름', () => {
  const w = createWorld(boardRules('P'), 1), by = (t: string) => w.units.find(u => u.type === t)!;
  assert.deepEqual(['pochi', 'radia', 'norte', 'foeFighter', 'foeLancer', 'foeArcher'].map(t => by(t).pas), [2, 1, 2, 1, 2, 2]);
  const L = createWorld(boardRules('L'), 1); assert.deepEqual(L.units.filter(u => u.team === 1 && u.disp >= 0).map(u => u.pas), [2, 2, 0], '판 L: 창 둘 대시 · 궁수 없음(명단 덮어씀)');
  assert.ok(Math.abs(L.units.find(u => u.team === 1 && u.disp >= 0)!.hp - 0.4 * L.rules.unitTypes.foeLancer.hp) < 1e-9, '판 L 시작 HP 40%');
  const u = by('foeLancer'), max = w.rules.unitTypes.foeLancer.hp;
  for (const [j, line] of [[20, 0.3], [18, 0.3], [15, 0.3], [10, 0.2], [4, 0.08]] as const) { u.judg = j; close(lowHpLine(u, PASSIVE_RULE), line, `판단력 ${j}`); }
  u.judg = 18; u.gArt = 10; u.nimble = 10;
  u.hp = max * 0.31; assert.equal(prefersBlock(w, u), true, '문턱 위 · 방어술 = 민첩 → 막기');
  u.hp = max * 0.29; assert.equal(prefersBlock(w, u), false, '문턱 아래 → 대시');
  u.judg = 4; assert.equal(prefersBlock(w, u), true, '판단력 4 는 HP 29% 에서도 아직 막기(문턱 8%)');
  u.hp = max * 0.07; assert.equal(prefersBlock(w, u), false, '판단력 4 · HP 7% → 대시');
  u.hp = max; u.nimble = 18; u.gArt = 3; assert.equal(prefersBlock(w, u), false, '문턱 위는 418e3b4 그대로(민첩 > 방어술 → 대시)');
  const p = by('radia'); p.hp = 1; assert.equal(prefersBlock(w, p), true, '패링 패시브(1단계) = HP 가 낮아도 막기');
});

function tally(R: Rules, seeds: number) {
  const c = { dash: 0, dashNoPas: 0, dashAboveLine: 0, block: 0, blockByDashBelowLine: 0 };
  for (let s = 1; s <= seeds; s++) {
    const w: World = createWorld(R, s); const P = w.rules.evade!.passive!;
    while (!w.result) {
      step(w, []);
      for (const e of w.events) {
        if ((e.type !== 'evade' && e.type !== 'block') || e.phase !== 'start') continue;
        const u = w.units[e.id], hp = u.hp / w.rules.unitTypes[u.type].hp, below = hp < lowHpLine(u, P);
        if (e.type === 'evade') { c.dash++; if (u.pas !== 2) c.dashNoPas++; if (!below && u.gArt >= u.nimble) c.dashAboveLine++; }
        else { c.block++; if (u.pas === 2 && below) c.blockByDashBelowLine++; }
      }
    }
  }
  return c;
}

test('패시브 ③ — 아무도 패시브가 없으면 대시 0(막기만) · 판 P: 대시는 대시 패시브 기사만 · 문턱 위(방어술 = 민첩)에서는 대시 안 함 · 대시 패시브 기사도 문턱 아래에선 막지 않음', () => {
  const none = tally(overlayRules(arenaSpecRules(BASE), { block: { ...BLOCK_RULE, minArt: 0 }, evade: { ...EVADE_RULE, choose: true, passive: { ...PASSIVE_RULE, byCls: {} } } }), 6);
  assert.equal(none.dash, 0, '패시브 없음 → 대시 0'); assert.ok(none.block >= 10, `막기 ${none.block}`);
  const P = tally(boardRules('P'), 12);
  assert.equal(P.dashNoPas, 0, '대시 = 대시 패시브 기사만'); assert.equal(P.dashAboveLine, 0, '문턱 위 · 방어술 = 민첩 → 대시 안 함'); assert.equal(P.blockByDashBelowLine, 0, '문턱 아래 대시 패시브 기사는 막지 않음');
  assert.ok(P.block >= 20, `막기 ${P.block}`);
});

test('패시브 ④ — 판 L: 시작 HP 40% · 판단력 18 은 HP 30% 아래에서 대시로 빼고 · 판단력 4 는 30% 아래에서도 막는다(대시는 8% 아래에서야)', () => {
  const by: Record<string, { dash: number; blockLow: number; dashHp: number[] }> = {};
  for (let s = 1; s <= 20; s++) {
    const w = createWorld(boardRules('L'), s), en = w.units.filter(u => u.disp >= 0 && u.team === 1), names = w.rules.arena!.teams[1].map(k => k.note ?? k.name);   // 능력치 글(note — 2026-12-07 이름에서 뗌)
    while (!w.result) {
      step(w, []);
      for (const e of w.events) {
        if ((e.type !== 'evade' && e.type !== 'block') || e.phase !== 'start') continue;
        const u = w.units[e.id]; if (u.team !== 1 || u.pas !== 2) continue;
        const hp = u.hp / w.rules.unitTypes[u.type].hp, b = by[names[en.indexOf(u)]] ??= { dash: 0, blockLow: 0, dashHp: [] };
        if (e.type === 'evade') { b.dash++; b.dashHp.push(hp); } else if (hp < 0.3) b.blockLow++;
      }
    }
  }
  const hi = by['판단력 18 · 대시 패시브'], lo = by['판단력 4 · 대시 패시브']; assert.ok(hi && lo, JSON.stringify(by));
  assert.ok(hi.dash >= 3 && hi.dashHp.every(h => h < 0.3), `판단력 18 대시 ${JSON.stringify(hi)}`);
  assert.equal(hi.blockLow, 0, '판단력 18 은 30% 아래에서 막지 않음');
  assert.ok(lo.blockLow >= 2 && lo.dashHp.every(h => h < 0.08), `판단력 4 ${JSON.stringify(lo)}`);
});

// ── 패링(2단계 · 2026-11-30 · rules.evade.passive.parry · 항목 정의 3-40 · 3-41) ──
test('패링 ① — 패링 키 없음(판 P · PR0) = 1단계 e3be622 와 해시까지 같음 · 판 PR 은 패링 켬', () => {
  const want = ['11c19b72', '5ca9ad12', '272065aa'];   // e3be622 에서 셈한 값(판 P · 시드 1 · 2 · 3)
  const noParry = (R: Rules): Rules => ({ ...R, evade: { ...R.evade!, passive: PASSIVE_RULE } });   // 판 P 는 3-52 뒤 패링 켬 — 1단계 판 = 패링 키 없이
  for (let s = 1; s <= 3; s++) { const w = createWorld(noParry(oldArts(boardRules('P'))), s); while (!w.result) step(w, []); assert.equal(stateHash(w), want[s - 1], `시드 ${s}`); }
  assert.ok(!boardRules('PR0').evade?.passive?.parry && boardRules('PR').evade?.passive?.parry && boardRules('P').evade?.passive?.parry, 'PR0 끔 · PR · P 켬');
});

test('패링 ② — 성공률 = 민첩 몫 × 방어술 몫: 20/20 · 20/10 · 20/3 = 60 · 40 · 30% · 14/20 = 30% · 10/10 ≈ 6.7% · 8 아래 0', () => {
  for (const [g, n, r] of [[20, 20, 0.6], [20, 10, 0.4], [20, 3, 0.3], [20, 1, 0.3], [20, 30, 0.6], [14, 20, 0.3], [10, 10, 0.4 / 6], [8, 20, 0], [3, 20, 0], [20, 15, 0.5]] as const) close(parryRate(g, n, PARRY_RULE), r, `${g}/${n}`);
});

test('패링 ③ — 판 PR: 패링은 패링 패시브 기사만 · 받아치면 피해 × 0.1 · 놓치면 보통 막기 · 누적 셈 = 한 판 n번 가운데 floor(n × 성공률 + 0.5)번', () => {
  let tries = 0;
  for (let s = 1; s <= 10; s++) {
    const w = createWorld(boardRules('PR'), s), per = new Map<number, [number, number]>();
    while (!w.result) {
      step(w, []);
      for (const e of w.events) {
        if (e.type !== 'block' || e.parry === undefined) continue;
        const u = w.units[e.id]; assert.equal(u.pas, 1, '패링 = 패링 패시브 기사만');
        if (e.phase !== 'held') continue;
        tries++; const p = per.get(u.id) ?? [0, 0]; p[0]++; p[1] += e.parry; per.set(u.id, p);
        const m = e.parry ? PARRY_RULE.perfectMul : blockMul(u.gArt, BLOCK_RULE), dmg = e.saved! / (1 - m);   // saved = 원래 피해 × (1 − 배율)
        assert.ok(dmg > 0, '피해 배율이 맞음');
      }
    }
    for (const [id, [n, ok]] of per) assert.equal(ok, Math.floor(n * parryRate(w.units[id].gArt, w.units[id].nimble, PARRY_RULE) + 0.5 + 1e-9), `시드 ${s} 기사 ${id}`);
  }
  assert.ok(tries >= 20, `시도 ${tries}`);
});

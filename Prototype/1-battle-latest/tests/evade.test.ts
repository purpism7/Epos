// 대시로 피하기의 첫 판(2026-11-30 · rules.evade) — «능력치-항목-정의-한장» 3-30 · «능력치-걸-자리-전수-한장»(Epos/Docs/20_시스템 · 읽기만) 3-2 · 4절 B4 · 5절 차례 10.
import test from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { World } from '../src/sim/types.ts';
import { arenaSpecRules, BLOCK_RULE, boardOverlay, EVADE_RULE, overlayRules } from '../src/game/arenaRules.ts';
import { nimbleMul, NIMBLE_MID } from '../src/sim/mental.ts';
import { evadeDist, strikeZone } from '../src/sim/systems/evade.ts';
import { inZone } from '../src/sim/systems/threat.ts';
import { createWorld, step, stateHash } from '../src/sim/world.ts';

const BASE = rulesJson as unknown as Rules;
const close = (a: number, b: number, m = '', e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${m} ${a} ≈ ${b}`);
const offGate = (R: Rules): Rules => (R.block ? { ...R, block: { ...R.block, minArt: 0 } } : R);   // 막기 문턱(3-49 · 기본 12)을 끈 판 = 문턱 전 동작 — 이 파일의 옛 시험은 그 판을 본다
const boardRules = (k: string) => offGate(overlayRules(arenaSpecRules(BASE), boardOverlay(k)));

test('대시 피하기 0 — 데이터 · 식: mul(민첩, 0.3) 20 / 10 / 3 = 1.3 / 1 / 0.79 · 궁수 대시 거리 1.19 / 0.91 / 0.72 · 기본 판 · 명세 판엔 규칙이 없다 · W 켬 · W0 끔', () => {
  close(nimbleMul(20, 0.3), 1.3, '20'); close(nimbleMul(10, 0.3), 1, '10'); close(nimbleMul(3, 0.3), 0.79, '3'); close(nimbleMul(40, 0.3), 1.3, '20 위는 자름'); assert.equal(NIMBLE_MID, 10);
  assert.equal(BASE.evade, undefined); assert.equal(arenaSpecRules(BASE).evade, undefined);
  assert.deepEqual(EVADE_RULE.noWeapons, ['enemySwordShield']); assert.equal(EVADE_RULE.distMul, 0.4);
  const R = boardRules('W'); assert.ok(R.evade && !boardRules('W0').evade, 'W 켬 · W0 끔');
  const w = createWorld(R, 1), archer = w.units.find(u => u.type === 'foeArcher')!;
  for (const [n, d] of [[20, 1.18560], [10, 0.912], [3, 0.72048]] as const) { archer.nimble = n; close(evadeDist(w, archer, R.evade!), d, `민첩 ${n}`, 1e-4); }
  assert.deepEqual(w.units.filter(u => u.type === 'foeLancer').map(u => u.nimble), [18, 3], '판 W 의 두 창 기사 = 민첩 18 / 3');
});

test('대시 피하기 ① — 규칙 끔(W0) = b40fa9a 의 같은 판과 해시까지 같음(민첩 칸은 읽히지만 쓰이지 않음) · 대시 상태가 안 생김', () => {
  const want = ['1b1ef3c1', '8ad96786', '8a793cd0'];   // b40fa9a 에서 셈한 값(같은 적 명단 덮개 · 시드 1 · 2 · 3 — 옛 판은 evade · nimble 을 모른다)
  for (let s = 1; s <= 3; s++) {
    const w = createWorld(boardRules('W0'), s);
    while (!w.result) { step(w, []); assert.ok(w.units.every(u => u.evd === -1)); assert.ok(!w.events.some(e => e.type === 'evade')); }
    assert.equal(stateHash(w), want[s - 1], `시드 ${s}`);
  }
});

type Count = { start: number; byNimble: Record<number, { clear: number; caught: number }>; shield: number; aimedOk: number; insideOk: number; newAtk: number; outsideHit: number };
function count(k: string, seeds: number): Count {
  const c: Count = { start: 0, byNimble: {}, shield: 0, aimedOk: 0, insideOk: 0, newAtk: 0, outsideHit: 0 };
  for (let s = 1; s <= seeds; s++) {
    const w: World = createWorld(boardRules(k), s);
    while (!w.result) {
      const before = w.units.map(u => ({ wind: u.atkWind, dashing: u.evd >= 0 && w.tick + 1 < u.evdUntil }));   // step 이 틱을 먼저 하나 올린다 — 이번 step 의 틱에도 대시 중인가
      step(w, []);
      for (const e of w.events) {
        if (e.type !== 'evade') continue;
        const u = w.units[e.id], a = w.units[e.src];
        if (w.rules.unitTypes[u.type].weapon === 'enemySwordShield') c.shield++;
        if (e.phase === 'start') { c.start++; if ((a.atkTarget >= 0 ? a.atkTarget : a.target) === u.id) c.aimedOk++; if (e.need! > 0) c.insideOk++; continue; }
        const b = c.byNimble[u.nimble] ??= { clear: 0, caught: 0 }; b[e.phase]++;
        if (e.phase === 'clear' && w.events.some(h => h.type === 'hit' && h.src === e.src && h.dst === e.id)) c.outsideHit++;
      }
      for (const u of w.units) if (before[u.id].dashing && before[u.id].wind === 0 && u.atkWind > 0) c.newAtk++;
    }
  }
  return c;
}

test('대시 피하기 ② — 판 W: 나를 노린 강공격 · 범위 안일 때만 대시 · 방패 든 기사는 안 함 · 대시 동안 새 공격 없음 · clear 면 그 강공격에 안 맞음 · 민첩 18 이 3 보다 뚜렷이 더 빠져나감', () => {
  const W = count('W', 16);
  assert.ok(W.start >= 20, `대시 ${W.start}`);
  assert.equal(W.aimedOk, W.start, '대시 = 그 공격자의 표적이 나'); assert.equal(W.insideOk, W.start, '범위 안일 때만'); assert.equal(W.shield, 0, '검 · 방패는 대시 안 함');
  assert.equal(W.newAtk, 0, '대시 동안 새 예비동작 없음'); assert.equal(W.outsideHit, 0, '빠져나갔다(clear)면 그 강공격에 안 맞음');
  const hi = W.byNimble[18], lo = W.byNimble[3]; assert.ok(hi && lo, JSON.stringify(W.byNimble));
  const rate = (b: { clear: number; caught: number }) => b.clear / (b.clear + b.caught);
  assert.ok(rate(hi) - rate(lo) >= 0.2, `민첩 18 ${rate(hi).toFixed(2)} · 3 ${rate(lo).toFixed(2)}`);
});

test('대시 피하기 ③ — 범위 판정 = 맞는 순간의 판정: 부채꼴(큰 휘두르기) · 선(강한 찌르기)의 안 · 밖', () => {
  const R = boardRules('W'), w = createWorld(R, 1);
  const sword = w.units.find(u => u.type === 'radia')!, lance = w.units.find(u => u.type === 'pochi')!, tgt = w.units.find(u => u.type === 'foeArcher')!;
  const set = (a: typeof sword, step: string) => { const wp = R.weapons![R.unitTypes[a.type].weapon!]; a.atkStep = wp.seq.indexOf(step); a.x = 0; a.z = 0; a.aimX = 1; a.aimZ = 0; };
  set(sword, 'sweep'); const cz = strikeZone(w, sword, tgt)!; assert.equal(cz.kind, 'cone');
  const reach = 1.2 + R.unitTypes.radia.radius + R.unitTypes.foeArcher.radius;
  assert.ok(inZone(cz, reach - 0.05, 0, 0) && !inZone(cz, reach + 0.05, 0, 0), '앞쪽 거리'); assert.ok(!inZone(cz, -1, 0, 0), '뒤'); assert.ok(inZone(cz, 0.7, 0.7 * 1.6, 0) && !inZone(cz, 0.5, 0.95, 0), '60° 안 · 밖');
  set(lance, 'heavyThrust'); const lz = strikeZone(w, lance, tgt)!; assert.equal(lz.kind, 'band');
  const half = 0.6 / 2 + R.unitTypes.foeArcher.radius;
  assert.ok(inZone(lz, 1, half - 0.02, 0) && !inZone(lz, 1, half + 0.02, 0), '띠 폭'); assert.ok(inZone(lz, 1, half - 0.02, 0.15) && inZone(lz, 1, half + 0.1, 0.15), '여유 margin 만큼 넓음');
});

// ── 막기와 대시를 한 고름으로(2026-11-30 둘째 · rules.evade.choose · 항목 정의 3-31) ──
test('한 고름 ① — choose 없음 = ba882ab(대시 첫 판)과 해시까지 같음(막기 + 대시를 따로 켠 판)', () => {
  const want = ['8f2a856a', '79b946b2', 'c1ec2944'];   // ba882ab 에서 셈한 값(판 X0 덮개 + 막기 + 대시 · 시드 1 · 2 · 3)
  for (let s = 1; s <= 3; s++) {
    const w = createWorld(overlayRules(boardRules('X0'), { block: { ...BLOCK_RULE, minArt: 0 }, evade: EVADE_RULE }), s);
    while (!w.result) step(w, []);
    assert.equal(stateHash(w), want[s - 1], `시드 ${s}`);
  }
  assert.ok(boardRules('X').evade?.choose && boardRules('X').block && boardRules('W').evade?.choose, 'W · X = 한 고름'); assert.ok(!boardRules('X0').evade && !boardRules('X0').block, 'X0 끔');
});

test('한 고름 ② — 판 X: 방어술 ≥ 민첩 = 막기만 · 아니면 대시만 · 방어술 18 기사는 막고 민첩 18 기사는 대시 · 원거리 기사도 막는다', () => {
  let wrongBlock = 0, wrongDash = 0, ranged = 0; const blk: Record<string, number> = {}, dash: Record<string, number> = {};
  for (let s = 1; s <= 12; s++) {
    const w = createWorld(boardRules('X'), s);
    while (!w.result) {
      step(w, []);
      for (const e of w.events) {
        if ((e.type === 'block' || e.type === 'evade') && e.phase === 'start') {
          const u = w.units[e.id], k0 = w.rules.arena!.teams[u.team][w.units.filter(o => o.disp >= 0 && o.team === u.team).indexOf(u)], nm = k0 ? k0.note ?? k0.name : u.type;   // 볼 판의 능력치 글(note — 2026-12-07 이름에서 뗌)
          if (e.type === 'block') { blk[nm] = (blk[nm] ?? 0) + 1; if (u.gArt < u.nimble) wrongBlock++; if (w.rules.unitTypes[u.type].projectile) ranged++; }
          else { dash[nm] = (dash[nm] ?? 0) + 1; if (u.gArt >= u.nimble) wrongDash++; }
        }
      }
    }
  }
  assert.equal(wrongBlock, 0, '막는 기사 = 방어술 ≥ 민첩'); assert.equal(wrongDash, 0, '대시하는 기사 = 민첩 > 방어술');
  assert.ok((blk['방어술 18 · 민첩 3'] ?? 0) >= 3 && !dash['방어술 18 · 민첩 3'], `막기 ${JSON.stringify(blk)}`);
  assert.ok((dash['방어술 3 · 민첩 18'] ?? 0) >= 3 && !blk['방어술 3 · 민첩 18'], `대시 ${JSON.stringify(dash)}`);
  assert.ok(ranged >= 1, `원거리 기사의 막기 ${ranged}`);
});

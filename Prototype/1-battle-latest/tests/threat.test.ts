// 판단력의 첫 판 — 필살기 예고 영역에서 비켜섬(2026-11-28 · rules.threat) — 기준 한 장 «역할-기대-행동-위협-점수-한장»(Epos/Docs/20_시스템 · 읽기만) 3-5 의 시험 1 · 2 · 3 · 4 · 6(5 = 여럿이면 · 이번 범위 밖) + 시뮬 쪽.
// 공통(3-5): 빠르기 2 · 반응 0.4 · margin 0.15 · 내려찍기 반경 1.6.
import test from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { arenaSpecRules, boardOverlay, overlayRules, THREAT_RULE } from '../src/game/arenaRules.ts';
import { canEscape, threatCounted, threatSalience } from '../src/sim/mental.ts';
import { escapeSpot, exitDist, inZone, type Zone } from '../src/sim/systems/threat.ts';
import { createWorld, step, stateHash } from '../src/sim/world.ts';

const BASE = rulesJson as unknown as Rules;
const T = { ...THREAT_RULE };
const SMASH: Zone = { kind: 'circle', x: 0, z: 0, r: 1.6 };
const WALL = [7.5, 5] as const;   // 경기장 반폭 − 가장자리 여유(넉넉한 판)
const close = (a: number, b: number, m = '') => assert.ok(Math.abs(a - b) <= 1e-6, `${m} ${a} ≈ ${b}`);

test('위협 0 — 데이터: 기준 한 장 3-4 의 키 · 값(⚑) 그대로 · 이번 판 kinds = ult 만 · 기본 판엔 규칙이 없다', () => {
  assert.deepEqual(THREAT_RULE, { on: true, kinds: ['ult'], react: 0.4, margin: 0.15, salAimed: 1, salConcrete: 1, concreteSec: 1.2 });
  assert.equal(BASE.threat, undefined); assert.equal(arenaSpecRules(BASE).threat, undefined, '명세 맞춤 판에도 없음(볼 판 J · 셈 도구만 켬)');
});

test('위협 1 — 판단력 18 · 동료를 노린 내려찍기 영역 안(중심에서 1.0) · 1단계(남은 2.4초) → 셈에 넣음 · 벗어날 거리 0.75 → 비켜섬(바깥쪽)', () => {
  const sal = threatSalience(false, false, T); assert.equal(sal, 0);
  assert.equal(threatCounted(sal, 18), true, 'sal 0 + 0.5 ≥ θ 0.2');
  assert.equal(inZone(SMASH, 1, 0, T.margin), true);
  const sp = escapeSpot(SMASH, 1, 0, 0, T.margin, WALL[0], WALL[1])!;
  close(sp.dist, 0.75, '벗어날 거리'); close(sp.x, 1.75, '바깥쪽'); close(sp.z, 0);
  assert.equal(canEscape(2.4, T.react, sp.dist, 2), true, '0.38초 < 2.0');
});

test('위협 2 — 1과 같고 판단력 4 → 셈에 안 넣음 → 그대로(맞음)', () => {
  assert.equal(threatCounted(threatSalience(false, false, T), 4), false, 'sal 0 + 0.5 < θ 1.6');
});

test('위협 3 — 판단력 4 · 나를 노린 내려찍기 · 2단계(남은 1.0초) · 중심 0 → 셈에 넣지만 피할 수 없음 → 하던 일 계속', () => {
  const sal = threatSalience(true, true, T); assert.equal(sal, 2);
  assert.equal(threatCounted(sal, 4), true, 'sal 2 + 0.5 ≥ 1.6');
  const sp = escapeSpot(SMASH, 0, 0, 0, T.margin, WALL[0], WALL[1])!;
  close(sp.dist, 1.75, '한가운데 → 1.75'); close(sp.x, -1.75, '한가운데면 내 진영 쪽(팀 0 = −x)');
  assert.equal(canEscape(1.0, T.react, sp.dist, 2), false, '0.88초 > 1.0 − 0.4 = 0.6');
});

test('위협 4 — 판단력 10 · 나를 노린 내려찍기 · 1단계(남은 2.4초) · 중심 0 → 1단계부터 비켜섬', () => {
  const sal = threatSalience(true, false, T); assert.equal(sal, 1);
  assert.equal(threatCounted(sal, 10), true, 'sal 1 + 0.5 ≥ θ 1.0');
  const sp = escapeSpot(SMASH, 0, 0, 0, T.margin, WALL[0], WALL[1])!;
  assert.equal(canEscape(2.4, T.react, sp.dist, 2), true, '0.88 < 2.0');
  // 문턱의 눈금(3-1 ③): 15 이상 = 모두 · 5~14 = 하나만 갖춰도 · 4 이하 = 둘 다
  assert.deepEqual([20, 15, 14, 5, 4, 1].map(j => [0, 1, 2].map(s => threatCounted(s, j))), [[true, true, true], [true, true, true], [false, true, true], [false, true, true], [false, false, true], [false, false, true]]);
});

test('위협 6 — 결정론: 같은 상태 두 번 = 같은 결과 · 비켜설 방향 둘이 같은 거리면 후보 순서로(바깥쪽이 벽에 막히면 왼 90° 먼저) · 띠(관통 돌진)', () => {
  const a = escapeSpot(SMASH, 0.3, 0.2, 1, T.margin, WALL[0], WALL[1]), b = escapeSpot(SMASH, 0.3, 0.2, 1, T.margin, WALL[0], WALL[1]);
  assert.deepEqual(a, b);
  // 바깥쪽(팀 0 = −x)이 벽 너머 → 왼 90°(0, −1) · 오른 90°(0, +1) 가 같은 거리 → 앞 순서(왼 90°)
  const near: Zone = { kind: 'circle', x: -6.5, z: 0, r: 1.6 }, sp = escapeSpot(near, -6.5, 0, 0, T.margin, WALL[0], WALL[1])!;
  close(sp.x, -6.5); close(sp.z, -1.75, '왼 90° 먼저');
  // 띠: 길(0,0 → 6,0 · 반폭 0.6 + 내 반경 0.4) 위 z 0.3 에 선 기사 → 길에 수직으로 내가 선 쪽(+z) · 벗어날 거리 = 1.0 + 0.15 − 0.3
  const band: Zone = { kind: 'band', x0: 0, z0: 0, x1: 6, z1: 0, half: 1.0, endR: 1.8 }, bs = escapeSpot(band, 2, 0.3, 0, T.margin, WALL[0], WALL[1])!;
  assert.ok(Math.abs(bs.dist - 0.85) < 1e-3 && bs.z > 1.14 && Math.abs(bs.x - 2) < 1e-9, `띠 ${JSON.stringify(bs)}`);
  assert.equal(exitDist(band, 2, 3, 0, 1, T.margin), 0, '이미 밖이면 0');
});

/** 볼 판 J / J0 의 세계(명세 맞춤 판 + 볼 판 덮개 — 화면과 같은 규칙). */
const boardRules = (k: string) => overlayRules(arenaSpecRules(BASE), boardOverlay(k));

test('위협 시뮬 ① — 규칙 끔(J0) = 5a74357 의 같은 판(판단력만 18 / 4 로 바꾼 «기본»)과 해시까지 같음 · 예고에 표적 칸(tg)이 안 생김', () => {
  const want = ['bf83a4ab', '055a6ce5'];   // 5a74357 에서 셈한 값(같은 종류 능력치 덮개 · 시드 1 · 2)
  for (let s = 1; s <= 2; s++) {
    const w = createWorld(boardRules('J0'), s); let tg = false;
    while (!w.result) { step(w, []); if (w.enemyUlts.some(e => e.tg !== undefined)) tg = true; assert.ok(w.units.every(u => u.thr === -1)); }
    assert.equal(stateHash(w), want[s - 1], `시드 ${s}`); assert.equal(tg, false);
  }
});

test('위협 시뮬 ② — 판 J(우리 18 · 적 4): 비켜선 우리 기사는 그 필살기에 거의 안 맞고 · 우리 필살기 맞음이 J0 보다 적다', () => {
  const count = (k: string) => {
    let hit = 0, dodged = 0, dodgedHit = 0, casts = 0;
    for (let s = 1; s <= 6; s++) {
      const w = createWorld(boardRules(k), s), mark = new Map<number, Set<number>>();
      while (!w.result) {
        step(w, []);
        for (const u of w.units) if (u.disp >= 0 && u.thr >= 0) { let m = mark.get(u.thr); if (!m) mark.set(u.thr, m = new Set()); if (!m.has(u.id)) { m.add(u.id); dodged++; } }
        for (const e of w.events) {
          if (e.type === 'enemyUlt' && w.units[e.id].team === 1) { casts++; mark.set(e.id, new Set()); }
          if (e.type === 'ultLand' && w.units[e.id].team === 1) for (const h of w.events) if (h.type === 'hit' && h.kind === 'deputy' && h.src === e.id && w.units[h.dst].disp >= 0) { hit++; if (mark.get(e.id)?.has(h.dst)) dodgedHit++; }
          if (e.type === 'dashHit' && w.units[e.id].team === 1 && w.units[e.target].disp >= 0) { hit++; if (mark.get(e.id)?.has(e.target)) dodgedHit++; }
        }
      }
    }
    return { hit, dodged, dodgedHit, casts };
  };
  const J = count('J'), J0 = count('J0');
  assert.ok(J.dodged > 0 && J0.dodged === 0, `비켜섬 J ${J.dodged} / J0 ${J0.dodged}`);
  assert.ok(J.hit < J0.hit, `우리 필살기 맞음 J ${J.hit} < J0 ${J0.hit}`);
  assert.ok(J.dodgedHit <= J.dodged * 0.2, `비켜서기로 하고도 맞음 ${J.dodgedHit} / ${J.dodged}`);
});

test('위협 시뮬 ③ — 한 팀만(teams [0]): 적은 비켜서지 않는다 · 결정론(같은 시드 두 번 같은 해시)', () => {
  const R = boardRules('J'); R.threat = { ...THREAT_RULE, teams: [0] };
  const run = () => { const w = createWorld(R, 3); let foe = 0; while (!w.result) { step(w, []); for (const u of w.units) if (u.disp >= 0 && u.team === 1 && u.thr >= 0) foe++; } return { h: stateHash(w), foe }; };
  const a = run(), b = run(); assert.equal(a.foe, 0); assert.equal(a.h, b.h);
});

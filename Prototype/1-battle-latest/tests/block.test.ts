// 막기를 스스로 고르는 첫 판(2026-11-30 · rules.block) — «능력치-걸-자리-전수-한장»(Epos/Docs/20_시스템 · 읽기만) 3-2 · 4절 C2 · 5절 차례 9.
import test from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { World } from '../src/sim/types.ts';
import { arenaSpecRules, BLOCK_RULE, boardOverlay, overlayRules } from '../src/game/arenaRules.ts';
import { blockMul, GUARD_ART_MID } from '../src/sim/mental.ts';
import { createWorld, step, stateHash } from '../src/sim/world.ts';

const BASE = rulesJson as unknown as Rules;
const close = (a: number, b: number, m = '') => assert.ok(Math.abs(a - b) <= 1e-9, `${m} ${a} ≈ ${b}`);
const offGate = (R: Rules): Rules => (R.block ? { ...R, block: { ...R.block, minArt: 0 } } : R);   // 막기 문턱(3-49 · 기본 12)을 끈 판 = 문턱 전 동작 — 이 파일의 옛 시험은 그 판을 본다
const OLD_K = [18, 3].map((a, i) => ({ type: 'foeFighter', name: `방어술 ${a}`, disp: 'duel', row: 'front', mission: 'vanguard', z: i ? 1.5 : -1.5, stats: { judgment: 18, guardArt: a } })).concat([{ type: 'foeArcher', name: '적 궁수', disp: 'evasive', row: 'back' } as never]);   // 3-52 전 판 K · K0 의 적 명단
const oldArts = (R: Rules): Rules => overlayRules(R, { unitTypes: Object.fromEntries(['pochi', 'radia', 'norte', 'foeFighter'].map(t => [t, { stats: { guardArt: 10 } }])) });   // 3-52 전 바탕값(방어술 모두 10) — 옛 커밋 해시와 맞대는 시험만
const oldK = (R: Rules): Rules => { const r = oldArts(R); r.arena!.teams = [r.arena!.teams[0], OLD_K as never]; return r; };
const boardRules = (k: string, extra?: unknown) => { const R = offGate(overlayRules(arenaSpecRules(BASE), boardOverlay(k))); return extra ? overlayRules(R, extra) : R; };

test('막기 0 — 데이터 · 식: C2 배율 20 / 10 / 1 = 0.2 / 0.4 / 0.58 · 기본 판 · 명세 판엔 규칙이 없다 · 방패 든 무기만', () => {
  close(blockMul(20, BLOCK_RULE), 0.2, '20'); close(blockMul(10, BLOCK_RULE), 0.4, '10'); close(blockMul(1, BLOCK_RULE), 0.58, '1');
  close(blockMul(30, BLOCK_RULE), 0.2, '20 위는 자름'); assert.equal(GUARD_ART_MID, 10);
  assert.equal(BASE.block, undefined); assert.equal(arenaSpecRules(BASE).block, undefined);
  assert.deepEqual(BLOCK_RULE.weapons, ['enemySwordShield']);
  assert.ok(boardRules('K').block && !boardRules('K0').block, 'K 켬 · K0 끔');
});

test('막기 ① — 규칙 끔(K0) = 01e662d 의 같은 판과 해시까지 같음(방어술 칸은 읽히지만 쓰이지 않음) · 막기 상태가 안 생김', () => {
  const want = ['c9f6a836', '5eed46c8'];   // 01e662d 에서 셈한 값(같은 적 명단 덮개 · 시드 1 · 2 — 옛 판은 guardArt 칸을 모른다)
  for (let s = 1; s <= 2; s++) {
    const w = createWorld(oldK(boardRules('K0')), s);
    while (!w.result) { step(w, []); assert.ok(w.units.every(u => u.blk === -1)); assert.ok(!w.events.some(e => e.type === 'block')); }
    assert.equal(stateHash(w), want[s - 1], `시드 ${s}`);
  }
});

type Count = { start: number; held: number; byArt: Record<number, { held: number; got: number; saved: number }>; wrongType: number; newAtk: number; aimedOk: number };
function count(k: string, seeds: number, extra?: unknown, gate = false): Count {
  const c: Count = { start: 0, held: 0, byArt: {}, wrongType: 0, newAtk: 0, aimedOk: 0 };
  for (let s = 1; s <= seeds; s++) {
    const w: World = createWorld(gate ? overlayRules(overlayRules(arenaSpecRules(BASE), boardOverlay(k)), extra ?? {}) : boardRules(k, extra), s);
    while (!w.result) {
      const before = w.units.map(u => ({ wind: u.atkWind, blk: u.blk }));
      step(w, []);
      for (const e of w.events) {
        if (e.type !== 'block') continue;
        const u = w.units[e.id], ut = w.rules.unitTypes[u.type];
        if (ut.weapon !== 'enemySwordShield' || ut.projectile) c.wrongType++;
        if (e.phase === 'start') { c.start++; const a = w.units[e.src]; if ((a.atkTarget >= 0 ? a.atkTarget : a.target) === u.id) c.aimedOk++; }
        else {
          c.held++; const hit = w.events.find(h => h.type === 'hit' && h.dst === e.id && h.src === e.src);
          const b = c.byArt[u.gArt] ??= { held: 0, got: 0, saved: 0 }; b.held++; b.saved += e.saved ?? 0; if (hit && hit.type === 'hit') b.got += hit.dmg;
        }
      }
      for (const u of w.units) { const b = before[u.id]; if (b.blk >= 0 && u.blk >= 0 && b.wind === 0 && u.atkWind > 0) c.newAtk++; }
    }
  }
  return c;
}

test('막기 ② — 판 K(3-52 · 문턱 12 켬): 나를 노린 강공격만 막기 시작 · 검 · 방패 기사만 · 막는 동안 새 공격 없음 · 방어술 20 은 12 보다 «막고 받은 피해»가 적다 · 방어술 8 은 안 막음', () => {
  const K = count('K', 6, undefined, true);
  assert.ok(K.start >= 6 && K.held >= 6, `막기 시작 ${K.start} · 막아 냄 ${K.held}`);
  assert.equal(K.aimedOk, K.start, '막기 시작 = 그 공격자의 표적이 나'); assert.equal(K.wrongType, 0, '창 · 활은 안 막음'); assert.equal(K.newAtk, 0, '막는 동안 새 예비동작 없음');
  const hi = K.byArt[20], lo = K.byArt[12]; assert.ok(hi?.held && lo?.held, JSON.stringify(K.byArt)); assert.equal(K.byArt[8], undefined, '방어술 8 = 문턱 아래 · 안 막음');
  const frac = (b: { got: number; saved: number }) => b.got / (b.got + b.saved);   // 막고 받은 몫 ≈ 배율 0.2 / 0.36(그로기 배율 · 보호막이 끼면 조금 다름)
  assert.ok(Math.abs(frac(hi) - 0.24) < 0.06 && Math.abs(frac(lo) - 0.40) < 0.06 && frac(hi) < frac(lo), `막고 받은 몫 20 ${frac(hi).toFixed(3)} · 12 ${frac(lo).toFixed(3)}`);
});

test('막기 ③ — 판단력 4 는 같은 판에서 막기를 덜 고른다(구체화된 것만 셈에 넣음 — 비켜섬과 같은 문턱)', () => {
  const R = boardRules('K'), en = R.arena!.teams[1].map(k => k.stats?.guardArt !== undefined ? { ...k, stats: { ...k.stats, judgment: 4 } } : k);
  const ally = R.arena!.teams[0];   // 덮개는 배열을 통째로 바꾸므로 명단째 다시 적는다
  const hi = count('K', 6), lo = count('K', 6, { arena: { teams: [ally, en] } });
  assert.ok(lo.start < hi.start, `막기 시작 판단력 18 ${hi.start} > 4 ${lo.start}`);
});

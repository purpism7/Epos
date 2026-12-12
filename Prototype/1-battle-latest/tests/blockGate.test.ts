// 막기의 방어술 문턱(2026-11-30 · 항목 정의 3-47 · 3-49 🔵 «방어술 12 이상만 막기는 모든 기사에게 · 대시는 쿨타임이 있어 대시를 가진 기사도 대시를 못 쓰는 상황이 생긴다»):
//   block.minArt 12(기본) — 방어술 12 아래는 막지 않고 계속 교전 · 패링 기사도 문턱(패링 = 막기의 고급 기술) · 대시 쪽 기사는 대시가 쿨이면 방어술 ≥ 12 일 때 막는다.
//   minArt 0 = 문턱 전 동작(6a24767 쪽과 해시 같음).
import test from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { arenaSpecRules, BLOCK_RULE, boardOverlay, overlayRules } from '../src/game/arenaRules.ts';
import { blockRule } from '../src/sim/systems/block.ts';
import { createWorld, step, stateHash } from '../src/sim/world.ts';

const BASE = rulesJson as unknown as Rules;
const board = (k: string, minArt?: number) => { const R = overlayRules(arenaSpecRules(BASE), boardOverlay(k)); return minArt === undefined ? R : { ...R, block: { ...R.block!, minArt } }; };
const oldArts = (R: Rules): Rules => overlayRules(R, { unitTypes: Object.fromEntries(['pochi', 'radia', 'norte', 'foeFighter'].map(t => [t, { stats: { guardArt: 10 } }])) });   // 3-52 전 바탕값(방어술 모두 10) — 옛 커밋 해시와 맞대는 시험만
function blocks(R: Rules, seeds: number) {
  const by = new Map<number, number>(); let n = 0;
  for (let s = 1; s <= seeds; s++) { const w = createWorld(R, s); while (!w.result) { step(w, []); for (const e of w.events) if (e.type === 'block' && e.phase === 'start') { n++; const g = w.units[e.id].gArt; by.set(g, (by.get(g) ?? 0) + 1); } } }
  return { n, by };
}

test('문턱 ① — 기본 12 · 문턱 0 = 문턱 전 동작(판 P 시드 1 · 2 · 3 해시 = e3be622 · 6a24767 쪽)', () => {
  assert.equal(BLOCK_RULE.minArt, 12);
  const want = ['11c19b72', '5ca9ad12', '272065aa'];
  for (let s = 1; s <= 3; s++) { const R = oldArts(board('P', 0)); const w = createWorld({ ...R, evade: { ...R.evade!, passive: { ...R.evade!.passive!, parry: undefined } } }, s); while (!w.result) step(w, []); assert.equal(stateHash(w), want[s - 1], `시드 ${s}`); }
});

test('문턱 ② — 판 P(3-52 바탕값 라디아 15 · 포치 10 · 노르테 8 · 적 A 15): 막는 기사는 방어술 15 뿐 · 옛 바탕값(모두 10)이면 아무도 안 막음 · 문턱 0 이면 막음', () => {
  const P = blocks(board('P'), 6); assert.ok(P.n >= 6 && [...P.by.keys()].every(g => g === 15), JSON.stringify([...P.by]));
  assert.equal(blocks(oldArts(board('P')), 6).n, 0);
  assert.ok(blocks(oldArts(board('P', 0)), 6).n >= 10);
});

test('문턱 ③ — 판 PR(방어술 20)은 그대로 패링 · 판 K: 방어술 20 · 12 는 막고 8 은 안 막음', () => {
  assert.ok(blocks(board('PR'), 4).n >= 5);
  const k = blocks(board('K'), 6); assert.ok((k.by.get(20) ?? 0) >= 3 && (k.by.get(12) ?? 0) >= 3, JSON.stringify([...k.by])); assert.equal(k.by.get(8) ?? 0, 0);
});

test('문턱 ④ — 대시 쪽 기사: 대시가 쿨이면 방어술 ≥ 12 일 때만 막는 쪽(blockRule) · 쿨이 아니면 대시 쪽 · 문턱 0 이면 쿨이어도 막지 않음(문턱 전 동작)', () => {
  for (const [m, art, cd, want] of [[12, 14, true, true], [12, 10, true, false], [12, 14, false, false], [0, 14, true, false]] as const) {
    const w = createWorld(board('X', m), 1), u = w.units.find(x => x.disp >= 0 && x.team === 1 && x.nimble > x.gArt)!;
    u.gArt = art; u.nimble = 18; u.evdCd = cd ? w.tick + 100 : 0;
    assert.equal(!!blockRule(w, u), want, `문턱 ${m} · 방어술 ${art} · 쿨 ${cd}`);
  }
});

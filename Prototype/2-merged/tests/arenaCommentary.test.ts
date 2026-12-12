// 싸움 화면 덜어내기(2026-11-26): 해설 한 줄·알림 낱말 판정 — 실제 한 판의 이벤트로.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { secToTicks } from '../src/sim/time.ts';
import { ARENA_SPEC, arenaRulesFrom, overlayRules } from '../src/game/arenaRules.ts';
import { Commentary, callOf } from '../src/game/arenaCommentary.ts';
import { ARENA_TEXT } from '../src/game/arenaText.ts';
import { DEFAULT_VIEW } from '../src/game/present.ts';

const C = DEFAULT_VIEW.arena.clean;
const world = () => createWorld(overlayRules(arenaRulesFrom(rulesJson as unknown as Rules), ARENA_SPEC), 7);
test('해설: 리더의 말 두 박자 → 비움 · 말풍선이 떠 있으면 기다린다', () => {
  const w = world(), talk = new Commentary(ARENA_TEXT, C);
  talk.begin(w);
  assert.equal(talk.speaker(w)?.name, '라디아');
  assert.equal(talk.feed(w, []), '적은 3명이야.');
  w.tick = secToTicks(C.beatSec); assert.equal(talk.feed(w, []), '흩어지지 마!');
  w.tick = secToTicks(C.startSec); assert.equal(talk.feed(w, []), '');
  const foe = w.units.find(u => u.disp >= 0 && u.team === 1)!; foe.state = 'dead';
  assert.equal(talk.feed(w, [{ t: w.tick, type: 'death', id: foe.id, by: 0 }], true), '');
  w.tick += secToTicks(1); assert.equal(talk.feed(w, [], false), '하나 쓰러뜨렸어!');
  w.tick += secToTicks(C.beatSec); assert.equal(talk.feed(w, [], false), '수가 앞서, 몰아쳐!');
});
test('해설: 적의 돌격 · 다친 아군 · 리더가 쓰러져도 말은 이어진다 · 리더가 편성에 없으면 첫 기사', () => {
  const w = world(), talk = new Commentary(ARENA_TEXT, C);
  talk.begin(w); w.tick = secToTicks(C.startSec); talk.feed(w, []);
  const lancer = w.units.find(u => u.type === 'foeLancer')!;
  assert.equal(talk.feed(w, [{ t: w.tick, type: 'enemyUlt', id: lancer.id, skill: 'lanceCharge', x: 0, z: 0, target: 0, ticks: 60, phase1: 30 }], true), '적이 돌격해 온다!', '눈앞의 위험은 말풍선을 기다리지 않는다');
  w.tick += secToTicks(C.beatSec); assert.equal(talk.feed(w, []), '대비해!');
  const norte = w.units.find(u => u.type === 'norte')!; norte.hp = 10; w.tick += secToTicks(6);
  assert.equal(talk.feed(w, []), '노르테가 위험해!');
  const leader = w.units.find(u => u.type === 'radia')!; leader.state = 'dead'; w.tick += secToTicks(6);
  assert.equal(talk.feed(w, [{ t: w.tick, type: 'death', id: leader.id, by: lancer.id }]), '난 여기까지야…');
  assert.equal(talk.speaker(w)?.down, true);
  const other = new Commentary({ ...ARENA_TEXT, commentary: { ...ARENA_TEXT.commentary, leader: 'nobody' } }, C); other.begin(w);
  assert.equal(other.speaker(w)?.name, '포치');
});

test('해설: 평타엔 안 바뀌고 큰 일에만 · 짧게 · 시간 숫자·덜 채운 자리 없음', () => {
  for (const seed of [1, 7, 23]) {
    const w = createWorld(overlayRules(arenaRulesFrom(rulesJson as unknown as Rules), ARENA_SPEC), seed), talk = new Commentary(ARENA_TEXT, C);
    talk.begin(w);
    let prev = '', changes = 0, hits = 0;
    while (!w.result) {
      step(w, []);
      hits += w.events.filter(e => e.type === 'hit').length;
      const line = talk.feed(w, w.events);
      if (line && line !== prev) { changes++; prev = line; assert.ok(line.length <= 24, `긴 줄: ${line}`); assert.ok(!/\d:\d|\{|\(|[A-Za-z]/.test(line), line); }
      for (const e of w.events) { const c = callOf(w, e, ARENA_TEXT); if (c) assert.ok(c.word.length <= 6); }
    }
    assert.ok(changes > 1 && changes < hits / 3, `바뀐 수 ${changes} · 타격 ${hits}`);
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FixedLoop, DT } from '../src/game/loop.ts';
import { createRng, next } from '../src/sim/rng.ts';

test('고정 틱: 프레임 간격이 달라도 같은 실제 시간이면 같은 틱 수', () => {
  const a = new FixedLoop(), b = new FixedLoop();
  let ta = 0, tb = 0;
  for (let i = 0; i < 600; i++) ta += a.advance(1 / 60);
  for (let i = 0; i < 1440; i++) tb += b.advance(1 / 144);
  assert.equal(ta, 600); assert.ok(Math.abs(tb - 600) <= 1, `144Hz → ${tb}`);
});

test('정지(simScale 0) 중에는 틱이 0, 보간 계수 고정', () => {
  const l = new FixedLoop(); l.advance(DT * 0.5); const al = l.alpha; l.simScale = 0;
  let n = 0; for (let i = 0; i < 100; i++) n += l.advance(1 / 60);
  assert.equal(n, 0); assert.equal(l.alpha, al);
});

test('난수: 같은 시드 = 같은 수열', () => {
  const a = createRng(42), b = createRng(42);
  for (let i = 0; i < 1000; i++) assert.equal(next(a), next(b));
});

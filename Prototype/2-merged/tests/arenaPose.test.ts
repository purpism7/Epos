// [전투] 다듬기 2026-11-16 — 자세·발자취(src/game/arenaPose.ts — 순수): 시뮬의 의도·자리를 옮길 뿐인지 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { poseEase, poseGoal, Trails } from '../src/game/arenaPose.ts';
import { DEFAULT_VIEW } from '../src/game/present.ts';

const P = DEFAULT_VIEW.arena.pose;
test('자세 ① 기울임: 물러섬 = 뒤로 · 달려드는 의도로 걷는 중 = 앞으로 · 자리 지킴·막아섬·서 있음 = 꼿꼿이 · 끄면 0 · 따라가기는 목표를 넘지 않는다', () => {
  assert.ok(poseGoal(P, 'retreat', 'retreat', true) < 0); assert.ok(poseGoal(P, 'rear', 'nearest', true) < 0 && poseGoal(P, 'rear', 'nearest', true) > poseGoal(P, 'retreat', 'retreat', true), '뒤로 빠짐은 물러섬보다 작게');
  assert.ok(poseGoal(P, 'engage', 'backline', true) > 0); assert.equal(poseGoal(P, 'engage', 'backline', false), 0, '서서 싸우는 중');
  assert.equal(poseGoal(P, 'engage', 'nearest', true), 0, '그냥 «간다»는 기울이지 않는다'); assert.equal(poseGoal(P, 'hold', 'hold', true), 0); assert.equal(poseGoal(P, 'guard', 'guard', true), 0);
  assert.equal(poseGoal({ ...P, on: false }, 'retreat', 'retreat', true), 0);
  assert.ok(Math.abs(P.retreat) <= 0.4 && Math.abs(P.charge) <= 0.4, '살짝만(쓰러지는 것처럼 보이지 않게)');
  let v = 0; for (let i = 0; i < 60; i++) { const n = poseEase(v, 0.2, 1 / 60, P.easeSec); assert.ok(n >= v && n <= 0.2 + 1e-9); v = n; }
  assert.ok(v > 0.19, '1초 안에 다 따라간다'); assert.equal(poseEase(0.1, 0.3, 0, P.easeSec), 0.1, '정지 중엔 그대로');
});
test('자세 ② 발자취: 간격마다 한 점 · 덜 움직이면 안 찍음 · 가장 오래된 것부터 버림 · 멈추면 사라짐 · 기사마다 따로', () => {
  const T = new Trails();
  for (let t = 0; t < 100; t++) T.sample(1, t * 0.05, 0, t, 6, 5, 0.1, 60);
  const a = T.of(1); assert.equal(a.length, 5); assert.ok(a[0].t < a[4].t && a[4].t >= 90); for (let i = 1; i < a.length; i++) assert.equal(a[i].t - a[i - 1].t, 6);
  for (let t = 0; t < 50; t++) T.sample(2, 3, 3, t, 6, 5, 0.1, 60);
  assert.equal(T.of(2).length, 1, '제자리 = 첫 점뿐'); for (let t = 50; t < 200; t++) T.sample(2, 3, 3, t, 6, 5, 0.1, 60); assert.equal(T.of(2).length, 0, '오래 서 있으면 사라진다');
  T.drop(1); assert.equal(T.of(1).length, 0); T.clear(); assert.equal(T.of(2).length, 0);
});

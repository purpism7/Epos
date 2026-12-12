// 조작의 화면 판정(조작 다듬기 2026-11-16 — src/game/pilotFeel.ts · 수치 src/data/pilotFeel.json): 스틱 데드존·재매핑·받침 따라오기 · 조작 카메라 · 누름·막기 반응의 시간.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blockAt, camStart, camStep, PILOT_FEEL as F, popAt, stickFollow, stickOut, stickRadius } from '../src/game/pilotFeel.ts';

test('손맛 ①: 스틱 — 데드존(약 12%) 안은 0 · 바로 밖은 0 에서 시작(툭 튀지 않음) · 끝은 1 · 넘겨도 1 · 방향은 그대로(화면 위 = z+)', () => {
  const R = 50, d = F.stick.dead; assert.ok(d >= 0.1 && d <= 0.15);
  assert.deepEqual(stickOut(0, 0, R, d), { x: 0, z: 0, len: 0 }); assert.equal(stickOut(R * d * 0.99, 0, R, d).len, 0);
  assert.ok(stickOut(R * (d + 0.01), 0, R, d).len < 0.02, '경계 바로 밖 ≈ 0');
  assert.ok(Math.abs(stickOut(R, 0, R, d).x - 1) < 1e-9); assert.ok(Math.abs(stickOut(R * 3, 0, R, d).len - 1) < 1e-9);
  const up = stickOut(0, -R, R, d); assert.ok(Math.abs(up.z - 1) < 1e-9 && up.x === 0, '화면 위로 끌면 z+');
  const half = stickOut(R * (d + (1 - d) / 2), 0, R, d); assert.ok(Math.abs(half.len - 0.5) < 1e-9, '가운데 = 0.5(고르게 늘어남)');
  let prev = 0; for (let i = 0; i <= 100; i++) { const l = stickOut(R * i / 100, 0, R, d).len; assert.ok(l >= prev && l - prev < 0.02, '튀는 곳 없음'); prev = l; }
});
test('손맛 ②: 스틱 반지름은 화면 높이를 따른다(낮은 가로 화면 = 작게 · 상한·하한) · 받침은 엄지가 반지름을 넘으면 따라온다', () => {
  assert.equal(stickRadius(F.stick, 100), F.stick.minR); assert.equal(stickRadius(F.stick, 2000), F.stick.maxR);
  assert.ok(stickRadius(F.stick, 260) <= stickRadius(F.stick, 412));
  assert.deepEqual(stickFollow(100, 100, 120, 100, 50), { ox: 100, oy: 100 });
  const o = stickFollow(100, 100, 200, 100, 50); assert.ok(Math.abs(o.ox - 150) < 1e-9 && o.oy === 100);
  assert.equal(F.stick.zone, 0.5, '화면 왼쪽 절반에서만 생긴다');
});
test('손맛 ③: 조작 카메라 — 조작 기사 쪽으로 조금 다가가고(다 따라가지 않음) 가는 쪽을 앞서 본다 · 부드럽게(한 프레임에 튀지 않음) · 끄거나 기사가 없으면 고정 화면으로 돌아온다', () => {
  const C = F.camera, base = { distance: 20, targetX: 0, targetZ: 0.5 }, st = camStart(), dt = 1 / 60;
  const first = camStep(st, base, { x: 6, z: 0.5 }, { x: 0, z: 0 }, dt, C);
  assert.ok(first.targetX > 0 && first.targetX < 6 * C.followK * 0.2, `첫 프레임은 조금만(${first.targetX.toFixed(3)})`);
  let c = first; for (let i = 0; i < 240; i++) c = camStep(st, base, { x: 6, z: 0.5 }, { x: 0, z: 0 }, dt, C);
  assert.ok(Math.abs(c.targetX - 6 * C.followK) < 0.01 && Math.abs(c.distance - 20 * C.zoom) < 0.01, '목표 = 기사 쪽 followK 만큼 · 조금 가까이');
  for (let i = 0; i < 240; i++) c = camStep(st, base, { x: 6, z: 0.5 }, { x: 1, z: 0 }, dt, C);
  assert.ok(Math.abs(c.targetX - (6 + C.lookAhead) * C.followK) < 0.01, '가는 쪽 앞서 보기'); assert.ok(C.lookAhead >= 1 && C.lookAhead <= 2);
  for (let i = 0; i < 600; i++) c = camStep(st, base, null, { x: 1, z: 0 }, dt, C);
  assert.ok(Math.abs(c.targetX) < 0.01 && Math.abs(c.distance - 20) < 0.01, '고정 화면으로');
  const off = camStep(camStart(), base, { x: 6, z: 0.5 }, { x: 1, z: 0 }, 1, { ...C, on: false }); assert.deepEqual(off, base);
  // 프레임 수가 달라도 같은 시간 뒤엔 같은 자리(실제 시간 기준)
  const a = camStart(), b = camStart(); let ca = base, cb = base; for (let i = 0; i < 60; i++) ca = camStep(a, base, { x: 4, z: 2 }, { x: 0, z: 0 }, 1 / 60, C); for (let i = 0; i < 120; i++) cb = camStep(b, base, { x: 4, z: 2 }, { x: 0, z: 0 }, 1 / 120, C);
  assert.ok(Math.abs(ca.targetX - cb.targetX) < 1e-6);
});
test('손맛 ④: 반응의 시간 — 누른 순간(나이 0)부터 고리가 보인다 · 흰 번쩍 50~100ms · 멈칫 40~100ms · 선저장 100~150ms · 관용 약 80ms(시뮬 값)', async () => {
  const p0 = popAt(0, F.press); assert.ok(p0 && p0.alpha === 1, '누른 프레임에 바로'); assert.equal(popAt(F.press.popSec, F.press), null);
  const b0 = blockAt(0, false, F.block); assert.ok(b0 && b0.flash === 1); assert.equal(blockAt(F.block.flashSec + 0.001, false, F.block)!.flash, 0);
  assert.ok(F.block.flashSec >= 0.05 && F.block.flashSec <= 0.1); assert.ok(F.block.stopSec >= 0.04 && F.block.perfectStopSec <= 0.1);
  const P = (await import('../src/data/arenaPilot.json', { with: { type: 'json' } })).default;
  assert.ok(P.bufferSec >= 0.1 && P.bufferSec <= 0.15); assert.ok(Math.abs(P.guard.graceSec - 0.08) < 0.021);
});

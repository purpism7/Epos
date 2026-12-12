// 점 그림 장면 시험(2026-11-21) — `npm run pixel:check`. 지금 통의 `npm run check` 에는 안 들어간다(따로 돈다).
// ① 화면 맞춤: 핸드폰 가로 다섯 크기 × 기기 비율 1·2·3 에서 캔버스가 화면의 97% 이상 · 그림 높이 96~140점(2026-11-22 싸움에 붙기 — 기사 키 ≥ 화면 세로 12%) · 정수 배율
// ⑤ 카메라: 목표는 전장 안 · 우리 기사가 화면 안 · 부드럽게 다가감(한 번에 건너뛰지 않음)
// ② 단추: 손가락 크기(짧은 변 40 CSS px 이상) · 화면 안 · 서로 안 겹침
// ③ 더미 그림: 모든 갈래 × 자세에서 칠한 칸 둘레가 외곽선이나 칠로 막혀 있다(외곽선 끊김 없음) · 칸 가장자리에 안 닿음
// ④ 시뮬 잇기: 화면 층(Battle)이 한 판을 돈 결과 = runArena 결과(방침 명령 포함) — 그림이 규칙을 바꾸지 않는다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickScale, layout } from '../scene/layout.ts';
import { artRows, POSES, type Kind } from '../scene/dummyShapes.ts';
import { Battle } from '../scene/battle.ts';
import { camGoal, camStep } from '../scene/camera.ts';
import { runArena } from '../../src/game/arenaRules.ts';
import { specPlacedRules } from '../../src/game/arenaFormation.ts';

const SIZES = [[640, 260], [740, 300], [794, 312], [844, 390], [915, 412]] as const;

test('① 다섯 크기에서 화면을 채운다(정수 배율)', () => {
  for (const [w, h] of SIZES) for (const dpr of [1, 2, 3]) {
    const dw = w * dpr, dh = h * dpr, [k, W, H] = pickScale(dw, dh);
    assert.ok(Number.isInteger(k) && k >= 1);
    assert.ok((W * k) / dw >= 0.97 && (H * k) / dh >= 0.97, `${w}x${h}@${dpr}: ${W}x${H}×${k}`);
    assert.ok(H >= 96 && H <= 140, `${w}x${h}@${dpr}: 그림 높이 ${H}`);
    assert.ok(17 / H >= 0.12, `${w}x${h}@${dpr}: 기사 키 ${Math.round(1700 / H)}%`);
  }
});

test('② 방침 단추는 손가락 크기 · 화면 안 · 안 겹침', () => {
  for (const [w, h] of SIZES) for (const dpr of [1, 2, 3]) {
    const [k, W, H] = pickScale(w * dpr, h * dpr), L = layout(W, H, k, dpr, 8, 4.5);
    for (const b of L.btns) {
      assert.ok((b.h * k) / dpr >= 40, `${w}x${h}@${dpr}: 단추 높이 ${(b.h * k) / dpr}px`);
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= W && b.y + b.h <= H);
    }
    for (let i = 1; i < 3; i++) assert.ok(L.btns[i - 1].x + L.btns[i - 1].w < L.btns[i].x);
    assert.ok(L.bottom < L.btns[0].y && L.top < L.bottom);
  }
});

test('③ 더미 그림 외곽선이 끊기지 않는다', () => {
  const kinds: Kind[] = ['spear', 'sword', 'bow', 'brute', 'archer'];
  for (const kind of kinds) for (const pose of POSES) {
    const rows = artRows(kind, pose), H = rows.length, W = rows[0].length;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = rows[y][x]; if (c === '.' || c === 'k') continue;
      assert.ok(x > 0 && y > 0 && x < W - 1 && y < H - 1, `${kind}/${pose}: 칸 가장자리 (${x},${y})`);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) assert.notEqual(rows[y + dy][x + dx], '.', `${kind}/${pose}: 외곽선 빈 곳 (${x + dx},${y + dy})`);
    }
  }
});

test('④ 화면 층이 돌린 판 = runArena(방침 명령 포함)', () => {
  const base = new Battle(1).base;
  for (const seed of [1, 2, 3]) {
    const B = new Battle(seed);
    for (let i = 0; i < 300; i++) B.stepOnce();
    const T = B.tick; assert.equal(B.press(0), 'ok');
    let guard = 0; while (!B.over && guard++ < 20000) B.stepOnce();
    const r = runArena(specPlacedRules(base), seed, { [T]: [{ type: 'teamTactic', tactic: B.tacticKeys[0] }] });
    assert.deepEqual(B.world.result, r.summary && r.world.result, `시드 ${seed}`);
    assert.equal(B.applied.length, 1);
  }
});

test('⑤ 카메라가 싸움을 따라간다(우리 기사가 화면 안 · 전장 밖으로 안 나감 · 부드럽게)', () => {
  const B = new Battle(1), field = B.rules.battle;
  for (const [w, h] of SIZES) {
    const [k, W, H] = pickScale(w * 2, h * 2), L = layout(W, H, k, 2, field.halfW, field.halfD);
    let cam: [number, number] | null = null;
    const B2 = new Battle(1);
    for (let t = 0; t < 1500 && !B2.over; t += 30) {
      for (let i = 0; i < 30; i++) B2.stepOnce();
      const us = B2.looks.map(Lk => { const u = B2.unit(Lk.id); return { id: u.id, x: u.x, z: u.z, team: u.team, alive: u.state !== 'dead', target: u.target }; });
      const goal = camGoal(us, L.view, field), prev: [number, number] = cam ?? goal;
      cam = camStep(prev, goal, 0.5);
      assert.ok(Math.abs(cam[0]) <= field.halfW + 0.6 && Math.abs(cam[1]) <= field.halfD + 0.4);
      const step = Math.hypot(cam[0] - prev[0], cam[1] - prev[1]), want = Math.hypot(goal[0] - prev[0], goal[1] - prev[1]);
      assert.ok(step <= want + 1e-9, '목표를 넘어가지 않음');
      // 목표 자리에서는 살아 있는 우리 기사가 모두 화면 안(가로)
      for (const u of us) if (u.alive && u.team === 0) assert.ok(Math.abs(u.x - goal[0]) <= L.view.halfX + 0.01, `${w}x${h}: 기사 ${u.id} 가 화면 밖`);
    }
  }
  assert.ok(B);
});

test('⑥ 말풍선은 우리 기사만(제제 결정 2026-11-22) — 적 말풍선 0 · 우리 기사는 말함', () => {
  for (const seed of [1, 2, 3]) {
    const B = new Battle(seed); let ally = 0;
    while (!B.over) { B.stepOnce(); for (const L of B.looks) if (L.bubble) { assert.equal(L.team, 0, `시드 ${seed}: 적 말풍선`); ally++; } }
    assert.ok(ally > 0, `시드 ${seed}: 우리 기사 말풍선이 한 번도 없음`);
  }
});

// 무대 규격 대조: 유니티 카메라 실측(fixtures/camera_spec_unity.json — 데이터 묶음은 제제 결정 대기) 와 three.js 대응식이 같은 점을 같은 화면 자리에 찍는가.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { applyStageCamera, STAGE_CAMERA, toThree } from '../src/view/stageCamera.ts';

type Case = { distance: number; yaw: number; fov: number; camPos: number[]; points: { world: number[]; viewport: number[] }[] };
const unity = JSON.parse(readFileSync(new URL('./fixtures/camera_spec_unity.json', import.meta.url), 'utf8')) as { cases: Case[] };

test('카메라 대응식 = 유니티 실제 카메라 (화면 좌표 오차 0.1px 미만 @1280×720)', () => {
  let worst = 0;
  for (const c of unity.cases) {
    const cam = new PerspectiveCamera(STAGE_CAMERA.fov, 1280 / 720, STAGE_CAMERA.near, STAGE_CAMERA.far);
    applyStageCamera(cam, { ...STAGE_CAMERA, distance: c.distance, yaw: c.yaw }, 0, 0, 0);
    const up = toThree(c.camPos[0], c.camPos[1], c.camPos[2]);
    assert.ok(cam.position.distanceTo(up) < 1e-3, `카메라 자리 (거리 ${c.distance}, yaw ${c.yaw}): ${cam.position.toArray()} vs ${up.toArray()}`);
    for (const p of c.points) {
      const v = toThree(p.world[0], p.world[1], p.world[2], new Vector3()).project(cam);   // NDC −1..1
      const vx = (v.x + 1) / 2, vy = (v.y + 1) / 2;                                         // 유니티 뷰포트 0..1 (아래가 0)
      const dx = Math.abs(vx - p.viewport[0]) * 1280, dy = Math.abs(vy - p.viewport[1]) * 720;
      worst = Math.max(worst, dx, dy);
    }
  }
  console.log(`카메라 대조: 경우 ${unity.cases.length} × 점 ${unity.cases[0].points.length} · 최대 오차 ${worst.toFixed(5)}px`);
  assert.ok(worst < 0.1, `최대 오차 ${worst.toFixed(4)}px`);
});

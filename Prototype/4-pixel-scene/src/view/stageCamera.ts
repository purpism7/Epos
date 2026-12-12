// 무대 카메라 — 내려다보는 기울기 하나로 고정한 카메라(three.js). 값은 ⚑ 출발값(제제 2026-11-16).
// 왜 통하나: 기울기 하나가 납작함과 깊이감을 정하고(배운 원리 2-1) 따라가는 점이 화면 가운데보다 조금 위라 다가오는 쪽을 먼저 본다(2-2). 우리 조건이 다르면: 앞줄이 뒷줄을 가리면 더 내려다보게 · 양 팀이 마주 서는 판이면 추적점을 가운데 쪽으로(아레나는 fitStageCamera).
// 대조: tests/camera.test.ts 가 유니티 실제 카메라(WorldToViewportPoint) 값과 화면 좌표를 비교한다.
//
// 좌표 약속(★): 시뮬·데이터 좌표 = 유니티 좌표(왼손: x 오른쪽, y 위, z 화면 안쪽=먼 쪽).
// three.js 는 오른손이라 z 만 뒤집는다 → 이 변환은 View 에서만, 이 파일과 toThree() 한 곳에서만 한다.
import { Euler, PerspectiveCamera, Quaternion, Vector3 } from 'three';

export type StageCameraSpec = {
  distance: number;       // 추적점에서 카메라까지 거리(유닛)
  positionAngle: number;  // 추적점 기준 카메라를 띄우는 각(도) — 49(⚑)
  pitch: number;          // 카메라 내림각(도) — 64(⚑). 자리각과 달라서 추적점이 화면 중앙보다 위에 찍힌다(1280×720 에서 세로 61.24%)
  yaw: number;            // 좌우 궤도(도) — 0(⚑)
  fov: number;            // 세로 화각(도) — 유니티 fieldOfView 와 three.js fov 둘 다 세로 기준
  near: number;
  far: number;
};

export const STAGE_CAMERA: Readonly<StageCameraSpec> = { distance: 13, positionAngle: 49, pitch: 64, yaw: 0, fov: 100, near: 0.3, far: 1000 };

const DEG = Math.PI / 180;

/** 유니티(시뮬) 좌표 → three.js 좌표. z 만 뒤집는다. */
export function toThree(x: number, y: number, z: number, out = new Vector3()): Vector3 {
  return out.set(x, y, -z);
}

/** 추적점(유니티 좌표)과 규격으로 three.js 카메라 자리·자세를 정한다. 유니티 LateUpdate 와 같은 계산을 오른손 좌표로. */
export function applyStageCamera(cam: PerspectiveCamera, spec: StageCameraSpec, targetX: number, targetY: number, targetZ: number): void {
  const a = spec.positionAngle * DEG;
  // 유니티: local = (0, sin a, -cos a) * d, rot = Euler(0, yaw, 0) → three: z 뒤집고 yaw 부호 뒤집기
  const local = new Vector3(0, Math.sin(a) * spec.distance, Math.cos(a) * spec.distance);
  local.applyQuaternion(new Quaternion().setFromEuler(new Euler(0, -spec.yaw * DEG, 0)));
  const t = toThree(targetX, targetY, targetZ);
  cam.position.copy(t).add(local);
  // 유니티 Euler(pitch, yaw, 0) 는 Z→X→Y 순서 적용 = three 'YXZ'. 오른손으로 옮기면 x·y 각의 부호가 뒤집힌다.
  cam.rotation.set(-spec.pitch * DEG, -spec.yaw * DEG, 0, 'YXZ');
  if (cam.fov !== spec.fov || cam.near !== spec.near || cam.far !== spec.far) {
    cam.fov = spec.fov; cam.near = spec.near; cam.far = spec.far; cam.updateProjectionMatrix();
  }
  cam.updateMatrixWorld(true);
}

/** 바닥 사각형(유니티 좌표)과 화면에서 비워 둘 테두리(px — 위·아래 UI 띠 자리). */
export type FitRect = { minX: number; maxX: number; minZ: number; maxZ: number };
export type FitSafe = { top: number; bottom: number; left: number; right: number };

/** 고정 카메라 맞추기(아레나 v0 — 화면 지시서 3-1 «경기장 전체가 한 화면»): 바닥 사각형의 네 모서리가 화면의 «UI 띠를 뺀 자리» 안에 다 들어오는
 *  가장 가까운 거리와, 그때 사각형이 그 자리의 세로 한가운데에 오는 추적점(가로 = 사각형 한가운데)을 찾는다. 내림각·자리각·화각은 base 그대로(거리만 바꿈).
 *  내림각과 자리각이 달라 추적점이 화면 가운데에 찍히지 않으므로(1280×720 에서 위에서 38.8% 자리) 추적점 z 를 따로 맞춘다.
 *  순수 계산(three.js 카메라 사본) — 화면 크기·여백이 바뀔 때만 부른다. */
export function fitStageCamera(base: StageCameraSpec, width: number, height: number, rect: FitRect, safe: FitSafe): { distance: number; targetX: number; targetZ: number } {
  const w = Math.max(1, width), h = Math.max(1, height);
  const cam = new PerspectiveCamera(base.fov, w / h, base.near, base.far), v = new Vector3();
  const xL = safe.left / w * 2 - 1, xR = 1 - safe.right / w * 2, yT = 1 - safe.top / h * 2, yB = safe.bottom / h * 2 - 1;
  const tx = (rect.minX + rect.maxX) / 2;
  const corners: [number, number][] = [[rect.minX, rect.minZ], [rect.maxX, rect.minZ], [rect.minX, rect.maxZ], [rect.maxX, rect.maxZ]];
  const span = (d: number, tz: number) => {
    applyStageCamera(cam, { ...base, distance: d }, tx, 0, tz);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, behind = false;
    for (const [x, z] of corners) {
      toThree(x, 0, z, v).project(cam);
      if (v.z > 1 || v.z < -1) behind = true;
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    return { x0, x1, y0, y1, behind };
  };
  // 주어진 거리에서 사각형의 세로 한가운데를 자리의 세로 한가운데로: 추적점이 먼 쪽(+z)으로 갈수록 사각형은 화면 아래로 내려간다(단조) → 이분 탐색.
  // 너무 먼 쪽이면 모서리가 카메라 뒤로 넘어가 투영이 뒤집힌다(실측: 거리 19 에서 추적점 z 40 이면 한가운데 값이 +16) — 뒤로 넘어간 것은 «너무 아래»로 본다
  const want = (yT + yB) / 2;
  const centerZ = (d: number): number => {
    let lo = rect.minZ - 80, hi = rect.maxZ + 80;
    for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2, s = span(d, mid); if (!s.behind && (s.y0 + s.y1) / 2 > want) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  };
  const fits = (d: number): boolean => { const s = span(d, centerZ(d)); return !s.behind && s.y1 <= yT && s.y0 >= yB && s.x0 >= xL && s.x1 <= xR; };
  // 멀수록 작게 찍힌다(한 번 들어가면 더 멀어도 들어감) → 들어가는 가장 가까운 거리를 이분 탐색
  let lo = 0.5, hi = 400;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
  return { distance: hi, targetX: tx, targetZ: centerZ(hi) };
}

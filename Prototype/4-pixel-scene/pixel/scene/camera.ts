// 싸움을 따라가는 카메라(2026-11-22 제제 결정 «싸움에 붙기») — 표현 층만(시뮬을 읽기만 · 세계를 바꾸지 않음).
// 무엇을 담나: 살아 있는 우리 기사 + 그들이 노리는 적(살아 있을 때)의 틀. 우리 기사가 다 쓰러졌으면 살아 있는 모두.
//   틀이 화면보다 넓으면 우리 기사 쪽만(내가 고른 기사들이 무엇을 하는지가 먼저).
// 어떻게: 틀의 가운데를 목표로 매 프레임 조금씩(반응 약 0.4초) 다가가고, 전장 밖이 화면에 크게 들어오지 않게 가장자리에서 멈춘다.
// 좌표는 그릴 때 «카메라 점 위치 = 정수»로 한 번 반올림한다(바닥 · 인물이 같은 정수만큼 움직여 번짐 · 떨림 없음).

export type CamUnit = { x: number; z: number; team: number; alive: boolean; target: number; id: number };
export type View = { halfX: number; halfZ: number };   // 화면에 보이는 반쪽 너비 · 깊이(시뮬 단위)
export type Field = { halfW: number; halfD: number };

const box = (us: CamUnit[]) => {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const u of us) { x0 = Math.min(x0, u.x); x1 = Math.max(x1, u.x); z0 = Math.min(z0, u.z); z1 = Math.max(z1, u.z); }
  return { x0, x1, z0, z1 };
};

/** 카메라가 보려는 곳(시뮬 좌표). */
export function camGoal(units: CamUnit[], view: View, field: Field): [number, number] {
  const alive = units.filter(u => u.alive), allies = alive.filter(u => u.team === 0);
  let focus = allies.length ? [...allies] : alive;
  if (!focus.length) focus = units;
  if (allies.length) for (const a of allies) { const t = alive.find(u => u.id === a.target && u.team !== 0); if (t && !focus.includes(t)) focus.push(t); }
  let b = box(focus);
  if ((b.x1 - b.x0) / 2 > view.halfX * 0.85 || (b.z1 - b.z0) / 2 > view.halfZ * 0.85) b = box(allies.length ? allies : focus);
  return clampCam([(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2], view, field);
}

/** 전장 밖(여유 0.6 단위 넘어)이 화면에 들어오지 않게. 화면이 전장보다 넓으면 가운데. */
export function clampCam([x, z]: [number, number], view: View, field: Field): [number, number] {
  const mx = field.halfW + 0.6 - view.halfX, mz = field.halfD + 0.4 - view.halfZ;
  return [mx <= 0 ? 0 : Math.max(-mx, Math.min(mx, x)), mz <= 0 ? 0 : Math.max(-mz, Math.min(mz, z))];
}

/** 부드럽게 따라가기: dt 초 동안 목표 쪽으로(반응 약 0.4초 · 아주 가까우면 그대로 멈춤 — 1점 떨림 막기). */
export function camStep(cur: [number, number], goal: [number, number], dt: number): [number, number] {
  const k = 1 - Math.exp(-dt / 0.4), dx = goal[0] - cur[0], dz = goal[1] - cur[1];
  if (dx * dx + dz * dz < 0.0004) return cur;
  return [cur[0] + dx * k, cur[1] + dz * k];
}

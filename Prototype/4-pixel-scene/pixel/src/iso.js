// World space is the floor seen from straight above: x and y in pixels along the floor grid, z straight up.
// Scene space is that floor drawn in 2:1 isometric, before the camera: x right, y down, in screen pixels.
// One world cell (16 x 16) becomes a 32 x 16 diamond.

export const sceneX = (x, y) => x - y;
export const sceneY = (x, y, z = 0) => (x + y) / 2 - z;
export const worldX = (sx, sy) => sx / 2 + sy;
export const worldY = (sx, sy) => sy - sx / 2;

/** Unit world direction for a direction on screen, so W walks up the screen and D to the right. */
export function screenDirToWorld(dx, dy) {
  const x = dx / 2 + dy, y = dy - dx / 2, len = Math.hypot(x, y);
  return len ? [x / len, y / len] : [0, 0];
}

/**
 * How fast to go over the floor, as a share of full pace, to cross the screen the way (dx, dy) as fast as going
 * straight up or down it (2026-11-11 "좌우 이동이 상하·대각선보다 빠르다, 느린 쪽으로 통일"): the 2:1 view halves up
 * and down, so an even pace over the floor crossed the screen twice as fast side to side. 1 up or down, 0.79 on the
 * slant, 0.5 side to side: every way then crosses the screen at the up-and-down speed.
 */
export function screenPace(dx, dy) {
  const l = Math.hypot(dx, dy);
  if (!l) return 1;
  const uy = dy / l;
  return Math.sqrt(0.25 + 0.75 * uy * uy);
}
/** The same for a direction on the floor (a roll, a vehicle's heading). */
export const floorPace = (x, y) => screenPace(sceneX(x, y), sceneY(x, y));

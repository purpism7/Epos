// The trooper: eight directions drawn as five views and their mirrors, a gun held in both hands and turned to the aim,
// a walk cycle, and a roll. How a body holds a gun (docs/STYLE.md, "총 잡는 법"): the sprite has no hands (its arms end
// at the forearm); the gun turns about the chest, its grip 3 px out toward the aim, and the hands are two 2 x 2 gloves
// drawn on the gun. Aiming away from the camera the gun and hands go behind the body. So the hands never jump.

import { hex } from "pixelfx";
import { TROOPER, TROOPER_DIRS, TROOPER_PAL, TROOPER_ROLL, HAND_PAL } from "./sprites.js";
import { drawWeapon, pointAt } from "./gun.js";
import { sceneX, sceneY, screenDirToWorld, screenPace, floorPace } from "./iso.js";

export const SPEED = 80; // world px / s (screenPace keeps every direction the same speed on screen)
const ROLL_TIME = 0.42, ROLL_DIST = 62;
const CHEST = -7; // the gun turns about the chest, this far above the feet
const ORBIT = 3; // and the gun hand sits this far out from it, toward the aim
const KICK_RETURN = 24; // px/s the gun comes back after a shot's kick
const SECTOR = Math.PI / 4;
const HURT = hex("#ff6a5a"), GHOST = hex("#7fa6c9");
const [GLOVE_LIT, GLOVE, GLOVE_SHADE] = HAND_PAL.map(hex);

export function createTrooper(x, y, palette = TROOPER_PAL) {
  return { kind: "trooper", x, y, r: 5, palette, view: "S", flip: false, dirX: 1, dirY: 0.5, walk: 0, moving: false, kick: 0, hurt: 0, roll: null, rollCd: 0, trail: [] };
}

/** Face (vx, vy) on screen: one of eight directions, drawn as five views and their mirrors. */
export function face(t, vx, vy) {
  const [view, flip] = TROOPER_DIRS[((Math.round(Math.atan2(vy, vx) / SECTOR) % 8) + 8) % 8];
  t.view = view;
  t.flip = flip ?? (Math.abs(vx) > 1 ? vx < 0 : t.flip);
}

/**
 * Walk by (mx, my) on screen (WASD), aim at scene point (ax, ay); `blocked(x, y, r)` says where feet can't go.
 * Space starts a roll the way you walk.
 */
export function updateTrooper(t, dt, mx, my, ax, ay, rollPressed, blocked) {
  const sx = sceneX(t.x, t.y), sy = sceneY(t.x, t.y) + CHEST;
  const dx = ax - sx, dy = ay - sy, len = Math.hypot(dx, dy) || 1;
  t.dirX = dx / len;
  t.dirY = dy / len;
  t.kick = Math.max(0, t.kick - KICK_RETURN * dt);
  t.hurt = Math.max(0, t.hurt - dt);
  t.rollCd = Math.max(0, t.rollCd - dt);
  const step = (vx, vy) => {
    // one axis at a time, so walls slide you along instead of stopping you dead
    if (!blocked(t.x + vx, t.y, t.r)) t.x += vx;
    if (!blocked(t.x, t.y + vy, t.r)) t.y += vy;
  };
  if (t.roll) {
    const r = t.roll, k = ROLL_DIST / ROLL_TIME;
    r.t += dt;
    step(r.wx * k * floorPace(r.wx, r.wy) * dt, r.wy * k * floorPace(r.wx, r.wy) * dt);
    t.trail.unshift([sceneX(t.x, t.y), sceneY(t.x, t.y)]);
    t.trail.length = Math.min(t.trail.length, 8);
    if (r.t >= ROLL_TIME) (t.roll = null), (t.rollCd = 0.3), (t.trail.length = 0);
    return;
  }
  if (rollPressed && t.rollCd <= 0 && (mx || my)) {
    const [wx, wy] = screenDirToWorld(mx, my);
    t.roll = { t: 0, wx, wy, flip: mx < 0 };
    return;
  }
  face(t, t.dirX, t.dirY);
  t.moving = !!(mx || my);
  if (t.moving) {
    const [wx, wy] = screenDirToWorld(mx, my), v = SPEED * screenPace(mx, my) * dt;
    step(wx * v, wy * v);
    t.walk += dt;
  } else t.walk = 0;
}

/** The gun hand for a body with its feet at (sx, sy) aiming along (dx, dy) on screen. */
export function gripAt(sx, sy, dx, dy) {
  return [Math.round(sx + dx * ORBIT), Math.round(sy + CHEST + dy * ORBIT)];
}

/** A glove: 2 x 2, lit top-left. */
function glove(p, x, y) {
  p.px(x, y, GLOVE_LIT);
  p.px(x + 1, y, GLOVE);
  p.px(x, y + 1, GLOVE);
  p.px(x + 1, y + 1, GLOVE_SHADE);
}

/** A gun in both hands, grip at (gx, gy), pointing at `angle`: the support hand under the fore-end, the gun hand over the grip. */
export function drawHeld(p, wpn, gx, gy, angle) {
  const [ux, uy] = pointAt(wpn, gx, gy, angle, wpn.support);
  glove(p, Math.floor(ux) - 1, Math.floor(uy));
  drawWeapon(p, wpn, gx, gy, angle);
  glove(p, gx - 1, gy);
}

/** A body frame of `view` (mirrored if flip) with its feet at (sx, sy), holding `wpn` aimed along (dx, dy). */
export function drawArmed(p, view, flip, frame, sx, sy, wpn, dx, dy, kick = 0, tint, pal = TROOPER_PAL) {
  const [gx0, gy0] = gripAt(sx, sy, dx, dy), k = Math.round(kick);
  const gx = gx0 - Math.round(dx * k), gy = gy0 - Math.round(dy * k), angle = Math.atan2(dy, dx);
  const behind = TROOPER[view].gunBehind;
  if (behind) drawHeld(p, wpn, gx, gy, angle);
  p.sprite(frame, pal, sx - 8, sy - 16, { flip, tint });
  if (!behind) drawHeld(p, wpn, gx, gy, angle);
}

/** Where the muzzle of `wpn` is now (scene px), for flashes and bullets. */
export function muzzleOf(t, wpn) {
  const sx = Math.round(sceneX(t.x, t.y)), sy = Math.round(sceneY(t.x, t.y));
  const [gx, gy] = gripAt(sx, sy, t.dirX, t.dirY);
  return pointAt(wpn, gx, gy, Math.atan2(t.dirY, t.dirX), wpn.muzzle);
}

/** Draw the trooper: walking and aiming, or rolling with two fading ghosts behind. */
export function drawTrooper(t, p, wpn) {
  const sx = Math.round(sceneX(t.x, t.y)), sy = Math.round(sceneY(t.x, t.y)), tint = t.hurt > 0 ? HURT : undefined;
  if (t.roll) {
    const n = TROOPER_ROLL.length, frame = TROOPER_ROLL[Math.min(n - 1, Math.floor((t.roll.t / ROLL_TIME) * n))];
    for (const [i, a] of [[6, 0.25], [3, 0.45]]) {
      const at = t.trail[i];
      if (at) p.sprite(frame, t.palette, Math.round(at[0]) - 8, Math.round(at[1]) - 16, { flip: t.roll.flip, a, tint: GHOST });
    }
    p.sprite(frame, t.palette, sx - 8, sy - 16, { flip: t.roll.flip, tint });
    return;
  }
  const frame = TROOPER[t.view].frames[t.moving ? Math.floor(t.walk * 9) % 4 : 0];
  drawArmed(p, t.view, t.flip, frame, sx, sy, wpn, t.dirX, t.dirY, t.kick, tint, t.palette);
}

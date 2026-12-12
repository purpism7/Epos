// Things people built, drawn with the painter where they stand (scene x, y = their foot on the floor). How a prop is
// drawn (docs/STYLE.md, "구조물"): simple shapes in a 4-5 step ramp, lit from the left (the left face lighter), a 1 px
// INK outline where it meets the floor or the sky, a darker ellipse at its foot, and any light it gives added as glow
// (and, at night, as a lamp in display.lamps: the darkness really lifts round it).

import { hex } from "pixelfx";
import { sceneX, sceneY } from "./iso.js";
import { INK, METAL, OLIVE, LAMP, LAMP_GLOW } from "./palette.js";

const C = (h) => hex(h);
const OUT = INK;
const FLAG = [C("#3a8ad0"), C("#5aa0e0")];

/** A small screen vector pointing along a world direction, `len` px long. */
export const along = (dir, len) => {
  const sx = sceneX(dir[0], dir[1]), sy = sceneY(dir[0], dir[1]), n = Math.hypot(sx, sy) || 1;
  return [(sx / n) * len, (sy / n) * len];
};

/** Sandbags in a ring: the foot of most guns. */
export function sandbags(p, x, y, r = 8) {
  p.ellipse(x + 0.5, y - 1.5, r, r / 2, (d, a) => (d > 0.75 ? OUT : Math.sin(a) < 0 ? OLIVE[3] : OLIVE[2]));
  p.ellipse(x + 0.5, y - 2.5, r - 3, (r - 3) / 2, OLIVE[0]);
}

/** A ridge tent: its lit side, its shaded side, the dark of its door toward us, and a flag. */
export function tent(p, x, y, t, lit = OLIVE[2], shade = OLIVE[1], door = OLIVE[0]) {
  p.poly([[x - 12, y - 1], [x - 2, y - 14], [x, y + 4]], lit);
  p.poly([[x - 2, y - 14], [x + 12, y - 3], [x, y + 4]], shade);
  p.poly([[x - 4, y + 2], [x - 2, y - 7], [x + 1, y + 2]], door);
  p.polyline([[x - 12, y - 1], [x - 2, y - 14], [x + 12, y - 3], [x, y + 4], [x - 12, y - 1]], OUT);
  p.line(x - 2, y - 14, x, y + 4, OUT);
  p.line(x - 2, y - 14, x - 2, y - 21, METAL[3]);
  p.rect(x - 1, y - 21, 5, 3, Math.floor(t * 3) % 2 ? FLAG[0] : FLAG[1]);
  p.px(x + 3, y - 20, OUT);
}

/** A light tower: a mast, a lamp box on top. Its light on the ground is the night lifting (display.lamps), not paint. */
export function lightTower(p, x, y, night) {
  p.rect(x - 3, y - 2, 7, 3, METAL[1]);
  p.line(x, y - 2, x, y - 19, METAL[2]);
  p.line(x + 1, y - 2, x + 1, y - 19, METAL[1]);
  p.rect(x - 3, y - 23, 7, 4, METAL[2]);
  p.rect(x - 2, y - 22, 5, 2, night > 0.2 ? LAMP : METAL[3]);
  if (night > 0.2) p.glow(x, y - 21, 10, LAMP_GLOW, 0.5 * night);
}

/** A gun on sandbags, turned toward world direction `dir`; a flash at the muzzle for a moment after it fires. */
export function turret(p, x, y, dir, sinceShot = 9) {
  sandbags(p, x, y);
  p.rect(x - 1, y - 8, 3, 6, METAL[1]);
  p.rect(x - 3, y - 11, 7, 4, METAL[2]);
  p.rect(x - 3, y - 11, 7, 1, METAL[3]);
  const [ax, ay] = along(dir, 7);
  p.line(x, y - 9, Math.round(x + ax), Math.round(y - 9 + ay), OUT);
  if (sinceShot < 0.06) (p.px(Math.round(x + ax * 1.15), Math.round(y - 9 + ay * 1.15), LAMP), p.glow(x + ax * 1.15, y - 9 + ay * 1.15, 5, LAMP, 0.4));
}

/**
 * A box on the floor turned to heading h (radians, world): L long, W wide (half sizes), from height z0 to z1; c is
 * [outline, side lit, side dark, top]. Only the sides facing the camera are drawn, the lit one to the left.
 */
export function isoBox(p, cx, cy, h, L, W, z0, z1, c) {
  const fx = Math.cos(h), fy = Math.sin(h), rx = -fy, ry = fx;
  const pts = [[L, W], [L, -W], [-L, -W], [-L, W]].map(([l, s]) => [cx + fx * l + rx * s, cy + fy * l + ry * s]);
  const S = (q, z) => [sceneX(q[0], q[1]), sceneY(q[0], q[1], z)];
  for (let i = 0; i < 4; i++) {
    const a = pts[i], b = pts[(i + 1) % 4], nx = (a[0] + b[0]) / 2 - cx, ny = (a[1] + b[1]) / 2 - cy;
    if (nx + ny <= 0) continue; // a side facing away
    p.poly([S(a, z0), S(b, z0), S(b, z1), S(a, z1)], nx - ny < 0 ? c[2] : c[1]);
  }
  const top = pts.map((q) => S(q, z1));
  p.poly(top, c[3]);
  p.polyline([...top, top[0]], c[0]);
  return pts;
}

const CRATE = [OUT, C("#8a6a3a"), C("#5a4224"), C("#b08a50")];
/** A supply crate (world x, y), turned a little: a box with a lid line and a stencilled band. */
export function crate(p, x, y, h = 0.3) {
  isoBox(p, x, y, h, 5, 5, 0, 8, CRATE);
  const sx = Math.round(sceneX(x, y)), sy = Math.round(sceneY(x, y, 8));
  p.line(sx - 3, sy, sx + 3, sy, CRATE[2]);
  p.px(sx, sy - 1, C("#ffd45a"));
}

/** Draw a prop body ({ kind: "prop", type, x, y, ... }). */
export function drawProp(e, p, t, night) {
  const x = Math.round(sceneX(e.x, e.y)), y = Math.round(sceneY(e.x, e.y));
  if (e.type === "tower") lightTower(p, x, y, night);
  else if (e.type === "tent") tent(p, x, y, t);
  else if (e.type === "turret") turret(p, x, y, e.dir, t - (e.shot ?? -9));
  else if (e.type === "crate") crate(p, e.x, e.y, e.h);
}

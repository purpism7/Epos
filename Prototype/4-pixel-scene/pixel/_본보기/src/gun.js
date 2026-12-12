// Guns: drawn apart from the body and turned to the aim about their grip. This is the one place anything is
// rotated (docs/STYLE.md): pixel art can't be resampled smoothly, so each screen pixel takes the nearest pixel of a
// 4x copy made with Scale2x twice (the RotSprite idea), which keeps edges clean at any angle and pixels whole.

import { hex } from "pixelfx";
import { WEAPON_PAL, RIFLE, SMG, SHOTGUN, LASER, SHOVEL } from "./sprites.js";

/**
 * The guns. rate: rounds/s. spread: radians either side (for pellets, the fan). kick: px the gun jumps back per shot.
 * flash: muzzle flash size. Points in the sprite: grip (the gun hand), support (the other hand, on the fore-end),
 * muzzle, eject (where spent casings fly out). beam: a laser (an instant line instead of bullets).
 */
export const WEAPONS = [
  { name: "소총", rows: RIFLE, grip: [5, 4], support: [10, 3], muzzle: [14, 2], eject: [8, 1], casing: "#e0b050", rate: 10, spread: 0.05, pellets: 1, damage: 10, speed: 430, life: 0.75, kick: 1.5, flash: 1, camKick: 1.6, shake: 0 },
  { name: "기관단총", rows: SMG, grip: [3, 4], support: [7, 3], muzzle: [10, 2], eject: [5, 1], casing: "#e0b050", rate: 16, spread: 0.13, pellets: 1, damage: 6, speed: 400, life: 0.55, kick: 1, flash: 0.7, camKick: 1, shake: 0 },
  { name: "산탄총", rows: SHOTGUN, grip: [7, 4], support: [11, 3], muzzle: [15, 1], eject: [7, 1], casing: "#c83a2a", rate: 1.4, spread: 0.26, pellets: 7, damage: 8, speed: 380, life: 0.4, kick: 3, flash: 1.6, camKick: 3.2, shake: 1.6 },
  { name: "레이저 소총", beam: true, rows: LASER, grip: [5, 4], support: [10, 3], muzzle: [15, 2], eject: [8, 1], rate: 6, spread: 0.01, pellets: 1, damage: 13, range: 220, kick: 0.8, flash: 0.6, camKick: 0.6, shake: 0, color: "#4ac8ff" },
];
/** The shovel, carried like a gun: its "muzzle" is the spade's edge. */
export const SHOVEL_TOOL = { name: "삽", rows: SHOVEL, grip: [3, 2], support: [10, 2], muzzle: [17, 2], eject: [10, 2], kick: 0 };

const GUN_COLORS = Object.fromEntries(Object.entries(WEAPON_PAL).map(([k, c]) => [k, hex(c)]));

/** Scale2x (EPX) on a grid of palette characters: twice the size, diagonal edges kept sharp. */
function scale2x(rows) {
  const h = rows.length, w = rows[0].length, at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? "." : rows[y][x]);
  const out = Array.from({ length: h * 2 }, () => new Array(w * 2));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const P = at(x, y), A = at(x, y - 1), B = at(x + 1, y), C = at(x - 1, y), D = at(x, y + 1);
      out[y * 2][x * 2] = C === A && C !== D && A !== B ? A : P;
      out[y * 2][x * 2 + 1] = A === B && A !== C && B !== D ? B : P;
      out[y * 2 + 1][x * 2] = D === C && D !== B && C !== A ? C : P;
      out[y * 2 + 1][x * 2 + 1] = B === D && B !== A && D !== C ? D : P;
    }
  return out.map((r) => r.join(""));
}

const smoothed = new Map();
/** The sprite at 4x, smoothed with Scale2x twice, and how far it reaches from the grip. */
function prepared(wpn) {
  let s = smoothed.get(wpn);
  if (!s) {
    const [gx, gy] = wpn.grip, w = wpn.rows[0].length, h = wpn.rows.length;
    const reach = Math.ceil(Math.max(...[[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => Math.hypot(x - gx - 0.5, y - gy - 0.5)))) + 1;
    smoothed.set(wpn, (s = { big: scale2x(scale2x(wpn.rows)), reach }));
  }
  return s;
}

/**
 * A gun turned to `angle` (radians on screen) about its grip, which goes on pixel (hx, hy). Pointing left it's
 * mirrored top to bottom first, so it's never held upside down.
 */
export function drawWeapon(p, wpn, hx, hy, angle) {
  const { big, reach } = prepared(wpn), [gx, gy] = wpn.grip, ca = Math.cos(angle), sa = Math.sin(angle), flip = ca < 0;
  const H = big.length, W = big[0].length;
  for (let y = -reach; y <= reach; y++)
    for (let x = -reach; x <= reach; x++) {
      const u = x * ca + y * sa, v = (flip ? -1 : 1) * (y * ca - x * sa);
      const U = Math.floor((gx + 0.5 + u) * 4), V = Math.floor((gy + 0.5 + v) * 4);
      if (U < 0 || V < 0 || U >= W || V >= H) continue;
      const ch = big[V][U];
      if (ch !== ".") p.px(hx + x, hy + y, GUN_COLORS[ch]);
    }
}

/** Where a pixel of the sprite ([x, y], e.g. wpn.muzzle) lands when drawWeapon(.., hx, hy, angle) draws it: scene px, a pixel centre. */
export function pointAt(wpn, hx, hy, angle, [x, y]) {
  const [gx, gy] = wpn.grip, ca = Math.cos(angle), sa = Math.sin(angle);
  const u = x - gx, v = ca < 0 ? gy - y : y - gy;
  return [hx + 0.5 + u * ca - v * sa, hy + 0.5 + u * sa + v * ca];
}

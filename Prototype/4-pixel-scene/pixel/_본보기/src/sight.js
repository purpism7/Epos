// What the trooper can see. Rock blocks the view; you see far where you aim and only a little way behind you; tall
// grass hides a bug until you're right by it. The floor out of sight is dimmed (half as bright, a touch bluer, the edge
// dithered over about a cell) before the bodies go on, and bugs out of sight aren't drawn at all. At night you see less
// far, except where a light shines. It's a big part of the look: the screen is never evenly lit. ?nosight turns it off.

import { VIEW_W, VIEW_H, CELL } from "./config.js";
import { BAYER } from "./art.js";

const NOSIGHT = new URLSearchParams(location.search).has("nosight");
const FRONT = 200; // world px you see along your aim
const BACK = 96; // and behind you
const NEAR = 26; // anything this close you notice, whatever's in the way
const IN_GRASS = 34; // a bug in tall grass shows only this close
const FADE = 12; // how fast a cell comes into view or goes out of it (per s)

/** How far you see in world direction (dx, dy) from you, given your aim (ax, ay): far ahead, short behind; less at night. */
function reach(dx, dy, ax, ay, night) {
  const d = Math.hypot(dx, dy) || 1, c = (dx * ax + dy * ay) / d, k = Math.max(0, Math.min(1, (c + 0.35) / 1.05));
  return (BACK + (FRONT - BACK) * k * k * (3 - 2 * k)) * (1 - 0.42 * night);
}

/** Work out which cells the viewer sees now (s.vis, 0..1 per cell), easing each one in or out over a few frames. */
export function updateSight(s, map, viewer, lights, night, dt) {
  if (NOSIGHT) return;
  const N = map.N, p = viewer;
  s.vis ??= new Float32Array(N * N);
  s.want ??= new Uint8Array(N * N);
  s.N = N;
  // the aim, from the screen direction the gun points to a direction on the floor
  const wx = p.dirY + p.dirX / 2, wy = p.dirY - p.dirX / 2, al = Math.hypot(wx, wy) || 1, ax = wx / al, ay = wy / al;
  s.want.fill(0);
  const R = Math.ceil(FRONT / CELL) + 1, ci = Math.floor(p.x / CELL), cj = Math.floor(p.y / CELL);
  for (let j = Math.max(0, cj - R); j <= Math.min(N - 1, cj + R); j++)
    for (let i = Math.max(0, ci - R); i <= Math.min(N - 1, ci + R); i++) {
      const cx = (i + 0.5) * CELL, cy = (j + 0.5) * CELL, dx = cx - p.x, dy = cy - p.y, d = Math.hypot(dx, dy);
      if (d > reach(dx, dy, ax, ay, night) && d > NEAR) continue;
      if (map.solid(cx, cy) || map.sees(p.x, p.y, cx, cy)) s.want[j * N + i] = 1;
    }
  // whatever a light shines on is seen too
  for (const L of lights) {
    const r = Math.ceil(L.r / CELL), li = Math.floor(L.x / CELL), lj = Math.floor(L.y / CELL);
    for (let j = Math.max(0, lj - r); j <= Math.min(N - 1, lj + r); j++)
      for (let i = Math.max(0, li - r); i <= Math.min(N - 1, li + r); i++) {
        const cx = (i + 0.5) * CELL, cy = (j + 0.5) * CELL;
        if (Math.hypot(cx - L.x, cy - L.y) <= L.r && (map.solid(cx, cy) || map.sees(L.x, L.y, cx, cy))) s.want[j * N + i] = 1;
      }
  }
  // rock counts as seen only where it borders floor you can see (its face toward you), so its foot isn't dimmed
  for (let j = 1; j < N - 1; j++)
    for (let i = 1; i < N - 1; i++) {
      const at = j * N + i;
      if (!s.want[at] || !map.solid((i + 0.5) * CELL, (j + 0.5) * CELL)) continue;
      const open = (a, b) => !map.solid((a + 0.5) * CELL, (b + 0.5) * CELL) && map.sees(p.x, p.y, (a + 0.5) * CELL, (b + 0.5) * CELL);
      if (!(open(i - 1, j) || open(i + 1, j) || open(i, j - 1) || open(i, j + 1))) s.want[at] = 0;
    }
  const k = Math.min(1, dt * FADE);
  for (let n = 0; n < N * N; n++) s.vis[n] += (s.want[n] - s.vis[n]) * k;
}

/** How much the cell under world (x, y) is in view, 0..1 (1 without sight limits). */
export function litAt(s, x, y) {
  if (NOSIGHT || !s.vis) return 1;
  const i = Math.floor(x / CELL), j = Math.floor(y / CELL);
  return i < 0 || j < 0 || i >= s.N || j >= s.N ? 0 : s.vis[j * s.N + i];
}

/** Whether the viewer sees bug b: in view, and not hidden in tall grass unless it's close, airborne or big. */
export function seen(s, map, viewer, b) {
  if (NOSIGHT || !s.vis) return true;
  const d = Math.hypot(b.x - viewer.x, b.y - viewer.y);
  if (b.big && b.still) return true; // landmarks
  if (d < NEAR) return true;
  if (litAt(s, b.x, b.y) < 0.5) return false;
  if (b.flying || b.big) return true;
  return !(map.grass(b.x, b.y) && d > IN_GRASS);
}

/**
 * Dim the floor (and what's on it so far: shadows, marks) where the viewer can't see, before the bodies go on. The
 * edge between seen and unseen is dithered over about a cell.
 */
export function shadeUnseen(s, display, ox, oy) {
  if (NOSIGHT || !s.vis) return;
  const N = s.N, vis = s.vis, F = display.floor, C = display.frame.color, S = N * 2;
  // first, how lit each half-cell is (eased between the cells round it), as a dither threshold 0..16
  const sub = (s.sub ??= new Uint8Array(S * S));
  const V = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? 0 : vis[j * N + i]);
  const xs = [oy + ox / 2, oy + (ox + VIEW_W) / 2, oy + VIEW_H + ox / 2, oy + VIEW_H + (ox + VIEW_W) / 2];
  const ys = [oy - ox / 2, oy - (ox + VIEW_W) / 2, oy + VIEW_H - ox / 2, oy + VIEW_H - (ox + VIEW_W) / 2];
  const I0 = Math.max(0, Math.floor(Math.min(...xs) / (CELL / 2)) - 1), I1 = Math.min(S - 1, Math.ceil(Math.max(...xs) / (CELL / 2)) + 1);
  const J0 = Math.max(0, Math.floor(Math.min(...ys) / (CELL / 2)) - 1), J1 = Math.min(S - 1, Math.ceil(Math.max(...ys) / (CELL / 2)) + 1);
  for (let J = J0; J <= J1; J++)
    for (let I = I0; I <= I1; I++) {
      const u = I / 2 - 0.25, v = J / 2 - 0.25, i0 = Math.floor(u), j0 = Math.floor(v), tx = u - i0, ty = v - j0;
      const a = V(i0, j0), b = V(i0 + 1, j0), c = V(i0, j0 + 1), d = V(i0 + 1, j0 + 1), top = a + (b - a) * tx;
      sub[J * S + I] = Math.round((top + (c + (d - c) * tx - top) * ty) * 16);
    }
  // then the pixels, a run at a time: along a row a pixel is half a world px on each axis, so a half-cell spans a run
  // of up to 16 pixels; a run that's all seen is skipped whole, one that's all unseen needs no dither test
  const H = CELL / 2;
  const darken = (at) => {
    const f = F[at], k = C[at];
    F[at] = ((f >>> 1) & 0x7f7f7f) | ((f >>> 3) & 0x0f0000) | 0xff000000; // half as bright, a touch bluer
    if (k) C[at] = (k & 0xff000000) | ((k >>> 1) & 0x7f7f7f);
  };
  for (let y = 0; y < VIEW_H; y++) {
    const sy = oy + y + 0.5, row = y * VIEW_W, bay = (y & 3) << 2;
    let wx = sy + (ox + 0.5) / 2, wy = sy - (ox + 0.5) / 2;
    for (let x = 0; x < VIEW_W; ) {
      if (wy < 0) {
        for (let at = row + x; at < row + VIEW_W; at++) darken(at); // off the map: as dark as out of sight
        break;
      }
      if (wx < 0) {
        const n = Math.max(1, Math.ceil(-wx * 2));
        for (let at = row + x, end = row + Math.min(VIEW_W, x + n); at < end; at++) darken(at);
        (x += n), (wx += n / 2), (wy -= n / 2);
        continue;
      }
      const I = (wx / H) | 0, J = (wy / H) | 0;
      const n = Math.max(1, Math.min(VIEW_W - x, Math.ceil(((I + 1) * H - wx) * 2), Math.floor((wy - J * H) * 2) + 1));
      const t = I < S && J < S ? sub[J * S + I] : 0;
      if (t === 0) for (let at = row + x, end = row + x + n; at < end; at++) darken(at);
      else if (t < 16)
        for (let xx = x, end = x + n; xx < end; xx++) {
          if (t > BAYER[bay | (xx & 3)]) continue;
          darken(row + xx);
        }
      (x += n), (wx += n / 2), (wy -= n / 2);
    }
  }
}

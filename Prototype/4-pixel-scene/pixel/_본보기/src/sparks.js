// Tiny effects at the 16 x 16 scale, drawn here with the painter (bigger ones are pixelfx effects in src/fx16):
// muzzle flashes, tracers, ricochets, kill pops, spent casings, dust, and grenades lobbed in an arc. The rules
// (docs/STYLE.md, "이펙트"): white for the first frame, then the effect's own colours cooling down a ramp; light is a
// glow added on top (it shows at night); things on the floor are 2:1 ellipses; fading is dithered, never blended.

import { WHITE, hex } from "pixelfx";
import { sceneX, sceneY } from "./iso.js";
import { TRACER, CORE, GLOW, EMBER, DUST } from "./palette.js";
import { GRENADE, GRENADE_PAL } from "./sprites.js";

const LIFE = { muzzle: 0.067, ricochet: 0.22, pop: 0.12, casing: 1.2, dust: 0.35 };
const TRAIL = 0.032; // s of flight a tracer trails behind it
const CASING_GRAVITY = 320; // px/s², on screen
export const GUN_Z = 7; // bullets fly flat at this height
const NADE_FLIGHT = 0.7, NADE_ARC = 24, FUSE = hex("#ff4a3a");

export function createCombat() {
  return { sparks: [], bullets: [], beams: [], grenades: [] };
}

/** A spark at scene (x, y); (dx, dy) a direction on screen; size scales it. */
export function spark(cb, kind, x, y, dx = 0, dy = 0, size = 1) {
  cb.sparks.push({ kind, x, y, dx, dy, size, t: 0, v: Math.random() });
}
/** A spent casing thrown up and back from the barrel's direction, falling to screen row `floor`, bouncing once. */
export function ejectCasing(cb, x, y, dx, dy, floor, color) {
  const side = Math.random() * 2 - 1;
  cb.sparks.push({ kind: "casing", x, y, vx: -dx * 25 + side * 20, vy: -55 - Math.random() * 25, floor: floor + Math.random() * 4, c: hex(color), t: 0 });
}
/** A bullet from world (x, y), flying (vx, vy) world px/s for `life` s. */
export function fireBullet(cb, x, y, vx, vy, life, damage) {
  cb.bullets.push({ x, y, z: GUN_Z, vx, vy, life, damage, flown: 0 });
}
/** A beam (laser) from world (x0, y0) to (x1, y1), lingering `life` s. */
export function fireBeam(cb, x0, y0, x1, y1, color, life = 0.12) {
  cb.beams.push({ x0, y0, x1, y1, c: hex(color), t: 0, life });
}
/** A grenade lobbed from world (x0, y0) to (x1, y1); onLand(x, y) when it comes down. */
export function throwGrenade(cb, x0, y0, x1, y1, onLand) {
  cb.grenades.push({ kind: "grenade", x: x0, y: y0, x0, y0, x1, y1, t: 0, z: 0, onLand });
}

/** Move everything on; hit(b) is asked for each bullet step and says whether it struck something (and so stops). */
export function updateCombat(cb, dt, hit) {
  for (const s of cb.sparks) {
    s.t += dt;
    if (s.kind !== "casing" || s.vy === undefined) continue;
    s.vy += CASING_GRAVITY * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    if (s.y < s.floor) continue;
    s.y = s.floor;
    if (s.vy > 60) (s.vy *= -0.35), (s.vx *= 0.5);
    else s.vy = undefined; // at rest
  }
  cb.sparks = cb.sparks.filter((s) => s.t < LIFE[s.kind]);
  for (const b of cb.bullets) {
    // in short steps so nothing is skipped over
    const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / 4));
    for (let k = 0; k < n && b.life > 0; k++) {
      b.x += (b.vx * dt) / n;
      b.y += (b.vy * dt) / n;
      b.flown += dt / n;
      if (hit(b)) b.life = 0;
    }
    b.life -= dt;
  }
  cb.bullets = cb.bullets.filter((b) => b.life > 0);
  for (const m of cb.beams) m.t += dt;
  cb.beams = cb.beams.filter((m) => m.t < m.life);
  for (const g of cb.grenades) {
    g.t += dt;
    const u = Math.min(1, g.t / NADE_FLIGHT);
    g.x = g.x0 + (g.x1 - g.x0) * u;
    g.y = g.y0 + (g.y1 - g.y0) * u;
    g.z = Math.sin(u * Math.PI) * NADE_ARC;
    if (u >= 1 && !g.done) (g.done = true), g.onLand?.(g.x1, g.y1);
  }
  cb.grenades = cb.grenades.filter((g) => !g.done);
}

/** A grenade in flight: the sprite up in the air (its shadow is drawn with the others). */
export function drawGrenade(g, p) {
  const x = Math.round(sceneX(g.x, g.y)), y = Math.round(sceneY(g.x, g.y, g.z));
  p.sprite(GRENADE, GRENADE_PAL, x - 2, y - 4);
  if (Math.floor(g.t * 20) % 2) p.px(x, y - 4, FUSE);
}

/** Bullets as hot streaks, beams as lines that fade, all with a glow at the head. */
export function drawShots(cb, p) {
  for (const m of cb.beams) {
    const x0 = sceneX(m.x0, m.y0), y0 = sceneY(m.x0, m.y0, GUN_Z), x1 = sceneX(m.x1, m.y1), y1 = sceneY(m.x1, m.y1, GUN_Z), fade = 1 - m.t / m.life;
    p.line(Math.round(x0), Math.round(y0) + 1, Math.round(x1), Math.round(y1) + 1, m.c, fade);
    p.line(Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1), fade > 0.5 ? WHITE : m.c, fade > 0.3 ? 1 : fade * 3);
    p.glow(x1, y1, 6, m.c, 0.5 * fade);
  }
  for (const b of cb.bullets) {
    // a hot streak trailing back along the way it came (never back past the muzzle), white at the head
    const sp = Math.hypot(b.vx, b.vy) || 1, back = Math.min(b.flown, sp * TRAIL) / sp;
    const tx = b.x - b.vx * back, ty = b.y - b.vy * back, hx = sceneX(b.x, b.y), hy = sceneY(b.x, b.y, b.z);
    p.line(sceneX(tx, ty), sceneY(tx, ty, b.z), hx, hy, (u) => (u > 0.8 ? WHITE : u > 0.45 ? CORE : TRACER));
    p.glow(hx, hy, 4, GLOW, 0.26);
  }
}

export function drawSparks(cb, p) {
  for (const s of cb.sparks) {
    const u = s.t / LIFE[s.kind];
    const at = (along, side) => [Math.round(s.x + s.dx * along - s.dy * side), Math.round(s.y + s.dy * along + s.dx * side)];
    switch (s.kind) {
      case "casing": {
        // a glint of brass tumbling: 1 px, a 2 px streak while moving fast, dithered out at the end
        const a = 1 - Math.max(0, (s.t - 0.8) / 0.4);
        p.dot(s.x, s.y, s.c, a);
        if (s.vy !== undefined && Math.floor(s.t * 20) % 2) p.dot(s.x + 1, s.y, s.c, a);
        break;
      }
      case "muzzle": {
        // frame 1: a white-hot star along the barrel with prongs either side, throwing light; frame 2: an orange
        // tongue; frame 3: embers. Each shot's prongs a little different.
        const k = s.size, f = Math.round(s.t * 60) - 1, v = s.v;
        if (f <= 0) {
          const len = Math.round(3 + 3 * k + v * 2);
          for (let a = 0; a <= len; a++) p.px(...at(a, 0), a < 2 ? WHITE : a < len * 0.6 ? CORE : TRACER);
          p.px(...at(1, 1), WHITE), p.px(...at(1, -1), WHITE), p.px(...at(0, 1), CORE), p.px(...at(0, -1), CORE);
          const prong = 1.5 + k + (v - 0.5);
          for (const side of [1, -1]) {
            p.px(...at(1.5, side * prong), CORE);
            p.px(...at(2.2, side * (prong + 1)), TRACER);
            if (k >= 1.4) p.px(...at(3, side * (prong + 2)), TRACER), p.px(...at(4.5, side * 1.5), CORE);
          }
          p.glow(s.x, s.y, 8 + 5 * k, GLOW, 0.5);
          p.glow(s.x, s.y, 3 + k, WHITE, 0.5);
        } else if (f === 1) {
          const len = Math.round(2 + 2 * k);
          for (let a = 1; a <= len; a++) p.px(...at(a, 0), a < 2 ? CORE : TRACER);
          p.px(...at(1, 1), TRACER), p.px(...at(1, -1), TRACER);
          p.glow(s.x, s.y, 5 + 3 * k, GLOW, 0.3);
        } else {
          p.px(...at(2 + k, 0.5 - v), EMBER);
          p.glow(s.x, s.y, 3 + k, GLOW, 0.12);
        }
        break;
      }
      case "ricochet": {
        // sparks glancing off rock: a white tick where it struck, three bright specks thrown off and falling
        if (s.t < 0.03) (p.px(Math.round(s.x), Math.round(s.y), WHITE), p.glow(s.x, s.y, 5, CORE, 0.35));
        for (let k = 0; k < 3; k++) {
          const a = Math.atan2(-s.dy, -s.dx) + (s.v - 0.5) * 2 + (k - 1) * 0.9, r = 2 + u * (7 + k * 3);
          p.dot(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r * 0.7 + u * u * 6, u < 0.3 ? WHITE : u < 0.6 ? CORE : TRACER, 1 - u * u);
        }
        break;
      }
      case "pop":
        // a kill: a white ring snapping out on the floor (2:1)
        for (let k = 0; k < 10; k++) p.dot(s.x + Math.cos(k * 0.628) * (3 + u * 6) * s.size, s.y + Math.sin(k * 0.628) * (1.5 + u * 3) * s.size, WHITE, 1 - u);
        if (u < 0.4) p.glow(s.x, s.y - 3, 9 * s.size, CORE, 0.35 * (1 - u));
        break;
      case "dust":
        // soil kicked up: a few crumbs rising and falling back, a puff that thins
        for (let k = 0; k < 4; k++) {
          const a = -Math.PI / 2 + (k - 1.5) * 0.6 + (s.v - 0.5), r = 2 + u * 6;
          p.dot(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r + u * u * 10, k % 2 ? DUST[3] : DUST[2], 1 - u);
        }
        break;
    }
  }
}

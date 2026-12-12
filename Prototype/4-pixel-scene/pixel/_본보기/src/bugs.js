// Bugs: a body sprite (bugBody in sprites.js) plus parts drawn in code on top of it, so legs step, jaws snap, wings
// flap and antennae sway (and a part can be shot off: drop it from b.parts). A species is a few numbers: its body,
// its colours, which parts it has, and where they root (at: offsets from the feet, facing right).
// Each part kind takes four colours from its species' STYLE: dark, main, lit, tip.

import { hex, WHITE } from "pixelfx";
import { BODIES } from "./sprites.js";
import { sceneX, sceneY } from "./iso.js";
import { mix } from "./art.js";

const C = (h) => hex(h);
// colours that read by what a part does, whichever bug it's on
const ACID = C("#c4e44e"), ACID_POP = C("#efffa8");
const LAMP = C("#fff08a"), LAMP_RIM = C("#b08a20"), LAMP_GLOW = C("#ffd040");
const FLY_LIGHT = C("#e8ff8a"), FLY_DIM = C("#6a7a2a"), FLY_GLOW = C("#c8f060");
const MEMBRANE = C("#dce6f0"), MEMBRANE_EDGE = C("#a8b8c8");
const BONE = C("#efe6cf"), BONE_SHADE = C("#b8a888"), NUMB = C("#ffe060");
const EGG = C("#f0e6c4"), EGG_SHADE = C("#b8a87c"), SHINE = C("#ffffff");

// per species: dark, main, lit, tip; leg length; (speed, unused here)
const STYLE_HEX = {
  ant: ["#0c0606", "#4a2016", "#7a3622", "#c87048", 1],
  queen: ["#0c0606", "#4a2218", "#7a3a26", "#c87a50", 1.1],
  rhino: ["#0a0604", "#3a1c0c", "#6a3a1a", "#d0945a", 0.8],
  hopper: ["#14120a", "#6a6a24", "#a0a03a", "#e8e070", 1],
  mantis: ["#08140f", "#1f6a52", "#38a07a", "#a8f0c8", 1.1],
  weaver: ["#0a0806", "#2a2018", "#55422c", "#e0b838", 1.2],
  firefly: ["#0a0808", "#262220", "#3e3832", "#a05a30", 0.8],
  bombbeetle: ["#1e1006", "#7a4a16", "#b07424", "#e0a040", 0.9],
  caterpillar: ["#0a1408", "#3a7a22", "#86cc48", "#ffd040", 0.35],
  nest: ["#1a1008", "#4a3820", "#6a5232", "#8a6c42", 1],
};
export const STYLES = Object.fromEntries(Object.entries(STYLE_HEX).map(([k, [dark, main, lit, tip, long]]) => [k, { dark: hex(dark), main: hex(main), lit: hex(lit), tip: hex(tip), long, hex: { dark, main, lit, tip } }]));
const toHex = (c) => "#" + [0, 8, 16].map((s) => ((c >>> s) & 255).toString(16).padStart(2, "0")).join("");

/** A body palette from a species' style: outline its dark, shade between dark and main, body main, lit, shine its tip. */
function bodyPal(style, eye) {
  const s = STYLES[style].hex;
  return { k: s.dark, d: toHex(mix(hex(s.main), hex(s.dark), 0.45)), c: s.main, C: s.lit, h: s.tip, e: eye };
}

/**
 * The species. parts: kind -> how many. at: where parts root, as [x, y] from the feet facing right (hips: [front x,
 * back x, y]). tweak[kind]: { dx, dy, da, size, hide } to adjust one kind on one species. fly: hovers. big: 32 x 32.
 */
export const SPECIES = {
  ant: { body: BODIES.ant, pal: bodyPal("ant", "#e0a070"), r: 6, speed: [36, 52], parts: { leg: 6, jaw: 2, antenna: 2 }, tweak: { jaw: { size: 0.6 }, antenna: { size: 0.8, da: -0.45 } }, at: { head: [6, -5], top: [2, -7], tail: [-7, -6], hips: [3, 0, -5] } },
  rhino: { body: BODIES.rhino, pal: bodyPal("rhino", "#f0d0a0"), r: 7, speed: [22, 28], parts: { leg: 6, horn: 1 }, tweak: { horn: { size: 1.6, da: -0.2, dx: 1 } }, at: { head: [7, -4], top: [-2, -9], tail: [-7, -5], hips: [4, -2, -4] } },
  hopper: { body: BODIES.hopper, pal: bodyPal("hopper", "#fff8c0"), r: 6, speed: [30, 40], parts: { hindleg: 2, leg: 4, wing: 2 }, at: { head: [6, -7], top: [1, -9], tail: [-7, -6], hips: [3, -1, -5] } },
  mantis: { body: BODIES.mantis, pal: bodyPal("mantis", "#fff070"), r: 6, speed: [30, 38], parts: { scythe: 2, leg: 4, wing: 2 }, at: { head: [5, -9], top: [-2, -7], tail: [-7, -5], hips: [2, -3, -5] } },
  weaver: { body: BODIES.spider, pal: { ...bodyPal("weaver", "#f0e0c0"), q: "#9a7414", o: "#d8a828", O: "#f4d050" }, r: 6, speed: [30, 40], parts: { leg: 8, fang: 2 }, at: { head: [5, -5], top: [-3, -10], tail: [-7, -6], hips: [4, 0, -5] } },
  firefly: { body: BODIES.firefly, pal: { k: "#0a0808", d: "#141210", c: "#262220", C: "#3e3832", h: "#7a7064", q: "#8a2a10", o: "#d8501e", O: "#ff8a4a", e: "#0a0808" }, r: 5, speed: [30, 40], fly: true, blink: true, parts: { wing: 2, lantern: 1, leg: 6 }, at: { head: [5, -6], top: [-2, -9], tail: [-7, -7], hips: [3, -1, -6] } },
  bombbeetle: { body: BODIES.bombbeetle, pal: { k: "#0a0806", d: "#0e1216", c: "#1c242c", C: "#3a4652", h: "#9aa8b4", q: "#7a3a0c", o: "#d0761a", O: "#f4a840", y: "#e8b82a", e: "#1a0a04" }, r: 6, speed: [28, 36], parts: { leg: 6, gland: 1 }, at: { head: [6, -5], top: [-2, -7], tail: [-7, -5], hips: [4, -1, -4], gland: [-6, -5] } },
  caterpillar: { body: BODIES.caterpillar, pal: { k: "#0a1408", d: "#2a5a18", c: "#4a9a2a", C: "#86cc48", h: "#d0f08a", q: "#5a3a18", o: "#7a5226", O: "#9a6a34", y: "#f0d040", e: "#0a0a06" }, r: 7, speed: [10, 14], parts: { quill: 3, leg: 6 }, tweak: { quill: { size: 0.55 } }, at: { head: [7, -2], top: [0, -5], tail: [-7, -3], hips: [4, -5, -1] } },
  queen: { body: BODIES.queen, pal: bodyPal("queen", "#e0a070"), size: 32, big: true, r: 11, speed: [10, 14], parts: { leg: 6, eggs: 2, jaw: 2, antenna: 2 }, tweak: { jaw: { size: 0.7 }, antenna: { size: 1.3, da: -0.35 } }, at: { head: [14, -11], top: [6, -14], tail: [-14, -11], hips: [9, 3, -10] } },
  nest: { body: BODIES.nest, pal: { k: "#1a1008", d: "#4a3820", c: "#6a5232", C: "#8a6c42", h: "#8a6c42", O: "#a88a5a", q: "#3a2a16", e: "#0e0804" }, size: 32, big: true, still: true, r: 13, speed: [0, 0], parts: {}, at: { head: [0, -14], top: [0, -18], tail: [0, -6], hips: [0, 0, -4] } },
};
/** The ones that walk about in the demo, and the order the sprite sheet shows them in. */
export const KINDS = ["ant", "rhino", "hopper", "mantis", "weaver", "firefly", "bombbeetle", "caterpillar", "queen", "nest"];

export function createBug(species, x, y) {
  const sp = SPECIES[species], parts = [];
  for (const [kind, n] of Object.entries(sp.parts)) for (let i = 0; i < n; i++) parts.push({ kind, style: species, slot: i });
  return { kind: "bug", species, x, y, r: sp.r, hp: sp.big ? 120 : 20, maxHp: sp.big ? 120 : 20, big: !!sp.big, parts, speed: sp.speed[0] + Math.random() * (sp.speed[1] - sp.speed[0]), facing: 1, anim: Math.random() * 6, flash: 0, jolt: null, flying: !!sp.fly, goal: null, wait: Math.random() * 2 };
}

/** Wander: walk to a spot nearby, stand a moment, pick another. `blocked(x, y, r)` keeps feet off rock. */
export function updateBug(b, dt, blocked) {
  const sp = SPECIES[b.species];
  b.flash = Math.max(0, b.flash - dt);
  if (sp.still) return;
  if (b.wait > 0) {
    b.wait -= dt;
    b.anim += dt * 0.5; // a little twitch while standing
    return;
  }
  if (!b.goal) {
    const a = Math.random() * Math.PI * 2, d = 30 + Math.random() * 70;
    b.goal = [b.x + Math.cos(a) * d, b.y + Math.sin(a) * d];
  }
  const dx = b.goal[0] - b.x, dy = b.goal[1] - b.y, d = Math.hypot(dx, dy);
  if (d < 3) return void ((b.goal = null), (b.wait = 0.5 + Math.random() * 2));
  const v = Math.min(d, b.speed * dt), nx = b.x + (dx / d) * v, ny = b.y + (dy / d) * v;
  if (!b.flying && blocked(nx, ny, b.r)) return void ((b.goal = null), (b.wait = 0.2));
  b.x = nx;
  b.y = ny;
  const sx = sceneX(dx, dy);
  if (Math.abs(sx) > 0.5) b.facing = sx < 0 ? -1 : 1; // a bug only faces left or right on screen (it's mirrored)
  b.anim += dt * (b.speed / 6);
}

// ---- parts

function oval(p, x, y, a, len, wid, c, alpha = 1) {
  const ca = Math.cos(a), sa = Math.sin(a), R = Math.ceil(Math.max(len, wid)) + 1;
  for (let j = -R; j <= R; j++)
    for (let i = -R; i <= R; i++) {
      const dx = Math.round(x) + i + 0.5 - x, dy = Math.round(y) + j + 0.5 - y;
      const u = (dx * ca + dy * sa) / len, v = (dy * ca - dx * sa) / wid;
      if (u * u + v * v > 1) continue;
      const col = typeof c === "function" ? c(u, v) : c;
      if (col) p.dot(Math.round(x) + i, Math.round(y) + j, col, alpha);
    }
}
/** A jointed limb: hip to knee to foot, a lit thigh, a dark shin, a bright knee and a tipped foot. */
function limb(p, s, x0, y0, kx, ky, fx, fy) {
  p.line(x0, y0, kx, ky, s.lit);
  p.line(kx, ky, fx, fy, s.main);
  p.px(kx, ky, s.tip);
  p.px(fx, fy, s.dark);
}
const up = (a, k) => [Math.cos(a + k), Math.sin(a + k)];

/**
 * One part, rooted at scene (x, y), pointing along angle a (radians on screen). phase animates it (gait, flap,
 * pulse). opts: { size, floor (a leg stands on the floor at this row), flip (which way a folding part folds), blink }.
 */
export function drawPart(p, part, x, y, a, phase = 0, opts = {}) {
  const s = STYLES[part.style] ?? STYLES.ant, size = opts.size ?? 1, ca = Math.cos(a), sa = Math.sin(a);
  const side = opts.flip ?? (ca < 0 ? -1 : 1);
  switch (part.kind) {
    case "leg": {
      const L = (4 * s.long + 1) * size;
      if (opts.floor !== undefined) {
        // standing: the foot on the floor, lifting in turn as it walks
        const lift = Math.max(0, Math.sin(phase)) * 2, kx = x + ca * L, ky = y - 2 - lift * 0.5;
        limb(p, s, x, y, kx, ky, kx + ca * 2, opts.floor - lift);
      } else {
        // in the air: the shin bends down off the knee
        const kx = x + ca * L, ky = y + sa * L, b = a + 0.9 * side;
        limb(p, s, x, y, kx, ky, kx + Math.cos(b) * L, ky + Math.sin(b) * L);
      }
      break;
    }
    case "hindleg": {
      // a jumper's leg: a thick thigh up to a high knee, a long thin shin down
      const lift = Math.max(0, Math.sin(phase)) * 1.5, kx = x + ca * 3 * size, ky = y - 5 * size - lift, floor = opts.floor ?? y + 4;
      p.line(x, y, kx, ky, s.lit);
      p.line(x + side, y, kx + side, ky + 1, s.main);
      p.line(kx, ky, x + ca * 7 * size, floor - lift, s.main);
      p.px(kx, ky, s.tip);
      p.px(x + ca * 7 * size + side, floor - lift, s.dark);
      break;
    }
    case "wing": {
      // see-through (dithered), flapping: a pale membrane with a vein down its leading edge
      const L = 4 * size, flap = (1.1 + Math.sin(phase * 3) * 0.7) * size;
      oval(p, x + ca * L, y + sa * L, a, L, flap, (u, v) => (Math.abs(v) > 0.6 ? MEMBRANE_EDGE : MEMBRANE), 0.5);
      p.line(x, y, x + ca * L * 1.8, y + sa * L * 1.8, s.lit, 0.8);
      break;
    }
    case "jaw": {
      // a pincer: two hooked blades, snapping open and shut
      const open = 0.35 + Math.max(0, Math.sin(phase)) * 0.25, L = 4 * size;
      for (const k of [-1, 1]) {
        const b = a + k * open, mx = x + Math.cos(b) * L, my = y + Math.sin(b) * L;
        p.line(x, y, mx, my, s.lit);
        p.line(mx, my, mx + Math.cos(a - k * 0.7) * 2 * size, my + Math.sin(a - k * 0.7) * 2 * size, s.tip);
      }
      break;
    }
    case "scythe": {
      // a mantis arm: a thick forearm out along a, then a pale blade folded back under it, toothed
      const L = 3.5 * size, ex = x + ca * L, ey = y + sa * L, fold = a + side * (2.55 - 0.25 * Math.max(0, Math.sin(phase)));
      const ix = Math.cos(fold + side * 1.57), iy = Math.sin(fold + side * 1.57);
      p.line(x, y, ex, ey, s.main);
      p.line(x - ix, y - iy, ex - ix, ey - iy, s.dark);
      const B = 5.5 * size, bx = ex + Math.cos(fold) * B, by = ey + Math.sin(fold) * B;
      p.line(ex, ey, bx, by, s.tip);
      p.line(ex + ix, ey + iy, bx + ix * 0.4, by + iy * 0.4, s.lit);
      for (let t = 2; t < B - 1; t += 2) p.px(ex + Math.cos(fold) * t + ix * 2, ey + Math.sin(fold) * t + iy * 2, s.tip);
      p.px(ex, ey, s.lit);
      break;
    }
    case "horn": {
      // a beetle horn: a thick wedge curving up to a pale point, lit along its top edge
      const L = 5.5 * size, nx = sa * side, ny = -ca * side, w0 = 1.6 * size;
      const mx = x + ca * L * 0.55 + nx * 0.9 * size, my = y + sa * L * 0.55 + ny * 0.9 * size;
      const tx = x + ca * L + nx * 2.2 * size, ty = y + sa * L + ny * 2.2 * size;
      p.poly([[x + nx * w0, y + ny * w0], [mx + nx * 0.6, my + ny * 0.6], [tx, ty], [mx - nx * 0.7, my - ny * 0.7], [x - nx * w0, y - ny * w0]], s.main);
      p.line(x + nx * w0, y + ny * w0, mx + nx * 0.6, my + ny * 0.6, s.lit);
      p.line(mx + nx * 0.6, my + ny * 0.6, tx, ty, s.lit);
      p.px(tx, ty, s.tip);
      break;
    }
    case "fang": {
      // a pair of bone fangs out of a dark mouth, hooked inward, a drop of venom now and then
      p.circle(x, y, 1.3 * size, s.dark);
      for (const k of [-1, 1]) {
        const b = a + k * 0.42, L = 3.4 * size, mx = x + Math.cos(b) * L, my = y + Math.sin(b) * L;
        const rx = x + Math.cos(b) * size, ry = y + Math.sin(b) * size;
        p.line(rx, ry, mx, my, BONE);
        p.line(rx - Math.sin(b) * k, ry + Math.cos(b) * k, mx - Math.cos(b) * 1.5, my - Math.sin(b) * 1.5, BONE_SHADE);
      }
      if (Math.sin(phase * 1.7) > 0.6) p.px(x + ca * 4 * size, y + sa * 4 * size + 1, NUMB);
      break;
    }
    case "antenna": {
      // a feeler: a thin line bending as it goes, a knob at the end, swaying
      let cx = x, cy = y, ang = a;
      const bend = (0.12 + Math.sin(phase * 1.3) * 0.05) * side, n = Math.round(6 * size);
      for (let i = 0; i < n; i++) {
        cx += Math.cos(ang);
        cy += Math.sin(ang);
        p.px(cx, cy, i < n / 2 ? s.main : s.lit);
        ang += bend;
      }
      p.px(cx + Math.cos(ang), cy + Math.sin(ang), s.tip);
      break;
    }
    case "quill": {
      // three spines fanned out, dark at the root, pale at the point
      for (const [d, L] of [[-0.45, 4], [0, 5.5], [0.45, 4]]) {
        const b = a + d, tx = x + Math.cos(b) * L * size, ty = y + Math.sin(b) * L * size;
        p.line(x, y, tx, ty, (u) => (u > 0.65 ? s.tip : u > 0.3 ? s.lit : s.main));
      }
      break;
    }
    case "gland": {
      // a sac with a glowing bead of acid that pulses (its glow is light: added, so it shows at night)
      const gx = x + ca * 2 * size, gy = y + sa * 2 * size;
      p.circle(gx, gy, 2.2 * size, (d) => (d > 0.7 ? s.dark : s.main));
      p.px(gx, gy - 1, ACID_POP);
      p.px(gx - 1, gy, ACID);
      p.glow(gx + 0.5, gy, 4, ACID, 0.14 + 0.08 * Math.sin(phase * 2));
      break;
    }
    case "lantern": {
      const gx = x + ca * 2.2 * size, gy = y + sa * 2.2 * size;
      if (opts.blink) {
        // a firefly's tail: dark, then a short yellow-green flash every couple of seconds
        const on = Math.max(0, Math.sin(phase * 0.5)) ** 6;
        p.circle(gx, gy, 1.6 * size, (d) => (on > 0.3 ? (d < 0.5 ? SHINE : FLY_LIGHT) : d > 0.6 ? s.dark : FLY_DIM));
        if (on > 0.05) p.glow(gx + 0.5, gy + 0.5, 10 * size, FLY_GLOW, 0.4 * on);
        break;
      }
      const k = 0.5 + 0.5 * Math.sin(phase * 1.5);
      p.circle(gx, gy, 2 * size, (d) => (d > 0.72 ? LAMP_RIM : d < 0.35 ? SHINE : LAMP));
      p.glow(gx + 0.5, gy + 0.5, 7 * size, LAMP_GLOW, 0.18 + 0.12 * k);
      break;
    }
    case "eggs": {
      // a clutch of three pale eggs
      [[0, 0], [1.7, -0.9], [-1.2, -1.3]].forEach(([u, v], i) => {
        const ex = x + ca * (2 + u) * size - sa * v * size, ey = y + sa * (2 + u) * size + ca * v * size - (i === 2 ? 0.5 : 0);
        p.circle(ex, ey, 1.3 * size, (d, ang) => (d > 0.7 && Math.sin(ang) > 0 ? EGG_SHADE : EGG));
      });
      break;
    }
  }
}

/** Every part of bug b where it roots on its body (feet at scene sx, sy), in one layer: "behind" the body or "front". */
export function bugPartsAt(b, sp, sx, sy, layer, put) {
  const f = b.facing, at = sp.at, [hx0, hx1, hy] = at.hips, legPairs = Math.max(1, Math.ceil((sp.parts.leg ?? 0) / 2));
  const draw = !sp.tweak ? put : (part, x, y, a, opts = {}) => {
    const t = sp.tweak[part.kind];
    if (!t) return put(part, x, y, a, opts);
    if (!t.hide) put(part, x + f * (t.dx ?? 0), y + (t.dy ?? 0), a + f * (t.da ?? 0), { ...opts, size: (opts.size ?? 1) * (t.size ?? 1) });
  };
  const P = (o, dx = 0, dy = 0) => [sx + f * (o[0] + dx), sy + o[1] + dy];
  const A = (a) => (f > 0 ? a : Math.PI - a); // mirror an angle for a bug facing left
  const front = layer === "front";
  for (const part of b.parts) {
    const i = part.slot;
    switch (part.kind) {
      case "leg": {
        // pairs from front to back; the near leg of each pair in front of the body, the far one behind it
        const near = i & 1, u = legPairs > 1 ? (i >> 1) / (legPairs - 1) : 0;
        if (front !== !!near) break;
        const x = sx + f * (hx0 + (hx1 - hx0) * u), a = A(0.35 + u * (Math.PI - 0.7));
        if (b.flying) draw(part, x, sy + hy, A(1.2 + u * 0.6), { size: 0.8 });
        else draw(part, x, sy + hy, a, { floor: sy - (near ? 0 : 2), size: sp.big ? 1.6 : 1 });
        break;
      }
      case "hindleg":
        if (front === !!(i & 1)) draw(part, sx + f * hx1, sy + hy - 1, A(Math.PI), { floor: sy, flip: -f });
        break;
      case "wing":
        if (front) draw(part, ...P(at.top), A(-2.3 + (i ? 0.35 : -0.35)), { size: sp.big ? 1.6 : 1 });
        break;
      case "jaw":
        if (front) draw(part, ...P(at.head, 0, i), A((i ? 0.3 : -0.3) + 0.15), { size: sp.big ? 1.4 : 1 });
        break;
      case "scythe":
        if (front) draw(part, ...P(at.head, -2 + i, 1), A(-0.55 + i * 0.25), { size: 1.25, flip: f });
        break;
      case "horn":
        if (front) draw(part, ...P(at.head, -1, -2), A(-0.45), { size: 1, flip: f });
        break;
      case "fang":
        if (front) draw(part, ...P(at.head, 0, 1), A(0.75), { size: 0.9 });
        break;
      case "antenna":
        if (front) draw(part, ...P(at.head, -1, -1), A(-0.75 - i * 0.35), { size: 1, flip: f });
        break;
      case "quill":
        if (front) draw(part, ...P(at.top, (i - 1) * 2.5, 1), A(-Math.PI / 2 - 0.35 + (i - 1) * 0.6), { size: 1 });
        break;
      case "gland":
        if (front) draw(part, ...P(at.gland ?? at.top), A(Math.PI - 0.35), { size: 0.75 });
        break;
      case "lantern":
        if (front) draw(part, ...P(at.tail, 1, 0), A(Math.PI - 0.5), { size: sp.blink ? 0.8 : 1, blink: sp.blink });
        break;
      case "eggs":
        if (front) draw(part, ...P(at.tail, 2 - i * 3, -1 - i), A(-2.4), { size: sp.big ? 1.5 : 1 });
        break;
    }
  }
}

/** Draw bug b: parts behind, the body (white for a moment when hit), parts in front; flyers hover and bob. */
export function drawBug(b, p) {
  const sp = SPECIES[b.species], size = sp.size ?? 16, floor = Math.round(sceneY(b.x, b.y));
  let sx = Math.round(sceneX(b.x, b.y));
  const jolt = b.flash > 0 && b.jolt ? b.jolt : null;
  if (jolt) sx += jolt[0];
  const hover = b.flying ? 6 + Math.round(Math.sin(b.anim * 5)) : 0, sy = floor - hover + (jolt ? jolt[1] : 0);
  const draw = (part, x, y, a, opts) => drawPart(p, part, x, y, a, b.anim * (b.flying && part.kind === "wing" ? 9 : 6) + part.slot, opts);
  bugPartsAt(b, sp, sx, sy, "behind", draw);
  p.sprite(sp.body, sp.pal, sx - size / 2, sy - (size - 1), { flip: b.facing < 0, tint: b.flash > 0 ? WHITE : undefined });
  bugPartsAt(b, sp, sx, sy, "front", draw);
}

// Pictures made in code, and the fast ways to put them on screen. A picture is { img: Uint32Array (0xAABBGGRR, 0 is
// see-through), w, h, ax, ay } with (ax, ay) where its top left goes from its anchor. Things that don't move (rock,
// trees, soil, grass) are made once into a picture and copied each frame; things that animate draw with the painter.
// Everything here works on whole pixels: no rotation, no scaling, no anti-aliasing (docs/STYLE.md).

import { ROCK, SANDSTONE, CONCRETE, MOSS, BARK, LEAF, SNAG, BLADES } from "./palette.js";

/** The 4 x 4 ordered-dither thresholds (0..15): every see-through or half-lit edge in the art dithers against these. */
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** A quick hash of three integers to [0, 1): the same numbers always give the same answer (art that doesn't flicker). */
export function rnd(a, b, c) {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13) ^ (b | 0), 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16) ^ (c | 0), 0x27d4eb2f);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise in [0, 1) (bilinear with smoothstep), for slow patches of light and dark on the floor. */
export function noise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const a = rnd(xi, yi, seed), b = rnd(xi + 1, yi, seed), c = rnd(xi, yi + 1, seed), d = rnd(xi + 1, yi + 1, seed);
  return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
}

/** Colour a a fraction k of the way to colour b (both 0xAABBGGRR, opaque). */
export function mix(a, b, k) {
  const ch = (c, s) => (c >>> s) & 255, m = (s) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * k);
  return ((0xff << 24) | (m(16) << 16) | (m(8) << 8) | m(0)) >>> 0;
}
/** Out of sight: half as bright. */
export const dim = (c) => ((c >>> 1) & 0x7f7f7f) | 0xff000000;

/** Set pixel (u, v) of a picture if it's in it. */
export const put = (art, u, v, c) => {
  u = Math.round(u);
  v = Math.round(v);
  if (u >= 0 && v >= 0 && u < art.w && v < art.h) art.img[v * art.w + u] = c;
};

/** The opaque runs of a picture, row by row ([row, from, to, ...]), so drawing it skips the see-through. */
export function withRuns(art) {
  const out = [];
  for (let v = 0; v < art.h; v++)
    for (let u = 0; u < art.w; ) {
      if (!art.img[v * art.w + u]) {
        u++;
        continue;
      }
      const u0 = u;
      while (u < art.w && art.img[v * art.w + u]) u++;
      out.push(v, u0, u);
    }
  art.runs = Int16Array.from(out);
  return art;
}

/**
 * Draw a picture with its top-left at scene (x, y), by its opaque runs. `lit` (0..1): how much of it is in sight;
 * less, and it's dimmed (half as bright, a touch bluer, dithered in like the floor out of sight). Pixels that aren't
 * fully opaque are shadows: they only go on bare floor.
 */
export function blitArt(frame, art, x, y, lit = 1) {
  const C = frame.color, fw = frame.w, fh = frame.h, x0 = x - frame.ox, y0 = y - frame.oy, R = art.runs, img = art.img, w = art.w;
  const t = lit >= 0.999 ? 16 : Math.round(lit * 16);
  for (let k = 0; k < R.length; k += 3) {
    const yy = y0 + R[k];
    if (yy < 0 || yy >= fh) continue;
    const a = Math.max(R[k + 1], -x0), b = Math.min(R[k + 2], fw - x0), src = R[k] * w, dst = yy * fw + x0, bay = (yy & 3) << 2;
    for (let u = a; u < b; u++) {
      let c = img[src + u];
      if (c >>> 24 !== 0xff) {
        if (!(C[dst + u] >>> 24)) C[dst + u] = c;
        continue;
      }
      if (t < 16 && t <= BAYER[bay | ((x0 + u) & 3)]) c = (((c >>> 1) & 0x7f7f7f) | ((c >>> 3) & 0x0f0000) | 0xff000000) >>> 0;
      C[dst + u] = c;
    }
  }
}

/** Copy an image into the frame with its top-left at scene (x, y); 0 is see-through. Much faster than px(). */
export function blit(frame, img, w, h, x, y) {
  const C = frame.color, fw = frame.w, fh = frame.h, x0 = x - frame.ox, y0 = y - frame.oy;
  for (let v = Math.max(0, -y0); v < h && y0 + v < fh; v++) {
    const row = (y0 + v) * fw;
    for (let u = Math.max(0, -x0); u < w && x0 + u < fw; u++) {
      const c = img[v * w + u];
      if (c) C[row + x0 + u] = c;
    }
  }
}

// ---- solid things: each picture is drawn with its top left at (ax, ay) from the top corner of its cell's floor diamond

/** A block, 32 x (16 + H): a lit, speckled top, a mid left face, a dark right face, outlined (a boulder, sandstone). */
export function block(seed, pal, H) {
  const w = 32, h = 16 + H, img = new Uint32Array(w * h);
  for (let v = 0; v < h; v++)
    for (let u = 0; u < w; u++) {
      const x = u + 0.5, y = v + 0.5, top = Math.abs(x - 16) / 16 + Math.abs(y - 8) / 8, r = rnd(u, v, seed);
      let c = 0;
      if (top <= 1) {
        // the top: lighter toward the back, speckled, a dark rim on its front edges
        const rim = top > 0.86 && y > 8;
        c = rim ? pal[2] : top > 0.9 ? pal[3] : r < 0.12 ? pal[5] : r < 0.5 ? pal[4] : pal[3];
        if (!rim && y < 5 && r > 0.6) c = pal[5];
      } else if (x < 16 && y > 8 + x * 0.5 && y < 8 + H + x * 0.5) {
        // the left face, toward the light: streaks running down
        const edge = y > 8 + H + x * 0.5 - 1.5 || x < 1;
        c = edge ? pal[0] : rnd(u, 0, seed + 1) < 0.25 ? pal[1] : r < 0.1 ? pal[3] : pal[2];
      } else if (x >= 16 && y > 16 - (x - 16) * 0.5 && y < 16 + H - (x - 16) * 0.5) {
        // the right face, in shadow
        const edge = y > 16 + H - (x - 16) * 0.5 - 1.5 || x > 31 || Math.abs(x - 16) < 0.6;
        c = edge ? pal[0] : r < 0.15 ? pal[2] : pal[1];
      }
      img[v * w + u] = c;
    }
  return withRuns({ img, w, h, ax: -16, ay: -H });
}

/** Is there a window at (x along the face, fy down it)? Two rows of them, some knocked through, some boarded. */
const windowAt = (x, fy, seed) => {
  const col = Math.floor(x / 8), row = Math.floor(fy / 9), ux = x - col * 8, uy = fy - row * 9;
  return rnd(col, row, seed) < 0.55 && ux > 2 && ux < 6 && uy > 2.5 && uy < 6.5;
};

/** A stretch of a ruined building's wall, 32 x (16 + H): a flat broken top, windows, a floor line, moss at the foot. */
export function wallBlock(seed, H) {
  const pal = CONCRETE, w = 32, h = 16 + H, img = new Uint32Array(w * h);
  for (let v = 0; v < h; v++)
    for (let u = 0; u < w; u++) {
      const x = u + 0.5, y = v + 0.5, top = Math.abs(x - 16) / 16 + Math.abs(y - 8) / 8, r = rnd(u, v, seed);
      let c = 0;
      if (top <= 1) c = top > 0.88 ? pal[3] : r < 0.06 ? pal[2] : r > 0.95 ? pal[5] : pal[4];
      else if (x < 16 && y > 8 + x * 0.5 && y < 8 + H + x * 0.5) {
        const fy = y - (8 + x * 0.5), edge = fy > H - 1.5 || x < 1, win = windowAt(x, fy, seed);
        c = edge || win ? pal[0] : Math.abs(fy - H * 0.45) < 0.55 || r < 0.05 ? pal[2] : pal[3];
        if (!edge && !win && fy > H - 4 && rnd(u, 7, seed) < 0.5) c = MOSS;
      } else if (x >= 16 && y > 16 - (x - 16) * 0.5 && y < 16 + H - (x - 16) * 0.5) {
        const fy = y - (16 - (x - 16) * 0.5), edge = fy > H - 1.5 || x > 31 || Math.abs(x - 16) < 0.6, win = windowAt(x - 16, fy, seed + 5);
        c = edge || win ? pal[0] : Math.abs(fy - H * 0.45) < 0.55 || r < 0.06 ? pal[1] : pal[2];
        if (!edge && !win && fy > H - 4 && rnd(u, 9, seed) < 0.4) c = MOSS;
      }
      img[v * w + u] = c;
    }
  return withRuns({ img, w, h, ax: -16, ay: -H });
}

/**
 * A scale tree (a giant club-moss): a trunk patterned with rows of leaf scars, lit from the left, and a mop of long
 * blades on top, arching out and drooping. It stands on its cell's middle.
 */
export function tree(seed) {
  const art = { w: 32, h: 60, img: null, ax: -16, ay: 0 };
  art.img = new Uint32Array(art.w * art.h);
  art.ay = 12 - art.h;
  const base = art.h - 4, top = 14 + Math.floor(rnd(seed, 1, 3) * 6), lean = (rnd(seed, 2, 3) - 0.5) * 6;
  const midX = (v) => 16 + lean * ((base - v) / (base - top)) ** 1.6;
  for (let v = top; v <= base; v++) {
    const cx = midX(v), half = v > base - 3 ? 3 : 2;
    for (let u = Math.floor(cx - half - 1); u <= Math.ceil(cx + half + 1); u++) {
      const k = (u + 0.5 - cx) / (half + 0.5);
      if (Math.abs(k) > 1) continue;
      const scar = (v + (Math.floor(u - cx + 8) & 1) * 2) % 4 === 0;
      put(art, u, v, Math.abs(k) > 0.78 ? BARK[0] : scar ? BARK[1] : k < -0.2 ? BARK[3] : BARK[2]);
    }
  }
  // the crown: blades from the top of the trunk, back ones first, darker
  const cx = midX(top), cy = top + 1, n = 64;
  const blades = Array.from({ length: n }, (_, b) => ({ a: -Math.PI * (-0.12 + 1.24 * rnd(seed, b, 7)), len: 7 + rnd(seed, b, 8) * 10, back: rnd(seed, b, 9) < 0.45 }));
  blades.sort((a, b) => (b.back ? 1 : 0) - (a.back ? 1 : 0));
  for (const bl of blades) {
    const ux = Math.cos(bl.a), uy = Math.sin(bl.a);
    for (let s = 1; s <= bl.len; s++) {
      const x = cx + ux * s, y = cy + uy * s * 0.75 + ((s * s) / bl.len) * 0.55; // out, then down
      const lit = -ux * 0.6 - uy * 0.5;
      const c = bl.back ? (s > bl.len - 2 ? LEAF[1] : LEAF[0]) : s > bl.len - 2 ? (lit > 0.2 ? LEAF[4] : LEAF[3]) : s > bl.len * 0.4 ? (lit > 0 ? LEAF[3] : LEAF[2]) : LEAF[1];
      put(art, x, y, c);
    }
  }
  return withRuns(art);
}

/** A dead snag: a gray trunk snapped off at the top, a bare branch or two. */
export function snag(seed) {
  const art = { w: 24, h: 40, img: null, ax: -12, ay: 0 };
  art.img = new Uint32Array(art.w * art.h);
  art.ay = 12 - art.h;
  const base = art.h - 4, top = 10 + Math.floor(rnd(seed, 1, 5) * 10), lean = (rnd(seed, 2, 5) - 0.5) * 4;
  const midX = (v) => 12 + lean * ((base - v) / (base - top));
  for (let v = top; v <= base; v++) {
    const cx = midX(v), jag = v < top + 2 && rnd(v, 0, seed) < 0.5;
    for (let u = -1; u <= 1; u++) if (!(jag && u === 1)) put(art, cx + u, v, u < 0 ? SNAG[3] : u === 0 ? SNAG[2] : SNAG[1]);
    put(art, cx - 2, v, SNAG[0]);
    put(art, cx + 2, v, SNAG[0]);
  }
  for (let b = 0; b < 2; b++) {
    const v0 = top + 6 + Math.floor(rnd(seed, b, 6) * 10), side = b ? 1 : -1, len = 4 + Math.floor(rnd(seed, b, 7) * 4);
    for (let s = 1; s <= len; s++) put(art, midX(v0) + side * (s + 1), v0 - s * 0.8, SNAG[s === len ? 1 : 2]);
  }
  return withRuns(art);
}

/** The solid things' pictures, a few of each so neighbours differ. */
export const ROCK_ART = {
  boulder: [11, 23, 37].map((s) => block(s, ROCK, 14)),
  sandstone: [13, 29, 47].map((s) => block(s, SANDSTONE, 11)),
  wall: [5, 17, 31, 43].map((s) => wallBlock(s, 20)),
  tree: [3, 19, 41, 59, 71].map((s) => tree(s)),
  snag: [7, 27, 53].map((s) => snag(s)),
};

// ---- tall grass: a cell of tufts as one picture, made once per look and sway

const BLADES_DIM = BLADES.map((pal) => pal.map(dim));
const tuftArt = new Map();
/** A tuft: blades (style 0) or fern fronds (style 1), `sway` px at the tips. */
function tuftImage(style, b, dimmed, h, sway) {
  const key = (((style * 5 + b) * 2 + (dimmed ? 1 : 0)) * 32 + h) * 8 + sway + 3;
  let art = tuftArt.get(key);
  if (art) return art;
  const pal = (dimmed ? BLADES_DIM : BLADES)[b], W = 12, H = h + 5, ox = 6, base = H - 1, img = new Uint32Array(W * H);
  const px = (x, y, c) => {
    const u = ox + x, v = base + y;
    if (u >= 0 && v >= 0 && u < W && v < H) img[v * W + u] = c;
  };
  const blades = style === 1 ? [[-3, 0.7], [-1, 0.95], [1, 1], [3, 0.75]] : [[-2, 0.75], [0, 1], [2, 0.85]];
  for (const [dx, hk] of blades) {
    const n = Math.max(2, Math.round(h * hk)), out = style === 1 ? Math.sign(dx) : 0; // fern fronds bend outward at the tip
    for (let y = 0; y < n; y++) px(dx + (y >= n - 2 ? sway + (y === n - 1 ? out : 0) : 0), -y, pal[y === 0 ? 0 : y >= n - 1 ? 3 : y >= n - 3 ? 2 : 1]);
  }
  art = withRuns({ img, w: W, h: H, ax: -ox, ay: -base });
  tuftArt.set(key, art);
  return art;
}
const LAYOUTS = 8; // ways the tufts of a grass cell can stand
/** Where layout v puts its tufts in a cell: [x, y] as fractions of the cell, back to front, and how tall each is (0..1). */
const layout = (v, n) =>
  Array.from({ length: n }, (_, k) => [0.15 + 0.7 * rnd(v, k, 501), 0.15 + 0.7 * rnd(k, v, 502), rnd(v, k, 503)]).sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
export const LAYOUT = [3, 4].map((n) => Array.from({ length: LAYOUTS }, (_, v) => layout(v, n)));
export const tuftsIn = (style) => (style === 0 ? 4 : 3);
const tuftHeight = (style, hk) => (style === 1 ? 6 : 4) + Math.floor(hk * 4);

const patchArt = new Map();
/** A cell of tall grass as one picture (tufts of layout v, in style and land b, swaying `sway` px), its anchor the cell's middle. */
export function patchImage(style, b, dimmed, v, sway) {
  const key = (((style * 5 + b) * 2 + (dimmed ? 1 : 0)) * LAYOUTS + v) * 8 + sway + 3;
  let art = patchArt.get(key);
  if (art) return art;
  const W = 44, H = 34, cx = 22, cy = 24, img = new Uint32Array(W * H);
  for (const [fx, fy, hk] of LAYOUT[tuftsIn(style) - 3][v]) {
    const t = tuftImage(style, b, dimmed, tuftHeight(style, hk), sway);
    const x0 = cx + Math.round((fx - fy) * 16) + t.ax, y0 = cy + Math.round((fx + fy - 1) * 8) + t.ay;
    for (let q = 0; q < t.h; q++)
      for (let p = 0; p < t.w; p++) {
        const c = t.img[q * t.w + p], u = x0 + p, w = y0 + q;
        if (c && u >= 0 && w >= 0 && u < W && w < H) img[w * W + u] = c;
      }
  }
  art = withRuns({ img, w: W, h: H, ax: -cx, ay: -cy });
  patchArt.set(key, art);
  return art;
}

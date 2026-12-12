// Text that stays the same from frame to frame (the HUD's labels, the help line, a timer between ticks) is drawn
// once into a little picture, outline and all, and copied after that: pixelfx draws outlined text a rect per pixel
// per pass, which adds up to milliseconds for a screenful of it. The pictures are made straight from the font's
// glyphs (no painter), so a new line of text costs next to nothing either.

import { FONTS } from "pixelfx";
import { blit } from "./art.js";

const cache = new Map();
const MAX = 800; // pictures kept; the oldest go first

/** The picture of `str` in color c (outline ol, shadow sh), with a 2 px margin all round; tw: the text's own width. */
function render(str, c, ol, sh, font) {
  const F = FONTS[font ?? "mini"], glyphs = [];
  let x = 0;
  for (const ch of String(str)) {
    const g = F.glyphs[ch] ?? F.glyphs[ch.toUpperCase()];
    if (g) glyphs.push(g, x);
    x += (g ? g.w : F.space) + F.gap;
  }
  const tw = Math.max(0, x - F.gap), W = tw + 4, H = F.h + 4, img = new Uint32Array(W * H);
  const each = (fn) => {
    for (let k = 0; k < glyphs.length; k += 2) {
      const g = glyphs[k], gx = glyphs[k + 1];
      for (let r = 0; r < F.h; r++) for (let q = 0; q < g.w; q++) if (g.rows[r][q]) fn(gx + q + 2, r + 2);
    }
  };
  if (ol !== undefined) each((u, v) => {
    for (let dv = -1; dv <= 1; dv++) for (let du = -1; du <= 1; du++) img[(v + dv) * W + u + du] = ol;
  });
  if (sh !== undefined) each((u, v) => (img[(v + 1) * W + u + 1] = sh));
  each((u, v) => (img[v * W + u] = c));
  return { img, w: W, h: H, tw };
}

/** A painter like p whose text() goes through the cache (faded or scaled text, or text colored by a function, is drawn as usual). */
export function cachedTextPainter(p, frame) {
  const q = Object.create(p);
  q.text = (str, x, y, c, opts = {}) => {
    if ((opts.a ?? 1) < 1 || typeof c === "function" || opts.scale) return p.text(str, x, y, c, opts);
    const key = `${str}\u0001${c}\u0001${opts.outline ?? ""}\u0001${opts.font ?? ""}\u0001${opts.shadow ?? ""}`;
    let e = cache.get(key);
    if (!e) {
      e = render(str, c, opts.outline, opts.shadow, opts.font);
      if (cache.size >= MAX) cache.delete(cache.keys().next().value);
      cache.set(key, e);
    }
    const left = Math.round(opts.align === "center" ? x - e.tw / 2 : opts.align === "right" ? x - e.tw : x);
    blit(frame, e.img, e.w, e.h, left - 2, Math.round(y) - 2);
  };
  return q;
}

/** Darken everything drawn so far and the floor under it, by `k` (0..1): fast, for a full-screen overlay (a translucent rect is slow). */
export function dimFrame(frame, ink, k) {
  const C = frame.color, A = (Math.round(k * 255) << 24) >>> 0, fill = (A | (ink & 0xffffff)) >>> 0;
  frame.light.fill(0); // glows would shine through it
  for (let i = 0; i < C.length; i++) {
    const c = C[i];
    C[i] = c >>> 24 ? ((c & 0xff000000) | ((c >>> 2) & 0x3f3f3f)) >>> 0 : fill;
  }
}

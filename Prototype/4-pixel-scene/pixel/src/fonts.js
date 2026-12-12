// Korean on screen. Galmuri (Lee Minseo, SIL Open Font License 1.1: assets/fonts/OFL.txt) is a pixel font with every
// Hangul syllable; its glyphs go into pixelfx's own font tables, so every p.text() and textWidth() takes Korean as it
// is. The font files are outlines of square pixels, and the browser smooths the text it draws (a 1 px gap between two
// strokes comes out filled), so each glyph is drawn once at eight times its size, read back at the middle of each of
// its pixels (exactly the font's pixels, crisp), and kept. Glyphs are made the first time they're asked for: until
// loadFonts() is done a missing one is just a space, and nothing is kept.
//
//   mini (the default): Galmuri7, Hangul 7 px tall, cell 8: labels, prompts, descriptions
//   big:   Galmuri9, Hangul 9 px, cell 10: numbers and headings
//   title: Galmuri11, Hangul 11 px, cell 13: banners
//   tiny:  pixelfx's own 3 x 5 capitals: key caps, and numbers and marks out in the world

import { FONTS } from "pixelfx";

const K = 8; // the scale a glyph is drawn at before it's read back
// file, the size its pixels are whole at, and the rows of its cell kept (from `top`, `h` of them: the top rows of
// the font's ascent are empty for Hangul and capitals)
const DEFS = {
  mini: { file: "Galmuri7", px: 8, top: 2, h: 8 },
  big: { file: "Galmuri9", px: 10, top: 2, h: 10 },
  title: { file: "Galmuri11", px: 12, top: 3, h: 13 },
};
let ctx = null;

/** One glyph of font `d`: its advance (the gap after it included) and its rows of pixels. */
function glyph(d, ch) {
  ctx.font = `${d.px * K}px ${d.family}`;
  const w = Math.max(1, Math.min(32, Math.round(ctx.measureText(ch).width / K))), W = w * K, H = (d.top + d.h) * K;
  ctx.clearRect(0, 0, W + K, H + K);
  ctx.fillText(ch, 0, d.asc * K);
  const px = ctx.getImageData(0, d.top * K, W, d.h * K).data, rows = [];
  for (let r = 0; r < d.h; r++) {
    const row = [];
    for (let c = 0; c < w; c++) row.push(px[((r * K + K / 2) * W + c * K + K / 2) * 4 + 3] >= 128);
    rows.push(row);
  }
  return { w, rows };
}

/** A pixelfx font whose glyphs are made from font `d` as they're asked for. */
function lazyFont(d) {
  const made = {};
  const glyphs = new Proxy(made, {
    get(t, ch) {
      if (typeof ch !== "string") return undefined;
      if (ch in t) return t[ch];
      if (!ctx) return undefined; // not loaded yet: drawn as a space, and not kept
      return (t[ch] = glyph(d, ch));
    },
  });
  return { h: d.h, space: Math.max(2, Math.round(d.px * 0.375)), gap: 0, glyphs, korean: true };
}

/** Load the fonts and put them in pixelfx's tables (the old 3 x 5 capitals stay on as `tiny`). Call before drawing. */
export async function loadFonts() {
  const canvas = new OffscreenCanvas(32 * K + K, 20 * K);
  const c = canvas.getContext("2d", { willReadFrequently: true });
  for (const d of Object.values(DEFS)) {
    d.family = `Pixel ${d.file}`;
    // the one-file build (tools/bundle.mjs) carries the fonts as data: URLs in PIXEL_FONTS
    const url = globalThis.PIXEL_FONTS?.[d.file] ?? new URL(`../assets/fonts/${d.file}.woff2`, import.meta.url).href;
    const face = new FontFace(d.family, await (await fetch(url)).arrayBuffer());
    await face.load();
    document.fonts.add(face);
    c.font = `${d.px * K}px ${d.family}`;
    // the baseline, in the font's pixels: 한글의 위 끝이 칸의 top 줄에 오게(글꼴 상자 높이로 재면 브라우저에 따라 두 줄이 잘렸다 — 2026-11-21 점 그림 장면)
    d.asc = d.top + Math.round(c.measureText("가").actualBoundingBoxAscent / K);
  }
  c.fillStyle = "#fff";
  c.textBaseline = "alphabetic";
  FONTS.tiny ??= FONTS.mini;
  FONTS.tinyBig ??= FONTS.big;
  for (const [name, d] of Object.entries(DEFS)) FONTS[name] = lazyFont(d);
  ctx = c;
}

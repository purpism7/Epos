// The HUD's building blocks: translucent panels with a 1 px edge and cut corners, key caps, little pixel icons,
// gauges, and one set of colors for all of it. Everything here writes straight into the frame's color buffer (the
// top byte is alpha: display.present() blends a see-through panel over the floor), which is crisp and far faster
// than the painter's dithered translucency. Coordinates are scene pixels, like the rest of the drawing (the frame's
// ox, oy is the view's top left). Text still goes through the painter (cachedTextPainter in textcache.js).

import { hex, INK, textWidth } from "pixelfx";

/** The colors the HUD uses, so every panel, gauge and label agrees. */
export const UI = {
  ink: INK,
  panel: hex("#14111c"),
  edge: hex("#3a3450"),
  edgeHi: hex("#5c5478"),
  text: hex("#ece8f4"),
  dim: hex("#9a94b0"),
  faint: hex("#5e5874"),
  bio: hex("#7aff8a"),
  money: hex("#ffd45a"),
  soil: hex("#c8925a"),
  soilDim: hex("#6a4a2e"),
  danger: hex("#ff5a4a"),
  warn: hex("#ffb84a"),
  night: hex("#8aa0ff"),
  day: hex("#ffd27a"),
  hp: hex("#e8503a"),
  ok: hex("#7aff8a"),
  xp: hex("#6ab8f0"),
  violet: hex("#b45ad8"),
  pick: hex("#c4e44e"),
  barBack: hex("#0c0a12"),
  keyEdge: hex("#cfcbe0"),
  keyFace: hex("#2e2a40"),
  keyShade: hex("#18151f"),
  dayBar: hex("#d8b45a"),
  duskBar: hex("#e0703a"),
  nightBar: hex("#3a4a9a"),
};

const ch = (c, k) => (c >>> (k * 8)) & 255;
/** Color c a fraction k of the way to white (k > 0) or to black (k < 0). */
export function shade(c, k) {
  const f = (v) => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k))));
  return ((0xff << 24) | (f(ch(c, 2)) << 16) | (f(ch(c, 1)) << 8) | f(ch(c, 0))) >>> 0;
}

/** Fill a rect with an opaque color. */
export function fill(frame, x, y, w, h, c) {
  const C = frame.color, fw = frame.w, fh = frame.h, x0 = Math.round(x) - frame.ox, y0 = Math.round(y) - frame.oy;
  const a = Math.max(0, x0), b = Math.min(fw, x0 + w);
  if (b <= a) return;
  for (let v = Math.max(0, y0); v < Math.min(fh, y0 + h); v++) C.fill(c, v * fw + a, v * fw + b);
}

/**
 * A panel: a see-through fill (`alpha`, default 0.84) with a 1 px edge and its corners cut. Options: fill, edge (null:
 * none), alpha, accent (a color for the left edge, to mark what kind of message it is), hi (a lighter top edge).
 * Glow under it is cleared, so it reads as solid.
 */
export function panel(frame, x, y, w, h, o = {}) {
  const C = frame.color, L = frame.light, fw = frame.w, fh = frame.h, x0 = Math.round(x) - frame.ox, y0 = Math.round(y) - frame.oy;
  const fillc = o.fill ?? UI.panel, edge = o.edge === undefined ? UI.edge : o.edge, A = Math.round(Math.max(0, Math.min(1, o.alpha ?? 0.84)) * 255);
  const fr = ch(fillc, 0), fg = ch(fillc, 1), fb = ch(fillc, 2), see = ((A << 24) | (fillc & 0xffffff)) >>> 0, K = A / 255;
  const ua = Math.max(0, -x0), ub = Math.min(w, fw - x0); // the part of each row on the frame
  if (ub <= ua || w < 2 || h < 2) return;
  for (let v = 0; v < h; v++) {
    const yy = y0 + v;
    if (yy < 0 || yy >= fh) continue;
    const row = yy * fw + x0, first = v === 0, last = v === h - 1;
    L.fill(0, row + ua, row + ub); // no glow through it
    // the corners are cut; the top and bottom rows are edge (lit on top with \`hi\`)
    const a = Math.max(ua, 1), b = Math.min(ub, w - 1);
    if ((first || last) && edge) {
      if (b > a) C.fill(first && o.hi ? o.hi : edge, row + a, row + b);
      continue;
    }
    let from = ua, to = ub;
    if (first || last) (from = a), (to = b); // no edge: still cut the corners
    else if (edge) {
      if (ua === 0) C[row] = o.accent ?? edge;
      if (ub === w) C[row + w - 1] = edge;
      (from = a), (to = b);
    } else if (o.accent && ua <= 1 && ub > 1) (C[row + 1] = o.accent), (from = Math.max(from, 2));
    // the inside: see-through where nothing's drawn, darkened toward the fill where something is
    for (let i = row + from, end = row + to; i < end; i++) {
      const c = C[i];
      if (!(c >>> 24)) {
        C[i] = see;
        continue;
      }
      const r = c & 255, g = (c >>> 8) & 255, bl = (c >>> 16) & 255;
      C[i] = ((Math.max(c >>> 24, A) << 24) | ((bl + (fb - bl) * K) << 16) | ((g + (fg - g) * K) << 8) | (r + (fr - r) * K)) >>> 0;
    }
  }
}

/**
 * A gauge w x h, filled to `frac` in color c over a dark back, the fill's top row lit. Options: back, ticks (marks
 * that many equal parts), edge (a 1 px frame round it, in that color).
 */
export function bar(frame, x, y, w, h, frac, c, o = {}) {
  x = Math.round(x);
  y = Math.round(y);
  if (o.edge) fill(frame, x - 1, y - 1, w + 2, h + 2, o.edge);
  fill(frame, x, y, w, h, o.back ?? UI.barBack);
  const n = Math.max(0, Math.min(w, Math.round(w * Math.max(0, Math.min(1, frac)))));
  if (n) {
    fill(frame, x, y, n, h, c);
    if (h > 2) fill(frame, x, y, n, 1, shade(c, 0.35));
  }
  if (o.ticks > 1) for (let k = 1; k < o.ticks; k++) fill(frame, x + Math.round((w * k) / o.ticks), y, 1, h, UI.barBack);
}

// ---- icons: little pictures, k the outline; each made once into a picture and copied after that
const ICON_PAL = {
  k: "#0b0a10", w: "#f4f2fa", W: "#c8c4d8", g: "#8a86a0", d: "#4a4660",
  r: "#d8403a", R: "#ff8a7a", G: "#9dffaa", H: "#3ec05a", h: "#1e7a32",
  y: "#ffd45a", Y: "#fff2b0", o: "#b8862a", b: "#8a5a30", B: "#c8925a", n: "#4a3018",
  v: "#b45ad8", m: "#dfe2ff", M: "#8a90c8", f: "#ff8a2a", F: "#ffe08a", u: "#5a6ac8", s: "#8ad0ff", e: "#e8503a",
};
const ICON_ROWS = {
  heart: [".kk.kk.", "kRrkrrk", "krrrrrk", "krrrrrk", ".krrrk.", "..krk..", "...k..."],
  coin: [".kkkkk.", "kYYyyyk", "kYyyyok", "kyyyyok", "kyyyyok", "kyyoook", ".kkkkk."],
  bag: ["..kkk..", "...k...", ".kkkkk.", "kBBbbbk", "kBbbbbk", "kbbbbnk", ".kkkkk."],
  sun: ["...y...", ".y.Y.y.", "..YYY..", "yYYYYYy", "..YYY..", ".y.Y.y.", "...y..."],
  moon: ["..kkk..", ".kmmMk.", "kmmk...", "kmk....", "kmmk...", ".kmmMk.", "..kkk.."],
  hat: ["..kkk..", ".kyyyk.", "kyyyyyk", "kkkkkkk"],
  star: ["...k...", "..kyk..", "kkyYykk", ".kyyyk.", "..kyk..", ".kk.kk."],
  pin: [".kkk.", "kGGGk", "kGkGk", "kGGGk", ".kGk.", "..k.."],
  check: [".....kk", "....kGk", "kk.kGk.", "kGkGk..", ".kGk...", "..k...."],
  cross: ["kk..kk", "krkkrk", ".krrk.", ".krrk.", "krkkrk", "kk..kk"],
  lock: [".kkk.", "k...k", "kkkkk", "kgggk", "kgkgk", "kkkkk"],
  // the pointer over the menus (the game hides the system's and draws its own)
  pointer: ["k......", "kk.....", "kwk....", "kwwk...", "kwwwk..", "kwwwwk.", "kwwwwwk", "kwwkkkk", "kwk....", "kk.....", "k......"],
  // the mouse, its left or right button lit (key caps for LMB and RMB)
  mouseL: [".kkkkk.", "kyykggk", "kyykggk", "kkkkkkk", "kWWWWWk", "kWWWWWk", "kWWWWWk", ".kWWWk.", "..kkk.."],
  mouseR: [".kkkkk.", "kggkyyk", "kggkyyk", "kkkkkkk", "kWWWWWk", "kWWWWWk", "kWWWWWk", ".kWWWk.", "..kkk.."],
};
const icons = {};
for (const [name, rows] of Object.entries(ICON_ROWS)) {
  const w = rows[0].length, h = rows.length, img = new Uint32Array(w * h);
  rows.forEach((r, v) => [...r].forEach((c, u) => c !== "." && (img[v * w + u] = hex(ICON_PAL[c]))));
  icons[name] = { img, w, h };
}
/** Icon `name`'s size, [w, h]. */
export const iconSize = (name) => [icons[name].w, icons[name].h];

/** Draw icon `name` with its top left at (x, y); `tint` draws it in one color (outline kept). */
export function icon(frame, name, x, y, tint) {
  const I = icons[name], C = frame.color, fw = frame.w, fh = frame.h, x0 = Math.round(x) - frame.ox, y0 = Math.round(y) - frame.oy;
  for (let v = 0; v < I.h; v++) {
    const yy = y0 + v;
    if (yy < 0 || yy >= fh) continue;
    for (let u = 0; u < I.w; u++) {
      const xx = x0 + u, c = I.img[v * I.w + u];
      if (c && xx >= 0 && xx < fw) C[yy * fw + xx] = tint && c !== INK ? tint : c;
    }
  }
}

const MOUSE = { LMB: "mouseL", RMB: "mouseR" };
/** How wide keycap() draws `label`. */
export const keyWidth = (label) => (MOUSE[label] ? 7 : textWidth(label, "tiny") + 6);
/** A key cap for `label` ("E", "TAB", "1"; "LMB" and "RMB" draw the mouse), top left at (x, y), 10 px tall; returns its width. */
export function keycap(frame, p, x, y, label, o = {}) {
  const w = keyWidth(label), edge = o.edge ?? UI.keyEdge, face = o.face ?? UI.keyFace;
  x = Math.round(x);
  y = Math.round(y);
  if (MOUSE[label]) return icon(frame, MOUSE[label], x, y), w;
  fill(frame, x + 1, y, w - 2, 1, edge);
  fill(frame, x, y + 1, 1, 7, edge);
  fill(frame, x + w - 1, y + 1, 1, 7, edge);
  fill(frame, x + 1, y + 1, w - 2, 7, face);
  fill(frame, x + 1, y + 8, w - 2, 1, shade(edge, -0.45));
  fill(frame, x + 1, y + 9, w - 2, 1, UI.keyShade);
  p.text(label, x + 3, y + 2, o.color ?? UI.text, { font: "tiny" });
  return w;
}

/** Key caps and what they do, in a row from (x, y): [["E", "파기"], ...]; returns the x after it. */
export function hints(frame, p, x, y, list, color = UI.dim) {
  for (const [key, what] of list) {
    x += keycap(frame, p, x, y, key) + 3;
    p.text(what, x, y + 1, color);
    x += textWidth(what) + 9;
  }
  return x;
}
/** How wide hints() draws `list`. */
export const hintsWidth = (list) => list.reduce((s, [key, what]) => s + keyWidth(key) + 3 + textWidth(what) + 9, 0) - 9;

/** "KEY  WHAT" (a prompt) split into the key cap and the words; key null when it doesn't start with a key. "HOLD E  DIG" gives key "E", lead "HOLD". */
export function splitPrompt(s) {
  const at = s.indexOf("  ");
  if (at < 0) return { key: null, lead: "", text: s };
  const head = s.slice(0, at).trim(), rest = s.slice(at).trim(), words = head.split(" "), last = words[words.length - 1];
  if (!/^([A-Z0-9]{1,5}|LMB|RMB)$/.test(last) || words.length > 2 || (words.length === 2 && words[0] !== "HOLD")) return { key: null, lead: "", text: s.replace(/ {2,}/g, " ") };
  return { key: last, lead: words.length === 2 ? words[0] : "", text: rest.replace(/^- */, "").replace(/ {2,}/g, " ") };
}

/** A centered panel with a prompt in it: an optional key cap, then the words. `c` colors the words, `accent` the edge. */
export function promptPanel(frame, p, cx, y, s, c = UI.text, accent) {
  const { key, lead, text } = splitPrompt(s);
  const leadW = lead ? textWidth(lead) + 4 : 0, keyW = key ? keyWidth(key) + 5 : 0, tw = textWidth(text), w = 12 + leadW + keyW + tw;
  const x = Math.round(cx - w / 2);
  panel(frame, x, y, w, 16, { accent, alpha: 0.88 });
  let at = x + 6;
  if (lead) (p.text(lead, at, y + 4, UI.dim), (at += leadW));
  if (key) at += keycap(frame, p, at, y + 3, key) + 5;
  p.text(text, at, y + 4, c);
  return w;
}

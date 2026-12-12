// Quicker ways for pixelfx's painter to do what the game asks of it most: filled polygons, rectangles, sprites and
// glows. The painter does every pixel through a few calls and a turn of its placement (so an effect can be mirrored
// or rotated); the game draws almost everything unturned, at whole pixels and fully opaque, and for that these fill
// the frame's buffers straight. They give exactly the pixels the painter would; anything turned, mirrored, faded or
// coloured by a function still goes the painter's own way. Imported once, first thing (main.js).

import { Painter, hex } from "pixelfx";

const P = Painter.prototype;
const slow = { poly: P.poly, rect: P.rect, sprite: P.sprite, glow: P.glow, ellipse: P.ellipse, circle: P.circle };
/** The painter's own ways, for checking these against. */
export const original = slow;
/** Placed plainly: no turn, no mirror (a shift is fine). */
const plain = (p) => p.sn === 0 && p.cs === 1 && p.fx === 1;

P.rect = function (x, y, w, h, c, a = 1) {
  if (!plain(this) || typeof c !== "number" || a * this.fade < 1) return slow.rect.call(this, x, y, w, h, c, a);
  if (!c) return;
  const dx = Math.floor(this.tx + 0.5) - this.ox, dy = Math.floor(this.ty + 0.5) - this.oy, W = this.w;
  const x0 = Math.max(0, Math.round(x) + dx), x1 = Math.min(W, Math.round(x + w) + dx), y0 = Math.max(0, Math.round(y) + dy), y1 = Math.min(this.h, Math.round(y + h) + dy);
  if (x0 >= x1) return;
  for (let yy = y0; yy < y1; yy++) this.C.fill(c, yy * W + x0, yy * W + x1);
};

// the even-odd rule along each row of pixel centres: the crossings, sorted, pair up into the runs inside
const XS = new Float64Array(64);
P.poly = function (pts, c, a = 1) {
  const n = pts.length;
  if (!plain(this) || typeof c !== "number" || typeof a !== "number" || a * this.fade < 1 || n > 64) return slow.poly.call(this, pts, c, a);
  if (!c || n < 3) return;
  let y0 = Infinity, y1 = -Infinity;
  for (let k = 0; k < n; k++) {
    const y = pts[k][1];
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const tx = this.tx, ty = this.ty, W = this.w, C = this.C, fx0 = this.ox, fx1 = this.ox + W - 1;
  const sy0 = Math.max(Math.floor(y0 + ty), this.oy), sy1 = Math.min(Math.ceil(y1 + ty), this.oy + this.h - 1);
  for (let sy = sy0; sy <= sy1; sy++) {
    const ly = sy + 0.5 - ty;
    let m = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const pi = pts[i], pj = pts[j], yi = pi[1], yj = pj[1];
      if (yi > ly !== yj > ly) XS[m++] = ((pj[0] - pi[0]) * (ly - yi)) / (yj - yi) + pi[0];
    }
    if (m < 2) continue;
    // a handful of crossings: insertion sort
    for (let i = 1; i < m; i++) {
      const v = XS[i];
      let j = i - 1;
      while (j >= 0 && XS[j] > v) (XS[j + 1] = XS[j]), j--;
      XS[j + 1] = v;
    }
    const row = (sy - this.oy) * W - fx0;
    for (let k = 0; k + 1 < m; k += 2) {
      // centres lx = sx + 0.5 - tx with XS[k] <= lx < XS[k + 1]
      const a0 = Math.max(fx0, Math.ceil(XS[k] - 0.5 + tx)), a1 = Math.min(fx1 + 1, Math.ceil(XS[k + 1] - 0.5 + tx));
      if (a0 < a1) C.fill(c, row + a0, row + a1);
    }
  }
};

// a sprite's pixels, worked out once per picture and palette: where each is and its colour (and, for a tint, every
// pixel that isn't empty, coloured or not)
const compiled = new WeakMap();
function compile(rows, pal) {
  let byPal = compiled.get(rows);
  if (!byPal) compiled.set(rows, (byPal = new WeakMap()));
  let s = byPal.get(pal);
  if (s) return s;
  const xs = [], ys = [], cs = [], txs = [], tys = [], cache = {};
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let q = 0; q < row.length; q++) {
      const ch = row[q];
      if (ch === "." || ch === " ") continue;
      txs.push(q), tys.push(r);
      let c = cache[ch];
      if (c === undefined) c = cache[ch] = pal[ch] === undefined ? 0 : hex(pal[ch]);
      if (c) xs.push(q), ys.push(r), cs.push(c);
    }
  }
  s = { W: rows[0]?.length ?? 0, H: rows.length, xs: Int16Array.from(xs), ys: Int16Array.from(ys), cs: Uint32Array.from(cs), txs: Int16Array.from(txs), tys: Int16Array.from(tys) };
  byPal.set(pal, s);
  return s;
}
P.sprite = function (rows, pal, x, y, opts = {}) {
  const k = opts.scale ?? 1, a = opts.a ?? 1;
  if (k !== 1 || a * this.fade < 1 || !plain(this) || typeof pal !== "object" || !pal) return slow.sprite.call(this, rows, pal, x, y, opts);
  const s = compile(rows, pal), tint = opts.tint, flip = !!opts.flip, flipY = !!opts.flipY;
  const X = Math.floor(x) + Math.floor(this.tx + 0.5) - this.ox, Y = Math.floor(y) + Math.floor(this.ty + 0.5) - this.oy, W = this.w, H = this.h, C = this.C;
  const xs = tint === undefined ? s.xs : s.txs, ys = tint === undefined ? s.ys : s.tys, cs = s.cs;
  if (tint !== undefined && !tint) return;
  for (let i = 0; i < xs.length; i++) {
    const px = X + (flip ? s.W - 1 - xs[i] : xs[i]), py = Y + (flipY ? s.H - 1 - ys[i] : ys[i]);
    if (px < 0 || py < 0 || px >= W || py >= H) continue;
    C[py * W + px] = tint === undefined ? cs[i] : tint;
  }
};

// round shapes, visited as the painter's shade() visits them (every pixel centre in the box, the same sums) minus
// the calls in between; a colour or an alpha may still be a function of (d: 0 middle .. 1 rim, angle)
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
/** Put colour c at alpha a on screen pixel (sx, sy) of a plainly placed painter, as put() does (c 0: nothing). */
function put(p, sx, sy, c, a) {
  if (!c) return;
  a *= p.fade;
  if (a < 1 && a <= BAYER[((sy & 3) << 2) | (sx & 3)]) return;
  p.C[(sy - p.oy) * p.w + (sx - p.ox)] = c;
}
/** The screen pixels (clipped to the frame) whose centres the local box [x0, x1] x [y0, y1] can hold. */
function box(p, x0, y0, x1, y1) {
  return [Math.max(Math.floor(x0 + p.tx), p.ox), Math.min(Math.ceil(x1 + p.tx), p.ox + p.w - 1), Math.max(Math.floor(y0 + p.ty), p.oy), Math.min(Math.ceil(y1 + p.ty), p.oy + p.h - 1)];
}
P.ellipse = function (cx, cy, rx, ry, c, a = 1) {
  if (!plain(this)) return slow.ellipse.call(this, cx, cy, rx, ry, c, a);
  if (rx <= 0 || ry <= 0) return;
  const fc = typeof c === "function", fa = typeof a === "function", [sx0, sx1, sy0, sy1] = box(this, cx - rx, cy - ry, cx + rx, cy + ry), tx = this.tx, ty = this.ty;
  for (let sy = sy0; sy <= sy1; sy++) {
    const dy = (sy + 0.5 - ty - cy) / ry;
    for (let sx = sx0; sx <= sx1; sx++) {
      const dx = (sx + 0.5 - tx - cx) / rx, d2 = dx * dx + dy * dy;
      if (d2 > 1) continue;
      if (!fc && !fa) put(this, sx, sy, c, a);
      else {
        const d = Math.sqrt(d2), ang = Math.atan2(dy, dx);
        put(this, sx, sy, fc ? c(d, ang) : c, fa ? a(d, ang) : a);
      }
    }
  }
};
P.circle = function (cx, cy, r, c, a = 1) {
  if (!plain(this) || r < 0.6) return slow.circle.call(this, cx, cy, r, c, a);
  const fc = typeof c === "function", fa = typeof a === "function", [sx0, sx1, sy0, sy1] = box(this, cx - r, cy - r, cx + r, cy + r), tx = this.tx, ty = this.ty, r2 = r * r;
  for (let sy = sy0; sy <= sy1; sy++) {
    const dy = sy + 0.5 - ty - cy;
    for (let sx = sx0; sx <= sx1; sx++) {
      const dx = sx + 0.5 - tx - cx, d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;
      if (!fc && !fa) put(this, sx, sy, c, a);
      else {
        const d = Math.sqrt(d2) / r, ang = Math.atan2(dy, dx);
        put(this, sx, sy, fc ? c(d, ang) : c, fa ? a(d, ang) : a);
      }
    }
  }
};

// a glow is round whatever the placement: only its middle is placed; the light goes straight into the buffer
P.glow = function (x, y, r, c, k = 0.5) {
  if (r < 1 || k <= 0.004) return;
  const K = k * this.fade * this.lightK;
  if (K <= 0.004) return;
  const cx = this.toX(x, y), cy = this.toY(x, y), W = this.w, L = this.L, ox = this.ox, oy = this.oy;
  const x0 = Math.max(Math.floor(cx - r), ox), x1 = Math.min(Math.ceil(cx + r), ox + W - 1), y0 = Math.max(Math.floor(cy - r), oy), y1 = Math.min(Math.ceil(cy + r), oy + this.h - 1);
  const cr = c & 255, cg = (c >>> 8) & 255, cb = (c >>> 16) & 255;
  for (let sy = y0; sy <= y1; sy++) {
    const dy = (sy + 0.5 - cy) / r, dy2 = dy * dy;
    if (dy2 >= 1) continue;
    const row = (sy - oy) * W - ox;
    for (let sx = x0; sx <= x1; sx++) {
      const dx = (sx + 0.5 - cx) / r, d = dx * dx + dy2;
      if (d >= 1) continue;
      const f = 1 - Math.sqrt(d), kk = f * f * K;
      if (kk <= 0.004) continue;
      const i = row + sx, o = L[i];
      const R = Math.min(255, (o & 255) + cr * kk) | 0, G = Math.min(255, ((o >>> 8) & 255) + cg * kk) | 0, B = Math.min(255, ((o >>> 16) & 255) + cb * kk) | 0;
      L[i] = (255 << 24) | (B << 16) | (G << 8) | R;
    }
  }
};

// The ground: a small iso map of three lands (loam, fern woods, sand) with water, tall grass, rock, trees, a ruin and
// hills of soil. How it's drawn (docs/STYLE.md, "바닥과 지형"):
//   - the floor is painted once, in 64 px tiles the first time they're seen, from slow noise (light and dark patches,
//     ragged edges between lands) plus per-pixel speckle, then copied each frame (copyView);
//   - marks left on the floor (scorch, goo) are painted into those tiles for good, dithered at their edge;
//   - what stands up from the floor (rock, trees, soil, grass) is a picture per cell, sorted with the bodies;
//   - soil is columns of 2 x 2 world px grains (wallH, up to 18 px tall), drawn back to front: shadows thrown down to
//     the right, faces lit from the left with strata, the foot in shade, a lighter top the higher it stands, grass on
//     tops nobody has dug, a lit lip where it drops away. Carve it and the cell's picture is made again.

import { CELL, VIEW_W, VIEW_H } from "./config.js";
import { sceneX, sceneY, worldX, worldY } from "./iso.js";
import { rnd, noise, BAYER, mix, withRuns, blitArt, ROCK_ART, patchImage, LAYOUT, tuftsIn } from "./art.js";
import { GROUND, GRASS_FLOOR, WATER, SOIL, SOIL_SHADOW, FLOOR_SHADE, VOID, VEIN, SOOT, FIRE, ROCK, SANDSTONE, LEAF, BLADES } from "./palette.js";

export const T = { GROUND: 0, ROCK: 1, GRASS: 2, WATER: 3 };
const SG = 2; // world px: a soil grain's side
const PER = CELL / SG; // grains along a cell
const STEP_H = 4; // px of soil a foot steps over (taller stops it)
const SOIL_MAX = 18; // px: the tallest soil stands
const SHOT_Z = 6; // px up a shot flies
const SOIL_W = 44, SOIL_H = 56, SOX = 18, SOY = 34; // a cell of soil's picture (room for its shadow), and where its floor's top corner falls in it
const TILE = 64, PAD = 48;
const PREPARE_MS = 1.5; // ms a frame may spend painting floor tiles ahead of the view
const BURN_TIME = 2.6, SPREAD = 0.12, FIRE_TICK = 0.1; // grass burns this long, and catches from a burning neighbour
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** A world of N x N cells from `seed`. */
export function createWorld(seed = 7, N = 56) {
  const SIZE = N * CELL, SN = N * PER;
  const BW = SIZE * 2 + PAD * 2, BH = SIZE + PAD * 2, OX = SIZE + PAD, OY = PAD; // the floor picture, and where scene (0, 0) is in it
  const TW = Math.ceil(BW / TILE), TH = Math.ceil(BH / TILE), tiles = new Array(TW * TH).fill(null);
  const at = (i, j) => j * N + i;
  const type = new Uint8Array(N * N), biome = new Uint8Array(N * N), rockAt = new Array(N * N).fill(null), tuftAt = new Array(N * N).fill(null);
  const wallH = new Uint8Array(SN * SN), skin = new Uint8Array(SN * SN), vein = new Uint8Array(N * N), soilBody = new Array(N * N).fill(null);
  const burning = new Map(), rustled = new Float32Array(N * N).fill(-9);
  const si = N >> 1, sj = N >> 1; // the start, in the middle
  const nz = (i, j, s, k) => noise(i / s, j / s, seed + k);
  const fromStart = (i, j) => Math.hypot(i - si, j - sj);
  const cellOf = (x, y) => (x < 0 || y < 0 || x >= SIZE || y >= SIZE ? -1 : at(Math.floor(x / CELL), Math.floor(y / CELL)));

  function setRock(c, kind) {
    const i = c % N, j = (c / N) | 0, list = ROCK_ART[kind];
    type[c] = T.ROCK;
    tuftAt[c] = null;
    rockAt[c] = { kind: "rock", i, j, x: (i + 0.5) * CELL, y: (j + 0.5) * CELL, art: list[Math.floor(rnd(i, j, seed + 13) * list.length)] };
  }

  // ---- lands, water, grass, rock
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const c = at(i, j), n = nz(i, j, 16, 3), b = n < 0.4 ? 0 : n < 0.64 ? 1 : 2;
      biome[c] = b;
      if (i === 0 || j === 0 || i === N - 1 || j === N - 1) {
        setRock(c, b === 2 ? "sandstone" : "boulder"); // the world's edge
        continue;
      }
      const near = fromStart(i, j);
      if (near > 6 && nz(i, j, 8, 5) < (b === 2 ? 0.16 : 0.24)) {
        type[c] = T.WATER;
        continue;
      }
      if (nz(i, j, 6, 7) > [0.58, 0.46, 0.72][b]) type[c] = T.GRASS;
      if (near < 4) continue;
      const r = rnd(i, j, seed + 11);
      if (b === 1 && r < 0.08) setRock(c, "tree");
      else if (b === 2 && r < 0.03) setRock(c, "sandstone");
      else if (b === 0 && r < 0.02) setRock(c, "boulder");
      else if (b === 0 && r > 0.994) setRock(c, "snag");
    }
  // a ruined building's corner, near the start
  for (let k = 0; k < 5; k++)
    for (const [i, j] of [[si + 7 + k, sj - 8], [si + 7, sj - 8 + k]]) {
      const c = at(i, j);
      if (type[c] !== T.WATER) setRock(c, "wall");
    }

  // ---- hills of soil
  const hills = [{ i: si + 4.5, j: sj + 3, r: 2.6, vein: false }]; // one close by, so the first thing you see is soil
  for (let k = 0; hills.length < 8 && k < 300; k++) {
    const i = 5 + rnd(k, 1, seed + 21) * (N - 10), j = 5 + rnd(k, 2, seed + 21) * (N - 10), r = 2.4 + rnd(k, 3, seed + 21) * 2.6;
    if (fromStart(i, j) < r + 5 || hills.some((h) => Math.hypot(h.i - i, h.j - j) < h.r + r + 2)) continue;
    hills.push({ i, j, r, vein: hills.length === 2 });
  }
  const soilCells = new Set();
  for (const h of hills) {
    const R = h.r * PER;
    for (let gy = Math.floor((h.j - h.r) * PER); gy <= Math.ceil((h.j + h.r) * PER); gy++)
      for (let gx = Math.floor((h.i - h.r) * PER); gx <= Math.ceil((h.i + h.r) * PER); gx++) {
        if (gx < PER || gy < PER || gx >= SN - PER || gy >= SN - PER) continue;
        const c = at((gx / PER) | 0, (gy / PER) | 0);
        if (type[c] === T.WATER || rockAt[c]) continue;
        const d = Math.hypot(gx + 0.5 - h.i * PER, gy + 0.5 - h.j * PER) / R;
        if (d >= 1) continue;
        const ht = Math.round(clamp(SOIL_MAX * (1 - d ** 1.6) * 1.15 + (noise(gx / 5, gy / 5, seed + 23) - 0.5) * 6, 0, SOIL_MAX));
        if (ht <= 0) continue;
        const g = gy * SN + gx;
        wallH[g] = Math.max(wallH[g], ht);
        if (SOIL[biome[c]].skin) skin[g] = 1;
        if (h.vein) vein[c] = 1;
        soilCells.add(c);
      }
  }
  for (const c of soilCells) {
    if (type[c] === T.GRASS) type[c] = T.GROUND;
    recount(c);
  }

  // ---- tall grass
  for (let c = 0; c < N * N; c++)
    if (type[c] === T.GRASS) {
      const i = c % N, j = (c / N) | 0;
      tuftAt[c] = { kind: "tuft", cell: c, x: (i + 0.5) * CELL, y: (j + 0.5) * CELL, style: biome[c] === 1 ? 1 : 0, b: biome[c], v: Math.floor(rnd(i, j, seed + 31) * 8), ph: rnd(j, i, seed + 32) * 6.28 };
    }

  /** Cell c's soil changed: count it again (a cell over half full of standing soil is solid for sight), its picture made again. */
  function recount(c) {
    const i = c % N, j = (c / N) | 0, g0 = j * PER * SN + i * PER;
    let n = 0, any = false;
    for (let y = 0; y < PER; y++)
      for (let x = 0; x < PER; x++) {
        const h = wallH[g0 + y * SN + x];
        if (h) any = true;
        if (h > STEP_H) n++;
      }
    if (!any) soilBody[c] = null;
    else if (!soilBody[c]) soilBody[c] = { kind: "soil", c, i, j, x: (i + 0.5) * CELL, y: (j + 0.5) * CELL, art: null, dirty: true };
    else soilBody[c].dirty = true;
    if (!rockAt[c] && type[c] !== T.WATER && type[c] !== T.GRASS) type[c] = n > (PER * PER) / 2 ? T.ROCK : T.GROUND;
  }

  // ---- the floor, painted a tile at a time
  function floorColor(bx, by, n, ox, oy) {
    const sx = bx - OX + 0.5, sy = by - OY + 0.5, wx = sx / 2 + sy, wy = sy - sx / 2;
    if (wx < 0 || wy < 0 || wx >= SIZE || wy >= SIZE) return VOID;
    const i = (wx / CELL) | 0, j = (wy / CELL) | 0, c = at(i, j), t = type[c];
    const r = rnd(bx, by, seed + 5), fx = wx / CELL - i, fy = wy / CELL - j;
    if (t === T.WATER) {
      // deep in the middle, lighter where it meets the bank
      const wet = (k) => k >= 0 && k < N * N && type[k] === T.WATER;
      const bank = Math.min(!wet(c - 1) ? fx : 1, !wet(c + 1) ? 1 - fx : 1, !wet(c - N) ? fy : 1, !wet(c + N) ? 1 - fy : 1);
      const s = bank < 0.12 ? 4 : bank < 0.25 ? 3 : n < 0.45 ? 1 : 2;
      return WATER[s === 4 && r < 0.5 ? 3 : s];
    }
    let col;
    if (t === T.GRASS) col = GRASS_FLOOR[biome[c]][clamp(Math.floor(n * 4 + (r - 0.5) * 0.6), 0, 3)];
    else {
      // open ground of whichever land this pixel falls in: the edges between lands are ragged
      const jx = wx + ox, jy = wy + oy, b = biome[at(clamp((jx / CELL) | 0, 0, N - 1), clamp((jy / CELL) | 0, 0, N - 1))];
      let s = n < 0.36 ? 1 : n < 0.6 ? 2 : 3;
      if (b === 2 && Math.sin((wx * 0.55 + wy * 0.3) * 0.5 + n * 9) > 0.55) s++; // ripples in the sand
      if (r < 0.04) s += 1;
      else if (r > 0.965) s -= 1;
      col = GROUND[b][clamp(s, 0, 5)];
    }
    // something solid throws a shadow down and to the right
    if ((i > 0 && rockAt[c - 1] && fx < 0.3) || (j > 0 && rockAt[c - N] && fy < 0.3)) {
      if (BAYER[((by & 3) << 2) | (bx & 3)] < 9) col = FLOOR_SHADE;
    }
    return col;
  }
  const G = 4, GN = TILE / G + 1, gn = new Float32Array(GN * GN), gx = new Float32Array(GN * GN), gy = new Float32Array(GN * GN);
  function tile(tx, ty) {
    const k = ty * TW + tx;
    let img = tiles[k];
    if (img) return img;
    img = tiles[k] = new Uint32Array(TILE * TILE);
    // the slow noises (light and dark patches, the ragged edges between lands) on a coarse grid, eased between
    for (let q = 0; q < GN; q++)
      for (let p = 0; p < GN; p++) {
        const sx = tx * TILE + p * G - OX, sy = ty * TILE + q * G - OY, wx = sx / 2 + sy, wy = sy - sx / 2;
        gn[q * GN + p] = noise(wx / 80, wy / 80, seed) * 0.65 + noise(wx / 24, wy / 24, seed + 1) * 0.35;
        gx[q * GN + p] = (noise(wx / 10, wy / 10, seed + 61) - 0.5) * 14;
        gy[q * GN + p] = (noise(wx / 10, wy / 10, seed + 62) - 0.5) * 14;
      }
    for (let v = 0; v < TILE; v++) {
      const q = (v / G) | 0, b = (v - q * G) / G;
      for (let u = 0; u < TILE; u++) {
        const p = (u / G) | 0, a = (u - p * G) / G, g = q * GN + p, k00 = (1 - a) * (1 - b), k10 = a * (1 - b), k01 = (1 - a) * b, k11 = a * b;
        img[v * TILE + u] = floorColor(
          tx * TILE + u, ty * TILE + v,
          gn[g] * k00 + gn[g + 1] * k10 + gn[g + GN] * k01 + gn[g + GN + 1] * k11,
          gx[g] * k00 + gx[g + 1] * k10 + gx[g + GN] * k01 + gx[g + GN + 1] * k11,
          gy[g] * k00 + gy[g + 1] * k10 + gy[g + GN] * k01 + gy[g + GN + 1] * k11,
        );
      }
    }
    return img;
  }
  const getPx = (bx, by) => tile((bx / TILE) | 0, (by / TILE) | 0)[(by % TILE) * TILE + (bx % TILE)];
  const setPx = (bx, by, c) => (tile((bx / TILE) | 0, (by / TILE) | 0)[(by % TILE) * TILE + (bx % TILE)] = c);
  /** Every floor pixel within world radius r of (x, y) (an ellipse on screen): fn(bx, by, d 0..1). */
  function blot(x, y, r, fn) {
    const cx = sceneX(x, y) + OX, cy = sceneY(x, y) + OY, rx = r * Math.SQRT2, ry = r / Math.SQRT2;
    for (let by = Math.floor(cy - ry); by <= Math.ceil(cy + ry); by++)
      for (let bx = Math.floor(cx - rx); bx <= Math.ceil(cx + rx); bx++) {
        if (bx < 0 || by < 0 || bx >= TW * TILE || by >= TH * TILE) continue;
        const dx = (bx + 0.5 - cx) / rx, dy = (by + 0.5 - cy) / ry, d = Math.sqrt(dx * dx + dy * dy);
        if (d < 1) fn(bx, by, d);
      }
  }
  /** A mark soaked into the floor for good: strong in the middle, dithered out at the edge. */
  const soak = (x, y, r, c, strong, weak) =>
    blot(x, y, r, (bx, by, d) => {
      const k = (1 - d) * 1.6 + (rnd(bx, by, 41) - 0.5) * 0.6;
      if (k * 16 > BAYER[((by & 3) << 2) | (bx & 3)]) setPx(bx, by, mix(getPx(bx, by), c, k > 1 ? strong : weak));
    });

  // ---- a cell of soil as a picture
  function soilImage(c) {
    const i = c % N, j = (c / N) | 0, pal = SOIL[biome[c]], isVein = vein[c], g0 = j * PER * SN + i * PER;
    const img = new Uint32Array(SOIL_W * SOIL_H);
    const set = (u, v, col) => {
      if (u >= 0 && v >= 0 && u < SOIL_W && v < SOIL_H) img[v * SOIL_W + u] = col;
    };
    /** How tall the soil stands at grain (gx, gy) of this cell, or of a neighbour's beyond its edge. */
    const H = (gx, gy) => {
      const X = i * PER + gx, Y = j * PER + gy;
      return X < 0 || Y < 0 || X >= SN || Y >= SN ? 0 : wallH[Y * SN + X];
    };
    // first the shadows the columns throw on the floor, down and to the right (away from the light)
    for (let gy = 0; gy < PER; gy++)
      for (let gx = 0; gx < PER; gx++) {
        const ht = H(gx, gy);
        if (ht < 3) continue;
        for (let k = 1, len = Math.min(4, Math.ceil(ht / 5)); k <= len; k++) {
          if (H(gx + k, gy) >= ht - k * 3) break; // something tall enough there takes the light itself
          const cx = SOX + (gx + k - gy) * 2, cy = SOY + gx + k + gy;
          for (const [u, v] of [[-1, 0], [0, 0], [-2, 1], [-1, 1], [0, 1], [1, 1]]) set(cx + u, cy + v, SOIL_SHADOW);
        }
      }
    // then the columns, back to front
    for (let d = 0; d <= 2 * (PER - 1); d++)
      for (let gx = Math.max(0, d - PER + 1); gx <= Math.min(PER - 1, d); gx++) {
        const gy = d - gx, g = g0 + gy * SN + gx, ht = wallH[g];
        if (!ht) continue;
        const cx = SOX + (gx - gy) * 2, cy = SOY + gx + gy, jag = (gx * 5 + gy * 3) & 3;
        for (let z = 0; z < ht; z++) {
          const y = cy + 1 - z, r = rnd(g, z, seed + 77), band = (z + jag) % 6 === 3 && r > 0.2;
          let L = band ? pal.Ls : pal.L, R = band ? pal.Rs : pal.R;
          if (isVein && r < 0.12) L = R = r < 0.04 ? VEIN[3] : VEIN[2];
          else if (r < 0.06) L = pal.X;
          if (z === 0) L = R = pal.O; // the foot, in shade
          else if (z === 1) (L = pal.Ls), (R = pal.Rs);
          set(cx - 2, y, L);
          set(cx - 1, y, L);
          set(cx, y, R);
          set(cx + 1, y, R);
        }
        const ty = cy + 1 - ht, r = rnd(g, 999, seed + 78), front = Math.min(H(gx + 1, gy), H(gx, gy + 1)), grassy = skin[g] && pal.skin;
        let T1, T2;
        if (grassy) (T1 = pal.skin[r < 0.3 ? 1 : 0]), (T2 = pal.skin[1]);
        else {
          T1 = ht >= 13 ? (r < 0.45 ? pal.T2 : pal.T) : ht >= 7 ? (r < 0.1 ? pal.X : pal.T) : r < 0.5 ? pal.L : pal.T;
          T2 = ht >= 7 ? pal.T2 : pal.T;
        }
        if (isVein && r < 0.25) T1 = VEIN[2];
        for (let u = -2; u <= 1; u++) set(cx + u, ty, T1);
        set(cx - 1, ty - 1, T2);
        set(cx, ty - 1, T2);
        if (front < ht - 2 && !grassy) (set(cx - 1, ty, T2), set(cx, ty, T2)); // the lip
      }
    return withRuns({ img, w: SOIL_W, h: SOIL_H, ax: -SOX, ay: -SOY });
  }

  /** The cells under the view (plus `below` px further down, for tall things standing below it). */
  function viewCells(ox, oy, below) {
    const x0 = ox - 40, x1 = ox + VIEW_W + 40, y0 = oy - 16, y1 = oy + VIEW_H + below + 16;
    const xs = [worldX(x0, y0), worldX(x1, y0), worldX(x0, y1), worldX(x1, y1)], ys = [worldY(x0, y0), worldY(x1, y0), worldY(x0, y1), worldY(x1, y1)];
    return [
      clamp(Math.floor(Math.min(...xs) / CELL), 0, N - 1), clamp(Math.floor(Math.max(...xs) / CELL), 0, N - 1),
      clamp(Math.floor(Math.min(...ys) / CELL), 0, N - 1), clamp(Math.floor(Math.max(...ys) / CELL), 0, N - 1),
    ];
  }
  /** Straight line between two world points free of solid cells (rock, trees, cells full of soil)? */
  function line(x0, y0, x1, y1) {
    let i = Math.floor(x0 / CELL), j = Math.floor(y0 / CELL);
    const ti = Math.floor(x1 / CELL), tj = Math.floor(y1 / CELL), dx = x1 - x0, dy = y1 - y0, si = Math.sign(dx), sj = Math.sign(dy);
    let tx = dx ? ((si > 0 ? (i + 1) * CELL : i * CELL) - x0) / dx : Infinity, ty = dy ? ((sj > 0 ? (j + 1) * CELL : j * CELL) - y0) / dy : Infinity;
    const ddx = dx ? CELL / Math.abs(dx) : Infinity, ddy = dy ? CELL / Math.abs(dy) : Infinity;
    for (let n = 0; n < 400 && (i !== ti || j !== tj); n++) {
      if (tx < ty) (i += si), (tx += ddx);
      else (j += sj), (ty += ddy);
      if (i < 0 || j < 0 || i >= N || j >= N) return false;
      if (type[at(i, j)] === T.ROCK) return false;
    }
    return true;
  }

  let fireAcc = 0;
  const world = {
    N,
    SIZE,
    start: { x: (si + 0.5) * CELL, y: (sj + 0.5) * CELL },
    biomeAt: (x, y) => biome[Math.max(0, cellOf(x, y))],
    /** The floor seen from scene (ox, oy), one colour per pixel, into dst (VIEW_W x VIEW_H). */
    copyView(dst, ox, oy) {
      const bx0 = ox + OX, by0 = oy + OY;
      for (let y = 0; y < VIEW_H; y++) {
        const by = by0 + y, row = y * VIEW_W;
        if (by < 0 || by >= TH * TILE) {
          dst.fill(VOID, row, row + VIEW_W);
          continue;
        }
        const ty = (by / TILE) | 0, v = (by - ty * TILE) * TILE;
        for (let x = 0; x < VIEW_W; ) {
          const bx = bx0 + x;
          if (bx < 0) {
            const n = Math.min(VIEW_W - x, -bx);
            dst.fill(VOID, row + x, row + x + n);
            x += n;
            continue;
          }
          if (bx >= TW * TILE) {
            dst.fill(VOID, row + x, row + VIEW_W);
            break;
          }
          const tx = (bx / TILE) | 0, u = bx - tx * TILE, n = Math.min(VIEW_W - x, TILE - u);
          dst.set(tile(tx, ty).subarray(v + u, v + u + n), row + x);
          x += n;
        }
      }
    },
    /** Paint floor tiles and soil pictures round the view ahead of time, a little each frame, so walking on doesn't hitch. */
    prepare(ox, oy) {
      const t0 = performance.now(), m = TILE * 3;
      const [i0, i1, j0, j1] = viewCells(ox - 96, oy - 96, 160);
      for (let j = j0; j <= Math.min(N - 1, j1 + 6); j++)
        for (let i = i0; i <= Math.min(N - 1, i1 + 6); i++) {
          const b = soilBody[at(i, j)];
          if (!b || (b.art && !b.dirty)) continue;
          (b.art = soilImage(b.c)), (b.dirty = false);
          if (performance.now() - t0 > PREPARE_MS) return;
        }
      const x0 = Math.floor((ox + OX - m) / TILE), x1 = Math.floor((ox + OX + VIEW_W + m) / TILE), y0 = Math.floor((oy + OY - m) / TILE), y1 = Math.floor((oy + OY + VIEW_H + m) / TILE);
      for (let ty = Math.max(0, y0); ty <= Math.min(TH - 1, y1); ty++)
        for (let tx = Math.max(0, x0); tx <= Math.min(TW - 1, x1); tx++) {
          if (tiles[ty * TW + tx]) continue;
          tile(tx, ty);
          if (performance.now() - t0 > PREPARE_MS) return;
        }
    },
    /** Push what stands up from the floor in view (rock, soil, tufts of grass) onto `list`, to be sorted with the bodies. */
    bodiesInView(ox, oy, list) {
      const [i0, i1, j0, j1] = viewCells(ox, oy, 64);
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const c = at(i, j), sx = sceneX((i + 0.5) * CELL, (j + 0.5) * CELL) - ox, sy = sceneY((i + 0.5) * CELL, (j + 0.5) * CELL) - oy;
          if (sx < -40 || sx > VIEW_W + 40 || sy < -10 || sy > VIEW_H + 64) continue;
          if (rockAt[c]) list.push(rockAt[c]);
          else if (soilBody[c]) list.push(soilBody[c]);
          else if (tuftAt[c]) list.push(tuftAt[c]);
        }
    },
    /** One of bodiesInView's: rock and soil by their pictures (dimmed by `lit` out of sight), grass swaying or burning. */
    drawBody(frame, p, e, t, lit = 1) {
      if (e.kind === "rock" || e.kind === "soil") {
        if (e.kind === "soil" && (e.dirty || !e.art)) (e.art = soilImage(e.c)), (e.dirty = false);
        const sx = Math.round(sceneX(e.i * CELL, e.j * CELL)), sy = Math.round(sceneY(e.i * CELL, e.j * CELL));
        return blitArt(frame, e.art, sx + e.art.ax, sy + e.art.ay, lit);
      }
      const sx = Math.round(sceneX(e.x, e.y)), sy = Math.round(sceneY(e.x, e.y)), fire = burning.get(e.cell);
      if (fire !== undefined) {
        // each tuft of it a flame, flickering, throwing light
        for (const [fx, fy] of LAYOUT[tuftsIn(e.style) - 3][e.v]) {
          const x = sx + Math.round((fx - fy) * 16), y = sy + Math.round((fx + fy - 1) * 8), ph = e.ph + fx * 7;
          const h = 2 + Math.floor((Math.sin(t * 20 + ph * 3) * 0.5 + 0.5) * 4) + Math.round((fire / BURN_TIME) * 2);
          for (let q = 0; q < h; q++) p.px(x + (q === h - 1 ? Math.round(Math.sin(t * 15 + ph)) : 0), y - q, FIRE[Math.min(3, Math.floor(((h - q) / h) * 3))]);
        }
        p.glow(sx + 0.5, sy - 3, 12, FIRE[1], 0.2);
        return;
      }
      const shake = t - rustled[e.cell] < 0.35, sway = shake ? Math.round(Math.sin(t * 24 + e.ph) * 2) : Math.round(Math.sin(t * 1.6 + e.ph + e.x * 0.05) * 0.8);
      const a = patchImage(e.style, e.b, lit < 0.5, e.v, sway);
      blitArt(frame, a, sx + a.ax, sy + a.ay);
    },
    /** Water glints, over the floor each frame. */
    drawWater(p, ox, oy, t) {
      const [i0, i1, j0, j1] = viewCells(ox, oy, 0);
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          if (type[at(i, j)] !== T.WATER) continue;
          const k = Math.floor(t * 1.5 + rnd(i, j, 77) * 10);
          if (k % 3) continue;
          const cx = (i + 0.5) * CELL, cy = (j + 0.5) * CELL, gx = sceneX(cx, cy) + Math.round((rnd(i, j, k) - 0.5) * 16), gy = sceneY(cx, cy) + Math.round((rnd(j, i, k) - 0.5) * 6);
          p.px(gx, gy, WATER[4]);
          p.px(gx + 1, gy, WATER[3]);
        }
    },
    /** Ore glowing in the soil: light, so it shows in the dark. */
    drawVeins(p, ox, oy, t) {
      const [i0, i1, j0, j1] = viewCells(ox, oy, 0);
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const c = at(i, j);
          if (!vein[c] || !soilBody[c]) continue;
          const cx = (i + 0.5) * CELL, cy = (j + 0.5) * CELL, sx = sceneX(cx, cy), sy = sceneY(cx, cy) - 12;
          const k = Math.sin(t * 2.2 + rnd(i, j, 5) * 6) * 0.5 + 0.5;
          p.glow(sx, sy, 10, VEIN[2], 0.05 + 0.07 * k);
          if (Math.floor(t * 3 + rnd(i, j, 77) * 10) % 4 === 0) p.px(Math.round(sx + (rnd(i, j, Math.floor(t * 3)) - 0.5) * 14), Math.round(sy + (rnd(j, i, Math.floor(t * 3)) - 0.5) * 6), VEIN[3]);
        }
    },
    /** Feet of radius r can't stand at world (x, y): rock, water, the map's edge, or soil taller than a step. */
    blocked(x, y, r = 4) {
      for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
        const px = x + dx * 0.8, py = y + dy * 0.8, c = cellOf(px, py);
        if (c < 0 || rockAt[c] || type[c] === T.WATER) return true;
        if (wallH[Math.floor(py / SG) * SN + Math.floor(px / SG)] > STEP_H) return true;
      }
      return false;
    },
    /** A shot at height z stops here: rock, or soil taller than z. */
    solid(x, y, z = SHOT_Z) {
      const c = cellOf(x, y);
      if (c < 0 || rockAt[c]) return true;
      return wallH[Math.floor(y / SG) * SN + Math.floor(x / SG)] > z;
    },
    sees: line,
    water: (x, y) => type[Math.max(0, cellOf(x, y))] === T.WATER,
    grass: (x, y) => {
      const c = cellOf(x, y);
      return c >= 0 && type[c] === T.GRASS && !burning.has(c);
    },
    /** Something pushed through the grass under (x, y) at time t: it sways hard for a moment. */
    rustle(x, y, t) {
      const c = cellOf(x, y);
      if (c >= 0) rustled[c] = t;
    },
    /** Dig a bowl r across into the soil round (x, y), up to `depth` px deep in the middle (a blast, a shot, a shovel). */
    carve(x, y, r, depth = 16) {
      const touched = new Set();
      for (let gy = Math.floor((y - r) / SG); gy <= Math.floor((y + r) / SG); gy++)
        for (let gx = Math.floor((x - r) / SG); gx <= Math.floor((x + r) / SG); gx++) {
          if (gx < 0 || gy < 0 || gx >= SN || gy >= SN) continue;
          const d = Math.hypot((gx + 0.5) * SG - x, (gy + 0.5) * SG - y) / r, g = gy * SN + gx;
          if (d >= 1 || !wallH[g]) continue;
          skin[g] = 0;
          wallH[g] = Math.max(0, wallH[g] - Math.round((1 - d * d) * depth));
          const i = (gx / PER) | 0, j = (gy / PER) | 0;
          touched.add(at(i, j));
          // neighbours' pictures too: their shadows and lips look into this cell
          for (const [di, dj] of [[-1, 0], [0, -1], [1, 0], [0, 1]]) if (soilBody[at(i + di, j + dj)]) soilBody[at(i + di, j + dj)].dirty = true;
        }
      for (const c of touched) recount(c);
      return touched.size > 0;
    },
    /** Soil standing at (x, y), in px (0: none). */
    soilAt: (x, y) => (x < 0 || y < 0 || x >= SIZE || y >= SIZE ? 0 : wallH[Math.floor(y / SG) * SN + Math.floor(x / SG)]),
    scorch: (x, y, r) => soak(x, y, r, SOOT, 0.7, 0.45),
    stain: (x, y, r, color) => soak(x, y, r, color, 0.55, 0.3),
    /** Set the grass under (x, y) alight. */
    ignite(x, y) {
      const c = cellOf(x, y);
      if (c >= 0 && type[c] === T.GRASS && !burning.has(c)) burning.set(c, BURN_TIME);
    },
    /** Fire spreads through the grass, and grass burnt out leaves soot. */
    updateFire(dt) {
      fireAcc += dt;
      while (fireAcc >= FIRE_TICK) {
        fireAcc -= FIRE_TICK;
        for (const [c, left] of [...burning]) {
          for (const n of [c - 1, c + 1, c - N, c + N]) if (n >= 0 && n < N * N && type[n] === T.GRASS && !burning.has(n) && Math.random() < SPREAD) burning.set(n, BURN_TIME);
          if (left - FIRE_TICK > 0) burning.set(c, left - FIRE_TICK);
          else {
            burning.delete(c);
            type[c] = T.GROUND;
            tuftAt[c] = null;
            soak(((c % N) + 0.5) * CELL, (((c / N) | 0) + 0.5) * CELL, CELL * 0.8, SOOT, 0.75, 0.5);
          }
        }
      }
    },
    /** The burning cells' middles: lights at night. */
    fires() {
      const out = [];
      for (const c of burning.keys()) out.push({ x: ((c % N) + 0.5) * CELL, y: (((c / N) | 0) + 0.5) * CELL });
      return out;
    },
    /** A random open spot between rMin and rMax from (x, y): no rock, water or soil. */
    openNear(x, y, rMin, rMax, tries = 60) {
      for (let k = 0; k < tries; k++) {
        const a = Math.random() * Math.PI * 2, d = rMin + Math.random() * (rMax - rMin), px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
        if (!world.blocked(px, py, 6) && !world.soilAt(px, py)) return [px, py];
      }
      return null;
    },
    /** A colour for cell (i, j) on a little map. */
    miniColor(i, j) {
      const c = at(i, j);
      if (type[c] === T.WATER) return WATER[3];
      if (rockAt[c]) return rockAt[c].art === undefined ? ROCK[4] : biome[c] === 1 ? LEAF[3] : biome[c] === 2 ? SANDSTONE[4] : ROCK[4];
      if (soilBody[c]) return SOIL[biome[c]].T;
      if (type[c] === T.GRASS) return BLADES[biome[c]][1];
      return GROUND[biome[c]][4];
    },
  };
  return world;
}

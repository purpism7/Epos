import { createFrame, clearFrame } from "pixelfx";
import { VIEW_W, VIEW_H } from "./config.js";

/**
 * The 640 x 360 screen. Sprites and pixelfx effects all draw into one pixelfx frame (opaque color plus
 * additive light) over a floor buffer. present() composites it on the CPU and puts it on the canvas, which
 * CSS shows at the largest whole-number scale that fits, so every art pixel is a square of device pixels.
 */
// the night's light pools: worked out on a grid a quarter of the screen across, each cell the brightest lamp's
// falloff at its middle
const STEPS = 4, PW = VIEW_W >> 2, PH = VIEW_H >> 2, POOL = new Float32Array(PW * PH);
const KR = new Int32Array(STEPS + 1), KG = new Int32Array(STEPS + 1), KB = new Int32Array(STEPS + 1);
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
/** Fill POOL from the lamps; false if none falls on the screen. */
function lightPools(lamps) {
  if (!lamps?.length) return false;
  POOL.fill(0);
  let any = false;
  for (const L of lamps) {
    const i0 = Math.max(0, Math.floor((L.x - L.rx) / 4)), i1 = Math.min(PW - 1, Math.ceil((L.x + L.rx) / 4)), j0 = Math.max(0, Math.floor((L.y - L.ry) / 4)), j1 = Math.min(PH - 1, Math.ceil((L.y + L.ry) / 4));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const nx = (i * 4 + 2 - L.x) / L.rx, ny = (j * 4 + 2 - L.y) / L.ry, d = nx * nx + ny * ny;
        if (d >= 1) continue;
        // full in the middle, falling off over the outer part
        const v = Math.min(1, (1 - d) * 1.8) * (L.k ?? 1), at = j * PW + i;
        if (v > POOL[at]) (POOL[at] = v), (any = true);
      }
  }
  return any;
}

export function createDisplay(canvas) {
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  const ctx = canvas.getContext("2d", { alpha: false });
  const frame = createFrame(VIEW_W, VIEW_H);
  const floor = new Uint32Array(VIEW_W * VIEW_H);
  const image = new ImageData(VIEW_W, VIEW_H);
  const out = new Uint32Array(image.data.buffer); // the same pixels, one 0xAABBGGRR word each
  // the HUD's own layer, put on last: it isn't darkened at night and glows don't shine through it (ui.js)
  const hud = (frame.hud = { w: VIEW_W, h: VIEW_H, ox: 0, oy: 0, color: new Uint32Array(VIEW_W * VIEW_H), light: new Uint32Array(VIEW_W * VIEW_H) });

  function fit() {
    const dpr = window.devicePixelRatio || 1;
    const k = Math.max(1, Math.floor(Math.min((innerWidth * dpr) / VIEW_W, (innerHeight * dpr) / VIEW_H)));
    canvas.style.width = `${(VIEW_W * k) / dpr}px`;
    canvas.style.height = `${(VIEW_H * k) / dpr}px`;
  }
  // moving the window to a screen with another pixel ratio doesn't always fire resize
  const watchRatio = () =>
    matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener("change", () => (fit(), watchRatio()), { once: true });
  addEventListener("resize", fit);
  watchRatio();
  fit();

  const self = {
    frame,
    /** How far into the night it is, 0 (day) .. 1: the picture darkens and goes blue, but light still adds on top. */
    night: 0,
    /** Pools of light that lift the night where they fall: { x, y, rx, ry, k } in view pixels (an ellipse, k its strength). */
    lamps: [],
    /** The floor seen by the camera, one color per pixel; effects and sprites go over it. */
    floor,
    /** Start a frame whose top-left pixel is (ox, oy) in scene space. */
    begin(ox, oy) {
      frame.ox = ox;
      frame.oy = oy;
      clearFrame(frame);
      hud.ox = ox;
      hud.oy = oy;
      hud.color.fill(0);
    },
    /**
     * Color over the floor, plus light, onto the canvas. pixelfx's composite() does this for any background;
     * ours is always an opaque floor, so this does it a word at a time (about three times faster).
     */
    present() {
      const C = frame.color, L = frame.light, H = hud.color, dark = self.night > 0.01;
      // at night: red and green fall off more than blue (multipliers out of 256); under a lamp, less so (STEPS
      // levels of it, the last a touch warm), the level picked per pixel against a Bayer pattern so its edge dithers
      for (let lv = 0; lv <= STEPS; lv++) {
        const k = self.night * (1 - lv / STEPS);
        KR[lv] = Math.round(256 * (1 - 0.66 * k));
        KG[lv] = Math.round(256 * (1 - 0.6 * k) * (lv === STEPS ? 0.97 : 1));
        KB[lv] = Math.round(256 * (1 - 0.44 * k) * (lv === STEPS ? 0.88 : 1));
      }
      const pooled = dark && lightPools(self.lamps), kr0 = KR[0], kg0 = KG[0], kb0 = KB[0];
      // row by row (no division per pixel); the HUD covers whatever's under it, so a pixel under solid HUD is done
      for (let y = 0, i = 0; y < VIEW_H; y++) {
        const prow = (y >> 2) * PW, brow = (y & 3) << 2;
        for (let x = 0; x < VIEW_W; x++, i++) {
          const h = H[i], ha = h >>> 24;
          if (ha === 255) {
            out[i] = h | 0xff000000;
            continue;
          }
          const c = C[i], a = c >>> 24;
          let px;
          if (a === 255) px = c;
          else if (a === 0) px = floor[i];
          else {
            const k = floor[i], b = 255 - a;
            px = ((((c & 255) * a + (k & 255) * b) / 255) | 0) | (((((c >>> 8) & 255) * a + ((k >>> 8) & 255) * b) / 255) << 8) | (((((c >>> 16) & 255) * a + ((k >>> 16) & 255) * b) / 255) << 16);
          }
          if (dark) {
            let kr = kr0, kg = kg0, kb = kb0;
            if (pooled) {
              const v = POOL[prow + (x >> 2)];
              if (v) {
                const lv = Math.min(STEPS, (v * STEPS + BAYER[brow | (x & 3)]) | 0);
                (kr = KR[lv]), (kg = KG[lv]), (kb = KB[lv]);
              }
            }
            px = (((px & 255) * kr) >>> 8) | (((((px >>> 8) & 255) * kg) >>> 8) << 8) | (((((px >>> 16) & 255) * kb) >>> 8) << 16);
          }
          const l = L[i] & 0xffffff;
          if (l) {
            const r = Math.min(255, (px & 255) + (l & 255)), g = Math.min(255, ((px >>> 8) & 255) + ((l >>> 8) & 255)), bl = Math.min(255, ((px >>> 16) & 255) + ((l >>> 16) & 255));
            px = r | (g << 8) | (bl << 16);
          }
          if (ha) {
            const b = 255 - ha;
            px = ((((h & 255) * ha + (px & 255) * b) / 255) | 0) | (((((h >>> 8) & 255) * ha + ((px >>> 8) & 255) * b) / 255) << 8) | (((((h >>> 16) & 255) * ha + ((px >>> 16) & 255) * b) / 255) << 16);
          }
          out[i] = px | 0xff000000;
        }
      }
      ctx.putImageData(image, 0, 0);
    },
  };
  return self;
}

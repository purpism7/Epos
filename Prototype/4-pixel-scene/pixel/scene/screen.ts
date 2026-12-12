// 화면 맞춤(제제 결정 2026-11-21 «기기 크기에 맞춰 조정» — 핸드폰 가로가 목표).
// 점 그림 틀의 원래 화면은 640 × 360 고정 + 정수배라 794 × 312 핸드폰에서 320 × 180 으로만 나오고 양옆이 빈다.
// 여기서는 거꾸로 푼다: 먼저 정수 배율 k(기기 픽셀 몇 개 = 그림 1점)를 기기 높이로 고르고(그림 높이가 약 170점이 되게),
// 안쪽 해상도 = 기기 픽셀 ÷ k (가로 · 세로 따로) → 화면 비율이 무엇이든 캔버스가 화면을 채우고 남는 것은 k 기기 픽셀 미만.
// 그림은 늘 정수배(번짐 없음) · 캔버스는 왼쪽 위 기기 픽셀에 맞춰 붙인다(반 픽셀 없음).
import { createFrame, clearFrame } from 'pixelfx';
import { pickScale } from './layout.ts';

export type Frame = { w: number; h: number; ox: number; oy: number; color: Uint32Array; light: Uint32Array; hud?: Frame };
export type Screen = {
  W: number; H: number; k: number; dpr: number;
  frame: Frame; hud: Frame; floor: Uint32Array;
  /** 크기가 바뀌었으면 true(바닥을 다시 칠해야 한다). */
  fit(): boolean;
  begin(): void;
  present(): void;
  /** 화면(CSS 픽셀) → 안쪽 점 좌표. */
  toView(clientX: number, clientY: number): [number, number];
};


export function createScreen(canvas: HTMLCanvasElement): Screen {
  const ctx = canvas.getContext('2d', { alpha: false })!;
  let image = new ImageData(1, 1), out = new Uint32Array(image.data.buffer);
  const s: Screen = {
    W: 0, H: 0, k: 1, dpr: 1,
    frame: createFrame(1, 1) as Frame, hud: createFrame(1, 1) as Frame, floor: new Uint32Array(1),
    fit() {
      const dpr = window.devicePixelRatio || 1, vv = window.visualViewport;
      const cw = Math.max(64, vv?.width || innerWidth || document.documentElement.clientWidth), ch = Math.max(64, vv?.height || innerHeight || document.documentElement.clientHeight);
      const [k, W, H] = pickScale(Math.round(cw * dpr), Math.round(ch * dpr));
      canvas.style.width = `${(W * k) / dpr}px`;
      canvas.style.height = `${(H * k) / dpr}px`;
      if (W === s.W && H === s.H && k === s.k && dpr === s.dpr) return false;
      Object.assign(s, { W, H, k, dpr });
      canvas.width = W; canvas.height = H;
      s.frame = createFrame(W, H) as Frame; s.hud = createFrame(W, H) as Frame; s.frame.hud = s.hud;
      s.floor = new Uint32Array(W * H);
      image = new ImageData(W, H); out = new Uint32Array(image.data.buffer);
      return true;
    },
    begin() { clearFrame(s.frame); s.hud.color.fill(0); },
    /** 바닥 ← 색(불투명 · 반투명은 섞음) ← 더하는 빛 ← 따로 된 HUD 층. 점 그림 틀의 합성과 같은 순서(밤은 이 장면에 없음). */
    present() {
      const C = s.frame.color, L = s.frame.light, Hh = s.hud.color, F = s.floor, n = s.W * s.H;
      const mixc = (top: number, a: number, k: number) => {
        const b = 255 - a;
        return ((((top & 255) * a + (k & 255) * b) / 255) | 0) | (((((top >>> 8) & 255) * a + ((k >>> 8) & 255) * b) / 255) << 8) | (((((top >>> 16) & 255) * a + ((k >>> 16) & 255) * b) / 255) << 16);
      };
      for (let i = 0; i < n; i++) {
        const h = Hh[i], ha = h >>> 24;
        if (ha === 255) { out[i] = h | 0xff000000; continue; }
        const c = C[i], a = c >>> 24;
        let px = a === 255 ? c : a === 0 ? F[i] : mixc(c, a, F[i]);
        const l = L[i] & 0xffffff;
        if (l) px = Math.min(255, (px & 255) + (l & 255)) | (Math.min(255, ((px >>> 8) & 255) + ((l >>> 8) & 255)) << 8) | (Math.min(255, ((px >>> 16) & 255) + ((l >>> 16) & 255)) << 16);
        if (ha) px = mixc(h, ha, px);
        out[i] = px | 0xff000000;
      }
      ctx.putImageData(image, 0, 0);
    },
    toView(x, y) {
      const r = canvas.getBoundingClientRect();
      return [((x - r.left) / r.width) * s.W, ((y - r.top) / r.height) * s.H];
    },
  };
  s.fit();
  return s;
}

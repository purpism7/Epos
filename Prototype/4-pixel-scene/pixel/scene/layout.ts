// 화면 맞춤의 순수한 셈(Node 시험이 다섯 크기로 본다): 정수 배율 고르기 · 전장 자리 · 단추.

/** 그림 높이 목표(점): 2026-11-22 «싸움에 붙기» — 170 → 112(인물이 화면 세로의 약 10% → 15%). 아래 한계 96(위 띠 + 머리 위 표식 + 단추가 들어가는 높이). */
export const TARGET_H = 112, MIN_H = 96;

/** 배율 고르기(순수 — 시험도 쓴다): 기기 픽셀 크기 → [k, 안쪽 가로, 안쪽 세로]. */
export function pickScale(devW: number, devH: number): [number, number, number] {
  let k = Math.max(1, Math.round(devH / TARGET_H));
  while (k > 1 && devH / k < MIN_H) k--;
  return [k, Math.floor(devW / k), Math.floor(devH / k)];
}

// ── 배치(순수 — 시험·캡처가 같은 값을 본다) ──
export type Btn = { x: number; y: number; w: number; h: number };
export type Layout = { top: number; bottom: number; s: number; view: { halfX: number; halfZ: number }; cx: number; cy: number; btns: Btn[]; again: Btn; barH: number };
/** 안쪽 W × H · 배율 k · 기기 비율 dpr → 전장 자리와 단추. 단추 높이 = 손가락(짧은 변 44 CSS px 안팎)을 점으로 바꾼 값. */
export function layout(W: number, H: number, k: number, dpr: number, halfW: number, halfD: number): Layout {
  const barH = 13, btnH = Math.max(16, Math.min(34, Math.ceil((44 * dpr) / k)));
  const gap = 6, bw = Math.min(Math.max(56, Math.min(104, Math.floor((W - 16 - gap * 2) / 3))), Math.floor((W - 8 - gap * 2) / 3));   // 아주 좁은 화면에서도 세 단추가 화면 안
  const by = H - btnH - 3, bx0 = Math.round((W - (bw * 3 + gap * 2)) / 2);
  const btns = [0, 1, 2].map(i => ({ x: bx0 + i * (bw + gap), y: by, w: bw, h: btnH }));
  // 전장: 위 = 위 띠 + 머리 위 표식 자리(약 22점) · 아래 = 단추 위(발이 단추에 묻히지 않게)
  const top = barH + 24, bottom = by - 4;
  // 점 / 시뮬 1단위: 전장 전체가 아니라 깊이 약 5.5단위가 보이게(카메라가 싸움을 따라감 — camera.ts) · 전장이 더 작으면 전장에 맞춤
  const fit = Math.min((bottom - top) / (2 * halfD), (W - 28) / (4 * halfW));
  const s = Math.max(4, fit, (bottom - top) / 5.5);
  const again = { x: Math.round(W / 2 - bw / 2), y: Math.round(H / 2 + 8), w: bw, h: btnH };
  return { top, bottom, s, view: { halfX: (W / 2 - 6) / (2 * s), halfZ: (bottom - top) / 2 / s }, cx: Math.round(W / 2), cy: Math.round((top + bottom) / 2), btns, again, barH };
}

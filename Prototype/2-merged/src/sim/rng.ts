// 시뮬 전용 난수 — 시드 하나로 결정되는 단일 난수(결정론 규약 조2: «단일 주입 RNG만»).
// Math.random 은 시뮬에서 금지(tests/arch.test.ts 가 검사). 상태는 숫자 하나라 저장·복원·해시가 쉽다.
export type Rng = { state: number };

export function createRng(seed: number): Rng {
  return { state: (seed >>> 0) || 0x9e3779b9 };
}

/** 0 이상 1 미만. mulberry32. */
export function next(r: Rng): number {
  let t = (r.state = (r.state + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function range(r: Rng, min: number, max: number): number {
  return min + (max - min) * next(r);
}

/** 0 이상 n 미만 정수. */
export function int(r: Rng, n: number): number {
  return Math.floor(next(r) * n);
}

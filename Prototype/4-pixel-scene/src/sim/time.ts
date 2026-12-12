// 시뮬 시간 단위 — 1틱 = 1/60초. 초↔틱 환산은 «이 파일의 함수로만» 한다(tests/arch.test.ts ⑥ 이 다른 곳의 `* TICK`·`/ 60` 을 막는다).
export const TICK = 60;
export const DT = 1 / TICK;

/** 초 → 틱(반올림). min 을 주면 그보다 작아지지 않는다(예: 공격 간격 최소 1틱). */
export function secToTicks(sec: number, min = 0): number { return Math.max(min, Math.round(sec * TICK)); }
/** 틱 → 초. */
export function ticksToSec(ticks: number): number { return ticks / TICK; }

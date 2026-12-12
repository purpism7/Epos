// 조작의 «손에 붙는 느낌» 판정(조작 다듬기 2026-11-16 — 순수 · Node 시험 tests/pilotFeel.test.ts). 화면만 — 시뮬을 바꾸지 않는다.
//   · 스틱: 데드존 + 경계 재매핑(데드존 바로 밖 = 0 에서 시작 — «툭» 튀지 않게) · 받침이 엄지를 따라옴 · 화면 왼쪽 zone 에서만 생김
//   · 카메라: 고정 화면(경기장 전체)에서 조작 기사 쪽으로 followK 만큼 다가가고 가는 쪽을 lookAhead 만큼 앞서 봄 — 실제 시간으로 부드럽게 · 끄면 고정 화면으로 돌아감
//   · 수치 = src/data/pilotFeel.json(⚑ 임시).
import feelJson from '../data/pilotFeel.json' with { type: 'json' };

export type PilotFeel = Omit<typeof feelJson, '_source'>;
export const PILOT_FEEL: PilotFeel = feelJson;

/** 스틱 반지름(px): 화면 높이에 맞춤(낮은 가로 화면에서 엄지가 덜 움직이게). */
export function stickRadius(S: PilotFeel['stick'], screenH: number): number { return Math.max(S.minR, Math.min(S.maxR, screenH * S.radiusK)); }

/** 스틱 → 이동 의도(−1..1 · 유니티 좌표 z+ = 화면 위): dx·dy = 받침에서 엄지까지(px · 화면 좌표 y+ = 아래). 데드존 안 = 0 · 그 밖은 (거리 − 데드존) ÷ (1 − 데드존). */
export function stickOut(dx: number, dy: number, R: number, dead: number): { x: number; z: number; len: number } {
  const d = Math.sqrt(dx * dx + dy * dy), raw = Math.min(1, d / Math.max(1, R));
  if (raw <= dead || d === 0) return { x: 0, z: 0, len: 0 };
  const len = (raw - dead) / (1 - dead);
  return { x: dx / d * len, z: -dy / d * len, len };
}
/** 받침이 엄지를 따라옴: 엄지가 반지름 밖으로 나가면 받침을 끌어와 늘 반지름 안에 둔다(방향을 바꿀 때 엄지를 멀리 되돌리지 않아도 됨). */
export function stickFollow(ox: number, oy: number, x: number, y: number, R: number): { ox: number; oy: number } {
  const dx = x - ox, dy = y - oy, d = Math.sqrt(dx * dx + dy * dy);
  if (d <= R || d === 0) return { ox, oy };
  const k = (d - R) / d; return { ox: ox + dx * k, oy: oy + dy * k };
}

export type Cam = { distance: number; targetX: number; targetZ: number };
export type CamState = { x: number; z: number; zoom: number; lx: number; lz: number };
export const camStart = (): CamState => ({ x: 0, z: 0, zoom: 1, lx: 0, lz: 0 });
/** 조작 카메라 한 프레임: base = 고정 화면 · pilot = 조작 기사 자리(없음·끔 = null → 고정 화면으로 돌아감) · move = 이동 의도. 돌려주는 값 = 이 프레임의 카메라. st 를 고친다. */
export function camStep(st: CamState, base: Cam, pilot: { x: number; z: number } | null, move: { x: number; z: number }, dt: number, C: PilotFeel['camera']): Cam {
  const on = C.on && !!pilot, ease = (sec: number) => 1 - Math.exp(-Math.max(0, dt) / Math.max(0.01, sec));
  const kl = ease(C.lookSmoothSec); st.lx += ((on ? move.x : 0) - st.lx) * kl; st.lz += ((on ? move.z : 0) - st.lz) * kl;
  const gx = on ? (pilot!.x + st.lx * C.lookAhead - base.targetX) * C.followK : 0, gz = on ? (pilot!.z + st.lz * C.lookAhead - base.targetZ) * C.followKz : 0, gzoom = on ? C.zoom : 1;
  const k = ease(on ? C.smoothSec : C.returnSec);
  st.x += (gx - st.x) * k; st.z += (gz - st.z) * k; st.zoom += (gzoom - st.zoom) * k;
  return { distance: base.distance * st.zoom, targetX: base.targetX + st.x, targetZ: base.targetZ + st.z };
}

/** 누른 순간의 고리 «통» 크기(1 → popScale → 사라짐): age = 누른 뒤 실제 시간. 0 = 안 그림. */
export function popAt(age: number, P: PilotFeel['press']): { scale: number; alpha: number } | null {
  if (age < 0 || age >= P.popSec) return null; const t = age / P.popSec;
  return { scale: 1 + (P.popScale - 1) * (1 - (1 - t) * (1 - t)), alpha: 1 - t };
}
/** 막은 순간: 흰 번쩍(flashSec 동안 1 → 0) · 퍼지는 고리(burstSec). */
export function blockAt(age: number, perfect: boolean, B: PilotFeel['block']): { flash: number; burstD: number; burstAlpha: number } | null {
  if (age < 0 || age >= B.burstSec) return null; const t = age / B.burstSec;
  return { flash: age < B.flashSec ? 1 : 0, burstD: (perfect ? B.perfectBurstD : B.burstD) * (1 - (1 - t) * (1 - t)), burstAlpha: 1 - t };
}

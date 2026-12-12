// 화면 흔들기 — 단계(세기·길이) × 곡선 한 벌 · 실제 시간. 값(src/data/cameraShake.json)은 ⚑ 출발값(제제 2026-11-16 «배운 값은 출발값으로 쓸 수 있다»).
// 왜 통하나: 큰 사건에만 몇 단계로 흔들고(배운 원리 1-14) 약한 요청은 진행 중인 센 흔들림을 끊지 못한다(1-15) — 센 순간이 묻히지 않는다. 화면 글·막대는 가만히(1-16).
// 흐름: 단계 요청 → 세기 × 곡선(t/길이) → 카메라를 «자기 Y축»(화면 위아래)으로만 민다. 우리 조건이 다르면: 화면이 작거나 카메라가 가까우면 세기를 낮추고, 센 흔들림이 다음 큰 사건을 먹으면 센 단계의 길이를 줄인다(1-14 · 1-15).
// 표현 층(실제 시간). 수치는 src/data/cameraShake.json — 코드에 숫자를 박지 않는다(★7).
import shakeJson from '../data/cameraShake.json' with { type: 'json' };   // Node 시험에서도 읽히게(import 속성)

export type ShakeLevel = 'light' | 'medium' | 'strong' | 'extreme';
export type CurveKey = { time: number; value: number; tangent: number };
export type ShakeData = { levels: Record<ShakeLevel, { force: number; durationSec: number }>; order: ShakeLevel[]; defaultVelocityY: number; explosionCurve: CurveKey[] };

export const SHAKE_DATA: ShakeData = shakeJson as ShakeData;

/** 유니티 AnimationCurve 와 같은 큐빅 Hermite 보간(키마다 inTangent = outTangent). 범위 밖은 양 끝 값으로 고정. */
export function evalCurve(keys: CurveKey[], t: number): number {
  const n = keys.length; if (n === 0) return 0;
  if (t <= keys[0].time) return keys[0].value;
  if (t >= keys[n - 1].time) return keys[n - 1].value;
  let i = 0; while (i < n - 2 && t >= keys[i + 1].time) i++;
  const a = keys[i], b = keys[i + 1], dt = b.time - a.time;
  if (dt <= 0) return a.value;
  const s = (t - a.time) / dt, s2 = s * s, s3 = s2 * s;
  const m0 = a.tangent * dt, m1 = b.tangent * dt;
  const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
  return h00 * a.value + h10 * m0 + h01 * b.value + h11 * m1;
}

/** 곡선 흔들기 — 단계별 세기·길이 · 우선순위 잠금(배운 원리 1-15) · 길이 뒤 0. 시각은 실제 시간(초). */
export class CurveShake {
  private readonly data: ShakeData;
  private level: ShakeLevel | null = null;   // 진행 중 단계(없음 = null)
  private t0 = 0;
  constructor(data: ShakeData = SHAKE_DATA) { this.data = data; }
  get current(): ShakeLevel | null { return this.level; }
  private rank(l: ShakeLevel | null): number { return l === null ? -1 : this.data.order.indexOf(l); }
  /** 흔들기 요청. 진행 중인 것보다 약하면 무시(false), 같거나 세면 끊고 다시 시작(true). */
  trigger(level: ShakeLevel, now: number): boolean {
    this.expire(now);
    if (this.rank(level) < this.rank(this.level)) return false;
    this.level = level; this.t0 = now; return true;
  }
  private expire(now: number): void {
    if (this.level !== null && now - this.t0 >= this.data.levels[this.level].durationSec) this.level = null;
  }
  /** 이 순간의 카메라 변위(월드유닛, 카메라 자기 Y축 · + = 카메라 위쪽). = defaultVelocityY × Force × ExplosionCurve(t / Duration). */
  sample(now: number): number {
    this.expire(now);
    if (this.level === null) return 0;
    const L = this.data.levels[this.level], t = now - this.t0;
    if (t < 0) return 0;
    return this.data.defaultVelocityY * L.force * evalCurve(this.data.explosionCurve, t / L.durationSec);
  }
  reset(): void { this.level = null; this.t0 = 0; }
}

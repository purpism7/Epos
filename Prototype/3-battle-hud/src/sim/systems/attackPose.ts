// 기사 동작 단계 읽기(제제 무기 가시화 지시 2026-10-12 — 확정 원칙 «무기의 움직임과 실제 공격 판정이 일치해야 합니다»).
// 시뮬이 정본: 동작 시작 틱(patLast) · 타격 틱(시작 + 예비동작 = 판정이 일어나는 틱) · 단계 길이(activeSec·holdSec·recoverSec)는 모두 시뮬 상태와 rules 데이터.
// 이 함수는 상태를 바꾸지 않고 읽기만 한다 — 화면(게임 층)이 불러 «지금 무기가 어느 단계·어디쯤인가»를 받는다(화면이 시점을 추측하지 않게).
// 단계: prep(준비 자세로) → hold(멈춤) → swing(타격 틱 앞뒤 activeSec — 타격 틱에 swing = 0.5 = 무기가 한가운데) → recover(제자리로) → 없음.
// t = 시뮬 틱(화면은 보간을 위해 소수 틱을 넘길 수 있다 — 시뮬 결과와 무관).
import type { Rules } from '../rules.ts';
import type { Unit } from '../types.ts';
import { secToTicks } from '../time.ts';

export type AttackPose = { step: string; phase: 'prep' | 'hold' | 'swing' | 'recover'; k: number; swing: number; startTick: number; impactTick: number };

export function attackPose(R: Rules, u: Unit, t: number): AttackPose | null {
  if (u.state === 'dead' || !R.combat.knightPatterns) return null;
  const name = R.unitTypes[u.type].weapon, wp = name ? R.weapons?.[name] : undefined; if (!wp) return null;
  const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
  if (u.atkStep >= 0 && u.atkWind > 0) {   // 예비동작 중(타격 전)
    const step = wp.seq[u.atkStep], st = wp.steps[step];
    const start = u.patLast, impact = start + secToTicks(st.windupSec, 1), W = impact - start;
    const A = Math.min(W, secToTicks(st.activeSec ?? 0, 0)), H = Math.min(Math.max(0, W - A), secToTicks(st.holdSec ?? 0, 0));   // 튜닝으로 휘두르기·멈춤이 예비동작보다 길어져도 타격 틱 = 0.5 가 깨지지 않게(적대검증)
    const prepEnd = impact - A - H, holdEnd = impact - A;
    if (t < prepEnd) return { step, phase: 'prep', k: clamp((t - start) / Math.max(1e-6, prepEnd - start)), swing: 0, startTick: start, impactTick: impact };
    if (t < holdEnd) return { step, phase: 'hold', k: clamp((t - prepEnd) / Math.max(1e-6, holdEnd - prepEnd)), swing: 0, startTick: start, impactTick: impact };
    return { step, phase: 'swing', k: 0, swing: A > 0 ? clamp(0.5 - (impact - t) / (2 * A)) : 0.5, startTick: start, impactTick: impact };
  }
  if (u.hitStep >= 0 && u.hitTick >= 0 && u.patLast <= u.hitTick) {   // 타격 뒤: 휘두른 끝까지(activeSec, 회복보다 길면 회복까지) → 회복(recoverSec 끝까지). 새 예비동작이 시작됐으면 옛 것은 안 그림
    const step = wp.seq[u.hitStep], st = wp.steps[step];
    const Rc = secToTicks(st.recoverSec, 0), A = Math.min(Rc, secToTicks(st.activeSec ?? 0, 0)), dt = t - u.hitTick, start = u.hitTick - secToTicks(st.windupSec, 1);
    if (dt < 0) return null;
    if (dt < A) return { step, phase: 'swing', k: 0, swing: 0.5 + clamp(dt / (2 * A)), startTick: start, impactTick: u.hitTick };
    if (dt < Math.max(A, Rc)) return { step, phase: 'recover', k: clamp((dt - A) / Math.max(1e-6, Rc - A)), swing: 1, startTick: start, impactTick: u.hitTick };
  }
  return null;
}

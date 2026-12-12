// 막기를 스스로 고르는 첫 판(2026-11-30 · rules.block 이 있을 때만 · 없으면 아무것도 안 함 = 옛 판 · 해시 불변).
// 정본(읽기만): Epos/Docs/20_시스템/능력치-걸-자리-전수-한장.md 3-2(알아챔 → 고름 → 해냄) · 4절 C2(방어술) · 5절 차례 9 · 6절 물음 4(제제의 답 «막기 먼저»).
//   알아챔 = 판단 차례(0.4초 · 기사마다 엇갈림)에 «나를 노린 예고 강공격»(무기 동작의 telegraph · 방어불가 unblockable 아님 · 상대 팀 · 예비동작 중 · 그 동작의 표적이 나)을 본다.
//   고름 = 판단력이 그 위협을 셈에 넣고(비켜섬과 같은 문턱 mental.ts threatCounted — 나를 노렸다 1 + 구체화됨 1) · 막기 쿨이 끝났고 · 남은 시간 ≥ react 면 막기 자세(맞는 순간까지).
//          판단력이 낮으면(4 이하 = 구체화된 것만 셈에 넣음) 늦게 들거나 그대로 맞으며 친다.
//   해냄 = 막는 동안 받는 «막을 수 있는» 타격(pierceGuard 아님)의 피해 × blockMul(방어술) · 체간 · 경직은 조작 기사의 막기(pilot.ts pilotBlock — 딱 맞추지 않은 막기)를 빌려 그대로(체간 × 1 · 경직 그대로).
// 넣지 않은 것(다음 판): 딱 맞춘 막기(집중력) · 대시 피하기 · 원거리 기사의 막기 · 균형(막을 때 체간) · 성향의 기울임 · 3-2 의 저울(역할 가치 − 손실).
// 막는 동안: 새 공격을 시작하지 않는다(combat.ts — 이미 시작한 예비동작은 끝까지) · 걸음은 그대로(⚑ 방패를 든 채 성향의 걸음).
// 패시브 기술의 1단계(2026-11-30 셋째 · rules.evade.passive · 항목 정의 3-34 ~ 3-37): 한 고름의 «방어술 ≥ 민첩»을 prefersBlock(w, u) 가 갈음 — 패시브 없음 · 패링 = 막기 · 대시 패시브 = 낮은 HP(lowHpLine)면 대시.
// 순회는 id 오름차순(★2) · 난수 없음.
import type { Unit, World } from '../types.ts';
import type { BlockRule, PassiveRule } from '../rules.ts';
import { secToTicks, ticksToSec } from '../time.ts';
import { blockMul, canEscape, parryRate, threatCounted, threatSalience } from '../mental.ts';
import { hitPosture } from './combat.ts';

/** 막기와 대시를 한 고름으로(rules.evade.choose — 둘 다 켜져 있을 때만 · 항목 정의 3-31): 모든 성향 기사가 막을 수 있고 · 방어술 ≥ 민첩이면 막기 · 아니면 대시(⚑ «자기가 더 잘하는 쪽» · 같으면 막기). */
export function guardChoose(w: World): boolean { const E = w.rules.evade, B = w.rules.block; return !!(E?.on && E.choose && B?.on); }
/** 패시브 기술(rules.evade.passive — 한 고름일 때만 · 항목 정의 3-34 ~ 3-37)이 켜져 있나. */
export function passiveOn(w: World): boolean { return guardChoose(w) && !!w.rules.evade!.passive; }
/** 이 기사의 «HP가 낮다» 문턱(⚑): lowHp × min(1, 판단력 / judgFull) — 판단력이 높으면 문턱에서 바로 · 낮으면 더 낮은 HP에서야(늦게) 대시로 바꾼다 · 난수 없음.
 *  판단력 18 / 15 / 10 / 4 → 0.30 / 0.30 / 0.20 / 0.08(lowHp 0.3 · judgFull 15). */
export function lowHpLine(u: Unit, P: PassiveRule): number { return P.lowHp * Math.min(1, u.judg / P.judgFull); }
/** 한 고름에서 이 기사가 막는 쪽인가.
 *  패시브 없음(418e3b4): 방어술 ≥ 민첩.
 *  패시브 켬: 대시 패시브가 없으면(없음 · 패링 — 패링은 1단계에선 막기) 늘 막기 · 대시 패시브면 HP 비율 < 문턱(lowHpLine)이면 대시 · 그 위는 방어술 ≥ 민첩. */
export function prefersBlock(w: World, u: Unit): boolean {
  const P = w.rules.evade?.passive; if (!P) return u.gArt >= u.nimble;
  if (u.pas !== 2) return true;
  if (u.hp / w.rules.unitTypes[u.type].hp < lowHpLine(u, P)) return false;
  return u.gArt >= u.nimble;
}

/** 이 기사가 막기를 고를 수 있는 기사인가(규칙 · 성향 기사 · 팀 · 조작 기사 아님 · 방패 든 무기 · 원거리 아님). */
export function blockRule(w: World, u: Unit): BlockRule | null {
  const B = w.rules.block; if (!B?.on || u.disp < 0) return null;
  if (B.teams && !B.teams.includes(u.team)) return null;
  if (w.pilot && w.pilot.id === u.id) return null;   // ⚑ 조작 기사는 손이 막는다(pilot.ts)
  if (B.minArt && u.gArt < B.minArt && !(B.minArtParryFree && parryOn(w, u))) return null;   // 방어술 문턱(3-47 셈용 · 키 없으면 옛 판)
  if (guardChoose(w)) return prefersBlock(w, u) || (B.minArt && u.evd < 0 && w.tick < u.evdCd) ? B : null;   // 문턱이 켜져 있으면(3-49): 대시 쪽 기사도 대시가 쿨이면 막는다(문턱은 위에서 이미 걸렀음 — 12 아래면 계속 교전)   // 한 고름: 무기 제한 없음(원거리 포함) · 막는 쪽 기사만 · ⚑ 방패 없는 기사의 막기 배율도 같은 blockMul(방어술)
  const ut = w.rules.unitTypes[u.type]; if (ut.projectile || !ut.weapon || !B.weapons.includes(ut.weapon)) return null;
  return B;
}

/** 공격자 a 가 지금 u 를 노린 «막을 수 있는 예고 강공격»의 예비동작 중이면 남은 틱(타격 틱까지 — 이번 틱이 타격 틱이면 0) · 아니면 −1. */
export function heavyAt(w: World, a: Unit, u: Unit): number {
  if (a.team === u.team || a.state === 'dead' || a.atkWind <= 0 || a.atkStep < 0 || a.focusing) return -1;
  if ((a.atkTarget >= 0 ? a.atkTarget : a.target) !== u.id) return -1;
  const wp = w.rules.weapons?.[w.rules.unitTypes[a.type].weapon ?? '']; if (!wp) return -1;
  const st = wp.steps[wp.seq[a.atkStep]]; if (!st?.telegraph || st.unblockable) return -1;
  return a.atkWind - 1;   // combat.ts strikeDue: atkWind 가 1 인 틱에 친다(그 전 틱마다 1씩 줄어듦) — 성향 판단은 전투보다 먼저 돈다
}

/** 틱마다(성향 판단 고리 맨 앞): 막던 강공격이 끝났거나(쳤음 · 끊김 · 표적이 바뀜) 타격 틱을 넘었거나, 내가 그로기 · 공중이면 막기를 내린다. */
export function blockEnd(w: World, u: Unit): void {
  if (u.blk < 0) return;
  if (w.tick > u.blkUntil || u.groggy > 0 || u.airborne > 0 || heavyAt(w, w.units[u.blk], u) < 0) { u.blk = -1; u.prr = 0; }   // 패링을 건 채 그 타격이 오지 않았으면 시도가 아니다(굴리지 않음)
}

/** 판단 차례마다(disposition.ts tickDisposition 이 decide 뒤에 부름): 이미 막는 중 · 쿨 · 경직이면 안 봄 · 아니면 상대 기사 id 순으로 «나를 노린 예고 강공격»의 첫 하나를 셈에 넣고 막을 수 있으면 막는다. */
export function tickBlock(w: World, u: Unit): void {
  const B = blockRule(w, u); if (!B || u.blk >= 0 || w.tick < u.blkCd || u.stun > 0) return;
  const cs = secToTicks(B.concreteSec, 0);
  for (const a of w.units) {
    if (a.disp < 0) continue;
    const left = heavyAt(w, a, u); if (left < 0) continue;
    if (!threatCounted(threatSalience(true, left <= cs, B), u.judg)) continue;
    if (!canEscape(ticksToSec(left), B.react, 0, 1)) continue;   // 막기 자세까지 react 초 — 남은 시간이 그보다 짧으면 못 든다(⚑ 걸음 0 의 «피할 수 있나»)
    u.blk = a.id; u.blkUntil = w.tick + left; u.blkCd = w.tick + secToTicks(B.cooldownSec, 1);
    const pr = parryOn(w, u); if (pr) u.prr = 1;   // 패링 패시브 기사는 걸 수 있을 때 늘 건다(⚑ 3-40 — 실패해도 보통 막기라 손해가 없음 · 판단력은 고르지 않음)
    w.events.push({ t: w.tick, type: 'block', id: u.id, phase: 'start', src: a.id, reason: 'aimedHeavy', ...(pr ? { parry: 1 } : {}) });
    return;
  }
}

/** 받는 타격(combat.applyHit 이 부른다 — 방어불가 아닌 것만): 막는 중이면 [피해 배율, 체간 배율] + held 이벤트 · 아니면 null. */
export function aiBlock(w: World, src: Unit, dst: Unit, dmg: number): [number, number] | null {
  if (dst.blk < 0 || !w.rules.block) return null;
  let m = blockMul(dst.gArt, w.rules.block), parry: number | undefined;
  const P = dst.prr && src.id === dst.blk ? w.rules.evade?.passive?.parry : undefined;   // 패링은 걸어 둔 그 강공격의 공격자에게만 · 한 번
  if (P) {
    dst.prr = 0;
    const rate = parryRate(dst.gArt, dst.nimble, P);
    if (P.roll === 'tally') { dst.prAcc += rate; parry = dst.prAcc + 0.5 >= 1 - 1e-9 ? 1 : 0; if (parry) dst.prAcc -= 1; }   // 누적 셈(1e-9 = 0.6 × 5 같은 덧셈의 반올림 흔들림 막음)
    else parry = parryTiming(w, rate) ? 1 : 0;
    if (parry) {
      m = P.perfectMul;
      if (P.openStunSec) { const k = secToTicks(P.openStunSec, 1); if (k > src.stun) src.stun = k; }   // 빈틈(기본 끔)
      if (P.openPostureFrac) hitPosture(w, src, w.rules.unitTypes[src.type].posture * P.openPostureFrac);
    }
  }
  w.events.push({ t: w.tick, type: 'block', id: dst.id, phase: 'held', src: src.id, reason: 'aimedHeavy', saved: dmg * (1 - m), ...(parry !== undefined ? { parry } : {}) });
  return [m, 1];
}
/** 패링의 타이밍(⚑ 난수 없음 · 항목 정의 3-41): AI 기사는 판단 차례의 박자(arena.decisionSec = 0.4초 = P 틱)로 상대를 읽는다 — 이 타격 틱이 그 박자의 앞쪽 (성공률 × P) 틱 안에 떨어지면 타이밍이 맞음.
 *  (타격 틱 mod P) < 성공률 × P. 타격 틱은 박자와 상관없이 흩어지므로 여러 번 가운데 성공률만큼 맞는다 · 같은 틱에 맞으면 같은 결과(앞 시도에 기대지 않음). */
export function parryTiming(w: World, rate: number): boolean {
  const P = secToTicks(w.rules.arena?.decisionSec ?? 0.4, 1);
  return w.tick % P < rate * P - 1e-9;
}
/** 이 기사가 지금 막기에 패링을 거나(패링 규칙 · 한 고름 + 패시브 · 패링 패시브). */
export function parryOn(w: World, u: Unit): boolean { return !!w.rules.evade?.passive?.parry && passiveOn(w) && u.pas === 1; }

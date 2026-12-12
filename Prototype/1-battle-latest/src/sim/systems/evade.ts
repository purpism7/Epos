// 대시로 피하기의 첫 판(2026-11-30 · rules.evade 가 있을 때만 · 없으면 아무것도 안 함 = 옛 판 · 해시 불변).
// 정본(읽기만): Epos/Docs/20_시스템/능력치-항목-정의-한장.md 3-30(🔵 제제 2026-11-30 «자기를 노린 예고 강공격을 대시로 피한다») · 능력치-걸-자리-전수-한장.md 3-2 · 4절 B4(민첩 — 거리 × mul(민첩, 0.3)) · 5절 차례 10.
//   알아챔 = 판단 차례(0.4초 · 기사마다 엇갈림)에 «나를 노린 예고 강공격»(무기 동작의 telegraph — 막을 수 있든 없든 · 상대 팀 · 예비동작 중 · 그 동작의 표적이 나)을 본다.
//   고름 = 판단력이 그 위협을 셈에 넣고(비켜섬 · 막기와 같은 문턱 mental.ts threatCounted) · 대시 쿨이 끝났고 · 남은 시간 ≥ react 이고 · 지금 그 타격의 범위(부채꼴 · 선) 안이면
//          범위 밖 가장 가까운 쪽(threat.ts escapeSpot — 바깥쪽 → 왼 90° → 오른 90° → 45° 둘)으로 대시. ⚑ 고를 때 민첩(내 대시가 모자란지)은 셈하지 않는다 — 둘 다 대시하고 거리만 갈린다.
//   해냄 = 대시 거리 = dashSec × distMul(⚑ 0.4 — 짧은 옆걸음) × 달리기 빠르기 × speedMul(조작 기사 대시 arenaPilot.json dash 와 같은 바탕) × nimbleMul(민첩) — 기하로만(무적 시간 없음 · 난수 없음).
//          맞는 순간 범위 밖이면 빗나감(combat.ts strike 의 부채꼴 · 선 판정 그대로) · 모자라면 범위 안에 남아 맞는다.
// 같은 위협에는 대시 한 번 · 대시가 끝나면 이어 달리지 않고 하던 일(성향의 걸음) — 다만 그 타격이 끝날 때까지 범위 안으로 다시 걸어 들어가지 않는다(threat.ts threatKeepOut 과 같은 미끄러짐).
// 방패 든 기사(noWeapons)는 막기 그대로(대시 안 함) — 막기와 같은 위협을 두고 다투는 차례가 없다.
// 넣지 않은 것(다음 판): 필살기 예고 영역에서의 대시 · 가속(출발 늦음) · 방어술 자세 · 성향의 기울임 · 3-2 의 저울(역할 가치 − 손실) · judge.ts.
// 순회는 id 오름차순(★2) · 난수 없음.
import type { Unit, World } from '../types.ts';
import type { EvadeRule } from '../rules.ts';
import { DT, secToTicks, ticksToSec } from '../time.ts';
import { canEscape, nimbleMul, threatCounted, threatSalience } from '../mental.ts';
import { escapeSpeed, escapeSpot, inZone, zoneNormal, type Zone } from './threat.ts';
import { guardChoose, prefersBlock } from './block.ts';

/** 이 기사가 대시 피하기를 고를 수 있는 기사인가(규칙 · 성향 기사 · 팀 · 조작 기사 아님 · 방패 든 무기 아님). */
export function evadeRule(w: World, u: Unit): EvadeRule | null {
  const E = w.rules.evade; if (!E?.on || u.disp < 0) return null;
  if (E.teams && !E.teams.includes(u.team)) return null;
  if (w.pilot && w.pilot.id === u.id) return null;   // ⚑ 조작 기사는 손이 대시한다(pilot.ts)
  if (guardChoose(w)) return prefersBlock(w, u) ? null : E;   // 한 고름(항목 정의 3-31): 무기와 상관없이 민첩 > 방어술인 기사만 대시(막는 쪽 기사는 대시 쿨이 남아 있지 않아도 대시로 넘어가지 않음 ⚑)
  const wp = w.rules.unitTypes[u.type].weapon; if (wp && E.noWeapons.includes(wp)) return null;
  return E;
}

/** 공격자 a 가 지금 u 를 노린 예고 강공격(telegraph — 막을 수 있든 없든)의 예비동작 중이면 남은 틱(이번 틱이 타격 틱이면 0) · 아니면 −1. (block.ts heavyAt 과 같은 셈 — 방어불가도 셈) */
export function aimedHeavy(w: World, a: Unit, u: Unit): number {
  if (a.team === u.team || a.state === 'dead' || a.atkWind <= 0 || a.atkStep < 0 || a.focusing) return -1;
  if ((a.atkTarget >= 0 ? a.atkTarget : a.target) !== u.id) return -1;
  const wp = w.rules.weapons?.[w.rules.unitTypes[a.type].weapon ?? '']; if (!wp) return -1;
  const st = wp.steps[wp.seq[a.atkStep]]; if (!st?.telegraph) return -1;
  return a.atkWind - 1;
}

/** 공격자 a 의 지금 예비동작이 맞는 순간의 범위(u 가 맞는 범위 — u 의 반경을 더함). combat.ts strike 와 같은 판정: cone = 부채꼴 · line = 노린 방향 띠(⚑ 띠의 출발 쪽 둥근 끝은 strike 의 «앞쪽만»보다 조금 넓다). single 은 null. */
export function strikeZone(w: World, a: Unit, u: Unit): Zone | null {
  const wp = w.rules.weapons?.[w.rules.unitTypes[a.type].weapon ?? '']; if (!wp || a.atkStep < 0) return null;
  const st = wp.steps[wp.seq[a.atkStep]], at = w.rules.unitTypes[a.type], tr = w.rules.unitTypes[u.type].radius;
  let dx = a.aimX - a.x, dz = a.aimZ - a.z; const dl = Math.sqrt(dx * dx + dz * dz);
  if (dl < 1e-6) { dx = a.facing; dz = 0; } else { dx /= dl; dz /= dl; }
  if (st.shape === 'cone') return { kind: 'cone', x: a.x, z: a.z, dx, dz, reach: st.range + at.radius + tr, cos: st.coneCos ?? 0.5, core: at.radius };
  if (st.shape === 'line') { const len = st.range + at.radius + tr; return { kind: 'band', x0: a.x, z0: a.z, x1: a.x + dx * len, z1: a.z + dz * len, half: (st.width ?? at.radius) / 2 + tr, endR: 0 }; }
  return null;
}

/** 대시 시간(틱) = dashSec × distMul(⚑ 0.4 «짧은 옆걸음 대시» — 조작 기사 대시보다 짧게 · 빠르기는 같은 바탕). */
export function evadeTicks(E: EvadeRule): number { return secToTicks(E.dashSec * E.distMul, 1); }
/** 대시 거리(B4): 대시 시간 × 달리기 빠르기 × speedMul × nimbleMul(민첩) → 궁수(달리기 3.04) 민첩 20 / 10 / 3 = 1.19 / 0.91 / 0.72. */
export function evadeDist(w: World, u: Unit, E: EvadeRule): number { return ticksToSec(evadeTicks(E)) * escapeSpeed(w, u) * E.speedMul * nimbleMul(u.nimble, E.nimbleK); }

/** 틱마다(성향 판단 고리 맨 앞): 피하던 강공격이 끝났으면(쳤음 · 끊김 · 표적이 바뀜) 지운다(쿨은 그대로). */
export function evadeEnd(w: World, u: Unit): void {
  if (u.evd < 0) return;
  if (w.tick > u.evdHit || aimedHeavy(w, w.units[u.evd], u) < 0) u.evd = -1;
}

/** 판단 차례마다(disposition.ts tickDisposition 이 decide 뒤에 부름): 이미 피하는 중 · 쿨 · 경직 · 내 예비동작 · 캐스팅 중이면 안 봄 · 아니면 상대 기사 id 순으로 첫 하나. */
export function tickEvade(w: World, u: Unit): void {
  const E = evadeRule(w, u); if (!E || u.evd >= 0 || w.tick < u.evdCd) return;
  if (u.stun > 0 || u.groggy > 0 || u.airborne > 0 || u.atkWind > 0 || u.cast > 0) return;   // ⚑ 이미 시작한 내 예비동작은 끝까지(막기와 같음)
  const cs = secToTicks(E.concreteSec, 0), B = w.rules.battle, edge = w.rules.arena?.move.edgeMargin ?? 0.5;
  for (const a of w.units) {
    if (a.disp < 0) continue;
    const left = aimedHeavy(w, a, u); if (left < 0) continue;
    if (!threatCounted(threatSalience(true, left <= cs, E), u.judg)) continue;
    if (!canEscape(ticksToSec(left), E.react, 0, 1)) continue;   // 대시를 시작할 틈(react 초)이 없으면 못 고른다
    const z = strikeZone(w, a, u); if (!z || !inZone(z, u.x, u.z, E.margin)) continue;   // 범위 밖이면 대시할 까닭이 없다
    const sp = escapeSpot(z, u.x, u.z, u.team, E.margin, B.halfW - edge, B.halfD - edge); if (!sp || sp.dist < 1e-6) continue;
    const dx = sp.x - u.x, dz = sp.z - u.z, d = Math.sqrt(dx * dx + dz * dz), dist = evadeDist(w, u, E), dt = evadeTicks(E);
    u.evd = a.id; u.evdHit = w.tick + left; u.evdUntil = w.tick + dt; u.evdX = dx / d; u.evdZ = dz / d; u.evdV = dist / ticksToSec(dt); u.evdCd = w.tick + secToTicks(E.cooldownSec, 1); u.evdC = 0;
    w.events.push({ t: w.tick, type: 'evade', id: u.id, phase: 'start', src: a.id, dist, need: sp.dist });
    return;
  }
}

/** 걸음(movement.ts desiredVelocity — 경직 · 예비동작 · 공중 검사 뒤): 대시 중이면 대시 방향으로 일정 빠르기. */
export function evadeVelocity(w: World, u: Unit): [number, number] | null {
  if (u.evd < 0 || w.tick >= u.evdUntil) return null;
  u.run = 1; return [u.evdX * u.evdV, u.evdZ * u.evdV];
}
/** 대시 중인가(combat.ts 가 새 공격을 시작하지 않는 데 쓴다). */
export function evading(w: World, u: Unit): boolean { return u.evd >= 0 && w.tick < u.evdUntil; }

/** 대시가 끝난 뒤 그 타격이 끝날 때까지: 걸음이 다음 틱에 범위 안(margin 절반)으로 들어가면 테두리를 따라 미끄러지는 몫만 남기고, 그것도 들어가면 멈춘다(threat.ts threatKeepOut 과 같은 꼴). */
export function evadeKeepOut(w: World, u: Unit, v: [number, number]): [number, number] {
  if (u.evd < 0 || w.tick < u.evdUntil) return v;
  const z = strikeZone(w, w.units[u.evd], u); if (!z) return v; const m = w.rules.evade!.margin * 0.5;
  if (inZone(z, u.x, u.z, m) || !inZone(z, u.x + v[0] * DT, u.z + v[1] * DT, m)) return v;
  const [nx, nz] = zoneNormal(z, u.x, u.z), dot = v[0] * nx + v[1] * nz;
  const s: [number, number] = dot < 0 ? [v[0] - dot * nx, v[1] - dot * nz] : v;
  return inZone(z, u.x + s[0] * DT, u.z + s[1] * DT, m) ? [0, 0] : s;
}

/** combat.ts strike 가 타격 틱 끝에 부름: 이 공격자의 강공격을 피하던 기사마다 결과 이벤트(clear = 범위 밖이라 빗나감 · caught = 대시해도 맞음)를 내고 피하기를 끝낸다. */
export function evadeResult(w: World, a: Unit): void {
  for (const o of w.units) {
    if (o.evd !== a.id || o.evdHit !== w.tick) continue;
    w.events.push({ t: w.tick, type: 'evade', id: o.id, phase: o.evdC ? 'caught' : 'clear', src: a.id });
    o.evd = -1;
  }
}

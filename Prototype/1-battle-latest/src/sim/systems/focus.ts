// 집중 공격(제제 Round 10, 2026-10-13 밤 — 연구판 실험, rules.focus 스위치): «적 기사가 그로기면 가까운 아군 부관을 보내 빈틈을 치게 한다».
// 지휘관이 직접 처형하는 게 아니라 부관을 지휘하는 행동. 순간이동 없음(부관이 달려가 사거리에 들어오면 짧은 예비동작 뒤 1회 타격). 한 그로기에 한 번(focusLock).
// 순수·결정론: 후보 선정은 거리 제곱 → id 순. UI 도 같은 pickFocus 로 «지금 E 로 할 수 있는가»를 읽는다(시뮬 모듈을 읽기만).
import type { Unit, World } from '../types.ts';
import { secToTicks } from '../time.ts';
import { applyHit } from './combat.ts';
import { cancelDeputyApproach, cancelCast } from './tactics.ts';
import { breakUlt } from './enemyUlt.ts';

/** 집중 공격 후보 적: 살아 있는 그로기 적 기사(영웅·부관 역) 중 잠기지 않은 것 — 지휘관에게 가까운 순. */
export function focusTargets(w: World): Unit[] {
  const F = w.rules.focus; if (!F?.enabled) return [];
  const c = w.units[w.commanderId]; if (c.state === 'dead') return [];
  const out: [number, Unit][] = [];
  for (const u of w.units) if (u.team !== c.team && u.state !== 'dead' && u.groggy > 0 && (u.role === 'knight' || u.role === 'deputy') && w.tick >= u.focusLock) { const dx = u.x - c.x, dz = u.z - c.z; out.push([dx * dx + dz * dz, u]); }
  out.sort((a, b) => a[0] - b[0] || a[1].id - b[1].id); return out.map(o => o[1]);
}

/** 그 적을 맡을 아군 부관: 살아 있고 · 그로기·공중·경직·필살기 중이 아니고 · 사거리(range) 안 — 가장 가까운 것(거리 → id). 없으면 −1(부관 번호 d). */
export function pickDeputyFor(w: World, t: Unit): number {
  const F = w.rules.focus; if (!F) return -1;
  let best = -1, bd = F.range * F.range;
  for (let d = 0; d < w.deputyIds.length; d++) {
    const u = w.units[w.deputyIds[d]]; if (!u || u.state === 'dead' || u.groggy > 0 || u.airborne > 0 || u.stun > 0 || w.deputyCasts[d] || u.focus >= 0 || w.rules.unitTypes[u.type].caster || (u.cmd === 4 && w.rules.deputy.lead?.enabled)) continue;   // 위임 통솔 중인 부관(Round 17 C)은 강타에 안 뽑는다(위임은 명시적 명령으로만 풀림)   // 캐스터(소서리스)는 강타를 맡지 않는다(근접 타격이 없음)
    const dx = u.x - t.x, dz = u.z - t.z, d2 = dx * dx + dz * dz; if (d2 < bd || (d2 === bd && best >= 0 && u.id < w.units[w.deputyIds[best]].id)) { bd = d2; best = d; }
  }
  return best;
}

/** 지금 E 로 할 수 있는 집중 공격(대상 + 부관). 없으면 null. 전투 중(정지 아님)에만. */
export function pickFocus(w: World): { target: Unit; d: number } | null {
  if (w.tactic.phase !== 'none' || w.cine) return null;
  for (const t of focusTargets(w)) { const d = pickDeputyFor(w, t); if (d >= 0) return { target: t, d }; }
  return null;
}

/** 명령: 그 적에게 가장 가까운 부관을 공격 파견(cmd 2) + focus 표시. 적은 이 그로기 동안 잠김. */
export function issueFocus(w: World, target: number): boolean {
  const t = w.units[target]; if (!t) return false;
  if (!focusTargets(w).includes(t)) return false;
  const d = pickDeputyFor(w, t); if (d < 0) return false;
  const u = w.units[w.deputyIds[d]];
  if (u.appr >= 0) cancelDeputyApproach(w, d, 'replaced');
  if (w.deputyCasts[d] && w.tick < w.deputyCasts[d]!.chargeUntil) cancelCast(w, d, 'replaced');
  const F = w.rules.focus!; if (F.cinematic?.enabled) {   // 시네마틱(Round 16): 전장을 멈추고 부관이 도약해 착지 → 타격 → 여운. 착지 자리 = 적 앞(사거리 안), 끝나면 시뮬 좌표가 그 자리(화면이 그리로 날아감 — 순간이동 없음)
    const ut = w.rules.unitTypes[u.type], tt = w.rules.unitTypes[t.type]; let dx = u.x - t.x, dz = u.z - t.z, dl = Math.sqrt(dx * dx + dz * dz); if (dl < 1e-6) { dx = -t.facing; dz = 0; dl = 1; }
    const stop = ut.range + ut.radius + tt.radius - 0.05, lx = t.x + dx / dl * stop, lz = t.z + dz / dl * stop;
    if (u.lead >= 0) { u.lead = -1; u.leadT = 0; }
    u.focus = t.id; u.focusing = 0; u.target = t.id; t.focusLock = w.tick + t.groggy + secToTicks(F.cinematic.leapSec + F.cinematic.strikeSec + F.cinematic.afterSec, 0) + 1;
    w.cine = { d, id: u.id, target: t.id, phase: 0, ticks: 0, x0: u.x, z0: u.z, lx, lz };
    w.events.push({ t: w.tick, type: 'focus', d, id: u.id, target: t.id });
    return true;
  }
  if (u.lead >= 0) { u.lead = -1; u.leadT = 0; }   // 통솔 중이었으면 끝(orders.endLead 와 같은 뜻 — 이벤트는 focus 로 갈음)
  u.cmd = 2; u.cmdUnit = t.id; u.cmdSquad = -1; u.target = t.id; u.cmdX = t.x; u.cmdZ = t.z; u.focus = t.id; u.focusing = 0;
  t.focusLock = w.tick + t.groggy;   // 그로기가 끝날 때까지 다시 못 받음
  w.events.push({ t: w.tick, type: 'focus', d, id: u.id, target: t.id });
  return true;
}

/** 틱마다: 대상이 죽었거나 그로기가 끝났으면 집중 공격 취소(공격 파견은 기존 규칙대로 이어짐). */
export function tickFocus(w: World): void {
  if (!w.rules.focus?.enabled) return;
  for (const id of w.deputyIds) { const u = w.units[id]; if (u.focus < 0) continue; const t = w.units[u.focus]; if (!t || t.state === 'dead' || t.groggy === 0 || u.state === 'dead') { u.focus = -1; u.focusing = 0; } }
}

/** 집중 타격 예비동작 시작 조건(combat 이 부른다): focus 대상이 사거리 안·그로기 중이면 짧은 예비동작. */
export function focusWindupTicks(w: World): number { return secToTicks(w.rules.focus?.windupSec ?? 0.25, 1); }

/** 시네마틱 한 틱(전장은 멈춤): 도약(leapSec) → 착지(시뮬 좌표를 착지 자리로) → 타격(strikeSec 뒤, 피해·격파는 시뮬) → 여운(afterSec) → 끝. */
export function tickCine(w: World): void {
  const c = w.cine!, F = w.rules.focus!, C = F.cinematic!, u = w.units[c.id], t = w.units[c.target], ut = w.rules.unitTypes[u.type];
  c.ticks++;
  if (c.phase === 0) {
    if (c.ticks >= secToTicks(C.leapSec, 1)) { u.x = u.px = c.lx; u.z = u.pz = c.lz; u.facing = t.x >= u.x ? 1 : -1; u.aimX = t.x; u.aimZ = t.z; c.phase = 1; c.ticks = 0; w.events.push({ t: w.tick, type: 'cineLand', id: u.id, target: t.id }); }
    return;
  }
  if (c.phase === 1) {
    if (c.ticks >= secToTicks(C.strikeSec, 1)) {
      const dmg = ut.atk * F.dmgMul * (w.rules.combat.knightDmgMul ?? 1), hpBefore = t.hp;
      if (t.state !== 'dead') applyHit(w, u, t, dmg, ut.postureDmg * F.postureMul, F.knockback, 'basic', 0, 0, false, 'focus');
      w.events.push({ t: w.tick, type: 'focusHit', id: u.id, target: t.id, dmg, lethal: hpBefore > 0 && t.hp <= 0 });
      if (w.enemyUlts.length && t.state !== 'dead') breakUlt(w, t, u, 'focus');   // 강타(시네마틱) 적중 = 시전 차단(Round 21 C)
      u.hitTick = w.tick; u.hitStep = -1; c.phase = 2; c.ticks = 0;
    }
    return;
  }
  if (c.ticks >= secToTicks(C.afterSec, 0)) { w.cine = null; u.focus = -1; u.focusing = 0; u.atkCd = secToTicks(F.recoverSec, 0); w.events.push({ t: w.tick, type: 'cineEnd', id: u.id }); }
}

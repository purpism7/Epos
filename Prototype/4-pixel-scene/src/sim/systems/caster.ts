// 소서리스 기본 공격 — 비유도 파이어볼(Round 26, 제제 2026-10-16 PART C~G). 순수·결정론(격자 순회 + id 동점).
//   흐름: 사거리 안 표적이 있으면 제자리 캐스팅(castSec, 이동 없음) → 발사 직전 «지금 가장 가까운 적»을 다시 고르고(F-04) → 그 적을 반드시 포함하는 착탄점(F-02) → 비행(flightSec, 착탄점 고정·유도 없음) → 착탄 때 그 자리의 적만 범위 피해(아군 오사 없음·일반 방어 무시).
//   재충전(rechargeSec)은 발사 순간부터(시험 제안 — 비행 0.6초와 겹침): 다음 캐스팅 가능 = 발사 + 1.5초 = 캐스팅 시작 + 2.3초. rechargeFromLaunch 를 끄면 착탄 뒤부터.
//   캐스팅 방해(D-02 확정): 일반 피해는 유지 · 경직(stun)·공중(airborne)·그로기(groggy)가 «실제로 생기면» 취소(발사 없음) → **취소가 확정된 틱부터 재충전 1.5초를 새로 잰다**(제제 Round 27 «끊기고 다시 재야 한다»). 다음 캐스팅 = 재충전 끝 + 행동 가능(경직·공중·그로기 아님) 둘 다.
//   대상 소실(noTarget)도 같다(제제 Round 28 확정 «예»): 발사 못 한 채 끝난 그 틱부터 재충전 1.5초. 사망(dead)만 예외(재충전 의미 없음).
//   목표 선정(F 최종, 제제): 가장 가까운 적이 최우선 → 그 적을 폭발 범위에 포함하는 후보 중 예상 타격 수 최대 → 동점은 기준 적에 가까운 점 → 직전 착탄점에 가까운 점 → 생성 순서. 먼 큰 군집을 고르지 않는다.
//   비교용 모드(L-01, 데이터 caster.targetMode): nearest = 가장 가까운 적 자리만 · cluster = 전장 최대 군집(금지 행동 — 시험 비교 전용) · nearestCluster = 확정안(기본).
//   targetCluster(아레나 v0 — 검토 반영 2026-11-02): 기준 적 = 성향이 고른 표적(u.target — 살아 있고 사거리 안이면), 아니면 가장 가까운 적 → 그 뒤는 nearestCluster 와 같다.
//     볼트 판단파이프라인 3단계 «표적도 유틸리티 점수화 — 별도 하드코딩 규칙 금지». ⚠ 무쌍 F 규칙(가장 가까운 적 최우선)과 다름 — 무쌍 데이터는 그대로(제제 확인 대기).
import type { Projectile, Unit, World } from '../types.ts';
import type { Grid } from '../grid.ts';
import { secToTicks } from '../time.ts';
import { applyHit } from './combat.ts';
import { threatClose } from './secondary.ts';

export type ImpactMode = 'nearest' | 'cluster' | 'nearestCluster' | 'targetCluster';
export type Impact = { x: number; z: number; anchor: number; hits: number; candidates: number };

/** 사거리(중심 거리) 안 가장 가까운 살아 있는 적 — 동점은 id 작은 쪽. 없으면 −1. */
export function nearestFoe(w: World, u: Unit, range: number, grid: Grid): number {
  let best = -1, bd = range * range;
  grid.query(u.x, u.z, range, id => { const o = w.units[id]; if (o.team === u.team || o.state === 'dead') return; const dx = o.x - u.x, dz = o.z - u.z, d = dx * dx + dz * dz; if (d < bd || (d === bd && id < best)) { bd = d; best = id; } });
  return best;
}

/** 점 (x,z) 의 폭발 반경(중심 거리 ≤ radius) 안 살아 있는 적 수. */
export function countFoes(w: World, team: number, x: number, z: number, radius: number, grid: Grid): number {
  let n = 0; const r2 = radius * radius;
  grid.query(x, z, radius + 0.5, id => { const o = w.units[id]; if (o.team === team || o.state === 'dead') return; const dx = o.x - x, dz = o.z - z; if (dx * dx + dz * dz <= r2) n++; });
  return n;
}

/** 착탄점 고르기. prevX/prevZ = 직전 착탄점(동점 타이브레이크). 적이 없으면 null. */
export function pickImpact(w: World, u: Unit, grid: Grid, radius: number, range: number, mode: ImpactMode, prevX = u.aimX, prevZ = u.aimZ): Impact | null {
  let anchor = nearestFoe(w, u, range, grid);
  if (mode === 'targetCluster' && u.target >= 0) {
    const t = w.units[u.target], dx = t.x - u.x, dz = t.z - u.z;
    if (t.state !== 'dead' && t.team !== u.team && dx * dx + dz * dz <= range * range) anchor = t.id;
  }
  if (anchor < 0) return null;
  const A = w.units[anchor], r2 = radius * radius;
  if (mode === 'nearest') return { x: A.x, z: A.z, anchor, hits: countFoes(w, u.team, A.x, A.z, radius, grid), candidates: 1 };
  if (mode === 'cluster') {   // 비교 전용: 사거리 안 모든 적 자리를 중심 후보로, 타격 수 최대(동점 = 가까운 적 → id)
    let best: Impact | null = null, bd = Infinity, n = 0;
    grid.query(u.x, u.z, range, id => { const o = w.units[id]; if (o.team === u.team || o.state === 'dead') return; const dx = o.x - u.x, dz = o.z - u.z; if (dx * dx + dz * dz > range * range) return; n++;
      const h = countFoes(w, u.team, o.x, o.z, radius, grid), d = dx * dx + dz * dz;
      if (!best || h > best.hits || (h === best.hits && (d < bd || (d === bd && id < best.anchor)))) { best = { x: o.x, z: o.z, anchor: id, hits: h, candidates: 0 }; bd = d; } });
    if (best) (best as Impact).candidates = n; return best;
  }
  // nearestCluster(확정안): 후보 = 기준 적 자리 · 기준 적 둘레 2r 안 다른 적과의 중점 · 기준 적 둘레 r 안 다른 적 자리 — 전부 기준 적을 반경 안에 둔다. 후보 ≤ 24(id 순)
  const others: Unit[] = [];
  grid.query(A.x, A.z, radius * 2 + 0.5, id => { if (id === anchor) return; const o = w.units[id]; if (o.team === u.team || o.state === 'dead') return; const dx = o.x - A.x, dz = o.z - A.z; if (dx * dx + dz * dz <= 4 * r2) others.push(o); });
  others.sort((a, b) => a.id - b.id); if (others.length > 24) others.length = 24;
  const cands: [number, number][] = [[A.x, A.z]];
  for (const o of others) { cands.push([(A.x + o.x) / 2, (A.z + o.z) / 2]); const dx = o.x - A.x, dz = o.z - A.z; if (dx * dx + dz * dz <= r2) cands.push([o.x, o.z]); }
  let best: Impact | null = null, bAnchorD = Infinity, bPrevD = Infinity;
  for (const [cx, cz] of cands) {
    const ax = cx - A.x, az = cz - A.z; if (ax * ax + az * az > r2 + 1e-9) continue;   // 기준 적이 범위 밖인 후보는 버린다(F-03 금지 사항)
    const h = countFoes(w, u.team, cx, cz, radius, grid), dA = ax * ax + az * az, px = cx - prevX, pz = cz - prevZ, dP = px * px + pz * pz;
    if (!best || h > best.hits || (h === best.hits && (dA < bAnchorD - 1e-9 || (Math.abs(dA - bAnchorD) <= 1e-9 && dP < bPrevD - 1e-9)))) { best = { x: cx, z: cz, anchor, hits: h, candidates: cands.length }; bAnchorD = dA; bPrevD = dP; }
  }
  return best;
}

function cancelCast(w: World, u: Unit, reason: 'interrupted' | 'noTarget' | 'dead', rechargeTicks = 0): void {
  u.cast = 0; u.castTarget = -1; if (reason === 'interrupted' || reason === 'noTarget') u.atkCd = rechargeTicks;   // 강제 방해·대상 소실: 이 틱부터 재충전(캐스팅 시작 때 잡아 둔 시계를 덮어씀 — 이중 계산 없음·0 초기화 없음). 사망은 그대로
  w.events.push({ t: w.tick, type: 'castCancel', id: u.id, reason });
}

/** 캐스터 한 틱(combat.resolveCombat 이 캐스터 유닛마다 부른다 — 일반 공격 길 대신). */
export function tickCaster(w: World, u: Unit, grid: Grid): void {
  const ut = w.rules.unitTypes[u.type], C = ut.caster!;
  if (u.state === 'dead') { if (u.cast > 0) cancelCast(w, u, 'dead'); return; }
  if (u.cast > 0) {
    if (u.groggy > 0 || u.stun > 0 || u.airborne > 0) { cancelCast(w, u, 'interrupted', secToTicks(C.rechargeSec, 1)); return; }   // 방해 상태가 실제로 생겼을 때만(일반 피해는 유지) → 취소 틱부터 재충전 1.5초(Round 27)
    u.cast--; if (u.cast > 0) return;
    // 발사 직전 재평가(F-04): 지금 사거리 안 가장 가까운 적이 기준. 없으면 발사 없음
    const imp = pickImpact(w, u, grid, C.radius, C.range, C.targetMode ?? 'nearestCluster');
    u.castTarget = -1;
    if (!imp) { cancelCast(w, u, 'noTarget', secToTicks(C.rechargeSec, 1)); return; }   // 대상 소실(Round 28): 이 틱부터 재충전
    const flight = secToTicks(C.flightSec, 1);
    const p: Projectile = { id: w.projectileSeq++, src: u.id, team: u.team, dst: imp.anchor, x0: u.x, z0: u.z, tx: imp.x, tz: imp.z, lob: true, launchTick: w.tick, arriveTick: w.tick + flight, dmg: C.dmg, posture: C.postureDmg, knock: C.knockback, hitRadius: C.radius, area: C.radius, kind: 'fireball' };
    w.projectiles.push(p);
    u.aimX = imp.x; u.aimZ = imp.z; u.facing = imp.x >= u.x ? 1 : -1;
    if (C.rechargeFromLaunch === false) u.atkCd = flight + secToTicks(C.rechargeSec, 1);   // 착탄 뒤부터 재충전(옵션)
    w.events.push({ t: w.tick, type: 'fireball', id: p.id, src: u.id, anchor: imp.anchor, tx: imp.x, tz: imp.z, arrive: p.arriveTick, radius: C.radius, expected: imp.hits });
    return;
  }
  if (u.groggy > 0 || u.stun > 0 || u.airborne > 0 || u.dodge > 0 || u.atkCd > 0 || u.kite > 0) return;   // kite(Round 27): 물러나는 동안엔 캐스팅을 시작하지 않는다(이동이 끝난 뒤 다음 캐스팅)
  if (u.role === 'deputy' && w.cine && w.cine.id === u.id) return;
  const t = u.target >= 0 ? w.units[u.target] : null; if (!t || t.state === 'dead') return;
  const dx = t.x - u.x, dz = t.z - u.z; if (dx * dx + dz * dz > C.range * C.range) return;   // 사거리(중심 거리) 안에서만 — 밖이면 movement 가 다가간다
  if (threatClose(w, u, grid)) return;   // 적이 너무 가까우면(후퇴 감지 거리) 새 파이어볼 대신 보조 공격·후퇴(Round 28) — 진행 중인 캐스팅은 위에서 그대로 끝낸다
  const cast = secToTicks(C.castSec, 1);
  u.cast = cast; u.castTarget = t.id; u.aimX = t.x; u.aimZ = t.z; u.facing = t.x >= u.x ? 1 : -1;
  u.atkCd = cast + (C.rechargeFromLaunch === false ? 0 : secToTicks(C.rechargeSec, 1));   // 재충전은 발사 순간부터(기본): 캐스팅 끝 + 1.5초
  w.events.push({ t: w.tick, type: 'castStart', id: u.id, target: t.id, ticks: cast });
}

/** 파이어볼 착탄(combat.landProjectiles 가 area 투사체에 부른다): 착탄점 중심 거리 ≤ 반경의 «적»만 — 아군 오사 없음 · 일반 방어 무시(pierceGuard) · 같은 탄은 한 적에게 한 번. */
export function landFireball(w: World, grid: Grid, p: Projectile): void {
  const src = w.units[p.src]; let hits = 0; const r2 = p.area! * p.area!;
  const ids: number[] = []; grid.query(p.tx, p.tz, p.area! + 0.5, id => { const o = w.units[id]; if (o.team === p.team || o.state === 'dead') return; const dx = o.x - p.tx, dz = o.z - p.tz; if (dx * dx + dz * dz <= r2) ids.push(id); });
  ids.sort((a, b) => a - b);
  const maxT = w.rules.unitTypes[src.type].caster?.maxTargets;   // 소범위 타격(Round 10 소서리스 병사): 착탄점에 가까운 순(같으면 id) N 명만 — 기사 파이어볼(없음)은 전원
  if (maxT !== undefined && ids.length > maxT) { const d2 = (id: number) => { const o = w.units[id]; return (o.x - p.tx) * (o.x - p.tx) + (o.z - p.tz) * (o.z - p.tz); }; ids.sort((a, b) => d2(a) - d2(b) || a - b); ids.length = maxT; }
  for (const id of ids) { applyHit(w, { ...src, x: p.tx, z: p.tz }, w.units[id], p.dmg, p.posture, p.knock, 'basic', 0, 0, true, 'fireball'); hits++; }
  w.events.push({ t: w.tick, type: 'fireballLand', id: p.id, src: p.src, x: p.tx, z: p.tz, hits });
}

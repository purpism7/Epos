// 판단력의 첫 판 — 필살기 예고 영역에서 비켜섬(2026-11-28 · rules.threat 이 있을 때만 · 없으면 아무것도 안 함 = 옛 판 · 해시 불변).
// 정본(읽기만): Epos/Docs/20_시스템/역할-기대-행동-위협-점수-한장.md 3-1 ② 눈에 띔 · ③ 셈에 넣는 문턱(sal + 0.5 ≥ 2 × (1 − 판단력/20)) · ⑤ 피할 수 있나 ·
//   ⑥ ① 영역 안이면 «영역 밖 가장 가까운 자리»(방향 후보 순서 고정: 바깥쪽 → 왼 90° → 오른 90° → 왼 45° → 오른 45°) · ⑦ 판단 차례마다 · 이미 비켜서기로 한 위협은 끝날 때까지 다시 묻지 않음. 이름 = 3-4.
// 넣지 않은 것(다음 판): ① 손실 · ④ 여럿이면 · ⑥ 의 «역할 가치 − 위협 점수» 저울 · ⑥ ② 사격 자리 후보 값 · 예고 강공격 · 화살 · 무력화.
// 비켜섬은 물러섬이 아니다: 영역 안이면 비켜설 자리로 달리고(새 공격을 시작하지 않음) · 영역 밖이면 하던 일(성향 판단의 걸음 그대로) — 다만 다시 영역 안으로 걸어 들어가지는 않음 · 위협이 끝나면 곧 옛 걸음.
// 그로기 · 경직 · 공중 · 자기 필살기 시전 · 예비동작 중에는 걸음이 이미 0(movement.ts desiredVelocity 앞부분) — 못 움직이는 그대로.
import type { EnemyUlt, Unit, World } from '../types.ts';
import type { ThreatRule } from '../rules.ts';
import { DT, ticksToSec, secToTicks } from '../time.ts';
import { canEscape, threatCounted, threatSalience } from '../mental.ts';
import { dashEnd } from './dash.ts';

/** 영역: 원(범위 착탄 — 중심 거리 ≤ r · combat.ts areaStrike 와 같은 판정) · 띠(관통 돌진 — 출발점 → 종점 선분 둘레 half + 종점 둘레 endR · 둘 다 내 반경을 이미 더함 — dash.ts pathTargets 와 같은 판정). */
export type Zone = { kind: 'circle'; x: number; z: number; r: number } | { kind: 'band'; x0: number; z0: number; x1: number; z1: number; half: number; endR: number }
  | { kind: 'cone'; x: number; z: number; dx: number; dz: number; reach: number; cos: number; core: number };   // cone = 예고 강공격의 부채꼴(대시 피하기 2026-11-30 — evade.ts · combat.ts strike 의 cone 과 같은 판정: 중심 거리 ≤ reach 이고 (몸에 붙음 core 안 이거나 방향 안))
export type Threat = { kind: 'ult'; src: number; start: number; zone: Zone; etaSec: number; aimedAtMe: boolean; concrete: boolean };

export function threatRule(w: World, u: Unit): ThreatRule | null {
  const T = w.rules.threat; if (!T?.on || u.disp < 0) return null;
  if (T.teams && !T.teams.includes(u.team)) return null;
  if (w.pilot && w.pilot.id === u.id) return null;   // ⚑ 조작 기사는 손이 정한다(조작 판엔 이 규칙이 없다 — 만일을 위해)
  return T;
}

function segDist(px: number, pz: number, x0: number, z0: number, x1: number, z1: number): number {
  const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz; let t = l2 > 1e-12 ? ((px - x0) * dx + (pz - z0) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = x0 + dx * t - px, ez = z0 + dz * t - pz; return Math.sqrt(ex * ex + ez * ez);
}
/** 영역 안인가(m = 바깥으로 더 잡는 여유). */
export function inZone(z: Zone, px: number, pz: number, m: number): boolean {
  if (z.kind === 'cone') {   // 여유 m: 거리 + m · 방향 = 꼭짓점을 뒤로 m / sin 만큼 물린 부채꼴(가장자리가 m 만큼 바깥으로)
    const ox = px - z.x, oz = pz - z.z, d2 = ox * ox + oz * oz, R = z.reach + m; if (d2 >= R * R) return false;
    const d = Math.sqrt(d2); if (d <= z.core + m) return true;
    const sn = Math.sqrt(1 - z.cos * z.cos), back = sn > 1e-6 ? m / sn : 0, bx = ox + z.dx * back, bz = oz + z.dz * back, bd = Math.sqrt(bx * bx + bz * bz);
    return bx * z.dx + bz * z.dz >= z.cos * bd;
  }
  if (z.kind === 'circle') { const dx = px - z.x, dz = pz - z.z, R = z.r + m; return dx * dx + dz * dz < R * R; }
  if (segDist(px, pz, z.x0, z.z0, z.x1, z.z1) < z.half + m) return true;
  const dx = px - z.x1, dz = pz - z.z1, R = z.endR + m; return z.endR > 0 && dx * dx + dz * dz < R * R;
}
/** (px,pz) 에서 방향 (dx,dz)(단위)로 곧게 나가 영역(+m) 밖에 처음 닿는 거리 — 원은 바로 셈 · 띠는 0.05 걸음 + 20번 반 가르기(난수 없음 · 늘 같은 값). 이미 밖이면 0 · 10 안에 못 나가면 Infinity. */
export function exitDist(z: Zone, px: number, pz: number, dx: number, dz: number, m: number): number {
  if (!inZone(z, px, pz, m)) return 0;
  if (z.kind === 'circle') { const ox = px - z.x, oz = pz - z.z, R = z.r + m, b = ox * dx + oz * dz, c = ox * ox + oz * oz - R * R; return -b + Math.sqrt(b * b - c); }
  const STEP = 0.05; let t = STEP;
  while (t <= 10 && inZone(z, px + dx * t, pz + dz * t, m)) t += STEP;
  if (t > 10) return Infinity;
  let lo = t - STEP, hi = t; for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (inZone(z, px + dx * mid, pz + dz * mid, m)) lo = mid; else hi = mid; }
  return hi;
}
/** ⑥ ① 영역 밖 가장 가까운 자리(3-4 escapeSpot): 방향 후보 = 바깥쪽 → 왼 90° → 오른 90° → 왼 45° → 오른 45°(이 순서 고정) · 자리가 경기장 안(가장자리 여유 edge)인 후보 가운데 거리가 가장 짧은 것 · 같으면 앞 순서.
 *  바깥쪽 = 원은 중심 → 나(한가운데면 내 진영 쪽: 팀 0 = −x · 팀 1 = +x) · 띠는 길에 수직으로 내가 선 쪽(길 위면 왼쪽). 갈 곳이 없으면 null. */
export function escapeSpot(z: Zone, px: number, pz: number, team: number, m: number, halfW: number, halfD: number): { x: number; z: number; dist: number } | null {
  let ax: number, az: number;
  if (z.kind === 'circle' || z.kind === 'cone') { const ox = px - z.x, oz = pz - z.z, d = Math.sqrt(ox * ox + oz * oz); if (d > 1e-6) { ax = ox / d; az = oz / d; } else { ax = team === 0 ? -1 : 1; az = 0; } }
  else {
    const lx = z.x1 - z.x0, lz = z.z1 - z.z0, l = Math.sqrt(lx * lx + lz * lz);
    if (l > 1e-6) { const nx = -lz / l, nz = lx / l, side = (px - z.x0) * nx + (pz - z.z0) * nz, s = side >= 0 ? 1 : -1; ax = nx * s; az = nz * s; }
    else { const ox = px - z.x1, oz = pz - z.z1, d = Math.sqrt(ox * ox + oz * oz); if (d > 1e-6) { ax = ox / d; az = oz / d; } else { ax = team === 0 ? -1 : 1; az = 0; } }
  }
  const H = 0.7071067811865476;
  const dirs: [number, number][] = [[ax, az], [-az, ax], [az, -ax], [(ax - az) * H, (az + ax) * H], [(ax + az) * H, (az - ax) * H]];
  let best: { x: number; z: number; dist: number } | null = null;
  for (const [dx, dz] of dirs) {
    const t = exitDist(z, px, pz, dx, dz, m); if (!(t < Infinity)) continue;
    const x = px + dx * t, zz = pz + dz * t; if (Math.abs(x) > halfW || Math.abs(zz) > halfD) continue;
    if (!best || t < best.dist) best = { x, z: zz, dist: t };
  }
  return best;
}

/** 상대 필살기 예고 하나의 영역(u 가 맞는 영역 — 띠는 u 의 반경을 더함). 범위 착탄 · 관통 돌진이 아닌 것은 null. */
function ultZone(w: World, e: EnemyUlt, u: Unit): Zone | null {
  const o = w.units[e.id], def = w.rules.deputy.skills[e.skill], eff = def.effect ?? 'areaDamage';
  if (eff === 'areaDamage') return { kind: 'circle', x: e.x, z: e.z, r: def.radius };
  if (eff !== 'pathStrike') return null;
  const end = dashEnd(w, o, def, e.x, e.z), ur = w.rules.unitTypes[u.type].radius;   // 종점 = 발동 때와 같은 셈(시전자는 예고 동안 제자리)
  return { kind: 'band', x0: o.x, z0: o.z, x1: end ? end.x : e.x, z1: end ? end.z : e.z, half: def.radius + ur, endR: (def.endRadius ?? 0) + ur };
}
/** 3-4 threatsOf(이번 판 kinds 'ult' 만): u 의 상대 팀 필살기 예고 — 영역 · 남은 시간(발동 틱까지 · 돌진의 달리는 시간은 안 더함 ⚑) · 나를 노렸나 · 구체화됐나. 예고 목록 순서(고정). */
export function threatsOf(w: World, u: Unit, T: ThreatRule): Threat[] {
  const out: Threat[] = []; if (!T.kinds.includes('ult') || !w.enemyUlts.length) return out;
  const cs = secToTicks(T.concreteSec, 0);
  for (const e of w.enemyUlts) {
    const o = w.units[e.id]; if (o.team === u.team || o.state === 'dead') continue;
    const zone = ultZone(w, e, u); if (!zone) continue;
    const left = e.goTick - w.tick;
    out.push({ kind: 'ult', src: e.id, start: e.startTick, zone, etaSec: ticksToSec(left > 0 ? left : 0), aimedAtMe: e.tg === u.id, concrete: left <= cs });
  }
  return out;
}
/** 비켜서기로 한 위협이 아직 살아 있나(같은 시전자 · 같은 시작 틱의 예고). */
function liveThreat(w: World, u: Unit): EnemyUlt | null {
  for (const e of w.enemyUlts) if (e.id === u.thr && e.startTick === u.thrT) return e;
  return null;
}
/** 비켜설 때의 빠르기 = 달리기(⚑ 기준 한 장 «내 빠르기» — 급한 걸음이라 달림 · 버프 · 걸음 배율 규칙 없음 = 종류 빠르기). movement.ts runSpeed 와 같은 식. */
export function escapeSpeed(w: World, u: Unit): number { const M = w.rules.combat.move, s = w.rules.unitTypes[u.type].speed; return M ? s * M.walkMul * M.runMul : s; }

/** 틱마다(성향 판단 고리 맨 앞): 비켜서기로 한 위협이 끝났으면(발동 · 차단 · 취소) 지운다 → 곧 하던 일로. */
export function threatEnd(w: World, u: Unit): void { if (u.thr >= 0 && !liveThreat(w, u)) u.thr = -1; }

/** ⑦ 판단 차례마다(disposition.ts tickDisposition 이 decide 뒤에 부름): 이미 비켜서는 중이면 다시 묻지 않음 · 아니면 예고마다 ② → ③ → 영역 안인가 → ⑥ ① 자리 → ⑤ 피할 수 있나 → 비켜섬(첫 하나 · 이번 판엔 상대 팀 예고가 늘 하나뿐 — 팀마다 동시 시전 하나). */
export function tickThreat(w: World, u: Unit): void {
  const T = threatRule(w, u); if (!T || u.thr >= 0) return;
  const B = w.rules.battle, edge = w.rules.arena?.move.edgeMargin ?? 0.5;
  for (const t of threatsOf(w, u, T)) {
    if (!threatCounted(threatSalience(t.aimedAtMe, t.concrete, T), u.judg)) continue;
    if (!inZone(t.zone, u.x, u.z, T.margin)) continue;
    const sp = escapeSpot(t.zone, u.x, u.z, u.team, T.margin, B.halfW - edge, B.halfD - edge); if (!sp) continue;
    if (!canEscape(t.etaSec, T.react, sp.dist, escapeSpeed(w, u))) continue;
    u.thr = t.src; u.thrT = t.start; u.thrX = sp.x; u.thrZ = sp.z;
    return;
  }
}

/** 비켜서는 중의 영역(살아 있는 위협 · 아니면 null). */
function dodgeZone(w: World, u: Unit): Zone | null {
  if (u.thr < 0) return null; const e = liveThreat(w, u); return e ? ultZone(w, e, u) : null;
}
/** 지금 영역 안이라 비켜설 자리로 가는 중인가(여유 = margin 의 절반 — 자리는 margin 바깥에 있어 닿기 전에 «밖»이 된다). combat.ts 가 새 공격을 시작하지 않는 데 쓴다. */
export function dodgingIn(w: World, u: Unit): boolean {
  const z = dodgeZone(w, u); return !!z && inZone(z, u.x, u.z, w.rules.threat!.margin * 0.5);
}
/** 걸음(movement.ts): 비켜서는 중이면 — 영역 안 = 비켜설 자리로 달림(돌려줌) · 영역 밖 = null(하던 일의 걸음 그대로 · 아래 threatKeepOut 이 다시 들어가지 않게 막음). */
export function threatGoal(w: World, u: Unit): [number, number] | null {
  return dodgingIn(w, u) ? [u.thrX, u.thrZ] : null;
}
/** 영역 바깥쪽 방향(단위) — 원 = 중심 → 나 · 띠 = 경계에 더 가까운 쪽(길의 가장 가까운 점 → 나 / 종점 → 나). */
export function zoneNormal(z: Zone, px: number, pz: number): [number, number] {
  let ox: number, oz: number;
  if (z.kind === 'circle' || z.kind === 'cone') { ox = px - z.x; oz = pz - z.z; }
  else {
    const dx = z.x1 - z.x0, dz = z.z1 - z.z0, l2 = dx * dx + dz * dz; let t = l2 > 1e-12 ? ((px - z.x0) * dx + (pz - z.z0) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const sx = px - (z.x0 + dx * t), sz = pz - (z.z0 + dz * t), ex = px - z.x1, ez = pz - z.z1;
    const slackS = Math.sqrt(sx * sx + sz * sz) - z.half, slackE = z.endR > 0 ? Math.sqrt(ex * ex + ez * ez) - z.endR : Infinity;
    if (slackE < slackS) { ox = ex; oz = ez; } else { ox = sx; oz = sz; }
  }
  const d = Math.sqrt(ox * ox + oz * oz); return d > 1e-9 ? [ox / d, oz / d] : [0, 0];
}
/** 영역 밖에 있는 비켜선 기사의 걸음이 다음 틱에 영역 안(margin 절반)으로 들어가면: 경계를 따라 미끄러지는 몫(안쪽 성분을 뺀 걸음)만 남기고, 그것도 들어가면 멈춘다(넉백 · 밀림은 그대로).
 *  ⚑ 미끄러짐 = 하던 걸음을 영역 테두리를 따라 이어 감(서서 기다리지 않게 — 표적이 영역 안이면 테두리의 가장 가까운 곳까지 돌아가 선다). */
export function threatKeepOut(w: World, u: Unit, v: [number, number]): [number, number] {
  const z = dodgeZone(w, u); if (!z) return v; const m = w.rules.threat!.margin * 0.5;
  if (inZone(z, u.x, u.z, m) || !inZone(z, u.x + v[0] * DT, u.z + v[1] * DT, m)) return v;
  const [nx, nz] = zoneNormal(z, u.x, u.z), dot = v[0] * nx + v[1] * nz;
  const s: [number, number] = dot < 0 ? [v[0] - dot * nx, v[1] - dot * nz] : v;
  return inZone(z, u.x + s[0] * DT, u.z + s[1] * DT, m) ? [0, 0] : s;
}

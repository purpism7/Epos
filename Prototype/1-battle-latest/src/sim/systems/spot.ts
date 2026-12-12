// 궁수의 사격 자리 옮김(정신 능력치 둘째 판 2026-11-28 — 명세 «정신-능력치-걸-자리-명세-한장» 2′절 · 이번 판은 spotMove 하나만 · 전부 ⚑).
// 무엇: 판단(3단계)이 표적을 정한 뒤, 그 표적으로 가는 걸음 «다가가기»가 멈춰 설 자리를 «표적과의 거리는 그대로 둔 채» 옆 offs(0.75 · 1.5 · 2.25) 후보 가운데서 고른다.
//   새 행동이 아니다 — 걷는 규칙 · 쏘는 규칙(선 위에 아군 = 높이 쏨)은 그대로이고 멈출 점만 바뀐다.
// 값 V = 곧게 쏘나(lane) + 대담성이 낮을수록 «아군 뒤에 가려짐»(cover)을 좋아함 − 옮길 거리 · 옮기나 = 이득 > 활동력 문턱(sim/mental.ts spotValue · spotMove).
// 이번 판에 고정한 것: 시야(후보 전부를 봄) · 지능(쏘는 규칙과 같은 폭으로 정확히 봄) · 포지션 숙련(lane 무게 그대로) · 판단력(고친 뒤 2발 — spotSettle(20)) = 모두 20.
// 지키는 것: 거리 두기(kite) 중 · 장전 중에는 고르지 않는다 · 한 판단 차례에 한 번만(disposition.ts 가 decide 바로 뒤에 부름) · 난수 없음 · 순회 = id 순 · 팀 1 은 옆 후보 순서를 거울로(kite.ts 와 같은 까닭).
// 옮기는 동안(자리에 닿기 전)에는 새 화살을 시작하지 않는다(combat.ts) — 옮김의 값(그만큼 못 쏨)이 화면과 숫자에 드러나게. 닿지 못하면 walkSec 뒤 버린다(제자리에서 쏨).
// rules.spot 이 없으면 아무것도 하지 않는다(옛 판 · 해시 불변).
// 셋째 판 차례 ①(2026-11-28 · rules.spot3 — rules.spot 과 함께 있을 때만): 값에 안전(가장 가까운 적 근접과의 거리) · 진형(우리 근접 가운데보다 뒤) 항 + 후보에 뒤 칸(표적에서 멀어지는 쪽 · 사거리 안에 남는 것만).
//   옮길지의 문턱 · 다시 고르는 때(고친 뒤 2발)는 둘째 판 그대로 · 내다봄 0 · 시야 · 지능 · 포지션 숙련 · 판단력 = 20. spot3 이 없으면 둘째 판과 한 틱도 다르지 않다(새 상태 없음).
// 셋째 판 차례 ②(2026-11-28 · spot3 의 gate3 · refreshMin · refreshMax · urgentCdSec 넷이 다 있을 때만): 활동력 = «다시 고르는 간격»(spotRefresh) · 옮길지 = 고정 문턱 gate3(spotMove3) ·
//   급하면(지금 자리의 가장 가까운 적 근접 ≤ 위험 거리 · urgentCdSec 마다 한 번) 간격을 기다리지 않음(spotUrgent). 둘째 판의 활동력 문턱(spotMove)과 고친 뒤 2발(spotSettle)은 이때 쓰지 않는다.
//   다시 고르지 않는 판단 차례에는 아무것도 바꾸지 않는다 · 거리 두기 중 · 장전 중 · 걸어가는 중에는 그대로 고르지 않는다(⚑ — 거리 두기 합치기는 다음 차례 ④).
// 셋째 판 차례 ③(2026-11-28 · spot3 의 lookSec · eyeMin · eyeNear 셋이 다 있을 때만): 지금 자리(P)는 정확히 읽고, 옮겨 갈 후보만 —
//   지능 = 선 검사 폭을 좁게(eyeWidth — 곁의 아군을 못 봄) · 적 근접을 멀게(eyeFar) 읽음 · 판단력 = 나를 표적으로 잡은 적 근접을 빠르기 × lookSec × 판단력/20 만큼 당겨 셈(lookPull — 오래 갈 자리).
//   «가 보니 나쁨 → 또 옮김»은 규칙이 아니라 «지금 자리는 정확히 읽음»에서 저절로 나온다. 시야 · 포지션 숙련은 20 그대로.
import type { Grid } from '../grid.ts';
import type { SpotRule } from '../rules.ts';
import type { Unit, World } from '../types.ts';
import { secToTicks } from '../time.ts';
import { MODE_ENGAGE, MODE_RETREAT } from '../arena.ts';
import { eyeFar, eyeOf, eyeWidth, lookPull, refreshOf, spotMove, spotMove3, spotRefresh, spotSafe, spotSettle, spotTeam, spotUrgent, spotValue, spotValue3 } from '../mental.ts';
import { arenaKiteDist } from './disposition.ts';

/** 쏘는 선((sx,sz) → (tx,tz)) 위, 양 끝을 뺀 구간에 같은 편(self 빼고)이 있나 — 쏘는 규칙(combat.ts allyInLine)과 같은 검사(그쪽이 이 함수를 부른다). */
export function laneBlocked(w: World, grid: Grid, self: number, team: number, sx: number, sz: number, tx: number, tz: number, width: number): boolean {
  const dx = tx - sx, dz = tz - sz, len2 = dx * dx + dz * dz; if (len2 < 1e-6) return false;
  const len = Math.sqrt(len2); let blocked = false;
  const steps = Math.max(1, Math.ceil(len));
  for (let i = 1; i <= steps && !blocked; i++) {
    const s = i / (steps + 1), px = sx + dx * s, pz = sz + dz * s;
    grid.query(px, pz, width + 0.6, id => {
      if (blocked || id === self) return; const o = w.units[id]; if (o.team !== team || o.state === 'dead') return;
      const along = ((o.x - sx) * dx + (o.z - sz) * dz) / len2; if (along < 0.08 || along > 0.92) return;
      const cx = sx + dx * along - o.x, cz = sz + dz * along - o.z;
      if (cx * cx + cz * cz <= (width + w.rules.unitTypes[o.type].radius) * (width + w.rules.unitTypes[o.type].radius)) blocked = true;
    });
  }
  return blocked;
}

/** 다가가기가 멈추는 거리(movement.ts chase 와 같은 값 — 사거리 + 두 반지름 + engageSlack). */
function stopReach(w: World, u: Unit, t: Unit): number {
  const ut = w.rules.unitTypes[u.type];
  return ut.range + ut.radius + w.rules.unitTypes[t.type].radius + (w.rules.combat.engageSlack ?? -0.05);
}

/** 정해 둔 자리가 아직 쓸 만한가: 표적이 그대로 살아 있고 · 그 자리에서 표적이 아직 사거리 안. */
function spotAlive(w: World, u: Unit, S: SpotRule): boolean {
  if (!u.spotOn || u.target !== u.spotT || u.target < 0) return false;
  const t = w.units[u.target]; if (t.state === 'dead') return false;
  const r = stopReach(w, u, t) + S.arrive, dx = t.x - u.spotX, dz = t.z - u.spotZ; return dx * dx + dz * dz <= r * r;
}
const arrived = (u: Unit, S: SpotRule) => (u.spotX - u.x) * (u.spotX - u.x) + (u.spotZ - u.z) * (u.spotZ - u.z) <= S.arrive * S.arrive;

/** 지금 설 사격 자리(없으면 null — 옛 걸음): 자리가 쓸 만하고 · 이미 닿았거나 걸어갈 시간(walkSec)이 남았을 때.
 *  movement.ts(그리로 걸음)와 combat.ts(닿기 전엔 새 화살을 시작하지 않음)가 같은 판정을 읽는다 — 둘이 어긋나면 «서서 못 쏘는» 궁수가 생긴다. */
export function spotGoal(w: World, u: Unit): [number, number] | null {
  const S = w.rules.spot; if (!S || !spotAlive(w, u, S) || (w.tick >= u.spotUntil && !arrived(u, S))) return null;
  return [u.spotX, u.spotZ];
}
/** 자리로 가는 중인가(자리가 살아 있고 아직 닿기 전). */
export function spotWalking(w: World, u: Unit): boolean { return !!spotGoal(w, u) && !arrived(u, w.rules.spot!); }

function clearSpot(u: Unit): void { u.spotOn = 0; u.spotT = -1; u.spotShots = 0; u.spotUntil = 0; }

/** 한 궁수의 사격 자리 고르기(판단 차례마다 decide 바로 뒤 · rules.spot 있을 때만). */
export function chooseSpot(w: World, grid: Grid, u: Unit): void {
  const S = w.rules.spot!, ut = w.rules.unitTypes[u.type], pr = ut.projectile; if (!pr) return;
  const t = u.mode === MODE_ENGAGE && u.target >= 0 ? w.units[u.target] : null;
  if (!t || t.state === 'dead') { if (u.spotOn) clearSpot(u); return; }
  if (u.spotOn && !spotGoal(w, u)) clearSpot(u);                 // 표적이 바뀜 · 사거리 밖으로 감 · 걸어가다 시간이 다 됨 → 버리고 새로 고름
  if (u.kite > 0 || u.atkWind > 0) return;                       // 거리 두기 · 장전 중에는 고르지 않는다(명세 2′)
  if (u.spotOn && spotWalking(w, u)) return;                     // 가는 중
  const R3 = refreshOf(w.rules.spot3);
  if (R3) {                                                      // 셋째 판 ②: 급하면 지금 · 아니면 간격이 지났을 때만 다시 고름(활동력)
    const urgent = spotUrgent(nearMelee(w, u, u.x, u.z), dangerDist(w, u), w.tick, u.spotUrgAt);
    if (!urgent && w.tick < u.spotNext) return;
    u.spotNext = w.tick + secToTicks(spotRefresh(u.act, R3), 1);  // 급한 다시 고름도 «다시 고름» — 간격을 거기서 다시 잰다(⚑)
    if (urgent) u.spotUrgAt = w.tick + secToTicks(R3.urgentCdSec, 1);
  } else if (u.spotOn && u.spotShots < spotSettle(S)) return;    // 고친 뒤 버팀(판단력 20 = 2발 — 둘째 판 · 셋째 판 ①)
  const pick = bestSpot(w, grid, u, t, S, pr.blockWidth);
  if (pick && (R3 ? spotMove3(pick.v, pick.here, R3) : spotMove(pick.v, pick.here, u.act, S))) {
    u.spotOn = 1; u.spotX = pick.x; u.spotZ = pick.z; u.spotT = t.id; u.spotShots = 0;
    u.spotUntil = w.tick + secToTicks(S.walkSec, 1);
  } else if (u.spotOn) clearSpot(u);
}

/** 후보와 값(순수 읽기 — 세계를 바꾸지 않음): 기준점 P = 다가가기가 멈출 자리(지금 사거리 안이면 지금 자리) · 후보 = P 에서 표적 선에 수직으로 ±off 옮긴 뒤 표적과의 거리를 P 와 같게 다시 맞춘 자리.
 *  버리는 후보: 경기장 가장자리 margin 안 · 다른 유닛(산 것)과 반지름 합 + gap 안. 가장 좋은 후보(V 최대 · 동점이면 앞의 것) — 지금 자리보다 나은 후보가 없으면 null. */
export function bestSpot(w: World, grid: Grid, u: Unit, t: Unit, S: SpotRule, width: number): { x: number; z: number; v: number; here: number; off: number } | null {
  const B = w.rules.battle, ut = w.rules.unitTypes[u.type], S3 = w.rules.spot3;
  const dx = u.x - t.x, dz = u.z - t.z, d = Math.sqrt(dx * dx + dz * dz); if (d < 1e-6) return null;
  const reach = stopReach(w, u, t), rr = Math.min(d, reach), nx = dx / d, nz = dz / d, px = t.x + nx * rr, pz = t.z + nz * rr;
  const ref = S3 ? teamRef(w, u) : null, dir = u.team === 0 ? 1 : -1, E = eyeOf(S3);
  const kd = S3 ? arenaKiteDist(w, u) : null, K = w.rules.combat.kite;
  const dDanger = kd ? kd[0] : K?.startDist ?? 0, dSafe = kd ? kd[1] : K?.stopDist ?? 0;   // (dangerDist 와 같은 값)
  const value = (x: number, z: number, off: number, isHere = false) => {
    const wd = E && !isHere ? width * eyeWidth(u.intel, E) : width;   // 셋째 판 ③: 후보만 지능으로 좁게 봄(지금 자리는 정확히)
    const lane = laneBlocked(w, grid, u.id, u.team, x, z, t.x, t.z, wd) ? 0 : 1;
    let n: Unit | null = null, nd = Infinity, md = Infinity, near = Infinity;
    for (const o of w.units) {
      if (o.team === u.team || o.state === 'dead' || o.disp < 0) continue; const ex = o.x - x, ez = o.z - z, e2 = ex * ex + ez * ez;
      if (e2 < nd) { nd = e2; n = o; }
      const ot = w.rules.unitTypes[o.type]; if (ot.projectile || ot.caster) continue;   // 적 근접만(적 궁수 · 시전은 near 에 넣지 않음 ⚑ 명세 2″-4)
      if (e2 < md) md = e2;
      if (E && !isHere) { const d = Math.sqrt(e2) - (o.target === u.id ? lookPull(ot.speed, u.judg, E) : 0); if (d < near) near = d; }   // 셋째 판 ③: 나를 노리는 적은 당겨 셈(판단력)
    }
    const cover = n && laneBlocked(w, grid, u.id, u.team, x, z, n.x, n.z, wd) ? 1 : 0;
    if (!S3) return spotValue(lane, cover, off, u.bold, S);
    const safe = spotSafe(E && !isHere ? near + eyeFar(u.intel, E) : md < Infinity ? Math.sqrt(md) : Infinity, dDanger, dSafe);   // 셋째 판 ③: 후보의 적은 지능만큼 멀게 읽음
    const team = spotTeam(ref ? (ref[0] - x) * dir : 0, !!ref, S3);
    return spotValue3(lane, cover, safe, team, off, u.bold, S, S3);
  };
  const here = value(px, pz, 0, true);
  const sides = w.rules.arena?.enabled && u.team === 1 ? [-1, 1] : [1, -1];
  const backs: readonly number[] = S3 ? S3.back : [0], lats: readonly number[] = S3 ? [0, ...S.offs] : S.offs;
  let best: { x: number; z: number; v: number; here: number; off: number } | null = null;
  for (const bk of backs) for (const off of lats) for (const sd of off === 0 ? [1] : sides) {
    if (off === 0 && bk === 0) continue;                    // 지금 자리(P) = here
    let cx = px - nz * off * sd, cz = pz + nx * off * sd;
    const ex = cx - t.x, ez = cz - t.z, el = Math.sqrt(ex * ex + ez * ez); if (el < 1e-6) continue;
    const r2 = rr + bk; if (bk > 0 && r2 > reach) continue;  // 뒤 칸: 사거리 안에 남는 것만
    cx = t.x + ex * r2 / el; cz = t.z + ez * r2 / el;   // 표적과의 거리 = P 와 같게(옆) + 뒤 칸만큼 멀리
    if (Math.abs(cx) > B.halfW - S.margin || Math.abs(cz) > B.halfD - S.margin) continue;
    let occ = false;
    grid.query(cx, cz, ut.radius + 1.2, id => { if (occ || id === u.id) return; const o = w.units[id]; if (o.state === 'dead') return; const qx = o.x - cx, qz = o.z - cz, r = ut.radius + w.rules.unitTypes[o.type].radius + S.gap; if (qx * qx + qz * qz < r * r) occ = true; });
    if (occ) continue;
    const v = value(cx, cz, bk > 0 ? Math.sqrt(off * off + bk * bk) : off);
    if (v > here && (!best || v > best.v)) best = { x: cx, z: cz, v, here, off };
  }
  return best;
}

/** 위험 거리(명세 2″-2 dDanger) = 성향의 거리 두기 시작 거리(사거리 × kiteStartMul) · 없으면 combat.kite.startDist — bestSpot 의 안전 항과 같은 값. */
function dangerDist(w: World, u: Unit): number { const kd = arenaKiteDist(w, u); return kd ? kd[0] : w.rules.combat.kite?.startDist ?? 0; }
/** (x, z)에서 가장 가까운 살아 있는 적 근접(사격 · 시전 뺌 — bestSpot 의 near 와 같은 기준)까지 거리 · 없으면 Infinity. */
function nearMelee(w: World, u: Unit, x: number, z: number): number {
  let md = Infinity;
  for (const o of w.units) {
    if (o.team === u.team || o.state === 'dead' || o.disp < 0) continue; const ot = w.rules.unitTypes[o.type]; if (ot.projectile || ot.caster) continue;
    const ex = o.x - x, ez = o.z - z, e2 = ex * ex + ez * ez; if (e2 < md) md = e2;
  }
  return md < Infinity ? Math.sqrt(md) : Infinity;
}

/** 셋째 판 팀 기준점(명세 2″-2 teamRef): 우리 근접 아군(사격 유닛 뺌 · 살아 있음 · 물러서는 중 뺌 · 자기 뺌) 자리의 가운데 · 없으면 null. 궁수를 넣지 않는다(기준점이 궁수를 따라 뒤로 가는 되먹임). */
export function teamRef(w: World, u: Unit): [number, number] | null {
  let sx = 0, sz = 0, n = 0;
  for (const o of w.units) {
    if (o.id === u.id || o.team !== u.team || o.state === 'dead' || o.disp < 0 || o.mode === MODE_RETREAT) continue;
    const ot = w.rules.unitTypes[o.type]; if (ot.projectile || ot.caster) continue;
    sx += o.x; sz += o.z; n++;
  }
  return n ? [sx / n, sz / n] : null;
}

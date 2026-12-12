// 적 우회(Round 21 B, 제제 확정 «양면 압박전 · 적의 측면 우회 · 화면 밖 위협을 부관이 보고 · 지휘 화면에 우회 상태와 예상 경로»):
// 적 분대 하나가 정면 교전이 성립한 뒤 전장 가장자리를 따라 돌아 아군 후열(궁수·소서리스 병사)을 향해 들어간다.
// 두 발동 근거를 가른다(지시서 B-2): trigger 'ai' = 상태 판단(정면에서 교전 중인 적 병사 ≥ frontEngaged · 자기 분대는 아직 표적 없음 · startSec 지남) · 'scripted' = startSec 이 되면 무조건(시연 장면용).
// 둘 다 «실제 분대의 이동 목표·명령 상태»로만 움직인다 — 시간이 됐다고 가짜 우회 이벤트를 내지 않는다.
// 상태 = w.flanks(있을 때만 해시): phase 0 대기(예비대 — 제자리에서 기다리며 붙은 적하고만 싸움) · 1 우회 중(경유점 → 목표) · 2 목표 도달 · 3 저지됨 · 4 포기. 우회마다 번호(id)가 있고 정산(2·3·4)은 한 번만.
// 이동 = 기존 병사 이동 명령(u.ord = 1, 경유점)을 그대로 재사용: 가는 동안 싸우지 않고 목표로만 간다(맞으면서도 — 아군 전열의 주의를 끌어도 멈추지 않는다). 명령이 끝나면(도착·시간 초과) 다시 경유점으로.
// 저지 판정(실제 사건만 — 목표를 바꿨을 뿐인 것은 저지가 아님): 도달 전에 «후열이 아닌 아군이 붙은 병사 비율 ≥ blockFrac 이 blockSec 창의 80% 이상이고 그 창 동안 경유점으로 걷기 속도 × stallFrac 보다 느리게밖에 못 간 것(몸으로 막힘)» 또는 «생존 ≤ 시작의 wipeFrac» → blocked.
// 도달 = 분대원 하나라도 후열 병종(목표 종류) 한 명에게 reachDist 안으로 닿음 → reached(그 뒤는 보통 교전). giveUpSec 안에 못 가면 abandon(저지 아님). 목표 분대가 없어지면 다른 후열 분대로(retarget 이벤트) · 없으면 abandon.
// 발견(flankSpot): 우회 중 분대 한가운데에서 detectRadius 안에 살아 있는 아군 부관이 들어오면 한 번(부관이 하나도 없을 때만 지휘관) — 화면이 그 부관의 보고 대사로 쓴다(기사별 감지 능력·성향 차이는 없음).
import type { Flank, Unit, World } from '../types.ts';
import type { FlankRule } from '../rules.ts';
import type { Grid } from '../grid.ts';
import { secToTicks } from '../time.ts';
import { dist2 } from './targeting.ts';

export function flankRule(w: World): FlankRule | null { const F = w.rules.enemyAi?.flank; return F?.enabled ? F : null; }

/** 분대 si 의 살아 있는 병사(id 순). */
function members(w: World, si: number): Unit[] { const out: Unit[] = []; for (const u of w.units) if (u.squad === si && u.role === 'soldier' && u.state !== 'dead') out.push(u); return out; }
function centroid(us: readonly Unit[]): [number, number] | null { if (!us.length) return null; let x = 0, z = 0; for (const u of us) { x += u.x; z += u.z; } return [x / us.length, z / us.length]; }

/** 아군 후열 분대 가운데 (x,z) 에서 가장 가까운 것(살아 있는 병사 있음 · 종류가 targetTypes) — 없으면 −1. */
export function pickFlankTarget(w: World, F: FlankRule, x: number, z: number): number {
  let best = -1, bd = Infinity;
  for (let si = 0; si < w.squads.length; si++) {
    if (w.squads[si].team !== 0) continue;
    const us = members(w, si); if (!us.length || !F.targetTypes.includes(us[0].type)) continue;
    const c = centroid(us)!, d = dist2(x, z, c[0], c[1]); if (d < bd) { bd = d; best = si; }
  }
  return best;
}

/** 우회 분대의 지금 경유점(wp 0 = 옆 가장자리 · 1 = 목표 앞 가장자리 · 2 = 목표 한가운데). */
export function flankWaypoint(w: World, F: FlankRule, f: Flank): [number, number] {
  const tc = centroid(members(w, f.target)) ?? [f.tx, f.tz];
  if (f.wp === 0) return [f.wx, f.wz];
  if (f.wp === 1) return [tc[0] - F.behindX, f.wz];   // 목표 «뒤»(아군 진영 쪽, −x) 가장자리 — 후열의 등 뒤로 돌아 들어간다
  return [tc[0], tc[1]];
}

/** 병사 하나에게 경유점 이동 명령(기존 ord=1 — 싸우지 않고 간다). 대형은 분대 한가운데 기준 상대 자리의 spread 배. */
function sendTo(w: World, u: Unit, x: number, z: number, ox: number, oz: number, spread: number): void {
  const B = w.rules.battle, M = w.rules.orders?.move, speed = w.rules.unitTypes[u.type].speed;
  const tx = Math.max(-B.halfW + 0.3, Math.min(B.halfW - 0.3, x + ox * spread)), tz = Math.max(-B.halfD + 0.3, Math.min(B.halfD - 0.3, z + oz * spread));
  const dist = Math.sqrt((tx - u.x) * (tx - u.x) + (tz - u.z) * (tz - u.z));
  u.ord = 1; u.ordX = tx; u.ordZ = tz; u.ordId = -2; u.target = -1; u.buffs = []; u.atkWind = 0; u.atkStep = -1; u.atkTarget = -1;   // ordId −2 = 우회 명령(플레이어 명령 묶음 번호와 구분 · 깃발 없음)
  u.ordUntil = w.tick + secToTicks(Math.max(M?.minSec ?? 2, dist / Math.max(0.1, speed) * (M?.slackMul ?? 1.6)), 1);   // ⚠ 가정: 플레이어 이동 명령과 같은 여유(minSec·slackMul 재사용)
}
function sendAll(w: World, F: FlankRule, f: Flank, us: readonly Unit[]): void {
  const c = centroid(us); if (!c) return; const [x, z] = flankWaypoint(w, F, f);
  for (const u of us) sendTo(w, u, x, z, u.x - c[0], u.z - c[1], F.spread);
}

/** 상태 판단 발동(trigger 'ai'): 정면(우회 분대가 아닌 적 병사)에서 교전 중(표적이 사거리 ×1.5 안)인 수 ≥ frontEngaged · 우회 분대는 아직 표적 없음. */
export function flankAiReady(w: World, F: FlankRule, si: number): boolean {
  let engaged = 0;
  for (const u of w.units) {
    if (u.team !== 1 || u.role !== 'soldier' || u.state === 'dead') continue;
    if (F.squads.includes(u.squad)) { if (u.squad === si && u.target >= 0) return false; continue; }
    if (u.target < 0) continue; const t = w.units[u.target]; if (!t || t.state === 'dead') continue;
    const ut = w.rules.unitTypes[u.type], r = (ut.range + ut.radius + w.rules.unitTypes[t.type].radius) * 1.5;
    if (dist2(u.x, u.z, t.x, t.z) <= r * r) engaged++;
  }
  return engaged >= F.frontEngaged;
}

/** 예비대 등록(첫 틱): 우회할 분대는 phase 0 으로 제자리에서 기다린다(이동 명령으로 발을 묶음 — 붙은 적하고만 싸움). */
function reserveFlank(w: World, si: number): void {
  const us = members(w, si), c = centroid(us); if (!c) return;
  w.flanks.push({ id: w.flankSeq++, squad: si, phase: 0, wp: 0, target: -1, wx: c[0], wz: c[1], tx: c[0], tz: c[1], startTick: w.tick, startAlive: us.length, blockT: 0, winD: 0, winTick: w.tick, spotted: -1 });
}
function startFlank(w: World, F: FlankRule, f: Flank): boolean {
  const us = members(w, f.squad), c = centroid(us); if (!c) return false;
  const target = pickFlankTarget(w, F, c[0], c[1]); if (target < 0) return false;
  const tc = centroid(members(w, target))!, ez = (c[1] >= 0 ? 1 : -1) * (w.rules.battle.halfD - F.edgeMargin);
  f.phase = 1; f.wp = 0; f.target = target; f.wx = c[0]; f.wz = ez; f.tx = tc[0]; f.tz = tc[1]; f.startTick = w.tick; f.startAlive = us.length; f.blockT = 0; f.winD = Math.sqrt(dist2(c[0], c[1], c[0], ez)); f.winTick = w.tick;
  sendAll(w, F, f, us);
  w.events.push({ t: w.tick, type: 'flank', id: f.id, squad: f.squad, phase: 'start', x: c[0], z: c[1], tx: tc[0], tz: tc[1], target });
  return true;
}
/** 붙은 상대(engageDist 안 살아 있는 상대편): 0 없음 · 1 후열 병종(= 목표에 닿음) · 2 그 밖(= 가로막힘). 둘 다 있으면 후열 우선. */
function contactOf(w: World, grid: Grid, u: Unit, e2: number, r: number, rear?: readonly string[]): number { let c = 0; grid.query(u.x, u.z, r, id => { if (c === 1) return; const o = w.units[id]; if (o.team === u.team || o.state === 'dead') return; if (dist2(u.x, u.z, o.x, o.z) <= e2) c = rear && rear.includes(o.type) ? 1 : 2; }); return c; }

function resolve(w: World, f: Flank, phase: 2 | 3 | 4, us: readonly Unit[], name: 'reached' | 'blocked' | 'abandon'): void {
  f.phase = phase; const c = centroid(us) ?? [f.wx, f.wz], tc = centroid(members(w, f.target)) ?? [f.tx, f.tz];
  for (const u of us) if (u.ord === 1 && u.ordId === -2) { u.ord = 0; u.homeZ = u.z; u.retarget = 0; }   // 그 뒤는 보통 교전(자기 줄 = 지금 자리)
  w.events.push({ t: w.tick, type: 'flank', id: f.id, squad: f.squad, phase: name, x: c[0], z: c[1], tx: tc[0], tz: tc[1], target: f.target });
}

/** 틱마다(격자 준비 뒤·표적 찾기 전): 발동 → 경유점 진행 → 가로막힘·도달·저지·포기 판정 → 발견. */
export function tickFlank(w: World, grid: Grid): void {
  const F = flankRule(w); if (!F) return;
  const e2 = F.engageDist * F.engageDist, a2 = (w.rules.orders?.move.arriveDist ?? 0.45) * 1.5;
  for (const si of F.squads) if (!w.flanks.some(f => f.squad === si) && w.squads[si] && w.squads[si].team === 1) reserveFlank(w, si);   // 예비대 등록(규칙이 켜진 첫 틱)
  for (const f of w.flanks) {
    if (f.phase === 0) {   // 대기: 발동 조건이 되면 출발, 아니면 제자리(붙은 적하고만 싸움)
      if (w.tick >= secToTicks(F.startSec) && (F.trigger === 'scripted' || flankAiReady(w, F, f.squad))) { if (startFlank(w, F, f)) continue; }
      for (const u of members(w, f.squad)) { const contact = contactOf(w, grid, u, e2, F.engageDist + 0.5) > 0; if (u.ord === 1) { if (contact) { u.ord = 0; u.homeZ = u.z; u.retarget = 0; } } else if (!contact && u.target < 0) sendTo(w, u, u.x, u.z, 0, 0, 0); }
      continue;
    }
    if (f.phase !== 1) continue;
    const us = members(w, f.squad);
    if (!us.length || us.length <= f.startAlive * F.wipeFrac) { resolve(w, f, 3, us, 'blocked'); continue; }   // 전멸·반 넘게 잃음 = 저지
    if (w.tick - f.startTick >= secToTicks(F.giveUpSec, 1)) { resolve(w, f, 4, us, 'abandon'); continue; }
    if (!members(w, f.target).length) {   // 목표 분대가 사라짐 → 다른 후열 분대, 없으면 포기(저지 아님)
      const c = centroid(us)!, nt = pickFlankTarget(w, F, c[0], c[1]);
      if (nt < 0) { resolve(w, f, 4, us, 'abandon'); continue; }
      f.target = nt; const tc = centroid(members(w, nt))!; f.tx = tc[0]; f.tz = tc[1]; w.events.push({ t: w.tick, type: 'flank', id: f.id, squad: f.squad, phase: 'retarget', x: c[0], z: c[1], tx: tc[0], tz: tc[1], target: nt }); sendAll(w, F, f, us);
    }
    const tc = centroid(members(w, f.target))!; f.tx = tc[0]; f.tz = tc[1];
    const r2r = F.reachDist * F.reachDist; if (us.some(u => contactOf(w, grid, u, r2r, F.reachDist + 0.5, F.targetTypes) === 1)) { resolve(w, f, 2, us, 'reached'); continue; }   // 분대원 하나라도 후열 병종(목표 종류)에 reachDist 안으로 닿음 = 도달(«후열 공격 수행» — 한가운데 거리로 재지 않는다: 길목에서 밀려 올라간 것을 도달로 치지 않게)
    // 경유점 진행: 살아 있는 절반 이상이 경유점 둘레에 오면 다음 경유점(마지막 = 목표 한가운데는 틱마다 따라감)
    let [wx, wz] = flankWaypoint(w, F, f);
    if (f.wp < 2) { let near = 0; for (const u of us) if (dist2(u.x, u.z, wx, wz) <= 1.5 * 1.5) near++; if (near * 2 >= us.length) { f.wp++; [wx, wz] = flankWaypoint(w, F, f); f.winD = Math.sqrt(dist2(centroid(us)![0], centroid(us)![1], wx, wz)); f.winTick = w.tick; f.blockT = 0; sendAll(w, F, f, us); } }
    // 가로막힘(실제 사건만): 우회 중엔 멈춰 싸우지 않고 목표로 간다(맞으면서도 — 창병은 명령 중이라 반격 없음). blockSec 창마다 «후열이 아닌 아군이 붙은 병사 비율 ≥ blockFrac 인 틱이 창의 80% 이상»이고 «분대 한가운데가 경유점으로 걷기 속도 × stallFrac 보다 느리게밖에 못 가까워졌으면»(몸으로 막힘) «저지».
    let blocked = 0; const c = centroid(us)!;
    for (const u of us) {
      if (contactOf(w, grid, u, e2, F.engageDist + 0.5, F.targetTypes) === 2) blocked++;
      if (u.ord !== 1 && dist2(u.x, u.z, wx, wz) > a2 * a2) sendTo(w, u, wx, wz, u.x - c[0], u.z - c[1], F.spread);   // 명령이 끝났으면(도착·시간 초과·표적) 다시 경유점으로
    }
    if (blocked >= us.length * F.blockFrac) f.blockT++;
    const dw = Math.sqrt(dist2(c[0], c[1], wx, wz)), win = secToTicks(F.blockSec, 1);
    if (w.tick - f.winTick >= win) {
      const M = w.rules.combat.move, walk = w.rules.unitTypes[us[0].type].speed * (M ? M.walkMul : 1), need = walk * F.blockSec * F.stallFrac;
      if (f.blockT >= win * 0.8 && f.winD - dw < need) { resolve(w, f, 3, us, 'blocked'); continue; }
      f.winD = dw; f.winTick = w.tick; f.blockT = 0;
    }
    // 발견: 아군 부관(없으면 지휘관)이 분대 한가운데 detectRadius 안
    if (f.spotted < 0) {
      const r2 = F.detectRadius * F.detectRadius; let by = -1, bd = r2;
      for (const id of w.deputyIds) { const d = w.units[id]; if (d.state === 'dead') continue; const q = dist2(d.x, d.z, c[0], c[1]); if (q <= bd) { bd = q; by = id; } }
      if (by < 0 && !w.deputyIds.some(id => w.units[id].state !== 'dead')) { const cm = w.units[w.commanderId]; if (cm.state !== 'dead' && dist2(cm.x, cm.z, c[0], c[1]) <= r2) by = cm.id; }   // 부관이 하나도 없을 때만 지휘관이 직접 알아챈다
      if (by >= 0) { f.spotted = by; w.events.push({ t: w.tick, type: 'flankSpot', id: f.id, squad: f.squad, by, x: c[0], z: c[1] }); }
    }
  }
}

/** 지금 우회 중인(phase 1) 우회 목록 — 화면(정지 중 전술 정보)·시험이 읽는다. */
export function activeFlanks(w: World): Flank[] { return w.flanks.filter(f => f.phase === 1); }
/** 우회 f 의 남은 경로 점들(지금 경유점부터 목표까지 — 예상 경로: 적이 목표를 바꾸거나 포기하면 같이 바뀐다). */
export function flankPath(w: World, f: Flank): [number, number][] {
  const F = w.rules.enemyAi?.flank; if (!F) return [];
  const out: [number, number][] = []; for (let k = f.wp; k <= 2; k++) out.push(flankWaypoint(w, F, { ...f, wp: k }));
  return out;
}

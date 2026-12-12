// 이동 — 무엇을 향해 움직일지(의도) → 넉백 더하기 → 겹침 밀어내기 → 전장 안에 가두기.
// 볼트(옛 무쌍 실험판 확정 규칙): «적 밀림은 '뒤로 밀렸다'(흩어짐은 작게)» → 넉백은 맞은 방향 뒤로, 감쇠가 빠르다.
import type { Unit, World } from '../types.ts';
import type { Grid } from '../grid.ts';
import { DT } from '../time.ts';
import { escortSlot, holdRadius, leaderOf } from './orders.ts';
import { threatWithin } from './kite.ts';
import { skillEffect } from './tactics.ts';
import { tickSpear } from './spear.ts';
import { dashOf, isDashing } from './dash.ts';
import { ultOf, ultPhase } from './enemyUlt.ts';
import { skillEffect as effectOf } from './tactics.ts';
import { dispositionOf, MODE_GUARD, MODE_HOLD, MODE_REAR, MODE_RETREAT } from '../arena.ts';
import { guardPoint, homeOf, rearPoint } from './disposition.ts';
import { spotGoal } from './spot.ts';
import { threatGoal, threatKeepOut } from './threat.ts';
import { evadeKeepOut, evadeVelocity } from './evade.ts';

function desiredVelocity(w: World, u: Unit, grid: Grid): [number, number] {
  const ut = w.rules.unitTypes[u.type];
  if (u.groggy > 0 || u.atkWind > 0 || u.airborne > 0 || u.stun > 0 || u.cast > 0) return [0, 0];   // 경직(기사 강공격)·캐스팅(소서리스)도 제자리   // 공중: 스스로는 못 움직이고 넉백으로만 날아간다
  if (u.dodge > 0) return [u.dodgeX * w.rules.dodge.speed, u.dodgeZ * w.rules.dodge.speed];
  if (u.evd >= 0) { const v = evadeVelocity(w, u); if (v) return v; }   // 예고 강공격을 대시로 피하는 중(rules.evade — 있을 때만 evd ≥ 0)
  if (u.thr >= 0 && u.disp >= 0) { const g = threatGoal(w, u); if (g) { u.run = 1; return toward(u, g[0], g[1], runSpeed(w, u), 0.02); } }   // 필살기 예고 영역 안 → 비켜설 자리로 달림(판단력의 첫 판 — rules.threat 이 있을 때만 thr ≥ 0)
  if (u.kite > 0) return toward(u, u.kiteX, u.kiteZ, walkSpeed(w, u), 0.05);   // 사격 유닛 제한적 후퇴(Round 27): 정해 둔 안전한 자리로 걷기
  const ds = dashOf(w, u);
  if (ds) {   // 관통 돌진(Round 13): 준비 자세·호흡은 제자리 · 달리는 중엔 출발점→종점 선분 위를 일정 속도로(틱마다 자리 = 진행률, 넉백 무시) — 순간이동 없음
    if (ds.phase === 2 || w.tick < ds.startTick) { u.run = 0; return [0, 0]; }
    u.kx = u.kz = 0; u.run = 1; const span = Math.max(1, ds.arriveTick - ds.startTick), p = Math.min(1, (w.tick - ds.startTick) / span);
    const gx = ds.x0 + (ds.x1 - ds.x0) * p, gz = ds.z0 + (ds.z1 - ds.z0) * p; return [(gx - u.x) / DT, (gz - u.z) / DT];
  }
  const eu = w.enemyUlts.length ? ultOf(w, u) : null;
  if (eu) {   // 적 기사 필살기 예고(Round 21 C): 1단계 제자리(시전 자세) · 2단계 = 스매싱이면 조준점으로 도약(선형, goTick 에 도착) · 돌진이면 제자리(출발 자세)
    u.run = 0; u.kx = u.kz = 0;
    if (ultPhase(w, eu) === 1 || effectOf(w.rules.deputy.skills[eu.skill]) !== 'areaDamage') return [0, 0];
    const span = Math.max(1, eu.goTick - eu.phase2Tick), p = Math.min(1, (w.tick - eu.phase2Tick) / span);
    const gx = eu.lx + (eu.x - eu.lx) * p, gz = eu.lz + (eu.z - eu.lz) * p; return [(gx - u.x) / DT, (gz - u.z) / DT];
  }
  if (u.disp >= 0) return arenaVelocity(w, u, grid);
  if (u.role === 'commander') {
    const m = u.guard ? w.rules.defense.speedMul : 1;
    return [w.moveIntent.x * ut.speed * m, w.moveIntent.z * ut.speed * m];
  }
  if (u.role === 'deputy') {
    const cast = w.deputyCasts[w.deputyIds.indexOf(u.id)];
    if (cast) {   // 필살기(Round 24): 기 모으기 동안 제자리 → 도약은 출발점→조준점 선형(landTick 에 도착) — 걸어가는 것처럼 보이지 않게. approach 규칙 없음 = 옛 «속도 ×3 으로 달려감»(옛 리플레이 유지)
      if (!w.rules.deputy.approach?.enabled) return toward(u, cast.x, cast.z, ut.speed * 3, 0.2);
      if (skillEffect(w.rules.deputy.skills[cast.skill]) !== 'areaDamage') return [0, 0];   // 도약은 범위 피해만(Round 6): 회복 등은 기 모으기 자리에서 시전
      if (w.tick <= cast.chargeUntil) return [0, 0];
      const span = Math.max(1, cast.landTick - cast.chargeUntil), p = Math.min(1, (w.tick - cast.chargeUntil) / span);
      const gx = cast.sx + (cast.x - cast.sx) * p, gz = cast.sz + (cast.z - cast.sz) * p; return [(gx - u.x) / DT, (gz - u.z) / DT];
    }
    const A = w.rules.deputy.approach; if (A?.enabled && u.appr >= 0) { const def = w.rules.deputy.skills[u.appr]; u.run = 1; return toward(u, u.apprX, u.apprZ, runSpeed(w, u) * A.speedMul, def.radius + A.nearMargin - 0.05); }   // 필살기 접근 = 늘 달리기(Round 24)   // 이동 후 시전(Round 21): 시전 가능한 자리까지 걸어간다(순간이동 없음 · 기존 겹침·전열 규칙 그대로)
    const c = w.units[w.commanderId];
    const t = u.target >= 0 ? w.units[u.target] : null;
    const D = w.rules.deputy.dispatch;
    if (ut.caster && t && t.state !== 'dead' && u.cmd !== 1 && u.cmd !== 3 && u.cmd !== 4) { const dx = t.x - u.x, dz = t.z - u.z; if (dx * dx + dz * dz <= ut.caster.range * ut.caster.range) { u.run = 0; return [0, 0]; } }   // 캐스터 부관(Round 26 G-01): 사거리 안에 적이 있으면 그 자리에서 멈춰 쏜다(전사처럼 붙으러 가지 않음 · 후퇴 AI 는 아직 없음)
    const K = w.rules.combat.kite; if (K?.enabled && (ut.caster || ut.projectile) && u.cmd !== 2 && threatWithin(w, u, grid, K.stopDist)) { u.run = 0; return [0, 0]; }   // 사격 부관(Round 27): 적이 후퇴 종료 거리 안이면 자리(동행·대기·호위)로 되돌아가지 않고 멈춘다 — 후퇴 ↔ 복귀 반복 방지
    const L = w.rules.deputy.lead;
    if (L?.enabled && u.cmd === 4) {   // 위임 통솔(Round 17 C): 기준점(공격 = 분대 한가운데 따라감 · 방어 = 고정 전선) 둘레 leash 안 표적만 쫓고, 아니면 기준점 곁으로(걷기)
      const leash = u.stance === 1 ? L.defendLeash : L.attackLeash;
      if (t && dist(u.cmdX, u.cmdZ, t.x, t.z) < leash) return chase(w, u, t);
      u.run = 0; return toward(u, u.cmdX, u.cmdZ, walkSpeed(w, u) * (D?.speedMul ?? 1), u.stance === 1 ? 0.5 : (D?.escortDist ?? 1.3));
    }
    if (D && u.cmd === 2 && t) return chase(w, u, t);                                  // 파견 — 공격: 지정한 적을 쫓아 친다
    if (D && (u.cmd === 1 || u.cmd === 3)) {                                           // 파견 — 대기(자리) · 호위(부대 한가운데): 그 둘레 leash 안 적만 쫓는다
      if (t && dist(u.cmdX, u.cmdZ, t.x, t.z) < D.leash) return chase(w, u, t);
      u.run = 0; return toward(u, u.cmdX, u.cmdZ, walkSpeed(w, u) * D.speedMul, u.cmd === 3 ? D.escortDist : 0.3);   // 파견 = 걷기
    }
    const ER = w.rules.deputy.formation?.enabled ? w.rules.deputy.formation.engageRange : undefined;
    if (t && dist(c.x, c.z, t.x, t.z) < (ER !== undefined ? ER + 0.5 : 4)) return chase(w, u, t);   // 호위 중 교전(Round 15): 지휘관 둘레 engageRange(+여유) 안 표적은 쫓아가 친다 — 키 없음 = 옛 4
    const [fx, fz] = escortSlot(w.rules, w.deputyIds.indexOf(u.id), w.cmdHead);   // 지휘관 곁 자기 자리(Round 13: 지휘관 방향으로 도는 역삼각형 · 규칙 없으면 옛 follow)를 따라다닌다
    u.run = 0; return toward(u, c.x + fx, c.z + fz, walkSpeed(w, u), 0.6);   // 따라가기 = 걷기
  }
  if (u.ord === 1) return toward(u, u.ordX, u.ordZ, ut.speed * (w.rules.orders?.move.speedMul ?? 1), 0.05);   // 병사 이동 명령: 싸우지 않고 목적지로
  const buff = u.buffs.length ? u.buffs[u.buffs.length - 1] : null;
  if (buff && buff.delay > 0) return [0, 0];                                      // 전법 준비(prepSec) 동안 제자리
  if (buff?.kind === 'charge') return toward(u, buff.x, buff.z, w.rules.tactics.defs.find(d => d.id === buff.source)?.speed ?? ut.speed, 0.4);
  if (buff?.kind === 'rally') return toward(u, buff.x, buff.z, w.rules.tactics.defs.find(d => d.id === buff.source)?.speed ?? ut.speed, 0.8);
  if (buff?.kind === 'guardWall') return [0, 0];
  const t = u.target >= 0 ? w.units[u.target] : null;
  const LD = w.rules.deputy.lead, ld = LD?.enabled && u.role === 'soldier' && u.team === 0 ? leaderOf(w, u.squad) : null;
  if (ld && ld.stance === 1) {   // 방어 태세 분대 병사(Round 17 C «이 전선을 지켜라»): 기준점 둘레 defendLeash 안 표적만 쫓고, 표적 없으면 기준점 둘레(holdRadius) 안에 머무름 — 전진·찾아가기 없음
      if (t && dist(ld.cmdX, ld.cmdZ, t.x, t.z) <= LD!.defendLeash) { const v = chase(w, u, t, grid); return heldByFront(w, u, v, grid) ? [0, 0] : v; }
      let n = 0; for (const o of w.units) if (o.squad === u.squad && o.role === 'soldier' && o.state !== 'dead') n++;
      u.run = 0; return toward(u, ld.cmdX, ld.cmdZ, walkSpeed(w, u), holdRadius(LD!, n));
  }
  if (t) { const v = chase(w, u, t, grid); return heldByFront(w, u, v, grid) ? [0, 0] : v; }
  // 표적이 없으면 자기 줄(homeZ — 처음엔 무리의 위/아래 줄, 이동 명령 뒤엔 목적지 줄)을 지키며 적 쪽으로 전진
  const lz = u.homeZ;
  const dirX = u.team === 0 ? 1 : -1;
  u.run = 0; const ws = walkSpeed(w, u);
  const adv: [number, number] = [dirX * ws * 0.8, Math.max(-1, Math.min(1, (lz - u.z) * 0.15)) * ws * 0.3];   // 표적 없는 전진 = 걷기
  if (heldByFront(w, u, adv, grid)) return [0, 0];
  const Co = w.rules.combat.cohesion;
  if (Co?.enabled && u.role === 'soldier' && u.squad >= 0) {   // 부대 응집: 한가운데에서 멀어졌으면 그쪽으로(전진과 섞음)
    let n = 0, cx = 0, cz = 0; for (const o of w.units) if (o.squad === u.squad && o.role === 'soldier' && o.state !== 'dead') { n++; cx += o.x; cz += o.z; }
    if (n > 1) { cx /= n; cz /= n; const dx = cx - u.x, dz = cz - u.z, d = Math.sqrt(dx * dx + dz * dz); if (d > Co.dist) { const k = Co.pull; return [adv[0] * (1 - k) + dx / d * ws * k, adv[1] * (1 - k) + dz / d * ws * k]; } }
  }
  return adv;
}

/** 아레나 기사(v0)의 걸음: 의도(mode)마다 — 물러섬 = 정해 둔 자리로 달림 · 지킴 = 앵커 · 뒤에 섬 = 앞 아군 뒤 · 엄호 = 보호 대상 곁 · 교전 = 표적을 쫓음.
 *  쫓는 걸음은 모든 성향이 같다(표적까지 멀면 걷고 가까우면 달림 — Round 24 규칙). 성향 run 'always' 만 늘 달림(스위치 · 기본은 아무 성향도 안 씀 —
 *  검토 반영 2026-11-02: 늘 달리기는 근접 접근을 35% 빠르게 해 볼트 C-Epos §2① «쫓을까 말까(마음) / 따라잡나(다리)» 층위 분담과 부딪침, 제제 확인 대기).
 *  예비동작·경직·캐스팅·회피·후퇴(kite)·돌진·필살기 예고는 위(desiredVelocity 앞부분)에서 이미 걸러졌다. */
function arenaVelocity(w: World, u: Unit, grid: Grid): [number, number] {
  const A = w.rules.arena!, D = dispositionOf(w, u);
  // 조작 기사(추측판 2026-11-16 — 스위치): 대시 중 = 대시 방향으로 · 이동 의도가 있으면 그쪽으로 달림 · 손을 떼면(0) 아래 성향 판단대로
  const P = w.pilot;
  if (P && P.id === u.id && A.pilot) {
    if (w.tick < P.dashUntil) { u.run = 1; const sp = runSpeed(w, u) * A.pilot.dash.speedMul; return [P.dx * sp, P.dz * sp]; }
    if (P.x !== 0 || P.z !== 0) { u.run = 1; const sp = runSpeed(w, u); return [P.x * sp, P.z * sp]; }
  }
  if (u.mode === MODE_RETREAT) { u.run = 1; return toward(u, u.retX, u.retZ, runSpeed(w, u), A.move.stopDist); }
  if (u.mode === MODE_HOLD) { const h = homeOf(w, u); return walkTo(w, u, h[0], h[1]); }   // 칸(진형 2-10 — 없으면 처음 자리)
  if (u.mode === MODE_REAR) { const p = rearPoint(w, u); return walkTo(w, u, p[0], p[1]); }
  if (u.mode === MODE_GUARD) { const p = guardPoint(w, u); return walkTo(w, u, p[0], p[1]); }
  const t = u.target >= 0 ? w.units[u.target] : null;
  if (!t || t.state === 'dead') { u.run = 0; return [0, 0]; }
  const sp = w.rules.spot && u.spotOn ? spotGoal(w, u) : null;   // 궁수의 사격 자리(둘째 판 — rules.spot): 정해 둔 자리로 걷는다(멈출 점만 바뀜 · 걸음 규칙은 그대로)
  if (sp) return walkTo(w, u, sp[0], sp[1], w.rules.spot!.arrive * 0.5);   // 멈춤 = «닿음»보다 안쪽(spot.ts spotWalking 과 같은 자리 — 0.3 앞에서 서면 닿지 못해 못 쏘고 서 있었다)
  return chase(w, u, t, grid, D?.run === 'always');
}

/** 자리로 걷기(아레나): runFar 보다 멀면 달리고 walkNear 안으로 오면 걷는다(전환 여유 — 깜박임 없음). */
function walkTo(w: World, u: Unit, x: number, z: number, stop?: number): [number, number] {
  const M = w.rules.arena!.move, d = Math.sqrt((x - u.x) * (x - u.x) + (z - u.z) * (z - u.z));
  if (u.run) { if (d < M.walkNear) u.run = 0; } else if (d > M.runFar) u.run = 1;
  return toward(u, x, z, u.run ? runSpeed(w, u) : walkSpeed(w, u), stop ?? M.stopDist);
}

/** 전열·후열(Round 16): 병사가 v 방향으로 가려는데 바로 앞(aheadDist 안·옆 sideDist 안)에 «교전 중인»(표적이 사거리 ×1.5 안) 아군 병사가 있으면 기다린다. 전열이 죽거나 비키면 자리가 비어 저절로 보충. */
function heldByFront(w: World, u: Unit, v: [number, number], grid: Grid): boolean {
  const F = w.rules.combat.frontHold; if (!F?.enabled || u.role !== 'soldier') return false;
  const vl = Math.sqrt(v[0] * v[0] + v[1] * v[1]); if (vl < 1e-6) return false; const nx = v[0] / vl, nz = v[1] / vl;
  let held = false;
  grid.query(u.x, u.z, F.aheadDist + 0.3, id => {
    if (held) return; const o = w.units[id]; if (o === u || o.team !== u.team || o.role !== 'soldier' || o.state === 'dead' || o.target < 0) return;
    const dx = o.x - u.x, dz = o.z - u.z, along = dx * nx + dz * nz, side = Math.abs(dx * nz - dz * nx); if (along <= 0 || along > F.aheadDist || side > F.sideDist) return;
    const t = w.units[o.target]; if (!t || t.state === 'dead') return; const ot = w.rules.unitTypes[o.type], tt = w.rules.unitTypes[t.type], r = (ot.range + ot.radius + tt.radius) * 1.5;
    const ex = t.x - o.x, ez = t.z - o.z; if (ex * ex + ez * ez <= r * r) held = true;
  });
  return held;
}

/** forceRun(아레나 v0 — 성향 run 'always', 기본 꺼짐): 거리와 상관없이 늘 달린다(근접만 — 캐스터는 원래 달리지 않으므로 늘 달리기를 주지 않는다:
 *  주면 다른 성향엔 없는 최고 속도가 생겼다, 검토 실측 2.66 → 4.26/초). */
function chase(w: World, u: Unit, t: Unit, grid?: Grid, forceRun = false): [number, number] {
  const ut = w.rules.unitTypes[u.type], tt = w.rules.unitTypes[t.type];
  const M = w.rules.combat.move; let sp = ut.speed;
  if (ut.caster) { u.run = 0; return toward(u, t.x, t.z, M && u.role !== 'commander' ? walkSpeed(w, u) : sp, ut.caster.range * 0.9); }   // 캐스터(Round 26): 사거리의 90% 까지만 걸어가 멈춘다(«적정 사거리까지 이동» — 상대 반경을 더하지 않는다, 중심 거리 판정)
  if (forceRun) { u.run = 1; sp = runSpeed(w, u); }
  // 교전 접근(Round 24): 표적까지 runEnterDist 안이면 달리기, runExitDist 밖이면 걷기(전환 여유) — 사거리 안이면 어차피 멈춤 · 병사는 «앞에 아군이 없을 때만»(후열이 달려 전선을 밀지 않게)
  else if (M && u.role !== 'commander') {
    const dx = t.x - u.x, dz = t.z - u.z, d2 = dx * dx + dz * dz;
    const front = u.role !== 'soldier' || !grid || !allyAhead(w, u, dx, dz, grid, M.runFrontDist ?? 1.5);
    if (u.run) { if (d2 > M.runExitDist * M.runExitDist || !front) u.run = 0; } else if (front && d2 <= M.runEnterDist * M.runEnterDist) u.run = 1;
    sp = u.run ? runSpeed(w, u) : walkSpeed(w, u);
  }
  return toward(u, t.x, t.z, sp, reach(w, u) + ut.radius + tt.radius + (w.rules.combat.engageSlack ?? -0.05));   // engageSlack: 사거리에서 얼마나 더(+)·덜(−) 다가가 멈추나(키 없음 = 옛 −0.05 = 살짝 파고듦)
}

/** 쫓다가 멈추는 사거리. 기사 공격 패턴이면 «다음 동작» 사거리가 더 짧을 때 그만큼 다가간다(적대검증: 방패 치기 0.8 < 유닛 사거리 0.9 → 순서가 베기에서 멈춤). */
function reach(w: World, u: Unit): number {
  const ut = w.rules.unitTypes[u.type];
  const wp = w.rules.combat.knightPatterns && ut.weapon ? w.rules.weapons?.[ut.weapon] : undefined; if (!wp) return ut.range;
  const st = wp.steps[wp.seq[u.patStep % wp.seq.length]]; return st ? Math.min(ut.range, st.range) : ut.range;
}

function toward(u: Unit, x: number, z: number, speed: number, stopAt: number): [number, number] {
  const dx = x - u.x, dz = z - u.z, d = Math.sqrt(dx * dx + dz * dz);
  if (d <= stopAt || d < 1e-6) return [0, 0];
  const s = Math.min(speed, (d - stopAt) / DT);
  return [dx / d * s, dz / d * s];
}

/** 표적 방향(dx,dz) 앞 dist 안·옆 0.5 안에 같은 편 병사가 있나(달리기 허용 판정 — 전열만 달린다). */
function allyAhead(w: World, u: Unit, dx: number, dz: number, grid: Grid, dist: number): boolean {
  const dl = Math.sqrt(dx * dx + dz * dz); if (dl < 1e-6) return false; const nx = dx / dl, nz = dz / dl; let found = false;
  grid.query(u.x, u.z, dist + 0.3, id => { if (found) return; const o = w.units[id]; if (o === u || o.team !== u.team || o.role !== 'soldier' || o.state === 'dead') return; const ox = o.x - u.x, oz = o.z - u.z, along = ox * nx + oz * nz, side = Math.abs(ox * nz - oz * nx); if (along > 0 && along <= dist && side <= 0.5) found = true; });
  return found;
}

/** 걷기/달리기 속도(Round 24): 규칙 없음 = 옛 speed 그대로. 지휘관은 적용 안 함. */
function walkSpeed(w: World, u: Unit): number { const M = w.rules.combat.move, s = w.rules.unitTypes[u.type].speed; return M ? s * M.walkMul : s; }
function runSpeed(w: World, u: Unit): number { const M = w.rules.combat.move, s = w.rules.unitTypes[u.type].speed; return M ? s * M.walkMul * M.runMul : s; }

const dist = (ax: number, az: number, bx: number, bz: number) => Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz));
/** 교전 중 = 표적이 사거리 ×1.5 안(병사만). */
function engaged(w: World, u: Unit): boolean {
  if (u.role !== 'soldier' || u.target < 0) return false; const t = w.units[u.target]; if (!t || t.state === 'dead') return false;
  const ut = w.rules.unitTypes[u.type], r = (ut.range + ut.radius + w.rules.unitTypes[t.type].radius) * 1.5; const dx = t.x - u.x, dz = t.z - u.z; return dx * dx + dz * dz <= r * r;
}

/** 한 유닛을 속도(vx, vz)만큼 옮긴다(넉백 더함) — 지휘관 방향 · 멈춘 틱 세기 · 넉백 감쇠 · 창병 돌격 장전. */
function advance(w: World, u: Unit, vx: number, vz: number, grid: Grid): void {
  // 지휘관 방향(Round 13 호위 진형): 실제로 움직인 방향을 turn 비율로 따라간다 · 멈추면 마지막 방향 유지
  if (u.id === w.commanderId && w.rules.deputy.formation?.enabled && vx * vx + vz * vz > 0.01) {
    const k = w.rules.deputy.formation.turn, sp = Math.sqrt(vx * vx + vz * vz); let hx = w.cmdHead[0] + (vx / sp - w.cmdHead[0]) * k, hz = w.cmdHead[1] + (vz / sp - w.cmdHead[1]) * k;
    const hl = Math.sqrt(hx * hx + hz * hz); if (hl > 1e-6) { hx /= hl; hz /= hl; w.cmdHead = [hx, hz]; }
  }
  u.x += (vx + u.kx) * DT; u.z += (vz + u.kz) * DT;
  // 멈춘 틱 세기(궁수 정렬)
  if (vx * vx + vz * vz < 0.0025 && u.kx === 0 && u.kz === 0) { if (u.still < 32767) u.still++; } else u.still = 0;
  const k = u.airborne > 0 ? w.rules.combat.airKnockbackDecay : w.rules.combat.knockbackDecay; u.kx *= k; u.kz *= k; if (Math.abs(u.kx) < 1e-3) u.kx = 0; if (Math.abs(u.kz) < 1e-3) u.kz = 0;
  // 창병 돌격 장전·잠금(Round 11 — charge 가 있는 병종만)
  if (w.rules.unitTypes[u.type].charge) tickSpear(w, u, grid);
}

/** 바라보는 쪽·상태(이동/정지) — 옮긴 뒤에. 물러나면서도(kite) 적을 바라본다(Round 27 — 뒤집힌 방향으로 쏘지 않게). */
function face(w: World, u: Unit, vx: number, vz: number): void {
  if (u.kite > 0 && u.target >= 0) u.facing = w.units[u.target].x >= u.x ? 1 : -1;
  else if (vx > 0.05) u.facing = 1; else if (vx < -0.05) u.facing = -1;
  else if (u.target >= 0) u.facing = w.units[u.target].x >= u.x ? 1 : -1;
  if (u.state !== 'groggy' && u.atkWind === 0) u.state = u.dodge > 0 ? 'dodge' : u.guard ? 'guard' : (vx * vx + vz * vz > 0.01 ? 'move' : 'idle');
}

/** 겹침 밀어내기 «동시» 적용(아레나): 유닛마다 받은 밀림을 «같은 편(번호 순) → 상대 편(번호 순)» 차례로 더한 뒤 옮긴다.
 *  두 팀이 서로의 거울이면 더하는 순서도 거울이 된다(부동소수 덧셈 순서까지 같게 — 거울 판이 끝까지 거울로 가도록).
 *  pairs = [a, b, a 가 받는 x·z 밀림, b 가 받는 x·z 밀림] 의 반복. */
function applyPushes(w: World, pairs: number[]): void {
  const got: number[][][] = w.units.map(() => []);
  for (let i = 0; i < pairs.length; i += 6) {
    got[pairs[i]].push([pairs[i + 1], pairs[i + 2], pairs[i + 3]]);
    got[pairs[i + 1]].push([pairs[i], pairs[i + 4], pairs[i + 5]]);
  }
  for (const u of w.units) {
    const g = got[u.id]; if (!g.length) continue;
    const side = (id: number) => (w.units[id].team === u.team ? 0 : 1);
    g.sort((p, q) => side(p[0]) - side(q[0]) || p[0] - q[0]);
    let fx = 0, fz = 0;
    for (const p of g) { fx += p[1]; fz += p[2]; }
    u.x += fx; u.z += fz;
  }
}

export function moveUnits(w: World, grid: Grid): void {
  // 아레나(v0): 두 단계 — 모든 유닛의 «가고 싶은 속도»를 먼저 다 구한 뒤 한꺼번에 옮긴다.
  // 번호 순으로 그 자리에서 바로 옮기면 번호가 뒤인 팀 1 은 팀 0 의 «새 자리»를, 팀 0 은 팀 1 의 «옛 자리»를 보고 걸음을 정해 거울 판이 어긋났다
  // (검토 실측: 흔들림 0 거울 1 vs 1 도 틱 131 에 어긋남 · 편만 바꿔도 승패가 바뀌는 판 3 vs 3 40/500 · 4 vs 4 89/500). 무쌍(아레나 꺼짐)은 옛 순서 그대로(옛 골든·리플레이 불변).
  const simultaneous = !!w.rules.arena?.enabled;
  if (simultaneous) {
    const vel = w.units.map(u => (u.state === 'dead' ? [0, 0] : u.evd >= 0 ? evadeKeepOut(w, u, u.thr >= 0 ? threatKeepOut(w, u, desiredVelocity(w, u, grid)) : desiredVelocity(w, u, grid)) : u.thr >= 0 ? threatKeepOut(w, u, desiredVelocity(w, u, grid)) : desiredVelocity(w, u, grid)));   // 비켜선 기사는 영역 안으로 다시 걸어 들어가지 않음(판단력의 첫 판)
    for (const u of w.units) if (u.state !== 'dead') advance(w, u, vel[u.id][0], vel[u.id][1], grid);
    for (const u of w.units) if (u.state !== 'dead') face(w, u, vel[u.id][0], vel[u.id][1]);
  } else {
    for (const u of w.units) {
      if (u.state === 'dead') continue;
      const [vx, vz] = desiredVelocity(w, u, grid);
      advance(w, u, vx, vz, grid);
      face(w, u, vx, vz);
    }
  }
  // 겹침 밀어내기: 가벼운 쪽이 더 밀린다(기사·지휘관은 병사 사이를 뚫고 다닌다).
  // 아레나는 밀 양을 모아 두었다가 고리가 끝난 뒤 한꺼번에 더한다(위와 같은 이유 — 먼저 밀린 유닛의 새 자리로 다음 쌍을 재지 않게).
  const sep = w.rules.combat.separation;
  const pairs: number[] | null = simultaneous ? [] : null;
  grid.build(w.units);
  for (const u of w.units) {
    if (u.state === 'dead') continue;
    const ru = w.rules.unitTypes[u.type].radius, mu = w.rules.unitTypes[u.type].mass;
    grid.query(u.x, u.z, ru + 0.5, id => {
      if (id <= u.id) return;
      const o = w.units[id];
      const ro = w.rules.unitTypes[o.type].radius, mo = w.rules.unitTypes[o.type].mass;
      if (w.dashes.length && ((o.role === 'soldier' && isDashing(w, u)) || (u.role === 'soldier' && isDashing(w, o)))) return;   // 관통 돌진 중인 기사와 병사는 서로 밀지 않는다(«병사는 무조건 관통» — 제제 확정, Round 13)
      const dx = o.x - u.x, dz = o.z - u.z, d2 = dx * dx + dz * dz, rr = ru + ro;
      if (d2 >= rr * rr) return;
      const d = Math.sqrt(d2) || 1e-4, push = (rr - d) * sep, nx = d2 > 0 ? dx / d : 1, nz = d2 > 0 ? dz / d : 0;
      let wu = mu, wo = mo;   // 교전 중인 전열은 뒤에서 미는 같은 편에게 더 무겁다(Round 16) — 후열의 밀집이 전선을 앞으로 못 민다
      const F = w.rules.combat.frontHold; if (F?.enabled && u.team === o.team) { if (engaged(w, u)) wu *= F.engagedMassMul; if (engaged(w, o)) wo *= F.engagedMassMul; }
      const PM = w.rules.deputy.approach?.plowMassMul; if (PM && u.team === o.team) { if (u.appr >= 0 && o.role === 'soldier') wu *= PM; if (o.appr >= 0 && u.role === 'soldier') wo *= PM; }   // 이동 후 시전 중인 부관은 아군 병사를 헤치고 간다(관통 아님 — 병사가 옆으로 비킴)
      const FK = w.rules.enemyAi?.flank; if (FK?.enabled && u.team !== o.team) { if (u.ord === 1 && u.ordId === -2) wu *= FK.pushMul; if (o.ord === 1 && o.ordId === -2) wo *= FK.pushMul; }   // 우회 중(명령 이동) 병사는 상대편을 밀치고 지나가지 못한다(가벼움 — 길목에 선 분대가 몸으로 막을 수 있게, Round 21 B ⚠ 가정)
      const ku = wo / (wu + wo), ko = wu / (wu + wo);
      if (pairs) { pairs.push(u.id, o.id, -(nx * push * ku), -(nz * push * ku), nx * push * ko, nz * push * ko); return; }
      u.x -= nx * push * ku; u.z -= nz * push * ku; o.x += nx * push * ko; o.z += nz * push * ko;
    });
  }
  if (pairs) applyPushes(w, pairs);
  const { halfW, halfD } = w.rules.battle;
  for (const u of w.units) { if (u.state === 'dead') continue; u.x = Math.max(-halfW, Math.min(halfW, u.x)); u.z = Math.max(-halfD, Math.min(halfD, u.z)); }
}

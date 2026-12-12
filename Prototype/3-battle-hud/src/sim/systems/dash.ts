// 관통 돌진(Round 13, 제제 지시 2026-10-20 — 장창 기사 전용기 lanceCharge): «목표 지점 클릭 → 실제로 달려 경로의 적을 지나가는 순간 타격 → 종점 충격 → 호흡 → 지휘관 곁 복귀».
// 제제 확정: 목표 지점 클릭형 · 실제 이동(순간이동 없음) · 지나가는 순간 타격(끝난 뒤 일괄 아님) · 한 적 한 번 · 병사는 무조건 관통(막지 못함) · 종점 약공격 공중 ·
//            끝나면 지휘관 «현재» 자리 곁으로 자동 복귀 · 기술끼리 부딪히면 중단(돌진↔돌진 · 돌진↔스매싱 유효 구역 · 돌진에 맞은 기사의 진행 중 기술).
// 시험안(미확정): 중단 때 Order 환급 없음 · 돌진↔돌진은 «실제 몸이 닿을 때»만(반경 합 + 0.2) · 중단되면 그 자리에서 짧은 호흡 뒤 복귀.
// 경로 판정 = 이번 틱 지나간 선분(px,pz → x,z) 둘레 radius(반폭) + 상대 반경 — 미리보기(present.ts)는 같은 dashEnd·pathTargets 로 «강조된 적 = 실제 맞을 적(지금 자리 기준)».
import type { Dash, Unit, World } from '../types.ts';
import type { DeputySkillDef } from '../rules.ts';
import type { Grid } from '../grid.ts';
import { DT, secToTicks } from '../time.ts';
import { applyHit } from './combat.ts';
import { cancelCast } from './tactics.ts';
import { breakUlt } from './enemyUlt.ts';

export function dashOf(w: World, u: Unit): Dash | null { if (!w.dashes.length) return null; for (const s of w.dashes) if (s.id === u.id) return s; return null; }
/** 달리는 중(준비 자세·호흡 제외) — 병사 관통·공격 금지 판단. */
export function isDashing(w: World, u: Unit): boolean { const s = dashOf(w, u); return !!s && s.phase === 1 && w.tick >= s.startTick; }

/** 목표 지점 → 실제 종점: 전장 안으로 자르고, 최대 거리(range) 안으로 줄인다. 너무 가까우면(0.5 미만) null(명령 거부). 미리보기와 실행이 같은 함수. */
export function dashEnd(w: World, u: Unit, def: DeputySkillDef, x: number, z: number): { x: number; z: number; len: number } | null {
  const B = w.rules.battle, tx = Math.max(-B.halfW + 0.5, Math.min(B.halfW - 0.5, x)), tz = Math.max(-B.halfD + 0.5, Math.min(B.halfD - 0.5, z));
  const dx = tx - u.x, dz = tz - u.z, d = Math.sqrt(dx * dx + dz * dz); if (d < 0.5) return null;
  const len = Math.min(d, def.range); return { x: u.x + dx / d * len, z: u.z + dz / d * len, len };
}

/** 선분(x0,z0 → x1,z1) 둘레 half + 상대 반경 안의 «살아 있는 상대편» — 선분 위 위치(t) 순, 같으면 id 순. skip = 제외할 id. */
export function pathTargets(w: World, x0: number, z0: number, x1: number, z1: number, half: number, team: number, skip?: readonly number[], grid?: Grid): Unit[] {
  const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz, found: [number, number][] = [];
  const test = (o: Unit) => {
    if (o.team === team || o.state === 'dead' || (skip && skip.includes(o.id))) return;
    const ox = o.x - x0, oz = o.z - z0, t = l2 > 1e-9 ? Math.max(0, Math.min(1, (ox * dx + oz * dz) / l2)) : 0;
    const cx = x0 + dx * t - o.x, cz = z0 + dz * t - o.z, r = half + w.rules.unitTypes[o.type].radius;
    if (cx * cx + cz * cz <= r * r) found.push([t, o.id]);
  };
  if (grid) { const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; grid.query(mx, mz, Math.sqrt(l2) / 2 + half + 1, id => test(w.units[id])); }
  else for (const o of w.units) test(o);
  found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return found.map(f => w.units[f[1]]);
}

/** 미리보기·시험용: 지금 자리에서 종점까지 경로에 맞을 적 + 종점 반경의 적(경로에서 맞을 적 제외) — id 목록. */
export function dashTargets(w: World, u: Unit, def: DeputySkillDef, end: { x: number; z: number }): number[] {
  const path = pathTargets(w, u.x, u.z, end.x, end.z, def.radius, u.team).map(o => o.id);
  const er = def.endRadius ?? 0, out = [...path];
  if (er > 0) for (const o of w.units) { if (o.team === u.team || o.state === 'dead' || path.includes(o.id)) continue; const dx = o.x - end.x, dz = o.z - end.z, r = er + w.rules.unitTypes[o.type].radius; if (dx * dx + dz * dz <= r * r) out.push(o.id); }
  return out;
}

/** 돌진 시작 — 종점이 유효하면 상태를 만들고 true. Order 는 부르는 쪽(startDeputyCast)이 낸다. 준비 자세(windupSec) 뒤 출발. */
export function startDash(w: World, u: Unit, skill: number, x: number, z: number, d: number, paid: number): boolean {
  const def = w.rules.deputy.skills[skill]; if (!def || dashOf(w, u)) return false;
  const end = dashEnd(w, u, def, x, z); if (!end) return false;
  const start = w.tick + secToTicks(def.windupSec, 0), speed = def.speed ?? 8, ticks = Math.max(1, Math.ceil(end.len / (speed * DT)));
  u.atkWind = 0; u.atkStep = -1; u.atkTarget = -1; u.kx = u.kz = 0; u.facing = end.x >= u.x ? 1 : -1;
  w.dashes.push({ id: u.id, skill, d, x0: u.x, z0: u.z, x1: end.x, z1: end.z, startTick: start, arriveTick: start + ticks, phase: 1, until: 0, hit: [], paid });
  w.events.push({ t: w.tick, type: 'deputySkill', by: u.id, skill: def.id, x: end.x, z: end.z });
  w.events.push({ t: w.tick, type: 'dashStart', id: u.id, d, skill: def.id, x0: u.x, z0: u.z, x1: end.x, z1: end.z });
  return true;
}

/** 중단(시험안): 그 자리에서 종점 호흡으로 넘어가고(더 달리지 않음 · 종점 충격 없음) 사유를 알린다. 환급 없음. */
export function cancelDash(w: World, s: Dash, reason: 'smash' | 'struck' | 'interrupted' | 'dead' | 'clash'): void {
  if (s.phase !== 1) return; const u = w.units[s.id], def = w.rules.deputy.skills[s.skill];
  s.phase = 2; s.until = w.tick + secToTicks(def.recoverSec ?? 0, 0); s.x1 = u.x; s.z1 = u.z;
  w.events.push({ t: w.tick, type: 'dashCancel', id: s.id, d: s.d, reason });
}

/** 틱마다(이동 뒤·전투 전): 경로 타격 · 돌진끼리 충돌 · 종점 도착(충격 + 호흡) · 호흡 끝(복귀) · 적 자동 돌진 시작. */
export function tickDashes(w: World, grid: Grid): void {
  tickAutoDash(w);
  if (!w.dashes.length) return;
  for (const s of w.dashes) {   // ① 달리는 중
    const u = w.units[s.id], def = w.rules.deputy.skills[s.skill];
    if (u.state === 'dead') { cancelDash(w, s, 'dead'); continue; }
    if (s.phase !== 1 || w.tick < s.startTick) continue;
    if (u.groggy > 0 || u.airborne > 0 || u.stun > 0) { cancelDash(w, s, 'interrupted'); continue; }   // 경직·공중·그로기: 더 못 달림(슈퍼아머 없음)
    for (const o of w.dashes) {   // ① 돌진끼리(경로 타격보다 먼저 본다 — 마주 달리면 «맞힘»이 아니라 «충돌»): 다른 진영 · 둘 다 달리는 중 · 몸이 닿음(반경 합 + 0.3 ≥ 경로 판정 반폭) → 둘 다 중단(먼저 성립한 타격은 그대로)
      if (o === s || o.phase !== 1 || w.tick < o.startTick) continue; const v = w.units[o.id]; if (v.team === u.team || v.state === 'dead') continue;
      const dx = v.x - u.x, dz = v.z - u.z, r = w.rules.unitTypes[u.type].radius + w.rules.unitTypes[v.type].radius + 0.3;
      if (dx * dx + dz * dz <= r * r) { w.events.push({ t: w.tick, type: 'dashClash', a: u.id, b: v.id, x: (u.x + v.x) / 2, z: (u.z + v.z) / 2 }); cancelDash(w, s, 'clash'); cancelDash(w, o, 'clash'); break; }
    }
    if (s.phase !== 1) continue;
    const air = def.airborneSec ? secToTicks(def.airborneSec, 1) : 0, maxMass = def.airborneMaxMass ?? 0;
    for (const o of pathTargets(w, u.px, u.pz, u.x, u.z, def.radius, u.team, s.hit, grid)) {   // ② 이번 틱 지나간 선분에 들어온 상대편(이미 맞힌 적 제외)   // 이번 틱 지나간 선분에 들어온 상대편(이미 맞힌 적 제외)
      s.hit.push(o.id);
      const ut = w.rules.unitTypes[o.type];
      applyHit(w, u, o, def.dmg, def.postureDmg, def.knockback, 'deputy', 0, air && ut.mass <= maxMass ? air : 0, false, def.id);
      w.events.push({ t: w.tick, type: 'dashHit', id: u.id, target: o.id });
      if (o.role !== 'soldier') {   // 기사급을 맞힘: 그 기사가 진행 중인 기술(기 모으기·도약 중 필살기 · 달리는 돌진)을 끊는다
        const k = o.role === 'deputy' ? w.deputyIds.indexOf(o.id) : -1; if (k >= 0 && w.deputyCasts[k]) cancelCast(w, k, 'struck');
        const od = dashOf(w, o); if (od && od.phase === 1) cancelDash(w, od, 'struck');
        // 아군 관통 돌진에 맞은 적 기사의 필살기 예고 = 시전 차단(Round 21 C) · 아레나(v0)는 양 팀 모두(상대 팀의 돌진)
        if (w.enemyUlts.length && (u.team === 0 || w.rules.arena?.enabled)) breakUlt(w, o, u, 'dash');
      }
    }
    if (w.tick >= s.arriveTick) {   // ③ 종점: 반경 안 상대편(경로에서 맞힌 적 제외)에게 약한 충격 → 호흡
      let endHits = 0; const er = def.endRadius ?? 0, eair = def.endAirborneSec ? secToTicks(def.endAirborneSec, 1) : 0;
      if (er > 0) { const found: [number, number][] = []; grid.query(u.x, u.z, er + 0.6, id => { const o = w.units[id]; if (o.team === u.team || o.state === 'dead' || s.hit.includes(o.id)) return; const dx = o.x - u.x, dz = o.z - u.z, r = er + w.rules.unitTypes[o.type].radius; if (dx * dx + dz * dz <= r * r) found.push([dx * dx + dz * dz, o.id]); }); found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        for (const [, id] of found) { const o = w.units[id]; s.hit.push(o.id); applyHit(w, u, o, def.endDmg ?? 0, def.endPostureDmg ?? 0, def.endKnockback ?? 0, 'deputy', 0, eair && w.rules.unitTypes[o.type].mass <= maxMass ? eair : 0, false, def.id + ':end'); endHits++; } }
      s.phase = 2; s.until = w.tick + secToTicks(def.recoverSec ?? 0, 0);
      w.events.push({ t: w.tick, type: 'dashEnd', id: u.id, d: s.d, hits: s.hit.length - endHits, endHits, x: u.x, z: u.z });
    }
  }
  for (let i = w.dashes.length - 1; i >= 0; i--) {   // ④ 호흡 끝 → 지운다 · 부관은 동행(지휘관 곁 자기 자리)으로 복귀 · 적은 재사용 대기
    const s = w.dashes[i]; if (s.phase !== 2 || w.tick < s.until) continue;
    const u = w.units[s.id]; w.dashes.splice(i, 1);
    if (u.state === 'dead') continue;
    const ut = w.rules.unitTypes[u.type]; if (ut.autoDash) u.dashCd = secToTicks(ut.autoDash.cooldownSec, 1);
    if (u.role === 'deputy') {
      if (u.cmd === 4 && w.rules.deputy.lead?.enabled) { u.target = -1; w.events.push({ t: w.tick, type: 'dashReturn', id: u.id, d: s.d }); }   // 위임 중(Round 17 C 시험 규칙): 지휘관이 아니라 맡은 전선으로 복귀 — cmd 4 그대로
      else { u.cmd = 0; u.cmdUnit = -1; u.cmdSquad = -1; u.stance = 0; u.target = -1; w.events.push({ t: w.tick, type: 'dashReturn', id: u.id, d: s.d }); }   // 호위·파견 중 = 옛 규칙(지휘관 곁으로)
    }
  }
}

/** 적 장창 기사 자동 돌진(Round 13 시연·시험용 적 AI — 게임 규칙 아님): autoDash 가 있는 유닛이 재사용 가능·행동 가능이고 range 안에 상대 기사급(지휘관·부관)이 있으면 그쪽으로(가장 가까운 것) 돌진. */
function tickAutoDash(w: World): void {
  const idx = w.rules.deputy.skills.findIndex(k => k.effect === 'pathStrike'); if (idx < 0) return;
  for (const u of w.units) {
    const A = w.rules.unitTypes[u.type].autoDash; if (!A || (w.rules.enemyUlt?.enabled && w.rules.unitTypes[u.type].enemyUlt) || u.state === 'dead' || u.dashCd > 0 || u.groggy > 0 || u.airborne > 0 || u.stun > 0 || dashOf(w, u)) continue;
    let best: Unit | null = null, bd = A.range * A.range;
    for (const o of w.units) { if (o.team === u.team || o.state === 'dead' || o.role === 'soldier') continue; const dx = o.x - u.x, dz = o.z - u.z, d2 = dx * dx + dz * dz; if (d2 < bd) { bd = d2; best = o; } }
    if (!best || bd < A.minDist * A.minDist) continue;
    startDash(w, u, idx, best.x, best.z, -1, 0);
  }
}

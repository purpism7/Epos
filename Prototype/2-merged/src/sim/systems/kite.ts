// 사격 유닛 공통 «제한적 후퇴»(Round 27 PART F, 제제 결정): 소서리스(caster)·궁수(projectile) — 아군·적 같은 규칙.
//   목적: 근접한 적에게 무방비로 붙잡히지 않되, 계속 도망만 치지 않는다 — 적이 startDist 안이면 stopDist 까지(한 번에 stepMax 까지) 짧게 물러난 뒤 쿨타임(cooldownSec) 동안 다시 재지 않는다(진동 방지: 시작 1.2 < 종료 2.0 간격).
//   언제 못 물러나나: 소서리스 캐스팅 중(시전 유지 — 방해는 기존 규칙) · 궁수 장전(atkWind) 중(발사 중복·재장전 손실 없음) · 그로기·경직·공중·회피 · 이동 명령·전법 중.
//   어디로: 가장 가까운 위협의 반대 방향 → 안 되면 ±45° → ±90°. 후보 자리는 전장 안(0.5 여유)·다른 유닛과 안 겹침(반지름 합 + 0.1)·다른 적에게 더 가까워지지 않음. 안전한 자리가 없으면 안 움직이고 쿨타임만(무리한 반복 없음).
//   순수·결정론: 격자 순회 + id 동점. 수치는 rules.combat.kite(없음 = 없음 → 옛 리플레이 그대로).
import type { World } from '../types.ts';
import type { Grid } from '../grid.ts';
import { secToTicks } from '../time.ts';
import { dist2 } from './targeting.ts';
import { arenaKiteDist } from './disposition.ts';

/** 둘레 dist 안에 살아 있는 적이 있나(후퇴 직후 «자리로 돌아가기»가 적에게 다시 다가가지 않게 — movement 가 읽는다). */
export function threatWithin(w: World, u: { id: number; team: number; x: number; z: number }, grid: Grid, dist: number): boolean {
  let found = false; grid.query(u.x, u.z, dist, id => { if (found || id === u.id) return; const o = w.units[id]; if (o.team !== u.team && o.state !== 'dead' && dist2(u.x, u.z, o.x, o.z) <= dist * dist) found = true; }); return found;
}

function nearestFoeWithin(w: World, u: { id: number; team: number; x: number; z: number }, grid: Grid, dist: number): number {
  let best = -1, bd = dist * dist; grid.query(u.x, u.z, dist, id => { if (id === u.id) return; const o = w.units[id]; if (o.team === u.team || o.state === 'dead') return; const d = dist2(u.x, u.z, o.x, o.z); if (d < bd || (d === bd && id < best)) { bd = d; best = id; } }); return best;
}

export function tickKite(w: World, grid: Grid): void {
  const K = w.rules.combat.kite; if (!K?.enabled) return;
  const R = w.rules, B = R.battle, cd = secToTicks(K.cooldownSec, 1), c45 = Math.sqrt(0.5);
  for (const u of w.units) {
    if (u.state === 'dead') { u.kite = 0; continue; }
    const ut = R.unitTypes[u.type]; if (!ut.caster && !ut.projectile) continue;
    if (u.kiteCd > 0) u.kiteCd--;
    if (u.kite > 0) {   // 물러나는 중: 자리에 닿았거나 시간이 다 되면 끝 → 쿨타임
      u.kite--; if (u.kite === 0 || dist2(u.x, u.z, u.kiteX, u.kiteZ) < 0.0025) { u.kite = 0; u.kiteCd = cd; }   // 0.05 안 = 도착
      continue;
    }
    if (u.kiteCd > 0 || u.groggy > 0 || u.stun > 0 || u.airborne > 0 || u.dodge > 0 || u.ord === 1 || u.buffs.length) continue;
    // 아레나(v0) 후방 유지 원거리 = 성향 거리(사거리 × 비율) · 물러서는 중 = 안 함([0, 0]) · 그 밖(무쌍 포함) = 규칙 표 거리
    const ak = arenaKiteDist(w, u), startDist = ak ? ak[0] : K.startDist, stopDist = ak ? ak[1] : K.stopDist;
    // 위협이 사라지면 «갇힘» 해제(Round 28)
    if (u.kiteStuck && nearestFoeWithin(w, u, grid, startDist) < 0) u.kiteStuck = 0;
    if (ut.caster && u.cast > 0) continue;                 // 캐스팅은 유지(F-05)
    if (ut.projectile && u.atkWind > 0) continue;          // 장전 중엔 안 움직임(F-06)
    let tid = -1, td = startDist * startDist;
    grid.query(u.x, u.z, startDist, id => { const o = w.units[id]; if (o.team === u.team || o.state === 'dead') return; const d = dist2(u.x, u.z, o.x, o.z); if (d < td || (d === td && id < tid)) { td = d; tid = id; } });
    if (tid < 0) { u.kiteStuck = 0; continue; }
    const o = w.units[tid], d = Math.sqrt(td); let ax: number, az: number;
    if (d < 1e-6) { ax = -u.facing; az = 0; } else { ax = (u.x - o.x) / d; az = (u.z - o.z) / d; }
    const need = Math.min(K.stepMax, Math.max(0, stopDist - d));
    if (need < 0.15) { u.kiteCd = cd; continue; }
    // 반대 → ±45° → ±90°. 아레나 팀 1 은 회전 순서를 거울로(−45°·−90° 먼저): 두 팀은 좌우 거울 자리에 서므로, 같은 순서로 돌리면
    // 한 팀은 늘 z 아래로, 다른 팀은 늘 z 위로 비켜 거울 판이 기울었다(검토 실측: 창 기사 후방 유지 거울 1000판 팀 0 56.1%). 무쌍은 옛 순서 그대로.
    const r45: [number, number] = [ax * c45 - az * c45, ax * c45 + az * c45], l45: [number, number] = [ax * c45 + az * c45, -ax * c45 + az * c45];
    const r90: [number, number] = [-az, ax], l90: [number, number] = [az, -ax];
    const cands: [number, number][] = R.arena?.enabled && u.team === 1 ? [[ax, az], l45, r45, l90, r90] : [[ax, az], r45, l45, r90, l90];
    for (const [cx, cz] of cands) {
      const px = u.x + cx * need, pz = u.z + cz * need;
      if (Math.abs(px) > B.halfW - 0.5 || Math.abs(pz) > B.halfD - 0.5) continue;   // 전장 경계
      let occ = false, nearest = Infinity;
      grid.query(px, pz, Math.max(stopDist, ut.radius + 0.9), id => {
        if (id === u.id) return; const q = w.units[id]; if (q.state === 'dead') return; const dd = dist2(px, pz, q.x, q.z);
        const rr = ut.radius + R.unitTypes[q.type].radius + 0.1; if (dd < rr * rr) occ = true;   // 그 자리에 누가 있다(아군 전열을 밀지 않음)
        if (q.team !== u.team && dd < nearest) nearest = dd;
      });
      if (occ || nearest < td) continue;   // 겹치거나 다른 적에게 더 가까워지면 버림
      const sp = ut.speed * (R.combat.move?.walkMul ?? 1);
      u.kite = Math.min(60, secToTicks(need / Math.max(0.1, sp), 1) + 2); u.kiteX = px; u.kiteZ = pz; u.kiteStuck = 0; u.secUsed = 0;   // 새 후퇴 = 보조 공격 1회 다시 허용(Round 28)
      w.events.push({ t: w.tick, type: 'kite', id: u.id, x: px, z: pz, threat: tid });
      break;
    }
    if (u.kite === 0) { u.kiteCd = cd; if (w.rules.combat.secondary?.enabled) u.kiteStuck = 1; }   // 안전한 자리 없음 → 쿨타임만(무리한 이동 반복 금지) + «갇힘» 표시(제자리 보조 공격 조건, Round 28 — 보조 공격이 켜졌을 때만 기록해 끄면 Round 27 해시 그대로)
  }
}

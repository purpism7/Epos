// 표적 찾기 — 병사마다 엇갈린 주기(retargetSec)로 «둘레(aggroRange) 안 가장 가까운 적»을 고른다. 같은 거리면 id 작은 쪽(결정론).
// 찾아가기(combat.seek, 제제 피드백 7 «지금은 남은 적이 있어도 앞으로만 가더라고요», 2026-10-11 — 병사 자동 교전 확정과 함께):
//   병사·적 기사가 둘레에 적이 없고 «자기 줄 앞에 남은 적도 없으면» 남은 적 가운데 하나를 표적으로 삼아 찾아간다(이동은 movement 의 chase).
//   · 줄 앞에 적이 있으면 옛 방식(줄 따라 전진)으로 부딪힌다 — 개전 행군은 그대로(적대검증: 처음부터 찾아가면 개전이 통째로 바뀜).
//   · 고르는 값 = 거리² + seekCrowdCost × (이미 그 적을 쫓는 수)² — 남은 적 하나에 수십 명이 몰리지 않게(적대검증: 21명이 한 명을 쫓음).
//   · 넓은 탐색은 유닛마다 정해진 틱(id 로 엇갈림)에만 — 모두 같은 틱에 몰려 순간 부하가 튀던 것 방지(적대검증: 병사 3,000명에서 최대 145ms).
//   끄면(seek=false) 옛 방식과 똑같다 — 표적 없이 자기 줄을 따라 전진, 멀어진 표적은 (loseTargetMul 배)² 밖에서 바로 놓침.
import type { Unit, World } from '../types.ts';
import type { Grid } from '../grid.ts';
import { secToTicks } from '../time.ts';
import { leaderOf } from './orders.ts';
import { ultOf } from './enemyUlt.ts';

const scratch = new WeakMap<World, Int32Array>();   // 적마다 «쫓는 수» — 틱마다 다시 셈(시뮬 상태 아님)

export function updateTargets(w: World, grid: Grid): void {
  const C = w.rules.combat, period = secToTicks(C.retargetSec, 1), seekOn = C.seek === true;
  const lose = C.loseTargetMul ?? 1.5, lose2 = lose * lose, crowd = C.seekCrowdCost ?? 0;
  // 찾아가기 준비(이번 틱 한 번): 줄마다 «앞에 남은 적» 판정용 극값 · 적마다 지금 쫓는 수
  let up1Max = -Infinity, lo1Max = -Infinity, up0Min = Infinity, lo0Min = Infinity;   // 팀1(적)의 줄별 가장 오른쪽 x · 팀0(아군)의 줄별 가장 왼쪽 x
  let chasers: Int32Array | null = null;
  if (seekOn) {
    chasers = scratch.get(w) ?? null;
    if (!chasers || chasers.length < w.units.length) { chasers = new Int32Array(w.units.length); scratch.set(w, chasers); }
    chasers.fill(0);
    for (const o of w.units) {
      if (o.state === 'dead') continue;
      if (o.target >= 0) chasers[o.target]++;
      if (o.team === 1) { if (o.z >= 0) { if (o.x > up1Max) up1Max = o.x; } else if (o.x > lo1Max) lo1Max = o.x; }
      else { if (o.z >= 0) { if (o.x < up0Min) up0Min = o.x; } else if (o.x < lo0Min) lo0Min = o.x; }
    }
  }
  const engOn = C.engageEvent === true, engReset = secToTicks(C.engageResetSec ?? 6, 1);   // 조우 이벤트(Round 26 A-04)
  const sqAim = C.squadAim === true ? new Map<number, [number, number]>() : null;   // 분대 사격: 부대 궁수 한가운데(틱마다 한 번)
  if (sqAim) for (const o of w.units) { if (o.state === 'dead' || !w.rules.unitTypes[o.type].projectile || o.squad < 0) continue; const e = sqAim.get(o.squad) ?? [0, 0]; e[0] += o.x; e[1] += o.z; sqAim.set(o.squad, e); const n = (sqAim.get(-1000 - o.squad) ?? [0, 0]); n[0]++; sqAim.set(-1000 - o.squad, n); }
  for (const u of w.units) {
    if (u.state === 'dead' || u.groggy > 0 || u.airborne > 0) continue;
    // 아레나 기사(성향 있음 — v0): 표적은 systems/disposition.ts 가 정한다
    if (u.disp >= 0) continue;
    if (u.ord === 1) { u.target = -1; continue; }   // 이동 명령 중엔 표적을 잡지 않는다(도착하면 다시 고름)
    if (w.enemyUlts.length && ultOf(w, u)) continue;   // 필살기 예고 중(Round 21 C): 표적 그대로(조준점은 이미 고정)
    if (u.role === 'deputy' && u.cmd === 2) { const ft = w.units[u.cmdUnit]; u.target = ft && ft.state !== 'dead' ? ft.id : -1; continue; }   // 부관 공격 명령: 지정한 적
    const t = u.target >= 0 ? w.units[u.target] : null;
    const ut = w.rules.unitTypes[u.type];
    const seeker = seekOn && (u.role === 'soldier' || u.role === 'knight');
    // 멀어진 표적: 옛 방식은 (loseTargetMul 배)² 밖이면 바로 놓침. 찾아가기는 놓치지 않고 다음 주기에 다시 고른다.
    const F = w.rules.deputy.formation, L = w.rules.deputy.lead;
    // 기준점(anchor): 호위 중 부관(Round 15) = 지휘관 둘레 engageRange · 위임 통솔 부관(Round 17 C) = 전선 기준점 둘레 attackLeash/defendLeash · 위임 분대 병사 = 분대장의 기준점(방어 태세는 그 밖 표적을 놓는다 strict · 공격 태세는 attackSeek 안을 찾아감)
    let anc: { x: number; z: number; r: number } | null = null, strict = false, pressOn = false;
    if (u.role === 'deputy' && u.cmd === 0 && F?.enabled === true && F.engageRange !== undefined && u.team === 0) { const c = w.units[w.commanderId]; anc = { x: c.x, z: c.z, r: F.engageRange }; }   // 호위 중 부관: 지휘관 둘레 — 자기 탐지 거리(2.5)가 짧아 뒤에서 방관하던 것
    else if (u.role === 'deputy' && u.cmd === 4 && L?.enabled) { anc = { x: u.cmdX, z: u.cmdZ, r: u.stance === 1 ? L.defendLeash : L.attackLeash }; strict = u.stance === 1; }
    else if (u.role === 'soldier' && u.team === 0 && L?.enabled) { const ld = leaderOf(w, u.squad); if (ld) { if (ld.stance === 1) { anc = { x: ld.cmdX, z: ld.cmdZ, r: L.defendLeash }; strict = true; } else pressOn = true; } }
    const ownLost = !seeker && !!t && dist2(u.x, u.z, t.x, t.z) > ut.aggroRange * ut.aggroRange * lose2;   // `**` 는 구현 근사라 금지
    const lost = !t || t.state === 'dead' || (ownLost && !(anc && dist2(anc.x, anc.z, t.x, t.z) <= anc.r * anc.r * lose2)) || (strict && !!t && dist2(anc!.x, anc!.z, t.x, t.z) > anc!.r * anc!.r);   // 기준점 둘레 안 표적은 자기 탐지 밖이어도 안 놓침 · 방어 태세는 기준점 밖 표적을 놓는다(무리한 추격 억제)
    if (!lost && u.retarget > 0) continue;
    const phase = (w.tick + u.id) % period;
    u.retarget = seeker ? period - phase : period;   // 찾아가는 병사는 id 로 엇갈린 틱에 다시 고른다
    let best = -1, bd = ut.aggroRange * ut.aggroRange;
    let ox0 = u.x, oz0 = u.z;   // 거리 기준점: 보통 자기 자리 · 분대 사격이면 부대 궁수 한가운데(같은 부대가 비슷한 쪽을 쏜다)
    if (sqAim && ut.projectile && u.squad >= 0) { const e = sqAim.get(u.squad), n = sqAim.get(-1000 - u.squad); if (e && n && n[0] > 0) { ox0 = e[0] / n[0]; oz0 = e[1] / n[0]; } }
    grid.query(u.x, u.z, ut.aggroRange, id => {
      const o = w.units[id]; if (o.team === u.team || o.state === 'dead') return;
      const d = dist2(ox0, oz0, o.x, o.z);
      if (d < bd || (d === bd && id < best)) { bd = d; best = id; }
    });
    if (strict && best >= 0 && dist2(anc!.x, anc!.z, w.units[best].x, w.units[best].z) > anc!.r * anc!.r) best = -1;   // 방어 태세: 자기 탐지 안이어도 기준점 밖 적은 안 잡는다
    if (anc && best < 0 && !(strict && u.role === 'soldier')) {   // 호위 교전(Round 15)·위임 부관(Round 17): 자기 탐지 안에 적이 없으면 기준점 둘레 r 안의 적 가운데 자기에게 가장 가까운 것(id 순) — 원거리 부관의 넓은 탐지는 그대로
      const er = anc.r, er2 = er * er, ax = anc.x, az = anc.z; let bd2 = Infinity;
      grid.query(ax, az, er, id => { const o = w.units[id]; if (o.team === u.team || o.state === 'dead' || dist2(ax, az, o.x, o.z) > er2) return; const d = dist2(u.x, u.z, o.x, o.z); if (d < bd2 || (d === bd2 && id < best)) { bd2 = d; best = id; } });
    }
    if (best < 0 && pressOn && seeker && phase === 0) {   // 공격 태세 분대 병사(Round 17 C «이 전선을 밀어붙여라»): 줄 앞 판정 없이 분대 한가운데(분대장 기준점) attackSeek 안의 남은 적을 찾아간다(몰림 비용 같음)
      const ld = leaderOf(w, u.squad)!, sr = L!.attackSeek, sr2 = sr * sr; let fd = Infinity;
      for (const o of w.units) { if (o.team === u.team || o.state === 'dead' || dist2(ld.cmdX, ld.cmdZ, o.x, o.z) > sr2) continue; const c = chasers![o.id], d = dist2(u.x, u.z, o.x, o.z) + crowd * c * c; if (d < fd) { fd = d; best = o.id; } }
      if (best >= 0) chasers![best]++;
    }
    if (best < 0 && seeker && phase === 0 && !strict) {
      const upper = u.homeZ >= 0;   // 자기 줄 = homeZ 쪽(처음엔 무리의 줄과 같다)
      const ahead = u.team === 0 ? (upper ? up1Max : lo1Max) > u.x : (upper ? up0Min : lo0Min) < u.x;
      if (!ahead) {   // 자기 줄 앞이 비었다 → 남은 적 가운데 (거리² + 몰림 비용) 가장 작은 적(id 순회 — 결정론)
        let fd = Infinity;
        for (const o of w.units) {
          if (o.team === u.team || o.state === 'dead') continue;
          const c = chasers![o.id], d = dist2(u.x, u.z, o.x, o.z) + crowd * c * c;
          if (d < fd) { fd = d; best = o.id; }
        }
        if (best >= 0) chasers![best]++;
      }
    }
    u.target = best;
    if (engOn && (u.role === 'knight' || u.role === 'deputy')) {   // 조우(Round 26 A-04 → Round 27 G-02 두 사건으로): 기사급이 반대편 기사급(지휘관·기사·부관)을 «표적으로 잡았거나 둘레(aggroRange) 안에서 마주치면» 발견 1번(같은 상대 재발견은 관계가 끊긴 지 engageResetSec 뒤 — 병사가 더 가까워 표적은 병사여도 알아본다, 실측: 표적만 보면 60초에 0~3번) · 실제 표적으로 삼으면 교전 의사 1번
      const isK = (o: Unit) => o.role === 'commander' || o.role === 'knight' || o.role === 'deputy';
      let cand = best >= 0 && isK(w.units[best]) ? best : -1;
      if (cand < 0) { let cd = ut.aggroRange * ut.aggroRange; grid.query(u.x, u.z, ut.aggroRange, id => { const o = w.units[id]; if (o.team === u.team || o.state === 'dead' || !isK(o)) return; const d = dist2(u.x, u.z, o.x, o.z); if (d < cd || (d === cd && id < cand)) { cd = d; cand = id; } }); }
      if (cand >= 0) {   // ① 발견(spot)
        if (cand !== u.engId || w.tick - u.engTick > engReset) w.events.push({ t: w.tick, type: 'spot', id: u.id, target: cand });
        u.engId = cand; u.engTick = w.tick;
      }
      if (best >= 0 && isK(w.units[best]) && u.stun === 0) {   // ② 교전 의사(challenge, Round 27 G-02): 그 기사급을 «실제 표적»으로 삼았을 때(공격·접근 시작) + 행동 가능(경직 아님 — 그로기·공중은 updateTargets 가 이미 건너뜀). 병사와 싸우면서 멀리 있는 지휘관을 도발하지 않는다
        if (best !== u.chId || w.tick - u.chTick > engReset) w.events.push({ t: w.tick, type: 'challenge', id: u.id, target: best });
        u.chId = best; u.chTick = w.tick;
      }
    }
  }
}

export const dist2 = (ax: number, az: number, bx: number, bz: number) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);

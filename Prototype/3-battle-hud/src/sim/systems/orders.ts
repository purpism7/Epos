// 병사·부관 지속 명령(제제 지휘 경험 개편, 2026-10-11).
// 1단계 — 병사 «이동»: Q 병사 명령 모드에서 땅을 찍으면 지휘 반경(orders.move.radius) 안 아군 병사가 그 자리로 간다.
//   · 대형: 지금 대형을 spreadMul 배로 좁혀 목적지 둘레에 선다(한 점에 다 몰리지 않게 — «너희는 저기로 가»).
//   · 가는 동안: 싸우지 않고 간다(전법 버프는 지운다). 도착(arriveDist) 또는 제한 시간이 지나면 명령 끝.
//   · 도착 뒤: 목적지 z 를 «자기 줄(homeZ)»로 삼고 기본 자동 교전(둘레 적 공격 · 줄 따라 전진 · 줄 앞이 비면 찾아가기).
//   · Order·쿨타임 없음(제제 지시 15: 명령하는 행위 자체가 재미 — 자원 때문에 명령을 아끼지 않게).
import { cancelDeputyApproach, cancelCast } from './tactics.ts';
import type { Unit, World } from '../types.ts';
import type { LeadRule, Rules } from '../rules.ts';
import { secToTicks } from '../time.ts';
import { freeSquads, resolveSquads, squadRule, squadSoldiers } from '../squads.ts';

/** 이동 명령의 «계획»(읽기만 — 상태를 바꾸지 않는다): 받을 병사와 각자의 목적지. 화면 미리보기(ghost)와 실제 명령이 같은 계산을 쓴다. 받을 병사가 없으면 null. */
/** 분대 규칙(Round 17 B)이면 squads(수동 선택 «0,2,13» · 없음 = 자동)를 풀어 «명령받을 분대 전체 병사»가 대상 — 반경 밖 분대원도 같은 명령(제제 2-2·5절). 대형은 옛 식 그대로(전체 한가운데 기준 spreadMul 배 — 분대끼리의 상대 자리도 같이 줄어 겹치지 않는다). squads/skipped/freed = 적용·제외·위임 해제 분대(이벤트·UI 용). */
export function planSoldierMove(w: World, x: number, z: number, squads?: string): { tx: number; tz: number; dest: { id: number; ox: number; oz: number }[]; squads: number[]; skipped: number[]; freed: number[] } | null {
  const M = w.rules.orders?.move; if (!M) return null;
  const c = w.units[w.commanderId]; if (c.state === 'dead') return null;
  const B = w.rules.battle, tx = Math.max(-B.halfW + 0.5, Math.min(B.halfW - 0.5, x)), tz = Math.max(-B.halfD + 0.5, Math.min(B.halfD - 0.5, z));
  const r2 = M.radius * M.radius, picked: number[] = [];
  let cx = 0, cz = 0, sq: number[] = [], skipped: number[] = [], freed: number[] = [];
  const S = squadRule(w);
  if (S) { const pk = resolveSquads(w, squads, S.radius); sq = pk.picked; skipped = pk.skipped; freed = pk.freed; for (const u of squadSoldiers(w, sq)) { picked.push(u.id); cx += u.x; cz += u.z; } }
  else for (const u of w.units) {
    if (u.team !== 0 || u.role !== 'soldier' || u.state === 'dead') continue;
    const dx = u.x - c.x, dz = u.z - c.z; if (dx * dx + dz * dz > r2) continue;
    picked.push(u.id); cx += u.x; cz += u.z;
  }
  if (!picked.length) return null;
  cx /= picked.length; cz /= picked.length;
  const dest = picked.map(i => { const u = w.units[i]; return { id: i, ox: Math.max(-B.halfW + 0.3, Math.min(B.halfW - 0.3, tx + (u.x - cx) * M.spreadMul)), oz: Math.max(-B.halfD + 0.3, Math.min(B.halfD - 0.3, tz + (u.z - cz) * M.spreadMul)) }; });
  return { tx, tz, dest, squads: sq, skipped, freed };
}

/** 이동 명령 내리기. 받은 병사가 없으면 false(명령 무효 — 정지 유지). squads = 수동 선택(Round 17 B, 없음 = 자동). */
export function issueSoldierMove(w: World, x: number, z: number, squads?: string): boolean {
  const M = w.rules.orders?.move; if (!M) return false;
  const plan = planSoldierMove(w, x, z, squads); if (!plan) return false;
  freeSquads(w, plan.freed);
  const id = w.orderSeq++, speedOf = (t: string) => w.rules.unitTypes[t].speed * M.speedMul;
  for (const { id: i, ox, oz } of plan.dest) {
    const u = w.units[i];
    const dist = Math.sqrt((ox - u.x) * (ox - u.x) + (oz - u.z) * (oz - u.z));
    u.ord = 1; u.ordX = ox; u.ordZ = oz; u.ordId = id; u.target = -1; u.buffs = []; u.atkWind = 0;
    u.ordUntil = w.tick + secToTicks(Math.max(M.minSec, dist / Math.max(0.1, speedOf(u.type)) * M.slackMul), 1);
  }
  w.events.push(squadRule(w) ? { t: w.tick, type: 'soldierOrder', id, kind: 'move', x: plan.tx, z: plan.tz, n: plan.dest.length, squads: plan.squads.length, skipped: plan.skipped.length } : { t: w.tick, type: 'soldierOrder', id, kind: 'move', x: plan.tx, z: plan.tz, n: plan.dest.length });   // 분대 규칙일 때만 분대 수·제외 수(옛 이벤트 해시 유지)
  return true;
}

/** 틱마다: 도착·시간 초과한 이동 명령을 끝낸다(목적지 z 를 새 자기 줄로). */
export function tickOrders(w: World): void {
  tickDeputies(w);
  const M = w.rules.orders?.move; if (!M) return;
  const a2 = M.arriveDist * M.arriveDist;
  for (const u of w.units) {
    if (u.ord !== 1) continue;
    if (u.state === 'dead') { u.ord = 0; continue; }
    const dx = u.ordX - u.x, dz = u.ordZ - u.z;
    if (dx * dx + dz * dz <= a2 || w.tick >= u.ordUntil) { u.ord = 0; u.homeZ = u.ordZ; u.retarget = 0; }
  }
}

// ── 2단계 — 부관 파견(R, 무료, 지휘 반경 제한 없음) · 3단계 — 통솔(표시만, 능력치 변화 없음) ──
// 찍은 대상이 명령을 정한다(게임 층이 골라 명령으로 보냄): 땅 = 이동·대기 · 적 = 공격 · 아군 병사 = 그 부대 호위 · 복귀 = 지휘관 곁 동행.
// 호위 중 부관이 부대 한가운데(leadRange) 안에 leadSec 동안 있으면 «통솔» 성립(lead 이벤트) — 이번 Human Gate 는 «내 기사가 저 부대를 맡았다»가 보이는지만.

/** d 번째 부관 유닛(스파이크 r-multi: world.deputyIds 에서 고른다 — count 1 이면 d=0 만 있다). 없으면 null. */
export function deputyUnit(w: World, d: number) { const id = w.deputyIds[d]; return id === undefined ? null : w.units[id]; }

/** d 번째 부관이 지휘관 뒤에서 따라다니는 자리(지휘관 기준 x·z 오프셋). 데이터 deputy.follow[d] 가 있으면 그것, 없으면 옛 상수(d=0: −1.2, −0.6 — 옛 해시 유지)에서 뒤로 한 줄씩(가정). */
/** 호위 자리(Round 13 역삼각형): deputy.formation 이 켜져 있으면 slots[d] = [앞(+)/뒤(−), 왼쪽(+)/오른쪽(−)] 을 지휘관 방향(head)으로 돌린 자리 · 없으면 옛 follow(전장 고정). head (1,0) 이면 옛 자리와 같은 축. */
export function escortSlot(rules: Rules, d: number, head: readonly [number, number]): [number, number] {
  const F = rules.deputy.formation; const local = F?.enabled ? F.slots[d] : undefined; if (!local) return followSlot(rules, d);
  const fx = head[0], fz = head[1], rx = -fz, rz = fx;   // right = (−fz, fx): head (1,0) → (0,1) = +z 쪽(옛 follow 의 두 번째 칸과 같은 방향)
  return [fx * local[0] + rx * local[1], fz * local[0] + rz * local[1]];
}

export function followSlot(rules: Rules, d: number): [number, number] {
  const f = rules.deputy.follow?.[d]; if (f) return [f[0], f[1]];
  return [-1.2 - Math.floor(d / 2), d % 2 === 1 ? 0.6 : -0.6];
}

/** 부대(무리 번호)의 살아 있는 병사 한가운데. 없으면 null. */
export function squadCentroid(w: World, si: number): [number, number] | null {
  let n = 0, x = 0, z = 0;
  for (const o of w.units) if (o.squad === si && o.role === 'soldier' && o.state !== 'dead') { n++; x += o.x; z += o.z; }
  return n ? [x / n, z / n] : null;
}

function endLead(w: World, d: number, u: World['units'][number]): void {
  if (u.lead >= 0) w.events.push({ t: w.tick, type: 'leadEnd', d, id: u.id, squad: u.lead });
  u.lead = -1; u.leadT = 0;
}

/** 분대 si 를 위임받아 통솔 중인 부관(cmd 4, 살아 있음) — 없으면 null. 병사·부관 행동(targeting·movement)이 «내 분대장»을 읽는 데 쓴다. */
export function leaderOf(w: World, si: number): Unit | null {
  if (!w.rules.deputy.lead?.enabled || si < 0) return null;
  for (const id of w.deputyIds) { const u = w.units[id]; if (u.state !== 'dead' && u.cmd === 4 && u.cmdSquad === si) return u; }
  return null;
}
/** 방어 태세 병사가 기준점 둘레에 머무르는 반경(holdDist + √병사수 × holdPerSoldier). */
export function holdRadius(L: LeadRule, n: number): number { return L.holdDist + Math.sqrt(Math.max(1, n)) * L.holdPerSoldier; }

export function issueDeputyOrder(w: World, d: number, kind: 'move' | 'attack' | 'escort' | 'return' | 'lead', x: number, z: number, target: number, stance = 0): boolean {
  const u = deputyUnit(w, d); if (!u || u.state === 'dead' || !w.rules.deputy.dispatch) return false;
  const B = w.rules.battle;
  if (u.appr >= 0) cancelDeputyApproach(w, d, 'replaced');   // 새 파견 명령이 이동 후 시전을 대신한다(기존 «최신 명령 우선», 환급 포함)
  if (w.deputyCasts[d] && w.tick < w.deputyCasts[d]!.chargeUntil) cancelCast(w, d, 'replaced');   // 기 모으기 중 새 명령 = 취소+환급(도약 시작 뒤엔 그대로 간다)
  const wasLead = u.cmd === 4;
  if (kind === 'lead') {   // 위임 통솔(Round 17 C): 아군 분대(살아 있는 병사 있음) · 다른 부관이 맡고 있었으면 그 부관은 그 자리 대기로(한 분대 = 분대장 하나) · 통솔은 즉시 성립(lead 이벤트) · 기준점 = 지금 분대 한가운데
    const L = w.rules.deputy.lead; if (!L?.enabled) return false;
    const sq = w.squads[target], c = sq && sq.team === u.team ? squadCentroid(w, target) : null; if (!c) return false;
    const other = leaderOf(w, target); if (other && other !== u) { const od = w.deputyIds.indexOf(other.id); endLead(w, od, other); other.cmd = 1; other.cmdX = other.x; other.cmdZ = other.z; other.cmdSquad = -1; other.stance = 0; }
    if (!(wasLead && u.cmdSquad === target)) endLead(w, d, u);
    u.cmd = 4; u.cmdSquad = target; u.cmdUnit = -1; u.stance = stance; u.cmdX = c[0]; u.cmdZ = c[1];
    if (u.lead !== target) { u.lead = target; u.leadT = 0; w.events.push({ t: w.tick, type: 'lead', d, id: u.id, squad: target }); }
    w.events.push({ t: w.tick, type: 'deputyOrder', d, id: u.id, kind, x: c[0], z: c[1], target, stance });
    return true;
  }
  if (wasLead) u.stance = 0;   // 다른 명령 = 위임 끝(endLead 는 아래 각 분기)
  if (kind === 'move') {
    endLead(w, d, u); u.cmd = 1; u.cmdX = Math.max(-B.halfW + 0.5, Math.min(B.halfW - 0.5, x)); u.cmdZ = Math.max(-B.halfD + 0.5, Math.min(B.halfD - 0.5, z)); u.cmdUnit = -1; u.cmdSquad = -1;
  } else if (kind === 'attack') {
    const t = w.units[target]; if (!t || t.team === u.team || t.state === 'dead') return false;
    endLead(w, d, u); u.cmd = 2; u.cmdUnit = target; u.cmdSquad = -1; u.target = target; u.cmdX = t.x; u.cmdZ = t.z;
  } else if (kind === 'escort') {
    const sq = w.squads[target], c = sq && sq.team === u.team ? squadCentroid(w, target) : null; if (!c) return false;
    if (u.cmd !== 3 || u.cmdSquad !== target) endLead(w, d, u);
    u.cmd = 3; u.cmdSquad = target; u.cmdUnit = -1; u.cmdX = c[0]; u.cmdZ = c[1];
  } else if (kind === 'return') {
    endLead(w, d, u); u.cmd = 0; u.cmdUnit = -1; u.cmdSquad = -1;
  } else return false;
  const cm = w.units[w.commanderId];
  w.events.push({ t: w.tick, type: 'deputyOrder', d, id: u.id, kind, x: u.cmd === 0 ? cm.x : u.cmdX, z: u.cmd === 0 ? cm.z : u.cmdZ, target });
  return true;
}

/** 틱마다(부관 전원, d 오름차순): 공격 대상이 죽으면 그 자리 대기 · 호위 부대 한가운데 갱신 · 통솔 진행. */
export function tickDeputies(w: World): void {
  const D = w.rules.deputy.dispatch; if (!D) return;
  for (let d = 0; d < w.deputyIds.length; d++) {
    const u = deputyUnit(w, d); if (!u) continue;
    if (u.state === 'dead') { if (u.lead >= 0) endLead(w, d, u); if (u.cmd === 4) { u.cmd = 0; u.cmdSquad = -1; u.stance = 0; } continue; }   // 쓰러진 분대장: 위임 관계 정리(분대는 자유 — 자동 선택으로 돌아감)
    if (u.cmd === 4) {   // 위임 통솔(Round 17 C): 분대가 전멸하면 끝(그 자리 대기) · 공격 태세는 기준점이 분대 한가운데를 따라감 · 방어 태세는 기준점 고정
      const c = squadCentroid(w, u.cmdSquad);
      if (!c) { endLead(w, d, u); u.cmd = 1; u.cmdX = u.x; u.cmdZ = u.z; u.cmdSquad = -1; u.stance = 0; continue; }
      if (u.stance === 0) { u.cmdX = c[0]; u.cmdZ = c[1]; }
      continue;
    }
    if (u.cmd === 2) {
      const t = w.units[u.cmdUnit];
      if (!t || t.state === 'dead') { u.cmd = 1; u.cmdX = u.x; u.cmdZ = u.z; u.cmdUnit = -1; }
      else { u.cmdX = t.x; u.cmdZ = t.z; }
    } else if (u.cmd === 3) {
      const c = squadCentroid(w, u.cmdSquad);
      if (!c) { endLead(w, d, u); u.cmd = 1; u.cmdX = u.x; u.cmdZ = u.z; u.cmdSquad = -1; continue; }
      u.cmdX = c[0]; u.cmdZ = c[1];
      if (u.lead < 0) {
        const dx = u.x - c[0], dz = u.z - c[1], d2 = dx * dx + dz * dz, r = D.leadRange;
        if (d2 <= r * r) {
          if (u.groggy === 0 && u.airborne === 0) u.leadT++;
          if (u.leadT >= secToTicks(D.leadSec, 1)) { u.lead = u.cmdSquad; w.events.push({ t: w.tick, type: 'lead', d, id: u.id, squad: u.lead }); }
        } else { const m = D.leadResetMul ?? 1.6; if (d2 > r * r * m * m) u.leadT = 0; }   // 시작 거리의 leadResetMul 배 밖으로 멀어지면 준비가 처음부터
      }
    }
  }
}

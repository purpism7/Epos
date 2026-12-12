// 전법(병사 명령, 3슬롯) · 부관 전용기(스매싱, Order 소모).
// 볼트 K4: «전법 = 판을 만드는 병사 명령 · 스매싱/부관 전용기 = 만들어진 판을 크게 거두는 명령 · 명령권(Order) = 부관 전용기 쪽 자원 · 전법과 Order는 별도 축».
// 전법은 지금 «병사 명령형(버프)» 한 가지다: 지휘관 반경 안 아군 병사에게 Buff 를 건다(움직임은 movement.ts, 타격은 combat.ts 가 buff 를 보고 처리).
// 새 전법: rules.json tactics.defs 한 줄(+slots). 새 kind 면 rules.ts TacticDef·types.ts Buff 의 kind 와 movement.ts·combat.ts 의 buff 분기.
// «즉발형»(지휘관이 바로 터뜨리는 기술 — 예: 밀쳐내기)은 버프 틀에 안 맞으니 castTactic 에서 kind 로 갈라 바로 applyHit 을 부른다(AI 수정성 시험 T6 실측).
import type { World, Unit } from '../types.ts';
import { dashOf, startDash } from './dash.ts';
import type { DeputySkillDef, DeputyEffect } from '../rules.ts';
import { secToTicks } from '../time.ts';
import { freeSquads, resolveSquads, squadCost, squadRule, squadSoldiers } from '../squads.ts';

/** 필살기 효과 종류 — 칸이 없으면 옛 규칙(범위 피해 = 스매싱). 접수·이동·기 모으기·취소·환급은 종류와 무관하게 공통, 실행(착탄)만 combat.ts 에서 종류별로 갈린다(Round 6). */
export const skillEffect = (def: DeputySkillDef): DeputyEffect => def.effect ?? 'areaDamage';
/** 지금 실행할 수 있는 효과 종류 — 예약만 된 종류(pathStrike)는 접수되지 않는다(미구현을 쓸 수 있는 것처럼 보이지 않게). */
const IMPLEMENTED: ReadonlySet<DeputyEffect> = new Set<DeputyEffect>(['areaDamage', 'areaHeal', 'areaShield', 'pathStrike']);   // pathStrike = 관통 돌진(Round 13 구현)
export const effectImplemented = (def: DeputySkillDef): boolean => IMPLEMENTED.has(skillEffect(def));

export function tacticDef(w: World, slot: number) {
  const id = w.slots[slot]?.id; return w.rules.tactics.defs.find(d => d.id === id) ?? null;
}

/** 조준점을 사거리 안으로 당긴다(range 0 = 지휘관 자리). */
function clampAim(w: World, x: number, z: number, range: number): [number, number] {
  const c = w.units[w.commanderId];
  if (range <= 0) return [c.x, c.z];
  const dx = x - c.x, dz = z - c.z, d = Math.sqrt(dx * dx + dz * dz);
  return d <= range ? [x, z] : [c.x + dx / d * range, c.z + dz / d * range];
}

/** squads(Round 17 B) = 수동 선택 분대 «0,2,13»(없음 = 자동). 분대 규칙이면 대상 = 적용 분대의 «모든» 병사(반경 밖 분대원 포함 — 제제 2-2) · 적용 분대 0 = 거부(정지 유지) · 비용 정책(orders.squad.cost): 쿨타임 배율 또는 Order(모자라면 거부 — 소비 없음). 규칙 없음 = 옛 병사 개별 반경. */
export function castTactic(w: World, slot: number, x: number, z: number, squads?: string): boolean {
  const s = w.slots[slot], def = tacticDef(w, slot);
  if (!s || !def || s.cd > 0) return false;
  const c = w.units[w.commanderId]; if (c.state === 'dead') return false;
  const [ax, az] = clampAim(w, x, z, def.range);
  let affected = 0;
  const r2 = def.radius * def.radius;
  const S = squadRule(w), pk = S ? resolveSquads(w, squads, S.radius) : null, cost = S && pk ? squadCost(S, pk.picked.length) : { cdMul: 1, order: 0 };
  if (pk && (pk.picked.length === 0 || w.order < cost.order)) return false;   // 받을 분대 없음 · Order 모자람 = 거부(정지 유지 — 이동 명령의 «받을 병사 없음»과 같은 뜻)
  const targets = pk ? squadSoldiers(w, pk.picked) : w.units;
  if (pk) freeSquads(w, pk.freed);   // 위임 분대를 직접 고르면 위임 해제(7-4)
  for (const u of targets) {
    if (u.team !== 0 || u.role !== 'soldier' || u.state === 'dead') continue;
    if (!pk) { const dx = u.x - c.x, dz = u.z - c.z; if (dx * dx + dz * dz > r2) continue; }
    if (u.ord === 1) { u.ord = 0; u.homeZ = u.ordZ; }   // 이동 중인 병사에게 전법 = 나중 명령이 이긴다: 이동을 끝내고(목적지 줄은 새 자기 줄) 전법을 따른다(적대검증: 이동·전법이 섞여 걷는 채로 돌파 타격)
    u.buffs = u.buffs.filter(b => b.kind !== def.kind);
    const delay = secToTicks(def.prepSec);
    u.buffs.push({ kind: def.kind, delay, ticks: delay + secToTicks(def.durationSec), x: def.kind === 'guardWall' ? u.x : ax, z: def.kind === 'guardWall' ? u.z : az, source: def.id });
    if (def.kind === 'charge') u.atkCd = 0;
    affected++;
  }
  s.cd = secToTicks(def.cooldownSec * cost.cdMul); s.cdTotal = s.cd;   // Round 21 A: 분대 수 배율(기본 cooldown 정책)이 적용된 전체 길이도 남긴다(화면 게이지용)
  if (cost.order > 0) { w.order -= cost.order; w.events.push({ t: w.tick, type: 'order', amount: -cost.order, reason: def.id, total: w.order }); }   // 시험 정책 order 일 때만(기본 none = 옛 그대로 Order 0)
  w.events.push(pk ? { t: w.tick, type: 'tactic', slot, tactic: def.id, x: ax, z: az, affected, squads: pk.picked.length, skipped: pk.skipped.length, cost: cost.order, cdMul: cost.cdMul } : { t: w.tick, type: 'tactic', slot, tactic: def.id, x: ax, z: az, affected });
  return true;
}

/** 부관 필살기(제제 2026-10-12 «부관 한 명 = 기술 슬롯 하나 — 그 기사의 필살기»): d 번째 부관(기본 0 = 옛 명령·옛 리플레이)이 자기 필살기를 쓸 수 있나. 부관마다 따로 날아간다(Order 는 공용). */
export function canDeputy(w: World, skill: number, d = 0): boolean {
  const id = w.deputyIds[d]; if (id === undefined) return false;
  const u = w.units[id], def = w.rules.deputy.skills[skill];
  return !!def && effectImplemented(def) && deputyUlt(w, d) === skill && w.order >= def.cost && !w.deputyCasts[d] && !dashOf(w, u) && u.state !== 'dead' && u.groggy === 0;   // 돌진 중(호흡 포함)엔 새 명령 없음(Round 13)   // 그 부관의 필살기만(Round 26 H-01: 필살기 없는 부관에게 스매싱을 잘못 주지 않는다)
}

/** d 번째 부관의 필살기 번호(skills 안) — unitTypes.*.ult(기술 id)로 고른다. 없으면 0(옛 규칙 = 스매싱), 부관이 없으면 −1. */
export function deputyUlt(w: World, d: number): number {
  const id = w.deputyIds[d]; if (id === undefined) return -1;
  const ult = w.rules.unitTypes[w.units[id].type].ult;
  if (ult !== undefined) return w.rules.deputy.skills.findIndex(s => s.id === ult);   // ult 가 적혀 있으면 그것만(없는 기술 이름 = 필살기 없음 −1 — 소서리스 «heal» 은 다음 단계)
  return w.rules.deputy.skills.length ? 0 : -1;   // ult 없음 = 옛 규칙(첫 기술)
}

/** 범위 안 «살아 있는 같은 편» — 보호막·회복의 대상 규칙 한 곳(id 순, 결정론). 화면 미리보기(present.ts)도 이 함수를 써서 «강조된 유닛 = 실제 적용 유닛»(제제 2026-10-20 버그 보고: 적이 강조됨). */
export function areaAllies(w: World, x: number, z: number, radius: number, team: number): Unit[] {
  const out: Unit[] = [], r2 = radius * radius;
  for (const u of w.units) { if (u.team !== team || u.state === 'dead') continue; const dx = u.x - x, dz = u.z - z; if (dx * dx + dz * dz <= r2) out.push(u); }
  return out;
}

/** 즉시 보호막(Round 6 베리어, 제제 2026-10-20 «위급할 때 바로»): 접수 틱에 범위 안 아군 전원에게 shield 를 준다(기존 값과 큰 쪽 유지 + 지속 갱신 — 시험 규칙). 이동·준비·도약·취소·환급 없음. */
function applyShield(w: World, def: DeputySkillDef, targets: Unit[], caster: Unit, d: number, x: number, z: number): void {
  const amt = def.shield ?? 0, until = w.tick + secToTicks(def.durationSec ?? 0, 1);
  w.events.push({ t: w.tick, type: 'deputySkill', by: caster.id, skill: def.id, x, z });
  for (const u of targets) { u.shield = Math.max(u.shield, amt); u.shieldUntil = Math.max(u.shieldUntil, until); w.events.push({ t: w.tick, type: 'shieldOn', id: u.id, amount: u.shield }); }
  w.events.push({ t: w.tick, type: 'deputyShield', d, skill: def.id, x, z, targets: targets.length, amount: amt * targets.length });
}

/** 필살기 명령 접수(Round 21 «이동 후 시전»): 목표를 전장 안으로만 자르고(끌어당기지 않음) · 시전 사거리 안이면 바로 시전 · 밖이면 이동 시작(Order 는 시전 때 소비). approach 규칙 없음 = 옛 castDeputy 그대로. */
export function startDeputyCast(w: World, skill: number, x: number, z: number, d = 0): boolean {
  const A = w.rules.deputy.approach, B = w.rules.battle;
  const tx = Math.max(-B.halfW + 0.5, Math.min(B.halfW - 0.5, x)), tz = Math.max(-B.halfD + 0.5, Math.min(B.halfD - 0.5, z));
  const u0 = w.units[w.deputyIds[d]], def0 = w.rules.deputy.skills[skill];
  if (skillEffect(def0) === 'areaShield') {   // 즉시 발동(베리어): 최대 명령 거리 밖·유효 아군 0 = 거부(Order 없음) · 아니면 접수 틱에 바로 적용
    const dx = tx - u0.x, dz = tz - u0.z; if (def0.commandRange !== undefined && dx * dx + dz * dz > def0.commandRange * def0.commandRange) return false;
    const targets = areaAllies(w, tx, tz, def0.radius, u0.team); if (targets.length === 0) return false;
    w.order -= def0.cost; w.events.push({ t: w.tick, type: 'order', amount: -def0.cost, reason: def0.id, total: w.order });
    applyShield(w, def0, targets, u0, d, tx, tz); return true;
  }
  if (skillEffect(def0) === 'pathStrike') {   // 관통 돌진(Round 13): 최대 명령 거리 밖·너무 가까움(0.5 미만) = 거부(Order 없음) · 아니면 접수 틱에 Order 를 내고 준비 자세 → 실제로 달린다
    const dx = tx - u0.x, dz = tz - u0.z; if (def0.commandRange !== undefined && dx * dx + dz * dz > def0.commandRange * def0.commandRange) return false;
    if (u0.appr >= 0) cancelDeputyApproach(w, d, 'replaced');
    if (!startDash(w, u0, skill, tx, tz, d, def0.cost)) return false;
    w.order -= def0.cost; w.events.push({ t: w.tick, type: 'order', amount: -def0.cost, reason: def0.id, total: w.order }); return true;
  }
  if (!A?.enabled) { castDeputy(w, skill, x, z, d); return true; }   // 옛 규칙: 좌표 그대로·castDeputy 가 Order 를 소비(옛 리플레이 유지)
  const u = u0, def = def0, dx = tx - u.x, dz = tz - u.z, d2 = dx * dx + dz * dz, near = def.radius + A.nearMargin;   // 시전 시작 거리 = 피해 범위 + 여유(«적용 범위 인근»)
  if (def.commandRange !== undefined && d2 > def.commandRange * def.commandRange) return false;   // 최대 명령 거리(Round 24): 넘으면 거부 — Order 소비 없음
  if (u.appr >= 0) cancelDeputyApproach(w, d, 'replaced');   // 옛 이동 시전은 교체(환급) 뒤 새 것을 받는다
  w.order -= def.cost; w.events.push({ t: w.tick, type: 'order', amount: -def.cost, reason: def.id, total: w.order });   // 접수 때 Order 소비(Round 24 확정)
  if (d2 <= near * near) { castDeputy(w, skill, tx, tz, d, def.cost); return true; }   // 범위 인근 = 이동 없이 그 자리에서 기 모으기
  u.appr = skill; u.apprX = tx; u.apprZ = tz; u.apprT = 0; u.apprPaid = def.cost; u.apprBest = Math.sqrt(d2); u.apprStall = 0;
  w.events.push({ t: w.tick, type: 'deputyApproach', d, id: u.id, skill: def.id, x: tx, z: tz });
  return true;
}

/** 환급(Round 24): 피해 판정 전 취소 → 낸 Order 의 refundFrac(한 번, 최대치 넘지 않게). */
function refund(w: World, paid: number, reason: string): number {
  const frac = w.rules.deputy.approach?.refundFrac ?? 0; if (paid <= 0 || frac <= 0) return 0;
  const amt = Math.min(Math.floor(paid * frac), Math.max(0, w.rules.order.max - w.order)); if (amt <= 0) return 0;
  w.order += amt; w.events.push({ t: w.tick, type: 'order', amount: amt, reason: 'refund:' + reason, total: w.order }); return amt;
}
export function cancelDeputyApproach(w: World, d: number, reason: 'dead' | 'timeout' | 'order' | 'replaced' | 'groggy' | 'tooFar' | 'blocked'): void {
  const u = w.units[w.deputyIds[d]]; const amt = refund(w, u.apprPaid, reason); u.appr = -1; u.apprT = 0; u.apprPaid = 0;
  w.events.push({ t: w.tick, type: 'deputyCastCancel', d, id: u.id, reason, refund: amt });
}
/** 기 모으기·도약 중 취소(피해 판정 전): 환급 + 진행 삭제. */
export function cancelCast(w: World, d: number, reason: 'dead' | 'replaced' | 'groggy' | 'struck'): void {
  const c = w.deputyCasts[d]; if (!c) return; const u = w.units[w.deputyIds[d]]; const amt = refund(w, c.paid, reason); w.deputyCasts[d] = null;
  w.events.push({ t: w.tick, type: 'deputyCastCancel', d, id: u.id, reason, refund: amt });
}

/** 틱마다(Round 24): 기 모으기 중 경직이면 시계 멈춤 · 그로기·사망이면 취소+환급 · 기 모으기가 끝나면 도약 시작(출발점 기록 + 이벤트). 착탄은 combat.ts. */
export function tickCasts(w: World): void {
  if (!w.rules.deputy.approach?.enabled) return;   // 옛 규칙 = 옛 진행(기 모으기·취소 없음)
  for (let d = 0; d < w.deputyCasts.length; d++) {
    const c = w.deputyCasts[d]; if (!c) continue; const u = w.units[w.deputyIds[d]];
    if (u.state === 'dead') { cancelCast(w, d, 'dead'); continue; }
    if (w.tick < c.chargeUntil) {
      if (u.groggy > 0) { cancelCast(w, d, 'groggy'); continue; }
      if (u.stun > 0 || u.airborne > 0) { c.chargeUntil++; c.landTick++; continue; }   // 경직·공중: 기 모으기 시계 멈춤(슈퍼아머 없음 — 맞는 건 그대로 맞는다)
      if (w.tick + 1 === c.chargeUntil) { c.sx = u.x; c.sz = u.z; if (skillEffect(w.rules.deputy.skills[c.skill]) === 'areaDamage') w.events.push({ t: w.tick, type: 'deputyLeap', d, id: u.id, x: c.x, z: c.z }); }   // 도약은 범위 피해(스매싱)만 — 회복은 제자리 시전(이벤트 없음)
    }
  }
}

/** 틱마다: 이동 중인 부관이 (range − stopMargin) 안에 들어오면 시전(Order 가 모자라면 취소) · 죽었거나 timeoutSec 넘기면 취소. 경직·그로기 중엔 멈춰 있다가 이어서 간다(기존 이동 규칙). */
export function tickApproach(w: World): void {
  const A = w.rules.deputy.approach; if (!A?.enabled) return;
  for (let d = 0; d < w.deputyIds.length; d++) {
    const u = w.units[w.deputyIds[d]]; if (u.appr < 0) continue;
    const def = w.rules.deputy.skills[u.appr];
    const cancel = (reason: 'dead' | 'timeout' | 'order' | 'blocked') => cancelDeputyApproach(w, d, reason);
    if (u.state === 'dead' || !def) { cancel('dead'); continue; }
    u.apprT++; if (u.apprT > secToTicks(A.timeoutSec, 1)) { cancel('timeout'); continue; }
    if (w.deputyCasts[d] || u.groggy > 0) continue;
    const dx = u.apprX - u.x, dz = u.apprZ - u.z, stop = def.radius + A.nearMargin;
    if (A.blockedSec !== undefined && u.stun === 0) {   // 경로 정체(Round 25): blockedSec 동안 0.3 도 못 가까워지면 취소 — 경직으로 멈춘 틱은 세지 않는다
      const dist = Math.sqrt(dx * dx + dz * dz); if (dist < u.apprBest - 0.3) { u.apprBest = dist; u.apprStall = 0; } else if (++u.apprStall > secToTicks(A.blockedSec, 1)) { cancel('blocked'); continue; }
    }
    if (dx * dx + dz * dz <= stop * stop) castDeputy(w, u.appr, u.apprX, u.apprZ, d, u.apprPaid);   // 도착 → 기 모으기 시작(Order 는 접수 때 냈음)
  }
}

/** 부관 필살기 — Order 를 쓰고, 그 부관이 조준점으로 달려가 예비동작 뒤 터진다(착탄은 combat.ts). */
export function castDeputy(w: World, skill: number, x: number, z: number, dIdx = 0, paid = -1): void {
  const d = w.units[w.deputyIds[dIdx]], def = w.rules.deputy.skills[skill], R = def.range;
  const dx = x - d.x, dz = z - d.z, dist = Math.sqrt(dx * dx + dz * dz);
  const [tx, tz] = dist <= R ? [x, z] : [d.x + dx / dist * R, d.z + dz / dist * R];   // approach 규칙이 있으면 여기 올 땐 이미 사거리 안(끌어당김 없음) · 옛 규칙(approach 없음)에서만 끌어당긴다
  d.appr = -1; d.apprT = 0; d.apprPaid = 0;
  const charge = w.rules.deputy.approach?.enabled ? secToTicks(def.chargeSec ?? 0, 0) : 0, chargeUntil = w.tick + charge;   // 기 모으기(Round 24) — approach 규칙 없으면 옛 즉시 도약
  w.deputyCasts[dIdx] = { skill, x: tx, z: tz, landTick: chargeUntil + secToTicks(def.windupSec, 1), chargeUntil, sx: d.x, sz: d.z, paid: paid < 0 ? def.cost : paid };
  w.events.push({ t: w.tick, type: 'deputySkill', by: d.id, skill: def.id, x: tx, z: tz });
  if (paid < 0) { w.order -= def.cost; w.events.push({ t: w.tick, type: 'order', amount: -def.cost, reason: def.id, total: w.order }); }   // 옛 규칙(approach 없음): 여기서 소비(이벤트 순서 = 옛 그대로: deputySkill → order)
}

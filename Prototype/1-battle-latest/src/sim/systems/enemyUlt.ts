// 적 기사 필살기(Round 21 C, 제제 확정 «적 기사 필살기 발동 3초 전 예고 · 2단계 예고 · 동시 시전 방지 · 유효한 강공격·스매싱 등으로 시전 차단 · 차단 = 미세 카메라 충격 + «시전 차단!» + 그로기 1.5초»):
// 기존 기술(deputy.skills 의 smash = 범위 피해 · lanceCharge = 관통 돌진)을 적 기사가 쓴다. unitTypes.*.enemyUlt = 기술 id. 일반 공격·강공격은 그대로(3초 대기 없음).
// 예고 = telegraphSec(3.0) 동안 제자리: 1단계(phase1Sec) 위험 인지(시전 자세·짧은 경고) → 2단계 위험 구체화(스매싱 = 조준점으로 도약하며 착탄 범위 · 돌진 = 경로 띠). 조준점은 시작 때 고정 — 마지막 순간 목표를 바꾸지 않는다(제제: «무조건 적중 금지»).
// 발동 = 기존 판정 재사용: 스매싱 착탄(areaStrike — 아군 스매싱과 같은 함수) · 관통 돌진(startDash, d = −1). 시뮬 틱으로 진행하므로 Q/E/R 정지 중엔 예고도 멈춘다.
// 동시 시전 방지: 예고 중이거나 적 기사의 돌진이 진행 중이면 다른 적 기사는 시작하지 않는다(취소·사망·차단·종료 뒤 허용). 적의 일반 공격·이동은 막지 않는다.
// 시전 차단(breakUlt) = 실제 타격만: 아군 기사급의 강공격(telegraph 동작) 적중 · 아군 스매싱 착탄 · 아군 관통 돌진 피격 · 강타(F). 키 입력만으로는 안 됨. 회피(범위 밖)는 시전을 취소시키지 않는다(그냥 빗나감).
//   차단되면: 예고 삭제 + 즉시 그로기 breakGroggySec(1.5 — 체간 그로기 2.5 와 다른 길이, posture 는 안 건드림) + 재사용 대기 + ultBreak 이벤트(화면: 미세 충격·«시전 차단!»). 체간 0 그로기·사망은 보통 취소(enemyUltEnd reason groggy/dead — 차단 피드백 없음).
// ⚠ 수치는 전부 첫 시험값(3.0 총 예고만 제제 확정 · 1·2단계 배분은 시험값).
import type { EnemyUlt, Unit, World } from '../types.ts';
import type { DeputySkillDef } from '../rules.ts';
import type { Grid } from '../grid.ts';
import { secToTicks } from '../time.ts';
import { areaStrike, areaTargets } from './combat.ts';
import { dashEnd, dashOf, startDash } from './dash.ts';
import { scoreTargets, ultDecision } from './disposition.ts';
import { deathsLast, HOLD_REASONS, MODE_RETREAT } from '../arena.ts';
import { comboFor, comboStrikeDef, fireCombo, foesIn, followDef } from './combo.ts';

export function enemyUltRule(w: World) { const R = w.rules.enemyUlt; return R?.enabled ? R : null; }
export function ultOf(w: World, u: Unit): EnemyUlt | null { if (!w.enemyUlts.length) return null; for (const e of w.enemyUlts) if (e.id === u.id) return e; return null; }
/** 예고 단계: 1 = 위험 인지 · 2 = 위험 구체화. */
export function ultPhase(w: World, e: EnemyUlt): 1 | 2 { return w.tick < e.phase2Tick ? 1 : 2; }
/** 다른 적 기사가 필살기를 쓰는 중인가(예고 중 · 적 기사 돌진 진행 중) — 동시 시전 방지. */
export function enemyUltBusy(w: World): boolean {
  if (w.enemyUlts.length) return true;
  for (const s of w.dashes) { const u = w.units[s.id]; if (u.team === 1 && u.role === 'knight' && s.d === -1) return true; }
  return false;
}

function endUlt(w: World, e: EnemyUlt, reason: 'cast' | 'break' | 'groggy' | 'dead'): void {
  const i = w.enemyUlts.indexOf(e); if (i >= 0) w.enemyUlts.splice(i, 1);
  const u = w.units[e.id]; const R = w.rules.enemyUlt!; u.ultCd = secToTicks(R.cooldownSec, 1);
  w.events.push({ t: w.tick, type: 'enemyUltEnd', id: e.id, skill: w.rules.deputy.skills[e.skill].id, reason });
}

/** 시전 차단(실제 타격이 있을 때만 부른다): 예고 삭제 + 그로기 1.5초 + 재사용 대기 + 이벤트. 예고 중이 아니면 아무 일도 없다. */
export function breakUlt(w: World, target: Unit, by: Unit, reason: 'heavy' | 'smash' | 'dash' | 'focus'): boolean {
  const R = enemyUltRule(w); if (!R) return false; const e = ultOf(w, target); if (!e || target.state === 'dead') return false;
  // 아레나: 발동 틱이 된 예고는 이미 터지는 중 — 끊지 못한다(같은 틱 동시 발동). 무쌍은 옛 규칙 그대로(강타 시네마틱 중엔 예고 시계가 안 가서 발동 틱이 지난 예고도 차단될 수 있다)
  if (w.rules.arena?.enabled && w.tick >= e.goTick) return false;
  const skill = w.rules.deputy.skills[e.skill].id;
  endUlt(w, e, 'break');
  const g = secToTicks(R.breakGroggySec, 1);
  target.groggy = Math.max(target.groggy, g); target.state = 'groggy'; target.atkWind = 0; target.atkStep = -1; target.atkTarget = -1; target.postureIdle = 0;   // 체간은 안 건드린다(체간 그로기와 다른 «차단 그로기») — 끝나면 기존 규칙대로 체간 회복
  w.events.push({ t: w.tick, type: 'groggy', id: target.id });
  w.events.push({ t: w.tick, type: 'ultBreak', id: target.id, by: by.id, skill, reason });
  return true;
}

/** 틱마다(이동 뒤·돌진 전): 시작 조건 → 2단계 진입 → 발동 · 취소. */
export function tickEnemyUlt(w: World, grid: Grid): void {
  const R = enemyUltRule(w); if (!R) return;
  // 진행 중인 예고 — 목록 사본을 돈다: 아레나(양 팀)에선 한쪽 필살기 착탄이 같은 틱에 상대 예고를 차단(목록에서 지움)할 수 있다(사본 없이 돌면 번호가 밀려 깨졌음 — 실측).
  // 이미 지워진 예고는 건너뜀. 무쌍(적만 예고)에선 중간에 지워지는 일이 없어 순서·결과가 옛 그대로.
  const live = w.enemyUlts.slice();
  if (w.rules.arena?.enabled) {
    // 아레나: 이 틱에 발동하는 필살기끼리는 «동시» — 먼저 처리된 쪽의 착탄이 같은 틱의 다른 발동을 끊거나(차단·그로기) 지우지 못하게, 발동할 것을 미리 정해 둔다
    // (모두 10초에 준비돼 같은 틱 시전이 흔하다 — 안 그러면 목록 뒤(나중에 넣은 팀 1)가 늘 먼저 터져 팀 0 발동을 끊었다, 실측).
    // 발동 차례는 팀(목록 순서)과 무관하게 고정한다: 범위 착탄(스매싱) 먼저 → 관통 돌진 출발, 같은 종류는 id 순(검토 지적 2026-11-02 — 목록 순서 그대로면
    // 스매싱이 «같은 틱에 막 출발한 돌진»을 끊느냐가 팀에 따라 갈렸다). ⚠ 가정: 그래서 같은 틱에 막 출발한 돌진은 같은 틱 스매싱에 끊기지 않는다(arena.json _source).
    // 같은 틱 앞 차례 착탄에 쓰러진 돌진 기사는 달리지 못한다 → 발동 취소(dead) — «쓰러진 기사가 돌진을 시작하는» 이벤트가 나오지 않게.
    const going = live.filter(e => { const u = w.units[e.id]; return w.tick >= e.goTick && u.state !== 'dead' && u.groggy === 0 && u.stun === 0 && u.airborne === 0; });
    going.sort((a, b) => ultRank(w, a) - ultRank(w, b) || a.id - b.id);
    const mark = w.events.length;
    for (const e of going) {
      const u = w.units[e.id], def = w.rules.deputy.skills[e.skill];
      if (u.state === 'dead' && ultRank(w, e) === 1) { endUlt(w, e, 'dead'); continue; }
      fireUlt(w, grid, e, u, def);
    }
    deathsLast(w, mark);
    // 나머지(아직 발동 틱이 아닌 예고): 옛 순서 그대로 — 위 착탄의 그로기·공중·쓰러짐을 이 틱에 반영(팀과 무관)
    for (let i = live.length - 1; i >= 0; i--) { const e = live[i]; if (going.includes(e) || !w.enemyUlts.includes(e)) continue; advanceUlt(w, grid, e); }
    // 아레나(v0): 양 팀 모두 · 팀마다 동시 시전 하나 · 표적 = 상대 팀 기사 · 시작 조건에 성향 정책(disposition.ultDecision)
    startArenaUlts(w, grid, R);
    return;
  }
  // 진행 중인 예고 — 목록 사본을 돈다(이미 지워진 예고는 건너뜀). 무쌍(적만 예고)에선 중간에 지워지는 일이 없어 순서·결과가 옛 그대로.
  for (let i = live.length - 1; i >= 0; i--) { const e = live[i]; if (!w.enemyUlts.includes(e)) continue; advanceUlt(w, grid, e); }
  // 시작: 재사용 가능 · 행동 가능 · 다른 적 기사가 쓰는 중이 아님 · range 안(minDist 보다는 멀리) 가장 가까운 아군 기사급(지휘관·부관)을 조준
  if (enemyUltBusy(w)) return;
  for (const u of w.units) {
    const sk = w.rules.unitTypes[u.type].enemyUlt; if (!sk || u.team !== 1 || u.state === 'dead' || u.ultCd > 0 || u.groggy > 0 || u.airborne > 0 || u.stun > 0 || dashOf(w, u)) continue;
    const skill = w.rules.deputy.skills.findIndex(k => k.id === sk); if (skill < 0) continue;
    const def = w.rules.deputy.skills[skill];
    let best: Unit | null = null, bd = R.range * R.range;
    for (const o of w.units) { if (o.team === u.team || o.state === 'dead' || (o.role !== 'commander' && o.role !== 'deputy')) continue; const dx = o.x - u.x, dz = o.z - u.z, d2 = dx * dx + dz * dz; if (d2 < R.minDist * R.minDist) continue; if (d2 < bd || (d2 === bd && best && o.id < best.id)) { bd = d2; best = o; } }   // minDist 보다 가까운 상대는 건너뛰고(붙어 있는 상대에겐 안 씀) 그다음 가까운 기사급
    if (!best) continue;
    if ((def.effect ?? 'areaDamage') === 'pathStrike' && !dashEnd(w, u, def, best.x, best.z)) continue;   // 돌진 종점이 너무 가까우면 접수 안 됨(기존 규칙)
    beginUlt(w, R, u, skill, best);
    return;   // 한 틱에 하나(동시 시전 방지)
  }
}

/** 예고 하나 진행: 쓰러짐·체간 그로기 = 취소 · 경직·공중 = 예고 시계 멈춤(슈퍼아머 없음 — 맞는 건 맞는다) · 2단계 진입 · 발동 틱이면 발동. */
function advanceUlt(w: World, grid: Grid, e: EnemyUlt): void {
  const u = w.units[e.id], def = w.rules.deputy.skills[e.skill];
  if (u.state === 'dead') { endUlt(w, e, 'dead'); return; }
  // 체간 0 그로기 = 보통 취소(차단 피드백 없음)
  if (u.groggy > 0) { endUlt(w, e, 'groggy'); return; }
  if (u.stun > 0 || u.airborne > 0) { e.phase2Tick++; e.goTick++; return; }
  if (w.tick === e.phase2Tick) { e.lx = u.x; e.lz = u.z; w.events.push({ t: w.tick, type: 'enemyUltPhase', id: e.id, skill: def.id, phase: 2, x: e.x, z: e.z }); }
  if (w.tick < e.goTick) return;
  fireUlt(w, grid, e, u, def);
}

/** 아레나 같은 틱 발동 차례: 0 = 범위 착탄(스매싱) · 1 = 관통 돌진. */
function ultRank(w: World, e: EnemyUlt): number { return (w.rules.deputy.skills[e.skill].effect ?? 'areaDamage') === 'pathStrike' ? 1 : 0; }

/** 발동: 기존 판정 재사용(조준점은 시작 때 고정) — 돌진은 예고를 지우고 출발 · 스매싱은 착탄 뒤 예고를 지움(옛 순서 그대로). */
function fireUlt(w: World, grid: Grid, e: EnemyUlt, u: Unit, def: DeputySkillDef): void {
  // 호응(9단계 연계 — arena.combo 켰을 때만, 아니면 빈 목록 = 옛 판 그대로): 누가 호응하나는 A 의 판정 «전» 자리·상태로 정하고, 호응 동작(따라 찍기)은 A 의 판정 «뒤»에 같은 틱에 친다
  // 넓히기 호응(특화 짝 «검 기사 필살기 → 마법 기사» 등)이 있으면 범위 타격 필살기의 범위가 넓어진다(관통 돌진엔 v0 에서 넓히기 효과 없음 — 이벤트만)
  const picks = comboFor(w, u, def);
  // 명세 맞춤(arena.combo.simul — 호응 명세 어긋난 곳 6 · 7): 따라 찍기 표적은 A 타격 «전»에 모은다(같은 틱 동시 — A 에 쓰러진 적도 판정) · 범위 표적 순서 = id 오름차순
  const C = w.rules.arena?.combo, simul = !!C?.simul && picks.some(p => p.action === 'follow');
  const pre = simul ? areaTargets(w, grid, u.team, e.x, e.z, followDef(C!, def).radius) : null;
  if ((def.effect ?? 'areaDamage') === 'pathStrike') { endUlt(w, e, 'cast'); if (startDash(w, u, e.skill, e.x, e.z, -1, 0)) fireCombo(w, grid, u, def, e.x, e.z, picks, null, pre); }
  else {
    const sdef = comboStrikeDef(w, def, picks), wide = sdef !== def ? { radius: sdef.radius, extra: foesIn(w, u.team, e.x, e.z, sdef.radius) - foesIn(w, u.team, e.x, e.z, def.radius) } : null;
    const hits = areaStrike(w, grid, u, sdef, e.x, e.z, !!C?.simul); w.events.push({ t: w.tick, type: 'ultLand', id: u.id, skill: def.id, x: e.x, z: e.z, hits }); endUlt(w, e, 'cast'); fireCombo(w, grid, u, def, e.x, e.z, picks, wide, pre);
  }
}

/** 예고 시작(무쌍·아레나 공통): 조준점 = 그 순간 표적 자리(고정) · 예비동작은 버림 · 이벤트. */
function beginUlt(w: World, R: NonNullable<ReturnType<typeof enemyUltRule>>, u: Unit, skill: number, best: Unit): void {
  const def = w.rules.deputy.skills[skill];
  const p1 = secToTicks(R.phase1Sec, 1), total = secToTicks(R.telegraphSec, 1);
  const e: EnemyUlt = { id: u.id, skill, x: best.x, z: best.z, startTick: w.tick, phase2Tick: w.tick + p1, goTick: w.tick + total, lx: u.x, lz: u.z };
  if (w.rules.threat) e.tg = best.id;   // 판단력의 첫 판(«나를 노렸다») — 규칙 있을 때만
  w.enemyUlts.push(e); u.atkWind = 0; u.atkStep = -1; u.atkTarget = -1; u.aimX = best.x; u.aimZ = best.z; u.facing = best.x >= u.x ? 1 : -1;
  w.events.push({ t: w.tick, type: 'enemyUlt', id: u.id, skill: def.id, x: best.x, z: best.z, target: best.id, ticks: total, phase1: p1 });
}

/** 아레나: 그 팀이 필살기를 쓰는 중인가(예고 중 · 그 팀 기사의 필살기 돌진 진행 중) — 팀마다 동시 시전 하나. */
export function teamUltBusy(w: World, team: number): boolean {
  for (const e of w.enemyUlts) if (w.units[e.id].team === team) return true;
  for (const s of w.dashes) { const u = w.units[s.id]; if (u.team === team && u.disp >= 0 && s.d === -1) return true; }
  return false;
}

/** 아레나 필살기 시작(v0): 팀마다(0 → 1) 쓰는 중이 아니면 id 순으로 첫 «쓸 수 있고 성향이 허락하는» 기사 하나.
 *  표적 = 지금 성향 표적이 사거리 안(minDist 이상)이면 그것 · 아니면 사거리 안 상대 기사 가운데 성향 점수(disposition.scoreTargets — 같은 축·가중치)가 가장 높은 기사(동점 id).
 *  (검토 반영 2026-11-02: 옛 대체 표적 «가장 가까운 기사»는 볼트 판단파이프라인 3단계 «표적을 별도 하드코딩 규칙으로 정하는 것 금지»와 어긋났다.) 물러서는 중엔 안 씀.
 *  성향이 아끼면(광역 선호·스킬 아끼기) 그 이유가 바뀔 때만 ultHold 이벤트 한 번 · 준비된 뒤 지난 틱(ultWait)은 쓰면 0 으로. */
function startArenaUlts(w: World, grid: Grid, R: NonNullable<ReturnType<typeof enemyUltRule>>): void {
  for (const u of w.units) if (u.disp >= 0 && u.state !== 'dead' && u.ultCd === 0 && w.rules.unitTypes[u.type].enemyUlt) u.ultWait++;
  const near2 = R.minDist * R.minDist, far2 = R.range * R.range;
  const ok = (u: Unit, o: Unit) => { if (o.disp < 0 || o.team === u.team || o.state === 'dead') return false; const dx = o.x - u.x, dz = o.z - u.z, d2 = dx * dx + dz * dz; return d2 >= near2 && d2 < far2; };
  for (const team of [0, 1] as const) {
    if (teamUltBusy(w, team)) continue;
    for (const u of w.units) {
      if (u.disp < 0 || u.team !== team) continue;
      const sk = w.rules.unitTypes[u.type].enemyUlt; if (!sk || u.state === 'dead' || u.ultCd > 0 || u.groggy > 0 || u.airborne > 0 || u.stun > 0 || u.mode === MODE_RETREAT || dashOf(w, u)) continue;
      const skill = w.rules.deputy.skills.findIndex(k => k.id === sk); if (skill < 0) continue;
      const def = w.rules.deputy.skills[skill];
      let best: Unit | null = u.target >= 0 && ok(u, w.units[u.target]) ? w.units[u.target] : null;
      if (!best) {
        const cand = w.units.filter(o => ok(u, o));
        let top: { id: number; score: number } | null = null;
        for (const s of scoreTargets(w, u, cand)) if (!top || s.score > top.score) top = s;
        best = top ? w.units[top.id] : null;
      }
      if (!best) continue;
      if ((def.effect ?? 'areaDamage') === 'pathStrike' && !dashEnd(w, u, def, best.x, best.z)) continue;
      const hold = ultDecision(w, u, def, best, grid);
      if (hold) { const k = HOLD_REASONS.indexOf(hold); if (u.holdWhy !== k) { u.holdWhy = k; w.events.push({ t: w.tick, type: 'ultHold', id: u.id, reason: hold }); } continue; }
      u.ultWait = 0; u.holdWhy = -1;
      beginUlt(w, R, u, skill, best);
      break;
    }
  }
}

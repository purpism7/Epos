// 시뮬 진입점 — createWorld(규칙, 시드) 와 step(세계, 이번 틱 명령). 이 두 함수만 바깥(게임 층·시험)이 부른다.
// step 순서(바꾸면 결과가 바뀐다 → 골든 시험이 알려 준다): 명령 → (정지면 끝) → 틱+1 → 시계 → (아레나: 성향 판단) → 표적 → 이동·밀림 → 전투 → 전법 모드 전환 → 승패.
// 아레나(v0 — rules.arena.enabled): 지휘관 «빈 자리» + 팀 명단의 기사만(sim/arena.ts) · 표적·의도는 systems/disposition.ts · 꺼지면(키 없음) 옛 무쌍 그대로(해시도 그대로).
import type { Rules } from './rules.ts';
import type { Squad, Unit, World } from './types.ts';
import { tickFlank } from './systems/flank.ts';
import { tickEnemyUlt } from './systems/enemyUlt.ts';
import { tickMerit } from './systems/merit.ts';
import { tickFocus, tickCine } from './systems/focus.ts';
import { tickApproach, tickCasts } from './systems/tactics.ts';
import { tickKite } from './systems/kite.ts';
import { createRng, range } from './rng.ts';
import { Grid } from './grid.ts';
import { secToTicks } from './time.ts';
import { applyCommand, canonicalCommand, type Command } from './commands.ts';
import { tickTimers } from './systems/timers.ts';
import { tickOrders, escortSlot } from './systems/orders.ts';
import { tickDashes } from './systems/dash.ts';
import { updateTargets } from './systems/targeting.ts';
import { moveUnits } from './systems/movement.ts';
import { resolveCombat } from './systems/combat.ts';
import { checkResult } from './systems/result.ts';
import { tickDisposition } from './systems/disposition.ts';
import { spawnArena } from './arena.ts';
import { initSkills, tickSkills } from './systems/skill.ts';
import { tickPilot } from './systems/pilot.ts';
import { Hasher } from './hash.ts';
import { refreshOf } from './mental.ts';

const grids = new WeakMap<World, Grid>();

export function createWorld(rules: Rules, seed: number): World {
  const T = (s: number) => secToTicks(s);
  const w: World = {
    tick: 0, rng: createRng(seed), rules,
    ticks: { battle: T(rules.battle.durationSec), tacticSlow: T(rules.tactics.slowSec), groggy: T(rules.posture.groggySec), postureRegenDelay: T(rules.posture.regenDelaySec), dodge: T(rules.dodge.durationSec), dodgeCd: T(rules.dodge.cooldownSec) },
    units: [], squads: [], commanderId: 0, deputyId: 1, deputyIds: [], order: rules.order.start,
    slots: rules.tactics.slots.map(id => ({ id, cd: 0 })), tactic: { phase: 'none', mode: 'tactic', untilTick: 0, enteredTick: 0 },
    moveIntent: { x: 0, z: 0 }, guardHeld: false, guardPressTick: -1, events: [], result: null, enemyHeroesDown: 0, deputyCasts: [], dashes: [], cmdHead: [1, 0], cine: null, startCounts: [0, 0], projectiles: [], projectileSeq: 0, orderSeq: 0, flanks: [], flankSeq: 0, enemyUlts: [],
    arenaTactic: [-1, -1], arenaTacticCd: [0, 0],
  };
  const spawn = (type: string, team: 0 | 1, squad: number, x: number, z: number, homeZ = 0): Unit => {
    const ut = rules.unitTypes[type]; if (!ut) throw new Error(`rules.unitTypes 에 «${type}» 이 없다`);
    // 적 기사 필살기(Round 21 C): 첫 사용 대기부터 · 아레나 칸(disp ~ holdWhy)은 아레나일 때만 쓰인다(무쌍 유닛은 disp −1)
    const u: Unit = { id: w.units.length, type, role: ut.role, team, squad, x, z, px: x, pz: z, kx: 0, kz: 0, hp: ut.hp, posture: ut.posture, state: 'idle', target: -1, atkCd: 0, atkWind: 0, groggy: 0, postureIdle: 0, airborne: 0, airborneTotal: 0, guard: false, dodge: 0, dodgeCd: 0, dodgeX: 0, dodgeZ: 0, retarget: w.units.length % 15, facing: team === 0 ? 1 : -1, buffs: [], ord: 0, ordX: 0, ordZ: 0, ordId: -1, ordUntil: 0, homeZ, cmd: 0, cmdX: 0, cmdZ: 0, stance: 0, cmdUnit: -1, cmdSquad: -1, lead: -1, leadT: 0, patStep: 0, patLast: -1, atkStep: -1, aimX: 0, aimZ: 0, stun: 0, hitTick: -1, hitStep: -1, focus: -1, focusing: 0, focusLock: 0, still: 0, appr: -1, apprX: 0, apprZ: 0, apprT: 0, apprPaid: 0, apprBest: 0, apprStall: 0, run: 0, atkTarget: -1, engId: -1, engTick: -1, chId: -1, chTick: -1, cast: 0, castTarget: -1, kite: 0, kiteX: 0, kiteZ: 0, kiteCd: 0, kiteStuck: 0, secWind: 0, secTarget: -1, secCd: 0, secUsed: 0, shield: 0, shieldUntil: -1, runDist: 0, chg: 0, chgLock: 0, disT: 0, dashCd: 0, ultCd: rules.enemyUlt?.enabled && ut.enemyUlt ? secToTicks(rules.enemyUlt.firstUseSec, 0) : 0, disp: -1, mode: 0, anchorX: x, anchorZ: z, decideAt: 0, retreatUntil: 0, retreatCd: 0, retX: 0, retZ: 0, guardOf: -1, mission: -1, ultWait: 0, why: -1, holdWhy: -1, skillCd: 0, bold: 20, act: 20, ten: 10, intel: 20, judg: 20, spotOn: 0, spotX: 0, spotZ: 0, spotT: -1, spotShots: 0, spotUntil: 0, spotNext: 0, spotUrgAt: 0, slotX: x, slotZ: z, guardFront: 1, thr: -1, thrT: 0, thrX: 0, thrZ: 0, gArt: 10, blk: -1, blkUntil: 0, blkCd: 0, pas: 0, prr: 0, prAcc: 0, nimble: 10, evd: -1, evdHit: 0, evdUntil: 0, evdX: 0, evdZ: 0, evdV: 0, evdCd: 0, evdC: 0 };
    w.units.push(u); return u;
  };
  if (rules.arena?.enabled) {
    // 아레나(v0): 지휘관은 «자리만 지키는 빈 유닛»(쓰러진 상태 · 화면·승패·통계에서 빠짐)으로 두어 옛 코드의 commanderId 가정을 깨지 않는다 · 부관·분대 없음 · 기사는 팀 명단대로
    const c = spawn(rules.player.commander, 0, -1, 0, 0); c.state = 'dead'; c.hp = 0;
    w.commanderId = w.deputyId = c.id; w.deputyIds = []; w.deputyCasts = [];
    spawnArena(w, rules, (type, team, x, z) => spawn(type, team, -1, x, z));
    initSkills(w);   // 일반기 첫 사용 대기(9단계 — arena.skill 켰을 때만)
    grids.set(w, new Grid(rules.battle.halfW, rules.battle.halfD, 2, w.units.length));
    return w;
  }
  w.commanderId = spawn(rules.player.commander, 0, -1, rules.player.startX, rules.player.startZ).id;
  // 부관(스파이크 r-multi): deputy.count 명(없으면 1)을 지휘관 뒤 따라가기 자리(followSlot)에 차례로 둔다 — d=0 의 자리는 옛 상수(−1.2, −0.6)와 같아 count 1 이면 해시가 그대로
  const nDep = Math.max(1, Math.min(4, Math.floor(rules.deputy.count ?? 1)));
  for (let d = 0; d < nDep; d++) { const [fx, fz] = escortSlot(rules, d, [1, 0]); w.deputyIds.push(spawn(rules.deputy.roster?.[d] ?? rules.player.deputy, 0, -1, rules.player.startX + fx, rules.player.startZ + fz).id); }   // roster(Round 26): d 번째 부관 종류(1 검·방패 · 2 소서리스) — 없으면 전부 player.deputy
  w.deputyId = w.deputyIds[0]; w.deputyCasts = w.deputyIds.map(() => null);
  rules.squads.forEach((sq, si) => {
    const squad: Squad = { id: si, team: sq.team, lane: sq.lane, leader: -1 };
    const cz = sq.lane === 'upper' ? rules.battle.laneZ : -rules.battle.laneZ;
    if (sq.leader && (sq.leaders ?? 1) > 0) squad.leader = spawn(sq.leader, sq.team, si, sq.x, cz, cz).id;   // leaders 0 = 대장 없음(미리 설정으로 적 소서리스를 빼는 길)
    const cols = Math.max(1, Math.round(Math.sqrt(sq.count * sq.spread[0] / Math.max(0.1, sq.spread[1]))));
    const rows = Math.ceil(sq.count / cols);
    for (let i = 0; i < sq.count; i++) {
      const c = i % cols, r = Math.floor(i / cols);
      const x = sq.x + (cols > 1 ? (c / (cols - 1) - 0.5) * sq.spread[0] : 0) + range(w.rng, -0.15, 0.15);
      const z = cz + (rows > 1 ? (r / (rows - 1) - 0.5) * sq.spread[1] : 0) + range(w.rng, -0.15, 0.15);
      spawn(sq.type, sq.team, si, x, z, cz);
      w.startCounts[sq.team]++;
    }
    w.squads.push(squad);
  });
  grids.set(w, new Grid(rules.battle.halfW, rules.battle.halfD, 2, w.units.length));
  return w;
}

/** 한 틱. cmds = 이번 틱에 적용할 명령(입력 층·리플레이가 준다). 돌려주는 값 = 실제로 적용된 명령(리플레이 기록용). 전법 모드 정지 중이면 틱이 안 늘어난다. */
export function step(w: World, cmds: readonly Command[] = []): Command[] {
  w.events = [];
  const applied: Command[] = [];
  for (const raw of cmds) { const c = canonicalCommand(raw); if (applyCommand(w, c)) applied.push(c); }   // −0 → +0(리플레이 파일 왕복 안전)
  if (w.result || w.tactic.phase === 'aiming') return applied;
  if (w.cine) { w.tick++; tickCine(w); return applied; }   // 강타 시네마틱: 전장 정지(이 둘만 진행)
  w.tick++;
  for (const u of w.units) { u.px = u.x; u.pz = u.z; }
  const cmdr = w.units[w.commanderId]; cmdr.guard = w.guardHeld && cmdr.state !== 'dead' && cmdr.groggy === 0;
  const grid = grids.get(w)!;
  tickTimers(w);
  tickOrders(w);
  tickFocus(w);   // 집중 공격 취소 조건(대상 사망·그로기 끝)
  tickApproach(w);   // 부관 이동 후 시전: 사거리에 들어오면 시전 · 사망·시간 초과면 취소
  tickCasts(w);      // 필살기 기 모으기·도약 진행(경직이면 멈춤·사망·그로기면 취소+환급)
  grid.build(w.units);
  tickFlank(w, grid);   // 적 우회(Round 21 B, 규칙 있을 때만): 발동·경유점·가로막힘·도달·저지 — 표적 찾기 전(명령을 버린 병사가 이 틱에 표적을 잡게)
  tickDisposition(w, grid);
  if (w.pilot) tickPilot(w);   // 조작 기사(스위치 — 없으면 아무것도 안 함): 기억해 둔 입력 · 손이 닿은 동안/뗀 순간의 표적
  updateTargets(w, grid);
  tickKite(w, grid);   // 사격 유닛 제한적 후퇴(Round 27, 규칙 있을 때만)
  moveUnits(w, grid);
  grid.build(w.units);
  tickEnemyUlt(w, grid);   // 적 기사 필살기(Round 21 C, 규칙 있을 때만): 예고 진행·발동(스매싱 착탄 / 돌진 시작) — 돌진 처리 전
  tickDashes(w, grid);   // 관통 돌진(Round 13): 지나간 선분 타격·충돌·종점·복귀 — 이동 뒤·전투 전
  tickSkills(w);   // 일반기(9단계 — arena.skill 켰을 때만): 필살기·돌진 뒤 · 기본 공격 전
  resolveCombat(w, grid);
  if (w.tactic.phase === 'slowing' && w.tick >= w.tactic.untilTick) { w.tactic = { ...w.tactic, phase: 'aiming' }; w.events.push({ t: w.tick, type: 'tacticMode', phase: 'aiming', mode: w.tactic.mode }); }
  tickMerit(w);   // 군기 전과 이벤트(Round 21 F, merit 켰을 때만): 이 틱의 사망·우회 저지에서
  checkResult(w);
  return applied;
}

/** 상태 해시 — 리플레이 동일성 검사. 위치·체력·체간·상태·Order·쿨타임·승패를 비트 그대로 섞는다. */
export function stateHash(w: World): string {
  const h = new Hasher().num(w.tick).num(w.order).num(w.enemyHeroesDown).num(w.rng.state).str(w.tactic.phase).str(w.tactic.mode);
  for (const s of w.slots) h.num(s.cd);
  if (w.deputyIds.length > 1) { h.num(w.deputyIds.length); for (const id of w.deputyIds) h.num(id); for (const c of w.deputyCasts) if (c) h.num(c.skill).num(c.x).num(c.z).num(c.landTick); }   // 부관이 여럿일 때만 섞는다(count 1 = 옛 해시 그대로 — 스파이크 r-multi) · 날아가는 필살기도 그때만
  for (const u of w.units) {
    h.num(u.x).num(u.z).num(u.hp).num(u.posture).str(u.state).num(u.target).num(u.groggy).num(u.airborne).num(u.buffs.length);
    if (u.ord || u.ordId >= 0) h.num(u.ord).num(u.ordX).num(u.ordZ).num(u.ordId).num(u.ordUntil).num(u.homeZ);   // 새 명령 상태는 쓰였을 때만 섞는다(옛 전투·옛 리플레이 해시 유지)
    if (u.cmd || u.lead >= 0 || u.leadT) h.num(u.cmd).num(u.cmdX).num(u.cmdZ).num(u.cmdUnit).num(u.cmdSquad).num(u.lead).num(u.leadT);
    if (u.patLast >= 0 || u.stun) h.num(u.patStep).num(u.patLast).num(u.atkStep).num(u.aimX).num(u.aimZ).num(u.stun);   // 기사 패턴(켰을 때만 생김) — hitTick·hitStep 은 화면용이라 안 섞음(옛 리플레이 해시 유지)
    if (u.atkTarget >= 0) h.num(u.atkTarget);
    if (u.focus >= 0 || u.focusing || u.focusLock > 0) h.num(u.focus).num(u.focusing).num(u.focusLock);   // 집중 공격(쓰였을 때만 — 옛 해시 유지)
    if (u.still && w.rules.unitTypes[u.type].aimSec !== undefined) h.num(u.still);   // 궁수 정렬(규칙이 있을 때만)
    if (u.appr >= 0) h.num(u.appr).num(u.apprX).num(u.apprZ).num(u.apprT).num(u.apprPaid).num(u.apprBest).num(u.apprStall);   // 이동 후 시전(쓰일 때만)
    if (u.run && w.rules.combat.move) h.num(u.run);   // 달리기(규칙이 있을 때만)
    if (u.engTick >= 0) h.num(u.engId).num(u.engTick);   // 발견(Round 26 — 이벤트가 켜졌을 때만 생김)
    if (u.chTick >= 0) h.num(u.chId).num(u.chTick);   // 교전 의사(Round 27)
    if (u.cast || u.castTarget >= 0) h.num(u.cast).num(u.castTarget);   // 캐스팅(캐스터가 있을 때만 생김)
    if (u.kite || u.kiteCd) h.num(u.kite).num(u.kiteX).num(u.kiteZ).num(u.kiteCd);   // 후퇴(규칙이 있을 때만 생김)
    if (u.kiteStuck || u.secWind || u.secTarget >= 0 || u.secCd || u.secUsed) h.num(u.kiteStuck).num(u.secWind).num(u.secTarget).num(u.secCd).num(u.secUsed);   // 보조 공격(Round 28, 규칙이 있을 때만 생김)
    if (u.shield > 0 || u.shieldUntil >= 0) h.num(u.shield).num(u.shieldUntil);   // 보호막(Round 6 베리어 — 쓰였을 때만, 옛 해시 유지)
    if (u.runDist || u.chg || u.chgLock || u.disT) h.num(u.runDist).num(u.chg).num(u.chgLock).num(u.disT);   // 창병 돌격(Round 11 — charge 가 있는 병종에서만 생김)
    if (u.dashCd) h.num(u.dashCd);   // 적 자동 돌진 재사용(Round 13)
    if (u.ultCd) h.num(u.ultCd);   // 적 기사 필살기 재사용(Round 21 C)
    if (u.stance) h.num(u.stance);
    if (u.skillCd) h.num(u.skillCd);   // 위임 태세(Round 17 — 0 이 아닐 때만, 옛 해시 유지)
  }
  for (const f of w.flanks) h.num(f.id).num(f.squad).num(f.phase).num(f.wp).num(f.target).num(f.blockT).num(f.startTick).num(f.winD).num(f.winTick).num(f.spotted);   // 적 우회(Round 21 B — 있을 때만)
  for (const e of w.enemyUlts) h.num(e.id).num(e.skill).num(e.x).num(e.z).num(e.startTick).num(e.phase2Tick).num(e.goTick).num(e.lx).num(e.lz);   // 적 기사 필살기 예고(Round 21 C — 있을 때만)
  for (const s of w.dashes) h.num(s.id).num(s.skill).num(s.x1).num(s.z1).num(s.startTick).num(s.arriveTick).num(s.phase).num(s.until).num(s.hit.length);   // 관통 돌진(Round 13 — 있을 때만)
  if (w.rules.deputy.formation?.enabled) h.num(w.cmdHead[0]).num(w.cmdHead[1]);   // 호위 진형 방향(규칙이 있을 때만)
  for (const p of w.projectiles) { h.num(p.src).num(p.tx).num(p.tz).num(p.arriveTick); if (p.area) h.num(p.area); }
  if (w.guardPressTick >= 0) h.num(w.guardPressTick);
  if (w.cine) h.num(w.cine.phase).num(w.cine.ticks).num(w.cine.id).num(w.cine.target).num(w.cine.lx).num(w.cine.lz);   // 패링 입력(사람이 눌렀을 때만 생김 — 옛 리플레이 해시 유지)
  if (w.rules.arena?.enabled) {
    // 아레나(v0)일 때만 섞는다(옛 무쌍 해시 불변): 팀 전술 · 성향 판단 상태
    h.num(w.arenaTactic[0]).num(w.arenaTactic[1]).num(w.arenaTacticCd[0]).num(w.arenaTacticCd[1]);
    if (w.pilot) h.num(w.pilot.id).num(w.pilot.x).num(w.pilot.z).num(w.pilot.dashUntil).num(w.pilot.dashCd).num(w.pilot.dx).num(w.pilot.dz).num(w.pilot.guardUntil).num(w.pilot.guardCd).num(w.pilot.guardAt).num(w.pilot.perfect).num(w.pilot.buf).num(w.pilot.bufUntil).num(w.pilot.hitTick).num(w.pilot.hitDmg).num(w.pilot.hitSrc).num(w.pilot.hand).num(w.pilot.swapCd);   // 조작 기사(스위치 켰을 때만 — 옛 해시 불변)
    for (const u of w.units) if (u.disp >= 0) h.num(u.id).num(u.disp).num(u.mode).num(u.anchorX).num(u.anchorZ).num(u.decideAt).num(u.retreatUntil).num(u.retreatCd).num(u.retX).num(u.retZ).num(u.guardOf).num(u.ultWait).num(u.why).num(u.holdWhy);
    if (w.rules.arena.formation?.guardHyst !== undefined) for (const u of w.units) if (u.disp >= 0) h.num(u.guardFront);   // 보호 우선 곁 / 앞줄(판단 명세 2-11 — 규칙 있을 때만 · 옛 해시 불변)
    if (w.rules.spot && refreshOf(w.rules.spot3)) for (const u of w.units) if (u.disp >= 0) h.num(u.spotNext).num(u.spotUrgAt);   // 사격 자리 다시 고르는 때(셋째 판 ② — 규칙 있을 때만 · 차례 ① 해시 불변)
    if (w.rules.threat) for (const u of w.units) if (u.disp >= 0) h.num(u.thr).num(u.thrT).num(u.thrX).num(u.thrZ);
    if (w.rules.evade) for (const u of w.units) if (u.disp >= 0) h.num(u.evd).num(u.evdHit).num(u.evdUntil).num(u.evdX).num(u.evdZ).num(u.evdV).num(u.evdCd).num(u.evdC);   // 대시로 피하기(2026-11-30 — 규칙 있을 때만 · 옛 해시 불변)
    if (w.rules.block) for (const u of w.units) if (u.disp >= 0) h.num(u.blk).num(u.blkUntil).num(u.blkCd);
    if (w.rules.evade?.passive?.parry) for (const u of w.units) if (u.disp >= 0) h.num(u.prr).num(u.prAcc);   // 패링(2026-11-30 — 규칙 있을 때만 · 1단계 해시 불변)   // 막기를 스스로 고름(2026-11-30 — 규칙 있을 때만 · 옛 해시 불변)   // 비켜섬(판단력의 첫 판 — 규칙 있을 때만 · 옛 해시 불변)
    if (w.rules.spot) for (const u of w.units) if (u.disp >= 0) h.num(u.spotOn).num(u.spotX).num(u.spotZ).num(u.spotT).num(u.spotShots).num(u.spotUntil);   // 사격 자리(둘째 판 — 규칙 있을 때만 · 옛 해시 불변)
  }
  if (w.result) h.str(w.result.outcome).num(w.result.tick);
  return h.hex();
}

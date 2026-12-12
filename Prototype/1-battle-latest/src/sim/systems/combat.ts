// 전투 — 자동 기본 공격(예비동작 → 맞음) · 돌파 접촉 타격 · 부관 전용기 착탄 · 체간/그로기 · 죽음 · Order 획득.
// 볼트 K2: «기본 공격은 자동(공격 버튼을 반복해 누르는 액션 게임이 아니다)».
import { dodgingIn } from './threat.ts';
import { laneBlocked, spotWalking } from './spot.ts';
import type { Projectile, Unit, World, DeputyCast } from '../types.ts';
import { dashOf, cancelDash } from './dash.ts';
import type { WeaponStep, DeputySkillDef, DeputyEffect } from '../rules.ts';
import { skillEffect } from './tactics.ts';
import type { Grid } from '../grid.ts';
import { secToTicks } from '../time.ts';
import { range } from '../rng.ts';
import { tickCaster, landFireball } from './caster.ts';
import { tickSecondary, threatClose } from './secondary.ts';
import { breakUlt, ultOf } from './enemyUlt.ts';
import { deathsLast } from '../arena.ts';
import { pilotBlock, pilotTookHit } from './pilot.ts';
import { aiBlock } from './block.ts';
import { evadeResult, evading } from './evade.ts';

/** orderGain = 이 타격이 주는 Order(전법 타격은 전법 정의의 orderPerHit). 지휘관 기본 공격은 rules.order.gain.commanderHit. */
/** 체간 피해 한 곳: 0 이 되면 기존 그로기(ticks.groggy). 일반 타격과 패링(공격자 체간 감소)이 같은 길을 쓴다 — 새 체간 시스템 없음(제제 지시 2026-10-13 10절). */
export function hitPosture(w: World, dst: Unit, posture: number): void {
  dst.postureIdle = 0;
  if (!w.rules.posture.enabled || dst.groggy > 0) return;
  dst.posture -= posture;
  if (dst.posture <= 0) { dst.posture = 0; dst.groggy = w.ticks.groggy; dst.state = 'groggy'; dst.atkWind = 0; dst.atkStep = -1; dst.atkTarget = -1; w.events.push({ t: w.tick, type: 'groggy', id: dst.id }); }
}

export function applyHit(w: World, src: Unit, dst: Unit, dmg: number, posture: number, knock: number, kind: 'basic' | 'tactic' | 'deputy' | 'secondary', orderGain = 0, airborneTicks = 0, pierceGuard = false, cause: string = kind): void {   // cause(Round 25) = 이 타격의 종류 이름(죽이면 death.cause)   // pierceGuard = 방어불가 동작: 개인 방어(Shift) 경감을 우회(방진 버프는 그대로)
  if (dst.state === 'dead' || dst.dodge > 0) return;                 // 회피 중엔 안 맞는다(무적 시간)
  const R = w.rules;
  if (kind === 'basic' && src.role === 'soldier' && dst.role === 'soldier') { const m = R.combat.soldierVsSoldierMul ?? 1; dmg *= m; posture *= m; }   // 키 없는 옛 리플레이 = 1(적대검증: undefined 곱 → NaN)   // 병사·궁수끼리 기본 공격은 약하게(제제 피드백 7)
  if (dst.guard && !pierceGuard) { dmg *= R.defense.dmgTakenMul; posture *= R.defense.postureTakenMul; }
  if (w.pilot && w.pilot.id === dst.id) { const g = pilotBlock(w, src, dst); if (g) { dmg *= g[0]; posture *= g[1]; } }   // 조작 기사의 방어(스위치 — 규칙 systems/pilot.ts)
  if (dst.blk >= 0 && !pierceGuard) { const g = aiBlock(w, src, dst, dmg); if (g) { dmg *= g[0]; posture *= g[1]; } }   // AI 기사가 스스로 고른 막기(rules.block — systems/block.ts · 방어불가 동작은 못 막음)
  const wall = dst.buffs.find(b => b.kind === 'guardWall');
  if (wall) dmg *= R.tactics.defs.find(d => d.id === wall.source)?.dmgTakenMul ?? 1;
  if (dst.groggy > 0) dmg *= R.posture.groggyDmgMul;
  if (dst.shield > 0 && dmg > 0) {   // 보호막(Round 6 베리어): 배율이 다 적용된 최종 피해를 먼저 흡수, 넘치는 만큼만 체력. 타격 판정 자체는 그대로(체간·넉백·공중·hit 이벤트) — 한 타격에 한 번만 깎는다
    const a = Math.min(dst.shield, dmg); dst.shield -= a; dmg -= a;
    w.events.push({ t: w.tick, type: 'shieldAbsorb', id: dst.id, amount: a, left: dst.shield });
    if (dst.shield <= 0) { dst.shield = 0; dst.shieldUntil = -1; w.events.push({ t: w.tick, type: 'shieldEnd', id: dst.id, reason: 'broken' }); }
  }
  dst.hp -= dmg;
  if (w.pilot && w.pilot.id === dst.id) pilotTookHit(w, src, dst, dmg);
  hitPosture(w, dst, posture);
  if (knock > 0) {
    const dx = dst.x - src.x, dz = dst.z - src.z, d = Math.sqrt(dx * dx + dz * dz) || 1;
    const m = R.unitTypes[dst.type].mass;
    dst.kx += dx / d * knock / m; dst.kz += dz / d * knock / m;
  }
  // 공중: 살아남았으면 공중으로(이전엔 «남은 체력 > 피해»라 다친 병사·체력 50 병사는 스매싱에 안 떴음 — 제제 2026-10-15 «에어본이 안 보인다»)
  // airborneIfAlive 없음 = 옛 규칙(옛 리플레이 해시 유지)
  if (airborneTicks > 0 && (R.combat.airborneIfAlive ? dst.hp > 0 : dst.hp > dmg)) { dst.airborne = dst.airborneTotal = airborneTicks; dst.atkWind = 0; dst.atkStep = -1; dst.atkTarget = -1; w.events.push({ t: w.tick, type: 'airborne', id: dst.id, ticks: airborneTicks }); }
  w.events.push({ t: w.tick, type: 'hit', src: src.id, dst: dst.id, dmg, posture, kind });
  // Order(명령권) 획득 — 볼트 B2 고도 baseline
  if (src.team === 0 && dst.team === 1) {
    if (src.role === 'commander' && kind === 'basic') gainOrder(w, R.order.gain.commanderHit, 'commanderHit');
    else if (kind === 'tactic') gainOrder(w, orderGain, 'tacticHit');
  }
  if (dst.hp <= 0) kill(w, dst, src, cause);
}

function gainOrder(w: World, amount: number, reason: string): void {
  if (amount <= 0 || w.order >= w.rules.order.max) return;
  const before = w.order; w.order = Math.min(w.rules.order.max, w.order + amount);
  w.events.push({ t: w.tick, type: 'order', amount: w.order - before, reason, total: w.order });
}

function kill(w: World, u: Unit, by: Unit, cause = 'basic'): void {
  u.hp = 0; u.state = 'dead'; u.target = -1; u.buffs = []; u.kx = u.kz = 0; u.atkWind = 0; u.atkStep = -1; u.atkTarget = -1; u.stun = 0; u.groggy = 0; u.airborne = 0; u.appr = -1;
  if (w.rules.combat.deathCause) w.events.push({ t: w.tick, type: 'death', id: u.id, by: by.id, cause, byTeam: by.team }); else w.events.push({ t: w.tick, type: 'death', id: u.id, by: by.id });   // 옛 리플레이 이벤트 해시 유지
  if (u.team === 1 && w.rules.unitTypes[u.type].heroic) { w.enemyHeroesDown++; gainOrder(w, w.rules.order.gain.heroFirstKill, 'heroFirstKill'); }
}

/** 아레나(v0): 이 틱에 끝나는 기사 무기 동작(타격)을 먼저 모아 «동시»로 친다 — id 순으로 먼저 처리된 쪽의 경직·그로기·격파가 같은 틱에 끝나는 상대 타격을 지우지 못하게.
 *  (거울 판 실측: 같은 무기끼리는 사거리에 같은 틱에 들어와 같은 틱에 휘두르는데, 먼저 처리되는 팀 0 의 강공격 경직이 팀 1 의 타격을 지워 팀 0 이 3 vs 3 거울 300판 중 189판을 이겼다.)
 *  고르는 조건·치는 방식은 아래 본 고리의 «예비동작 끝» 갈래와 같다. 돌려주는 값 = 이번 틱에 이미 친 유닛 id(본 고리에서 건너뜀). */
function strikeDue(w: World, grid: Grid): Set<number> {
  const R = w.rules, done = new Set<number>(), due: { u: Unit; lt: Unit | null; i: number }[] = [];
  for (const u of w.units) {
    if (u.atkWind !== 1 || u.atkStep < 0 || u.focusing || u.state === 'dead' || u.groggy > 0 || u.dodge > 0 || u.airborne > 0 || u.stun > 0) continue;
    if ((w.dashes.length && dashOf(w, u)) || (w.enemyUlts.length && ultOf(w, u))) continue;
    const ut = R.unitTypes[u.type];
    if (ut.caster || !R.combat.knightPatterns || !ut.weapon || !R.weapons?.[ut.weapon] || u.ord === 1 || u.buffs.length) continue;
    due.push({ u, lt: u.atkTarget >= 0 ? w.units[u.atkTarget] : u.target >= 0 ? w.units[u.target] : null, i: u.atkStep });
  }
  const mark = w.events.length;
  for (const d of due) {
    const u = d.u, wp = R.weapons![R.unitTypes[u.type].weapon!];
    u.atkWind = 0; if (u.state !== 'dead' && u.groggy === 0) u.state = 'idle';
    strike(w, grid, u, d.lt, wp.seq[d.i], wp.steps[wp.seq[d.i]], d.i);
    u.atkStep = -1; u.atkTarget = -1; done.add(u.id);
  }
  // 이벤트 약속: 이 묶음의 쓰러짐(death)은 묶음 끝으로 — 맞격파에서 «쓰러진 기사의 타격»이 쓰러짐 뒤에 나오지 않게(sim/arena.ts deathsLast)
  deathsLast(w, mark);
  return done;
}

export function resolveCombat(w: World, grid: Grid): void {
  const R = w.rules;
  const pre = R.arena?.enabled ? strikeDue(w, grid) : null;
  for (const u of w.units) {
    if (w.dashes.length && dashOf(w, u)) continue;   // 관통 돌진 중(준비·달림·호흡)엔 일반 공격·보조 공격 없음(Round 13)
    if (w.enemyUlts.length && ultOf(w, u)) continue;   // 적 기사 필살기 예고 중(Round 21 C)엔 일반 공격 없음(이동도 movement 가 멈춤)
    if (R.unitTypes[u.type].secondary) tickSecondary(w, u, grid);   // 근접 보조 공격(Round 28): 주력 공격과 별개 시계 — 후퇴 중 한 번 · 갇히면 제자리
    if (R.unitTypes[u.type].caster) { tickCaster(w, u, grid); continue; }   // 캐스터(소서리스, Round 26): 일반 공격 길 대신 — 경직·공중·그로기 때 캐스팅 취소도 여기서
    if (pre && pre.has(u.id)) continue;
    if (u.state === 'dead' || u.groggy > 0 || u.dodge > 0 || u.airborne > 0 || u.stun > 0) continue;
    const ut = R.unitTypes[u.type];
    const wp = R.combat.knightPatterns && ut.weapon ? R.weapons?.[ut.weapon] : undefined;   // 기사 공격 패턴(스위치 끄면 옛 단일 공격)
    // 돌파(charge) 중: 부딪히는 적을 밀치며 체간을 깎는다(일정 간격)
    const charge = u.buffs.find(b => b.kind === 'charge');
    const dropPattern = () => { if (wp && u.atkWind > 0) { u.atkWind = 0; u.atkStep = -1; u.atkTarget = -1; } };   // 무기 패턴 유닛(창병, Round 13)이 전법·명령으로 공격을 못 하게 되면 예비동작을 멈췄다 잇지 않고 버린다 — 타격 틱 = 시작 + 예비동작(attackPose 정본) 유지
    if (charge) {
      dropPattern();
      if (u.atkCd > 0 || charge.delay > 0) continue;
      const def = R.tactics.defs.find(d => d.id === charge.source)!;
      let hitAny = false;
      grid.query(u.x, u.z, ut.radius + 0.6, id => {
        const o = w.units[id]; if (hitAny || o.team === u.team || o.state === 'dead') return;
        const dx = o.x - u.x, dz = o.z - u.z, rr = ut.radius + R.unitTypes[o.type].radius + 0.15;
        if (dx * dx + dz * dz > rr * rr) return;
        applyHit(w, u, o, ut.atk, ut.postureDmg * (def.postureMul ?? 1), def.knockback ?? 0, 'tactic', def.orderPerHit ?? 0, 0, false, def.id); hitAny = true;
      });
      if (hitAny) u.atkCd = secToTicks(def.hitIntervalSec ?? def.durationSec, 1);   // 돌파는 rules.json 에 hitIntervalSec 이 있다
      continue;
    }
    if (u.ord === 1 || u.buffs.some(b => b.kind === 'rally')) { dropPattern(); continue; }   // 이동 명령·집결 중엔 공격 안 함
    const t = u.target >= 0 ? w.units[u.target] : null;
    if (u.atkWind > 0) {
      u.atkWind--;
      if (u.atkWind === 0) {
        u.state = 'idle';
        if (u.focusing) {   // 집중 타격(연구판): 강한 일반 타격 1회(atk × dmgMul × 기사 배율) — 그로기 ×1.5 는 applyHit 에서 그대로. 대상이 사라졌으면 빈 휘두름
          const F = R.focus!, ft = u.focus >= 0 ? w.units[u.focus] : null; u.focusing = 0;
          if (ft && ft.state !== 'dead' && inReach(w, u, ft, ut.range, 1.5)) {
            const dmg = ut.atk * F.dmgMul * (R.combat.knightDmgMul ?? 1), hpBefore = ft.hp;
            applyHit(w, u, ft, dmg, ut.postureDmg * F.postureMul, F.knockback, 'basic', 0, 0, false, 'focus');
            w.events.push({ t: w.tick, type: 'focusHit', id: u.id, target: ft.id, dmg, lethal: hpBefore > 0 && ft.hp <= 0 });   // 결정타 = 이 타격으로 실제 격파(«HP 30% 이하 즉사» 아님)
            if (w.enemyUlts.length) breakUlt(w, ft, u, 'focus');   // 강타 적중 = 시전 차단(Round 21 C)
          }
          u.focus = -1; u.atkTarget = -1; u.hitTick = w.tick; u.hitStep = -1;
        }
        else if (wp && u.atkStep >= 0) { const lt = u.atkTarget >= 0 ? w.units[u.atkTarget] : t; strike(w, grid, u, lt, wp.seq[u.atkStep], wp.steps[wp.seq[u.atkStep]], u.atkStep); u.atkStep = -1; u.atkTarget = -1; }
        else if (t && t.state !== 'dead' && inRange(w, u, t, 1.25)) {
          if (ut.projectile) shoot(w, u, t, grid);                        // 원거리: 화살(유도 없음 — 빗나갈 수 있음)
          else applyHit(w, u, t, ut.atk, ut.postureDmg, ut.knockback, 'basic');
        }
      }
      continue;
    }
    if (!t || t.state === 'dead' || u.atkCd > 0 || !inRange(w, u, t, 1)) continue;
    if (u.evd >= 0 && evading(w, u)) continue;                     // 대시로 피하는 중(대시로 피하기의 첫 판 — rules.evade): 대시가 끝나기 전엔 새 공격을 시작하지 않는다
    if (u.blk >= 0) continue;                                        // 막는 중(막기를 스스로 고르는 첫 판 — rules.block): 맞는 순간까지 새 공격을 시작하지 않는다
    if (u.thr >= 0 && dodgingIn(w, u)) continue;                     // 필살기 예고 영역에서 비켜서는 중(판단력의 첫 판 — rules.threat): 영역 밖에 닿기 전엔 새 공격을 시작하지 않는다
    if (u.spotOn && spotWalking(w, u)) continue;                     // 사격 자리로 옮기는 중(둘째 판 — rules.spot): 닿기 전엔 새 화살을 시작하지 않는다(옮기면 그만큼 못 쏜다)
    if (u.role === 'commander' && u.guard) continue;                  // 방어 중엔 자동 공격 안 함
    if (u.role === 'soldier' && !R.combat.soldierAutoAttack) continue; // 병사 자동 평타 끔(볼트 Q4 검증용)
    if (u.focus >= 0 && t && t.id === u.focus && t.groggy > 0 && R.focus) {   // 집중 공격: 사거리에 닿으면 짧은 예비동작(일반 패턴 대신)
      u.focusing = 1; u.aimX = t.x; u.aimZ = t.z; u.atkTarget = t.id; u.atkStep = -1;
      u.atkWind = secToTicks(R.focus.windupSec, 1); u.atkCd = u.atkWind + secToTicks(R.focus.recoverSec, 0); u.state = 'attack';
      continue;
    }
    if (wp) {   // 기사 공격 패턴: 다음 동작의 예비동작 시작(방향 고정) — 동작 순서·시간·모양은 무기 데이터
      if (u.patLast >= 0 && w.tick - u.patLast > secToTicks(wp.resetSec, 1)) u.patStep = 0;
      const i = u.patStep % wp.seq.length, st = wp.steps[wp.seq[i]];
      if (!inReach(w, u, t, st.range, 1)) continue;
      u.atkStep = i; u.aimX = t.x; u.aimZ = t.z; u.patLast = w.tick; u.patStep = (i + 1) % wp.seq.length;
      if (R.combat.strikeLockTarget) u.atkTarget = t.id;   // 적대검증(2026-10-12): 예비동작 중 표적이 바뀌면 칼은 A 를 가리키는데 B 가 맞던 것(11.8%) → 노린 적만
      u.atkWind = secToTicks(st.windupSec, 1); u.atkCd = u.atkWind + (i === wp.seq.length - 1 ? Math.max(secToTicks(st.recoverSec, 0), secToTicks(wp.comboRestSec ?? 0, 0)) : secToTicks(st.recoverSec, 0)); u.state = 'attack';   // 콤보 마지막 동작 뒤 실효 쉼 = max(회복, comboRestSec) — 더하지 않음(Round 16, 중복 계산 금지) · 자동 공격만 늦춘다
      if (st.telegraph) w.events.push({ t: w.tick, type: 'windup', id: u.id, step: wp.seq[i], x: t.x, z: t.z, ticks: u.atkWind });
      continue;
    }
    if (ut.projectile && ut.aimSec !== undefined && u.still < secToTicks(ut.aimSec, 1)) continue;   // 궁수(Round 16): 멈춰서 정렬(aimSec)한 뒤에만 장전 시작 — 이동 사격 없음
    if (ut.projectile && threatClose(w, u, grid)) continue;   // 궁수(Round 28): 적이 후퇴 감지 거리 안이면 활을 당기지 않는다(보조 공격·후퇴가 우선) — 이미 당기는 중이면 그대로 쏜다
    u.atkCd = secToTicks(ut.atkIntervalSec, 1);
    u.atkWind = secToTicks(ut.atkWindupSec, 1);
    u.state = 'attack';
  }
  landProjectiles(w, grid);
  // 부관 필살기 착탄(부관마다 — 번호 순)
  for (let k = 0; k < w.deputyCasts.length; k++) {
    const s = w.deputyCasts[k]; if (!s || w.tick < s.landTick) continue;
    const d = w.units[w.deputyIds[k]], def = R.deputy.skills[s.skill]; w.deputyCasts[k] = null;
    const eff = skillEffect(def);   // 효과 종류별 실행(Round 6): 접수~기 모으기는 공통, 여기서만 갈린다. 범위 피해는 옛 코드 그대로(이벤트 순서·판정 불변)
    if (eff !== 'areaDamage') { landOther(w, grid, k, s, d, def, eff); continue; }
    const hits = areaStrike(w, grid, d, def, s.x, s.z);
    w.events.push({ t: w.tick, type: 'deputyLand', skill: def.id, x: s.x, z: s.z, hits });   // 착탄 순간(맞은 수와 무관) — 표현: 흔들림·소리·먼지
  }
}

/** 범위 피해 착탄 한 곳(스매싱 — 아군 부관과 적 기사(Round 21 C)가 같은 함수): 시전자 상대편만 · 반경 안 · 공중 · 돌진 중단 · 적 기사 필살기 예고 중이면 차단. 돌려주는 값 = 맞은 수. */
export function areaStrike(w: World, grid: Grid, d: Unit, def: DeputySkillDef, x: number, z: number, byId = false): number {
  if (byId) { const ids = areaTargets(w, grid, d.team, x, z, def.radius); for (const id of ids) areaHitOne(w, d, def, x, z, w.units[id]); return ids.length; }
  let hits = 0;
  grid.query(x, z, def.radius + 0.5, id => {
    const o = w.units[id]; if (o.team === d.team || o.state === 'dead') return;   // 상대편만(시전자 진영 기준 — Round 13: 적 스매싱이 생겨도 같은 식)
    const dx = o.x - x, dz = o.z - z; if (dx * dx + dz * dz > def.radius * def.radius) return;
    areaHitOne(w, d, def, x, z, o); hits++;
  });
  return hits;
}
/** 범위 안 살아 있는 상대편 id(오름차순 — 명세 맞춤 2026-11-16 «5단계 표적 id 오름차순» · 호응 명세 어긋난 곳 7). 판정 = areaStrike 와 같음(중심 거리 ≤ radius). */
export function areaTargets(w: World, grid: Grid, team: number, x: number, z: number, radius: number): number[] {
  const out: number[] = [];
  grid.query(x, z, radius + 0.5, id => { const o = w.units[id]; if (o.team === team || o.state === 'dead') return; const dx = o.x - x, dz = o.z - z; if (dx * dx + dz * dz <= radius * radius) out.push(id); });
  return out.sort((a, b) => a - b);
}
/** 범위 착탄 한 명분(areaStrike 의 몸통 — 피해·공중·돌진 중단·예고 차단). */
export function areaHitOne(w: World, d: Unit, def: DeputySkillDef, x: number, z: number, o: Unit): void {
  {
    const air = def.airborneSec && w.rules.unitTypes[o.type].mass <= (def.airborneMaxMass ?? 0) ? secToTicks(def.airborneSec, 1) : 0;
    applyHit(w, { ...d, x, z }, o, def.dmg, def.postureDmg, def.knockback, 'deputy', 0, air, false, def.id);
    const od = w.dashes.length ? dashOf(w, o) : null; if (od && od.phase === 1) cancelDash(w, od, 'smash');   // 스매싱 유효 구역·시점에 들어온 돌진은 중단(Round 13 기술 충돌 B)
    // 아군 스매싱 착탄 = 적 기사 필살기 시전 차단(Round 21 C) · 아레나(v0)는 양 팀 모두(맞는 쪽은 늘 상대 팀)
    if (w.enemyUlts.length && (d.team === 0 || w.rules.arena?.enabled)) breakUlt(w, o, d, 'smash');
  }
}

/** 범위 피해가 아닌 필살기의 실행(Round 6 공통 구조). 종류마다 따로 — 한 함수로 억지로 합치지 않는다. 예약만 된 종류는 아무 일도 하지 않는다(접수 자체가 막혀 여기 오지 않음). */
function landOther(w: World, grid: Grid, k: number, s: DeputyCast, d: Unit, def: DeputySkillDef, eff: DeputyEffect): void {
  if (eff !== 'areaHeal') return;   // pathStrike 등 예약 종류: 아무 일도 없음
  // 범위 회복(Round 6 2단계, 제제 확정: Order 70 · 개체별 +45 · 지면 지정 · 최대 체력 초과 없음): 범위 안 «살아 있는 같은 편» 전원(병사·부관·지휘관 — 제외 기록 없음, 시험 규칙),
  // 적 없음 · 부활 없음 · 한 시전에 한 번 · 실제 반영량 0 이면 «회복됨»에 안 셈. 피해·밀침·공중은 전혀 없다(applyHit 을 부르지 않음).
  const heal = def.heal ?? 0; let targets = 0, healed = 0, amount = 0;
  grid.query(s.x, s.z, def.radius + 0.5, id => {
    const o = w.units[id]; if (o.team !== d.team || o.state === 'dead') return;
    const dx = o.x - s.x, dz = o.z - s.z; if (dx * dx + dz * dz > def.radius * def.radius) return;
    targets++;
    const max = w.rules.unitTypes[o.type].hp, amt = Math.min(heal, Math.max(0, max - o.hp)); if (amt <= 0) return;
    o.hp += amt; healed++; amount += amt;
    w.events.push({ t: w.tick, type: 'heal', id: o.id, by: d.id, amount: amt });
  });
  w.events.push({ t: w.tick, type: 'deputyHeal', d: k, skill: def.id, x: s.x, z: s.z, targets, healed, amount });
}

function inReach(w: World, u: Unit, t: Unit, range: number, slack: number): boolean {
  const r = (range + w.rules.unitTypes[u.type].radius + w.rules.unitTypes[t.type].radius) * slack;
  const dx = t.x - u.x, dz = t.z - u.z; return dx * dx + dz * dz <= r * r;
}

/** 기사 동작이 맞는 순간. single = 노린 적(살아 있고 사거리 ×1.25 안) · cone = 노린 방향 부채꼴 안 적, 가까운 순 maxTargets(같은 거리는 id 순). 아군은 안 맞는다. */
function strike(w: World, grid: Grid, u: Unit, t: Unit | null, name: string, st: WeaponStep, idx: number): void {
  const ut = w.rules.unitTypes[u.type], CH = ut.charge, charged = !!CH && u.chg === 1;   // 창병 돌격(Round 11): 장전된 첫 타격만 배율·밀침이 다르다(공중 띄움 없음)
  const pos = ut.postureDmg * st.postureMul * (charged ? CH.postureMul : 1), knock = charged ? CH.knockback : st.knockback;
  const dmg = ut.atk * st.dmgMul * (u.role === 'soldier' ? 1 : (w.rules.combat.knightDmgMul ?? 1)) * (charged ? CH.dmgMul : 1);   // 기사 피해 배율(제제 2026-10-12 «기사 대미지 = 소폭 하향» — 체간·밀침·경직·여럿 맞히기는 그대로) — 병사(창병)에겐 안 곱함(Round 11)
  u.hitTick = w.tick; u.hitStep = idx;
  let hits = 0;
  const done = () => {   // 타격 틱 마무리(모양 공통): strike 이벤트 → 창병이면 돌격 소모 + 잠금(완전히 떨어져야 다시 장전)
    if (ev) w.events.push({ t: w.tick, type: 'strike', id: u.id, step: name, hits });
    if (w.rules.evade && st.telegraph) evadeResult(w, u);   // 대시로 피하던 기사의 결과(clear · caught — 규칙 있을 때만)
    if (CH) { if (charged) w.events.push({ t: w.tick, type: 'spearCharge', id: u.id, hits, dist: u.runDist }); u.chg = 0; u.chgLock = 1; u.runDist = 0; u.disT = 0; }
  };
  const hit = (o: Unit) => {
    if (o.evd === u.id) o.evdC = 1;   // 대시로 피하던 그 강공격에 맞음(rules.evade — 결과 이벤트 caught)
    if (o.dodge > 0) return;   // 회피 = 무적(applyHit 도 막지만 경직도 없어야 해서 먼저 본다)
    const guarded = o.guard && !st.unblockable; hits++;   // 방어불가 동작: 방어 중이어도 경감·경직 면제 없음(제제 지시 2026-10-13 4절 — 회피·범위 이탈만 유효)
    applyHit(w, u, o, dmg, pos, knock, 'basic', 0, 0, !!st.unblockable, charged ? 'charge' : st.telegraph ? 'heavy' : 'basic');
    // 아군 기사급의 유효한 강공격 적중 = 적 기사 필살기 시전 차단(Round 21 C) · 아레나(v0)는 양 팀 모두(맞는 쪽은 늘 상대 팀)
    if (st.telegraph && (u.team === 0 || w.rules.arena?.enabled) && u.role !== 'soldier' && w.enemyUlts.length) breakUlt(w, o, u, 'heavy');
    if (st.staggerSec && o.state !== 'dead' && !guarded && o.groggy === 0 && o.airborne === 0) {   // 막기 중이면 경직 없음(제제 지시: 예고 → 막기·회피 판단)
      const k = secToTicks(st.staggerSec, 1); if (k > o.stun) { o.stun = k; o.atkWind = 0; o.atkStep = -1; o.atkTarget = -1; w.events.push({ t: w.tick, type: 'stagger', id: o.id, by: u.id, ticks: k }); }
    }
  };
  const ev = st.activeSec !== undefined;   // 동작 단계 데이터가 있는 규칙에서만 strike 이벤트(옛 리플레이 파일의 이벤트 해시 유지)
  // 패링 선판정(제제 지시 2026-10-13 7절): «실제 타격 후보»(대상 수 제한까지 거친 목록)에 지휘관이 있고 · 방어 중 · 타격 직전 windowSec 안에 새로 누른 방어가 있으면 → 이 동작 전체 취소(아무도 안 맞음) + 공격자 역경직·체간 감소. 사람 지휘관 전용.
  const parry = (cands: Unit[], nearOk: (C: Unit) => boolean = () => false): boolean => {
    const P = w.rules.parry; if (!P?.enabled || !st.telegraph || st.unblockable || u.team === 0) return false;
    const C = w.units[w.commanderId]; const inCands = cands.includes(C), near = !inCands && nearOk(C);   // near = 공간 보정(Round 13): 후보엔 없지만 부채꼴 방향·사거리×reachMul 안
    if ((!inCands && !near) || !C.guard || C.state === 'dead' || w.guardPressTick < 0 || w.tick - w.guardPressTick > secToTicks(P.windowSec, 1)) return false;
    w.guardPressTick = -1;   // 입력 소비 — 같은 누름으로 다음 강공격을 또 못 튕긴다
    const k = secToTicks(P.stunSec, 1); if (k > u.stun) u.stun = k; u.atkWind = 0; u.atkStep = -1; u.atkTarget = -1;   // 공격 중단 + 역경직(경직 중엔 이동·공격 없음 — 기존 stun)
    const amount = ut.posture * P.postureFrac; hitPosture(w, u, amount);   // 체간 감소 → 0 이면 기존 그로기
    if (P.knockback) { const dx = u.x - C.x, dz = u.z - C.z, d = Math.sqrt(dx * dx + dz * dz) || 1, m = ut.mass; u.kx += dx / d * P.knockback / m; u.kz += dz / d * P.knockback / m; }   // 공격자가 지휘관 반대쪽으로 밀림(Round 10 — «공격을 저지했다»)
    w.events.push({ t: w.tick, type: 'parry', id: u.id, by: C.id, step: name, posture: amount, near });
    w.events.push({ t: w.tick, type: 'stagger', id: u.id, by: C.id, ticks: k });
    return true;
  };
  if (st.shape === 'single') {
    const tgt = t && t.state !== 'dead' && t.team !== u.team && inReach(w, u, t, st.range, 1.25) ? t : null;
    if (tgt && !parry([tgt])) hit(tgt);
    done(); return;
  }
  let dx = u.aimX - u.x, dz = u.aimZ - u.z; const dl = Math.sqrt(dx * dx + dz * dz);
  if (dl < 1e-6) { dx = u.facing; dz = 0; } else { dx /= dl; dz /= dl; }
  if (st.shape === 'line') {   // 선 판정(Round 11 일반 창병): 노린 방향 띠 — 길이 range + 자기 반경 · 폭 width(없으면 자기 반경) · 앞쪽만(뒤·바로 옆 제외) · 선을 따라 가까운 순 maxTargets(같은 거리는 id 순) · 아군은 안 맞는다
    const half = (st.width ?? ut.radius) / 2, len = st.range + ut.radius, found: [number, number][] = [];
    grid.query(u.x, u.z, len + 1, id => {
      const o = w.units[id]; if (o.team === u.team || o.state === 'dead') return;
      const tr = w.rules.unitTypes[o.type].radius, ox = o.x - u.x, oz = o.z - u.z, along = ox * dx + oz * dz, side = Math.abs(ox * dz - oz * dx);
      if (along <= 0 || along - tr > len || side > half + tr) return;
      found.push([along, id]);
    });
    found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cands = found.slice(0, st.maxTargets ?? 99).map(f => w.units[f[1]]);
    if (!parry(cands)) for (const o of cands) hit(o);
    done(); return;
  }
  const cos = st.coneCos ?? 0.5, found: [number, number][] = [];
  grid.query(u.x, u.z, st.range + 1, id => {
    const o = w.units[id]; if (o.team === u.team || o.state === 'dead') return;
    const ox = o.x - u.x, oz = o.z - u.z, d2 = ox * ox + oz * oz, reach = st.range + ut.radius + w.rules.unitTypes[o.type].radius;
    if (d2 > reach * reach) return;
    const d = Math.sqrt(d2); if (d > ut.radius && ox * dx + oz * dz < cos * d) return;   // 몸에 붙은 적은 방향 무관
    found.push([d2, id]);
  });
  found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cands = found.slice(0, st.maxTargets ?? 99).map(f => w.units[f[1]]);   // 실제 타격 후보 = 가까운 순 maxTargets 명
  const nearOk = (C: Unit): boolean => {   // 공간 보정(Round 13): 부채꼴 방향 안 + 사거리×reachMul(+25%) 안 — 뒤·옆·멀리는 안 됨(허공 방어로 전체 취소 악용 방지)
    const mul = w.rules.parry?.reachMul ?? 1; if (mul <= 1 || C.team === u.team || C.state === 'dead') return false;
    const ox = C.x - u.x, oz = C.z - u.z, d = Math.sqrt(ox * ox + oz * oz), reachC = (st.range + ut.radius + w.rules.unitTypes[C.type].radius) * mul;
    return d <= reachC && (d <= ut.radius || ox * dx + oz * dz >= cos * d);
  };
  if (!parry(cands, nearOk)) for (const o of cands) hit(o);
  done();
}

function inRange(w: World, u: Unit, t: Unit, slack: number): boolean {
  const ut = w.rules.unitTypes[u.type], r = (ut.range + ut.radius + w.rules.unitTypes[t.type].radius) * slack;
  const dx = t.x - u.x, dz = t.z - u.z; return dx * dx + dz * dz <= r * r;
}

/** 화살 쏘기 — 유도 없음. 쏘는 선 위에 아군이 있으면 곡사(느림), 없으면 직사.
 *  직사: 노린 적 자리 + 작은 흩어짐. 곡사: 노린 적 둘레(areaRadius) «적 무리»의 한가운데를 겨누고 원(scatterLob) 안에 흩뿌림
 *  — 특정 병사를 쫓는 «유도미사일» 느낌을 없애고 «그쪽으로 쏟아붓는» 사격(제제 피드백, 2026-10-11). 흩어짐은 시뮬 난수(리플레이 동일). */
function shoot(w: World, u: Unit, t: Unit, grid: Grid): void {
  const ut = w.rules.unitTypes[u.type], pr = ut.projectile!;
  const lob = allyInLine(w, grid, u, t.x, t.z, pr.blockWidth);
  let ax = t.x, az = t.z;
  if (lob) {   // 적 무리 한가운데
    let sx = 0, sz = 0, n = 0;
    grid.query(t.x, t.z, pr.areaRadius, id => { const o = w.units[id]; if (o.team === u.team || o.state === 'dead') return; const dx = o.x - t.x, dz = o.z - t.z; if (dx * dx + dz * dz > pr.areaRadius * pr.areaRadius) return; sx += o.x; sz += o.z; n++; });
    if (n > 0) { ax = sx / n; az = sz / n; }
  }
  const [ox, oz] = inDisc(w, lob ? pr.scatterLob : pr.scatterDirect);
  const tx = ax + ox, tz = az + oz;
  const dx = tx - u.x, dz = tz - u.z, dist = Math.sqrt(dx * dx + dz * dz);
  const arrive = w.tick + secToTicks(dist / (lob ? pr.lobSpeed : pr.directSpeed), 1);
  const p: Projectile = { id: w.projectileSeq++, src: u.id, team: u.team, dst: t.id, x0: u.x, z0: u.z, tx, tz, lob, launchTick: w.tick, arriveTick: arrive, dmg: ut.atk, posture: ut.postureDmg, knock: ut.knockback, hitRadius: pr.hitRadius };
  w.projectiles.push(p);
  w.events.push({ t: w.tick, type: 'shoot', id: p.id, src: u.id, dst: t.id, arrive, lob, tx, tz });
  if (u.spotOn) u.spotShots++;   // 사격 자리(둘째 판 — rules.spot 있을 때만 켜짐): 고친 뒤 쏜 화살 수
}

/** 반지름 r 원 안의 고른 점(시뮬 난수, 삼각함수 없이 — 정사각형에서 뽑아 원 밖이면 다시, 최대 8번). */
function inDisc(w: World, r: number): [number, number] {
  for (let i = 0; i < 8; i++) { const x = range(w.rng, -1, 1), z = range(w.rng, -1, 1); if (x * x + z * z <= 1) return [x * r, z * r]; }
  return [0, 0];
}

/** 쏘는 선(궁수 → 대상) 위, 양 끝을 뺀 구간에 같은 편이 있나 — 있으면 곡사로 넘겨 쏜다. */
function allyInLine(w: World, grid: Grid, u: Unit, tx: number, tz: number, width: number): boolean {
  return laneBlocked(w, grid, u.id, u.team, u.x, u.z, tx, tz, width);   // 검사 본체 = systems/spot.ts(사격 자리 고르기와 같은 검사 — 2026-11-28 옮김 · 셈은 한 줄도 안 바뀜)
}

/** 도착한 화살 처리(만든 순서대로): 떨어진 자리 근처 «적» 중 가장 가까운 하나가 맞는다. 없으면 빗나감(땅에 박힘 — 표현). 아군은 안 맞는다. */
function landProjectiles(w: World, grid: Grid): void {
  if (!w.projectiles.length) return;
  const keep: Projectile[] = [];
  for (const p of w.projectiles) {
    if (p.arriveTick > w.tick) { keep.push(p); continue; }
    if (p.area) { landFireball(w, grid, p); continue; }   // 파이어볼(Round 26): 범위 피해 — 아군 제외·일반 방어 무시
    let best = -1, bd = Infinity;
    grid.query(p.tx, p.tz, p.hitRadius + 0.6, id => {
      const o = w.units[id]; if (o.team === p.team || o.state === 'dead') return;
      const r = p.hitRadius + w.rules.unitTypes[o.type].radius, dx = o.x - p.tx, dz = o.z - p.tz, d2 = dx * dx + dz * dz;
      if (d2 <= r * r && (d2 < bd || (d2 === bd && id < best))) { bd = d2; best = id; }
    });
    if (best >= 0) applyHit(w, { ...w.units[p.src], x: p.x0, z: p.z0 }, w.units[best], p.dmg, p.posture, p.knock, 'basic', 0, 0, false, 'arrow');
    w.events.push({ t: w.tick, type: 'arrowLand', id: p.id, x: p.tx, z: p.tz, x0: p.x0, z0: p.z0, lob: p.lob, hit: best });
  }
  w.projectiles = keep;
}

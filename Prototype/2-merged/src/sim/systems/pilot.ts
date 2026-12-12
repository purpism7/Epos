// 조작 기사의 규칙(조작 다듬기 2026-11-16 — rules.arena.pilot 스위치 뒤 · 수치 src/data/arenaPilot.json · 전부 ⚑ 임시).
// 꺼짐(키 없음) = 세계에 아무것도 넣지 않는다(옛 판·옛 골든 그대로). 켜도 손을 안 대면 기사는 똑같이 움직인다(시험 조작 ②).
//   · 입력 선저장(bufferSec): 대시·방어를 «곧 쓸 수 있을 때»(쿨이 bufferSec 안으로 남았거나 경직 중) 누르면 잠깐 기억했다가 되는 틱에 쓴다. 새 입력이 옛 입력을 덮는다.
//     쿨이 그보다 많이 남았으면 받지 않는다(기록에도 안 남음) — 연타로 얻는 것이 없다.
//   · 방어: 누른 뒤 perfectSec 안에 막으면 «딱 맞춘 막기»(피해 × perfectMul · 체간 × perfectPostureMul · 쿨을 perfectCooldownSec 로 당김 — 한 번의 방어에 한 번) ·
//     관용(graceSec): 맞은 바로 뒤(그 시간 안)에 눌러도 그 타격을 막은 것으로 친다(줄었어야 할 만큼 체력을 돌려줌 — 쓰러진 뒤엔 안 됨).
//   · 손(hand): 손을 대고 있는 동안은 곁(radius)의 가장 가까운 적을 노리고 성향 판단을 미룬다 · 손을 떼면 그 자리의 적과 holdSec 동안 싸운 뒤 다시 성향대로(뚝 끊기지 않게).
//   · 전투 중 기사 바꾸기(swap — 스위치) · 액티브를 손으로(skillByHand — 스위치 · 기본 끔: 팀 문서 두 장이 어긋나 정하지 않음).
// 순회는 id 오름차순 · 동점은 낮은 id(★2). 난수 없음.
import type { Unit, World } from '../types.ts';
import type { ArenaRule } from '../rules.ts';
import { secToTicks } from '../time.ts';
import { MODE_ENGAGE, MODE_NAMES, MODE_RETREAT, REASONS } from '../arena.ts';

export type PilotAct = 'dash' | 'guard' | 'skill';
type PilotRule = NonNullable<ArenaRule['pilot']>;
const ACTS: readonly (PilotAct | null)[] = [null, 'dash', 'guard', 'skill'];

/** 조작 규칙(조작 기사가 있을 때만). */
export function pilotRule(w: World): PilotRule | undefined { return w.pilot ? w.rules.arena?.pilot : undefined; }
/** 이 유닛이 지금 손으로 액티브를 쓰는 기사인가(skillByHand 스위치). */
export function pilotSkillByHand(w: World, u: Unit): boolean { return !!w.pilot && w.pilot.id === u.id && !!w.rules.arena?.pilot?.skillByHand; }
/** 손으로 누른 액티브가 지금 기억돼 있나(쓰면 지운다 — skill.ts 가 부른다). */
export function pilotSkillAsked(w: World): boolean { const P = w.pilot; return !!P && P.buf === 3 && w.tick <= P.bufUntil; }
export function pilotSkillUsed(w: World): void { const P = w.pilot; if (P && P.buf === 3) { P.buf = 0; w.events.push({ t: w.tick, type: 'pilot', id: P.id, act: 'skill' }); } }

/** 지금 이 행동을 누르면: now = 바로 · buffer = 잠깐 기억 · no = 안 받음. (화면의 단추 반응도 이 함수로 — 정본은 시뮬) */
export function pilotCan(w: World, act: PilotAct): 'now' | 'buffer' | 'no' {
  const P = w.pilot, R = pilotRule(w); if (!P || !R || w.result) return 'no';
  const u = w.units[P.id]; if (u.state === 'dead') return 'no';
  if (act === 'skill' && !R.skillByHand) return 'no';
  const buf = secToTicks(R.bufferSec ?? 0), left = act === 'dash' ? P.dashCd - w.tick : act === 'guard' ? P.guardCd - w.tick : u.skillCd;
  const held = u.groggy > 0 || u.stun > 0 || u.airborne > 0;
  if (act === 'skill') return left <= Math.max(buf, 1) ? 'buffer' : 'no';   // 액티브는 늘 «기억» → 일반기 처리 차례(skill.ts)에서 사거리·상태를 보고 쓴다
  if (!held && left <= 0) return 'now';
  return buf > 0 && left <= buf ? 'buffer' : 'no';
}

function fire(w: World, act: PilotAct): void {
  const P = w.pilot!, R = pilotRule(w)!, u = w.units[P.id];
  P.buf = 0;
  if (act === 'dash') {
    const len = Math.sqrt(P.x * P.x + P.z * P.z);
    P.dx = len > 1e-6 ? P.x / len : u.facing; P.dz = len > 1e-6 ? P.z / len : 0;
    P.dashUntil = w.tick + secToTicks(R.dash.sec, 1); P.dashCd = w.tick + secToTicks(R.dash.cooldownSec, 1);
    w.events.push({ t: w.tick, type: 'pilot', id: u.id, act: 'dash' });
  } else if (act === 'guard') {
    const G = R.guard;
    P.guardAt = w.tick; P.perfect = 0; P.guardUntil = w.tick + secToTicks(G.sec, 1); P.guardCd = w.tick + secToTicks(G.cooldownSec, 1);
    w.events.push({ t: w.tick, type: 'pilot', id: u.id, act: 'guard' });
    // 관용: 방금(graceSec 안) 맞은 타격을 막은 것으로 — 줄었어야 할 만큼 돌려준다
    if (G.graceSec && P.hitDmg > 0 && w.tick - P.hitTick <= secToTicks(G.graceSec)) {
      u.hp = Math.min(w.rules.unitTypes[u.type].hp, u.hp + P.hitDmg * (1 - G.dmgMul));
      w.events.push({ t: w.tick, type: 'pilot', id: u.id, act: 'block', perfect: 0, late: 1, src: P.hitSrc });
    }
    P.hitDmg = 0;
  }
}

/** 명령 pilotDash · pilotGuard · pilotSkill: 바로 쓰거나 잠깐 기억한다. 돌려주는 값 = 받았나(받은 것만 기록에 남는다). */
export function pilotPress(w: World, act: PilotAct): boolean {
  const P = w.pilot, R = pilotRule(w); if (!P || !R) return false;
  const can = pilotCan(w, act); if (can === 'no') return false;
  if (can === 'now') { fire(w, act); return true; }
  const code = ACTS.indexOf(act), until = w.tick + Math.max(1, secToTicks(R.bufferSec ?? 0));
  if (P.buf === code && P.bufUntil === until) return false;   // 같은 틱에 같은 것을 또 누름 — 바뀌는 것 없음
  P.buf = code; P.bufUntil = until; return true;
}

/** 명령 pilotSwap(전투 중 기사 바꾸기 — swap 스위치): 아군 slot 번째 기사로. 쿨·대시·방어는 «손»의 것이라 그대로 따라온다(바꿔서 쿨을 피하지 못한다) · 걸려 있던 대시·방어는 끝난다. */
export function pilotSwap(w: World, slot: number): boolean {
  const P = w.pilot, R = pilotRule(w); if (!P || !R?.swap?.enabled || w.result || !Number.isInteger(slot)) return false;
  const mine = w.units.filter(u => u.disp >= 0 && u.team === 0), t = mine[slot];
  if (!t || t.id === P.id || t.state === 'dead' || w.tick < P.swapCd) return false;
  const old = w.units[P.id]; if (P.hand && old.state !== 'dead') old.decideAt = w.tick;
  P.id = t.id; P.hand = 0; P.dashUntil = 0; P.guardUntil = 0; P.buf = 0; P.hitDmg = 0; P.swapCd = w.tick + secToTicks(R.swap.cooldownSec, 1);
  w.events.push({ t: w.tick, type: 'pilot', id: t.id, act: 'swap' });
  return true;
}

/** 받는 타격(combat.applyHit 이 부른다): 방어 중이면 [피해 배율, 체간 배율] — 아니면 null. 막은 것은 block 이벤트로 알린다(화면의 번쩍·멈칫). */
export function pilotBlock(w: World, src: Unit, dst: Unit): [number, number] | null {
  const P = w.pilot, R = pilotRule(w); if (!P || !R || P.id !== dst.id || w.tick >= P.guardUntil) return null;
  const G = R.guard, perfect = G.perfectSec !== undefined && w.tick - P.guardAt <= secToTicks(G.perfectSec, 1);
  if (perfect && !P.perfect) { P.perfect = 1; if (G.perfectCooldownSec !== undefined) P.guardCd = Math.min(P.guardCd, w.tick + secToTicks(G.perfectCooldownSec, 1)); }
  w.events.push({ t: w.tick, type: 'pilot', id: dst.id, act: 'block', perfect: perfect ? 1 : 0, late: 0, src: src.id });
  return perfect ? [G.perfectMul ?? G.dmgMul, G.perfectPostureMul ?? 1] : [G.dmgMul, 1];
}
/** 방어 없이 맞은 타격을 적어 둔다(관용 — 바로 뒤에 방어를 누르면 막은 것으로). */
export function pilotTookHit(w: World, src: Unit, dst: Unit, dmg: number): void {
  const P = w.pilot; if (!P || P.id !== dst.id || !(dmg > 0) || w.tick < P.guardUntil || !w.rules.arena?.pilot?.guard.graceSec) return;
  if (P.hitTick === w.tick) P.hitDmg += dmg; else { P.hitTick = w.tick; P.hitDmg = dmg; }
  P.hitSrc = src.id;
}

function nearestFoe(w: World, u: Unit, radius: number): Unit | null {
  let best: Unit | null = null, bd = radius * radius;
  for (const e of w.units) {
    if (e.team === u.team || e.state === 'dead' || e.disp < 0) continue;
    const dx = e.x - u.x, dz = e.z - u.z, d = dx * dx + dz * dz;
    if (d < bd || (d === bd && !best)) { best = e; bd = d; }
  }
  return best;
}
function aim(w: World, u: Unit, t: Unit): void {
  const why = REASONS.indexOf('nearest');
  if (u.mode === MODE_ENGAGE && u.target === t.id) return;
  u.mode = MODE_ENGAGE; u.target = t.id; u.why = why;
  w.events.push({ t: w.tick, type: 'intent', id: u.id, mode: MODE_NAMES[MODE_ENGAGE], target: t.id, reason: 'nearest' });
}

/** 틱마다(성향 판단 뒤 · 표적 찾기 전): 기억해 둔 입력을 쓰고, 손이 닿아 있는 동안·뗀 순간의 표적을 정한다. */
export function tickPilot(w: World): void {
  const P = w.pilot, R = pilotRule(w); if (!P || !R) return;
  const u = w.units[P.id];
  if (P.buf) {
    const act = ACTS[P.buf]!;
    if (w.tick > P.bufUntil || u.state === 'dead') P.buf = 0;
    else if (act !== 'skill' && pilotCan(w, act) === 'now') fire(w, act);
  }
  const H = R.hand; if (!H) return;
  if (u.state === 'dead') { P.hand = 0; return; }
  const on = P.x !== 0 || P.z !== 0 || w.tick < P.dashUntil;
  if (on) {
    P.hand = 1;
    if (u.mode !== MODE_RETREAT) { const t = nearestFoe(w, u, H.radius); if (t) aim(w, u, t); u.decideAt = Math.max(u.decideAt, w.tick + 2); }
  } else if (P.hand) {
    P.hand = 0;
    const t = u.mode !== MODE_RETREAT ? nearestFoe(w, u, H.radius) : null;
    if (t) { aim(w, u, t); u.decideAt = w.tick + secToTicks(H.holdSec, 1); } else u.decideAt = Math.min(u.decideAt, w.tick + 1);
    w.events.push({ t: w.tick, type: 'pilot', id: u.id, act: 'release' });
  }
}

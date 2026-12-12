// 일반기(9단계 2026-11-06 — 제제 확정 «기사 스킬 = 2종(일반기 1 + 필살기 1)»). rules.arena.skill.enabled 일 때만(키 없음·꺼짐 = 없음 — 옛 판·옛 골든 그대로).
// ⚑C(클로드 추측 — 이름·수치 전부 시험값, src/data/arenaBonds.json _source): 기사 종류마다 하나 · 쿨타임만(마나는 뒤) · 예비동작 없이 바로 한 번 타격(지금 성향 표적이 사거리 안일 때) ·
//   «아낌»: 필살기가 준비됐거나 saveSec 안에 준비되면 일반기를 쓰지 않는다(판단 4단계 «아낌»과 같은 결 — 필살기가 없는 마법 기사는 아끼지 않는다) ·
//   못 쓰는 때 = 쓰러짐 · 그로기 · 공중 · 경직 · 필살기 예고·돌진 중 · 물러서는 중 · 개전 뒤 firstUseSec 전(첫 쿨로 건다).
// 같은 틱에 쓰는 일반기끼리는 «동시»(먼저 처리된 쪽이 상대 것을 지우지 못하게 — 쓸 기사를 먼저 다 정한 뒤 친다 · 쓰러짐 이벤트는 묶음 끝) — enemy 스위치를 켜도 팀 차례 이점이 없게.
// 타격은 기존 applyHit(종류 secondary — 필살기 명중·Order 와 섞이지 않게) · 필살기 예고를 끊지 않는다(차단은 강공격·스매싱·돌진만 — 기존 규칙 그대로).
import type { SkillDef } from '../rules.ts';
import type { Unit, World } from '../types.ts';
import { secToTicks } from '../time.ts';
import { deathsLast, MODE_RETREAT } from '../arena.ts';
import { applyHit } from './combat.ts';
import { dashOf } from './dash.ts';
import { ultOf } from './enemyUlt.ts';
import { scoreTargets } from './disposition.ts';
import { pilotSkillAsked, pilotSkillByHand, pilotSkillUsed } from './pilot.ts';

export type SkillKind = 'none' | 'ready' | 'cool' | 'save';
/** 그 기사의 일반기 정의(규칙이 꺼졌거나 그 종류에 없으면 null · 적 팀은 enemy 스위치가 켜졌을 때만). */
export function skillDefOf(w: World, u: Unit): SkillDef | null {
  const S = w.rules.arena?.enabled ? w.rules.arena.skill : undefined; if (!S?.enabled || u.disp < 0) return null;
  if (u.team !== 0 && !S.enemy) return null;
  return S.defs[u.type] ?? null;
}
/** «아낌»(순수 판정): 필살기가 있는 기사 · 필살기 재사용까지 saveTicks 이하(준비됨 = 0 포함) → 일반기를 아낀다. */
export function skillSaved(hasUlt: boolean, ultCd: number, saveTicks: number): boolean { return hasUlt && ultCd <= saveTicks; }
/** 이 기사가 지금 일반기를 아끼는 중인가. */
export function skillSaving(w: World, u: Unit): boolean {
  const S = w.rules.arena?.skill; if (!S) return false;
  return skillSaved(!!(w.rules.enemyUlt?.enabled && w.rules.unitTypes[u.type].enemyUlt), u.ultCd, secToTicks(S.saveSec));
}
/** 이 표적에 지금 액티브를 아끼나(4단계 보류/발동). 옛 판 = 예약이면 늘 아낌. 명세 맞춤(arena.skill.judgeReserve — 판단 명세 4-3 · 4-4):
 *  예약이면 U' = (표적 축 점수×100 + activeValue) × (1 − reserveK × 판단력/20) 이 보류 후보(같은 표적 공격 = 축 점수×100)보다 클 때만 쓴다 — 판단력이 낮으면 궁극기 직전에도 써 버린다(능력치 차이 🔵). */
export function skillHeld(w: World, u: Unit, t: Unit): boolean {
  const S = w.rules.arena?.skill; if (!S || !skillSaving(w, u)) return false;
  if (!S.judgeReserve) return true;
  const j = w.rules.unitTypes[u.type].stats?.judgment ?? 20, base = (scoreTargets(w, u, [t])[0]?.score ?? 0) * 100;
  return !((base + (S.activeValue ?? 30)) * (1 - (S.reserveK ?? 1) * j / 20) > base);
}
/** 일반기 상태(읽기 — 화면의 포트레이트 칸): none = 없음 · cool = 쿨(frac 1 → 0 · sec 남은 초 올림용 틱) · save = 아끼는 중 · ready = 준비. */
export function skillState(w: World, u: Unit): { kind: SkillKind; frac: number; sec: number } {
  const def = skillDefOf(w, u); if (!def) return { kind: 'none', frac: 0, sec: 0 };
  if (u.skillCd > 0) { const total = Math.max(secToTicks(def.cooldownSec, 1), u.skillCd); return { kind: 'cool', frac: Math.max(0, Math.min(1, u.skillCd / total)), sec: u.skillCd }; }
  return { kind: skillSaving(w, u) ? 'save' : 'ready', frac: 0, sec: 0 };
}

/** 세계 준비(spawnArena 뒤): 일반기가 있는 기사에게 첫 사용 대기를 건다. */
export function initSkills(w: World): void {
  const S = w.rules.arena?.skill; if (!S?.enabled) return;
  // 팀 안 순번만큼 엇갈림(staggerSec — 셋이 같은 틱에 한꺼번에 쓰지 않게 · 같은 순번은 두 팀이 같은 틱)
  const seen: [number, number] = [0, 0];
  for (const u of w.units) { if (u.disp < 0) continue; const slot = seen[u.team]++; if (skillDefOf(w, u)) u.skillCd = secToTicks(S.firstUseSec + slot * (S.staggerSec ?? 0), 0); }
}

/** 틱마다(필살기·돌진 뒤 · 전투 전): 쿨 줄이기 → 쓸 기사를 먼저 다 정함 → 한꺼번에 침. */
export function tickSkills(w: World): void {
  const S = w.rules.arena?.enabled ? w.rules.arena.skill : undefined; if (!S?.enabled) return;
  const due: { u: Unit; t: Unit; def: SkillDef }[] = [];
  for (const u of w.units) {
    const def = skillDefOf(w, u); if (!def) continue;
    if (u.skillCd > 0) { u.skillCd--; if (u.skillCd > 0) continue; }
    if (u.state === 'dead' || u.groggy > 0 || u.airborne > 0 || u.stun > 0 || u.mode === MODE_RETREAT) continue;
    if ((w.enemyUlts.length && ultOf(w, u)) || (w.dashes.length && dashOf(w, u))) continue;
    const t = u.target >= 0 ? w.units[u.target] : null; if (!t || t.state === 'dead' || t.team === u.team) continue;
    const hand = pilotSkillByHand(w, u);   // 조작 기사의 액티브를 손으로(조작 다듬기 — skillByHand 스위치 · 꺼짐 = 아래 옛 판단 그대로)
    if (hand ? !pilotSkillAsked(w) : skillHeld(w, u, t)) continue;
    const dx = t.x - u.x, dz = t.z - u.z; if (dx * dx + dz * dz > def.range * def.range) continue;
    due.push({ u, t, def });
  }
  if (!due.length) return;
  const mark = w.events.length;
  for (const d of due) {
    const { u, t, def } = d;
    u.skillCd = secToTicks(def.cooldownSec, 1); u.facing = t.x >= u.x ? 1 : -1;
    if (pilotSkillByHand(w, u)) pilotSkillUsed(w);
    const alive = t.state !== 'dead';
    w.events.push({ t: w.tick, type: 'skill', id: u.id, skill: def.id, target: t.id, hit: alive });
    if (alive) applyHit(w, u, t, def.dmg, def.postureDmg, def.knockback, 'secondary', 0, 0, false, def.id);
  }
  deathsLast(w, mark);
}

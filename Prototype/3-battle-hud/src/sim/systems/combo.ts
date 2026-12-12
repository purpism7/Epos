// 연계 = 호응(9단계 2026-11-06 — 제제 확정 «필살기·연계기 트리거 발동 → 호응 → 결과 화면 노출»).
// 규칙(제제 원문 그대로): 기사 스킬 = 일반기 1 + 필살기 1 · 연계기는 스킬 칸이 아니라 두 기사의 «관계(짝 A×B)»에 붙는다.
//   호응 = A 가 필살기를 쓰는 순간, 관계가 있는 B 가 근처에 있으면 동시에 «호응 동작»을 한다 — B 의 필살기를 쓰는 것이 아니다 · 비용·쿨타임 없음 · 관계 + 근처면 늘 따라온다 · 근처에 없으면 발동하지 않는다.
//   범용 호응 동작(관계만 있으면): 타격형 필살기 → 같이 뛰어들어 «따라 찍기» = 원 필살기의 0.5배 / 보호형 필살기 → «넓히기» = 더 넓은 범위에 적용.
//   특화 짝(제제 확정 2026-11-06 «기술 연관 특화»): 정해진 방향(«검 기사 필살기 → 마법 기사 호응»)에서만 전용 호응 동작·전용 이름·연출 — v0 = «피해 영역 확장(넓히기)»: 검 기사의 내려찍기 범위가 넓어진다(따라 찍기 0.5배가 아니다).
//     반대 방향(마법 기사 필살기 → 검 기사 호응)은 범용 규칙. (나중 확장 메모: 무속성 마법 = 영역 확장 / 불 속성 마법 = 찍은 자리에 불 피해 추가 — 이번엔 넓히기만.)
// 이 파일 = ① 순수 판정(누가 호응하나 · 어떤 동작 · 효과 배율 — 시뮬 상태를 안 읽는다, Node 시험) ② 시뮬 연결(필살기 발동 틱에 enemyUlt.fireUlt 가 부른다).
// ⚑C(클로드 추측 — arenaBonds.json _source): «쓰는 순간» = 발동 틱(예고가 끝나 실제로 터지는 틱) · «근처» = 그 틱의 A 자리에서 near 안(짝마다 near 를 따로 둘 수 있다) · 따라 찍기는 조준점에 즉시(B 는 자리 이동 없음 — 뛰어드는 그림은 화면 몫) ·
//   B 의 상태(쿨타임·예비동작·자리)는 아무것도 안 바꾼다(비용 0) · 호응 순서 = 특화 짝 먼저 → 가까운 순 → id 순 · 새 상태 없음(해시 불변 — 타격 결과만 남는다) · 넓히기는 여럿이 호응해도 한 번만(겹치지 않음).
import type { ComboBond, ComboRule, DeputySkillDef } from '../rules.ts';
import type { Unit, World } from '../types.ts';
import type { Grid } from '../grid.ts';
import { areaHitOne, areaStrike } from './combat.ts';

/** 필살기 분류: 타격형 / 보호형 */
export type ComboKind = 'strike' | 'protect';
/** 호응 동작: 따라 찍기 / 넓히기 */
export type ComboAction = 'follow' | 'widen';
/** 판정에 필요한 것만 추린 기사(순수 함수 입력). */
export type ComboUnit = { id: number; type: string; team: number; x: number; z: number; alive: boolean; groggy: boolean };
/** special = 특화 짝 열쇠('' = 범용) · action = 호응 동작 */
export type ComboPick = { id: number; special: string; action: ComboAction; dist: number };

/** 두 종류 사이의 관계(순서 무관) — 없으면 null. */
export function bondOf(C: ComboRule, a: string, b: string): ComboBond | null {
  for (const k of C.bonds) if ((k.a === a && k.b === b) || (k.a === b && k.b === a)) return k;
  return null;
}

/** 필살기 분류: 표(ultKinds)에 있으면 그것 · 없으면 효과로(보호막·회복 = 보호형 · 그 밖 = 타격형). */
export function ultKindOf(C: ComboRule, def: Pick<DeputySkillDef, 'id' | 'effect'>): ComboKind {
  const k = C.ultKinds?.[def.id]; if (k) return k;
  return def.effect === 'areaShield' || def.effect === 'areaHeal' ? 'protect' : 'strike';
}
/** 범용 호응 동작: 타격형 → 따라 찍기 · 보호형 → 넓히기. */
export function genericAction(kind: ComboKind): ComboAction { return kind === 'protect' ? 'widen' : 'follow'; }
/** 이 관계에서 «시전자 종류 = caster»일 때의 호응: 특화 방향이면 전용 열쇠·전용 동작, 아니면 범용(필살기 분류대로). */
export function bondResponse(bond: ComboBond, caster: string, kind: ComboKind): { special: string; action: ComboAction } {
  const S = bond.special;
  return S && S.from === caster ? { special: S.id, action: S.action } : { special: '', action: genericAction(kind) };
}

/** 누가 호응하나(순수): 같은 팀 · 자기 아님 · 살아 있음 · 그로기 아님 · 관계 켜짐 · near 안(관계에 near 가 있으면 그 값). kind = 시전자 필살기 분류(범용 동작을 정한다).
 *  순서 = 특화 짝 먼저 → 가까운 순 → id 순 · 최대 maxResponders 명. 꺼졌으면 빈 목록. */
export function comboResponders(C: ComboRule | undefined | null, caster: ComboUnit, units: readonly ComboUnit[], kind: ComboKind = 'strike'): ComboPick[] {
  if (!C?.enabled) return [];
  if (!C.enemy && caster.team !== 0) return [];
  const out: ComboPick[] = [];
  for (const o of units) {
    if (o.id === caster.id || o.team !== caster.team || !o.alive || o.groggy) continue;
    const b = bondOf(C, caster.type, o.type); if (!b || !b.on) continue;
    const near = b.near ?? C.near, dx = o.x - caster.x, dz = o.z - caster.z, d2 = dx * dx + dz * dz; if (d2 > near * near) continue;
    out.push({ id: o.id, ...bondResponse(b, caster.type, kind), dist: Math.sqrt(d2) });
  }
  out.sort((p, q) => (p.special ? 0 : 1) - (q.special ? 0 : 1) || p.dist - q.dist || p.id - q.id);
  const max = C.maxResponders ?? out.length;
  return out.slice(0, Math.max(0, Math.floor(max)));
}

/** 호응 효과(순수): 따라 찍기 = 피해·체간·밀침 × followMul(범위 그대로) · 넓히기 = 범위 × widenMul(피해는 원 필살기 그대로 — 호응 기사의 타격은 없다). 비용·쿨타임은 늘 0. */
export function comboEffect(C: ComboRule, action: ComboAction): { dmgMul: number; radiusMul: number; cost: 0; cooldownSec: 0 } {
  return action === 'widen' ? { dmgMul: 0, radiusMul: C.widenMul, cost: 0, cooldownSec: 0 } : { dmgMul: C.followMul, radiusMul: 1, cost: 0, cooldownSec: 0 };
}
/** 따라 찍기의 기술 값(순수 — 원 필살기 사본): 조준점 범위 타격(관통 돌진이면 종점 충격 반경을 범위로) × followMul. */
export function followDef(C: ComboRule, def: DeputySkillDef): DeputySkillDef {
  const m = comboEffect(C, 'follow').dmgMul, radius = def.effect === 'pathStrike' ? def.endRadius ?? def.radius : def.radius;
  return { ...def, effect: 'areaDamage', radius, dmg: def.dmg * m, postureDmg: def.postureDmg * m, knockback: def.knockback * m };
}
/** 넓힌 필살기의 기술 값(순수 — 원 필살기 사본): 범위 × widenMul · 나머지(피해·보호막 양 등)는 그대로. */
export function widenDef(C: ComboRule, def: DeputySkillDef): DeputySkillDef { return { ...def, radius: def.radius * comboEffect(C, 'widen').radiusMul }; }

const pick = (u: Unit): ComboUnit => ({ id: u.id, type: u.type, team: u.team, x: u.x, z: u.z, alive: u.state !== 'dead', groggy: u.groggy > 0 });

/** 시뮬: 이 기사가 지금 이 필살기를 터뜨리면 누가 어떻게 호응하나(아레나 · 스위치 켬일 때만 — 아니면 빈 목록 = 옛 판 그대로). 발동 판정 «전»에 부른다(같은 틱 A 의 타격으로 바뀐 것을 읽지 않게). */
export function comboFor(w: World, u: Unit, def: DeputySkillDef): ComboPick[] {
  const C = w.rules.arena?.enabled ? w.rules.arena.combo : undefined; if (!C?.enabled || u.disp < 0) return [];
  const ks: ComboUnit[] = []; for (const o of w.units) if (o.disp >= 0 && o.team === u.team) ks.push(pick(o));
  return comboResponders(C, pick(u), ks, ultKindOf(C, def));
}
/** 시뮬: 넓히기 호응이 있으면 범위를 넓힌 기술 값(범위 타격 필살기에만 — 없으면 원래 값 그대로). */
export function comboStrikeDef(w: World, def: DeputySkillDef, picks: readonly ComboPick[]): DeputySkillDef {
  const C = w.rules.arena?.combo; if (!C || !picks.some(p => p.action === 'widen')) return def;
  return widenDef(C, def);
}
/** 시뮬: 조준점 둘레 radius 안의 살아 있는 상대편 수(넓히기로 «더 맞은 수»를 세는 기준 — areaStrike 와 같은 판정: 중심 거리 ≤ radius). */
export function foesIn(w: World, team: number, x: number, z: number, radius: number): number {
  let n = 0; for (const o of w.units) { if (o.team === team || o.state === 'dead') continue; const dx = o.x - x, dz = o.z - z; if (dx * dx + dz * dz <= radius * radius) n++; }
  return n;
}

/** 시뮬: 호응 실행(발동 틱 · A 의 판정 뒤 — 참여 순서대로 이벤트).
 *  따라 찍기 = 조준점(x,z)에 B 이름으로 범위 타격(기존 areaStrike — 맞은 적의 예고 차단·돌진 중단도 같은 규칙) ·
 *  넓히기 = A 의 판정이 이미 넓힌 범위로 끝났다(comboStrikeDef) → 이벤트만(radius = 넓힌 범위 · hits = 넓혀서 더 맞은 수 extra — 첫 넓히기 호응에만).
 *  B 의 쿨타임·예비동작·자리는 안 건드린다(비용 0). 쓰러진 B 의 따라 찍기는 건너뛴다(같은 틱 앞 차례 착탄에 쓰러졌을 때). */
export function fireCombo(w: World, grid: Grid, a: Unit, def: DeputySkillDef, x: number, z: number, picks: readonly ComboPick[], wide: { radius: number; extra: number } | null = null, pre: readonly number[] | null = null): void {
  const C = w.rules.arena?.combo; if (!C || !picks.length) return;
  const fdef = followDef(C, def);
  let order = 0, widened = false;
  for (const p of picks) {
    const b = w.units[p.id];
    if (p.action === 'widen') {
      w.events.push({ t: w.tick, type: 'combo', id: a.id, by: b.id, skill: def.id, kind: 'widen', special: p.special, order: order++, x, z, radius: wide ? wide.radius : widenDef(C, def).radius, hits: wide && !widened ? wide.extra : 0 });
      widened = true; continue;
    }
    let hits: number;
    if (pre) {   // 명세 맞춤(simul): A 타격 전 표적 그대로 · id 순 · 같은 틱에 쓰러진 B 도 친다 · A 에 이미 쓰러진 적은 «맞음»으로 세되 피해를 다시 주지 않는다(쓰러짐 이벤트 1번 — 명세 시험 14)
      hits = pre.length;
      for (const id of pre) { const o = w.units[id]; if (o.state !== 'dead') areaHitOne(w, b, fdef, x, z, o); }
    } else {
      if (b.state === 'dead') continue;
      hits = areaStrike(w, grid, b, fdef, x, z);
    }
    w.events.push({ t: w.tick, type: 'combo', id: a.id, by: b.id, skill: def.id, kind: 'follow', special: p.special, order: order++, x, z, radius: fdef.radius, hits });
  }
}

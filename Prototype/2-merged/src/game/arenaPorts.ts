// 아레나 «트리거 예고» 판정(9단계 2026-11-06 — 제제 확정 «화면 왼쪽에 세로로 내 기사 포트레이트 3개 + 각 포트레이트에 스킬 아이콘 2개(일반기·필살기) + 쿨타임 고리 + 완료(준비됨) 빛»). 순수(DOM 없음 — Node 시험).
//   포트레이트마다: 체력 비율 · 쓰러짐 · 일반기 칸(준비 / 쿨 / 아끼는 중 / 없음) · 필살기 칸(준비 / 쓰는 중 / 쿨 / 기다리는 중·아끼는 중 / 없음) + 남은 쿨 비율(고리).
//   관계 끈: 내 기사 둘 사이에 관계(arena.combo.bonds)가 켜져 있으면 줄 하나 — 지금 서로 near 안이면 «가까움»(호응할 수 있는 거리 — 얇은 끈이 밝아진다), 멀면 옅게. 관계가 없으면 줄도 없다.
// 시뮬은 읽기만(★9). 필살기 상태 = 아래 띠 카드와 같은 함수(arenaStats.ultView — 한 곳에서만 정한다).
import type { Unit, World } from '../sim/types.ts';
import { bondOf } from '../sim/systems/combo.ts';
import { skillState } from '../sim/systems/skill.ts';
import { ultCdFrac, ultView } from './arenaStats.ts';
import type { ArenaText } from './arenaText.ts';

export type SlotKind = 'none' | 'ready' | 'cool' | 'casting' | 'hold' | 'save' | 'dead';
export type SlotState = { kind: SlotKind; frac: number; sec: number };
export type PortState = { hp: number; dead: boolean; skill: SlotState; ult: SlotState };
/** a·b = 포트레이트 차례 번호(위에서부터) */
export type PortLink = { a: number; b: number; near: boolean; special: boolean };

/** 일반기 칸: 규칙이 없거나 그 종류에 일반기가 없으면 none · 쿨이면 cool(남은 비율) · 필살기 때문에 아끼는 중이면 save · 아니면 ready. */
export function skillSlot(w: World, u: Unit): SlotState {
  const s = skillState(w, u);
  if (s.kind === 'cool') return { kind: 'cool', frac: s.frac, sec: s.sec };
  return { kind: u.state === 'dead' ? 'dead' : s.kind, frac: 0, sec: 0 };
}
/** 필살기 칸(아래 띠 카드와 같은 판정). */
export function ultSlot(w: World, u: Unit, text: ArenaText): SlotState {
  const v = ultView(w, u, text);
  return { kind: v.kind, frac: v.kind === 'cool' ? ultCdFrac(w, u) : 0, sec: 0 };
}
/** 포트레이트 상태(ids 차례 그대로). */
export function portStates(w: World, ids: readonly number[], text: ArenaText): PortState[] {
  return ids.map(id => { const u = w.units[id]; return { hp: Math.max(0, u.hp) / w.rules.unitTypes[u.type].hp, dead: u.state === 'dead', skill: skillSlot(w, u), ult: ultSlot(w, u, text) }; });
}
/** 관계 끈(ids 차례의 모든 쌍): 관계가 켜진 쌍만 · 둘 다 살아 있을 때만 · near = 지금 거리 ≤ 그 짝의 «근처»(관계 줄의 near · 없으면 arena.combo.near). 연계 규칙이 꺼졌으면 빈 목록. */
export function portLinks(w: World, ids: readonly number[]): PortLink[] {
  const C = w.rules.arena?.combo; if (!C?.enabled) return [];
  const out: PortLink[] = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const a = w.units[ids[i]], b = w.units[ids[j]]; if (a.state === 'dead' || b.state === 'dead') continue;
    const bond = bondOf(C, a.type, b.type); if (!bond || !bond.on) continue;
    const dx = a.x - b.x, dz = a.z - b.z;
    const near = bond.near ?? C.near;
    out.push({ a: i, b: j, near: dx * dx + dz * dz <= near * near, special: !!bond.special });
  }
  return out;
}

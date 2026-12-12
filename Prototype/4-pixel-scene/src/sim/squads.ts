// 분대(Round 17, 제제 2026-10-25 다자회의 확정 «분대가 기본 명령 단위») — 식별·직접 지휘 가능 판정·선택 집합 풀기.
// 전부 «읽기만» 하는 함수(상태를 바꾸지 않음) — 명령(시뮬 orders·tactics)과 화면(세션·UI 미리보기)이 같은 함수를 써서 «강조된 분대 = 실제 명령받는 분대».
// 분대 = world.squads[si](rules.squads 순서) · 병사 u.squad = si · 지휘관·부관은 −1. 살아 있는 병사가 하나도 없는 분대는 없는 것으로 본다.
// 직접 지휘 가능(제제 확정 2-2): 그 분대의 살아 있는 병사 중 **한 명이라도** 지휘관의 직접 지휘 반경(orders.squad.radius) 안이면 분대 전체에 명령할 수 있다.
//   · 자동 선택(3-1) = 직접 지휘 가능한 아군 분대 전부(위임 중인 분대는 뺀다 — 7-4) · 수동 선택 = 선택 집합 ∩ 직접 지휘 가능(불가능한 분대는 적용 안 하고 «제외»로 알림 — 6-2 제안)
//   · 명령 문자열 squads = «0,2,13»(id 오름차순, 쉼표) — 명령은 평평한 객체라 배열 대신 문자열(★4). 없음 = 자동.
// 스위치 orders.squad.enabled 가 없거나 false 면 옛 규칙(병사 개별 반경) — 옛 리플레이·옛 골든 그대로.
import type { Unit, World } from './types.ts';

export type SquadRule = { enabled: boolean; radius: number; cost: SquadCostRule };
/** 다중 선택 전법 비용 정책(6-3 — 제제 확정 «분대 수만큼 비용에 영향», 수치·방식은 미확정): mode none = 기본(쿨타임 그대로·Order 0 — 회귀 기준) · cooldown = 쿨타임 × (1 + perSquadCdMul × (n − 1)) · order = Order orderPerSquad × n(첫 분대 무료면 n − 1). 병사 수에 비례시키지 않는다(제제). */
export type SquadCostRule = { mode: 'none' | 'cooldown' | 'order'; perSquadCdMul: number; orderPerSquad: number; firstFree: boolean };

export type SquadView = { id: number; type: string; alive: number; cx: number; cz: number; near: boolean; lead: number };   // lead = 위임받은 부관 번호 d(−1 = 없음)

export function squadRule(w: World): SquadRule | null { const S = w.rules.orders?.squad; return S?.enabled ? S : null; }

/** 문자열 «0,2,13» → 정수 id 목록(중복 제거·오름차순). 숫자 아닌 조각은 버린다. */
export function parseSquads(s: string | undefined): number[] {
  if (!s) return [];
  const out: number[] = [];
  for (const p of s.split(',')) { const n = Number(p); if (Number.isInteger(n) && n >= 0 && !out.includes(n)) out.push(n); }
  return out.sort((a, b) => a - b);
}
export function squadsArg(ids: readonly number[]): string { return [...ids].sort((a, b) => a - b).join(','); }

/** 아군 분대 요약(id 순) — 살아 있는 병사가 있는 것만. R = 직접 지휘 반경(없으면 규칙 값). */
export function allySquads(w: World, R = squadRule(w)?.radius ?? 0): SquadView[] {
  const c = w.units[w.commanderId], r2 = R * R, acc = new Map<number, SquadView>();
  for (const u of w.units) {
    if (u.team !== 0 || u.role !== 'soldier' || u.state === 'dead' || u.squad < 0) continue;
    let v = acc.get(u.squad); if (!v) { v = { id: u.squad, type: u.type, alive: 0, cx: 0, cz: 0, near: false, lead: -1 }; acc.set(u.squad, v); }
    v.alive++; v.cx += u.x; v.cz += u.z;
    if (!v.near && c.state !== 'dead') { const dx = u.x - c.x, dz = u.z - c.z; if (dx * dx + dz * dz <= r2) v.near = true; }
  }
  const out = [...acc.values()].sort((a, b) => a.id - b.id);
  for (const v of out) { v.cx /= v.alive; v.cz /= v.alive; v.lead = delegateOf(w, v.id); }
  return out;
}

/** 분대 si 를 위임받아 통솔 중인 아군 부관 번호(d) — 없으면 −1. 위임(cmd 4)은 Round 17 C 단계; 그 전엔 늘 −1. */
export function delegateOf(w: World, si: number): number {
  for (let d = 0; d < w.deputyIds.length; d++) { const u = w.units[w.deputyIds[d]]; if (u.state !== 'dead' && u.cmd === 4 && u.cmdSquad === si) return d; }
  return -1;
}

/** 분대 si 에 «지금» 직접 명령할 수 있나: 살아 있는 병사 중 한 명이라도 지휘관 둘레 R 안. */
export function squadNear(w: World, si: number, R: number): boolean {
  const c = w.units[w.commanderId]; if (c.state === 'dead') return false; const r2 = R * R;
  for (const u of w.units) { if (u.squad !== si || u.team !== 0 || u.role !== 'soldier' || u.state === 'dead') continue; const dx = u.x - c.x, dz = u.z - c.z; if (dx * dx + dz * dz <= r2) return true; }
  return false;
}

export type SquadPick = { picked: number[]; skipped: number[]; selected: number[]; auto: boolean; freed: number[] };   // freed = 위임을 풀고 직접 지휘로 가져오는 분대(수동 선택에 위임 분대가 들어 있을 때 — 7-4 «명시적 재지정»)

/** 선택 집합을 «실제 명령받을 분대»로 푼다. sel 없음 = 자동(직접 지휘 가능 + 위임 중 아님). 수동 = 선택 ∩ 직접 지휘 가능(위임 중이면 풀고 가져옴 — freed), 나머지는 skipped. */
export function resolveSquads(w: World, sel: string | undefined, R: number): SquadPick {
  const views = allySquads(w, R);
  if (sel === undefined) { const picked = views.filter(v => v.near && v.lead < 0).map(v => v.id); return { picked, skipped: [], selected: picked, auto: true, freed: [] }; }
  const want = parseSquads(sel), picked: number[] = [], skipped: number[] = [], freed: number[] = [];
  for (const si of want) { const v = views.find(q => q.id === si); if (v && v.near) { picked.push(si); if (v.lead >= 0) freed.push(si); } else skipped.push(si); }
  return { picked, skipped, selected: want, auto: false, freed };
}

/** 분대들의 살아 있는 병사(id 순). */
export function squadSoldiers(w: World, squads: readonly number[]): Unit[] {
  const out: Unit[] = []; if (!squads.length) return out;
  for (const u of w.units) if (u.team === 0 && u.role === 'soldier' && u.state !== 'dead' && squads.includes(u.squad)) out.push(u);
  return out;
}

/** 전법 비용 계산(6-3): n = 실제 적용 분대 수. 돌려주는 값 = 쿨타임 배율·Order 비용. mode none = 1·0(기본). */
export function squadCost(S: SquadRule, n: number): { cdMul: number; order: number } {
  const C = S.cost; if (!C || n <= 0) return { cdMul: 1, order: 0 };
  const extra = Math.max(0, n - 1);
  if (C.mode === 'cooldown') return { cdMul: 1 + C.perSquadCdMul * extra, order: 0 };
  if (C.mode === 'order') return { cdMul: 1, order: C.orderPerSquad * (C.firstFree ? extra : n) };
  return { cdMul: 1, order: 0 };
}

/** 위임 해제(Round 17 C — 제제 7-4 «명시적 직접 지휘 재지정»): 그 분대를 통솔하던 부관(cmd 4)은 그 자리 대기(cmd 1)로 + leadEnd 이벤트. 위임이 없으면 아무 일도 없다(B 단계에선 늘 그렇다). */
export function freeSquads(w: World, squads: readonly number[]): void {
  if (!squads.length) return;
  for (let d = 0; d < w.deputyIds.length; d++) {
    const u = w.units[w.deputyIds[d]]; if (u.state === 'dead' || u.cmd !== 4 || !squads.includes(u.cmdSquad)) continue;
    if (u.lead >= 0) w.events.push({ t: w.tick, type: 'leadEnd', d, id: u.id, squad: u.lead });
    u.lead = -1; u.leadT = 0; u.cmd = 1; u.cmdX = u.x; u.cmdZ = u.z; u.cmdSquad = -1; u.stance = 0;
  }
}

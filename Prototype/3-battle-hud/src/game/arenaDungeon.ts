// 던전 과정 껍데기(v0 화면 7단계 2026-11-03 — 02_시스템설계/v0-구현보고-화면.md 7단계)의 순수 계산: 노드맵 진행 잠금(지나온·지금·다음 칸 · 갈림길) · 전리품 생성 · 장착 반영 · 유물 가방.
// 제제 원문 «아이템을 얻어 장착하고, 유물을 얻는 것처럼 … 수치값이 제대로 작동될 필요는 없습니다. 과정만 설명하는데 도움되도록» — 전투 수치엔 아무 영향 없음(표시만 · 골든 불변 ★9).
// 데이터 = src/data/arenaDungeon.json(아이템·유물·부위·글) + src/data/arenaTactics.json flow.map.nodes(칸 col·row·next). 난수 없음 — 어느 전리품이 나오나 = 칸 번호로 고정.
// 상태(DungeonRun)는 게임 층(arenaApp)이 들고, 여기 함수는 새 상태를 돌려준다(바꾸지 않음).
import dungeonJson from '../data/arenaDungeon.json' with { type: 'json' };
import type { NodeKind, TacticsData } from './arenaTactics.ts';

export type PartDef = { key: string; label: string; icon: string };
export type ItemDef = { key: string; part: string; name: string; effect: string; /** 실제 효과(추측판 2단계 — 영지 흐름에서만 전투에 들어간다): 공격 · 체력에 더하는 비율(작게 — 격차를 벌리지 않게) */ atk?: number; hp?: number };
export type RelicDef = { key: string; name: string; effect: string };
export type DungeonData = {
  stage: { name: string; lead: string };
  kinds: Record<NodeKind, { label: string; icon: string; sub: string }>;
  parts: PartDef[];
  items: ItemDef[];
  lootByKind: Partial<Record<NodeKind, number>>;
  relics: RelicDef[];
  ui: {
    map: { now: string; nowFirst: string; nowAgain: string; nowEnd: string; back: string; legend: string; bag: string; relicBag: string };
    result: { loot: string };
    loot: { now: string; title: string; equip: string; skip: string };
    equip: { now: string; title: string; items: string; knights: string; empty: string; none: string; done: string; picked: string; worn: string };
    relic: { now: string; title: string; take: string };
    rest: { now: string; title: string; line: string; go: string };
    event: { now: string; title: string; line: string; go: string };
  };
};
export const DUNGEON_DATA = dungeonJson as unknown as DungeonData;

/** 던전 한 바퀴 상태(브라우저에 기억하지 않음): at = 지금 칸(−1 = 아직) · done = 마친 칸 · loot = 방금 얻어 아직 안 입힌 전리품(아이템 키) · bag = 입히지 않고 둔 아이템 · equip[기사 칸][부위] = 아이템 키 · relics = 유물 가방 · sel = 장착 화면에서 고른 전리품 번호 */
export type DungeonRun = { at: number; done: number[]; loot: string[]; bag: string[]; equip: Record<number, Record<string, string>>; relics: string[]; sel: number };
export function newRun(): DungeonRun { return { at: -1, done: [], loot: [], bag: [], equip: {}, relics: [], sel: -1 }; }
/** 던전 상태 기억 열쇠(localStorage — 8단계 이정표 5 · 제제 결정: «처음으로»를 눌러도 안 지움 · «던전» 새로 시작이 덮어씀). 모양이 바뀌면 끝 번호를 올린다. */
export const DUNGEON_STORE_KEY = 'epos-arena-dungeon-v1';
/** 기억된 값(무엇이든) → 던전 상태: 모양이 맞고(칸 번호·마친 칸·전리품·가방·장착·유물·고른 것) 칸 번호가 노드맵 안이면 그 값, 아니면 null(= 저장 없음). 시작 전(at < 0 · 마친 칸 0)도 null. 순수. */
export function parseRun(D: TacticsData, raw: unknown): DungeonRun | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>, N = D.flow.map.nodes.length;
  const idx = (v: unknown) => Number.isInteger(v) && (v as number) >= -1 && (v as number) < N;
  const strs = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string');
  if (!idx(o.at) || !Array.isArray(o.done) || !o.done.every(x => idx(x) && (x as number) >= 0) || !strs(o.loot) || !strs(o.bag) || !strs(o.relics) || !Number.isInteger(o.sel)) return null;
  if (!o.equip || typeof o.equip !== 'object' || Array.isArray(o.equip)) return null;
  const equip: Record<number, Record<string, string>> = {};
  for (const [k, v] of Object.entries(o.equip as Record<string, unknown>)) { if (!/^\d+$/.test(k) || !v || typeof v !== 'object') return null; const parts: Record<string, string> = {}; for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) { if (typeof pv !== 'string') return null; parts[pk] = pv; } equip[Number(k)] = parts; }
  const run: DungeonRun = { at: o.at as number, done: [...new Set(o.done as number[])], loot: [...(o.loot as string[])], bag: [...(o.bag as string[])], equip, relics: [...(o.relics as string[])], sel: o.sel as number };
  if (run.at < 0 && run.done.length === 0) return null;
  return run;
}

/** 전투 칸인가(인카운트 → 전투 → 결과 → 전리품) */
export const BATTLE_KINDS: readonly NodeKind[] = ['practice', 'battle', 'elite', 'boss'];
export const isBattleKind = (k: NodeKind): boolean => BATTLE_KINDS.includes(k);
const nodeIndex = (D: TacticsData, key: string): number => D.flow.map.nodes.findIndex(n => n.key === key);

/** 갈 수 있는 칸(9단계 2026-11-06 — 제제 확정 «노드 일방통행: 이긴 노드 = 잠김(못 돌아감 · 반복 금지)»): 데이터 차례.
 *  아직 안 들어갔으면 맨 왼쪽 열(col 0) · 지금 칸을 마쳤으면(이겼으면) 그 칸의 next(앞으로만) · 지금 칸을 아직 못 마쳤으면(들어갔다 나옴 · 졌음) 그 칸만 —
 *  진 칸은 결과 화면의 «다시하기»로 같은 칸을 다시 싸운다(제제 확정 2026-11-06 2차 — «진 노드도 바로 다시 못 들어감»은 취소). 마친 칸은 어느 경우에도 목록에 없다. */
export function nextNodes(D: TacticsData, run: DungeonRun): number[] {
  const N = D.flow.map.nodes, open = (list: number[]) => list.filter(i => i >= 0 && !run.done.includes(i));
  if (run.at < 0 || !N[run.at]) return open(N.map((n, i) => (n.col === 0 ? i : -1)));
  if (!run.done.includes(run.at)) return [run.at];
  return open(N[run.at].next.map(k => nodeIndex(D, k)));
}
/** 스테이지를 끝냈나(마지막 칸을 마침). */
export function runEnded(D: TacticsData, run: DungeonRun): boolean { const n = D.flow.map.nodes[run.at]; return !!n && run.done.includes(run.at) && n.next.length === 0; }
export function canEnter(D: TacticsData, run: DungeonRun, k: number): boolean { return nextNodes(D, run).includes(k); }
/** 칸에 들어감(갈 수 없는 칸이면 그대로). */
export function enterNode(D: TacticsData, run: DungeonRun, k: number): DungeonRun { return canEnter(D, run, k) ? { ...run, at: k } : run; }
/** 지금 칸을 마침(전투 승리 뒤 전리품 받기 · 휴식·이벤트 «계속» · 유물 «얻는다»). */
export function clearNode(run: DungeonRun): DungeonRun { return run.at < 0 || run.done.includes(run.at) ? run : { ...run, done: [...run.done, run.at] }; }

/** 전리품 만들기(난수 없음): 칸 종류별 수(lootByKind) · 아이템 = (칸 번호 + i) 번째(목록을 돌며). 전투 칸이 아니면 없음. */
export function rollLoot(D: TacticsData, DD: DungeonData, k: number, salt = 0): ItemDef[] {   // salt(추측판 2단계) = 판 번호 — 판마다 다른 전리품(없으면 옛 그대로)
  const node = D.flow.map.nodes[k]; if (!node) return [];
  const n = DD.lootByKind[node.kind] ?? 0, out: ItemDef[] = [];
  for (let i = 0; i < n && DD.items.length; i++) out.push(DD.items[(k + i + salt) % DD.items.length]);
  return out;
}
/** 전투에서 이기고 «전리품 받기»: 지금 칸을 마치고 전리품을 손에(아직 안 입힘) · 고른 것 없음. */
export function gainLoot(D: TacticsData, DD: DungeonData, run: DungeonRun, salt = 0): DungeonRun {
  const r = clearNode(run);
  return { ...r, loot: rollLoot(D, DD, r.at, salt).map(i => i.key), sel: -1 };
}
/** 전리품 하나 고르기(장착 화면 — 같은 것을 다시 누르면 풀림 · 없는 번호는 풀림). */
export function pickLoot(run: DungeonRun, i: number): DungeonRun { return { ...run, sel: i >= 0 && i < run.loot.length && i !== run.sel ? i : -1 }; }
/** 고른 전리품을 기사(편성 칸)에게 입힘: 그 부위에 있던 것은 가방으로 · 손에서 빠짐 · 고른 것 풀림. 고른 것이 없으면 그대로. 전투 수치는 안 바뀐다(표시만). */
export function wearOn(DD: DungeonData, run: DungeonRun, slot: number): DungeonRun {
  const key = run.loot[run.sel]; const item = DD.items.find(x => x.key === key); if (!item || slot < 0) return run;
  const mine = { ...(run.equip[slot] ?? {}) }, prev = mine[item.part];
  mine[item.part] = item.key;
  const loot = run.loot.filter((_, i) => i !== run.sel), bag = prev ? [...run.bag, prev] : run.bag.slice();
  return { ...run, loot, bag, equip: { ...run.equip, [slot]: mine }, sel: -1 };
}
/** 장착을 끝내고 노드맵으로: 손에 남은 전리품은 가방으로. */
export function stashLoot(run: DungeonRun): DungeonRun { return run.loot.length ? { ...run, bag: [...run.bag, ...run.loot], loot: [], sel: -1 } : { ...run, sel: -1 }; }
/** 보물 칸의 유물(난수 없음 — 칸 번호로 고정). */
export function relicAt(DD: DungeonData, k: number): RelicDef | null { return DD.relics.length ? DD.relics[k % DD.relics.length] : null; }
/** 유물 «얻는다»: 지금 칸을 마치고 가방에. */
export function takeRelic(DD: DungeonData, run: DungeonRun): DungeonRun {
  const r = clearNode(run), rel = relicAt(DD, r.at);
  return rel ? { ...r, relics: [...r.relics, rel.key] } : r;
}

// ── 화면 모델(UI 는 데이터를 모른다 — 글·칸·켜짐만) ──
export type NodeState = 'done' | 'now' | 'next' | 'locked';
export type MapNode = { i: number; key: string; kind: NodeKind; kindLabel: string; icon: string; label: string; sub: string; state: NodeState; x: number; y: number; last: boolean };
export type MapEdge = { from: number; to: number; x1: number; y1: number; x2: number; y2: number; lit: boolean };
export type DungeonMapModel = { title: string; lead: string; now: string; stage: string; legend: string; back: string; nodes: MapNode[]; edges: MapEdge[]; cols: number; rows: number; /** 스테이지를 끝냈나(영지 흐름 — 돌아가기 단추가 금색 큰 단추가 된다 · 게임 층이 채움) */ ended?: boolean; bag: { items: number; relics: number; itemsLabel: string; relicsLabel: string } };
/** 노드맵: 칸 자리(열·줄 → 0~100 비율) · 상태(지나온·지금·다음·잠김) · 칸 사이 선(점선 — 지금 칸에서 다음 칸으로 가는 선은 밝게). */
export function dungeonMapModel(D: TacticsData, DD: DungeonData, run: DungeonRun): DungeonMapModel {
  const N = D.flow.map.nodes, M = D.flow.map, U = DD.ui.map;
  const cols = Math.max(1, ...N.map(n => n.col + 1)), rows = Math.max(1, ...N.map(n => n.row + 1));
  const next = new Set(nextNodes(D, run));
  const pos = (n: { col: number; row: number }) => ({ x: ((n.col + 0.5) / cols) * 100, y: ((n.row + 0.5) / rows) * 100 });
  const nodes: MapNode[] = N.map((n, i) => {
    const state: NodeState = i === run.at ? 'now' : run.done.includes(i) ? 'done' : next.has(i) ? 'next' : 'locked';
    const K = DD.kinds[n.kind];
    return { i, key: n.key, kind: n.kind, kindLabel: M.kindLabels[n.kind] ?? K?.label ?? n.kind, icon: K?.icon ?? 'fire', label: n.label, sub: n.sub, state, ...pos(n), last: i === N.length - 1 };
  });
  const edges: MapEdge[] = [];
  N.forEach((n, i) => n.next.forEach(k => { const j = nodeIndex(D, k); if (j < 0) return; const a = pos(n), b = pos(N[j]); edges.push({ from: i, to: j, x1: a.x, y1: a.y, x2: b.x, y2: b.y, lit: i === run.at && next.has(j) }); }));
  const ended = run.at >= 0 && run.done.includes(run.at) && N[run.at]?.next.length === 0;
  const now = run.at < 0 ? U.nowFirst : ended ? U.nowEnd : !run.done.includes(run.at) ? U.nowAgain : U.now;
  return { title: M.title, lead: M.lead, now, stage: DD.stage.name, legend: U.legend, back: U.back, nodes, edges, cols, rows, bag: { items: run.bag.length + Object.values(run.equip).reduce((s, e) => s + Object.keys(e).length, 0), relics: run.relics.length, itemsLabel: U.bag, relicsLabel: U.relicBag } };
}

export type LootCard = { i: number; key: string; name: string; effect: string; part: string; partLabel: string; icon: string; sel: boolean };
export type LootModel = { now: string; title: string; items: LootCard[]; equip: string; skip: string };
const lootCards = (DD: DungeonData, run: DungeonRun): LootCard[] => run.loot.map((key, i) => { const it = DD.items.find(x => x.key === key), p = DD.parts.find(x => x.key === it?.part); return { i, key, name: it?.name ?? key, effect: it?.effect ?? '', part: it?.part ?? '', partLabel: p?.label ?? '', icon: p?.icon ?? 'sword', sel: i === run.sel }; });
/** 전리품 화면: 얻은 아이템 카드 1~2 + «기사에게 입히기» / «노드맵으로». */
export function lootModel(DD: DungeonData, run: DungeonRun): LootModel { const U = DD.ui.loot; return { now: U.now, title: U.title, items: lootCards(DD, run), equip: U.equip, skip: U.skip }; }

export type EquipKnight = { slot: number; name: string; icon: string; parts: { key: string; label: string; icon: string; item: string }[] };
export type EquipModel = { now: string; title: string; itemsHead: string; knightsHead: string; items: LootCard[]; none: string; knights: EquipKnight[]; picked: boolean; hint: string; done: string };
/** 장착 화면: 왼쪽 손에 든 전리품(누르면 고름) · 오른쪽 기사 카드 + 부위 칸 3(고른 것이 있을 때 기사를 누르면 들어감). knights = 편성의 아군(이름·그림). */
export function equipModel(DD: DungeonData, run: DungeonRun, knights: { name: string; icon: string }[]): EquipModel {
  const U = DD.ui.equip;
  const nameOf = (key: string | undefined) => (key ? DD.items.find(x => x.key === key)?.name ?? key : U.empty);
  return {
    now: U.now, title: U.title, itemsHead: U.items, knightsHead: U.knights, items: lootCards(DD, run), none: U.none,
    knights: knights.map((k, slot) => ({ slot, name: k.name, icon: k.icon, parts: DD.parts.map(p => ({ key: p.key, label: p.label, icon: p.icon, item: nameOf(run.equip[slot]?.[p.key]) })) })),
    picked: run.sel >= 0 && run.sel < run.loot.length, hint: run.sel >= 0 ? U.picked : '', done: U.done,
  };
}

export type RelicModel = { now: string; title: string; name: string; effect: string; icon: string; take: string; count: number };
/** 유물 화면: 유물 카드 1 + «얻는다». */
export function relicModel(DD: DungeonData, run: DungeonRun): RelicModel {
  const rel = relicAt(DD, run.at), U = DD.ui.relic;
  return { now: U.now, title: U.title, name: rel?.name ?? '', effect: rel?.effect ?? '', icon: 'relic', take: U.take, count: run.relics.length };
}

export type NoteModel = { kind: 'rest' | 'event'; now: string; title: string; line: string; go: string; icon: string };
/** 휴식(«회복했다» 한 줄 + 계속) · 이벤트(«?» 한 줄 + 계속). */
export function noteModel(DD: DungeonData, kind: 'rest' | 'event'): NoteModel {
  const U = DD.ui[kind]; return { kind, now: U.now, title: U.title, line: U.line, go: U.go, icon: DD.kinds[kind]?.icon ?? (kind === 'rest' ? 'heart' : 'question') };
}

/** 장비의 실제 효과(추측판 2단계): 편성 칸(기사)마다 입은 장비의 공격·체력 비율 합. 입은 것이 없으면 0. */
export function gearBonus(DD: DungeonData, run: DungeonRun, slot: number): { atk: number; hp: number } {
  let atk = 0, hp = 0;
  for (const key of Object.values(run.equip[slot] ?? {})) { const it = DD.items.find(x => x.key === key); atk += it?.atk ?? 0; hp += it?.hp ?? 0; }
  return { atk, hp };
}

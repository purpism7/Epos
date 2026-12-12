// 팀 전술·흐름 껍데기 화면(2026-11-03 회의용 — 02_시스템설계/v0-구현보고-화면.md 5·6단계)의 순수 계산: 열별 임무 목록 · 행동반경 칸(임무 기준 = 진한 · 포커스로 더한 칸 = 옅은) · 기본 자리 ·
// 임무 돌려 고르기 · 포커스(어디로 가나 = 화살표 · 누구를 노리나 = 표적 마크) · 화면 모델 · 흐름 전이(start → map → encounter → tactics/setup → battle → result — flowStep).
// 데이터는 전부 src/data/arenaTactics.json(★7). 시뮬엔 아무 영향이 없다 — 임무·범위·행동반경·흐름은 화면에만 있다(껍데기 · 골든 불변 ★9).
// 격자 = 열 4(0 최후열 · 1 후열 · 2 전열 · 3 최전열) × 칸 5(0~4). 아군만 그린다(제제 2026-11-03 «배치 화면에서 적 정보는 빼주세요» — 적 배치는 인카운트 화면).
import tacticsJson from '../data/arenaTactics.json' with { type: 'json' };

/** 칸 하나 = [열, 칸] — «+0»·«-1» 은 자기 칸 기준 상대값 · «3» 은 절대 자리 */
export type CellSpec = [string, string];
export type MissionStatus = 'fix' | 'today' | 'hold' | 'new';
/** short = 역할 한 줄(8단계 — 화면엔 이것만 · desc 의 개발 메모는 도움말에서만) */
export type MissionDef = { label: string; short: string; status: MissionStatus; desc: string; focusWhere: string; focusWho: string; ok: string[]; no: string[]; range: [number, number]; zone: { ally: CellSpec[]; enemy: CellSpec[] } };
export type EnemyPresetDef = { key: string; label: string; fromRoster?: boolean; cells: { col: string; row: number; name: string; tag: string }[] };
export type TacticsUi = {
  title: string; lead: string; ally: string; boardTitle: string; policy: string; policyNote: string;
  panelTitle: string; panelLead: string; panelEmpty: string; missionLabel: string; focusWhereLabel: string; focusWhoLabel: string; focusNote: string;
  rangeTitle: string; rangeNote: string; aggression: string; rangeOf: string; advanced: string; advancedOpen: string; advancedLines: string[]; zoneNote: string; legend: string; toSetup: string; toSetupKey: string;
  /** 8단계(FC26식): 왼쪽 «팀» 판 · 오른쪽 «역할» 판 · 포메이션 줄 · 전선 높이 · 포커스 한 줄 틀 · «?» 도움말 · 「고급 ▾」 · 레이더 제목·6축 이름·메모 · «!» 줄 머리 */
  teamTitle: string; roleTitle: string; formationLabel: string; formationValue: string; lineLabel: string; focusLabel: string; focusLine: string; help: string; helpTitle: string; pick: string; advancedShort: string; advancedShortOpen: string; radarTitle: string; radarAxes: string[]; radarNote: string; warnLabel: string;
};
/** 팀 방침(8단계): 큰 아이콘 · 한 줄 · 두 줄 팁 · 전선 높이(0~100 — 막대 표시만) · 레이더에 더하는 값 */
export type PolicyDef = { key: string; label: string; icon: string; desc: string; tip: string[]; line: number; radar: { atk: number; def: number; front: number } };
export type NodeKind = 'practice' | 'battle' | 'elite' | 'rest' | 'event' | 'treasure' | 'boss';
export type FlowText = {
  start: { title: string; lead: string; dungeon: string; dungeonNote: string; duel: string; duelNote: string };
  map: { title: string; lead: string; back: string; nodes: { key: string; kind: NodeKind; label: string; sub: string; col: number; row: number; next: string[] }[]; kindLabels: Record<NodeKind, string> };
  encounter: { title: string; duelTitle: string; lead: string; duelLead: string; restLead: string; enemyHead: string; allyHead: string; odds: { label: string; good: string; even: string; bad: string }; nodeHead: string; noEnemy: string; tactics: string; setup: string; start: string; startKey: string; back: string; resultMap: string; resultHome: string; setupBack: string };
};
export type TacticsData = {
  columns: { key: string; label: string }[];
  rows: number;
  rowOrder: number[];
  statusLabels: Record<MissionStatus, string>;
  focusWhere: string[]; focusWho: string[];
  focusMarks: { where: Record<string, string>; who: Record<string, { mark: string; sub: string }> };
  focusShift: Record<string, number>;
  byColumn: Record<string, string[]>;
  missions: Record<string, MissionDef>;
  placeByType: Record<string, { col: string; mission: string }>;
  dispBias: Record<string, { bias: number; tip: string }>;
  enemyPresets: EnemyPresetDef[];
  policies: PolicyDef[];
  defaultPolicy: string;
  ui: TacticsUi;
  flow: FlowText;
  /** 2차(명세 판만): 칸 → 전투 시작 자리(열마다 경기장 가운데에서의 x 거리 · 뒷줄로 칠 열 · 칸 한 줄의 z 간격) */
  battleMap?: { colX: Record<string, number>; backCols: string[]; zStep: number };
};
export const TACTICS_DATA = tacticsJson as unknown as TacticsData;

/** 아군 기사 한 명의 자리와 임무(slot = 편성 칸 번호) · where/who = 포커스 내 설정(없으면 임무 기본) */
export type Placed = { slot: number; col: number; row: number; mission: string; where?: string; who?: string };
/** 화면 상태(껍데기 — 브라우저에 기억하지 않음) */
export type TacticsState = { placed: Placed[]; sel: number; policy: string; advOpen: boolean };

export type TacticsKnight = { name: string; type: string; disp: string; dispLabel: string; icon?: string };
export type TacticsEnemy = { name: string; type: string; dispLabel: string };

export type TacticsCell = {
  key: string; col: number; row: number; name: string; tag: string; filled: boolean;
  /** zone = 임무 기준 칸(진한 초록) · extra = 포커스로 더한 칸(옅은 초록) */
  zone: boolean; extra: boolean; sel: boolean; slot: number;
  /** 고른 기사 칸에만: 화살표(어디로) · 표적 마크(누구를) · 마크 작은 글 · 성향 ± */
  arrow: string; mark: string; markSub: string; bias: string;
  /** 8단계 기사 카드 4줄: 이름(name) / 임무(tag) / 포커스 한 단어(focus — «누구를»이 기본이 아니면 그것, 아니면 «어디로») / 열 이름(colLabel) · 종류 그림(icon) */
  focus: string; colLabel: string; icon: string;
};
export type TacticsPanel = {
  colLabel: string; name: string; dispLabel: string; missionKey: string; missionLabel: string; statusKey: MissionStatus; statusLabel: string; desc: string;
  list: { key: string; label: string; on: boolean }[];
  focusWhere: { label: string; on: boolean; mark: string }[]; focusWho: { label: string; on: boolean; mark: string }[];
  ok: string[]; no: string[];
  range: [number, number]; bias: number; biasText: string; biasTip: string; point: number;
  advOpen: boolean; advLines: string[];
  /** 8단계 «역할» 판: 기사 종류 그림 · 역할 한 줄 · 포커스 이름 + 한 줄 */
  icon: string; short: string; focusName: string; focusLine: string;
};
/** 적 격자 칸(이정표 4b 2026-11-03 — 제제 «다시 적 배치도 표시해주세요»): 인카운트와 같은 적 자리(던전 = 잡몹·보스 · 기사대전 = 적 기사) · 보기만 · 고른 기사의 «누구를 노리나» 표적 마크가 이 칸 위에 붙는다 */
export type FoeCell = { key: string; col: number; row: number; name: string; tag: string; filled: boolean; boss: boolean; mark: string; markSub: string };
export type TacticsModel = {
  ui: TacticsUi;
  columns: { key: string; label: string }[];
  rows: number;
  /** 아군 칸(열 0→3 = 최후열→최전열, 칸 0→4) */
  ally: TacticsCell[];
  /** 적 칸(열 0→3 = 적 최후열→적 최전열 — 화면은 거울로 그려 최전열이 아군 쪽) · 없으면(적 자리를 안 넘김) 빈 목록 */
  foes: FoeCell[];
  policies: { key: string; label: string; on: boolean }[];
  panel: TacticsPanel | null;
  /** 8단계(FC26식): 고른 기사 칸(−1 없음) · 방침 카드 3(큰 아이콘·이름·두 줄 팁) · 지금 방침(◀ ▶ + 한 줄 + 전선 높이) · 포메이션 글 · 레이더 6축(0~100) */
  sel: number;
  policyCards: { key: string; label: string; icon: string; tip: string[]; on: boolean }[];
  policyCur: { key: string; label: string; icon: string; desc: string; line: number };
  formation: string;
  radar: { label: string; v: number }[];
};

/** 방침 돌려 고르기(◀ = −1 · ▶ = +1 — 8단계): 방침 3종 안에서만 돈다. 모르는 키면 첫 방침. */
export function cyclePolicy(D: TacticsData, cur: string, dir: number): string {
  const list = D.policies.map(p => p.key); if (!list.length) return cur;
  const i = list.indexOf(cur); if (i < 0) return list[0];
  const n = list.length, d = dir < 0 ? -1 : 1;
  return list[(i + d + n) % n];
}

/** 레이더 6축(8단계 — ⚑C 대충 계산 · 표시만): 공격 = 임무 범위 중간값 평균 + 방침 · 방어 = 100 − 그것 + 방침 · 앞 = 전열·최전열 기사 비율 + 방침 · 뒤 = 후열·최후열 비율 − 방침 · 지속 = 적 쪽 칸이 없는 임무(자리 지킴) 비율 · 범위 = 행동반경 칸 수 평균 ÷ 6. 전부 0~100. */
export function radarModel(D: TacticsData, st: TacticsState): number[] {
  const P = D.policies.find(p => p.key === st.policy) ?? D.policies[0], R = P?.radar ?? { atk: 0, def: 0, front: 0 };
  const n = Math.max(1, st.placed.length);
  const mids = st.placed.map(p => { const m = D.missions[p.mission]; return m ? (m.range[0] + m.range[1]) / 2 : 50; });
  const avgMid = mids.length ? mids.reduce((a, b) => a + b, 0) / n : 50;
  const frontN = st.placed.filter(p => p.col >= 2).length, backN = st.placed.filter(p => p.col <= 1).length;
  const stayN = st.placed.filter(p => (D.missions[p.mission]?.zone.enemy.length ?? 0) === 0).length;
  const cells = st.placed.map(p => { const z = zoneCells(D, p.mission, p.col, p.row); return z.ally.length + z.enemy.length; });
  const avgCells = cells.length ? cells.reduce((a, b) => a + b, 0) / n : 0;
  const c = (v: number) => Math.round(Math.max(0, Math.min(100, v)));
  return [c(avgMid + R.atk), c(100 - avgMid + R.def), c(100 * frontN / n + R.front), c(100 * backN / n - R.front), c(100 * stayN / n), c(100 * avgCells / 6)];
}
/** mob = 던전 잡몹(유리/비등/불리 계산용 — 기사대전 적 기사는 false) */
export type FoeAt = Map<string, { name: string; tag: string; boss: boolean; mob?: boolean }>;

/** 고른 기사의 표적 마크가 붙을 적 칸(이정표 4b — 자리표시 규칙 ⚑C): 기본 = 가장 가까운 적(같은 줄의 맨 앞(최전열 쪽) 적 · 없으면 열 거리 + 줄 거리가 가장 작은 칸) ·
 *  뒷줄 = 적 후열·최후열(열 0·1)의 적 가운데 줄이 가장 가까운 것(없으면 기본) · 다친 적 = 가장 뒤쪽(열 번호 작은) 잡몹 하나(보스 아닌 것 우선 · 줄 가까운 것 — ♥ 자리표시). 적이 없으면 null. */
export function foeMarkCell(D: TacticsData, p: Placed, who: string, foes: FoeAt): string | null {
  const list = [...foes.entries()].map(([key, v]) => { const [c, r] = key.split(':').map(Number); return { key, col: c, row: r, ...v }; }).sort((a, b) => a.col - b.col || a.row - b.row);
  if (!list.length) return null;
  const front = D.columns.length - 1, rowGap = (f: { row: number }) => Math.abs(f.row - p.row);
  const nearest = () => { const same = list.filter(f => f.row === p.row); if (same.length) return same.reduce((a, b) => (b.col > a.col ? b : a)); return list.reduce((a, b) => ((front - b.col) + rowGap(b) < (front - a.col) + rowGap(a) ? b : a)); };
  let pick = nearest();
  if (who === D.focusWho[1]) { const back = list.filter(f => f.col <= 1); if (back.length) pick = back.reduce((a, b) => (rowGap(b) < rowGap(a) || (rowGap(b) === rowGap(a) && b.col > a.col) ? b : a)); }
  else if (who === D.focusWho[2]) { const mobs = list.filter(f => !f.boss); const pool = mobs.length ? mobs : list; const minCol = Math.min(...pool.map(f => f.col)); pick = pool.filter(f => f.col === minCol).reduce((a, b) => (rowGap(b) < rowGap(a) ? b : a)); }
  return pick.key;
}

const colIndex = (D: TacticsData, key: string): number => D.columns.findIndex(c => c.key === key);

/** 이 열에서 고를 수 있는 임무(데이터 차례 그대로 · 없는 임무 키는 뺀다). */
export function missionsForColumn(D: TacticsData, col: number): string[] {
  const key = D.columns[col]?.key ?? '';
  return (D.byColumn[key] ?? []).filter(k => !!D.missions[k]);
}

/** 임무 돌려 고르기(◀ = -1 · ▶ = +1): 그 열의 목록 안에서만 돈다. 지금 임무가 목록에 없으면 첫 임무. */
export function cycleMission(D: TacticsData, col: number, cur: string, dir: number): string {
  const list = missionsForColumn(D, col); if (!list.length) return cur;
  const i = list.indexOf(cur); if (i < 0) return list[0];
  const n = list.length, d = dir < 0 ? -1 : 1;
  return list[(i + d + n) % n];
}

function cellOf(spec: CellSpec, col: number, row: number): [number, number] {
  const one = (s: string, base: number) => (/^[+-]/.test(s) ? base + Number(s) : Number(s));
  return [one(spec[0], col), one(spec[1], row)];
}
const inGrid = (D: TacticsData, c: number, r: number): boolean => Number.isInteger(c) && Number.isInteger(r) && c >= 0 && c < D.columns.length && r >= 0 && r < D.rows;
function uniqSorted(cells: [number, number][]): [number, number][] {
  const seen = new Set<string>(), out: [number, number][] = [];
  for (const c of cells) { const k = `${c[0]}:${c[1]}`; if (!seen.has(k)) { seen.add(k); out.push(c); } }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
/** 행동반경 칸(임무 기준 — 늘 그대로): 임무의 칸 목록을 자기 자리에 맞춰 풀고 격자 밖은 버린다(중복 없음 · 열→칸 차례). enemy 쪽은 데이터로 남아 있지만 지금 화면엔 그리지 않는다. */
export function zoneCells(D: TacticsData, mission: string, col: number, row: number): { ally: [number, number][]; enemy: [number, number][] } {
  const m = D.missions[mission]; if (!m) return { ally: [], enemy: [] };
  const pick = (specs: CellSpec[]) => uniqSorted(specs.map(s => cellOf(s, col, row)).filter(([c, r]) => inGrid(D, c, r)));
  return { ally: pick(m.zone.ally), enemy: pick(m.zone.enemy) };
}

/** 지금 포커스(내 설정이 있으면 그것, 없으면 임무 기본). 모르는 임무면 첫 항목. */
export function effectiveFocus(D: TacticsData, p: Placed): { where: string; who: string } {
  const m = D.missions[p.mission];
  const where = p.where && D.focusWhere.includes(p.where) ? p.where : (m?.focusWhere ?? D.focusWhere[0]);
  const who = p.who && D.focusWho.includes(p.who) ? p.who : (m?.focusWho ?? D.focusWho[0]);
  return { where, who };
}

/** 포커스 «어디로»로 더해지는 칸(옅은 초록 — 한 칸): 자기 칸에서 focusShift 방향(열 +1 = 적 쪽) 한 칸. 격자 밖·임무 기준 칸과 겹치면 없음. 성향 ± 는 칸을 바꾸지 않는다. */
export function extraCells(D: TacticsData, mission: string, col: number, row: number, where: string): [number, number][] {
  const shift = D.focusShift[where] ?? 0; if (shift === 0) return [];
  const c = col + shift; if (!inGrid(D, c, row)) return [];
  const base = zoneCells(D, mission, col, row).ally;
  return base.some(([bc, br]) => bc === c && br === row) ? [] : [[c, row]];
}

/** 기본 자리: 종류 → 열·임무(placeByType), 같은 열에 둘 이상이면 rowOrder 차례로 빈 칸. 모르는 종류는 전열. 결정론(편성 칸 차례). */
export function placeKnights(D: TacticsData, types: string[]): Placed[] {
  const used = new Set<string>(), out: Placed[] = [];
  types.forEach((type, slot) => {
    const p = D.placeByType[type] ?? { col: 'front', mission: missionsForColumn(D, Math.max(0, colIndex(D, 'front')))[0] ?? '' };
    let col = colIndex(D, p.col); if (col < 0) col = 0;
    const list = missionsForColumn(D, col), mission = list.includes(p.mission) ? p.mission : (list[0] ?? '');
    let row = D.rowOrder.find(r => r < D.rows && !used.has(`${col}:${r}`));
    if (row === undefined) { row = D.rowOrder[0] ?? 0; }
    used.add(`${col}:${row}`);
    out.push({ slot, col, row, mission });
  });
  return out;
}

/** 처음 상태: 기본 자리 · 첫 기사 고름 · 방침 = 기본 · 고급 전술 접음. */
export function initialTactics(D: TacticsData, types: string[]): TacticsState {
  return { placed: placeKnights(D, types), sel: types.length ? 0 : -1, policy: D.defaultPolicy, advOpen: false };
}

/** 포커스 바꾸기(판의 단추): 고른 기사의 where/who 를 그 값으로(목록에 없는 값은 무시). 임무 기본과 같은 값을 고르면 내 설정을 지운다(= 기본). */
export function setFocus(D: TacticsData, st: TacticsState, axis: 'where' | 'who', value: string): void {
  const p = st.placed.find(x => x.slot === st.sel); if (!p) return;
  const list = axis === 'where' ? D.focusWhere : D.focusWho; if (!list.includes(value)) return;
  const m = D.missions[p.mission], def = axis === 'where' ? m?.focusWhere : m?.focusWho;
  if (value === def) delete p[axis]; else p[axis] = value;
}

const fill = (t: string, vars: Record<string, string | number>): string => t.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** 화면에 보일 것(UI 는 데이터를 모른다 — 글·칸·켜짐만). knights = 편성의 아군 명단(placed.slot 차례). */
export function tacticsModel(D: TacticsData, st: TacticsState, knights: TacticsKnight[], foes: FoeAt = new Map()): TacticsModel {
  const U = D.ui, zone = new Set<string>(), extra = new Set<string>();
  const cur = st.placed.find(p => p.slot === st.sel) ?? null;
  const kn = cur ? knights[cur.slot] : undefined, m = cur ? D.missions[cur.mission] : undefined;
  const focus = cur ? effectiveFocus(D, cur) : null;
  if (cur && focus) {
    zoneCells(D, cur.mission, cur.col, cur.row).ally.forEach(([c, r]) => zone.add(`${c}:${r}`));
    extraCells(D, cur.mission, cur.col, cur.row, focus.where).forEach(([c, r]) => extra.add(`${c}:${r}`));
  }
  const b = kn ? (D.dispBias[kn.disp] ?? { bias: 0, tip: '' }) : { bias: 0, tip: '' };
  const biasText = `${b.bias >= 0 ? '+' : ''}${b.bias}`;
  const allyAt = new Map<string, Placed>(); for (const p of st.placed) allyAt.set(`${p.col}:${p.row}`, p);
  const ally: TacticsCell[] = [];
  for (let row = 0; row < D.rows; row++) for (let col = 0; col < D.columns.length; col++) {
    const key = `${col}:${row}`, p = allyAt.get(key), k = p ? knights[p.slot] : undefined, sel = !!p && p.slot === st.sel;
    const who = sel && focus ? (D.focusMarks.who[focus.who] ?? { mark: '', sub: '' }) : { mark: '', sub: '' };
    const pf = p ? effectiveFocus(D, p) : null;
    ally.push({
      key, col, row, name: k?.name ?? '', tag: p ? (D.missions[p.mission]?.label ?? p.mission) : '', filled: !!p, zone: zone.has(key), extra: extra.has(key), sel, slot: p ? p.slot : -1,
      arrow: sel && focus ? (D.focusMarks.where[focus.where] ?? '') : '', mark: who.mark, markSub: who.sub, bias: sel && kn ? biasText : '',
      focus: pf ? (pf.who !== D.focusWho[0] ? pf.who : pf.where) : '', colLabel: p ? (D.columns[col]?.label ?? '') : '', icon: k?.icon ?? '',
    });
  }
  let panel: TacticsPanel | null = null;
  if (cur && kn && m && focus) {
    const list = missionsForColumn(D, cur.col);
    const [lo, hi] = m.range, point = clamp((lo + hi) / 2 + b.bias, 0, 100);
    const vars = { disp: kn.dispLabel, mission: m.label };
    panel = {
      colLabel: D.columns[cur.col]?.label ?? '', name: kn.name, dispLabel: kn.dispLabel, missionKey: cur.mission, missionLabel: m.label, statusKey: m.status, statusLabel: D.statusLabels[m.status] ?? m.status, desc: m.desc,
      list: list.map(k => ({ key: k, label: D.missions[k].label, on: k === cur.mission })),
      focusWhere: D.focusWhere.map(x => ({ label: x, on: x === focus.where, mark: D.focusMarks.where[x] ?? '' })),
      focusWho: D.focusWho.map(x => ({ label: x, on: x === focus.who, mark: `${D.focusMarks.who[x]?.mark ?? ''}${D.focusMarks.who[x]?.sub ?? ''}` })),
      ok: m.ok, no: m.no,
      range: [lo, hi], bias: b.bias, biasText, biasTip: fill(b.tip, vars), point,
      advOpen: st.advOpen, advLines: U.advancedLines,
      icon: kn.icon ?? '', short: m.short ?? m.desc, focusName: focus.who !== D.focusWho[0] ? focus.who : focus.where, focusLine: fill(U.focusLine, { where: focus.where, who: focus.who }),
    };
  }
  // 적 격자(이정표 4b): 인카운트와 같은 자리 · 고른 기사의 표적 마크 한 칸
  const markKey = cur && focus && foes.size ? foeMarkCell(D, cur, focus.who, foes) : null, whoMark = focus ? (D.focusMarks.who[focus.who] ?? { mark: '', sub: '' }) : { mark: '', sub: '' };
  const foeCells: FoeCell[] = [];
  if (foes.size) for (let row = 0; row < D.rows; row++) for (let col = 0; col < D.columns.length; col++) {
    const key = `${col}:${row}`, e = foes.get(key), marked = key === markKey;
    foeCells.push({ key, col, row, name: e?.name ?? '', tag: e?.tag ?? '', filled: !!e, boss: !!e?.boss, mark: marked ? whoMark.mark : '', markSub: marked ? whoMark.sub : '' });
  }
  const pc = D.policies.find(p => p.key === st.policy) ?? D.policies[0];
  const axes = U.radarAxes ?? [], rv = radarModel(D, st);
  return {
    ui: U, columns: D.columns, rows: D.rows, ally, foes: foeCells, policies: D.policies.map(p => ({ key: p.key, label: p.label, on: p.key === st.policy })), panel,
    sel: st.sel, policyCards: D.policies.map(p => ({ key: p.key, label: p.label, icon: p.icon, tip: p.tip, on: p.key === st.policy })),
    policyCur: { key: pc?.key ?? '', label: pc?.label ?? '', icon: pc?.icon ?? '', desc: pc?.desc ?? '', line: pc?.line ?? 50 },
    formation: U.formationValue, radar: rv.map((v, i) => ({ label: axes[i] ?? '', v })),
  };
}

// ── 흐름 껍데기(6단계): 첫 화면 · 노드맵 · 인카운트 — 전이는 여기(순수), 그리기는 src/ui/arenaFlowScreen.ts, 잇기는 arenaApp ──
export type FlowPhase = 'town' | 'start' | 'map' | 'encounter' | 'tactics' | 'setup' | 'battle' | 'result' | 'loot' | 'equip' | 'relic' | 'rest' | 'event';
export type FlowMode = 'none' | 'dungeon' | 'duel';
/** 흐름 상태: 단계 · 어느 흐름(던전/기사대전/옛 흐름 none) · 고른 노드맵 칸(-1 = 없음) · 팀 전술·편성 창의 «돌아가기»가 가는 곳 */
export type FlowState = { phase: FlowPhase; mode: FlowMode; node: number; back: FlowPhase };
export type FlowAction = 'dungeon' | 'duel' | 'resume' | 'node' | 'tactics' | 'setup' | 'back' | 'start' | 'finish' | 'again' | 'map' | 'home' | 'loot' | 'equip' | 'take' | 'continue' | 'retry' | 'retreat';

/** 주소로 첫 단계 고르기: ?skipTactics=1 또는 자동 시험 ?test=(arena-tactics·arena-flow·arena-dungeon·arena-oneway 빼고) = 편성 창(옛 시험 18개 그대로) · arena-tactics = 팀 전술 화면(돌아가기 = 편성 창) · 그 밖(더블클릭판·개발 서버·arena-flow) = 첫 화면. */
export function startPhase(params: URLSearchParams): FlowPhase {
  const t = params.get('test');
  if (params.has('skipTactics')) return 'setup';
  if (t === 'arena-tactics') return 'tactics';
  if (t && t !== 'arena-flow' && t !== 'arena-dungeon' && t !== 'arena-oneway') return 'setup';
  return 'start';
}
export function initialFlow(phase: FlowPhase): FlowState { return { phase, mode: 'none', node: -1, back: phase === 'tactics' ? 'setup' : 'start' }; }
/** 주소 → 첫 흐름 상태: 보통 startPhase 대로. 주소 스위치 `?enemy=dungeon&node=k`(7단계) = 던전 흐름의 k 번째 칸 인카운트부터(없는 k 는 0) — 몬스터 판을 바로 보는 길(개발·캡처용). */
export function startFlow(D: TacticsData, params: URLSearchParams): FlowState {
  const f = initialFlow(startPhase(params));
  if (params.get('enemy') !== 'dungeon') return f;
  const k = Number(params.get('node') ?? '0'), n = D.flow.map.nodes.length;
  return { ...f, phase: 'encounter', mode: 'dungeon', node: Number.isInteger(k) && k >= 0 && k < n ? k : 0, back: 'start' };
}

/** 흐름 전이(순수): 지금 단계에서 이 행동이 어디로 가나. 안 맞는 행동은 그대로(바뀌지 않음). */
export function flowStep(D: TacticsData, st: FlowState, action: FlowAction, arg = -1): FlowState {
  const s = { ...st }, P = s.phase;
  const go = (phase: FlowPhase) => { s.phase = phase; return s; };
  if (P === 'start') {
    if (action === 'dungeon') { s.mode = 'dungeon'; s.node = -1; return go('map'); }
    if (action === 'resume') { s.mode = 'dungeon'; s.node = -1; return go('map'); }   // 8단계 이정표 5: 저장된 던전으로(상태는 게임 층이 들고 있음 — 화면은 단추가 있을 때만 부른다)
    if (action === 'duel') { s.mode = 'duel'; s.node = -1; return go('encounter'); }
    return s;
  }
  if (P === 'map') {
    // 칸 종류별 다음 화면(7단계): 전투 칸 = 인카운트 · 휴식 = 휴식 화면 · 이벤트 = 이벤트 화면 · 보물 = 유물 화면. 진행 잠금(갈 수 있는 칸)은 화면이 건다(arenaDungeon.nextNodes — 옛 흐름 시험은 아무 칸이나 누른다)
    if (action === 'node' && Number.isInteger(arg) && arg >= 0 && arg < D.flow.map.nodes.length) {
      s.node = arg; const kind = D.flow.map.nodes[arg].kind;
      return go(kind === 'rest' ? 'rest' : kind === 'event' ? 'event' : kind === 'treasure' ? 'relic' : 'encounter');
    }
    if (action === 'back' || action === 'home') { s.mode = 'none'; s.node = -1; return go('start'); }
    return s;
  }
  if (P === 'encounter') {
    if (action === 'tactics') { s.back = 'encounter'; return go('tactics'); }
    if (action === 'setup') { s.back = 'encounter'; return go('setup'); }
    if (action === 'start') return go('battle');
    if (action === 'back') return go(s.mode === 'dungeon' ? 'map' : 'start');
    return s;
  }
  if (P === 'tactics') {
    if (action === 'back' || action === 'setup') return go(s.back === 'encounter' ? 'encounter' : 'setup');
    return s;
  }
  if (P === 'setup') {
    if (action === 'start') return go('battle');
    if (action === 'back' && s.back === 'encounter') return go('encounter');
    if (action === 'tactics') { s.back = 'setup'; return go('tactics'); }
    return s;
  }
  if (P === 'battle') {
    if (action === 'finish') return go('result');
    if (action === 'setup') return go('setup');
    return s;
  }
  if (P === 'result') {
    if (action === 'again') return go('battle');
    if (action === 'setup') return go('setup');
    if (action === 'loot' && s.mode === 'dungeon') return go('loot');   // 던전 전투 승리 → «전리품 받기»(7단계)
    // 던전에서 짐(9단계 — 제제 확정 «다시하기»·«물러나기»): 다시하기 = 같은 노드 재도전(그 칸의 인카운트로 — 전술·편성을 고칠 수 있게 ⚑C) · 물러나기 = 던전 끝(첫 화면으로)
    if (action === 'retry' && s.mode === 'dungeon') return go('encounter');
    if (action === 'retreat' && s.mode === 'dungeon') { s.mode = 'none'; s.node = -1; return go('start'); }
    if (action === 'map' || action === 'home') { if (s.mode === 'dungeon') return go('map'); s.mode = 'none'; return go('start'); }
    return s;
  }
  // 던전 과정 화면(7단계): 전리품 → 장착 → 노드맵 · 유물 «얻는다» → 노드맵 · 휴식·이벤트 «계속» → 노드맵
  if (P === 'loot') { if (action === 'equip') return go('equip'); if (action === 'map' || action === 'back') return go('map'); return s; }
  if (P === 'equip') { if (action === 'map' || action === 'back') return go('map'); return s; }
  if (P === 'relic') { if (action === 'take' || action === 'map' || action === 'back') return go('map'); return s; }
  if (P === 'rest' || P === 'event') { if (action === 'continue' || action === 'map' || action === 'back') return go('map'); return s; }
  return s;
}

/** resume = «던전 이어하기» 단추 글(빈 글 = 저장 없음 → 단추 없음 — 8단계 이정표 5) · game·sub = 맨 위 제목 «에포스:기사전투»·작은 글(12단계 — arenaText.json ui.start · 빈 글이면 옛 title 로) */
export type StartModel = { title: string; lead: string; dungeon: string; dungeonNote: string; duel: string; duelNote: string; resume: string; game: string; sub: string };
export function startModel(D: TacticsData, resume = '', game = '', sub = ''): StartModel { return { ...D.flow.start, resume, game, sub }; }

export type MapModel = { title: string; lead: string; back: string; nodes: { i: number; key: string; kind: NodeKind; kindLabel: string; label: string; sub: string; on: boolean; last: boolean }[] };
export function mapModel(D: TacticsData, st: FlowState): MapModel {
  const M = D.flow.map;
  return { title: M.title, lead: M.lead, back: M.back, nodes: M.nodes.map((n, i) => ({ i, key: n.key, kind: n.kind, kindLabel: M.kindLabels[n.kind] ?? n.kind, label: n.label, sub: n.sub, on: i === st.node, last: i === M.nodes.length - 1 })) };
}

export type EncounterCell = { key: string; col: number; row: number; name: string; tag: string; filled: boolean; boss: boolean; icon?: string };
/** odds(8단계 1초 층): v = 0~100(오른쪽이 유리) · cls = good/even/bad · label = 유리/비등/불리 — 팀 전술 상태를 안 넘기면 null */
export type EncounterModel = {
  title: string; head: string; lead: string; enemyHead: string; allyHead: string; noEnemy: string; duel: boolean;
  columns: { key: string; label: string }[]; rows: number; cells: EncounterCell[];
  /** 내 기사 4열(8단계 — 전투 화면과 같은 방향으로 마주 보게 · 팀 전술 상태를 넘겼을 때만, 아니면 빈 목록) */
  ally: EncounterCell[];
  odds: { v: number; cls: 'good' | 'even' | 'bad'; label: string; title: string } | null;
  tactics: string; setup: string; start: string; startKey: string; back: string;
};

/** «유리 / 비등 / 불리»(8단계 — ⚑C 대충 계산 · 표시만): 아군 힘 = 기사마다 1 + 임무 범위 중간값 × 0.4 + 방침(공격형 +0.15 · 방어형 −0.1 — 데이터 radar.atk ÷ 100) · 적 힘 = 잡몹 0.7 · 보스 2.6 · 적 기사 1.0 → v = 아군 ÷ (아군 + 적) × 100. 전술(임무·방침)을 바꾸면 움직인다. */
export function oddsModel(D: TacticsData, st: TacticsState, foes: FoeAt): { v: number; cls: 'good' | 'even' | 'bad'; label: string; title: string } {
  const P = D.policies.find(p => p.key === st.policy), bonus = (P?.radar.atk ?? 0) / 100;
  let ally = 0; for (const p of st.placed) { const m = D.missions[p.mission]; const mid = m ? (m.range[0] + m.range[1]) / 2 : 50; ally += 1 + (mid / 100) * 0.4 + bonus; }
  let enemy = 0; for (const f of foes.values()) enemy += f.boss ? 2.6 : f.mob ? 0.7 : 1.0;
  const v = ally + enemy > 0 ? Math.round(100 * ally / (ally + enemy)) : 50;
  const O = D.flow.encounter.odds, cls: 'good' | 'even' | 'bad' = v >= 58 ? 'good' : v <= 42 ? 'bad' : 'even';
  return { v, cls, label: O[cls], title: O.label };
}
/** 적 자리표시: 기사대전 = 편성의 적 명단을 placeByType 자리에 · 던전 = 데이터 칸(보스 칸이 아니면 «보스» 이름 칸을 뺀다 · 휴식 칸 = 없음). */
export function encounterCells(D: TacticsData, st: FlowState, enemies: TacticsEnemy[]): FoeAt {
  const out: FoeAt = new Map();
  if (st.mode === 'duel') {
    placeKnights(D, enemies.map(e => e.type)).forEach(p => { const e = enemies[p.slot]; out.set(`${p.col}:${p.row}`, { name: e.name, tag: e.dispLabel, boss: false, mob: false }); });
    return out;
  }
  const node = D.flow.map.nodes[st.node]; if (!node || node.kind === 'rest') return out;
  const preset = D.enemyPresets.find(p => p.key === 'dungeon' && !p.fromRoster) ?? D.enemyPresets.find(p => !p.fromRoster);
  if (!preset) return out;
  const bossName = preset.cells.find(c => c.name !== preset.cells[0].name)?.name ?? '';
  for (const c of preset.cells) {
    const boss = bossName.length > 0 && c.name === bossName; if (boss && node.kind !== 'boss') continue;
    const col = colIndex(D, c.col); if (inGrid(D, col, c.row)) out.set(`${col}:${c.row}`, { name: c.name, tag: c.tag, boss, mob: !boss });
  }
  return out;
}
/** tactics·knights(8단계) = 팀 전술 상태와 아군 명단을 넘기면 내 기사 4열(임무 꼬리표 · 그림)과 «유리/비등/불리»도 채운다. */
export function encounterModel(D: TacticsData, st: FlowState, enemies: TacticsEnemy[], tactics?: TacticsState, knights?: TacticsKnight[], over?: { foes?: FoeAt; odds?: EncounterModel['odds']; head?: string }): EncounterModel {
  const E = D.flow.encounter, node = D.flow.map.nodes[st.node], duel = st.mode === 'duel';
  // over(추측판 2단계): 판마다 다른 무리의 적 칸 · 실제로 돌려 본 예상 · 무리 이름 — 없으면 옛 그대로
  const at = over?.foes ?? encounterCells(D, st, enemies), cells: EncounterCell[] = [], ally: EncounterCell[] = [];
  for (let row = 0; row < D.rows; row++) for (let col = 0; col < D.columns.length; col++) {
    const key = `${col}:${row}`, e = at.get(key);
    cells.push({ key, col, row, name: e?.name ?? '', tag: e?.tag ?? '', filled: !!e, boss: !!e?.boss });
  }
  if (tactics && knights) {
    const allyAt = new Map<string, Placed>(); for (const p of tactics.placed) allyAt.set(`${p.col}:${p.row}`, p);
    for (let row = 0; row < D.rows; row++) for (let col = 0; col < D.columns.length; col++) {
      const key = `${col}:${row}`, p = allyAt.get(key), k = p ? knights[p.slot] : undefined;
      ally.push({ key, col, row, name: k?.name ?? '', tag: p ? (D.missions[p.mission]?.label ?? p.mission) : '', filled: !!p && !!k, boss: false, icon: k?.icon ?? '' });
    }
  }
  return {
    title: duel ? E.duelTitle : E.title, head: over?.head ?? (duel ? '' : (node ? fill(E.nodeHead, { label: node.label, sub: node.sub }) : '')),
    lead: duel ? E.duelLead : (node?.kind === 'rest' ? E.restLead : E.lead), enemyHead: E.enemyHead, allyHead: E.allyHead, noEnemy: E.noEnemy, duel,
    columns: D.columns, rows: D.rows, cells, ally, odds: over?.odds !== undefined ? over.odds : tactics && at.size ? oddsModel(D, tactics, at) : null,
    tactics: E.tactics, setup: E.setup, start: E.start, startKey: E.startKey, back: E.back,
  };
}

// ── 2차(2026-11-16 밤샘 — 명세 판만): 칸 옮기기 · 칸 → 전투 시작 자리·임무 ──
// 근거: 확정 원리 1절 🔵 «임무(배치 열·칸이 정함) — 임무가 행동 반경과 표적 우선순위를 정한다 · 배치가 곧 전술» · 계보 3절 ④ «세팅이 결과를 바꾼다».
/** 고른 기사를 빈 칸(col,row)으로 옮긴다(격자 밖·찬 칸·고른 기사 없음 = 그대로). 임무는 새 열 목록에 있으면 그대로, 없으면 그 열의 첫 임무. */
export function moveKnight(D: TacticsData, st: TacticsState, col: number, row: number): boolean {
  const p = st.placed.find(x => x.slot === st.sel); if (!p || !inGrid(D, col, row)) return false;
  if (st.placed.some(x => x !== p && x.col === col && x.row === row)) return false;
  p.col = col; p.row = row;
  const list = missionsForColumn(D, col); if (!list.includes(p.mission)) { p.mission = list[0] ?? ''; delete p.where; delete p.who; }
  return true;
}
/** 칸 → 전투 명단(순수): 열 = 앞줄/뒷줄 + 시작 x(battleMap.colX — 경기장 가운데에서 떨어진 거리) · 칸 줄 = 시작 z((가운데 줄 − 줄) × zStep — 위 칸 = 먼 쪽) · 임무 = 칸의 임무. 명단 차례(slot)는 그대로. */
export function placedRoster<K extends { row: 'front' | 'back'; z?: number; x?: number; mission?: string }>(D: TacticsData, roster: K[], placed: readonly Placed[]): K[] {
  const M = D.battleMap; if (!M) return roster;
  const mid = (D.rows - 1) / 2;
  return roster.map((k, slot) => {
    const p = placed.find(x => x.slot === slot); if (!p) return k;
    const key = D.columns[p.col]?.key ?? '';
    return { ...k, row: M.backCols.includes(key) ? 'back' : 'front', x: M.colX[key] ?? k.x, z: (mid - p.row) * M.zStep, mission: p.mission || k.mission };
  });
}

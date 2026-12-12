// 영지(내정) 추측판(2026-11-16 — 02_시스템설계/추측판-계획-2026-11-16.md)의 순수 계산: 시설에 기사 맡기기 · 한 번에 맡기기 · 모두 쉬기 · 한 마디 · 귀환 정산(창 하나 · 한 번) · 영지 성장 · 화면 모델.
// 뼈대 = 볼트 «7층 내정»(기사 배속 건물 · 주임 · 태생 특기 · 금지선) — 내정 효과는 전투 수치에 닿지 않는다(이 파일은 시뮬을 모른다 · 난수 없음).
// 낮은 피로(에포스 1순위): 벌 · 손실 · 기다림 · 대기열 없음 — 자원과 기사단 가치는 내려가지 않는다 · 피로는 전투에 벌을 주지 않는다.
// 데이터 = src/data/town.json(수치 · 이름 · 대사 · 틀 글). 상태(TownState)는 게임 층(arenaApp)이 들고, 여기 함수는 새 상태를 돌려준다(바꾸지 않음).
import townJson from '../data/town.json' with { type: 'json' };
import arenaTextJson from '../data/arenaText.json' with { type: 'json' };
/** 성향의 꼬리표 · 한 줄 · 색(전투 화면과 같은 문구 표 — 영지에서 새로 짓지 않는다). */
const DISP = (arenaTextJson as unknown as { dispositions: Record<string, { desc: string; tag: string; color: string }> }).dispositions;

export type TownBuilding = { key: string; name: string; short: string; icon: string; role: string; match: string[] };
/** 장면 속 생김새(화면 값 ⚑): 몸 색 · 생김새 조각(ears · tail · helmet · shield · wings · scarf) · 대기 몸짓 박자(초) · 키 */
export type TownLook = { color: string; feat: string[]; beat: number; size: number };
export type TownKnightDef = { key: string; name: string; icon: string; spec: string; /** 전투 성향 · 줄(출격 명단 → 편성) · joinLevel = 영지가 이 단계가 되면 주점에 찾아온다(0 = 처음부터) · from·over·bonds = 전투 종류를 만드는 법(있던 인물의 사본 + 바꿀 값 · 연계 짝) · visit = 찾아와서 하는 말 */ disp: string; row: 'front' | 'back'; joinLevel: number; from?: string; over?: Record<string, unknown>; bonds?: string[]; visit?: string; look: TownLook; lines: Record<'idle' | 'tired' | 'rested' | 'back' | 'post', string[]> };
export type TownSortie = { key: SortieKind; name: string; icon: string; note: string; /** 본 길(출격 창에서 가장 크게 — 하나만) */ main?: boolean };
export type SortieKind = 'dungeon' | 'field' | 'duel';
export type TownData = {
  /** 첫 실행(기록 없음)에 영지를 건너뛰고 첫 싸움부터(⚑ 스위치) · 연출 시간(초) · 누름 → 효과음(이름 · 크기 · 높낮이) */
  firstRun: { skipTown: boolean }; scene: { walkSec: number; sayFadeSec: number; settleStepSec: number; floatSec: number; countSec: number; popSec: number }; sounds: Record<string, [string, number, number]>;
  fatigue: { max: number; perSortie: number; tavernBase: number; tavernChief: number; tavernMatch: number };
  skill: { chief: number; match: number; grades: [string, number][] };
  reward: { nodeWin: number; bossWin: number; fieldWin: number; fieldTry: number; duelWin: number; refinery: number; refineryMatch: number; patrol: number; patrolMatch: number };
  level: { max: number; cost: number[] };
  value: { base: number; win: number; level: number; skill: number; item: number; patrol: number };
  buildings: TownBuilding[]; knights: TownKnightDef[]; sorties: TownSortie[];
  /** 장비의 실제 효과(영지 흐름에서만 — 아이템 키 → 글 · 공격/체력 비율) */
  gear: Record<string, { effect: string; atk?: number; hp?: number }>;
  ui: {
    title: string; level: string; res: string; value: string; now: string; nowPicked: string; nowSettle: string;
    chief: string; empty: string; match: string; spec: string; post: string; noPost: string; fatigue: string; grade: string;
    auto: string; rest: string; sortie: string; resume: string; close: string; full: string; fullOff: string; restDone: string; backHome: string; backHomeEnd: string;
    control: string; controlOn: string; controlOff: string; party: string; standby: string; join: string; visitHead: string; joined: string; dispLines: Record<string, string>; pilot: { dash: string; guard: string; hint: string }; autoShort: string; restShort: string; zoneBack: string; zoneFront: string; sign: string; signChief: string; info: string; who: string; whoHint: string; foe: string; skip: string; gainTavern: string; gainSkill: string; gainRes: string; marks: Record<'todo' | 'ok' | 'match', string>; events: [string, number][]; eventGain: string; stage: string; encHead: string; odds: { good: string; even: string; bad: string; label: string }; visitor: string;
    settle: Record<string, string>; levelPerk: string[];
  };
};
export const TOWN_DATA = townJson as unknown as TownData;
/** 영지 기억 열쇠(localStorage) — 모양이 바뀌면 끝 번호를 올린다. */
export const TOWN_STORE_KEY = 'epos-town-v1';
/** 다른 화면(대규모 판 — 주소가 달라 페이지를 새로 연다)에서 돌아올 때 결과를 건네는 열쇠. */
export const TOWN_RETURN_KEY = 'epos-town-return-v1';

/** 아직 정산하지 않은 출격(돌아오면 창 하나로 한 번에): wins = 이긴 싸움 수 · boss = 보스를 이김 · items = 새로 얻은 장비 수 · fought = 한 번이라도 싸움. */
export type Pending = { kind: SortieKind; wins: number; boss: boolean; items: number; fought: boolean; /** 길에서 얻은 덤 자원(사건 칸 — 2단계) */ bonus: number; /** 기사마다 이번 출격에서 한 일(2단계 — 귀환 때 «성향이 읽히는 한 마디»의 재료): 싸운 판 · 쓰러뜨린 수 · MVP 횟수 */ notes: Record<string, { fights: number; kills: number; mvp: number }> };
export type TownState = {
  /** 지금까지 번 자원(내려가지 않는다 — 영지 단계는 이 값으로) */
  res: number;
  /** 기사단 가치(오를 때만 — 볼트 «기사단 가치») */
  value: number;
  wins: number; patrols: number;
  /** 던전을 새로 시작한 횟수(판 번호 — 판마다 무리·전리품이 달라지는 씨앗) · 스테이지(1부터 — 보스를 이기고 돌아오면 +1) */
  runs: number; stage: number;
  knights: Record<string, { fat: number; skill: number }>;
  /** 시설 → 주임 기사(빈 글 = 비어 있음) */
  posts: Record<string, string>;
  pending: Pending | null;
  /** 고른 기사(빈 글 = 없음) · 지금 보이는 한 마디 · 한 마디 차례 */
  sel: string; line: { key: string; text: string } | null; lineN: number;
  /** 조작 스위치(기본 끔 — 자동 관전) · pilot = 조작할 기사(기사 목록의 차례 — «전투마다 한 명») */
  control: boolean; pilot: number;
  /** 가진 기사(2단계 — 처음 셋 + 맞이한 기사) · 출격 명단(늘 PARTY_SIZE 명 — 가진 기사 가운데) */
  roster: string[]; party: string[];
};

/** 한 번에 출격하는 기사 수(기사 3대3). */
export const PARTY_SIZE = 3;
/** 가진 기사의 정의(데이터 차례). */
export function owned(D: TownData, st: TownState): TownKnightDef[] { return D.knights.filter(k => st.roster.includes(k.key)); }
export function newTown(D: TownData): TownState {
  const knights: TownState['knights'] = {}, posts: TownState['posts'] = {};
  for (const k of D.knights) knights[k.key] = { fat: 0, skill: 0 };
  for (const b of D.buildings) posts[b.key] = '';
  const roster = D.knights.filter(k => k.joinLevel === 0).map(k => k.key);
  return { res: 0, value: D.value.base, wins: 0, patrols: 0, runs: 0, stage: 1, knights, posts, pending: null, sel: '', line: null, lineN: 0, control: false, pilot: 0, roster, party: roster.slice(0, PARTY_SIZE) };
}
const int = (v: unknown, lo: number, hi: number): number | null => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : null);
/** 기억된 값(무엇이든) → 영지 상태: 모양이 안 맞는 칸은 처음 값으로(모르는 기사·시설은 버림). 순수. */
export function parseTown(D: TownData, raw: unknown): TownState {
  const st = newTown(D); if (!raw || typeof raw !== 'object') return st;
  const o = raw as Record<string, unknown>;
  st.res = int(o.res, 0, 1e6) ?? 0; st.wins = int(o.wins, 0, 1e6) ?? 0; st.patrols = int(o.patrols, 0, 1e6) ?? 0; st.runs = int(o.runs, 0, 1e6) ?? 0; st.stage = int(o.stage, 1, 1e6) ?? 1;
  st.value = Math.max(D.value.base, int(o.value, 0, 1e7) ?? 0);
  const ks = o.knights && typeof o.knights === 'object' ? o.knights as Record<string, unknown> : {};
  for (const k of D.knights) { const v = ks[k.key] as Record<string, unknown> | undefined; if (v && typeof v === 'object') st.knights[k.key] = { fat: int(v.fat, 0, D.fatigue.max) ?? 0, skill: int(v.skill, 0, 1e5) ?? 0 }; }
  const ps = o.posts && typeof o.posts === 'object' ? o.posts as Record<string, unknown> : {}, used = new Set<string>();
  for (const b of D.buildings) { const v = ps[b.key]; if (typeof v === 'string' && D.knights.some(k => k.key === v) && !used.has(v)) { st.posts[b.key] = v; used.add(v); } }
  const p = o.pending as Record<string, unknown> | null | undefined;
  if (p && typeof p === 'object' && (p.kind === 'dungeon' || p.kind === 'field' || p.kind === 'duel')) st.pending = { kind: p.kind, wins: int(p.wins, 0, 999) ?? 0, boss: p.boss === true, items: int(p.items, 0, 999) ?? 0, fought: p.fought === true, bonus: int(p.bonus, 0, 9999) ?? 0, notes: {} };
  st.control = o.control === true; st.pilot = int(o.pilot, 0, PARTY_SIZE - 1) ?? 0;
  if (Array.isArray(o.roster)) for (const k of D.knights) if (k.joinLevel > 0 && o.roster.includes(k.key)) st.roster.push(k.key);
  if (Array.isArray(o.party)) { const p = [...new Set(o.party.filter((x): x is string => typeof x === 'string' && st.roster.includes(x)))].slice(0, PARTY_SIZE); if (p.length === PARTY_SIZE) st.party = p; }
  for (const b of D.buildings) if (st.posts[b.key] && !st.roster.includes(st.posts[b.key])) st.posts[b.key] = '';
  return st;
}

/** 영지 단계(1부터): 번 자원이 문턱을 넘은 수만큼. */
export function townLevel(D: TownData, res: number): number { let n = 1; for (const c of D.level.cost) if (res >= c && n < D.level.max) n++; return n; }
/** 숙련 등급 글자(E~S — 화면엔 등급으로만). */
export function gradeOf(D: TownData, skill: number): string { let g = D.skill.grades[0]?.[0] ?? 'E'; for (const [name, at] of D.skill.grades) if (skill >= at) g = name; return g; }
const defOf = (D: TownData, key: string) => D.knights.find(k => k.key === key);
const postOf = (st: TownState, key: string): string => Object.keys(st.posts).find(b => st.posts[b] === key) ?? '';
const matches = (D: TownData, bKey: string, kKey: string): boolean => { const b = D.buildings.find(x => x.key === bKey), k = defOf(D, kKey); return !!b && !!k && b.match.includes(k.spec); };

/** 한 마디 고르기(난수 없음 — 차례로): 지쳤으면(피로가 절반 넘음) tired, 아니면 kind. */
function lineFor(D: TownData, st: TownState, key: string, kind: 'idle' | 'rested' | 'back' | 'post'): string {
  const k = defOf(D, key); if (!k) return '';
  const tired = kind === 'idle' && st.knights[key].fat * 2 > D.fatigue.max;
  const list = k.lines[tired ? 'tired' : kind]; return list.length ? list[st.lineN % list.length] : '';
}
/** 기사를 누름: 고름(같은 기사를 다시 누르면 풀림) + 한 마디. */
export function pickKnight(D: TownData, st: TownState, key: string): TownState {
  if (!defOf(D, key)) return st;
  if (st.sel === key) return { ...st, sel: '' };
  return { ...st, sel: key, line: { key, text: lineFor(D, st, key, 'idle') }, lineN: st.lineN + 1 };
}
/** 시설을 누름: 고른 기사를 주임으로(다른 시설에 있었으면 옮김 · 그 시설의 옛 주임은 쉬는 중으로) · 고른 기사가 없으면 그 시설의 주임을 고름. */
export function assign(D: TownData, st: TownState, bKey: string): TownState {
  if (!(bKey in st.posts)) return st;
  if (!st.sel) { const cur = st.posts[bKey]; return cur ? pickKnight(D, { ...st, sel: '' }, cur) : st; }
  const posts = { ...st.posts }, from = postOf(st, st.sel);
  if (from === bKey) { posts[bKey] = ''; return { ...st, posts, sel: '' }; }   // 같은 곳을 다시 = 내려놓음
  if (from) posts[from] = '';
  posts[bKey] = st.sel;
  return { ...st, posts, sel: '', line: { key: st.sel, text: lineFor(D, st, st.sel, 'post') }, lineN: st.lineN + 1 };
}
/** 한 번에 맡기기(원터치 — 볼트 «자동 추천»): 특기가 맞는 시설부터 → 남은 기사를 남은 시설에 차례로. */
export function autoAssign(D: TownData, st: TownState): TownState {
  const posts: TownState['posts'] = {}; for (const b of D.buildings) posts[b.key] = '';
  const left = owned(D, st).map(k => k.key);
  for (const b of D.buildings) { const i = left.findIndex(k => matches(D, b.key, k)); if (i >= 0) posts[b.key] = left.splice(i, 1)[0]; }
  for (const b of D.buildings) if (!posts[b.key] && left.length) posts[b.key] = left.shift()!;
  return { ...st, posts, sel: '' };
}
/** 모두 쉬기(원터치 · 기다림 없음 — «잘 쉬고, 잘 푼다»): 모든 기사의 피로 0 + 가장 지쳤던 기사의 한 마디. */
export function restAll(D: TownData, st: TownState): TownState {
  let who = D.knights[0]?.key ?? '', top = -1;
  for (const k of owned(D, st)) if (st.knights[k.key].fat > top) { top = st.knights[k.key].fat; who = k.key; }
  const knights: TownState['knights'] = {}; for (const k of D.knights) knights[k.key] = { ...st.knights[k.key], fat: 0 };
  const next = { ...st, knights, sel: '' };
  return { ...next, line: who ? { key: who, text: lineFor(D, next, who, 'rested') } : null, lineN: st.lineN + 1 };
}
/** 조작 스위치를 누름: 끔 → 첫 기사 → 다음 기사 → … → 끔(«전투마다 한 명»을 영지에서 고른다). */
/** 찾아온 기사(영지 단계가 차고 아직 안 맞이함). */
export function visitors(D: TownData, st: TownState): TownKnightDef[] { const lv = townLevel(D, st.res); return D.knights.filter(k => k.joinLevel > 0 && lv >= k.joinLevel && !st.roster.includes(k.key)); }
/** 맞이하기: 찾아온 기사를 기사단에(값 없음 — 발탁 재화는 모름) + 그 기사의 첫 한 마디. */
export function recruit(D: TownData, st: TownState, key: string): TownState {
  const k = visitors(D, st).find(x => x.key === key); if (!k) return st;
  return { ...st, roster: [...st.roster, key], line: { key, text: k.lines.idle[0] ?? '' }, lineN: st.lineN + 1 };
}
/** 출격 명단 바꾸기: 대기 중인 기사를 누르면 명단에 들어가고, 명단에서 가장 지친 기사(같으면 뒤쪽)가 쉰다. 명단의 기사를 누르면 아무 일 없음(늘 PARTY_SIZE 명). */
export function toggleParty(D: TownData, st: TownState, key: string): TownState {
  if (!st.roster.includes(key) || st.party.includes(key)) return st;
  let out = st.party.length - 1; for (let i = st.party.length - 1; i >= 0; i--) if (st.knights[st.party[i]].fat > st.knights[st.party[out]].fat) out = i;
  const party = st.party.slice(); party[out] = key;
  return { ...st, party, pilot: 0 };
}
export function toggleControl(st: TownState, n = PARTY_SIZE): TownState {
  if (!st.control) return { ...st, control: true, pilot: 0 };
  return st.pilot + 1 < n ? { ...st, pilot: st.pilot + 1 } : { ...st, control: false, pilot: 0 };
}

/** 출격 중 생긴 일을 쌓아 둔다(정산은 영지로 돌아와서 한 번). kind 가 바뀌면 새로 쌓는다. */
export function addPending(st: TownState, kind: SortieKind, ev: { win?: boolean; boss?: boolean; items?: number; fought?: boolean; bonus?: number; notes?: Record<string, { kills: number; mvp: boolean }> }): TownState {
  const p: Pending = st.pending && st.pending.kind === kind ? { ...st.pending, notes: { ...st.pending.notes } } : { kind, wins: 0, boss: false, items: 0, fought: false, bonus: 0, notes: {} };
  for (const [k, v] of Object.entries(ev.notes ?? {})) { const o = p.notes[k] ?? { fights: 0, kills: 0, mvp: 0 }; p.notes[k] = { fights: o.fights + 1, kills: o.kills + v.kills, mvp: o.mvp + (v.mvp ? 1 : 0) }; }
  p.bonus += ev.bonus ?? 0;
  if (ev.win) p.wins++; if (ev.boss) p.boss = true; p.items += ev.items ?? 0; if (ev.fought || ev.win) p.fought = true;
  return { ...st, pending: p };
}

export type SettleLine = { icon: string; text: string; up: boolean; /** 시설이 한 일: 어느 건물 위에 · 무엇이 떠오르나(정산 창을 닫은 뒤 장면에) */ at?: string; gain?: string };
export type SettleReport = { /** 자원(정산 앞 → 뒤 — 위 줄 숫자가 올라간다) · 영지 단계(앞 → 뒤) */ res: { from: number; to: number }; level: { from: number; to: number }; skip: string; head: string; lines: SettleLine[]; facility: SettleLine[]; value: { from: number; to: number; text: string } | null; levelUp: string; perk: string; speaker: { name: string; icon: string; text: string } | null; ok: string; title: string };
const fill = (t: string, v: Record<string, string | number>): string => t.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));
/** 기사단 가치(⚑ 임시 식 — 볼트 «계산법 보류»): 기본 + 이긴 싸움 + 영지 단계 + 숙련 + 장비 + 치안 지원. 내려가지 않는다(지금 값보다 작으면 지금 값). */
export function knightValue(D: TownData, st: TownState, gear: number): number {
  const V = D.value; let skill = 0; for (const k of owned(D, st)) skill += st.knights[k.key].skill;
  return Math.max(st.value, V.base + V.win * st.wins + V.level * (townLevel(D, st.res) - 1) + V.skill * skill + V.item * gear + V.patrol * st.patrols);
}
/** 귀환 정산(창 하나 · 한 번 — 압박 알림 없음): 쌓아 둔 출격 → 자원 · 피로 · 시설이 한 일 · 기사단 가치 · 영지 성장. 쌓인 것이 없으면 null. gear = 지금 입고 있는 장비 수. */
export function settle(D: TownData, st: TownState, gear: number): { state: TownState; report: SettleReport } | null {
  const p = st.pending; if (!p) return null;
  const U = D.ui.settle, R = D.reward, F = D.fatigue;
  const lines: SettleLine[] = [], facility: SettleLine[] = [];
  const knights: TownState['knights'] = {}; for (const k of D.knights) knights[k.key] = { ...st.knights[k.key] };
  let res = st.res, patrols = st.patrols;
  const gain = p.bonus + (p.kind === 'dungeon' ? R.nodeWin * p.wins + (p.boss ? R.bossWin : 0) : p.kind === 'field' ? (p.wins > 0 ? R.fieldWin : p.fought ? R.fieldTry : 0) : R.duelWin * p.wins);
  if (p.wins > 0) lines.push({ icon: 'star', text: fill(U.wins, { n: p.wins }), up: true });
  if (gain > 0) { res += gain; lines.push({ icon: 'gem', text: fill(U.res, { n: gain }), up: true }); }
  if (p.items > 0) lines.push({ icon: 'armor', text: fill(U.items, { n: p.items }), up: true });
  if (p.fought) for (const key of st.party) knights[key].fat = Math.min(F.max, knights[key].fat + F.perSortie);   // 출격한 기사만 지친다(2단계 — 대기한 기사는 쉰다)
  // 시설이 한 일(주임이 있을 때 · 특기가 맞으면 조금 더 — «좋고 나쁜 특기»가 아니라 어디에 맞나) — 싸우고 돌아왔을 때만
  if (p.fought) for (const b of D.buildings) {
    const chief = st.posts[b.key], m = chief ? matches(D, b.key, chief) : false;
    if (b.key === 'tavern') { const n = F.tavernBase + (chief ? F.tavernChief : 0) + (m ? F.tavernMatch : 0); for (const k of D.knights) knights[k.key].fat = Math.max(0, knights[k.key].fat - n); if (n > 0) facility.push({ icon: b.icon, text: fill(U.tavern, { n }), up: true, at: b.key, gain: fill(D.ui.gainTavern, { n }) }); }
    else if (!chief) continue;
    else if (b.key === 'training') { const n = D.skill.chief + (m ? D.skill.match : 0); knights[chief].skill += n; facility.push({ icon: b.icon, text: fill(U.training, { name: defOf(D, chief)?.name ?? chief, n }), up: true, at: b.key, gain: fill(D.ui.gainSkill, { n }) }); }
    else if (b.key === 'refinery') { const n = R.refinery + (m ? R.refineryMatch : 0); res += n; facility.push({ icon: b.icon, text: fill(U.refinery, { n }), up: true, at: b.key, gain: fill(D.ui.gainRes, { n }) }); }
    else if (b.key === 'patrol') { const n = R.patrol + (m ? R.patrolMatch : 0); res += n; patrols++; facility.push({ icon: b.icon, text: fill(U.patrol, { n }), up: true, at: b.key, gain: fill(D.ui.gainRes, { n }) }); }
  }
  const next: TownState = { ...st, res, patrols, wins: st.wins + p.wins, knights, pending: null, sel: '', stage: st.stage + (p.kind === 'dungeon' && p.boss ? 1 : 0) };
  const lv0 = townLevel(D, st.res), lv1 = townLevel(D, res), v1 = knightValue(D, next, gear);
  next.value = v1;
  // 한 마디: 주임이 있는 첫 시설의 기사, 없으면 첫 기사(«돌아온 뒤»)
  // 한 마디(2단계 — 성향이 읽히게): 이번 출격에서 가장 빛난 기사(MVP 많은 순 · 같으면 쓰러뜨린 수)가 «자기 성향대로 한 일»을 숫자와 함께 말한다. 기록이 없으면 출격한 기사가 돌아가며 평소 말
  const noted = Object.entries(p.notes).filter(([k]) => !!defOf(D, k)).sort((a, b) => b[1].mvp - a[1].mvp || b[1].kills - a[1].kills);
  const who = noted[0]?.[0] ?? st.party[st.lineN % Math.max(1, st.party.length)] ?? D.knights[0]?.key ?? '', wd = defOf(D, who);
  const tpl = noted[0] && wd ? D.ui.dispLines[wd.disp] : undefined;
  const text = tpl && noted[0] ? fill(tpl, { fights: noted[0][1].fights, kills: noted[0][1].kills }) : who ? lineFor(D, next, who, 'back') : '';
  if (noted[0] && wd && noted[0][1].mvp > 0) lines.push({ icon: 'star', text: fill(U.mvp, { name: wd.name, n: noted[0][1].mvp }), up: true });
  next.line = who && text ? { key: who, text } : null; next.lineN = st.lineN + 1;
  return {
    state: next,
    report: {
      title: U.title, head: U[p.kind] ?? '', lines, facility, ok: U.ok, res: { from: st.res, to: res }, level: { from: lv0, to: lv1 }, skip: D.ui.skip,
      value: v1 > st.value ? { from: st.value, to: v1, text: fill(U.value, { from: st.value, to: v1 }) } : null,
      levelUp: lv1 > lv0 ? fill(U.levelUp, { n: lv1 }) : '', perk: lv1 > lv0 ? D.ui.levelPerk[lv1 - 1] ?? '' : '',
      speaker: wd && text ? { name: wd.name, icon: wd.icon, text } : null,
    },
  };
}

// ── 화면 모델(UI 는 데이터를 모른다 — 글 · 칸 · 켜짐만) ──
/** 장면 속 기사 하나: at = 맡은 건물(빈 글 = 마당에서 쉬는 중) · tired = 지쳤다(피로가 절반 넘음) · disp = 성향(대기 몸짓) · look = 생김새 */
export type TownFigure = { key: string; name: string; icon: string; spec: string; fat: number; fatMax: number; fatLabel: string; grade: string; gradeLabel: string; post: string; sel: boolean; party: boolean; partyText: string; at: string; tired: boolean; disp: string; row: 'front' | 'back'; look: TownLook };
/** 출격 미리보기 속 기사: fx·fy = 선 자리(싸움터의 % — 뒤 줄은 왼쪽 · 앞 줄은 그 오른쪽 · 서로 겹치지 않게 줄마다 한 명) · gx·gy = 성향대로 움직여 가는 자리(없으면 제자리) */
export type PreviewFigure = TownFigure & { tag: string; desc: string; dispColor: string; fx: number; fy: number; gx: number; gy: number };
/** 미리보기 자리(순수): 명단 차례대로 가로 줄 하나씩(위 · 가운데 · 아래) · 뒤 줄 = 12% · 앞 줄 = 32%/44%(엇갈림). 가는 자리 = 고수: 제자리 / 보호: 뒤 줄 동료(없으면 다음 동료)의 바로 앞 / 후방: 제자리(쏜다) / 거부: 앞으로 한 걸음 / 돌파: 적 뒤쪽. 성향의 한 줄을 그림으로 옮긴 것 — 실제 전투를 돌린 값이 아니다. */
export function previewSpots(who: { key: string; row: 'front' | 'back'; disp: string }[]): { fx: number; fy: number; gx: number; gy: number }[] {
  const n = Math.max(1, who.length); let f = 0;
  const at = who.map((k, i) => ({ fx: k.row === 'back' ? 12 : 32 + (f++ % 2) * 12, fy: n === 1 ? 50 : 20 + i * (80 - 20) / (n - 1) }));
  return who.map((k, i) => {
    const me = at[i]; let gx = me.fx, gy = me.fy;
    if (k.disp === 'protect') { let t = who.findIndex((o, j) => j !== i && o.row === 'back'); if (t < 0) t = (i + 1) % n; if (t !== i) { gx = at[t].fx + 11; gy = at[t].fy + (at[t].fy < me.fy ? 9 : at[t].fy > me.fy ? -9 : 0); } }
    else if (k.disp === 'noRetreat') gx = me.fx + 14;
    else if (k.disp === 'breakthrough') { gx = 92; gy = me.fy + (me.fy > 50 ? -8 : 8); }
    return { ...me, gx, gy };
  });
}
export type TownModel = {
  title: string; level: number; levelText: string; res: number; resLabel: string; value: number; valueLabel: string; now: string;
  buildings: { key: string; name: string; short: string; icon: string; role: string; chief: string; chiefIcon: string; match: boolean; matchText: string; empty: string; want: boolean; flag: boolean; /** 상태 표시: todo = 맡은 기사 없음(●) · ok = 맡는 중(✓) · match = 잘 맞는 일(✓ 금테) */ mark: 'todo' | 'ok' | 'match'; markText: string; /** 눌렀을 때 뜨는 팻말 글 */ sign: string }[];
  knights: TownFigure[];
  /** 한 마디의 차례 번호(바뀌었을 때만 말풍선을 새로 띄운다) · 한 마디 아래 작은 줄(특기 · 숙련) */
  lineId: number; lineInfo: string; lineKey: string;
  /** 출격 창의 «누가 나가나»: 명단 셋(줄 · 성향의 한 줄 = 어떻게 싸울지의 예감) */
  preview: { title: string; hint: string; foe: string; back: string; front: string; who: PreviewFigure[] };
  /** 작은 단추의 짧은 글 · 기사단 가치를 보일까(처음 오른 뒤부터 — 첫 화면 글줄 8) */
  autoShort: string; restShort: string; valueShown: boolean;
  scene: TownData['scene'];
  /** 장면 속 자리(townSpots — 화면은 %만 받는다) */
  spots: TownSpot[];
  /** 찾아온 기사(맞이하기 단추) · 출격 명단을 고를 수 있나(기사가 PARTY_SIZE 보다 많을 때) */
  visitors: { key: string; name: string; icon: string; head: string; text: string; join: string; look: TownLook }[]; canPick: boolean;
  line: { name: string; icon: string; text: string } | null;
  auto: string; rest: string; sortie: string; close: string; full: string; fullOff: string; canRest: boolean;
  sorties: { key: string; name: string; icon: string; note: string; main: boolean }[];
  control: { label: string; on: boolean; text: string };
  visitor: string; castle: number;
};
/** resume = 이어할 던전이 있으면 «던전 이어하기»(던전 단추의 이름이 바뀐다). */
export function townModel(D: TownData, st: TownState, resume: boolean): TownModel {
  const U = D.ui, lv = townLevel(D, st.res), selDef = defOf(D, st.sel), ld = st.line ? defOf(D, st.line.key) : undefined;
  const figure = (k: TownKnightDef): TownFigure => {
    const s = st.knights[k.key], post = postOf(st, k.key);
    return { key: k.key, name: k.name, icon: k.icon, spec: k.spec, fat: s.fat, fatMax: D.fatigue.max, fatLabel: U.fatigue, grade: gradeOf(D, s.skill), gradeLabel: U.grade, post: post ? D.buildings.find(b => b.key === post)?.name ?? '' : U.noPost, sel: st.sel === k.key, party: st.party.includes(k.key), partyText: st.party.includes(k.key) ? U.party : U.standby, at: post, tired: s.fat * 2 > D.fatigue.max, disp: k.disp, row: k.row, look: k.look };
  };
  const figures = owned(D, st).map(figure), vis = visitors(D, st);
  const pv = st.party.map(key => figures.find(f => f.key === key)).filter((f): f is TownFigure => !!f), pvAt = previewSpots(pv);
  const m: TownModel = {
    title: U.title, level: lv, levelText: fill(U.level, { n: lv }), res: st.res, resLabel: U.res, value: st.value, valueLabel: U.value,
    now: selDef ? fill(U.nowPicked, { name: selDef.name }) : vis.length ? fill(U.visitHead, { name: vis[0].name }) : U.now,
    buildings: D.buildings.map(b => {
      const chief = st.posts[b.key], cd = defOf(D, chief);
      const match = !!chief && matches(D, b.key, chief), mark = !chief ? 'todo' : match ? 'match' : 'ok';
      return { key: b.key, name: b.name, short: b.short, icon: b.icon, role: b.role, chief: cd?.name ?? '', chiefIcon: cd?.icon ?? '', match, matchText: U.match, empty: U.empty, want: !!st.sel && matches(D, b.key, st.sel), flag: lv >= 4, mark, markText: U.marks[mark], sign: cd ? fill(U.signChief, { name: b.name, role: b.role, chief: cd.name }) : fill(U.sign, { name: b.name, role: b.role }) };
    }),
    knights: figures,
    lineId: st.lineN, lineKey: st.line?.key ?? '', lineInfo: st.line && ld ? fill(U.info, { spec: ld.spec, grade: gradeOf(D, st.knights[ld.key].skill) }) : '',
    preview: { title: U.who, hint: st.roster.length > PARTY_SIZE ? U.whoHint : '', foe: U.foe, back: U.zoneBack, front: U.zoneFront, who: pv.map((f, i) => ({ ...f, ...pvAt[i], tag: DISP[f.disp]?.tag ?? '', desc: DISP[f.disp]?.desc ?? '', dispColor: DISP[f.disp]?.color ?? '#fff' })) },
    autoShort: U.autoShort, restShort: U.restShort, valueShown: st.value > D.value.base,
    scene: D.scene,
    line: st.line && ld ? { name: ld.name, icon: ld.icon, text: st.line.text } : null,
    visitors: vis.map(k => ({ key: k.key, name: k.name, icon: k.icon, head: fill(U.visitHead, { name: k.name }), text: k.visit ?? '', join: U.join, look: k.look })), canPick: st.roster.length > PARTY_SIZE,
    auto: U.auto, rest: U.rest, sortie: U.sortie, close: U.close, full: U.full, fullOff: U.fullOff, canRest: owned(D, st).some(k => st.knights[k.key].fat > 0),
    sorties: D.sorties.map(s => ({ key: s.key, name: s.key === 'dungeon' && resume ? U.resume : s.name, icon: s.icon, note: s.note, main: s.main === true })),
    control: { label: U.control, on: st.control, text: st.control ? fill(U.controlOn, { name: defOf(D, st.party[st.pilot] ?? '')?.name ?? '' }) : U.controlOff },
    visitor: '', castle: lv, spots: [],
  };
  m.spots = townSpots(m);
  return m;
}

/** 첫 실행인가(⚑ 스위치 — 체감 노하우 C절 «영지를 건너뛰고 첫 전투부터 · 영지는 이기고 돌아와 처음 본다»): 아무 기록이 없을 때만. param = 주소 ?first=(0 끔 · 1 켬 · 없음 = 데이터 값) · auto = 자동 시험 중(주소로 켜지 않으면 끔). 순수. */
export function firstRun(D: TownData, st: TownState, param: string | null, auto: boolean): boolean {
  const on = param === '1' ? true : param === '0' ? false : D.firstRun.skipTown && !auto;
  return on && st.runs === 0 && st.wins === 0 && st.res === 0 && st.pending === null;
}
/** 장면 속 자리(순수 — 화면은 %만 받는다): 일하는 기사는 건물 옆(건물 칸의 오른쪽), 쉬는 기사와 찾아온 기사는 앞마당에 가운데부터 나란히. x = 장면 넓이의 %(가운데 점). */
export type TownSpot = { key: string; x: number; work: boolean; visitor: boolean };
export function townSpots(m: Pick<TownModel, 'buildings' | 'knights' | 'visitors'>): TownSpot[] {
  const col = 100 / Math.max(1, m.buildings.length), out: TownSpot[] = [];
  const yard = [...m.knights.filter(k => !m.buildings.some(b => b.key === k.at)).map(k => ({ key: k.key, visitor: false })), ...m.visitors.map(v => ({ key: v.key, visitor: true }))];
  const step = Math.min(15, 84 / Math.max(1, yard.length));
  for (const k of m.knights) { const i = m.buildings.findIndex(b => b.key === k.at); if (i >= 0) out.push({ key: k.key, x: i * col + col * 0.81, work: true, visitor: false }); }
  yard.forEach((y, i) => out.push({ key: y.key, x: 50 + (i - (yard.length - 1) / 2) * step, work: false, visitor: y.visitor }));
  return out;
}

/** 영지의 기사들을 전투 규칙 덮개에 넣는다(2단계 — 맞이할 수 있는 기사의 전투 종류 = 있던 인물의 사본 + 바꿀 값 · 연계 짝). spec = 명세 판 덮개(바꾸지 않음 — 사본을 돌려준다). */
export function townPlay(spec: unknown, D: TownData): unknown {
  const o = JSON.parse(JSON.stringify(spec)) as { unitTypes?: Record<string, Record<string, unknown>>; arena?: { combo?: { bonds?: { a: string; b: string; on: boolean }[] } } };
  for (const k of D.knights) {
    if (!k.from || !o.unitTypes?.[k.from] || o.unitTypes[k.key]) continue;
    o.unitTypes[k.key] = { ...o.unitTypes[k.from], ...(k.over ?? {}) };
    for (const b of k.bonds ?? []) o.arena?.combo?.bonds?.push({ a: k.key, b, on: true });
  }
  return o;
}

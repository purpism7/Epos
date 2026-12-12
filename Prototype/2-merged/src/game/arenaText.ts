// 아레나 화면 문구 표(src/data/arenaText.json)의 모양 — 게임 층이 읽어 UI 에 «글·색·그림 이름»으로 넘긴다(UI 는 이 표를 직접 모른다).
// 표 안 {이름} 자리표시는 fillText 로 채운다 · 조사 «이(가)·을(를)·은(는)·과(와)·(으)로»는 fillKo 가 앞말에 맞춰 고른다. 문구를 바꾸려면 JSON 만 고친다(★7).
import arenaTextJson from '../data/arenaText.json' with { type: 'json' };

export type EnemyMode = 'default' | 'random' | 'mirror';
export type Row = 'front' | 'back';
export type TypeText = { label: string; short: string; icon: string; row: Row };
/** icon = 성향 그림(의도 그림과 같은 체계 — src/ui/arenaIcons.ts 이름) */
export type DispText = { desc: string; tag: string; color: string; icon: string };
/** 편성 창 작은 주의(시뮬 보고서 10-5): types 없음 = 모든 종류 · unlessBaseHp = arena.retreat.baseHp 가 켜져 있으면 숨김. */
export type Caution = { disp: string; types?: string[]; unlessBaseHp?: boolean; text: string };
export type MvpWeights = { dmg: number; kill: number; assist: number; break: number; survive: number };
/** 손맛 순간(경험 대장 J-1): 쓸어버림 · 차단 · 구했다 */
export type MomentKind = 'sweep' | 'break' | 'save';
/** 보기 스위치(읽힘 층) 이름 — actions = 행동 보기(4단계 2026-11-03, 키 H · 기본 켬: 기사를 누르면 뜸) */
export type ViewKey = 'tags' | 'lines' | 'intent' | 'words' | 'speech' | 'judge' | 'actions' | 'log';
export const VIEW_KEYS: readonly ViewKey[] = ['tags', 'lines', 'intent', 'words', 'speech', 'judge', 'actions', 'log'];
/** 행동 보기 줄 하나의 문구(«언제» 변형은 성향·종류에 따라 게임 층이 고른다 — src/game/arenaActions.ts) */
export type ActionRowText = { label: string; when?: string; whenGuard?: string; whenRanged?: string; whenHp?: string; whenBase?: string; whenTactic?: string };
export type ArenaText = {
  types: Record<string, TypeText>;
  /** 던전 몬스터 그림(7단계 2026-11-03 — 편성 창엔 안 나오는 종류라 types 와 따로): mob · boss */
  monsters: Record<string, { label: string; icon: string }>;
  dispositions: Record<string, DispText>;
  cautions: Caution[];
  tactics: Record<string, { key: string; icon: string; line: string; desc: string }>;
  /** 카드를 눌러 여는 기사 정보 창([통] 2026-11-28) */
  info: { title: string; hp: string; now: string; close: string; stopped: string; noUlt: string; states: Record<'ready' | 'hold' | 'casting' | 'cool' | 'dead' | 'none', string>; ults: Record<string, { icon: string; effect: string; example: string }> };
  /** 싸움 화면 덜어내기(2026-11-26): 아래 가운데 해설 한 줄 · 위의 짧은 알림 낱말 */
  /** 해설 = 팀 리더의 말([통] 2026-11-28): leader = 리더로 쓰는 기사 종류(바꾸려면 이 값 하나) · 나머지는 «무슨 일 → 무엇을 대비» 두 박자(한 줄짜리도 있음) */
  commentary: { leader: string; tactic: Record<string, string[]>; advice: Record<string, { say: string; button: string }>; why: Record<'backDanger' | 'allyHurt' | 'outnumbered' | 'holdLead' | 'weSpread' | 'foeHurt' | 'foeShooter' | 'behindLate' | 'moreOfUs' | 'foeSpread', string>; adviceClose: string } & Record<'start' | 'charge' | 'smash' | 'arrows' | 'dive' | 'diveMe' | 'low' | 'lowMe' | 'allyDownFew' | 'allyDownEven' | 'allyDownMany' | 'meDown' | 'enemyDownMany' | 'enemyDown' | 'allyWiped' | 'enemyWiped' | 'flipUp' | 'flipDown' | 'bigUp' | 'bigDown', string[]>;
  call: Record<'finisher' | 'combo' | 'ult' | 'enemyCombo' | 'enemyUlt', string>;
  ultState: { ready: string; casting: string; cool: string; hold: Record<string, string>; none: string; dead: string };
  enemyModes: Record<EnemyMode, string>;
  rows: Record<Row, string>;
  result: { win: string; lose: string; draw: string; judged: string; judgedClose: string; sideUs: string; sideFoe: string; judgedDraw: string; simul: string; wipeWin: string; wipeLose: string; icon: Record<'win' | 'lose' | 'draw', string> };
  mvp: { weights: MvpWeights; assistSec: number };
  intent: { byMode: Record<string, string>; byReason: Record<string, string>; ultHold: Record<string, string>; icon: { byMode: Record<string, string>; byReason: Record<string, string>; ultHold: Record<string, string> } };
  speech: Record<string, Record<string, string>>;
  log: Record<string, string>;
  logIcon: Record<string, string>;
  moments: Record<MomentKind, { title: string; icon: string; log: string; sub: string }>;
  views: Record<ViewKey, { label: string; key: string; icon: string; desc: string }>;
  /** 일반기 이름·그림(9단계 — 기사 종류마다 하나 ⚑C) · 왼쪽 세로 포트레이트 틀 글(칸 풀이 · 상태 이름 · 관계 끈 풀이) */
  skills: Record<string, { name: string; icon: string }>;
  ports: { skillTip: string; ultTip: string; noUlt: string; noSkill: string; linkTip: string; state: Record<string, string> };
  /** 게임 쥬스(10단계 2026-11-06): 판 안 «손맛» 조절 창의 글(단추 · 줄 이름 7 — 열쇠 = arenaJuice.json 의 효과 이름 · 켬/끔 · 약·중·강 · 처음 값으로) · «결정타!» 글자 */
  /** [전투] 다듬기 2026-11-16: 결과 창 맨 위 «이번 판의 장면» + (진 판) «다음엔 이렇게» */
  story: import('./arenaStory.ts').StoryText;
  /** [전투] 다듬기 2026-11-16: 방침을 누른 직후의 글(위 띠 한 줄 · 기사 머리 위 한 마디) */
  orders: { note: string; keep: string; retarget: string; effect: Record<string, string> };
  juice: { button: string; buttonTip: string; title: string; lead: string; on: string; off: string; levels: Record<string, string>; levelTip: string; reset: string; close: string; allOff: string; finisher: string; rows: Record<string, { name: string; icon: string; desc: string }> };
  /** 연계 = 호응(9단계 2026-11-06): 특화 짝(전용 이름·배너) · 범용 · 호응 동작 이름(따라 찍기·넓히기) · 연계 전용 말 한 줄(성향마다) · 기록 줄·결과 창 문장 틀({a}·{b}·{name}·{skill}·{n}) */
  combo: {
    special: Record<string, { name: string; title: string; icon: string; sub: string; speech?: string }>;
    generic: { name: string; title: string; icon: string; sub: string };
    follow: string; widen: string; speechDefault: string; speech: Record<string, string>;
    log: string; scene: string; whatFollow: string; whatWiden: string; count: string; countTip: string; cutinTip: string;
  };
  judge: { title: string; hint: string; chosen: string; score: string; none: string; keep: string; zone: string; soon: string; axisTip: string; axes: Record<string, string> };
  /** 행동 보기(4단계 — 경험 대장 2-8 HG-2): 줄 이름·«언제» 틀 · 필살기 조건·기다리는 것 틀. {자리표시}는 게임 층이 규칙 값으로 채운다. */
  actions: {
    title: string; now: string; notThis: string; nowLine: string; nowLineNoTarget: string;
    rows: Record<string, ActionRowText>;
    ult: { label: string; cond: Record<'now' | 'cluster' | 'save' | 'none', string>; common: string; holdNote: string; waiting: Record<'cluster' | 'save', string> };
  };
  why: {
    title: Record<'win' | 'lose' | 'draw', string>; firstKill: string; firstKillNone: string; topDamage: string; decisiveLine: string;
    decisive: { ultMulti: string; break: string; protect: string; retreatSurvive: string }; decisiveNone: string; /** 뚜렷한 장면이 없던 판의 셋째 줄([전투] 다듬기 2차): 판을 끝낸 마지막 쓰러짐 · 가장 많이 맞고도 서 있던 기사 */ lastDown: string; stood: string;
    /** 지면(loseView 'ours'): ① 우리 쪽 첫 쓰러짐 ② 우리 쪽 가장 많이 맞은 기사 · 'winner' = 옛 틀(이긴 쪽 기준) */
    ownFirstDown: string; ownFirstDownNone: string; mostTaken: string; loseView: 'ours' | 'winner';
    /** «지켜 냄»이 결정적 장면 후보가 되려면 지킨 아군이 판 끝까지 또는 이 초 넘게 살아 있어야 한다 · ③ 결정적 장면은 ① 의 기사가 이 초 안에 한 일이면 뺀다(같은 장면 두 번) */
    protectSurviveSec: number; sameMomentSec: number;
    weights: { ultMultiPerHit: number; break: number; protect: number; retreatSurvive: number }; scenesTitle: string; pending: string;
  };
  /** 화면 틀 글(편성 창·전투 HUD·결과 창 — 검토 반영 2026-11-02, ★7) */
  ui: {
    enemyPrefix: string;
    /** 첫 화면: 맨 위 제목 «에포스:기사전투»·아래 작은 글(12단계 2026-11-08 제제 확정) · 저장된 던전이 있을 때만 보이는 단추 «던전 이어하기»(8단계 이정표 5) */
    start: { title: string; sub: string; resume: string };
    setup: { title: string; lead: string; ally: string; enemy: string; dispTip: string; caution: string; seed: string; seedTip: string; reseedTip: string; size: string; tactics: string; views: string; start: string; startKey: string; size4None?: string };
    hud: { hpAlly: string; hpEnemy: string; mute: string; debug: string; setup: string; setupTip: string; setupConfirm: string; pause: string; speed: string; ultTip: string; tacticTip: string; reserved: string };
    views: { keyTip: string };
    /** 8단계(1초 층 2026-11-03): mvpLine = MVP 한 줄 틀({kills}·{dmg}·{sec}) · tableOpen/Close = «표 펼치기 ▾»/«표 접기 ▴» · colsAll/colsBasic = «전부 보기»/«기본 3칸» · basic = 기본으로 보이는 칸 머리 3개(cols 의 이름) */
    result: { name: string; disp: string; mvp: string; allyTeam: string; enemyTeam: string; pending: string; cols: [string, string][]; mvpNote: string; again: string; againTip: string; reseed: string; reseedTip: string; setup: string; save: string; saveTip: string; hpTip: string; mvpLine: string; tableOpen: string; tableClose: string; colsAll: string; colsBasic: string; basic: string[]; retry: string; retreat: string };
  };
};

/** 기본 문구 표(데이터 파일 그대로). */
export const ARENA_TEXT = arenaTextJson as unknown as ArenaText;

/** «{a} : {e}» 같은 자리표시 채우기 — 없는 이름은 그대로 둔다. */
export function fillText(t: string, vars: Record<string, string | number>): string {
  return t.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** 숫자 끝소리에 받침이 있나(0 영 · 1 일 · 3 삼 · 6 육 · 7 칠 · 8 팔 = 받침, 2 이 · 4 사 · 5 오 · 9 구 = 없음). [받침 있음, ㄹ 받침] */
const DIGIT_FINAL: Record<string, [boolean, boolean]> = { '0': [true, false], '1': [true, true], '2': [false, false], '3': [true, false], '4': [false, false], '5': [false, false], '6': [true, false], '7': [true, true], '8': [true, true], '9': [false, false] };
/** 말 끝 글자의 받침: [받침 있음, ㄹ 받침] — 한글 · 숫자만 판단, 그 밖(영문 등)은 null. */
function finalOf(ch: string): [boolean, boolean] | null {
  const c = ch.charCodeAt(0);
  if (c >= 0xac00 && c <= 0xd7a3) { const f = (c - 0xac00) % 28; return [f !== 0, f === 8]; }
  return DIGIT_FINAL[ch] ?? null;
}
const PAIRS: Record<string, [string, string]> = { '이(가)': ['이', '가'], '을(를)': ['을', '를'], '은(는)': ['은', '는'], '과(와)': ['과', '와'] };
/** 조사 고르기: «검 기사(전방 돌파)이(가)» → «검 기사(전방 돌파)가» · «적 창 기사을(를)» → «적 창 기사를» · «(으)로».
 *  앞말 바로 뒤의 괄호(성향 이름 같은 덧붙임)는 건너뛰고 그 앞 낱말 끝소리로 고른다(«서울(Seoul)은» 관례). 판단 못 하면 두 꼴을 그대로 둔다. */
export function josa(s: string): string {
  return s.replace(/이\(가\)|을\(를\)|은\(는\)|과\(와\)|\(으\)로/g, (m, at: number) => {
    let before = s.slice(0, at).replace(/\s+$/, '');
    while (/\([^()]*\)$/.test(before)) before = before.replace(/\([^()]*\)$/, '').replace(/\s+$/, '');
    const f = before ? finalOf(before[before.length - 1]) : null;
    if (!f) return m;
    if (m === '(으)로') return f[0] && !f[1] ? '으로' : '로';
    const [withF, noF] = PAIRS[m];
    return f[0] ? withF : noF;
  });
}
/** 자리표시 채우기 + 조사 고르기(한국어 문장 틀 — 전투 기록 줄·결과 «이긴 이유»). */
export function fillKo(t: string, vars: Record<string, string | number>): string { return josa(fillText(t, vars)); }

/** 1분 = 초(분:초 글 — 틱 환산이 아니라서 time.ts 를 쓰지 않는다). */
const SEC_PER_MIN = 60;
/** 시뮬 시각(초) → «0:12» (분:초, 초는 내림). */
export function clockText(sec: number): string {
  const s = Math.max(0, Math.floor(sec + 1e-9)), m = Math.floor(s / SEC_PER_MIN), r = s - m * SEC_PER_MIN;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

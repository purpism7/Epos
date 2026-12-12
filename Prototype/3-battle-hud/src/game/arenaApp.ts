// 아레나 화면 잇기(v0 화면 1단계 — 02_시스템설계/v0-화면-설계.md 1·2절 · 3절 1·7·8·11·12·13 · 4절): 편성 창 → 전투(고정 카메라 · 아래 띠 팀 카드 · 위 가운데 타이머 ·
// 배속·정지 · 팀 전술 버튼) → 결과 창 → 같은 편성 다시 / 다른 시드로 / 편성 바꾸기.
// 단계: setup(편성 창 — 뒤에 시작 자리 미리보기, 틱 안 감) → battle(세션이 틱을 돌림) → result(멈춘 판 위에 결과 창).
// 시뮬엔 «팀 전술 명령»만 들어간다(캐릭터 조작 보류 — 아레나 규칙이 다른 명령을 거절). 집계(arenaStats)·카드는 이벤트와 세계를 읽기만 한다(★9).
// 무쌍 전용 UI(명령권·전법·부관·분대 칩·군세 게이지·가장자리 표시)는 만들지 않는다 — 지휘관 «빈 자리»는 쓰러진 상태라 그려지지 않는다(화면 지시서 3-13).
// 2단계(읽힘 층 — 지시서 3-2~3-6·3-9·3-10 · 4절 «이긴 이유» · 경험 대장 2-7): 머리 위 의도 그림·성향 꼬리표 · 노리는 선·지키는 선 · 말풍선 · 전투 기록 줄 · 손맛 순간 · 판단 보기 = src/game/arenaRead.ts.
//   보기 스위치(this.show — 편성 창 «보기» · 전투 중 왼쪽 위 단추 · 키 T L I G B J K)는 브라우저에 기억(자동 시험 중엔 기본값) · 주소 ?notext=1 = 화면 글자 모두 숨김(«글 안 읽고 하기» 점검).
// 검토 반영(2026-11-02): 비교용 주소(applyViewParams — 화면 값만, 시뮬 불변) ?icons=all(옛 의도 그림 방식) · ?cam=follow(싸움 따라 당기기) · ?shake=0.4(흔들림 배율) · ?tags=outline(성향 꼬리표 테두리 모양) ·
//   정지 중 팀 전술 = «예약» 표시(두 번째는 흔들림 대신 «이미 예약» 깜박임) · 시드 칸이 바뀌면 편성 창은 적 칸·시드만 고친다 · 틀 글은 문구 표 ui.
import { Timer } from 'three';
import rulesJson from '../data/rules.json' with { type: 'json' };
import type { Rules } from '../sim/rules.ts';
import { stateHash } from '../sim/world.ts';
import { arenaKnights, dispositionName, tacticKeys } from '../sim/arena.ts';
import { secToTicks, ticksToSec } from '../sim/time.ts';
import { Session } from './session.ts';
import { DEFAULT_VIEW, type ArenaShow, type ViewSettings } from './present.ts';
import { clearFrame } from './input.ts';
import { createScene, type SceneKit } from './scene.ts';
import { UltMarks } from '../view/ultMarks.ts';
import { ARENA_PLAY, ARENA_SPEC, arenaRulesFrom, overlayRules } from './arenaRules.ts';
import { ARENA_TEXT, clockText, fillText, VIEW_KEYS, type ArenaText, type EnemyMode, type ViewKey } from './arenaText.ts';
import { allyRoster, cleanSeed, defaultFormation, dispositionKeysOf, dungeonEnemies, enemyRoster, ENEMY_MODES, FORMATION_STORE_KEY, formationRules, knightTypes, parseFormation, type Formation, type SlotPick } from './arenaFormation.ts';
import type { ArenaKnight } from '../sim/rules.ts';
import { ArenaStats, arenaHeadline, knightName, remainSec, teamHpAvg, ultCdFrac, ultView, type KnightRow } from './arenaStats.ts';
import { runArenaTest } from './arenaSelftest.ts';
import { ArenaRead } from './arenaRead.ts';
import { arenaWhy } from './arenaWhy.ts';
import { nextTip, storyScenes, tipLine, type StoryIn } from './arenaStory.ts';
import { adviseBySim, policyCands, type AdviceCand } from './arenaAdvice.ts';
import { scenesComboFirst } from './arenaCombo.ts';
import { ArenaJuice } from './arenaJuiceDriver.ts';
import { JUICE_DATA, JUICE_KEYS, JUICE_LEVELS, JUICE_STORE_KEY, juiceAllOff, juiceDefault, parseJuice, type JuiceKey, type JuiceLevel, type JuiceState } from './arenaJuice.ts';
import { JuicePanel, type JuiceRowView } from '../ui/arenaJuicePanel.ts';
import { ArenaSetup, type SetupModel } from '../ui/arenaSetup.ts';
import { ArenaHud, type HudCard, type HudFrame, type HudTactic } from '../ui/arenaHud.ts';
import { ArenaPorts, type PortCard } from '../ui/arenaPorts.ts';
import { ArenaHudClean, type OrderMark } from '../ui/arenaHudClean.ts';
import { knightInfo } from './arenaInfo.ts';
import type { SimEvent, World } from '../sim/types.ts';
import { Commentary, callOf } from './arenaCommentary.ts';
import { Coach, COACH_DATA, skillOf } from './arenaCoach.ts';
import { portLinks, portStates } from './arenaPorts.ts';
import { ArenaResult, type ResultModel, type ResultRow } from '../ui/arenaResult.ts';
import { DebugPanel, Perf } from '../ui/debugPanel.ts';
import { ViewChips, type ViewChip } from '../ui/arenaViews.ts';
import { cycleMission, cyclePolicy, moveKnight, encounterCells, encounterModel, flowStep, initialFlow, initialTactics, setFocus, startFlow, startModel, startPhase, TACTICS_DATA, tacticsModel, type FlowAction, type FlowPhase, type FlowState, type TacticsModel, type TacticsState } from './arenaTactics.ts';
import { ArenaTacticsScreen } from '../ui/arenaTacticsScreen.ts';
import { ArenaFlowScreen } from '../ui/arenaFlowScreen.ts';
import { firstRun, recruit, toggleParty, townPlay, addPending, assign, autoAssign, newTown, parseTown, pickKnight, restAll, settle, toggleControl, TOWN_DATA, TOWN_RETURN_KEY, TOWN_STORE_KEY, townModel, type SettleReport, type SortieKind, type TownState } from './town.ts';
import { TownScreen } from '../ui/townScreen.ts';
import { PilotPad, type PadAct } from '../ui/pilotPad.ts';
import { mountPilotPick } from '../ui/pilotPick.ts';
import { PilotDriver } from './pilotDriver.ts';
import { PILOT_FEEL } from './pilotFeel.ts';
import { addFoeTypes, encounterFor, foeCells, mix, simOdds, type Encounter } from './dungeonGen.ts';
import { fillText as fillT } from './arenaText.ts';
import pilotJson from '../data/arenaPilot.json' with { type: 'json' };
import { gearBonus, canEnter, clearNode, DUNGEON_DATA, rollLoot, runEnded, DUNGEON_STORE_KEY, dungeonMapModel, enterNode, equipModel, gainLoot, isBattleKind, lootModel, newRun, noteModel, parseRun, pickLoot, relicModel, stashLoot, takeRelic, wearOn, type DungeonRun } from './arenaDungeon.ts';
export { startPhase };

export type AppMode = 'arena' | 'musou';
/** 주소로 화면 고르기(화면 지시서 1절): ?mode=musou 가 하나라도 있으면 옛 무쌍, 그 밖은 아레나(기본). 무쌍 시연 장면이 자기 ?mode= 를 함께 써도 되게 getAll. */
export function appModeOf(params: URLSearchParams): AppMode { return params.getAll('mode').includes('musou') ? 'musou' : 'arena'; }

/** 보기 스위치 기억 열쇠(localStorage) — 모양이 바뀌면 끝 번호를 올린다. */
export const VIEW_STORE_KEY = 'epos-arena-view-v1';
/** 기억된 값(무엇이든) → 보기 스위치: 키마다 참·거짓이면 그 값, 아니면 기본값. */
export function parseShow(raw: unknown, def: ArenaShow): ArenaShow {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}, out = { ...def };
  for (const k of VIEW_KEYS) if (typeof o[k] === 'boolean') out[k] = o[k] as boolean;
  return out;
}
/** 보기 스위치 키(KeyboardEvent.code) → 이름(H = 행동 보기, 4단계 2026-11-03 — 기존 키 T L I G B J K M ` Space Enter 1·2·3 과 겹치지 않음). */
export const VIEW_HOTKEYS: Record<string, ViewKey> = { KeyT: 'tags', KeyL: 'lines', KeyI: 'intent', KeyG: 'words', KeyB: 'speech', KeyJ: 'judge', KeyH: 'actions', KeyK: 'log' };

/** 배속 버튼(화면 지시서 3-11) — 틱 공급 배율. */
export const ARENA_SPEEDS: readonly number[] = [0.5, 1, 2, 4, 8];
/** 배속에 맞는 «한 프레임 최대 틱»(순수): 기본 6 · 빠른 배속(4·8배)은 60Hz 한 프레임 몫의 2배까지 — 안 올리면 넘치는 틱이 버려져 8배가 6배로 돈다(결과는 같고 체감만 느림). */
/** 두 팀 기사 수 ÷ 큰 팀 기사 수 — 위 체력 줄의 길이(채움 × 길이 = 남은 체력 합: 시간 끝 판정과 같은 차례) */
function teamSizes(w: World): [number, number] { const a = arenaKnights(w, 0).length, b = arenaKnights(w, 1).length, m = Math.max(1, a, b); return [a / m, b / m]; }
export function maxTicksFor(speed: number): number { return Math.max(6, Math.ceil(speed * 2)); }

/** 비교용 주소 → 화면 값(검토 반영 2026-11-02 — 제제가 같은 판을 두 방식으로 비교하게, 화면 값만 바꾼다 · 모르는 값은 무시): 바꾼 이름 목록을 돌려준다.
 *  ?icons=all|distinct(머리 위 의도 그림 규칙) · ?cam=follow|fixed(싸움 따라 당기기) · ?shake=0~2(흔들림 배율) · ?tags=outline|fill(성향 꼬리표 모양). */
export function applyViewParams(view: ViewSettings, params: URLSearchParams): string[] {
  const A = view.arena, got: string[] = [];
  const icons = params.get('icons'); if (icons === 'all' || icons === 'distinct') { A.intent.icons = icons; got.push('icons'); }
  const cam = params.get('cam'); if (cam === 'follow' || cam === 'fixed') { A.follow.on = cam === 'follow'; if (cam === 'fixed' && A.phone) A.phone.follow = false; got.push('cam'); }
  const sh = params.get('shake'); if (sh !== null && sh !== '' && Number.isFinite(Number(sh)) && Number(sh) >= 0 && Number(sh) <= 2) { A.shakeMul = Number(sh); got.push('shake'); }
  const tags = params.get('tags'); if (tags === 'outline' || tags === 'fill') { A.heads.tagStyle = tags; got.push('tags'); }
  return got;
}

/** 단계(흐름 껍데기 6단계 2026-11-03 — 전이는 순수 flowStep): start(첫 화면: 기사대전/던전) → map(노드맵) → encounter(인카운트·상대 보기) → tactics(팀 전술)/setup(편성) → battle → result.
 *  첫 단계는 주소로(startPhase — ?test=·?skipTactics=1 이면 편성 창부터 · arena-tactics 는 팀 전술 화면부터). 전투·결과 말고는 틱이 안 간다. */
type Phase = FlowPhase;
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

export class ArenaApp {
  /** 흐름 상태(단계 · 던전/기사대전 · 고른 노드맵 칸 · 돌아갈 곳) — 바꾸는 길은 go()·각 화면 함수뿐 */
  flow: FlowState = initialFlow('setup');
  get phase(): Phase { return this.flow.phase; }
  formation: Formation;
  rules: Rules;
  session: Session;
  /** 사람이 고른 배속(판이 바뀌어도 유지) */
  speed = 1;
  /** 문구 표 — 영지 흐름이면 맞이할 수 있는 기사(루디·엘리나)의 이름·그림·액티브 이름을 더한 사본(문구 표 파일은 그대로) */
  readonly text: ArenaText;
  readonly base: Rules;
  /** rules.json + arena.json(편성 전 기본) — 기본 편성·고를 수 있는 종류·성향의 출처 */
  readonly arena0: Rules;
  /** 명세 맞춤 판인가(?spec — 기억 열쇠도 따로) */
  readonly spec: boolean;
  /** 시연 덮개(연계·일반기 — arenaBonds.json) · undefined = 덮개 없음(?combo=0) */
  readonly play: unknown;
  readonly view: ViewSettings;
  readonly kit: SceneKit;
  readonly stats: ArenaStats;
  readonly setup: ArenaSetup; readonly hud: ArenaHud | ArenaHudClean; readonly result: ArenaResult; readonly debug: DebugPanel;
  readonly perf = new Perf();
  readonly test: boolean;
  /** 읽힘 층(2단계)과 보기 스위치 */
  readonly read: ArenaRead; readonly chips: ViewChips;
  show: ArenaShow;
  /** 팀 전술 껍데기 화면 상태(5단계 — 화면에만 있고 시뮬엔 안 들어간다 · 기억 안 함) */
  tactics: TacticsState;
  readonly tacticsUi: ArenaTacticsScreen;
  /** 흐름 껍데기 화면(첫 화면 · 노드맵 · 인카운트 — 6단계 · 7단계 전리품·장착·유물·휴식·이벤트) */
  readonly flowUi: ArenaFlowScreen;
  /** 던전 한 바퀴 상태(7단계 — 진행 잠금·전리품·장착·유물 · 화면에만 있고 시뮬엔 안 들어간다 · 기억 안 함) */
  dungeon: DungeonRun = newRun();
  /** 이 판 카드 순서의 기사 id(아래 띠) */
  cardIds: number[] = [];
  /** 왼쪽 세로 포트레이트(9단계 «트리거 예고» — 내 기사 · 스킬 아이콘 2 · 쿨 고리 · 준비 빛 · 체력 띠 · 관계 끈) · 그 차례의 기사 id */
  readonly ports: ArenaPorts; portIds: number[] = [];
  /** 게임 쥬스(10단계 — 필살기·연계기 적중의 손맛 7가지 · 화면만): 잇기 · 주소 ?juice=0 이면 전부 끔(비교용 — 기억 안 함) */
  readonly juice: ArenaJuice; readonly juiceOff: boolean;
  /** 판 안 «손맛» 조절 창(보기 스위치 줄 옆 단추 → 7줄 켬/끔 · 약·중·강 · 처음 값으로) */
  readonly juicePanel: JuicePanel;
  /** 영지(내정) — 추측판 2026-11-16: 한 바퀴의 집. home = 'town' 이면 첫 화면이 영지이고 «처음으로»가 영지로 돌아온다(자동 시험 ?test= · ?skipTactics=1 · ?home=start = 옛 첫 화면 · ?home=town = 시험 중에도 영지) */
  /** 던전 데이터 — 영지 흐름이면 장비의 글·실제 효과(town.json gear)를 덮은 사본(옛 판은 «표시만» 그대로) */
  private dd: typeof DUNGEON_DATA | null = null;
  private get DD(): typeof DUNGEON_DATA {
    if (this.home !== 'town') return DUNGEON_DATA;
    if (!this.dd) { this.dd = clone(DUNGEON_DATA); for (const it of this.dd.items) { const g = TOWN_DATA.gear[it.key]; if (g) Object.assign(it, g); } }
    return this.dd;
  }
  readonly home: 'town' | 'start';
  town: TownState = newTown(TOWN_DATA);
  readonly townUi: TownScreen;
  private settleReport: SettleReport | null = null;
  /** 조작 스위치(추측판 2026-11-16 — 기본 끔): 영지의 «조작» 단추 또는 주소 ?pilot=0·1·2(기사 차례) — 켜지면 그 기사를 스틱·대시·방어로 움직인다(규칙 arena.pilot · 수치 arenaPilot.json) */
  readonly pilotUi: PilotPad; private readonly pilotParam: number;
  /** 조작 다듬기(2026-11-16): 도형 반응·카메라 잇기 · 영지 흐름이 아닐 때 전투 앞에서 고른 기사(−1 = 지켜보기) · 주소 스위치(?pskill=1 액티브를 손으로 · ?ppick=0 전투 앞 고르기 숨김 · ?pcam=0 따라보기 끔) */
  readonly pilot: PilotDriver; private pilotLocal = -1; private readonly pilotSkill: boolean; private readonly pilotPickOn: boolean; private pilotMove = { x: 0, z: 0 }; private pilotShown = -1;
  private tacKeys: string[] = []; private endShown = 0;
  private readonly coachOn: boolean; private readonly coachSkill: number | null;
  private uiRoot: HTMLElement | null = null;
  /** 알림 낱말 하나(덜어낸 화면): 더 큰 것이 떠 있으면 버린다 · 떠 있는 동안 말풍선은 미룬다. */
  private callWord(word: string, team: 0 | 1, rank: number, tick: number): void {
    if (!(this.hud instanceof ArenaHudClean)) return;
    const until = tick + secToTicks(this.view.arena.clean.callSec);
    if (this.hud.call(word, team, rank, tick, until)) this.kit.overlays.hold(until);
  }
  /** 왼쪽 아래 기사 카드를 누름: 그 기사의 정보 창(싸움은 멈춤 — 틱 공급만) · 조작 스위치가 켜진 판이면 그 기사로 바꿔 탄다. 기사별 지시는 없다. */
  private pickCard(i: number): void {
    const hud = this.hud, w = this.session.world, u = w.units[this.cardIds[i]]; if (!u || !(hud instanceof ArenaHudClean) || this.phase !== 'battle') return;
    if (w.pilot) { if (u.state !== 'dead') { this.pilotSwap(i); this.spot = { id: u.id, left: this.view.arena.clean.spotSec }; } return; }
    if (this.infoWas === null) this.infoWas = this.session.paused;
    this.session.paused = true; this.infoId = u.id; this.spot = { id: -1, left: 0 };
    hud.openInfo(i, knightInfo(w, u, this.text)); this.kit.sound.play('select');
  }
  /** 정보 창을 닫음: 열기 전 상태(싸우는 중이었으면 이어 싸움)로 · 어느 기사였는지 잠깐 강조 */
  private closeInfo(): void {
    if (this.infoWas === null || !(this.hud instanceof ArenaHudClean)) return;
    this.session.paused = this.infoWas; this.infoWas = null; this.hud.closeInfo();
    this.spot = { id: this.infoId, left: this.view.arena.clean.spotSec }; this.kit.sound.play('select', 0.6, 0.8);
  }
  /** 리더의 조언(2026-11-28): 단서를 말하면 지금 세계의 사본에서 돌려 보고, 나은 방침이 있으면 말 끝에 단추를 단다. 계산은 한 프레임에 msPerFrame 까지만. */
  private coach: Coach | null = null;
  /** 시험·기록용: 이번 판의 조언 계산에 든 시간 */
  coachCost = { frames: 0, totalMs: 0, maxMs: 0 };
  private coachWork(w: World): void {
    const c = this.coach; if (!c || !this.formation.tactics) return;
    if (this.talk.fresh) c.clue(w);
    const t0 = performance.now(), pick = c.work(w, () => performance.now() - t0 < COACH_DATA.msPerFrame), ms = performance.now() - t0;
    if (c.thinking || pick) { this.coachCost.frames++; this.coachCost.totalMs += ms; this.coachCost.maxMs = Math.max(this.coachCost.maxMs, ms); }
    if (pick && !this.talk.advise(pick.key, pick.why.line, w.tick)) c.count--;   // 붙일 말이 없으면 낸 것으로 세지 않는다
  }
  /** 떠 있는 조언 단추(누를 수 없게 됐거나 시간이 지나면 조용히 거둔다) */
  private adviceView(w: World): { why: string; label: string; close: string; icon: string; left: number } | null {
    const o = this.talk.offered; if (!o || !this.coach) return null;
    if (this.session.pendingTeamTactic() !== null) return null;
    if (!this.coach.valid(w, o.key, o.since)) { this.talk.drop(); return null; }
    return { why: o.why, close: this.text.commentary.adviceClose, label: this.text.commentary.advice[o.key].button, icon: this.text.tactics[o.key]?.icon ?? 'go', left: Math.max(0, 1 - (w.tick - o.since) / secToTicks(COACH_DATA.showSec)) };
  }
  /** 조언 단추를 누름 = 그 방침 단추를 누른 것과 같다(명령 하나) · 리더가 짧게 받는다 */
  private takeAdvice(): void {
    const o = this.talk.offered; if (!o || this.phase !== 'battle') return;
    if (this.requestTactic(this.tacKeys.indexOf(o.key))) { this.coach?.accept(o.key); this.talk.drop(); if (this.hud instanceof ArenaHudClean) this.hud.advice(null); }
  }
  /** 조언 옆의 «✕»: 바로 거둔다(방침은 그대로) */
  private dismissAdvice(): void {
    if (!this.talk.offered || this.phase !== 'battle') return;
    this.talk.drop(); this.coach?.dismiss(this.session.world); if (this.hud instanceof ArenaHudClean) { this.hud.advice(null); this.hud.comment('', null); }
    this.kit.sound.play('select', 0.5, 0.8);
  }
  /** 방침을 바꾼 직후: 우리 기사 곁의 표시(화면만) */
  private orderFx(dt: number, events: readonly SimEvent[]): OrderMark[] {
    for (const e of events) if (e.type === 'teamTactic' && e.team === 0) this.order = { key: e.tactic, left: this.view.arena.clean.orderSec };
    if (this.order.left <= 0) return [];
    if (!this.session.paused) this.order.left -= dt;
    const w = this.session.world, icon = this.text.tactics[this.order.key]?.icon ?? 'go';
    return arenaKnights(w, 0, true).flatMap(u => { const at = this.kit.stage.project(u.x, u.z, w.rules.unitTypes[u.type].size[1] * 0.45); return at ? [{ at, kind: this.order.key, icon }] : []; });
  }
  /** 덜어낸 화면의 한 프레임: 해설 한 줄 · 알림 낱말 · 강조 · 말풍선이 넘지 않을 자리. */
  private cleanFrame(dt: number): void {
    const hud = this.hud; if (!(hud instanceof ArenaHudClean) || this.phase !== 'battle') return;
    const w = this.session.world, stage = this.kit.stage;
    const O = this.kit.overlays;
    // 해설이 바뀌면 그 뒤 1초는 말풍선을 미룬다(말풍선이 떠 있으면 해설이 기다린다) — 둘이 한 순간에 새로 뜨지 않는다
    const line = this.talk.feed(w, this.session.events, O.talking, this.coach?.thinking), sp = this.talk.speaker(w);
    if (hud.comment(line, sp && { name: sp.name, icon: this.text.types[sp.type]?.icon ?? 'sword', down: sp.down })) O.hold(w.tick + secToTicks(1));
    this.coachWork(w);
    const adv = this.adviceView(w); hud.advice(adv); if (adv) O.hold(w.tick + secToTicks(0.2));   // 단추가 떠 있는 동안 말풍선은 미룬다
    hud.orderMarks(this.orderFx(dt, this.session.events));
    for (const e of this.session.events) { const c = callOf(w, e, this.text); if (c) this.callWord(c.word, c.team, c.rank, w.tick); }
    hud.tick(w.tick);
    if (this.kit.overlays.quiet) this.kit.overlays.quiet.bottom = stage.height - this.view.arena.clean.phone.bottom;
    this.spot.left -= dt; const u = this.spot.left > 0 ? w.units[this.spot.id] : undefined;
    hud.spotlight(u && u.state !== 'dead' ? { id: this.cardIds.indexOf(u.id), at: this.kit.presenter.headAt(u.x, u.z, w.rules.unitTypes[u.type].size[1] + 0.5) } : null);
  }
  /** 시험·기록용: 마지막 진 판의 처방(돌려 본 세팅 수 · 글) — 이긴 판이면 null */
  lastAdvice: { tried: number; text: string } | null = null;
  private timer = new Timer();
  /** 싸움 화면 덜어내기(2026-11-26 — 기본 · 주소 ?hud=old = 옛 화면 · 옛 자동 시험은 옛 화면이 기본) · 해설 한 줄 · 카드를 눌러 강조 중인 기사 */
  readonly clean: boolean; private readonly talk: Commentary; private spot = { id: -1, left: 0 };
  /** 정보 창을 열기 전의 멈춤 상태(null = 창이 닫힘) · 창의 기사 · 방침 직후 표시 */
  private infoWas: boolean | null = null; private infoId = -1; private order = { key: '', left: 0 };

  constructor(viewHost: HTMLElement, uiHost: HTMLElement, params: URLSearchParams) {
    this.test = !!params.get('test');
    this.view = clone(DEFAULT_VIEW);
    applyViewParams(this.view, params);
    if (this.test && params.get('intro') !== '1') this.view.arena.intro.on = false;   // [전투] 다듬기 2차: 전투 앞의 틈은 자동 시험에선 끔(옛 시험의 틱 기대값 불변 — 시험 arena-feel 이 켜서 본다 · 주소 ?intro=1)
    const test = params.get('test') ?? '', hudParam = params.get('hud');
    this.clean = hudParam === 'new' || (hudParam !== 'old' && (!test || test === 'shot' || test.startsWith('phone-')));
    if (this.clean) { const V = this.view.arena, C = V.clean; V.safe = { ...V.safe, ...C.safe }; Object.assign(V.phone!, C.phone); V.intro.on = false; }
    this.base = clone(rulesJson) as unknown as Rules;
    // 시연 덮개(9단계 — 연계 = 호응 · 일반기): 기본 켬 · 주소 ?combo=0 = 덮개 없이(옛 판 — 같은 시드로 비교)
    // 명세 맞춤 덮개(2026-11-16 밤샘 — 세 인물 + 적 3 · 물러섬 15% · 임무 구역 · 상성 · 판단력 아낌 · 호응 동시): 기본 켬 · ?spec=0 = 옛 시연 판 ·
    //   자동 시험(?test=)은 옛 판이 기본(옛 브라우저 시험 기대값 불변) — ?spec=1 을 붙이면 명세 판
    const hp = params.get('home');
    this.text = ARENA_TEXT;
    this.home = hp === 'town' || (hp !== 'start' && !this.test && !params.has('skipTactics') && params.get('enemy') !== 'dungeon') ? 'town' : 'start';
    this.spec = params.get('combo') !== '0' && (params.get('spec') === '1' || (params.get('spec') !== '0' && !this.test));
    // 영지 흐름 + 명세 판(추측판 2단계): 맞이할 수 있는 기사(루디·엘리나)의 전투 종류·연계 짝을 덮개에 더한다 — 그 밖의 판은 그대로
    this.play = params.get('combo') === '0' ? undefined : this.spec ? (this.home === 'town' ? townPlay(ARENA_SPEC, TOWN_DATA) : ARENA_SPEC) : ARENA_PLAY;
    this.arena0 = this.spec ? overlayRules(arenaRulesFrom(this.base), this.play) : arenaRulesFrom(this.base);
    if (this.home === 'town' && this.spec) {
      const T = clone(ARENA_TEXT);
      for (const k of TOWN_DATA.knights) if (k.from && !T.types[k.key] && T.types[k.from]) { T.types[k.key] = { ...T.types[k.from], label: k.name, short: k.name, icon: k.icon, row: k.row }; if (T.skills[k.from]) T.skills[k.key] = { ...T.skills[k.from] }; }
      this.text = T;
    }
    // 기억된 편성(자동 시험 중엔 안 읽고 안 씀 — 기본 편성으로 같은 판) · 주소 ?seed= 가 있으면 그 시드
    this.formation = this.test ? defaultFormation(this.arena0) : this.load();
    if (this.formation.size === 4 && this.size4Note()) this.formation.size = 3;   // 2차: 명세 판엔 넷째 인물이 없다
    const s = params.has('seed') ? cleanSeed(params.get('seed')) : null; if (s !== null) this.formation.seed = s;
    this.rules = formationRules(this.base, this.formation, this.text, undefined, this.play);
    this.session = new Session(this.rules, this.formation.seed);
    this.kit = createScene(viewHost, uiHost, { halfW: this.rules.battle.halfW, halfD: this.rules.battle.halfD }, this.view, this.test);
    this.kit.presenter.arenaMode = true;
    // 필살기 예고 바닥 표식(점선 시계 · 바깥 고리 · 발밑 고리 — 아레나에만, 검토 반영 2026-11-02)
    this.kit.presenter.ultMarks = new UltMarks(this.kit.stage.scene);
    uiHost.classList.add('arena');
    // «글 안 읽고 하기» 점검(경험 대장 2-7): ?notext=1 = 화면 글자 모두 숨김(그림·색·선만 남김 — CSS #ui.notext)
    if (params.get('notext') === '1') uiHost.classList.add('notext');
    // 8단계(1초 층): 설명 문장·개발 메모(«껍데기»·«예시값»·범례 긴 글)는 기본 숨김 — ?debugtext=1 이면 보임(CSS #ui.debugtext)
    if (params.get('debugtext') === '1') uiHost.classList.add('debugtext');
    // 필살기 팀 색·아끼는 중 색 = 화면 값(DEFAULT_VIEW.arena.ultColor) → CSS 변수(검토 반영: CSS 에 따로 박혀 있어 화면 값만 바꾸면 카드 별·머리 위 점 색이 안 따라왔음) · 성향 꼬리표 모양
    const UC = this.view.arena.ultColor;
    uiHost.style.setProperty('--ult-ally', UC.ally); uiHost.style.setProperty('--ult-enemy', UC.enemy); uiHost.style.setProperty('--ult-hold', UC.hold);
    uiHost.classList.toggle('tags-outline', this.view.arena.heads.tagStyle === 'outline');
    // 말풍선·«!»·그로기 표는 머리 위 판(의도 그림·성향 꼬리표) 위로
    this.kit.overlays.liftPx = this.view.arena.heads.bubblePx;
    // 덜어낸 화면: 머리 위 표·선·기록 줄·판단 보기는 없다(말풍선만) — 보기 스위치를 쓰지 않는다
    this.show = this.clean ? { tags: false, lines: false, intent: false, words: false, speech: true, judge: false, actions: false, log: false } : this.test ? { ...this.view.arena.show } : this.loadShow();
    this.talk = new Commentary(this.text, this.view.arena.clean);
    // 조언 시험용 주소(사람 화면에는 없음): ?advice=0 끔 · ?advskill=0~100 리더의 조언 솜씨를 갈아 끼움
    this.coachOn = params.get('advice') !== '0'; const sk = Number(params.get('advskill') ?? NaN); this.coachSkill = Number.isFinite(sk) ? Math.max(0, Math.min(100, sk)) / 100 : null;
    this.read = new ArenaRead(this.kit, uiHost, this.view, this.text);
    // 게임 쥬스(10단계): 처음 값 = arenaJuice.json · 기억된 값(자동 시험 중엔 안 읽음) · 주소 ?juice=0 = 전부 끔. 표현 동기화가 넉백·번쩍을 물어 가게 넣고, 손맛 순간의 짧은 멈춤도 «히트 스톱» 줄을 따른다
    this.juiceOff = params.get('juice') === '0';
    this.juice = new ArenaJuice(this.kit, uiHost, this.juiceOff ? juiceAllOff(JUICE_DATA) : this.test ? juiceDefault(JUICE_DATA) : this.loadJuice(), this.text.juice.finisher);
    this.kit.presenter.fx = this.juice;
    if (this.clean) this.juice.zoom = () => null;   // 덜어낸 화면: 큰 순간의 당김을 끈다(당기면 기사가 위 체력 줄 밑으로 들어갔다)
    this.read.stopOk = () => this.juice.state.hitStop.on;
    if (this.clean) { const down = new Set(Object.values(this.text.speech).map(m => m.allyDown)); this.read.dropSay = line => down.has(line); }
    this.juice.extraLean = id => this.read.leanOf(id);   // [전투] 다듬기: 지금 의도(물러섬·달려듦)를 몸의 기울임으로
    this.read.orderNote = (k, title, sub, sec) => this.hud.orderNote(this.tacKeys.indexOf(k), this.text.tactics[k]?.icon ?? 'go', title, sub, sec);   // [전투] 다듬기: 방침을 누른 직후 «누구에게 어떤 효과인지» 한 줄
    this.read.bigOk = (t, why, x, z) => this.juice.bigMoment(t, why, x, z);   // [전투] 다듬기: 큰 순간(배너·멈춤·당김)은 한 판 1~3번 — 쥬스의 «큼» 몫을 같이 쓴다
    const U = this.text.ui;
    const hudActs = {
      tactic: (i: number) => this.requestTactic(i), speed: (v: number) => this.setSpeed(v), pause: () => this.togglePause(),
      mute: () => this.toggleMute(), debug: () => this.debug.toggle(), setup: () => this.toSetup(),
    };
    this.hud = this.clean ? new ArenaHudClean(uiHost, { ...hudActs, card: (i: number) => this.pickCard(i), closeInfo: () => this.closeInfo(), advice: () => this.takeAdvice(), adviceClose: () => this.dismissAdvice() }, ARENA_SPEEDS, U.hud, this.view.arena.quitConfirmSec)
      : new ArenaHud(uiHost, hudActs, ARENA_SPEEDS, U.hud, this.view.arena.quitConfirmSec);
    if (this.clean) {
      uiHost.classList.add('hud2'); this.uiRoot = uiHost; this.kit.presenter.markDim = this.view.arena.clean.markDim;
      this.kit.overlays.quiet = { top: 70, bottom: 0, finisher: t => this.callWord(this.text.call.finisher, 0, 3, t) };
    }
    this.ports = new ArenaPorts(uiHost, this.text.ports);
    this.hud.root.classList.add('ports');
    this.setup = new ArenaSetup(uiHost, {
      slot: (i, p) => this.editSlot(i, p), enemyMode: m => this.edit(f => { if ((ENEMY_MODES as readonly string[]).includes(m)) f.enemy = m as EnemyMode; }),
      seed: v => this.editSeed(v), reseed: () => this.edit(f => { f.seed = 1 + Math.floor(Math.random() * 99999); }),
      size: n => this.edit(f => { if (n === 4 && this.size4Note()) return; f.size = n; }), tactics: on => this.edit(f => { f.tactics = on; }), start: () => this.start(),
      view: k => this.toggleView(k), back: () => this.go('back'),
    }, U.setup, U.views.keyTip);
    this.result = new ArenaResult(uiHost, { again: () => this.start(), reseed: () => this.reseed(), setup: () => this.toSetup(), save: () => this.saveReplay(), home: () => this.go('home', this.wonNode() ? 1 : 0), loot: () => this.go('loot'), retry: () => this.go('retry'), retreat: () => this.go('retreat') }, U.result);
    this.tactics = initialTactics(TACTICS_DATA, this.allyTypes());
    this.tacticsUi = new ArenaTacticsScreen(uiHost, {
      pick: slot => this.editTactics(t => { if (t.placed.some(p => p.slot === slot)) t.sel = slot; }),
      place: (col, row) => this.editTactics(t => { moveKnight(TACTICS_DATA, t, col, row); }),
      cycle: dir => this.editTactics(t => { const p = t.placed.find(x => x.slot === t.sel); if (p) p.mission = cycleMission(TACTICS_DATA, p.col, p.mission, dir); }),
      focus: (axis, v) => this.editTactics(t => setFocus(TACTICS_DATA, t, axis, v), true),
      policy: k => this.editTactics(t => { if (TACTICS_DATA.policies.some(p => p.key === k)) t.policy = k; }),
      policyCycle: dir => this.editTactics(t => { t.policy = cyclePolicy(TACTICS_DATA, t.policy, dir); }),
      advanced: () => this.editTactics(t => { t.advOpen = !t.advOpen; }),
      back: () => this.go('back'),
    });
    this.townUi = new TownScreen(uiHost, { act: (name, arg) => this.townAct(name, arg) });
    this.pilot = new PilotDriver(this.kit.stage.scene, PILOT_FEEL); if (params.get('pcam') === '0') this.pilot.camOn = false;
    this.kit.presenter.camHook = (base, dt) => this.pilot.camHook(base, dt);
    this.ports.root.addEventListener('pointerdown', e => { if (!this.session.world.pilot) return; const el = (e.target as HTMLElement).closest('.ar-port'); if (!el) return; const i = [...this.ports.root.querySelectorAll('.ar-port')].indexOf(el); if (i >= 0) this.pilotSwap(i); });
    this.pilotSkill = params.get('pskill') === '1'; this.pilotPickOn = params.get('ppick') !== '0';
    this.pilotUi = new PilotPad(uiHost, { press: a => this.pilotPress(a, false), cam: () => { this.pilot.camOn = !this.pilot.camOn; this.kit.sound.play('select'); } }, PILOT_FEEL.text, this.pilotSkill);
    const pp = params.get('pilot'); this.pilotParam = pp !== null && /^[0-3]$/.test(pp) ? Number(pp) : -1;
    this.flowUi = new ArenaFlowScreen(uiHost, { act: (name, arg) => (name === 'pick' || name === 'wear' ? this.editRun(name, arg) : this.go(name as FlowAction, arg)) });
    this.debug = new DebugPanel(uiHost);
    this.chips = new ViewChips(this.hud.viewHost, 'battle', k => this.toggleView(k), U.views.keyTip);   // 이정표 4a: 전투 중 보기 스위치 = 팀 전술 단추 바로 위 가로 한 줄(옛 왼쪽 위 세로 줄 뺌)
    this.chips.show(false);
    // «손맛» 조절 창(10단계): 단추 = 보기 스위치 줄 오른쪽 끝 · 창 = 화면 오른쪽(적 카드 위) — 누르면 바로 적용·기억
    this.juicePanel = new JuicePanel(this.hud.viewHost, this.hud.root, this.text.juice, {
      toggle: k => this.editJuice(k, r => { r.on = !r.on; }),
      level: (k, lv) => this.editJuice(k, r => { if ((JUICE_LEVELS as readonly string[]).includes(lv)) r.level = lv as JuiceLevel; }),
      reset: () => { this.setJuice(juiceDefault(JUICE_DATA)); },
    }, JUICE_LEVELS);
    this.juicePanel.set(this.juiceRows(), this.juiceOff ? this.text.juice.allOff : ''); this.juicePanel.showButton(false);
    // 머리 위 판이 보기 단추 줄 밑에 오면 흐리게(기록 줄과 같이 — 검토 반영)
    this.read.fadeTargets = [this.chips];
    if (params.has('debug')) this.debug.toggle();
    this.stats = new ArenaStats(this.text);
    // 던전 상태 기억(8단계 이정표 5 ③ — 자동 시험 중엔 안 읽음 · 쓰기는 한다)
    this.dungeon = this.test ? newRun() : (this.loadRun() ?? newRun());
    this.flow = startFlow(TACTICS_DATA, params);
    if (this.home === 'town') { uiHost.classList.add('home-town'); this.town = this.test ? newTown(TOWN_DATA) : this.loadTown(); this.applyParty(); if (this.flow.phase === 'start' || hp === 'town') this.flow.phase = 'town'; }
    this.enter();
    // 첫 실행(⚑ 스위치 town.json firstRun.skipTown · 주소 ?first=0/1): 영지를 건너뛰고 첫 던전 칸의 싸움부터 — 영지는 돌아와서 처음 본다
    if (this.home === 'town' && this.phase === 'town' && firstRun(TOWN_DATA, this.town, params.get('first'), !!this.test)) { this.sortie('dungeon'); if ((this.phase as FlowPhase) === 'map') { this.go('node', 0); this.go('start'); } }
  }

  // ── 흐름 껍데기(6단계 2026-11-03 — 제제 원문 5건): 전이는 flowStep(순수), 여기선 화면만 바꾼다 ──
  /** 사람이 누른 것(첫 화면 단추 · 노드맵 칸 · 인카운트 단추 · 돌아가기 · 결과 «노드맵으로») → 다음 단계. 안 맞는 행동은 아무 일도 없다. */
  go(action: FlowAction, arg = -1): void {
    const prev = this.flow;
    // 노드 일방통행(9단계 — 제제 확정): 던전 노드맵에선 갈 수 있는 칸만 들어간다(지나온 칸·이긴 칸·아직 먼 칸은 눌러도 아무 일 없음 — 화면의 잠금 표시와 같은 판정)
    if (prev.phase === 'map' && prev.mode === 'dungeon' && action === 'node' && !canEnter(TACTICS_DATA, this.dungeon, arg)) return;
    let next = flowStep(TACTICS_DATA, prev, action, arg);
    if (this.home === 'town' && next.phase === 'start') next = { ...next, phase: 'town' };   // 영지 흐름: «처음으로» = 영지
    const changed = next.phase !== prev.phase || next.node !== prev.node || next.mode !== prev.mode;
    const before = this.dungeon;
    this.flow = next; this.dungeon = this.runStep(prev, next, action, arg);
    if (prev.phase === 'event' && next.phase === 'map') { const ev = this.eventOf(prev.node); if (ev) { this.town = addPending(this.town, 'dungeon', { bonus: ev[1] }); this.saveTown(); } }
    // 영지 흐름에서 물러나기(2단계 — 여러 판 돌림이 찾은 «벽»): 그 던전은 접는다 — 다음 출격은 새 판(다른 무리)이고 입던 장비·가방은 그대로
    if (this.home === 'town' && prev.phase === 'result' && action === 'retreat') this.dungeon = { ...newRun(), equip: this.dungeon.equip, bag: this.dungeon.bag };
    if (this.dungeon !== before) this.saveRun();
    if (changed || action === 'again') this.enter();
  }
  /** 던전 상태 기억(8단계 이정표 5 ③ — 제제 결정): 바뀔 때마다 브라우저에 · «처음으로»에서도 안 지움 · «던전»(새로 시작)이 덮어씀. */
  private saveRun(): void { try { localStorage.setItem(DUNGEON_STORE_KEY, JSON.stringify(this.dungeon)); } catch { /* 기억 못 해도 이번 화면에선 그대로 쓴다 */ } }
  private loadRun(): DungeonRun | null { try { const t = localStorage.getItem(DUNGEON_STORE_KEY); return t ? parseRun(TACTICS_DATA, JSON.parse(t)) : null; } catch { return null; } }
  /** 저장된(시작한) 던전이 있나 — 첫 화면 «던전 이어하기» 단추의 근거. */
  hasRun(): boolean { return this.dungeon.at >= 0 || this.dungeon.done.length > 0; }
  /** 던전 한 바퀴 상태 전이(7단계 — 순수 함수 arenaDungeon 로): «던전» = 새 바퀴 · 칸 누름 = 들어감(갈 수 있는 칸만 — 잠긴 칸은 화면이 못 누르게) · 전투 승리 «전리품 받기» = 칸 마침 + 전리품 · «노드맵으로»(이긴 뒤) = 칸 마침 · 장착 끝 = 남은 전리품 가방 · 유물 «얻는다» · 휴식·이벤트 «계속» = 칸 마침. */
  private runStep(prev: FlowState, next: FlowState, action: FlowAction, arg: number): DungeonRun {
    const D = TACTICS_DATA, DD = this.DD; let r = this.dungeon;
    if (prev.phase === 'start' && action === 'dungeon') return newRun();
    if (prev.phase === 'start' && action === 'resume') return r;   // 이어하기 = 들고 있던(기억된) 상태 그대로
    if (next.mode !== 'dungeon') return r;
    if (prev.phase === 'map' && action === 'node' && next.phase !== 'map') r = enterNode(D, r, arg);
    else if (prev.phase === 'result' && next.phase === 'loot') r = gainLoot(D, DD, r, this.home === 'town' ? this.town.runs : 0);
    else if (prev.phase === 'result' && next.phase === 'map' && arg === 1) r = clearNode(r);
    else if ((prev.phase === 'loot' || prev.phase === 'equip') && next.phase === 'map') r = stashLoot(r);
    else if (prev.phase === 'relic' && next.phase === 'map') r = takeRelic(DD, r);
    else if ((prev.phase === 'rest' || prev.phase === 'event') && next.phase === 'map') r = clearNode(r);
    return r;
  }
  /** 장착 화면의 누름(흐름 전이 아님): pick = 전리품 고르기 · wear = 고른 것을 기사(편성 칸)에게 입힘 → 화면 다시 그림. */
  private editRun(name: 'pick' | 'wear', arg: number): void {
    this.dungeon = name === 'pick' ? pickLoot(this.dungeon, arg) : wearOn(this.DD, this.dungeon, arg);
    if (this.phase === 'equip') this.flowUi.showEquip(this.equipModel());
  }
  /** 던전 전투에서 이겼나(연습 전투 «지지 않음» = 늘 이김 · 결과 창 «전리품 받기» 단추·칸 마침의 근거). */
  private wonNode(): boolean {
    if (this.flow.mode !== 'dungeon') return false;
    const node = TACTICS_DATA.flow.map.nodes[this.flow.node]; if (!node || !isBattleKind(node.kind)) return false;
    return node.kind === 'practice' || this.session.world.result?.outcome === 'win';
  }
  private equipModel() { const A0 = this.arena0, T = this.text; return equipModel(this.DD, this.dungeon, allyRoster(this.formation, A0, T).map(k => ({ name: k.name, icon: T.types[k.type]?.icon ?? 'sword' }))); }
  /** 지금 단계의 화면을 띄운다(전투·결과는 각자 함수 — start()·finish()). */
  private enter(): void {
    const p = this.flow.phase, DD = this.DD;
    if (p === 'town') this.enterTown();
    else if (p === 'start') { this.hideAll(); this.newSession(); this.flowUi.showStart(startModel(TACTICS_DATA, this.hasRun() ? this.text.ui.start.resume : '', this.text.ui.start.title, this.text.ui.start.sub)); }
    else if (p === 'map') { this.hideAll(); this.newSession(); const mm = dungeonMapModel(TACTICS_DATA, DD, this.dungeon), ended = runEnded(TACTICS_DATA, this.dungeon); this.flowUi.showMap(this.home === 'town' ? { ...mm, ended, stage: `${fillT(TOWN_DATA.ui.stage, { n: this.town.stage })} — ${mm.stage.split('—').pop()!.trim()}`, back: ended ? TOWN_DATA.ui.backHomeEnd : TOWN_DATA.ui.backHome } : mm); }
    else if (p === 'encounter') { this.hideAll(); this.newSession(); if (this.tactics.placed.length !== this.formation.size) this.tactics = initialTactics(TACTICS_DATA, this.allyTypes()); this.flowUi.showEncounter(encounterModel(TACTICS_DATA, this.flow, this.enemyList(), this.tactics, this.allyKnights(), this.encounterOver())); this.mountPick(); }
    else if (p === 'loot') { this.hideAll(); this.flowUi.showLoot(lootModel(DD, this.dungeon)); }
    else if (p === 'equip') { this.hideAll(); this.flowUi.showEquip(this.equipModel()); }
    else if (p === 'relic') { this.hideAll(); this.newSession(); this.flowUi.showRelic(relicModel(DD, this.dungeon)); }
    else if (p === 'rest' || p === 'event') { this.hideAll(); this.newSession(); const nm = noteModel(DD, p), ev = this.eventOf(); this.flowUi.showNote(p === 'event' && ev ? { ...nm, line: fillT(TOWN_DATA.ui.eventGain, { text: ev[0], n: ev[1] }) } : nm); }
    else if (p === 'tactics') this.toTactics();
    else if (p === 'setup') this.toSetup();
    else if (p === 'battle') this.start();
  }
  /** 영지 흐름의 인카운트에 덮을 것(추측판 2단계): 실제 적 명단의 칸 · 무리 이름 · «예상» = 지금 세팅으로 다른 시드 3판을 화면 없이 돌린 결과(세팅을 바꾸면 움직인다 — 정직한 값). 그 밖은 undefined(옛 그대로). */
  private encounterOver() {
    if (this.home !== 'town' || this.flow.mode === 'none') return undefined;
    const U = TOWN_DATA.ui, o = simOdds(this.rules, this.formation.seed), enc = this.encounter();
    const odds = { v: o.v, cls: o.cls, label: U.odds[o.cls], title: U.odds.label };
    if (!enc) return { odds };
    const A0 = this.arena0, tag = (k: ArenaKnight) => (this.rules.unitTypes[k.type]?.monster ? '' : A0.dispositions?.[k.disp]?.label ?? k.disp);
    return { odds, foes: foeCells(TACTICS_DATA, this.rules, enc.foes, tag), head: enc.tip ? `${enc.name} — ${enc.tip}` : enc.name };
  }
  /** 사건 칸에서 생긴 일(추측판 2단계 — 영지 흐름만 · 판 번호 + 칸 번호로 고름 · 늘 작은 덤 — 잃는 것 없음). */
  private eventOf(node = this.flow.node): [string, number] | null { const E = TOWN_DATA.ui.events; return this.home === 'town' && E.length ? E[mix(this.town.runs, node, 3) % E.length] : null; }
  private hideAll(): void { this.uiRoot?.classList.remove('ar-over'); this.juicePanel.showButton(false); this.hud.hide(); this.ports.hide(); this.result.hide(); this.setup.hide(); this.tacticsUi.hide(); this.flowUi.hide(); this.townUi.hide(); this.pilotUi.show(false); this.chips.show(false); }
  /** 편성의 적 명단(이름·종류·성향 이름 — 기사대전 «상대 보기» 자리표시). */
  private enemyList() {
    const A0 = this.arena0, T = this.text, f = this.formation;
    const dispLabel = (k: string) => A0.dispositions?.[k]?.label ?? k;
    return enemyRoster(f, A0, T).map(k => ({ name: k.name, type: k.type, dispLabel: dispLabel(k.disp) }));
  }

  // ── 영지(내정) — 추측판 2026-11-16: 순수 계산 = town.ts · 화면 = ui/townScreen.ts ──
  private loadTown(): TownState { try { const t = localStorage.getItem(TOWN_STORE_KEY); return parseTown(TOWN_DATA, t ? JSON.parse(t) : null); } catch { return newTown(TOWN_DATA); } }
  private saveTown(): void { if (this.test) return; try { localStorage.setItem(TOWN_STORE_KEY, JSON.stringify(this.town)); } catch { /* 기억 못 해도 이번 화면에선 그대로 쓴다 */ } }
  /** 지금 입고 있는 장비 수(기사단 가치에 들어간다). */
  private gearCount(): number { return Object.values(this.dungeon.equip).reduce((s, e) => s + Object.keys(e).length, 0); }
  /** 이어할 던전이 있나(시작했고 아직 스테이지를 못 끝냄). */
  private canResume(): boolean { return this.hasRun() && !runEnded(TACTICS_DATA, this.dungeon); }
  /** 영지로 들어옴: 다른 화면(대규모 판)에서 돌아온 결과를 받고 → 쌓인 출격이 있으면 귀환 정산(창 하나 · 한 번). */
  private enterTown(): void {
    this.hideAll(); this.newSession();
    if (!this.test) { try { const t = localStorage.getItem(TOWN_RETURN_KEY); if (t) { localStorage.removeItem(TOWN_RETURN_KEY); const o = JSON.parse(t) as { kind?: string; win?: boolean }; if (o && o.kind === 'field') this.town = addPending(this.town, 'field', { win: o.win === true, fought: true }); } } catch { /* 못 읽으면 정산 없이 */ } }
    const done = settle(TOWN_DATA, this.town, this.gearCount());
    if (done) { this.town = done.state; this.settleReport = done.report; this.saveTown(); }
    this.townUi.show(townModel(TOWN_DATA, this.town, this.canResume()));
    if (this.settleReport) { this.townUi.showSettle(this.settleReport); this.townSound('settle'); }
  }
  /** 영지의 누름 소리(town.json sounds — 있던 효과음의 크기·높낮이만 바꿔 쓴다 · 새 소리 없음). */
  private townSound(name: string): void { const s = TOWN_DATA.sounds[name]; if (s) this.kit.sound.play(s[0] as Parameters<typeof this.kit.sound.play>[0], s[1], s[2]); }
  /** 영지 화면의 누름: 기사 · 시설 · 한 번에 맡기기 · 모두 쉬기 · 조작 스위치 · 출격(고르기 창) · 출격 종류 · 정산 «영지로». */
  townAct(name: string, arg: string): void {
    if (this.phase !== 'town') return;
    const D = TOWN_DATA; let redraw = true;
    this.townSound(name);
    if (name === 'knight') this.town = pickKnight(D, this.town, arg);
    else if (name === 'building') this.town = assign(D, this.town, arg);
    else if (name === 'auto') this.town = autoAssign(D, this.town);
    else if (name === 'rest') this.town = restAll(D, this.town);
    else if (name === 'control') this.town = toggleControl(this.town);
    else if (name === 'party') { this.town = toggleParty(D, this.town, arg); this.applyParty(); }
    else if (name === 'recruit') this.town = recruit(D, this.town, arg);
    else if (name === 'settleOk') { this.settleReport = null; this.townUi.closeOver(); }
    else if (name === 'sortie') { this.townUi.showSortie(); redraw = false; }
    else if (name === 'go') { this.sortie(arg as SortieKind); return; }
    else return;
    this.saveTown();
    if (redraw) this.townUi.show(townModel(D, this.town, this.canResume()));
  }
  /** 출격 명단 → 편성(2단계): 영지에서 고른 세 기사를 편성 칸에(종류 = 기사 · 성향·줄 = 그 기사의 것) — 명세 판에서만(옛 판엔 인물이 없다). 종류가 바뀌면 팀 전술 자리도 처음으로. */
  private applyParty(): void {
    if (!this.spec) return;
    const D = TOWN_DATA, picks = this.town.party.map(key => D.knights.find(k => k.key === key)).filter((k): k is NonNullable<typeof k> => !!k && !!this.arena0.unitTypes[k.key]);
    if (picks.length !== 3) return;
    const before = this.allyTypes().join(',');
    picks.forEach((k, i) => { this.formation.ally[i] = { type: k.key, disp: k.disp, row: k.row }; }); this.formation.size = 3;
    if (this.allyTypes().join(',') !== before || this.tactics.placed.length !== 3) this.tactics = initialTactics(TACTICS_DATA, this.allyTypes());
    this.save();
  }
  /** 출격: 던전(이어할 것이 있으면 이어서 · 없으면 새 바퀴 — 입던 장비·가방은 그대로) · 기사대전 · 전장(대규모 판 — 주소가 달라 페이지를 새로 연다 · 결과는 TOWN_RETURN_KEY 로 돌아온다). */
  sortie(kind: SortieKind): void {
    if (this.phase !== 'town') return;
    this.townUi.closeOver();
    if (kind === 'field') { this.saveTown(); if (!this.test) location.href = `${location.pathname}?mode=musou&from=town`; return; }
    const resume = kind === 'dungeon' && this.canResume(), old = this.dungeon;
    this.flow = { ...this.flow, phase: 'start' };
    this.go(kind === 'duel' ? 'duel' : resume ? 'resume' : 'dungeon');
    if (kind === 'dungeon' && !resume) { this.town = { ...this.town, runs: this.town.runs + 1 }; this.saveTown(); this.dungeon = { ...this.dungeon, equip: old.equip, bag: old.bag }; this.saveRun(); if ((this.phase as FlowPhase) === 'map') this.enter(); }
  }

  // ── 팀 전술 껍데기(5단계 2026-11-03 회의용 — 화면만, 시뮬 변경 0) ──
  private allyTypes(): string[] { return this.formation.ally.slice(0, this.formation.size).map(p => p.type); }
  /** 팀 전술 화면으로(더블클릭판 첫 화면): 기사 수가 바뀌었으면 자리를 다시 놓는다. */
  toTactics(): void {
    this.flow.phase = 'tactics'; this.hideAll();
    if (this.tactics.placed.length !== this.formation.size) this.tactics = initialTactics(TACTICS_DATA, this.allyTypes());
    this.newSession(); this.tacticsUi.show(this.tacticsModel());
  }
  /** 팀 전술 상태 고치기 → 화면 다시 그림. pulse = 포커스를 바꾼 직후(화살표·마크·옅은 칸이 0.3초 커졌다 돌아옴 — 제제 «내가 변경한 값으로 달라지는구나»). */
  private editTactics(fn: (t: TacticsState) => void, pulse = false): void { fn(this.tactics); if (this.phase === 'tactics') this.tacticsUi.show(this.tacticsModel(), pulse); }
  /** 팀 전술 화면에 보일 것: 편성의 아군 명단(이름·성향 이름). 적 배치는 인카운트 화면(6단계 — 제제 «배치 화면에서 적 정보는 빼주세요»). */
  /** 아군 명단(이름·종류·성향 이름·그림 — 팀 전술 화면·인카운트 아군 4열). */
  private allyKnights() {
    const A0 = this.arena0, T = this.text, f = this.formation;
    const dispLabel = (k: string) => A0.dispositions?.[k]?.label ?? k;
    return allyRoster(f, A0, T).map(k => ({ name: k.name, type: k.type, disp: k.disp, dispLabel: dispLabel(k.disp), icon: T.types[k.type]?.icon ?? 'sword' }));
  }
  tacticsModel(): TacticsModel {
    const knights = this.allyKnights();
    // 적 격자(이정표 4b): 인카운트와 같은 적 자리 — 던전이면 잡몹·보스, 그 밖(기사대전·옛 흐름)은 편성의 적 기사
    const enc = this.encounter(), A0 = this.arena0;
    const foes = enc ? foeCells(TACTICS_DATA, addFoeTypes(clone(this.rules)), enc.foes, k => (this.rules.unitTypes[k.type]?.monster ? '' : A0.dispositions?.[k.disp]?.label ?? k.disp)) : encounterCells(TACTICS_DATA, this.flow.mode === 'dungeon' ? this.flow : { ...this.flow, mode: 'duel' }, this.enemyList());
    return tacticsModel(TACTICS_DATA, this.tactics, knights, foes);
  }

  // ── 편성 ──
  /** 2차(명세 판): 기본 명단에 넷째 인물이 없으면 «4 대 4»를 못 고른다(인물을 지어내지 않음 ⚑) — 까닭 한 줄, 고를 수 있으면 빈 글. */
  private size4Note(): string { return this.spec && this.arena0.arena!.teams[0].length < 4 ? this.text.ui.setup.size4None ?? '' : ''; }
  /** 편성 기억 열쇠 — 명세 판은 따로(옛 판의 «검·창·마법» 기억이 세 인물 편성을 덮지 않게). */
  private formKey(): string { return this.spec ? `${FORMATION_STORE_KEY}-spec` : FORMATION_STORE_KEY; }
  private load(): Formation {
    let raw: unknown = null;
    try { const t = localStorage.getItem(this.formKey()); raw = t ? JSON.parse(t) : null; } catch { raw = null; }
    return parseFormation(raw, this.arena0, this.text);
  }
  private save(): void {
    if (this.test) return;
    try { localStorage.setItem(this.formKey(), JSON.stringify(this.formation)); } catch { /* 저장 못 해도(사생활 모드 등) 편성은 이번 화면에서 그대로 쓴다 */ }
  }
  private loadShow(): ArenaShow {
    let raw: unknown = null;
    try { const t = localStorage.getItem(VIEW_STORE_KEY); raw = t ? JSON.parse(t) : null; } catch { raw = null; }
    return parseShow(raw, this.view.arena.show);
  }
  private loadJuice(): JuiceState {
    let raw: unknown = null;
    try { const t = localStorage.getItem(JUICE_STORE_KEY); raw = t ? JSON.parse(t) : null; } catch { raw = null; }
    return parseJuice(raw, JUICE_DATA);
  }
  /** 쥬스 값 고치기(조절 창): 고치고 → 기억(주소 ?juice=0 이면 기억 안 함) → 창 다시 그림. 바꾼 값은 다음 적중부터 바로 쓰인다(화면 값). */
  setJuice(next: JuiceState): void {
    this.juice.setState(next);
    if (!this.juiceOff) { try { localStorage.setItem(JUICE_STORE_KEY, JSON.stringify(next)); } catch { /* 기억 못 해도 이번 화면에선 그대로 쓴다 */ } }
    this.juicePanel.set(this.juiceRows(), this.juiceOff ? this.text.juice.allOff : '');
  }
  /** 조절 창의 한 줄 고치기(켬/끔 · 세기) — 모르는 이름은 무시. */
  private editJuice(key: string, fn: (r: { on: boolean; level: JuiceLevel }) => void): void {
    if (!(JUICE_KEYS as readonly string[]).includes(key)) return;
    const next = clone(this.juice.state); fn(next[key as JuiceKey]); this.setJuice(next);
  }
  /** 조절 창에 보일 7줄(설정 파일 차례 · 이름·그림·풀이 = 문구 표). */
  juiceRows(): JuiceRowView[] {
    const T = this.text.juice.rows, S = this.juice.state;
    return JUICE_DATA.order.map(k => ({ key: k, name: T[k]?.name ?? k, icon: T[k]?.icon ?? 'burst', desc: T[k]?.desc ?? '', on: S[k].on, level: S[k].level }));
  }
  /** 보기 스위치 하나 켜기·끄기(편성 창 «보기» · 전투 중 단추 · 키) → 기억 → 단추 다시 그림. */
  toggleView(k: string): void {
    if (this.clean || !(VIEW_KEYS as readonly string[]).includes(k)) return;
    const key = k as ViewKey; this.show[key] = !this.show[key];
    if (!this.test) { try { localStorage.setItem(VIEW_STORE_KEY, JSON.stringify(this.show)); } catch { /* 기억 못 해도 이번 화면에선 그대로 쓴다 */ } }
    this.chips.set(this.viewChips());
    if (this.phase === 'setup') this.setup.show(this.setupModel());
  }
  /** 보기 단추 목록(문구 표 views 차례). */
  viewChips(): ViewChip[] { return VIEW_KEYS.map(k => ({ key: k, label: this.text.views[k].label, hotkey: this.text.views[k].key, icon: this.text.views[k].icon, desc: this.text.views[k].desc, on: this.show[k] })); }

  /** 편성 고치기(편성 창): 고치고 → 기억 → 미리보기(시작 자리) 새로 → 창 다시 그림. */
  edit(fn: (f: Formation) => void): void {
    fn(this.formation); this.save();
    if (this.phase === 'setup') { this.newSession(); this.setup.show(this.setupModel()); }
  }
  /** 시드 칸(편성 창): 값만 넣고 창은 적 칸·시드만 고친다(검토 반영 2026-11-02 — 창을 통째로 다시 그리면 그 사이 누른 «전투 시작» 클릭이 먹히지 않았음). */
  editSeed(v: string): void {
    const n = cleanSeed(v); if (n === null || n === this.formation.seed) { if (this.phase === 'setup') this.setup.refresh(this.setupModel()); return; }
    this.formation.seed = n; this.save();
    if (this.phase === 'setup') { this.newSession(); this.setup.refresh(this.setupModel()); }
  }
  private editSlot(i: number, p: Partial<SlotPick>): void {
    this.edit(f => {
      const s = f.ally[i]; if (!s) return;
      if (p.type && knightTypes(this.arena0, this.text).includes(p.type)) { s.type = p.type; s.row = this.text.types[p.type].row; }
      if (p.disp && dispositionKeysOf(this.arena0).includes(p.disp)) s.disp = p.disp;
      if (p.row) s.row = p.row;
    });
  }
  /** 편성 창에 보일 것(UI 는 규칙을 모른다 — 이름·글·색만). */
  setupModel(): SetupModel {
    const T = this.text, A0 = this.arena0, f = this.formation;
    const baseHp = (A0.arena?.retreat.baseHp ?? 0) > 0;
    const dispOf = (k: string) => ({ label: A0.dispositions?.[k]?.label ?? k, tag: T.dispositions[k]?.tag ?? k, color: T.dispositions[k]?.color ?? '#888', desc: T.dispositions[k]?.desc ?? '', dispIcon: T.dispositions[k]?.icon ?? 'go' });
    const roster = allyRoster(f, A0, T);
    // 던전 흐름(8단계 이정표 5 ② — 🔵 제제 채택): 적 칸 = 그 노드의 몬스터(인카운트와 같은 그림 · 꼬리표 없음) · 적 방식 칩 숨김
    const mons = this.dungeonEnemies();
    const enemy = mons
      ? mons.map(k => { const mon = A0.unitTypes[k.type]?.monster ?? ''; return { name: k.name, icon: T.monsters[mon]?.icon ?? 'blob', dispLabel: '', tag: '', color: '#888', dispIcon: '', row: k.row }; })
      : enemyRoster(f, A0, T).map(k => ({ name: k.name, icon: T.types[k.type]?.icon ?? 'sword', dispLabel: dispOf(k.disp).label, tag: dispOf(k.disp).tag, color: dispOf(k.disp).color, dispIcon: dispOf(k.disp).dispIcon, row: k.row }));
    return {
      types: knightTypes(A0, T).map(k => ({ key: k, label: T.types[k].label, icon: T.types[k].icon })),
      disps: dispositionKeysOf(A0).map(k => ({ key: k, ...dispOf(k) })),
      rows: T.rows,
      enemyModes: ENEMY_MODES.map(k => ({ key: k, label: T.enemyModes[k] })),
      ally: f.ally.slice(0, f.size).map((p, i) => ({
        type: p.type, disp: p.disp, row: p.row, name: roster[i].name, icon: T.types[p.type].icon,
        ...(({ tag, color, desc, dispIcon }) => ({ tag, color, desc, dispIcon }))(dispOf(p.disp)),
        cautions: T.cautions.filter(c => c.disp === p.disp && (!c.types || c.types.includes(p.type)) && !(c.unlessBaseHp && baseHp)).map(c => c.text),
      })),
      enemy, enemyLocked: !!mons,
      enemyMode: f.enemy, seed: f.seed, size: f.size, tactics: f.tactics, views: this.viewChips(), size4Note: this.size4Note(),
      back: this.flow.mode !== 'none' && this.flow.back === 'encounter' ? TACTICS_DATA.flow.encounter.setupBack : '',
    };
  }

  // ── 판 ──
  /** 던전 흐름의 적 명단(7단계 2026-11-03 — 제제 «던전은 몬스터를 만들어서 배치»): 던전 흐름의 전투 칸(연습·전투·정예·보스)에서만 잡몹(+보스) · 그 밖(기사대전·옛 흐름·휴식 칸)은 undefined = 편성의 적 그대로(아레나 골든 불변). */
  dungeonEnemies(): ArenaKnight[] | undefined {
    if (this.flow.mode !== 'dungeon') return undefined;
    const node = TACTICS_DATA.flow.map.nodes[this.flow.node]; if (!node) return undefined;
    if (node.kind !== 'practice' && node.kind !== 'battle' && node.kind !== 'elite' && node.kind !== 'boss') return undefined;
    const enc = this.encounter(); if (enc) return enc.foes;   // 추측판 2단계: 영지 흐름 = 판마다 다른 무리
    const list = dungeonEnemies(this.arena0, node.kind === 'boss'); return list.length ? list : undefined;
  }
  /** 이 칸의 무리(추측판 2단계 — 영지 흐름의 던전 전투 칸에서만 · 판 번호 + 칸 번호 + 스테이지로 고름 · 그 밖은 null = 옛 몬스터 명단). */
  encounter(): Encounter | null {
    if (this.home !== 'town' || this.flow.mode !== 'dungeon') return null;
    const node = TACTICS_DATA.flow.map.nodes[this.flow.node]; if (!node || !isBattleKind(node.kind)) return null;
    return encounterFor(node.kind, this.town.runs, this.flow.node, this.town.stage);
  }
  /** 지금 편성으로 규칙 짓기(조작 스위치는 빼고) — placed·policy 를 바꿔 넣으면 «그 세팅이었다면»의 규칙([전투] 다듬기 2차: 진 판의 처방을 실제로 돌려 볼 때 쓴다). */
  private buildRules(placed: TacticsState['placed'] = this.tactics.placed, policy: string = this.tactics.policy): Rules {
    const rules = formationRules(this.base, this.formation, this.text, this.dungeonEnemies(), this.play, this.spec ? placed : undefined);
    if (this.home === 'town') {   // 새 몬스터 종류(사본) · 팀 전술 화면에서 고른 방침 = 시작 방침(세팅이 전투에 들어간다)
      addFoeTypes(rules); const TT = rules.arena?.tactics; if (TT?.enabled && TT.defs[policy]) TT.start = policy;
      // 장비의 실제 효과(2단계 — 작게): 내 기사의 종류(인물마다 하나 — 적은 다른 종류를 쓴다)에 공격·체력 비율을 더한다
      rules.arena?.teams[0].forEach((k, slot) => { const g = gearBonus(this.DD, this.dungeon, slot), ut = rules.unitTypes[k.type]; if (ut && (g.atk || g.hp)) rules.unitTypes[k.type] = { ...ut, atk: ut.atk * (1 + g.atk), hp: Math.round(ut.hp * (1 + g.hp)) }; });
    }
    return rules;
  }
  /** 지금 편성·시드로 새 세계(틱 0 — 시작 자리). 던전 흐름이면 적 = 몬스터. */
  private newSession(): void {
    // 영지 흐름의 던전 칸: 싸움의 씨앗 = 판 번호 + 칸 번호(판마다 다른 싸움 · 같은 판 번호면 같은 싸움)
    if (this.encounter()) this.formation.seed = 1 + mix(this.town.runs, this.flow.node, 7) % 99991;
    this.rules = this.buildRules();
    const ps = this.pilotSlot(); if (ps >= 0 && this.rules.arena) { this.rules.arena.pilot = { ...clone(pilotJson) as unknown as NonNullable<NonNullable<Rules['arena']>['pilot']>, slot: ps }; if (this.pilotSkill) this.rules.arena.pilot.skillByHand = true; }
    this.session = new Session(this.rules, this.formation.seed);
    this.session.speed = this.speed; this.session.loop.maxTicksPerFrame = maxTicksFor(this.speed);
    this.kit.presenter.reset(); this.stats.begin(this.session.world); this.juice.begin(this.session.world);
  }
  /** 전투 앞 화면에 «직접 움직일 기사» 단추를 얹는다(조작 다듬기 — 스위치 ?ppick=0 · 주소 ?pilot= 로 정해 둔 판에서는 숨김). */
  private mountPick(): void {
    if (!this.pilotPickOn || this.pilotParam >= 0) return;
    const ks = this.allyKnights(), cellOf = ks.map((_, slot) => { const p = this.tactics.placed.find(x => x.slot === slot); return p ? `${p.col}:${p.row}` : ''; });
    mountPilotPick(this.flowUi.root, { cur: this.pilotSlot(), names: ks.map(k => k.name), cellOf, labels: PILOT_FEEL.text }, slot => this.setPilotSlot(slot));
  }
  /** 조작할 기사 차례(−1 = 조작 없음): 주소 ?pilot= 가 먼저 · 영지 흐름이면 영지의 «조작» 스위치. */
  private pilotSlot(): number { return this.pilotParam >= 0 ? this.pilotParam : this.home === 'town' ? (this.town.control ? this.town.pilot : -1) : this.pilotLocal; }
  /** 전투 앞 화면에서 고름(조작 다듬기 — 스위치): 영지 흐름이면 영지의 «조작» 값과 같은 곳에 적는다(영지 단추와 늘 같은 값). */
  private setPilotSlot(slot: number): void {
    if (this.home === 'town') { this.town = { ...this.town, control: slot >= 0, pilot: Math.max(0, slot) }; this.saveTown(); } else this.pilotLocal = slot;
    this.kit.sound.play('select'); this.newSession();
  }
  /** 대시·방어·액티브를 누름(단추·키): 큐에 넣고(틱에서 소비) 그 자리에서 도형·단추가 반응한다. */
  private pilotPress(a: PadAct, key: boolean): 'now' | 'buffer' | 'no' {
    if (this.phase !== 'battle' || this.session.paused) return 'no';
    const ans = this.session.pilotPress(a);
    if (ans !== 'no') { this.pilot.pressed(); this.kit.sound.play('select', 0.6, a === 'dash' ? 1.25 : a === 'guard' ? 0.85 : 1); }
    if (key) this.pilotUi.hit(a, ans);
    return ans;
  }
  /** 전투 중 기사 바꾸기(스위치): 왼쪽 초상을 누르거나 Z·X·C. */
  private pilotSwap(slot: number): void { if (this.phase === 'battle' && this.session.pilotSwap(slot)) { this.pilot.pressed(); this.kit.sound.play('select', 0.7, 1.4); } }
  /** 전투 시작(편성 창 «전투 시작» · 결과 창 «같은 편성 다시»). */
  start(): void {
    this.newSession();
    this.flow.phase = 'battle'; this.setup.hide(); this.result.hide(); this.tacticsUi.hide(); this.flowUi.hide(); this.townUi.hide();
    const w = this.session.world, T = this.text, A = w.rules.arena!;
    const ks = arenaKnights(w);
    this.cardIds = ks.map(u => u.id);
    const cards: HudCard[] = ks.map(u => {
      const d = dispositionName(w.rules, u.disp), mon = w.rules.unitTypes[u.type].monster;
      if (mon) return { id: u.id, team: u.team, name: knightName(w, u), icon: T.monsters[mon]?.icon ?? 'sword', tag: '', color: '#888', tagIcon: '', dispLabel: '' };   // 던전 몬스터(7단계): 성향 꼬리표 없음
      return { id: u.id, team: u.team, name: knightName(w, u), icon: T.types[u.type]?.icon ?? 'sword', tag: T.dispositions[d]?.tag ?? d, color: T.dispositions[d]?.color ?? '#888', tagIcon: T.dispositions[d]?.icon ?? 'go', dispLabel: w.rules.dispositions?.[d]?.label ?? d };
    });
    this.tacKeys = A.tactics?.enabled ? tacticKeys(A) : [];
    const tactics: HudTactic[] | null = this.formation.tactics && A.tactics?.enabled ? this.tacKeys.map((k, i) => ({ key: k, label: A.tactics!.defs[k].label, desc: T.tactics[k]?.desc ?? '', line: T.tactics[k]?.line, hotkey: String(i + 1), icon: T.tactics[k]?.icon ?? 'go' })) : null;
    this.hud.setCards(cards, tactics); this.hud.update(this.hudFrame()); this.hud.show();
    // 왼쪽 세로 포트레이트(내 기사만 — 아래 띠의 아군 카드는 이쪽으로 옮김)
    const SK = w.rules.deputy.skills, mine = ks.filter(u => u.team === 0);
    this.portIds = mine.map(u => u.id);
    this.ports.setKnights(mine.map((u): PortCard => {
      const d = dispositionName(w.rules, u.disp), ut = w.rules.unitTypes[u.type], ult = SK.find(k => k.id === ut.enemyUlt);
      return { id: u.id, name: knightName(w, u), icon: T.types[u.type]?.icon ?? 'sword', tag: T.dispositions[d]?.tag ?? d, color: T.dispositions[d]?.color ?? '#888', tagIcon: T.dispositions[d]?.icon ?? 'go', dispLabel: w.rules.dispositions?.[d]?.label ?? d,
        skillIcon: T.skills[u.type]?.icon ?? 'sword', skillName: T.skills[u.type]?.name ?? T.ports.noSkill, ultIcon: 'star', ultName: ult?.name ?? T.ports.noUlt };
    }));
    this.ports.update(portStates(w, this.portIds, T), portLinks(w, this.portIds)); if (!this.clean) this.ports.show();
    this.pilotUi.show(!!w.pilot); this.pilot.reset(); this.pilotShown = -2; this.ports.root.classList.toggle('pilot-swap', !!w.pilot && !!w.rules.arena?.pilot?.swap?.enabled);
    this.read.begin(w); this.chips.set(this.viewChips()); this.chips.show(!this.clean); this.juicePanel.showButton(!this.clean);
    this.talk.begin(w); this.coach = this.coachOn && !w.pilot ? new Coach(this.coachSkill ?? skillOf(this.talk.speaker(w)?.type ?? ''), COACH_DATA, this.text) : null; this.coach?.begin(); this.coachCost = { frames: 0, totalMs: 0, maxMs: 0 }; if (this.hud instanceof ArenaHudClean) this.hud.hint(); this.spot = { id: -1, left: 0 }; this.infoWas = null; this.order = { key: '', left: 0 }; this.uiRoot?.classList.remove('ar-over'); this.cleanFrame(0);
  }
  /** 다른 시드로(결과 창): 시드 +1 → 바로 시작(적이 «무작위»면 적도 바뀐다). */
  reseed(): void { this.formation.seed = this.formation.seed >= 2147483647 ? 1 : this.formation.seed + 1; this.save(); this.start(); }
  /** 편성 창으로(결과 창 «편성 바꾸기» · 전투 중 «편성»): 판을 버리고 시작 자리 미리보기. */
  toSetup(): void {
    this.flow.phase = 'setup'; this.hideAll();
    this.newSession(); this.setup.show(this.setupModel());
  }
  private finish(): void {
    this.flow.phase = 'result';
    const w = this.session.world, T = this.text;
    // 영지 흐름: 이 싸움을 쌓아 둔다(정산은 영지로 돌아와서 한 번) — 던전 = 이긴 칸·보스·새 장비 수 · 기사대전 = 이겼나
    if (this.home === 'town' && this.flow.mode !== 'none') {
      const dg = this.flow.mode === 'dungeon', won = dg ? this.wonNode() : w.result?.outcome === 'win', node = TACTICS_DATA.flow.map.nodes[this.flow.node];
      this.town = addPending(this.town, dg ? 'dungeon' : 'duel', { win: won, boss: dg && won && node?.kind === 'boss', items: dg && won ? rollLoot(TACTICS_DATA, this.DD, this.flow.node, this.town.runs).length : 0, fought: true,
        notes: Object.fromEntries(this.stats.table(w).filter(r => r.team === 0).map(r => [r.type, { kills: r.kills, mvp: r.mvp }])) });
      this.saveTown();
    }
    const size: [number, number] = [arenaKnights(w, 0).length, arenaKnights(w, 1).length];
    const head = arenaHeadline(w.result!, size, T), rows = this.stats.table(w);
    const toRow = (k: KnightRow): ResultRow => ({
      name: k.name, dispLabel: k.dispLabel, tag: T.dispositions[k.disp]?.tag ?? k.disp, color: T.dispositions[k.disp]?.color ?? '#888', tagIcon: T.dispositions[k.disp]?.icon ?? 'go', typeIcon: (w.rules.unitTypes[k.type].monster ? T.monsters[w.rules.unitTypes[k.type].monster!]?.icon : T.types[k.type]?.icon) ?? 'sword', dead: k.deaths > 0, mvp: k.mvp,
      kills: k.kills, deaths: k.deaths, assists: k.assists, dmgDealt: k.dmgDealt, dmgTaken: k.dmgTaken, groggy: k.groggyCaused,
      ultCasts: k.ultCasts, ultHits: k.ultHits, ultBroken: k.ultBroken, ultNone: !w.rules.unitTypes[k.type].enemyUlt, breaks: k.breaks, aliveSec: k.aliveSec, score: k.score,
    });
    const Wt = T.mvp.weights;
    this.read.finish(); this.chips.show(false); this.ports.hide(); this.pilotUi.show(false); this.juicePanel.showButton(false);
    // 덜어낸 화면: 결과 창이 뜰 때 전투용 요소를 하나도 남기지 않는다
    if (this.clean) { this.hud.hide(); this.kit.overlays.clear(); this.uiRoot?.classList.add('ar-over'); }
    const M = this.read.moments, why = arenaWhy({ outcome: head.outcome, rows, firstKill: M.firstKill, moments: M.list, retreatAt: M.retreatAt, deaths: M.deaths }, T);
    // 결정적 장면: 연계 장면이 맨 위(9단계 — 제제 «결정적 장면에 연계 장면이 맨 위») → 손맛 순간 · 모두 6줄까지
    const CB = this.read.combo, CT = T.combo;
    const comboScenes = CB.scenes.map(x => ({ time: clockText(ticksToSec(x.t)), icon: CT.special[x.special]?.icon ?? CT.generic.icon, team: w.units[x.a].team as number, text: CB.sceneText(x), title: CB.comboName(x.special), combo: true }));
    const momentScenes = M.list.filter(x => x.ok).map(x => ({ time: clockText(ticksToSec(x.t)), icon: T.moments[x.kind].icon, team: x.team as number, text: this.read.log.momentText(x), title: T.moments[x.kind].title, combo: false }));
    const scenes = scenesComboFirst(comboScenes, momentScenes, 6);
    const ours = head.outcome === 'lose' && T.why.loseView === 'ours', sceneIcon = why.scene ? (why.scene.kind === 'ultMulti' ? T.moments.sweep.icon : why.scene.kind === 'break' ? T.moments.break.icon : why.scene.kind === 'protect' ? T.moments.save.icon : T.logIcon.retreat) : 'intent';
    const R = T.ui.result;
    // [전투] 다듬기: 결과 창 맨 위 이야기 — 이번 판의 장면 1~2줄 + (진 판에만) 다음에 바꿔 볼 한 가지(순수 arenaStory.ts)
    const TD = w.rules.arena?.tactics, ST = T.story, sIn: StoryIn = {
      outcome: head.outcome, combos: comboScenes, moments: momentScenes, rows,
      decisive: why.scene ? { time: clockText(ticksToSec(why.scene.t)), icon: sceneIcon, team: why.scene.team, text: why.scene.text } : null,
      fallback: { time: '', icon: T.logIcon.kill, team: why.lineTeams[0] ?? 0, text: why.lines[0] ?? '' },
      ranged: new Set(rows.filter(r => { const ut = w.rules.unitTypes[r.type]; return !!(ut.projectile || ut.caster); }).map(r => r.id)),
      timeUp: !!head.hp, tactic: TD?.enabled ? (tacticKeys(w.rules.arena!)[w.arenaTactic[0]] ?? TD.start) : '', tacticLabel: TD?.enabled && this.formation.tactics ? Object.fromEntries(Object.entries(TD.defs).map(([k, d]) => [k, d.label])) : {},
    }, cause = nextTip(sIn, ST);
    // 진 판의 처방은 말로 짐작하지 않는다(2차 — 검수 반영): 다른 방침 · 기사 한 명을 한 줄 뒤/앞으로 옮긴 세팅을 화면 없이 다른 시드 5판씩 돌려 보고, 승 수가 오른 것 하나만 권한다
    let tipOf = cause;
    if (cause) {
      const cur = sIn.tactic, baseR = clone(w.rules); if (baseR.arena) { delete baseR.arena.pilot; if (baseR.arena.tactics?.enabled && cur) baseR.arena.tactics.start = cur; }
      const cands: AdviceCand[] = policyCands(baseR, sIn.tacticLabel);
      if (this.spec) for (const pl of this.tactics.placed) for (const dir of [-1, 1] as const) {
        const st = clone(this.tactics); st.sel = pl.slot;
        if (!moveKnight(TACTICS_DATA, st, pl.col + dir, pl.row)) continue;
        const r = this.buildRules(st.placed, cur || this.tactics.policy); if (r.arena?.tactics?.enabled && cur) r.arena.tactics.start = cur;
        cands.push({ key: `${dir < 0 ? 'back' : 'forward'}:${pl.slot}`, kind: dir < 0 ? 'back' : 'forward', label: w.rules.arena?.teams[0]?.[pl.slot]?.name ?? '', rules: r });
      }
      tipOf = tipLine(cause, adviseBySim(baseR, cands, this.formation.seed).advice, cands.length, ST);
      this.lastAdvice = { tried: cands.length, text: tipOf.text };
    } else this.lastAdvice = null;
    const m: ResultModel = {
      story: { title: ST.title, lines: storyScenes(sIn), tip: tipOf ? { title: ST.tipTitle, icon: tipOf.icon, text: tipOf.text } : null },
      outcome: head.outcome, title: head.title, sub: head.sub, seed: this.formation.seed, assistSec: T.mvp.assistSec, icon: head.icon, hp: head.hp,
      teams: [{ team: 0, label: R.allyTeam, rows: rows.filter(r => r.team === 0).map(toRow) }, { team: 1, label: R.enemyTeam, rows: rows.filter(r => r.team === 1).map(toRow) }],
      why: { title: why.title, lines: why.lines.map((text, i) => ({ text, team: why.lineTeams[i] ?? 0, icon: i === 0 ? T.logIcon.kill : i === 1 ? (ours ? T.result.icon.lose : 'burst') : sceneIcon })), pending: T.why.pending },
      scenes: { title: T.why.scenesTitle, list: scenes },
      combo: w.rules.arena?.combo?.enabled ? { text: fillText(CT.count, { n: CB.count }), tip: CT.countTip, n: CB.count } : null,
      mvpNote: fillText(R.mvpNote, { dmg: Wt.dmg, kill: Wt.kill, assist: Wt.assist, break: Wt.break, survive: Wt.survive }),
      // [전투] 다듬기: 진 판의 큰 칸 = 우리 쪽에서 가장 빛난 기사(적이 MVP 인 것은 표에 그대로 — 져도 «누가 잘 싸웠나»는 우리 이야기)
      mvp: (() => { const mine = rows.filter(r => r.team === 0), ours = head.outcome === 'lose' && mine.length ? mine.reduce((a, b) => (b.score > a.score ? b : a)) : null, k = ours ?? rows.find(r => r.mvp); if (!k) return null; const r = toRow(k); return { badge: ours && !ours.mvp ? ST.bestOurs : '', name: r.name, typeIcon: r.typeIcon, tag: r.tag, color: r.color, tagIcon: r.tagIcon, dispLabel: r.dispLabel, team: k.team, line: fillText(R.mvpLine, { kills: k.kills, dmg: Math.round(k.dmgDealt), sec: k.aliveSec.toFixed(1) }) }; })(),
      // 8단계 이정표 5 ①: 던전에서 이기면 «노드맵으로»는 없다 — 결과 → 전리품 → 장착 → 노드맵 순서 강제(지면 «노드맵으로»로 다시 그 칸)
      // 던전 흐름(9단계 — 제제 확정): 이긴 칸은 반복 금지 → «같은 편성 다시»·«다른 시드로»·«편성 바꾸기» 없음(전리품 받기만) · 진 칸 = 단추 둘 «다시하기»(골드) · «물러나기»
      retry: this.flow.mode !== 'dungeon',
      lose: this.flow.mode === 'dungeon' && !this.wonNode() ? { retry: R.retry, retreat: R.retreat } : null,
      home: this.flow.mode === 'duel' ? (this.home === 'town' ? TOWN_DATA.ui.backHome : TACTICS_DATA.flow.encounter.resultHome) : '',
      loot: this.wonNode() ? this.DD.ui.result.loot : '',
    };
    this.result.show(m);
  }
  saveReplay(): void {
    // 규칙 전체(편성 포함)를 넣는다 — 이 파일만으로 재현된다(npm run replay -- 파일.json)
    const s = this.session;
    const blob = new Blob([JSON.stringify({ format: 'epos-musou-replay/1', rules: s.rules, log: s.rec.log, summary: s.summary() }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `epos-arena-replay-seed${s.seed}-tick${s.world.tick}.json`; a.click(); URL.revokeObjectURL(a.href);
  }

  // ── 전투 중 조작(시뮬엔 팀 전술 명령만) ──
  requestTactic(i: number): boolean {
    if (this.phase !== 'battle' || !this.formation.tactics) return false;
    const k = this.tacKeys[i]; if (k === undefined) return false;
    // 정지 중 이미 받아 둔 전술이 있으면(검토 반영 2026-11-02): 같은 것 = 흔들림 대신 «이미 예약» 깜박임 · 다른 것 = 거절 흔들림 + 예약된 것 깜박임(왜 안 되는지)
    const held = this.session.pendingTeamTactic();
    if (held !== null) { const hi = this.tacKeys.indexOf(held); if (hi >= 0) this.hud.pulse(hi); if (held !== k) this.hud.shake(i); return false; }
    const ok = this.session.requestTeamTactic(k);
    if (ok) this.kit.sound.play('select'); else this.hud.shake(i);
    return ok;
  }
  setSpeed(v: number): void { this.speed = v; this.session.speed = v; this.session.loop.maxTicksPerFrame = maxTicksFor(v); this.session.paused = false; }
  togglePause(): void { if (this.phase === 'battle' && this.infoWas === null) this.session.paused = !this.session.paused; }
  private toggleMute(): boolean { this.view.muted = !this.view.muted; this.kit.sound.setVolume(this.view.volume, this.view.muted); return this.view.muted; }

  /** 아래 띠·위 가운데에 넘길 이번 프레임 숫자·글. */
  hudFrame(): HudFrame {
    const w = this.session.world, T = w.rules.arena?.tactics;
    const cards = this.cardIds.map(id => { const u = w.units[id], v = ultView(w, u, this.text); return { hp: Math.max(0, u.hp) / w.rules.unitTypes[u.type].hp, ult: v.text, ultKind: v.kind, ultFrac: ultCdFrac(w, u), dead: u.state === 'dead' }; });
    let tactic: HudFrame['tactic'] = null;
    if (T?.enabled && this.formation.tactics) { const left = Math.max(0, w.arenaTacticCd[0] - w.tick), total = secToTicks(T.cooldownSec, 1), held = this.session.pendingTeamTactic(); tactic = { cur: w.arenaTactic[0], cdFrac: Math.min(1, left / total), cdSec: ticksToSec(left), reserved: held === null ? -1 : this.tacKeys.indexOf(held) }; }
    return { remain: remainSec(w), remainFrac: w.ticks.battle > 0 ? Math.max(0, w.ticks.battle - w.tick) / w.ticks.battle : 0, hp: [teamHpAvg(w, 0), teamHpAvg(w, 1)], hpSize: teamSizes(w), cards, tactic, speed: this.session.speed, paused: this.session.paused, muted: this.view.muted };
  }

  private keys(): void {
    const k = this.kit.input.state.pressed;
    if (!k.size) return;
    if (k.has('KeyM')) this.toggleMute();
    if (k.has('Backquote')) this.debug.toggle();
    const el = document.activeElement, typing = el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;
    if (!typing) for (const [code, v] of Object.entries(VIEW_HOTKEYS)) if (k.has(code)) this.toggleView(v);
    if (this.phase === 'town' || this.phase === 'start' || this.phase === 'map') return;
    if (this.phase === 'encounter') { if (k.has('Enter') && !typing) this.go('start'); return; }
    if (this.phase === 'loot' || this.phase === 'equip' || this.phase === 'relic' || this.phase === 'rest' || this.phase === 'event') {   // 던전 과정 화면(7단계): Enter = 큰 단추
      if (k.has('Enter') && !typing) this.go(this.phase === 'loot' ? 'equip' : this.phase === 'equip' ? 'map' : this.phase === 'relic' ? 'take' : 'continue');
      return;
    }
    if (this.phase === 'tactics') { if (k.has('Enter') && !typing) this.go('back'); return; }
    if (this.phase === 'setup') { if (k.has('Enter') && !typing) this.start(); return; }
    if (this.phase === 'result') { if (k.has('Enter') && !typing) { if (this.wonNode()) this.go('loot'); else if (this.flow.mode === 'dungeon') this.go('retry'); else this.start(); } return; }   // 던전 승리 = Enter 도 전리품(이정표 5 ①)
    if (this.infoWas !== null) { if (k.has('Space') || k.has('Escape') || k.has('Enter')) this.closeInfo(); return; }   // 정보 창이 열린 동안: 닫기만(방침 키도 안 받음)
    if (k.has('Space')) this.togglePause();
    if (this.session.world.pilot) { if (k.has('KeyE')) this.pilotPress('dash', true); if (k.has('KeyQ')) this.pilotPress('guard', true); if (k.has('KeyF')) this.pilotPress('skill', true); ['KeyZ', 'KeyX', 'KeyC'].forEach((code, i) => { if (k.has(code)) this.pilotSwap(i); }); }   // 조작 기사: E = 대시 · Q = 방어 · F = 액티브(스위치) · Z·X·C = 기사 바꾸기(이동 = WASD·화살표 — 보기 스위치 키와 안 겹침)
    ['Digit1', 'Digit2', 'Digit3'].forEach((code, i) => { if (k.has(code)) this.requestTactic(i); });
  }

  /** 한 프레임(실제 시간): 입력 → (전투·결과면) 세션 → 집계 → 표현 → HUD → 그리기. 편성 창에선 세션을 돌리지 않는다(시작 자리 그대로). */
  frame(ts: number): void {
    const t0 = performance.now();
    this.timer.update(ts); const dt = this.timer.getDelta();
    const { input, presenter, stage } = this.kit;
    const pilot = this.phase === 'battle' ? this.session.world.pilot : undefined;
    input.state.stickZone = !!pilot; input.state.stickZoneW = pilot ? PILOT_FEEL.stick.zone : 0.4;   // 조작 스위치가 켜진 전투에서만 왼쪽 절반 = 가상 스틱
    presenter.arenaWords = this.show.words;
    input.endFrame(); this.keys();
    if (pilot) {
      const mv = this.pilot.move(input.state, stage.height); this.pilotMove = mv;
      this.session.setPilot(mv.x, mv.z);
      const w = this.session.world, PR = w.rules.arena!.pilot!, cd = (until: number, sec: number) => Math.max(0, Math.min(1, ticksToSec(until - w.tick) / sec)), pu = w.units[pilot.id], sd = PR.skillByHand ? w.rules.arena!.skill?.defs[pu.type] : undefined;
      this.pilotUi.update({ stick: { ...input.state.stick, r: mv.r, dead: PILOT_FEEL.stick.dead }, dashCd: cd(pilot.dashCd, PR.dash.cooldownSec), guardCd: cd(pilot.guardCd, PR.guard.cooldownSec), skillCd: sd ? Math.max(0, Math.min(1, ticksToSec(pu.skillCd) / sd.cooldownSec)) : 0, skill: !!sd,
        guarding: w.tick < pilot.guardUntil, perfect: w.tick < pilot.guardUntil && !pilot.perfect && PR.guard.perfectSec !== undefined && ticksToSec(w.tick - pilot.guardAt) <= PR.guard.perfectSec, down: pu.state === 'dead', camOn: this.pilot.camOn });
      if (this.pilotShown !== pilot.id) { this.pilotShown = pilot.id; this.ports.root.querySelectorAll('.ar-port').forEach((el, i) => el.classList.toggle('pilot', this.portIds[i] === pilot.id)); }
    } else this.pilotMove = { x: 0, z: 0 };
    // 결과 단계에도 부른다 — 틱은 안 가지만(판 끝) 지난 프레임 이벤트를 비워 표현이 같은 이벤트를 두 번 그리지 않게. 팀 전술·편성 창에선 세션을 돌리지 않는다.
    const idle = this.phase !== 'battle' && this.phase !== 'result';
    const sim = idle ? { ticks: 0, simMs: 0 } : this.session.frame(dt, () => performance.now());
    if (!idle) this.stats.feed(this.session.events);
    const t1 = performance.now();
    this.pilot.frame(this.session, { camera: stage.camera, height: stage.height, sound: this.kit.sound }, dt, this.phase === 'battle', this.pilotMove);   // 조작의 도형 반응·막기 멈칫(화면만 — 세션 프레임 뒤)
    this.juice.frame(this.session, this.phase === 'battle', dt);
    presenter.frame(this.session, dt, input.state.pointer);
    if (!idle) { this.hud.update(this.hudFrame()); this.ports.update(portStates(this.session.world, this.portIds, this.text), portLinks(this.session.world, this.portIds)); }
    this.read.frame(this.session, idle ? 'setup' : this.phase, this.show, input.state.clicks, dt);
    this.cleanFrame(dt);
    const t2 = performance.now();
    stage.render();
    const t3 = performance.now();
    clearFrame(input.state);
    // 판 끝 → 결과 창(결정타 슬로 모션이 도는 동안은 미룬다 — 10단계 · 실제 시간 상한 arenaJuice.json shockwave.maxSlowSec)
    if (this.phase === 'battle' && this.session.world.result) {
      // 덜어낸 화면: 전멸로 끝나면 리더의 마지막 말이 읽힐 때까지(endSec · 이긴 판도 진 판도) 결과 창을 미룬다
      this.endShown += dt;
      const wait = this.hud instanceof ArenaHudClean && !this.session.world.result.judged ? this.view.arena.clean.endSec : 0;
      if (!this.juice.holding() && this.endShown >= wait) this.finish();
    } else this.endShown = 0;
    const info = stage.renderer.info.render;
    this.perf.add({ frameMs: dt * 1000, simMs: sim.simMs, renderMs: t3 - t2, uiMs: t2 - t1, calls: info.calls, triangles: info.triangles, ticks: sim.ticks });
    this.debug.update(t3, () => {
      const s = this.perf.stats(), w = this.session.world;
      return [`fps ${s.fpsAvg.toFixed(0)} (1% low ${s.fpsLow1.toFixed(0)}) · 프레임 ${s.frameMsAvg.toFixed(1)}ms p99 ${s.frameMsP99.toFixed(1)}`,
        `시뮬 ${s.simMsAvg.toFixed(2)}ms(최대 ${s.simMsMax.toFixed(2)}) · 렌더 ${s.renderMsAvg.toFixed(2)}ms · 표현동기화 ${s.uiMsAvg.toFixed(2)}ms`,
        `그리기 호출 ${s.drawCalls} · 삼각형 ${s.triangles} · 긴 프레임 ${s.longFrames}`,
        `단계 ${this.phase} · 틱 ${w.tick} · 기사 ${arenaKnights(w, undefined, true).length}/${arenaKnights(w).length} · 배속 ${this.session.speed}${this.session.paused ? '(정지)' : ''} · 버린 틱 ${this.session.loop.droppedTicks}`,
        `시드 ${this.formation.seed} · 명령 ${this.session.rec.log.commands.length} · 해시 ${stateHash(w)} · 처리 ${(performance.now() - t0).toFixed(1)}ms`].join('\n');
    });
  }

  /** 렌더 루프 시작(main 이 부른다) — 시계는 문서 보임/숨김을 따른다. */
  run(): void { this.timer.connect(document); this.kit.stage.renderer.setAnimationLoop(ts => this.frame(ts)); }
  dispose(): void { this.kit.stage.renderer.setAnimationLoop(null); this.kit.input.dispose(); this.timer.disconnect(); this.kit.stage.renderer.dispose(); }
}

/** 자동 시험·AI 확인용 손잡이(window.__epos — 아레나 화면). */
export function arenaHooks(app: ArenaApp, params: URLSearchParams) {
  const hooks = {
    ready: true, mode: 'arena' as AppMode, app,
    get session() { return app.session; }, get presenter() { return app.kit.presenter; }, get stage() { return app.kit.stage; }, get sound() { return app.kit.sound; }, get perf() { return app.perf; },
    stateHash: () => stateHash(app.session.world),
    runTest: (name: string) => runArenaTest(name, hooks, params),
  };
  return hooks;
}
export type ArenaHooks = ReturnType<typeof arenaHooks>;

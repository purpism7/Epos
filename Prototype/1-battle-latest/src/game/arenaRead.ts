// 아레나 «읽힘 층»(v0 화면 2단계 — 지시서 3-2~3-6·3-9·3-10 · 경험 대장 2-7 R-1 읽힘 · J-1 손맛 · D-1 덜어내기): 세계·이벤트를 읽어
//   머리 위 판(의도 그림 · 성향 꼬리표 · 보조 글 · 필살기 준비 점 — src/ui/arenaHeads.ts) · 노리는 선·지키는 선(src/view/intentLines.ts) ·
//   말풍선(겹 표시 Overlays.bubble 재사용) · 전투 기록 줄·손맛 순간 배너(src/ui/arenaFeed.ts) · 판단 보기(src/ui/arenaJudge.ts)를 그린다.
// «무엇을 보일지» 판정(의도 그림 규칙 · 반복 막기 · 말풍선 간격 · 손맛 순간 · 짧은 멈춤)은 순수 모듈 src/game/arenaReadModel.ts(Node 시험) — 여기는 그 값을 DOM·three 에 잇는다.
// 두 시계(★6): 의도 그림 커짐 · 보조 글 · 선 굵어짐 · 말풍선 = 시뮬 틱(정지 때 같이 멈춤) · 자리 따라가기 · 판단 보기 · 배너 · 기록 줄 흐리기 = 실제 시간.
// 시뮬은 읽기만(★9): 이벤트(session.events) · 유닛 상태 · scoreTargets(판단과 같은 읽기 함수). world.rng 를 건드리지 않는다(브라우저 arena-replay 가 해시로 확인).
// 손맛 순간은 짧은 멈춤(히트스톱 — 틱 공급만 멈춤 ★5, 결과 불변)으로 강조한다.
// 4단계(2026-11-03 — 경험 대장 2-8 HG-2): 행동 보기(H · 기본 켬) — 기사를 누르면 오른쪽 판(src/ui/arenaActions.ts)에 «할 수 있는 행동 전부 + 언제 + 지금 고른 이유 + 필살기 조건»
//   (모델 = 순수 src/game/arenaActions.ts). 판단 보기(J)와 «고른 기사»(picked)를 같이 쓴다 — 둘 중 하나라도 켜져 있으면 클릭이 기사를 고른다.
import type { Session } from './session.ts';
import type { Unit, World } from '../sim/types.ts';
import { dispositionName } from '../sim/arena.ts';
import { scoreTargets, weightsOf } from '../sim/systems/disposition.ts';
import { secToTicks } from '../sim/time.ts';
import type { SceneKit } from './scene.ts';
import { arenaPlateScale, strongStep, type ArenaShow, type ViewSettings } from './present.ts';
import { knightName, knightNote, ultView } from './arenaStats.ts';
import type { Moment } from './arenaMoments.ts';
import { ArenaReadModel, dangerPair, intentIcon, intentWord, unitIntent, type PairUnit } from './arenaReadModel.ts';
import { fillKo, type ArenaText } from './arenaText.ts';
import { PILOT_FEEL } from './pilotFeel.ts';
import { IntentLines } from '../view/intentLines.ts';
import { OrderTracker } from './arenaOrders.ts';
import { poseEase, poseGoal, Trails } from './arenaPose.ts';
import { ArenaHeads, type HeadState } from '../ui/arenaHeads.ts';
import { ArenaFeed, type FeedBanner } from '../ui/arenaFeed.ts';
import { ArenaJudge, type JudgeModel, type JudgeRow } from '../ui/arenaJudge.ts';
import { ArenaActions } from '../ui/arenaActions.ts';
import { actionsModel, type ActionsModel } from './arenaActions.ts';
import { ComboTracker } from './arenaCombo.ts';
import { ArenaComboUi, type TetherView } from '../ui/arenaCombo.ts';

export { intentIcon, intentWord, unitIntent } from './arenaReadModel.ts';
export type ReadPhase = 'setup' | 'battle' | 'result';
/** 화면 사각형(px) — 머리 위 판·기록 줄 겹침 판단 */
export type Box = { x0: number; y0: number; x1: number; y1: number };
export const boxesHit = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

const hex = (c: string): number => parseInt(c.replace('#', ''), 16);
/** 팀 색을 어둡게(옅은 선 — 1초 층에서 빠지게): 각 채널 × k. */
/** 두 색 섞기(0 = a · 1 = b). */
export const mixHex = (a: number, b: number, p: number): number => { const m = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * p); return (m(16) << 16) | (m(8) << 8) | m(0); };
export const dimHex = (c: number, k: number): number => ((Math.round(((c >> 16) & 255) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k));

/** 머리 위 판끼리 겹치나(px, 순수): ats = 판 기준점(체력 막대 위 — 판 아래 가운데) · w·h = 판 크기(배율 포함) → 겹친 판의 차례 번호 모음(겹치면 꼬리표를 그림 알약만 — 검토 반영 «4 대 4 카드 방식»). */
export function plateOverlaps(ats: readonly ({ x: number; y: number } | null)[], w: number, h: number): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < ats.length; i++) for (let j = i + 1; j < ats.length; j++) {
    const a = ats[i], b = ats[j]; if (!a || !b) continue;
    if (Math.abs(a.x - b.x) < w && Math.abs(a.y - b.y) < h) { out.add(i); out.add(j); }
  }
  return out;
}

export class ArenaRead {
  readonly heads: ArenaHeads; readonly lines: IntentLines; readonly feed: ArenaFeed; readonly judge: ArenaJudge; readonly actions: ArenaActions;
  readonly model: ArenaReadModel;
  /** 연계 연출(9단계 — 필살기 컷인 · 호응 포트레이트 쌓임 · 연계 말풍선 · 금색 섬광·끈): 판정 = 순수 ComboTracker · DOM = ArenaComboUi */
  readonly combo: ComboTracker; readonly comboUi: ArenaComboUi;
  /** 시험용: 이번 판에서 컷인 줄이 한꺼번에 보였던 가장 많은 수 · 금색 끈이 보인 프레임 수 */
  cutinMax = 0; tetherSeen = 0; widenRings = 0;
  /** 시험용: 이번 판에서 머리 위에 띄운 일반기 이름 수 · 마지막 이름 */
  skillPops = 0; lastSkillName = '';
  /** 막기(스스로 고르는 첫 판 — 시험·확인용): 머리 위 «막기» 말 수 · «막음» 글자 수 */
  blockSays = 0; blockPops = 0; dashSays = 0; dashClears = 0;
  /** 판단 보기·행동 보기로 고른 기사(−1 = 없음) */
  picked = -1;
  /** 시험용: 지금 판단 보기 모델 · 행동 보기 모델 · 이번 판 손맛 순간 수 · 마지막 프레임에 그린 머리 위 상태 · 기록 줄 금색 줄이 한꺼번에 보였던 가장 많은 수 · 기록 줄이 흐려졌던 프레임 수 */
  judgeModel: JudgeModel | null = null;
  actionsModel: ActionsModel | null = null;
  momentCount = 0;
  lastHeads: HeadState[] = [];
  hotSeen = 0;
  logFaded = 0;
  /** 시험용: 손맛 순간 짧은 멈춤을 건 횟수(검토 반영 — 멈춤을 끄는 고장을 브라우저 시험이 잡게) */
  hitStops = 0;
  /** 시험용(8단계 1초 층): 마지막 프레임에 그린 노리는 선 — 굵은 선(위험한 한 쌍) 수 · 얇은 선 수 · 그 쌍 */
  lineStats: { bold: number; thin: number; pair: { from: number; to: number } | null } = { bold: 0, thin: 0, pair: null };
  /** 기록 줄과 같이 «판이 밑에 오면 흐리게» 할 다른 화면 칸(전투 중 보기 단추 줄) — 게임 층이 넣는다 */
  fadeTargets: { rect(): Box | null; fade(on: boolean): void }[] = [];
  /** 손맛 순간의 짧은 멈춤을 걸어도 되나(10단계 — 판 안 «손맛» 조절 창의 «히트 스톱» 줄을 따른다 · 게임 층이 넣는다 · 기본 = 건다) */
  stopOk: () => boolean = () => true;
  /** 이 순간을 «큼»(배너 + 짧은 멈춤 + 당김)으로 내보내도 되나([전투] 다듬기 2026-11-16 — 한 판 1~3번: 쥬스의 «큼» 몫을 같이 쓴다 · 게임 층이 넣는다 · 기본 = 늘 된다). 안 되면 기록 줄에만 남는다. */
  bigOk: (t: number, why: string, x?: number, z?: number) => boolean = () => true;
  /** 자세·발자취([전투] 다듬기 — 성향이 움직임으로 읽히게): 기사마다 지금 기울임(실제 시간으로 따라감) · 지나온 자리 */
  private leans = new Map<number, number>(); readonly trails = new Trails();
  /** 표현 층이 유닛을 그릴 때 묻는다(쥬스를 거쳐): 그 기사의 자세 기울임(라디안 — 화면 오른쪽이 +). */
  leanOf(id: number): number { return this.leans.get(id) ?? 0; }
  /** 시험용: 마지막 프레임에 그린 발자취 점 수 · 이번 판의 가장 큰 기울임 */
  trailDots = 0; leanMax = 0;
  /** 지시 반응([전투] 다듬기 — 방침을 누른 직후 «누구에게 어떤 효과인지»): 판정 = 순수 OrderTracker · 위 띠 한 줄은 게임 층이 HUD 에 잇는다(orderNote) */
  readonly orders: OrderTracker;
  orderNote: (tactic: string, title: string, sub: string, sec: number) => void = () => {};
  /** 전투 앞의 틈(2차 — 화면만): 새 판의 첫 프레임에 한 번 걸고(틱 공급만 멈춤 ★5) 그동안 내 기사 머리 위에 «무엇을 하려는지» · 시험용: 이번 판에 건 길이(초) · 띄운 한 줄 수 */
  private introPending = false; introSec = 0; introSays = 0;
  /** 시험용: 이번 판에 띄운 지시 반응 한 마디 수 · 발밑 파동 수 */
  orderSays = 0; orderRings = 0;
  /** 시험용: 이번 판에 배너로 나간 순간 수 · 몫이 없어 기록 줄에만 남긴 수 */
  bigShown = 0; bigQuiet = 0;
  private kit: SceneKit; private view: ViewSettings; private text: ArenaText;
  private clock = 0; private judgeAt = -1; private actionsAt = -1;
  constructor(kit: SceneKit, uiHost: HTMLElement, view: ViewSettings, text: ArenaText) {
    this.kit = kit; this.view = view; this.text = text;
    const H = view.arena.heads;
    this.heads = new ArenaHeads(uiHost, { plateUp: H.plateUp, ultDx: H.ultDx, ultDy: H.ultDy });
    this.lines = new IntentLines(kit.stage.scene);
    this.feed = new ArenaFeed(uiHost);
    this.judge = new ArenaJudge(uiHost);
    this.actions = new ArenaActions(uiHost);
    this.model = new ArenaReadModel(text, view.arena);
    this.combo = new ComboTracker(text, view.arena.combo);
    this.comboUi = new ArenaComboUi(uiHost, text.combo.cutinTip);
    this.orders = new OrderTracker(view.arena.orders);
    this.heads.hide();
  }
  /** 손맛 순간 감지기 · 전투 기록 줄(판정 모듈의 것 — 결과 창·시험이 읽는다) */
  get moments() { return this.model.moments; }
  get log() { return this.model.log; }

  /** 새 판(전투 시작): 기사 명단 → 머리 위 판 · 집계·기록 비우기. */
  begin(w: World): void {
    const T = this.text;
    this.model.begin(w); this.combo.begin(w); this.comboUi.clear(); this.introPending = true; this.introSec = 0; this.introSays = 0; this.leans.clear(); this.trails.clear(); this.trailDots = 0; this.leanMax = 0; this.orders.begin(w); this.orderSays = 0; this.orderRings = 0; this.bigShown = 0; this.bigQuiet = 0; this.cutinMax = 0; this.tetherSeen = 0; this.widenRings = 0; this.skillPops = 0; this.lastSkillName = ''; this.blockSays = 0; this.blockPops = 0; this.dashSays = 0; this.dashClears = 0;
    this.heads.setKnights(this.model.ks.map(k => { const u = w.units[k.id], d = T.dispositions[k.disp], mon = !!w.rules.unitTypes[u.type].monster; return { id: k.id, team: k.team, name: knightName(w, u), tag: mon ? '' : d?.tag ?? k.disp, color: d?.color ?? '#888', icon: d?.icon ?? 'go' }; }));   // 던전 몬스터 = 성향 꼬리표 없음(7단계)
    this.feed.clear(); this.judge.hide(); this.actions.hide(); this.picked = -1; this.judgeModel = null; this.actionsModel = null; this.momentCount = 0; this.judgeAt = -1; this.actionsAt = -1; this.hotSeen = 0; this.logFaded = 0;
  }
  /** 판 끝: 확인 못 한 «구했다» 정리(끝까지 살아 있으면 확인) · 머리 위 판·선·기록 줄·판단 보기·행동 보기 내림(결과 창이 덮는다). */
  finish(): void { this.model.moments.finish(); this.hide(); }
  hide(): void { this.comboUi.clear(); this.heads.hide(); this.feed.hide(); this.judge.hide(); this.actions.hide(); this.lines.begin(); this.lines.end(); this.lastHeads = []; for (const f of this.fadeTargets) f.fade(false); }

  /** 한 프레임. show = 보기 스위치 · clicks = 이번 프레임 누른 자리(판단 보기·행동 보기 — 기사 고르기). */
  frame(s: Session, phase: ReadPhase, show: ArenaShow, clicks: readonly { x: number; y: number }[], realDt: number): void {
    this.clock += realDt;
    this.lines.begin();
    if (phase !== 'battle') { this.lines.end(); this.hide(); this.leans.clear(); return; }
    const w = s.world, A = this.view.arena, H = A.heads, scale = arenaPlateScale(A, this.kit.stage.height);
    // 전투 앞의 틈: 첫 프레임에 한 번 — 서 있는 자리 그대로 잠깐 멈추고 내 기사마다 «무엇을 하려는지»(성향 한 줄 — 문구 표 dispositions.desc). 배속이 빠르면(빨리 감기) 건너뛴다
    if (this.introPending) {
      this.introPending = false; const IN = A.intro;
      if (IN.on && IN.sec > 0 && s.speed <= IN.maxSpeed && !w.result && !w.pilot) {   // 조작 스위치가 켜진 판은 바로 시작(손이 기다리지 않게)
        this.introSec = IN.sec; s.hitStop(IN.sec);
        for (const k of this.model.ks) { if (k.team !== 0) continue; const u = w.units[k.id], line = this.text.dispositions[k.disp]?.desc; if (u.state === 'dead' || !line) continue; this.kit.overlays.bubble(w.tick, k.id, line, 'say intro ally', secToTicks(IN.lingerSec)); this.introSays++; }
      }
    }
    // 이벤트 → 말풍선 · 손맛 순간(배너·짧은 멈춤) · 기록 줄(판정은 순수 모듈)
    const out = this.model.feed(w, s.events, show);
    // 연계 연출(9단계): 필살기 컷인 · 호응 포트레이트 · 연계 말풍선(보기 스위치 B 와 무관 — 핵심 장면) · 배너는 손맛 배너보다 먼저 대기열에(한 번에 하나)
    const co = this.combo.feed(w, s.events), cut = this.combo.visible(w.tick);
    for (const b of out.says) { if (cut.some(r => r.id === b.id)) continue; this.kit.overlays.bubble(w.tick, b.id, b.line, 'say ' + (b.team === 0 ? 'ally' : 'enemy'), b.ticks); }
    for (const b of co.says) this.kit.overlays.bubble(w.tick, b.id, b.line, `say ${b.kind === 'combo' ? 'combo' : 'ultsay'} ${b.team === 0 ? 'ally' : 'enemy'}`, b.ticks);
    if (co.banners.length) { const M = this.view.arena.moments; for (const b of co.banners) if (this.bigOk(w.tick, 'combo')) this.feed.banner([{ icon: b.icon, title: b.title, sub: b.sub, team: b.team, cls: b.special ? 'combo special' : 'combo' }], M.bannerSec, M.maxBanners, true); }
    this.comboUi.setRows(cut.map(r => ({ key: r.key, role: r.role, team: r.team, name: r.name, icon: r.icon, color: r.color, line: r.line, skill: r.skill, special: !!r.special, broken: r.broken })));
    this.cutinMax = Math.max(this.cutinMax, cut.length);
    if (co.flash) this.comboUi.reflash(); else this.comboUi.flash(this.combo.flashing(w.tick));
    // 지시 반응: 방침을 누른 그 프레임 = 받은 기사 발밑 금색 파동 + 위 띠 한 줄 · 그 뒤 기사마다 «그래서 무엇을 바꿨나» 한 마디(시뮬의 판단 결과 그대로 — 보기 스위치 B 와 무관)
    const od = this.orders.feed(s.events, w.tick), OV = A.orders, OT = this.text.orders;
    if (od.started) {
      const def = w.rules.arena?.tactics?.defs[od.started.tactic], label = def?.label ?? od.started.tactic;
      for (const id of od.started.ids) { const u = w.units[id]; this.kit.marks.pulse(u.x, u.z, OV.ringD, hex(OV.ring), OV.ringSec); this.orderRings++; }
      this.orderNote(od.started.tactic, fillKo(OT.note, { label, n: od.started.ids.length }), OT.effect[od.started.tactic] ?? '', OV.showSec);
    }
    for (const r of od.reacts) {
      const u = w.units[r.id]; if (!u || u.state === 'dead') continue;
      if (r.kind === 'keep' && !OV.keepBubble) continue;   // «하던 대로»는 발밑 파동만(글이 한꺼번에 겹치지 않게)
      const line = r.kind === 'keep' ? OT.keep : r.kind === 'retarget' ? OT.retarget : intentWord(this.text, r.mode, r.reason) || OT.keep;
      this.kit.overlays.bubble(w.tick, r.id, line, 'order ' + r.kind, secToTicks(OV.showSec)); this.orderSays++;
    }
    let bigNow = 0;
    if (out.found.length) {
      this.momentCount += out.found.length;
      const big = out.found.filter(m => { const u = w.units[m.by]; return this.bigOk(m.t, m.kind, u?.x, u?.z); });
      bigNow = big.length; this.bigShown += big.length; this.bigQuiet += out.found.length - big.length;
      if (big.length) this.banner(big);
    }
    // 일반기(9단계): 쓴 기사 머리 위에 스킬 이름 글자(주황 + 밑줄 띠 — 필살기 컷인과 분별)
    for (const e of s.events) if (e.type === 'skill') {
      const u = w.units[e.id], name = this.text.skills[u.type]?.name; if (!name) continue;
      this.kit.overlays.pop(w.tick, this.kit.stage.project(u.x, u.z, w.rules.unitTypes[u.type].size[1] + H.skillUp), name, 'skillname ' + (u.team === 0 ? 'ally' : 'enemy'), true);
      this.skillPops++; this.lastSkillName = name;
    }
    // 막기(스스로 고르는 첫 판 2026-11-30 — 시뮬 이벤트 block · 보기 스위치 B 와 무관): 시작 = 머리 위 짧은 말 «막기» · 막아 냄 = 같은 말풍선을 «막음»으로 바꿔 씀 · 패링(2026-11-30 — e.parry) = «패링» → 받아치면 «받아침» · 놓치면 «막음»(2026-11-30 둘째 — 피해 숫자 곁 글자를 빼 겹침을 없앰 · 판 K 3점 뒤). 흰 번쩍 · 고리 · 멈칫은 PilotDriver.aiBlocks.
    const BT = this.text.block;
    if (BT && PILOT_FEEL.aiBlock.on) for (const e of s.events) if (e.type === 'block') {
      const u = w.units[e.id]; if (!u || u.state === 'dead') continue;
      if (e.phase === 'start') { this.kit.overlays.bubble(w.tick, e.id, e.parry && BT.parry ? BT.parry : BT.start, 'say block ' + (u.team === 0 ? 'ally' : 'enemy'), secToTicks(PILOT_FEEL.aiBlock.saySec)); this.blockSays++; }
      else { this.kit.overlays.bubble(w.tick, e.id, e.parry && BT.parried ? BT.parried : BT.held, 'say block held ' + (u.team === 0 ? 'ally' : 'enemy'), secToTicks(PILOT_FEEL.aiBlock.saySec)); this.blockPops++; }
    }
    // 대시로 피하기(첫 판 2026-11-30 — 시뮬 이벤트 evade): 글자는 머리 위 말풍선 하나만 — 대시 = «대시» · 빠져나감 = 같은 말풍선을 «피함»으로 바꿔 씀 · 맞음 = 말풍선을 내림(피해 숫자가 말함). 흰 발자국 · 소리 = PilotDriver.aiDashes.
    const ET = this.text.evade, DF = PILOT_FEEL.aiDash;
    if (ET && DF.on) for (const e of s.events) if (e.type === 'evade') {
      const u = w.units[e.id]; if (!u || u.state === 'dead') continue; const side = u.team === 0 ? 'ally' : 'enemy';
      if (e.phase === 'start') { this.kit.overlays.bubble(w.tick, e.id, ET.start, 'say dash ' + side, secToTicks(DF.saySec)); this.dashSays++; }
      else if (e.phase === 'clear') { this.kit.overlays.bubble(w.tick, e.id, ET.clear, 'say dash clear ' + side, secToTicks(DF.clearSec)); this.dashClears++; }
      else this.kit.overlays.dropBubble(e.id, 'dash');
    }
    if (out.hitStopSec > 0 && bigNow > 0 && this.stopOk()) { s.hitStop(out.hitStopSec); this.hitStops++; }
    this.kit.overlays.liftPx = H.bubblePx * scale;
    this.heads.setShow({ tags: show.tags, intent: show.intent, words: show.words, name: H.name, scale });
    // 기사 고르기(실제 시간 — 판단 보기 J · 행동 보기 H 가운데 하나라도 켜져 있으면): 누른 자리 → 가장 가까운 기사 · 빈 땅 = 풀림 · 쓰러지면 풀림
    const pickOn = show.judge || show.actions;
    if (pickOn) {
      for (const c of clicks) this.picked = this.pick(w, c.x, c.y);
      if (this.picked >= 0 && w.units[this.picked].state === 'dead') this.picked = -1;
    } else this.picked = -1;
    const pu = this.picked >= 0 ? w.units[this.picked] : null;
    // 판단 보기: 후보 순위 · 판(refreshSec 마다 다시)
    let ranks = new Map<number, number>();
    if (show.judge) {
      if (pu) ranks = new Map(this.candidates(w, pu).map((r, i) => [r.id, i + 1]));
      if (this.clock - this.judgeAt >= A.judge.refreshSec || this.judgeModel?.name !== (pu ? knightName(w, pu) : undefined)) { this.judgeAt = this.clock; this.judgeModel = pu ? this.judgeOf(w, pu) : null; }
      const J = this.text.judge; this.judge.show(J.title, this.judgeModel, J.hint, J.score, J.chosen);
    } else { this.judge.hide(); this.judgeModel = null; }
    // 행동 보기(4단계): 고른 기사가 있을 때만 판이 뜬다(기본 켬이라 안내 판은 두지 않는다 — «클릭하면 뜸») · refreshSec 마다 다시(필살기 상태·«지금» 줄)
    if (show.actions && pu) {
      if (this.clock - this.actionsAt >= A.actions.refreshSec || this.actionsModel?.id !== pu.id) { this.actionsAt = this.clock; this.actionsModel = actionsModel(w, pu, this.text); }
      this.actions.show(this.actionsModel!);
    } else { this.actions.hide(); this.actionsModel = null; }
    // 머리 위 판(자리 = 실제 시간 · 그림·커짐·글 = 시뮬 틱 — 판정 모듈)
    const alpha = Math.min(1, s.loop.alpha);
    const ats = this.model.ks.map(k => {
      const u = w.units[k.id]; if (u.state === 'dead') return null;
      const x = u.px + (u.x - u.px) * alpha, z = u.pz + (u.z - u.pz) * alpha;
      return this.kit.stage.project(x, z, w.rules.unitTypes[u.type].size[1] + H.headUp + (strongStep(w.rules, u) ? H.strongUp : 0));
    });
    const tight = show.tags ? plateOverlaps(ats, H.plateW * scale, H.plateH * scale) : new Set<number>();
    const states: HeadState[] = this.model.ks.map((k, i) => {
      const u = w.units[k.id], at = ats[i];
      if (u.state === 'dead') return { at: null, intentIcon: '', intentScale: 1, say: '', sayAlpha: 0, ult: 'dead', rank: 0, picked: false, compact: false };
      const p = this.model.plate(w, k, show);
      return { at, intentIcon: p.icon, intentScale: p.scale, say: p.say, sayAlpha: p.sayAlpha, ult: ultView(w, u, this.text).kind, rank: ranks.get(u.id) ?? 0, picked: pickOn && u.id === this.picked, compact: tight.has(i) };
    });
    this.heads.update(states); this.lastHeads = states;
    // 금색 끈(호응한 두 기사 사이 — 시뮬 틱 동안) + 따라 찍기 줄(호응 기사 → 조준점, 앞 1/3 동안만)
    const teth: TetherView[] = [];
    for (const t of this.combo.liveTethers(w.tick)) {
      const a = w.units[t.a], b = w.units[t.b]; if (a.state === 'dead' || b.state === 'dead') continue;
      const pa = this.kit.stage.project(a.px + (a.x - a.px) * alpha, a.pz + (a.z - a.pz) * alpha, A.combo.tetherH), pb = this.kit.stage.project(b.px + (b.x - b.px) * alpha, b.pz + (b.z - b.pz) * alpha, A.combo.tetherH);
      if (pa && pb) teth.push({ x0: pa.x, y0: pa.y, x1: pb.x, y1: pb.y, kind: 'bond', special: t.special });
      const pi = this.kit.stage.project(t.x, t.z, 0.1), early = (w.tick - t.from) * 3 <= t.until - t.from;
      if (pb && pi && early) teth.push({ x0: pb.x, y0: pb.y, x1: pi.x, y1: pi.y, kind: t.kind === 'widen' ? 'cast' : 'strike', special: t.special });
      // 넓히기(특화 짝 «검 기사 필살기 → 마법 기사»): 조준점의 원이 원래 범위 → 넓힌 범위로 커지며 금색 → 마법 색으로 번진다(바닥 고리 — 시뮬 틱)
      if (t.kind === 'widen') {
        const p = Math.min(1, (w.tick - t.from) / Math.max(1, (t.until - t.from) * A.combo.widenGrow)), r = t.base + (t.radius - t.base) * p;
        this.lines.ring(t.x, t.z, r * 2, mixHex(hex(A.combo.gold), hex(A.combo.magic), p));
        if (p < 1) this.lines.ring(t.x, t.z, t.base * 2, hex(A.combo.gold)); else this.lines.ring(t.x, t.z, r * 2 - A.combo.ringGap, hex(A.combo.magic));
        this.widenRings++;
      }
    }
    this.comboUi.setTethers(teth); if (teth.length) this.tetherSeen++;
    // 자세·발자취(성향이 움직임으로 읽히게 — 시뮬의 의도·자리를 옮길 뿐): 기울임 = 실제 시간으로 따라감 · 발자취 = 시뮬 틱 간격(정지 중엔 안 늘어난다)
    const P = A.pose, TR = P.trail, stepT = Math.max(1, secToTicks(TR.stepSec)); this.trailDots = 0;
    for (const k of this.model.ks) {
      const u = w.units[k.id];
      if (u.state === 'dead') { this.leans.delete(k.id); this.trails.drop(k.id); continue; }
      const it = unitIntent(u), goal = poseGoal(P, it.mode, it.reason, u.state === 'move') * (u.facing >= 0 ? 1 : -1);
      const lean = poseEase(this.leans.get(k.id) ?? 0, goal, s.paused ? 0 : realDt, P.easeSec); this.leans.set(k.id, lean); this.leanMax = Math.max(this.leanMax, Math.abs(lean));
      if (!P.on || !TR.on) continue;
      this.trails.sample(k.id, u.x, u.z, w.tick, stepT, TR.points, TR.minStep, stepT * (TR.points + 2));
      if (!show.lines) continue;
      const pts = this.trails.of(k.id), mon = !!w.rules.unitTypes[u.type].monster, col = mon ? hex(u.team === 0 ? A.lines.ally : A.lines.enemy) : hex(this.text.dispositions[k.disp]?.color ?? '#888888');
      for (let i = 0; i < pts.length; i++) { const f = (i + 1) / pts.length; this.lines.dot(pts[i].x, pts[i].z, TR.dotEnd + (TR.dot - TR.dotEnd) * f, dimHex(col, TR.dim + (1 - TR.dim) * f)); this.trailDots++; }
    }
    // 노리는 선 · 지키는 선(시뮬 상태 그대로 — 표적 · 보호 대상) · 고른 기사 발밑 금색 고리(판단 보기·행동 보기 공통)
    this.lineStats = { bold: 0, thin: 0, pair: null };
    if (show.lines) this.drawLines(w, alpha);
    if (pickOn && this.picked >= 0) { const u = w.units[this.picked]; this.lines.ring(u.px + (u.x - u.px) * alpha, u.pz + (u.z - u.pz) * alpha, A.judge.ringD, hex(A.judge.ring)); }
    // 조작 기사 발밑 흰 고리(추측판 2026-11-16 — 조작 스위치가 켜진 판에서만)
    // (조작 기사의 발밑 고리는 조작 전용 game/pilotDriver.ts 가 그린다 — 조작 다듬기 2026-11-16)
    this.lines.end();
    // 전투 기록 줄(낮은 화면은 줄을 줄임) · 머리 위 판이 기록 줄·보기 단추 밑에 오면 흐리게(검토 반영 — 경기장 먼 쪽 오른편을 덮었음)
    const L = A.log, rows = this.kit.stage.height < L.shortH ? L.maxShort : L.max;
    this.feed.showLog(show.log); this.feed.setFade(L.fadeSec);
    this.feed.setRows(this.log.recent(rows).map(e => ({ time: e.time, icon: e.icon, team: e.team, text: e.text, hot: e.hot })));
    this.hotSeen = Math.max(this.hotSeen, this.feed.hotRows());
    const plates: Box[] = [];
    for (const st of states) {
      if (!st.at) continue;
      const pw = (st.compact ? H.compactW : H.plateW) * scale, ph = (H.plateH + H.plateUp) * scale;
      plates.push({ x0: st.at.x - pw / 2, y0: st.at.y - ph, x1: st.at.x + pw / 2, y1: st.at.y });
    }
    const under = (r: Box | null) => !!r && plates.some(p => boxesHit(p, r));
    const logUnder = show.log && under(this.feed.logRect());
    this.feed.fadeLog(logUnder, L.fadeOpacity); if (logUnder) this.logFaded++;
    for (const f of this.fadeTargets) f.fade(under(f.rect()));
  }

  /** 손맛 순간 배너: 같은 프레임에 생긴 순간은 배너 하나로 묶는다(검토 반영 — 한 틱에 최대 4개가 쌓여 경기장 위쪽을 덮었음) · 한꺼번에 maxBanners 개까지. */
  private banner(found: readonly Moment[]): void {
    const M = this.view.arena.moments;
    const items: FeedBanner[] = found.map(m => { const t = this.text.moments[m.kind]; return { icon: t.icon, title: t.title, sub: this.log.momentSub(m), team: m.team }; });
    this.feed.banner(items, M.bannerSec, M.maxBanners);
  }

  private drawLines(w: World, alpha: number): void {
    const L = this.view.arena.lines, pulseT = Math.max(1, secToTicks(L.pulseSec));
    this.lines.setOpacity(L.opacity, L.headOpacity, L.dotOpacity);
    const pos = (u: Unit): [number, number] => [u.px + (u.x - u.px) * alpha, u.pz + (u.z - u.pz) * alpha];
    // «지금 위험한 한 쌍»(8단계 1초 층 — 순수 dangerPair · 제제 결정: 체력 비율이 가장 낮은 내 기사 ↔ 그를 노리는 적, 없으면 굵은 선 0): 그 쌍만 굵고 진하게, 나머지 노리는 선은 얇고 옅게(연구 노트 3절 ③ — 전부 굵으면 «결합 탐색»이 돼 안 읽힘)
    const pu: PairUnit[] = this.model.ks.map(k => { const u = w.units[k.id]; return { id: u.id, team: u.team, hp: u.hp, maxHp: w.rules.unitTypes[u.type].hp, target: u.target, dead: u.state === 'dead', retreat: unitIntent(u).mode === 'retreat', x: u.x, z: u.z }; });
    const pair = dangerPair(pu); this.lineStats.pair = pair;
    for (const k of this.model.ks) {
      const u = w.units[k.id]; if (u.state === 'dead') continue;
      const [x0, z0] = pos(u);
      const t = u.target >= 0 ? w.units[u.target] : null;
      if (t && t.state !== 'dead' && t.team !== u.team && unitIntent(u).mode !== 'retreat') {
        const [x1, z1] = pos(t), dx = x1 - x0, dz = z1 - z0, len = Math.sqrt(dx * dx + dz * dz);
        if (len > L.startGap + L.endGap + 0.1) {
          const fx = dx / len, fz = dz / len, rx = fz * L.side, rz = -fx * L.side, age = w.tick - k.changed;
          const focus = !!pair && pair.from === u.id && pair.to === t.id, team = hex(u.team === 0 ? L.ally : L.enemy);
          const width = focus ? (age >= 0 && age < pulseT ? L.width + (L.pulseWidth - L.width) * (1 - age / pulseT) : L.width) : L.thinWidth;
          if (focus) this.lineStats.bold++; else this.lineStats.thin++;
          this.lines.arrow(x0 + fx * L.startGap + rx, z0 + fz * L.startGap + rz, x1 - fx * L.endGap + rx, z1 - fz * L.endGap + rz, focus ? team : dimHex(team, L.dim), width, focus ? L.head : L.thinHead, focus ? L.rim : 0);
        }
      }
      const g = u.guardOf >= 0 ? w.units[u.guardOf] : null;
      if (g && g.state !== 'dead') { const [gx, gz] = pos(g); this.lines.dotted(x0, z0, gx, gz, hex(u.team === 0 ? L.guardAlly : L.guardEnemy), L.dot, L.gap); }
    }
  }

  /** 누른 화면 자리 → 가장 가까운 살아 있는 기사(몸 가운데 기준, pickPx 안) · 없으면 −1. */
  private pick(w: World, px: number, py: number): number {
    let best = -1, bd = this.view.arena.judge.pickPx;
    for (const k of this.model.ks) {
      const u = w.units[k.id]; if (u.state === 'dead') continue;
      const p = this.kit.stage.project(u.x, u.z, w.rules.unitTypes[u.type].size[1] * 0.5); if (!p) continue;
      const d = Math.sqrt((p.x - px) * (p.x - px) + (p.y - py) * (p.y - py)); if (d < bd) { bd = d; best = u.id; }
    }
    return best;
  }
  /** 판단 보기 후보: 시뮬 scoreTargets(살아 있는 적 전부 — 판단과 같은 계산) 를 점수 높은 순으로 3명. */
  candidates(w: World, u: Unit): ReturnType<typeof scoreTargets> {
    return scoreTargets(w, u).sort((a, b) => b.score - a.score || a.id - b.id).slice(0, 3);
  }
  private judgeOf(w: World, u: Unit): JudgeModel {
    const T = this.text, d = dispositionName(w.rules, u.disp), D = T.dispositions[d], wt = weightsOf(w, u), { mode, reason } = unitIntent(u);
    const all = scoreTargets(w, u), top = this.candidates(w, u);
    const rows: JudgeRow[] = top.map((r, i) => {
      const t = w.units[r.id];
      return {
        rank: i + 1, name: knightName(w, t), icon: T.types[t.type]?.icon ?? 'sword', score: r.score, reason: T.intent.byReason[r.reason] ?? r.reason, reasonIcon: T.intent.icon.byReason[r.reason] ?? 'go', chosen: r.id === u.target,
        axes: (Object.keys(wt) as (keyof typeof wt)[]).filter(a => wt[a] > 0).map(a => ({ label: T.judge.axes[a] ?? a, v: r.x[a], w: wt[a] })),
      };
    });
    const word = intentWord(T, mode, reason);
    return {
      name: knightName(w, u), stats: knightNote(w, u), team: u.team, tag: D?.tag ?? d, color: D?.color ?? '#888', dispIcon: D?.icon ?? 'go', dispLabel: w.rules.dispositions?.[d]?.label ?? d,
      mode: u.target < 0 ? fillKo(T.judge.none, { mode: word }) : word, modeIcon: intentIcon(T, mode, reason), rows, note: D?.desc ?? '',
      why: judgeWhyNotTop(w, u, all, top[0], T), axisTip: T.judge.axisTip,
    };
  }
}

/** 판단 보기 — 1위 후보가 «지금 표적»이 아닐 때 한 줄(검토 반영 2026-11-02 · 순수): 표적 바꾸기 여유(규칙 margin — 읽기만) 안이면 «유지 — +N 더 필요» ·
 *  성향이 «구역» 안 적만 쫓는 갈래(라인 고수 · 근접 후방 유지 · 보호 우선)면 «구역 밖» · 그 밖엔 «다음 판단(decisionSec 마다)에서 다시 고름». 1위 = 지금 표적이거나 표적이 없으면 ''. */
export function judgeWhyNotTop(w: World, u: Unit, all: ReturnType<typeof scoreTargets>, top: ReturnType<typeof scoreTargets>[number] | undefined, T: ArenaText): string {
  const J = T.judge, A = w.rules.arena!, ut = w.rules.unitTypes[u.type], ranged = !!(ut.caster || ut.projectile);
  if (!top || u.target < 0 || top.id === u.target) return '';
  const cur = all.find(r => r.id === u.target);
  if (cur && top.score <= cur.score + A.margin) return fillKo(J.keep, { need: Math.max(0.001, cur.score + A.margin - top.score).toFixed(3) });
  const D = w.rules.dispositions?.[dispositionName(w.rules, u.disp)];
  if (D && (D.move === 'hold' || D.move === 'guard' || (D.move === 'rear' && !ranged))) return fillKo(J.zone, { disp: D.label ?? '' });
  return fillKo(J.soon, { sec: A.decisionSec });
}

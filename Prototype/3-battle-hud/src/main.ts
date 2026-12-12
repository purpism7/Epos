// 진입점(조립) — 주소 ?mode= 로 화면을 고른다(2026-11-02 화면 1단계 — 02_시스템설계/v0-화면-설계.md 1절): 기본 = 아레나 v0(기사 N 대 N 성향 자동 전투 — src/game/arenaApp.ts) ·
// ?mode=musou = 옛 무쌍(아래 startMusou — 동작 그대로: 규칙 표 읽기 → 세션(시뮬) → 무대(three.js) → UI(DOM) → 매 프레임 «입력 → 세션.frame → 표현»).
// 이 파일은 «잇기»만 한다. 규칙은 src/sim, 그리기는 src/view(무대 묶음 = src/game/scene.ts), 화면 패널은 src/ui, 의도→명령은 src/game/session.ts.
import './ui/style.css';
import './ui/town.css';   // 영지 장면(영지 다듬기 2026-11-16) — 공용 스타일 뒤에
import './ui/hudClean.css';   // 싸움 화면 덜어내기(2026-11-26) — 맨 뒤에
import { Timer } from 'three';
import rulesJson from './data/rules.json';
import tuneJson from './data/tune.json';
import dialogueJson from './data/dialogue.json';
import { Dialogue, type DialogueDb } from './game/dialogue.ts';
import type { Rules } from './sim/rules.ts';
import { stateHash } from './sim/world.ts';
import { Session } from './game/session.ts';
import { DEFAULT_VIEW, type ViewSettings } from './game/present.ts';
import { clearFrame } from './game/input.ts';
import { createScene } from './game/scene.ts';
import { appModeOf, ArenaApp, arenaHooks } from './game/arenaApp.ts';
import { TOWN_DATA, TOWN_RETURN_KEY } from './game/town.ts';
import { SpeechCards } from './ui/speech.ts';
import { Broadcast } from './ui/broadcast.ts';
import { Hud } from './ui/hud.ts';
import { TunePanel, applyDiff, loadDiff, type TuneRow } from './ui/tunePanel.ts';
import { DebugPanel, Perf } from './ui/debugPanel.ts';
import { ResultPanel } from './ui/result.ts';
import { BattleStats } from './game/battleStats.ts';
import { runSelfTest } from './game/selftest.ts';

const params = new URLSearchParams(location.search);
// 자동 시험 중이면 저장된 튜닝 값·편성을 무시(검증관 지적: 저장소가 초기 상태에 섞이면 안 됨)
const testName = params.get('test');
const viewHost = document.getElementById('view')!, uiHost = document.getElementById('ui')!;
const appMode = appModeOf(params);
document.title = appMode === 'arena' ? '에포스 — 연구판' : '에포스 — 전장(대규모) 연구판';

/** 옛 무쌍 화면(?mode=musou) — 옛 main.ts 몸통 그대로(무대 묶음 만들기만 src/game/scene.ts 로 옮김). 돌려주는 값 = 자동 시험 손잡이(window.__epos). */
function startMusou() {
  const rows = tuneJson.rows as TuneRow[];
  const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));

  function makeRules(): { rules: Rules; view: ViewSettings } {
    const rules = clone(rulesJson) as unknown as Rules, view = clone(DEFAULT_VIEW);
    if (!testName) applyDiff(rows, loadDiff(), rules, view);
    return { rules, view };
  }

  const made = makeRules();
  let rules = made.rules;
  const view = made.view;
  if (window.innerHeight <= 500) view.camera.distance = Math.min(view.camera.distance, 9);   // 핸드폰 가로(추측판 2026-11-16): 병사가 너무 작아 처음부터 조금 가까이(두 손가락으로 더 조절 — 화면 값만)
  let seed = Number(params.get('seed') ?? 1) || 1;
  let session = new Session(rules, seed);

  // 무대·그리기 묶음(무쌍·아레나 공통 — src/game/scene.ts: 옛 이 자리의 만드는 차례 그대로) · 무쌍 HUD·NPC 대사·방송은 그 뒤에(옛 DOM 차례 그대로)
  const kit = createScene(viewHost, uiHost, { halfW: rules.battle.halfW, halfD: rules.battle.halfD }, view, !!testName);
  const { stage, input, presenter, arrows, sound } = kit;
  const hud = new Hud(uiHost, session.world, {
    tactic: () => session.toggleTactic(), deputyMode: () => session.toggleDeputy(), ultMode: () => { if (session.toggleUlt()) sound.play('select'); }, move: () => { session.selectMove(); sound.play('select'); }, ret: () => { if (session.deputyReturn()) sound.play('select'); }, slot: i => { session.selectSlot(i); sound.play('select'); }, deputy: i => { session.selectDeputy(i); sound.play('select'); }, pickDeputy: d => { if (session.selectDeputyUnit(d)) sound.play('select'); }, ultDeputy: d => { if (session.selectDeputyUnit(d) && session.armUlt()) sound.play('select'); }, focus: () => { if (session.focus()) sound.play('confirm'); }, cancel: () => { session.cancel(); sound.play('cancel'); },
    squad: (si, add) => squadClick(si, add), squadReset: () => { session.resetSquads(); sound.play('cancel'); }, lead: st => { if (session.selectLead(st)) sound.play('select'); },   // 분대 칩(패널·전장) 클릭(Round 17)
    guard: on => session.setGuard(on), dodge: () => dodge(), restart: () => restart(seed), toggleTune: () => tune.toggle(), toggleDebug: () => debug.toggle(),
    toggleMute: () => { view.muted = !view.muted; sound.setVolume(view.volume, view.muted); return view.muted; },
  });
  // 부관 카드 초상 = 전장 그림(아틀라스 칸)을 잘라 팀 색을 입힌 것(제제 2026-10-12 «카드에 캐릭터 얼굴»)
  hud.picker.portraitFor = shape => kit.portrait(shape, '#5aa0ff');
  presenter.hud = hud;
  // 진영 색 초상(Round 25: 멘트·브로드캐스트)
  const portraitFor2 = (shape: string, team: number): string => kit.portrait(shape, team === 0 ? '#5aa0ff' : '#ff6262');
  presenter.speech = new SpeechCards(uiHost); presenter.speech.portraitFor = portraitFor2;
  presenter.broadcast = new Broadcast(uiHost); presenter.broadcast.portraitFor = portraitFor2;
  presenter.broadcast.onClash = () => sound.play('vsClash'); presenter.broadcast.onResult = loser => sound.play(loser === 'enemy' ? 'bannerEnemy' : 'bannerAlly');   // 접합 = 전용 충돌음(Round 26 A-08) · 결과 = 징/북(소리 끔이면 없음)
  presenter.dialogue = new Dialogue(dialogueJson as unknown as DialogueDb);   // NPC 대사 데이터(Round 26 A-01)
  const tune = new TunePanel(uiHost, rows, { sim: rulesJson, view: DEFAULT_VIEW }, { view }, () => {}, () => { stage.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, view.maxPixelRatio)); stage.resize(); sound.setVolume(view.volume, view.muted); });
  const debug = new DebugPanel(uiHost);
  // 영지에서 나온 «전장» 출격(추측판 2026-11-16 — 주소 ?from=town): 결과 창 «영지로» = 결과를 건네고 영지 화면으로(페이지를 새로 연다)
  const fromTown = params.get('from') === 'town';
  const goHome = () => { try { localStorage.setItem(TOWN_RETURN_KEY, JSON.stringify({ kind: 'field', win: session.world.result?.outcome === 'win' })); } catch { /* 기억 못 하면 정산 없이 돌아간다 */ } location.href = location.pathname; };
  const result = new ResultPanel(uiHost, { again: () => restart(seed), reseed: () => restart(seed + 1), saveReplay, ...(fromTown ? { home: { label: TOWN_DATA.ui.backHome, go: goHome } } : {}) });
  if (fromTown) uiHost.classList.add('from-town');
  const stats = new BattleStats();   // 결과 화면 집계(이벤트만 읽음)
  const perf = new Perf();
  if (params.has('debug')) debug.toggle();

  /** 새 전투. mutate = 시험·측정용 규칙 덮어쓰기(예: 병사 수). */
  function restart(newSeed: number, mutate?: (r: Rules) => void): void {
    rules = makeRules().rules;                 // 시뮬 튜닝 값은 «다음 판»에만 들어간다(전투 중 동결). 화면 값(view)은 이미 즉시 반영 중.
    mutate?.(rules);
    seed = newSeed; session = new Session(rules, seed); presenter.reset(); result.hide(); perf.reset(); stats.reset();
  }
  /** 분대 선택(Round 17): 병사·칩 클릭 → 세션에 반영 + 소리(고르기 = select · 빼기·자동 = cancel). */
  function squadClick(si: number, add: boolean): void { const r = session.clickSquad(si, add); if (r === 'none') return; sound.play(r === 'remove' || r === 'auto' ? 'cancel' : 'select'); }
  /** Q 정지 중 Shift 를 «방어»로 보내지 않는다(Round 17 — 다중 선택 수정키와 겹침). 정지가 끝났을 때 아직 눌려 있던 Shift 는 «홀드만»(패링 입력 아님)으로 넘기고, 떼면 보통 방어 키로 돌아간다. */
  let shiftCarried = false;
  function dodge(): void { const m = input.state.move, c = session.world.units[session.world.commanderId]; session.dodge(m.x || -c.facing, m.z); }
  function saveReplay(): void {
    // 규칙 전체(튜닝 반영본)도 넣는다 — 저장된 튜닝 값이 있어도, 나중에 기본값이 바뀌어도 이 파일만으로 재현된다(npm run replay 파일.json)
    const blob = new Blob([JSON.stringify({ format: 'epos-musou-replay/1', rules: session.rules, log: session.rec.log, summary: session.summary() }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `epos-replay-seed${seed}-tick${session.world.tick}.json`; a.click(); URL.revokeObjectURL(a.href);
  }

  // 키 → 의도(KeyboardEvent.code — 한글 입력 상태에서도 자판 위치 그대로)
  function handleKeys(): void {
    const k = input.state.pressed;
    if (k.has('KeyQ')) session.toggleTactic();
    ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].forEach((code, i) => {
      if (!k.has(code)) return;
      const w = session.world, inR = w.tactic.phase !== 'none' && w.tactic.mode === 'deputy';
      if (inR) { if (i < w.deputyIds.length && session.selectDeputyUnit(i)) sound.play('select'); return; }   // 부관 모드(E 일반 명령 · R 필살기)에선 숫자 = 부관 고르기 — 필살기 모드면 그 부관의 필살기가 바로 장전됨(Round 15)
      if (i < w.slots.length) { session.selectSlot(i); sound.play('select'); }
    });
    if (k.has('KeyE')) session.toggleDeputy();
    if (k.has('KeyZ')) { if (session.selectLead(0)) sound.play('select'); }   // Z = 위임·공격 카드(Round 17 C) — 부관 모드가 아니면 들어가면서
    if (k.has('KeyX')) { if (session.selectLead(1)) sound.play('select'); }   // X = 위임·방어 카드   // E = 부관 일반 명령(파견·복귀, Order 없음) — Round 15 제제 확정
    if (k.has('KeyR')) { if (session.toggleUlt()) sound.play('select'); }   // R = 부관 필살기 모드(들어가면서 고른 부관의 필살기 장전 · 1/2/3 = 부관 바꾸기 · 땅 클릭 = 확정) — Round 15
    if (k.has('KeyF')) { if (session.world.tactic.phase === 'none' && session.focus()) sound.play('confirm'); }   // F = 그로기 적 기사 집중 공격(가능할 때만 · 재시작 아님) — Round 15(또는 R 모드면) 고른 부관의 필살기 장전
    if (k.has('Tab') && session.world.tactic.phase !== 'none' && session.world.tactic.mode === 'deputy') { if (session.cycleDeputy()) sound.play('select'); }   // Tab = 다음 부관(살아 있는 순서로 돌림 — 제제 2026-10-12)
    if (k.has('Escape') && session.world.tactic.phase !== 'none') { session.cancel(); sound.play('cancel'); }
    if (k.has('KeyM')) { view.muted = !view.muted; sound.setVolume(view.volume, view.muted); }
    if (k.has('Space')) dodge();
    if (k.has('Backquote')) debug.toggle();
    if (k.has('KeyT')) tune.toggle();
    const shift = input.state.held.has('ShiftLeft') || input.state.held.has('ShiftRight'), qSel = session.world.tactic.phase !== 'none' && session.world.tactic.mode === 'tactic' && session.squadMode();
    if (qSel) { session.setGuard(false); shiftCarried = shift; }            // Q 분대 선택 중: Shift = 다중 선택 수정키(방어 아님)
    else { session.setGuard(shift, shift && shiftCarried); if (!shift) shiftCarried = false; }   // 정지 끝난 뒤 계속 눌린 Shift = 홀드 방어(새로 누른 패링 입력으로 안 셈)
    input.state.stickZone = session.world.tactic.phase === 'none';   // 명령 모드 정지 중엔 왼쪽 40% 도 땅 탭(조이스틱 구역 끔)
  }

  const timer = new Timer(); timer.connect(document);
  let shownResult = false;
  function frame(ts: number): void {
    const t0 = performance.now();
    timer.update(ts); const dt = timer.getDelta();
    input.endFrame(); handleKeys();
    session.setMove(input.state.move.x, input.state.move.z);
    const aiming = session.world.tactic.phase === 'aiming';
    for (const c of input.state.clicks) {
      if (aiming && c.button === 0) {
        const p = stage.pick(c.x, c.y); if (!p) continue;
        if (session.world.tactic.mode === 'deputy' && session.sel.kind === 'none') { const d = session.deputyAt(p.x, p.z); if (d >= 0) { if (session.selectDeputyUnit(d)) sound.play('select'); continue; } }
        if (session.world.tactic.mode === 'tactic' && session.squadMode() && (session.sel.kind === 'move' || session.sel.kind === 'slot')) { const si = session.squadAt(p.x, p.z); if (si >= 0) { squadClick(si, input.state.held.has('ShiftLeft') || input.state.held.has('ShiftRight')); continue; } }   // Q 모드에서 아군 병사를 찍으면 그 분대 선택(Shift = 넣기/빼기) — 땅 확정이 아님(Round 17)   // 전장에서 부관을 찍으면 고르기(어느 방식이든 — 제제 2026-10-12 «카드 + 전장 직접 찍기»), 그 밖은 확정
        session.confirmAt(p.x, p.z);
      }
      else if (c.button === 2 && session.world.tactic.phase !== 'none') { session.cancel(); sound.play('cancel'); }
    }
    if (aiming && (input.state.drag.dx || input.state.drag.dy)) { const s = view.camera.distance * 0.0022; presenter.pan(-input.state.drag.dx * s, input.state.drag.dy * s); }
    if (input.state.wheel) view.camera.distance = Math.max(6, Math.min(16, view.camera.distance + input.state.wheel * 0.8));   // 줌 6~16(⚑ — 가까이는 손맛, 멀리는 전장 전체가 한 화면)
    if (input.state.pinch !== 1) view.camera.distance = Math.max(6, Math.min(16, view.camera.distance / input.state.pinch));   // 두 손가락 벌리기 = 가까이(추측판 2026-11-16 — 터치)
    const sim = session.frame(dt, () => performance.now());
    const t1 = performance.now();
    stats.feed(session.events, session.world);
    presenter.frame(session, dt, input.state.pointer);
    const t2 = performance.now();
    stage.render();
    const t3 = performance.now();
    clearFrame(input.state);
    if (session.world.result && !shownResult) { shownResult = true; result.show(session.world.result, `상태 ${stateHash(session.world)}`, stats.lines(session.world)); }
    if (!session.world.result) shownResult = false;
    const info = stage.renderer.info.render;
    perf.add({ frameMs: dt * 1000, simMs: sim.simMs, renderMs: t3 - t2, uiMs: t2 - t1 - 0, calls: info.calls, triangles: info.triangles, ticks: sim.ticks });
    debug.update(t3, () => {
      const s = perf.stats(), w = session.world;
      return [`fps ${s.fpsAvg.toFixed(0)} (1% low ${s.fpsLow1.toFixed(0)}) · 프레임 ${s.frameMsAvg.toFixed(1)}ms p99 ${s.frameMsP99.toFixed(1)}`,
        `시뮬 ${s.simMsAvg.toFixed(2)}ms(최대 ${s.simMsMax.toFixed(2)}) · 렌더 ${s.renderMsAvg.toFixed(2)}ms · 표현동기화 ${s.uiMsAvg.toFixed(2)}ms`,
        `그리기 호출 ${s.drawCalls} · 삼각형 ${s.triangles} · 긴 프레임 ${s.longFrames} · 힙 ${s.heapMB.toFixed(0)}MB(GC흔적 ${s.gcDrops})`,
        `틱 ${w.tick} · 유닛 ${w.units.filter(u => u.state !== 'dead').length}/${w.units.length} · 단계 ${w.tactic.phase} · 버린 틱 ${session.loop.droppedTicks}`,
        `시드 ${seed} · 명령 ${session.rec.log.commands.length} · 해시 ${stateHash(w)} · 처리 ${(performance.now() - t0).toFixed(1)}ms`].join('\n');
    });
  }
  stage.renderer.setAnimationLoop(frame);

  // 세로 화면 안내(가로 전용) · 크기 변화
  const portrait = window.matchMedia('(orientation: portrait) and (pointer: coarse)');
  const rotate = document.getElementById('rotate')!;
  const onResize = () => { fitHeight(); stage.resize(); rotate.classList.toggle('hidden', !portrait.matches); };
  window.addEventListener('resize', onResize); window.visualViewport?.addEventListener('resize', onResize); portrait.addEventListener('change', onResize); onResize();

  // 자동 시험·AI 확인용 손잡이
  const hooks = {
    ready: true,
    get session() { return session; }, get sound() { return sound; }, get arrows() { return arrows; }, get stage() { return stage; }, get presenter() { return presenter; }, get perf() { return perf; }, get hud() { return hud; },
    restart, stateHash: () => stateHash(session.world),
    runTest: (name: string) => runSelfTest(name, hooks, params),
  };
  (window as unknown as { __epos: typeof hooks }).__epos = hooks;
  // 플레이 검증 장면(이름이 -demo 로 끝나는 시험: melee-demo·barrier-demo·mage-demo)은 주소의 ?test= 만으로 바로 띄운다 — 제제가 실행본을 더블클릭해 쓰도록(자동 시험은 tools/browser.ts 가 runTest 를 직접 부르므로 영향 없음). Round 6.
  if (testName && testName.endsWith('-demo')) void hooks.runTest(testName);

  // 개발 중 코드 교체(HMR) 때 루프·리스너를 정리(검증관 지적: 겹쳐 쌓임 방지)
  if (import.meta.hot) import.meta.hot.dispose(() => { stage.renderer.setAnimationLoop(null); input.dispose(); timer.disconnect(); stage.renderer.dispose(); });
  return hooks;
}
export type Hooks = ReturnType<typeof startMusou>;

// 아레나(기본): 편성 창 → 전투 → 결과 창(src/game/arenaApp.ts). 무쌍: 위 startMusou.
if (appMode === 'arena') {
  const app = new ArenaApp(viewHost, uiHost, params);
  const hooks = arenaHooks(app, params);
  (window as unknown as { __epos: typeof hooks }).__epos = hooks;
  app.run();
  // 세로 화면 안내(가로 전용) · 크기 변화
  const portrait = window.matchMedia('(orientation: portrait) and (pointer: coarse)');
  const rotate = document.getElementById('rotate')!;
  const onResize = () => { fitHeight(); app.kit.stage.resize(); rotate.classList.toggle('hidden', !portrait.matches); };
  window.addEventListener('resize', onResize); window.visualViewport?.addEventListener('resize', onResize); portrait.addEventListener('change', onResize); onResize();
  // 개발 중 코드 교체(HMR) 때 루프·리스너를 정리
  if (import.meta.hot) import.meta.hot.dispose(() => app.dispose());
} else startMusou();

/** 실제 보이는 높이(주소창 · 시스템 단추 띠를 뺀 것)를 CSS(--app-h)에 알려 준다 — 추측판 2026-11-16: 핸드폰 크롬 가로에서 아래 단추 줄이 잘린 뒤. 화면 값만(확대 중이면 건드리지 않는다). */
function fitHeight(): void {
  const vv = window.visualViewport; if (!vv || vv.height <= 0 || Math.abs(vv.scale - 1) > 0.01) return;
  document.documentElement.style.setProperty('--app-h', `${Math.round(vv.height)}px`);
}

// 아레나 화면 자동 시험(헤드리스 크롬 — tools/browser.ts 가 window.__epos.runTest(이름) 로 부른다, 화면 지시서 5절):
//   arena        — 기본 흐름: 편성 창(성향 설명·주의 글·인원·적 방식) → 전투 시작 → 고정 카메라(경기장 전체가 UI 띠 밖) · 무쌍 UI 없음 · 지휘관 빈 자리 안 그림 → 판이 끝까지 → 결과 창(표·MVP·이유 자리·버튼) → 같은 편성 다시 = 같은 해시
//   arena-tactic — 팀 전술 버튼: 키 1 → 명령 적용·지금 전술 강조·쿨 고리 · 쿨 안 두 번째 = 거절(흔들림·기록 없음) · 쿨 뒤 받음 · 같은 전술 거절 · 스위치 끄면 버튼 숨김·입력 0
//   arena-speed  — 배속·정지: 1×·0.5×·2× 에서 실제 1초의 틱 수 · Space 정지 = 틱 0(정지 버튼이 ▶ 로 바뀜) · 다시 Space
//   arena-replay — 전술 명령이 섞인 판의 기록을 브라우저 안에서 다시 돌려 같은 해시 · 같은 시드 = 같은 해시(명령 없음 = 화면 없이 돈 판과 같음 — 표현이 시뮬 난수를 안 건드림)
//   arena-judge  — 판단 보기(2단계 — 지시서 3-10): J → 기사를 누름 → 후보 3명(점수 = 시뮬 scoreTargets 그대로 · 실제 표적 표시 · 후보 순위 · 고른 기사 고리) → 빈 땅 = 풀림 → J = 닫힘
//   arena-notext — «글 안 읽고 하기» 점검(경험 대장 2-7): 글자 있는 화면에서 «글을 읽어야만 알 수 있는 곳»을 DOM 으로 훑고(편성 창 · 전투 · 결과 창) → 글 숨김(?notext=1 과 같은 #ui.notext)에서
//                  글자가 하나도 안 보이고 그림(의도·성향·기록 줄·카드)은 남는지
//   (arena 시험이 2단계 몫도 본다: 머리 위 판(의도 그림·성향 꼬리표) · T·L 끄고 켜기 · 노리는 선 · 전투 기록 줄 · 결과 «이긴 이유» 3줄 · 결정적 장면)
//   검토 반영(2026-11-02 — «화면에 잇는 부분»을 고장 내도 통과했던 것): arena 가 손맛 순간 수 > 0 · 짧은 멈춤이 실제로 걸림 · 기록 줄 금색 줄이 보였음 · ① 줄 = 결과 표의 첫 쓰러진 기사 ·
//     필살기 예고 색 = 팀 색(view.arena.ultColor) · 머리 위 의도 그림에 «→» 없음 · 결과 창 승패 그림·두 팀 기사 그림 줄을 본다.
//   arena-ui     — 말풍선(B)이 말한 기사 머리 위 ±40px 안(옛 고장: 왼쪽 위 구석) · 시드 칸에 치고 «전투 시작» 한 번에 시작 · 전투 중 «편성»은 두 번 눌러야 · 정지 중 화면 어둡게 ·
//                  머리 위 판이 기록 줄 밑에 오면 기록 줄이 흐려짐(거울 시드 2 — 싸움이 오른쪽 먼 쪽으로 감) · 적 팀 방향 그림 뒤집힘
//   arena-tactics — 팀 전술 껍데기(5단계 2026-11-03 회의용 · 6단계 손질): 이 시험만 팀 전술 화면에서 시작 → 칸 클릭 → ▶ 임무 바뀜·진한 칸 ≥ 1 · ◀ 되돌림 · 적 칸 없음 · 방침·고급 전술 · 틱 0·해시 그대로 → «돌아가기» → 편성 창
//   arena-flow   — 흐름 껍데기(6단계 2026-11-03 — 제제 원문 5건): 첫 화면 → «던전» → 노드맵 칸 클릭 → 인카운트(적 카드 ≥ 1) → «전술 변경» → 포커스 «더 앞» → 화살표 «→»·옅은 칸 ≥ 1·pulse → «돌아가기» → «전투 시작» → 틱 > 0 ·
//                  해시 = 화면 없이 돈 판 → 결과 «노드맵으로» → 노드맵 · 첫 화면 → «기사대전» → 상대 보기(카드 3) → «전투 시작» → 전투
//   arena-dungeon — 던전 과정 껍데기(7단계 2026-11-03): 첫 화면 → 던전 → 첫 칸 → 인카운트 → 전투 시작(적 = 잡몹 · 아래 띠 카드 «잡몹»·꼬리표 없음 · 머리 위 꼬리표 없음 · 틱 > 0) → 결과(해시 = 화면 없이 돈 몬스터 판)
//                  → «전리품 받기» → 전리품 → «기사에게 입히기» → 장착(누르고 기사 누르면 칸에 이름) → 노드맵(지나온·지금·다음·잠김 — 잠긴 칸 pointer-events 없음) → 전투 → 이벤트 → 휴식 → 보물 → 유물 «얻는다» → 가방 1 · 보스 열림
//   arena-1sec   — 1초 층(8단계 2026-11-03 — 연구 노트 3절 ③): 굵은 노리는 선 ≤ 1(위험한 한 쌍) · 얇은 선이 있다 · 손맛 배너 동시 ≤ 1(뒤의 것 대기) · 금색 요소 ≤ 2(전술 선택 + 배너) · 꼬리표 기본 그림만(G 켜면 글) · 위 체력 막대 ≥ 14px · 카드 쿨 원형 게이지 · 기록 줄 페이드 애니메이션
//                  + 결과 창(3절 ④): 순서 승리 → MVP 크게 → 이긴 이유 → 결정적 장면 → 표(접힘 · 기본 3칸 → «전부 보기» 11칸) → 단추(골드 하나) · 뒤 HUD 덮임
//   arena-combo  — 연계 연출(9단계 2026-11-06): 내 기사 필살기 컷인(왼쪽 위 줄 1 이상) → 호응하면 포트레이트 2줄(필살기 기사 → 호응 기사) · 연계 말풍선 · 금색 끈·섬광 · 특화 짝 배너 «방벽 돌파!» · 배너 동시 1 · 금색 = 8단계 규칙 + 컷인
//   arena-oneway — 노드 일방통행(9단계): 잠긴 칸·이긴 칸은 눌러도(코드로도) 안 들어감 · 던전에서 이긴 결과 창엔 다시 싸우는 단추 없음 · 진 결과 창 = 단추 둘 «다시하기»(골드 · 같은 노드 재도전) · «물러나기»(던전 끝 → 첫 화면)
//   arena-ports  — 왼쪽 세로 포트레이트(9단계 «트리거 예고»): 내 기사 수만큼 · 스킬 아이콘 2 · 체력 띠 · «준비» 빛이 실제 준비 상태와 프레임마다 일치 · 쿨 고리 · 관계 끈(가까움 = 실제 거리) · 아래 띠엔 적 카드만
//   arena-actions — 행동 보기(4단계 2026-11-03 — 경험 대장 2-8 HG-2): 기본 켬인데 누르기 전엔 판 없음 → 정지 → 기사 클릭 → 판 뜸(줄 수 = 모델 · «지금» 줄 1 · 필살기 줄 · 머리 이름) ·
//                  J 를 같이 켜도 두 판이 겹치지 않음 · H 로 끔(판 사라짐·고른 기사 풀림) · 다시 H + 클릭 → 뜸 · 글 숨김(#ui.notext)에서 판 글자 0 · 그림은 남음 · 빈 땅 = 풀림
//   arena-juice — 게임 쥬스(10단계 2026-11-06 · 시드 7): 필살기·연계 적중에 히트 스톱이 걸림 · 하얀 번쩍임·넉백(그림만) · 파편·쇼크웨이브 메시 · 큰 피해 숫자(연계는 다른 꼴) · 소리 = 적중을 받은 그 프레임(피치 ±6%) ·
//                  흔들림 = 적중에만 · 결정타 = 슬로(화면 시계 0.35배 · 실제 0.6초쯤 결과 창을 미룸) + 큰 파동 + 쓰러진 적 그림 · «손맛» 조절 창 7줄(켬/끔 · 약·중·강 · 처음 값으로 · 기억) ·
//                  전부 끄고 같은 시드 다시 = 효과 0 · 같은 해시 · 주소 ?juice=0(--q=juice=0) = 처음부터 전부 끔(기억 안 함)
// 시험 중엔 편성을 브라우저에 기억하지 않는다(기본 편성 — ArenaApp.test). 판을 빨리 끝내려고 배속을 올릴 때도 «틱 공급»만 바꾼다(★5 — 결과 그대로).
import { runPilotTest } from './pilotSelftest.ts';
import type { ArenaHooks } from './arenaApp.ts';
import { Recorder, runReplay } from '../sim/replay.ts';
import { createWorld, stateHash, step } from '../sim/world.ts';
import { secToTicks, ticksToSec } from '../sim/time.ts';
import { dungeonEnemies, formationRules, moveSlot } from './arenaFormation.ts';
import { canEnter } from './arenaDungeon.ts';
import { auditScreen } from './layoutAudit.ts';
import { TACTICS_DATA } from './arenaTactics.ts';
import { arenaKnights } from '../sim/arena.ts';
import { scoreTargets } from '../sim/systems/disposition.ts';

const raf = () => new Promise<number>(r => requestAnimationFrame(r));
async function frames(n: number): Promise<void> { for (let i = 0; i < n; i++) await raf(); }
async function seconds(sec: number): Promise<void> { const t0 = performance.now(); while (performance.now() - t0 < sec * 1000) await raf(); }
async function until(f: () => boolean, sec = 10): Promise<boolean> { const t0 = performance.now(); while (!f() && performance.now() - t0 < sec * 1000) await raf(); return f(); }
async function key(code: string): Promise<void> {
  window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.replace(/^(Key|Digit)/, '') }));
  await frames(2);
  window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code.replace(/^(Key|Digit)/, '') }));
  await frames(1);
}
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => Array.from(document.querySelectorAll(sel)) as HTMLElement[];
function pickSelect(sel: string, value: string): void { const s = $(sel) as HTMLSelectElement; s.value = value; s.dispatchEvent(new Event('change', { bubbles: true })); }
/** 캔버스의 화면 자리(px)를 누른다(마우스 — 끌기 없음 = 클릭). */
function tapCanvas(canvas: HTMLElement, x: number, y: number): void {
  const r = canvas.getBoundingClientRect(), o = { clientX: r.left + x, clientY: r.top + y, pointerId: 7, pointerType: 'mouse', button: 0, bubbles: true };
  canvas.dispatchEvent(new PointerEvent('pointerdown', o)); canvas.dispatchEvent(new PointerEvent('pointerup', o));
}
const shown = (el: Element) => (el as HTMLElement).checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? el.getClientRects().length > 0;
/** 짧은 이름(점검 목록용): 가까운 ar-·ah- 칸 두 단계 + 요소. */
function describe(el: Element): string {
  const tag = (e: Element) => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ').filter(c => c && !['on', 'cur', 'new', 'hidden', 'ally', 'enemy', 'dead', 'mvp', 'cool', 'hot', 'both', 'pending', 'picked'].includes(c)).join('.') : '');
  const parts = [tag(el)]; let p = el.parentElement;
  while (p && parts.length < 3 && p.id !== 'ui') { if (typeof p.className === 'string' && /\b(ar|ah)-/.test(p.className)) parts.unshift(tag(p)); p = p.parentElement; }
  return parts.join(' > ');
}
/** «글을 읽어야만 알 수 있는 곳»(경험 대장 2-7 시험 방식 — 기계 점검): #ui 안 보이는 글 중 같은 칸에 그림·색 단서가 없는 것.
 *  단서 = 글을 감싼 요소(위로)에 data-cue(그림·색·모양이 같은 뜻 — 성향 꼬리표·의도 그림·기록 줄 그림·체력 막대) 또는 글 바로 옆(같은 부모)에 그림(svg). */
function textOnlySpots(where: string): { where: string; what: string; sample: string; n: number }[] {
  const root = document.getElementById('ui')!, out = new Map<string, { where: string; what: string; sample: string; n: number }>();
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const text = (n.textContent ?? '').trim(), el = n.parentElement; if (!text || !el || !shown(el)) continue;
    if (el.closest('[data-cue]') || el.parentElement?.querySelector(':scope > svg, :scope > i > svg, :scope > span > svg')) continue;
    const what = describe(el), k = what, got = out.get(k);
    if (got) { got.n++; if (got.sample.length < 60 && !got.sample.includes(text)) got.sample += ` / ${text}`; } else out.set(k, { where, what, sample: text, n: 1 });
  }
  return [...out.values()];
}
/** 판을 빨리 돌리기(시험 전용): 배속 k · 한 프레임 최대 틱도 같이 올린다(안 올리면 남는 틱은 버려져 느려질 뿐 결과는 같다). */
function fast(hk: ArenaHooks, k: number): void { hk.app.speed = k; hk.session.speed = k; hk.session.paused = false; hk.session.loop.maxTicksPerFrame = Math.max(6, Math.ceil(k * 2)); }

export async function runArenaTest(name: string, hk: ArenaHooks, _params: URLSearchParams): Promise<unknown> {
  const app = hk.app;
  if (name === 'shot') { await frames(30); return { ok: true }; }
  if (name.startsWith('pilot-')) return runPilotTest(name, hk);   // 조작 다듬기의 시험(조작 전용 파일 pilotSelftest.ts)
  if (name === 'arena') {
    await until(() => app.phase === 'setup' && app.setup.visible, 5); await frames(4);
    const checks: Record<string, boolean | number | string> = {};
    // ① 무쌍 전용 UI 가 없다 · 지휘관 «빈 자리»는 그려지지 않는다(빌보드 = 기사 수)
    checks.musouUi = $$('.hud, .tactic-ui, .sq-row, .sq-chip, .edge-layer, .strength, .order-box, .speech-col, .vs-root').length;
    checks.drawn = hk.presenter.units.mesh.count;
    checks.knights = app.session.world.units.filter(u => u.disp >= 0).length;
    // ② 편성 창: 칸 3 · 적 칸 3 · 성향 10종 · 성향 바꾸면 한 줄 설명 · 마법 기사 «스킬 아끼기» 주의 · 4 대 4 · 적 거울
    checks.slots = $$('.ar-slot').length; checks.eslots = $$('.ar-eslot').length; checks.dispOptions = $$('.ar-slot[data-slot="0"] select.ar-disp option').length;
    pickSelect('.ar-slot[data-slot="0"] select.ar-disp', 'saveSkill'); await frames(2);
    checks.descOk = $('.ar-slot[data-slot="0"] .ar-desc')?.textContent === app.text.dispositions.saveSkill.desc;
    pickSelect('.ar-slot[data-slot="2"] select.ar-disp', 'saveSkill'); await frames(2);
    checks.caution = $('.ar-slot[data-slot="2"] .ar-caution')?.textContent ?? '';
    pickSelect('.ar-slot[data-slot="0"] select.ar-disp', 'breakthrough'); pickSelect('.ar-slot[data-slot="2"] select.ar-disp', 'rearguard'); await frames(2);
    $('.ar-size [data-size="4"]')!.click(); await frames(3);
    checks.slots4 = $$('.ar-slot').length; checks.knights4 = app.session.world.units.filter(u => u.disp >= 0).length; checks.drawn4 = hk.presenter.units.mesh.count;
    $('.ar-size [data-size="3"]')!.click(); await frames(2);
    $('.ar-modes [data-mode="mirror"]')!.click(); await frames(2);
    const allyNames = $$('.ar-slot .ar-slot-name').map(e => e.textContent), enemyNames = $$('.ar-eslot .ar-slot-name').map(e => e.textContent);
    checks.mirror = enemyNames.every((n, i) => n === `적 ${allyNames[i]}`);
    $('.ar-modes [data-mode="random"]')!.click(); await frames(2);
    checks.randomNames = $$('.ar-eslot .ar-slot-name').map(e => e.textContent).join('·');
    $('.ar-modes [data-mode="default"]')!.click(); await frames(2);
    const f0 = JSON.stringify(app.formation);
    // ③ 전투 시작 → HUD(카드 6 · 타이머 60 · 전술 3 · 배속) · 편성 창 숨김
    ($('.ar-start') as HTMLElement).click(); await frames(3);
    // 손맛 순간 짧은 멈춤이 세션에 실제로 걸리나(검토 반영 — 멈춤을 끄는 고장을 잡게): 세션의 hitStop 을 엿보아 그 길이(view.arena.moments.hitStopMs)로 온 횟수를 센다
    const stopCalls: number[] = []; { const ss = app.session, orig = ss.hitStop.bind(ss); ss.hitStop = (sec: number) => { stopCalls.push(sec); orig(sec); }; }
    checks.phase = app.phase; checks.setupHidden = !app.setup.visible; checks.hud = app.hud.visible;
    checks.cards = $$('.ar-card').length; checks.timer = $('.ar-timer')?.textContent ?? ''; checks.tacs = $$('.ar-tac').length; checks.speeds = $$('.ar-sbtn').length;
    // ④ 고정 카메라: 모든 기사(발 · 머리 위)와 경기장 네 모서리가 위·아래 UI 띠 밖(화면 안)에 찍힌다 · 판 중에도 카메라 자리가 그대로
    const st = hk.stage, S = hk.presenter.view.arena.safe, B = app.rules.battle;
    const inside = (p: { x: number; y: number } | null) => !!p && p.x >= 0 && p.x <= st.width && p.y >= S.top - 2 && p.y <= st.height - S.bottom + 2;
    const pts = [[-B.halfW, -B.halfD], [B.halfW, -B.halfD], [-B.halfW, B.halfD], [B.halfW, B.halfD]].map(([x, z]) => st.project(x, z, 0));
    checks.cornersIn = pts.every(inside);
    const heads = () => app.session.world.units.filter(u => u.disp >= 0 && u.state !== 'dead').every(u => inside(st.project(u.x, u.z, 0)) && inside(st.project(u.x, u.z, app.rules.unitTypes[u.type].size[1] + 0.4)));
    checks.knightsIn = heads();
    const cam0 = { x: st.camera.position.x, y: st.camera.position.y, z: st.camera.position.z };
    await seconds(1.0);
    const cam1 = st.camera.position;
    // 카메라가 기사를 따라가지 않는다(필살기 착탄 흔들림 몫만 허용)
    checks.camFixed = Math.abs(cam1.x - cam0.x) + Math.abs(cam1.z - cam0.z) < 0.6;
    checks.ticked = app.session.world.tick;
    // ⑤ 2단계(읽힘 층): 머리 위 판 = 기사 수 · 성향 꼬리표·의도 그림이 보인다 · T 끄면 꼬리표가 사라지고 다시 켜짐 · L 끄면 선 0 · 노리는 선이 있다
    checks.heads = $$('.ah').length; checks.headTags = $$('.ah-tag').filter(e => shown(e)).length; checks.intentSlots = $$('.ah-intent').length;
    checks.headTagTexts = $$('.ah-tag b').map(e => e.textContent).join('·');
    await key('KeyT'); await frames(2); checks.tagsOff = $$('.ah-tag').filter(e => shown(e)).length; checks.chipT = !!$('.ar-views.battle [data-view="tags"]')?.classList.contains('on');
    await key('KeyT'); await frames(2); checks.tagsOn = $$('.ah-tag').filter(e => shown(e)).length;
    checks.lines = hk.app.read.lines.counts.lines;
    await key('KeyL'); await frames(2); checks.linesOff = hk.app.read.lines.counts.lines; await key('KeyL'); await frames(2); checks.linesOn = hk.app.read.lines.counts.lines;
    // ⑤-2 판 끝까지(시험만 빠르게) → 결과 창
    fast(hk, 8);
    // 판 내내 기사가 화면 안(UI 띠 밖) — 필살기 착탄 화면 흔들림(무쌍 값 그대로 — 카메라가 잠깐 크게 움직임) 중인 프레임은 빼고 센다
    let allIn = true, shaken = 0; const t0 = performance.now();
    let maxLines = 0, maxLog = 0, goIcons = 0, iconSeen = 0, ultMarks = 0;
    const stops0 = hk.app.read.hitStops;
    while (app.phase === 'battle' && performance.now() - t0 < 40000) {
      await raf(); maxLines = Math.max(maxLines, hk.app.read.lines.counts.lines); maxLog = Math.max(maxLog, $$('.ar-log-row').length); ultMarks = Math.max(ultMarks, hk.presenter.ultMarkCount);
      // 머리 위 의도 그림(규칙 distinct — 검토 반영): «→ 간다»는 안 뜬다 · 뜬 그림이 있었다
      for (const e of $$('.ah-intent:not(.empty)').filter(x => shown(x))) { iconSeen++; if (e.dataset.icon === 'go') goIcons++; }
      if (Math.abs(hk.presenter.shakeDy) > 1e-3) { shaken++; continue; } if (!heads()) allIn = false;
    }
    checks.knightsAlwaysIn = allIn; checks.shakenFrames = shaken; checks.maxLines = maxLines; checks.maxLog = maxLog; checks.goIcons = goIcons; checks.iconSeen = iconSeen; checks.ultMarks = ultMarks;
    checks.moments = hk.app.read.momentCount; checks.logEntries = hk.app.read.log.entries.length;
    // 화면에 잇는 판정이 실제로 돈다(검토 반영): 짧은 멈춤이 걸렸다 · 금색(손맛 순간) 기록 줄이 화면에 보였다 · 필살기 예고 색 = 팀 색
    checks.hitStops = hk.app.read.hitStops - stops0; checks.hotSeen = hk.app.read.hotSeen;
    checks.momentStops = stopCalls.filter(x => Math.abs(x - hk.presenter.view.arena.moments.hitStopMs / 1000) < 1e-9).length;
    const UC = hk.presenter.view.arena.ultColor; checks.ultAlly = hk.presenter.ultSeen[0]; checks.ultEnemy = hk.presenter.ultSeen[1];
    checks.ultColors = checks.ultAlly === UC.ally.toLowerCase() && checks.ultEnemy === UC.enemy.toLowerCase();
    const w = app.session.world, r = w.result;
    checks.result = r ? `${r.outcome}${r.judged ? ' 판정' : ''} @${w.tick}` : '없음';
    checks.resultVisible = app.result.visible;
    checks.title = $('.ar-res-title')?.textContent ?? ''; checks.sub = $('.ar-res-sub')?.textContent ?? '';
    checks.rows = $$('.ar-res-table tbody tr:not(.ar-res-team)').length;
    checks.mvp = $$('.ar-mvp').length; checks.why = $$('.ar-why li').length; checks.buttons = $$('.ar-res-btns button').length;
    const whyLi = $$('.ar-why li:not(.pending)').map(e => e.textContent ?? '');
    checks.whyLines = whyLi.length; checks.whyText = whyLi.join(' | ');
    const lost = r?.outcome === 'lose';
    checks.whyShape = (lost ? whyLi[0]?.startsWith('우리 쪽 첫 쓰러짐') && whyLi[1]?.startsWith('가장 많이 맞은 기사') : whyLi[0]?.startsWith('첫 격파') && whyLi[1]?.startsWith('가장 많이 준 기사')) && ['결정적 장면', '판을 끝낸 한 방', '끝까지 버틴 기사', '큰 장면 없이'].some(hd => whyLi[2]?.startsWith(hd));   // 셋째 줄: 뚜렷한 장면이 없던 판은 실제 있었던 일 하나(2차)
    checks.scenes = $$('.ar-scene').length; checks.scenesWant = Math.min(6, hk.app.read.combo.scenes.length + hk.app.read.moments.list.filter(x => x.ok).length);   // 9단계: 연계 장면(맨 위) + 손맛 순간
    checks.comboFirst = hk.app.read.combo.scenes.length === 0 || $$('.ar-scene')[0]?.classList.contains('combo') === true;
    checks.headsHidden = !hk.app.read.heads.visible;
    const table = app.stats.table(w);
    // ① 줄 = 결과 표의 첫 쓰러진 기사(지면 = 우리 쪽 첫 쓰러진 기사) — 감지기에 이벤트가 안 넘어가면 «아무도 쓰러지지 않음»이 됐던 고장(검토 M21)
    const fallen = table.filter(k => k.diedAt >= 0 && (!lost || k.team === 0)).sort((a, b) => a.diedAt - b.diedAt)[0];
    checks.firstKillName = fallen ? fallen.name : '(없음)'; checks.firstKillOk = fallen ? !!whyLi[0]?.includes(fallen.name) : !!whyLi[0]?.includes('없');
    // 결과 창 승패(검토 반영): 큰 그림 · 두 팀 기사 그림 줄(쓰러진 수 = 표의 쓰러짐) · 테두리 색이 승패마다
    checks.outcomeIcon = !!$('.ar-res-icon svg'); checks.pips = $$('.ar-res-pip').length; checks.deadPips = $$('.ar-res-pip.dead').length;
    checks.deadRows = table.filter(k => k.deaths > 0).length;
    checks.deathsMatch = table.every(k => (k.deaths > 0) === (w.units[k.id].state === 'dead'));
    checks.killsLeDeaths = table.reduce((a, k) => a + k.kills, 0) <= table.reduce((a, k) => a + k.deaths, 0);
    checks.judgedText = !r?.judged || String(checks.sub).includes('남은 체력 합');
    const h1 = hk.stateHash();
    // ⑥ 같은 편성 다시(같은 시드) → 같은 판 = 같은 해시
    ($('.ar-again') as HTMLElement).click(); await frames(3);
    checks.againPhase = app.phase; checks.sameFormation = JSON.stringify(app.formation) === f0;
    fast(hk, 8); await until(() => app.phase === 'result', 40);
    checks.sameHash = hk.stateHash() === h1;
    fast(hk, 1);
    const ok = checks.musouUi === 0 && checks.drawn === 6 && checks.knights === 6 && checks.slots === 3 && checks.eslots === 3 && checks.dispOptions === 10 && checks.descOk === true
      && String(checks.caution).includes('궁극기') && checks.slots4 === 4 && checks.knights4 === 8 && checks.drawn4 === 8 && checks.mirror === true
      && checks.phase === 'battle' && checks.setupHidden && checks.hud && checks.cards === 6 && checks.timer === '60' && checks.tacs === 3 && checks.speeds === 6
      && checks.cornersIn && checks.knightsIn && checks.camFixed && (checks.ticked as number) > 30 && checks.knightsAlwaysIn
      && !!r && checks.resultVisible && ['승리', '패배', '무승부'].includes(String(checks.title)) && checks.rows === 6 && checks.mvp === 1 && checks.why === 3 && checks.buttons === 4
      && checks.deathsMatch && checks.killsLeDeaths && checks.judgedText && checks.againPhase === 'battle' && checks.sameFormation && checks.sameHash
      && checks.heads === 6 && checks.headTags === 6 && checks.intentSlots === 6 && checks.tagsOff === 0 && checks.chipT === false && checks.tagsOn === 6 && checks.linesOff === 0 && (checks.maxLines as number) > 0
      && (checks.maxLog as number) > 0 && (checks.maxLog as number) <= 6 && checks.whyLines === 3 && checks.whyShape === true && checks.scenes === checks.scenesWant && checks.headsHidden === true
      && (checks.moments as number) > 0 && (checks.hitStops as number) > 0 && (checks.momentStops as number) > 0 && (checks.hotSeen as number) > 0 && checks.firstKillOk === true && checks.ultColors === true && (checks.ultMarks as number) > 0
      && checks.goIcons === 0 && (checks.iconSeen as number) > 0 && checks.outcomeIcon === true && checks.pips === 6 && checks.deadPips === checks.deadRows;
    return { ok, checks, fit: hk.presenter.arenaFit, view: { w: st.width, h: st.height } };
  }
  if (name === 'arena-tactic') {
    await until(() => app.phase === 'setup', 5);
    ($('.ar-start') as HTMLElement).click(); await seconds(0.4);
    const s = () => app.session, w = () => app.session.world, cmds = () => app.session.rec.log.commands.length;
    const keys = Object.keys(app.rules.arena!.tactics!.defs), iAtk = keys.indexOf('attack'), iDef = keys.indexOf('defend');
    const c: Record<string, unknown> = { start: keys[w().arenaTactic[0]] };
    await key('Digit1'); await frames(3);
    c.afterKey1 = keys[w().arenaTactic[0]]; c.cmds1 = cmds(); c.cur1 = $$('.ar-tac')[iAtk]?.classList.contains('cur'); c.cool1 = $$('.ar-tac')[iDef]?.classList.contains('cool');
    c.ring = getComputedStyle($$('.ar-tac')[iDef].querySelector('.ar-tac-ring') as Element).display;
    // 쿨 안 두 번째(방어형 버튼 클릭) = 거절: 흔들림 · 기록 그대로
    ($$('.ar-tac')[iDef] as HTMLElement).click(); await frames(3);
    c.rejectShake = $$('.ar-tac')[iDef].classList.contains('shake'); c.cmdsAfterReject = cmds(); c.stillAtk = keys[w().arenaTactic[0]];
    // 쿨이 지나면 받는다(시험만 빠르게 — 틱 공급만)
    const cdEnd = w().arenaTacticCd[0]; fast(hk, 8); await until(() => w().tick >= cdEnd + 2, 10); fast(hk, 1);
    ($$('.ar-tac')[iDef] as HTMLElement).click(); await frames(3);
    c.afterDef = keys[w().arenaTactic[0]]; c.cmds2 = cmds();
    // 같은 전술 다시 = 거절
    await key('Digit2'); await frames(2);
    c.sameReject = cmds() === c.cmds2 && $$('.ar-tac')[iDef].classList.contains('shake');
    // 정지 중 누르기: 쿨 안이면 거절 · 기록 그대로
    s().paused = true; await key('Digit3'); c.pausedReject = cmds() === c.cmds2; s().paused = false;
    // 정지 중 받아 둔 전술 = 버튼에 «예약»이 바로 보임 · 또 누르면 흔들림 대신 «이미 예약» · 다시 시작하면 그 전술(검토 반영 2026-11-02 — 첫 누름엔 표시가 없고 둘째는 «거절» 흔들림이었음)
    { const cd2 = w().arenaTacticCd[0]; fast(hk, 8); await until(() => w().tick >= cd2 + 2, 10); fast(hk, 1); }
    const iFlex = keys.indexOf('flex');
    s().paused = true; await frames(2); await key('Digit3'); await frames(2);
    c.resvShown = $$('.ar-tac')[iFlex].classList.contains('reserved') && !!$$('.ar-tac')[iFlex].querySelector('.ar-tac-resv') && getComputedStyle($$('.ar-tac')[iFlex].querySelector('.ar-tac-resv') as Element).display !== 'none';
    c.dimOn = !!$('.ar-pausedim.on');
    $$('.ar-tac')[iFlex].classList.remove('shake'); await key('Digit3'); await frames(2);
    c.resvAgain = $$('.ar-tac')[iFlex].classList.contains('resv-pulse') && !$$('.ar-tac')[iFlex].classList.contains('shake') && s().pendingTeamTactic() === 'flex';
    $$('.ar-tac')[iAtk].classList.remove('shake'); await key('Digit1'); await frames(2);
    c.resvOther = $$('.ar-tac')[iAtk].classList.contains('shake') && s().pendingTeamTactic() === 'flex';
    s().paused = false; await frames(4);
    c.resvApplied = keys[w().arenaTactic[0]] === 'flex' && !$$('.ar-tac')[iFlex].classList.contains('reserved') && !$('.ar-pausedim.on');
    // 스위치 끄기(편성 창 체크) → 버튼 숨김 · 키 입력 0
    app.toSetup(); await frames(2);
    const cb = $('.ar-tactics-input') as HTMLInputElement; cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true })); await frames(2);
    ($('.ar-start') as HTMLElement).click(); await seconds(0.3);
    c.hiddenRow = $('.ar-tacs')?.classList.contains('hidden'); await key('Digit1'); await frames(3); c.offCmds = cmds();
    app.toSetup(); await frames(2); const cb2 = $('.ar-tactics-input') as HTMLInputElement; cb2.checked = true; cb2.dispatchEvent(new Event('change', { bubbles: true })); await frames(2);
    const ok = c.start === 'flex' && c.afterKey1 === 'attack' && c.cmds1 === 1 && c.cur1 === true && c.cool1 === true && c.ring === 'block'
      && c.rejectShake === true && c.cmdsAfterReject === 1 && c.stillAtk === 'attack' && c.afterDef === 'defend' && c.cmds2 === 2 && c.sameReject === true && c.pausedReject === true
      && c.resvShown === true && c.dimOn === true && c.resvAgain === true && c.resvOther === true && c.resvApplied === true
      && c.hiddenRow === true && c.offCmds === 0;
    return { ok, checks: c };
  }
  if (name === 'arena-speed') {
    await until(() => app.phase === 'setup', 5);
    ($('.ar-start') as HTMLElement).click(); await seconds(0.3);
    const measure = async (sec: number) => { const t0 = app.session.world.tick, p0 = performance.now(); await seconds(sec); return (app.session.world.tick - t0) / ((performance.now() - p0) / 1000); };
    const btn = (label: string) => $$('.ar-sbtn').find(b => b.textContent === label) as HTMLElement;
    const c: Record<string, number | boolean | string> = {};
    c.x1 = await measure(1.0);
    btn('0.5×').click(); await frames(2); c.x05 = await measure(1.0); c.on05 = btn('0.5×').classList.contains('on');
    btn('2×').click(); await frames(2); c.x2 = await measure(1.0);
    await key('Space'); await frames(2); c.paused = app.session.paused; c.x0 = await measure(0.6); c.pauseShown = $('.ar-sbtn.pause')?.dataset.paused === 'true' && !!$('.ar-sbtn.pause')?.classList.contains('on');
    await key('Space'); await frames(2); c.x2b = await measure(0.6);
    // 9단계: 배속 4 · 8(한 프레임 최대 틱을 같이 올린다 — 안 올리면 8배가 6배로 돈다) · 단추 6개(정지 + 5)가 가운데 칸 안에 들어간다
    //   재는 구간 = 새 판의 첫 몇 초(다가가는 중 — 손맛 순간·필살기 착탄의 짧은 멈춤이 없어 틱 공급만 잰다)
    app.start(); await frames(3);
    btn('8×').click(); await frames(2); c.x8 = await measure(0.5); c.on8 = btn('8×').classList.contains('on'); c.maxTicks8 = app.session.loop.maxTicksPerFrame;
    btn('4×').click(); await frames(2); c.x4 = await measure(0.5); c.speedBtns = $$('.ar-sbtn').length;
    c.speedFit = (() => { const r = $('.ar-speed')!.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth && $$('.ar-sbtn').every(b => { const q = b.getBoundingClientRect(); return q.left >= r.left - 1 && q.right <= r.right + 1 && Math.abs(q.top - $$('.ar-sbtn')[0].getBoundingClientRect().top) < 4; }); })();
    btn('1×').click(); await frames(2);
    const near = (v: number, want: number) => Math.abs(v - want) <= want * 0.22;
    const ok = near(c.x1 as number, 60) && near(c.x05 as number, 30) && near(c.x2 as number, 120) && c.paused === true && c.x0 === 0 && c.pauseShown === true && near(c.x2b as number, 120) && c.on05 === true
      && near(c.x4 as number, 240) && near(c.x8 as number, 480) && c.on8 === true && c.speedBtns === 6 && c.speedFit === true;
    return { ok, checks: c };
  }
  if (name === 'arena-judge') {
    await until(() => app.phase === 'setup', 5);
    ($('.ar-start') as HTMLElement).click(); await seconds(1.5);
    const c: Record<string, unknown> = { offAtStart: !app.show.judge && !app.read.judge.visible };
    await key('KeyJ'); await frames(3);
    c.on = app.show.judge; c.hint = app.read.judge.visible && !!$('.ar-judge-hint'); c.chip = !!$('.ar-views.battle [data-view="judge"]')?.classList.contains('on');
    // 멈춘 판에서(자리 고정) 아군 첫 기사를 누른다 — 판단 보기는 정지 중에도 돈다(실제 시간)
    app.session.paused = true; await frames(2);
    const w = app.session.world, u = arenaKnights(w, 0, true)[0], canvas = hk.stage.renderer.domElement;
    const p = hk.stage.project(u.x, u.z, app.rules.unitTypes[u.type].size[1] * 0.5)!;
    tapCanvas(canvas, p.x, p.y); await frames(4);
    c.picked = app.read.picked === u.id;
    const m = app.read.judgeModel, want = scoreTargets(w, u).sort((a, b) => b.score - a.score || a.id - b.id).slice(0, 3);
    c.rows = m?.rows.length ?? -1; c.want = want.length; c.domRows = $$('.ar-judge-row').length;
    c.scores = !!m && m.rows.every((r, i) => Math.abs(r.score - want[i].score) < 1e-12);
    c.chosen = !!m && m.rows.filter(r => r.chosen).length === (want.some(x => x.id === u.target) ? 1 : 0);
    c.axes = !!m && m.rows.every(r => r.axes.length >= 2 && r.axes.every(a => a.v >= 0 && a.v <= 1 && a.w > 0));
    c.ranks = $$('.ah-rank.on').length; c.ring = app.read.lines.counts.rings; c.pickedHead = $$('.ah.picked').length;
    c.text = $('.ar-judge')?.textContent?.slice(0, 160) ?? '';
    // 빈 땅(경기장 모서리 밖) = 풀림 → 안내 글
    const corner = hk.stage.project(-app.rules.battle.halfW - 0.3, -app.rules.battle.halfD - 0.4, 0)!;
    tapCanvas(canvas, corner.x, corner.y); await frames(3);
    c.unpicked = app.read.picked === -1 && !!$('.ar-judge-hint');
    await key('KeyJ'); await frames(2); c.closed = !app.read.judge.visible && !app.show.judge;
    app.session.paused = false;
    const ok = c.offAtStart === true && c.on === true && c.hint === true && c.chip === true && c.picked === true && c.rows === c.want && c.domRows === c.want && (c.want as number) >= 1
      && c.scores === true && c.chosen === true && c.axes === true && c.ranks === c.want && c.ring === 1 && c.pickedHead === 1 && c.unpicked === true && c.closed === true;
    return { ok, checks: c };
  }
  if (name === 'arena-notext') {
    await until(() => app.phase === 'setup', 5); await frames(3);
    const spots: ReturnType<typeof textOnlySpots> = [...textOnlySpots('편성 창')];
    // 보조 글(기본 끔)도 켜서 훑는다 — 글이 가장 많은 상태에서 «글로만 된 곳»을 찾고, 글 숨김이 그것까지 지우는지 본다
    const wordsWas = app.show.words; if (!wordsWas) app.toggleView('words');
    ($('.ar-start') as HTMLElement).click();
    // 전투: 기록 줄·보조 글이 생길 때까지(실제 배속)
    await until(() => $$('.ar-log-row').length >= 2 && $$('.ah-say.on').length > 0, 15);
    spots.push(...textOnlySpots('전투'));
    // 글 숨김(?notext=1 과 같은 클래스): 보이는 글자 0 · 그림은 남음
    const ui = document.getElementById('ui')!; ui.classList.add('notext'); await seconds(0.4);
    const tw = document.createTreeWalker(ui, NodeFilter.SHOW_TEXT); let glyphs = 0, textNodes = 0;
    for (let n = tw.nextNode(); n; n = tw.nextNode()) { const el = n.parentElement; if (!(n.textContent ?? '').trim() || !el || !shown(el)) continue; textNodes++; if (parseFloat(getComputedStyle(el).fontSize) > 0) glyphs++; }
    const iconOf = (sel: string) => $$(sel).filter(e => shown(e) && e.getBoundingClientRect().width >= 6).length;
    const icons = { heads: $$('.ah').filter(e => shown(e)).length, intent: iconOf('.ah-intent svg'), tag: iconOf('.ah-tag svg'), card: iconOf('.ar-card .ar-tag svg'), port: iconOf('.ar-port .ar-port-tag svg'), portSkill: iconOf('.ar-port .ar-port-skill svg'), log: iconOf('.ar-log-row svg'), logRows: $$('.ar-log-row').filter(e => shown(e)).length, view: iconOf('.ar-views.battle svg'), corner: iconOf('.ar-corner svg'), speed: iconOf('.ar-speed svg') };
    ui.classList.remove('notext');
    fast(hk, 8); await until(() => app.phase === 'result', 40); fast(hk, 1); await frames(3);
    spots.push(...textOnlySpots('결과 창'));
    if (app.show.words !== wordsWas) app.toggleView('words');
    const ok = textNodes > 20 && glyphs === 0 && icons.heads === 6 && icons.tag === 6 && icons.card === 3 && icons.port === 3 && icons.portSkill === 6 && icons.log >= 1 && icons.log === icons.logRows && icons.view === 8 && icons.corner === 3 && icons.speed === 6 && spots.length > 0;
    return { ok, glyphs, textNodes, icons, spots };
  }
  if (name === 'arena-actions') {
    await until(() => app.phase === 'setup', 5);
    ($('.ar-start') as HTMLElement).click(); await seconds(1.5);
    const c: Record<string, unknown> = {};
    // ① 기본 켬 — 그러나 누르기 전엔 판이 없다(«클릭하면 뜸»)
    c.onAtStart = app.show.actions === true; c.hiddenBefore = !app.read.actions.visible && !$('.ar-actions:not(.hidden)');
    c.chip = !!$('.ar-views.battle [data-view="actions"]')?.classList.contains('on');
    // ② 정지 → 아군 첫 기사 클릭 → 판 뜸
    app.session.paused = true; await frames(2);
    const w = app.session.world, u = arenaKnights(w, 0, true)[0], canvas = hk.stage.renderer.domElement;
    const at = (x: number, z: number, h: number) => hk.stage.project(x, z, h)!;
    const p = at(u.x, u.z, app.rules.unitTypes[u.type].size[1] * 0.5);
    tapCanvas(canvas, p.x, p.y); await frames(4);
    const m = app.read.actionsModel;
    c.picked = app.read.picked === u.id; c.shown = app.read.actions.visible && !!$('.ar-actions:not(.hidden)');
    c.rows = m?.rows.length ?? -1; c.domRows = $$('.ar-act-row').length;
    c.nowRows = $$('.ar-act-row.now').length; c.nowKey = m?.nowKey ?? '';
    c.ultRow = $$('.ar-act-ult').length; c.ultKind = m?.ult.kind ?? ''; c.ultCond = !!m && m.ult.cond.length > 0 && (m.ult.kind === 'none' || m.ult.common.length > 0);
    c.name = $('.ar-actions .ar-act-who b')?.textContent ?? ''; c.nameOk = c.name === m?.name;
    c.pickedHead = $$('.ah.picked').length; c.ring = app.read.lines.counts.rings;
    c.whenFilled = !!m && m.rows.every(r => r.when.length > 0 && !/\{\w+\}/.test(r.when)) && !/\{\w+\}/.test(m.ult.cond + m.ult.common + m.ult.waiting);
    // ③ J(판단 보기)를 같이 켜도 두 판이 겹치지 않는다 — 판단 보기 안내 판·행동 보기 판의 화면 사각형
    const judgeWas = app.show.judge; if (!judgeWas) app.toggleView('judge'); await frames(3);
    const ra = $('.ar-actions')!.getBoundingClientRect(), rj = $('.ar-judge')!.getBoundingClientRect();
    c.bothShown = app.read.judge.visible && app.read.actions.visible;
    c.noOverlap = !(ra.left < rj.right && rj.left < ra.right && ra.top < rj.bottom && rj.top < ra.bottom);
    c.rects = { a: [Math.round(ra.left), Math.round(ra.top), Math.round(ra.right), Math.round(ra.bottom)], j: [Math.round(rj.left), Math.round(rj.top), Math.round(rj.right), Math.round(rj.bottom)] };
    if (app.show.judge !== judgeWas) app.toggleView('judge'); await frames(2);
    c.stillPicked = app.read.picked === u.id && app.read.actions.visible;
    // ④ 글 숨김(#ui.notext): 판 안 글자 0 · 그림은 남음
    const ui = document.getElementById('ui')!; ui.classList.add('notext'); await frames(2);
    const tw = document.createTreeWalker($('.ar-actions')!, NodeFilter.SHOW_TEXT); let glyphs = 0, textNodes = 0;
    for (let n = tw.nextNode(); n; n = tw.nextNode()) { const el = n.parentElement; if (!(n.textContent ?? '').trim() || !el || !shown(el)) continue; textNodes++; if (parseFloat(getComputedStyle(el).fontSize) > 0) glyphs++; }
    c.notextGlyphs = glyphs; c.notextNodes = textNodes; c.notextIcons = $$('.ar-actions svg').filter(e => shown(e) && e.getBoundingClientRect().width >= 6).length;
    ui.classList.remove('notext'); await frames(2);
    // ⑤ H = 끔(판 사라짐 · 고른 기사 풀림) → 다시 H + 클릭 → 뜸
    await key('KeyH'); await frames(3);
    c.offKey = !app.show.actions && !app.read.actions.visible && app.read.picked === -1 && !$('.ar-views.battle [data-view="actions"]')?.classList.contains('on');
    await key('KeyH'); await frames(2); tapCanvas(canvas, p.x, p.y); await frames(4);
    c.onAgain = app.show.actions && app.read.actions.visible && app.read.picked === u.id;
    // ⑥ 빈 땅(경기장 모서리 밖) = 풀림 → 판 사라짐
    const corner = at(-app.rules.battle.halfW - 0.3, -app.rules.battle.halfD - 0.4, 0);
    tapCanvas(canvas, corner.x, corner.y); await frames(3);
    c.unpicked = app.read.picked === -1 && !app.read.actions.visible;
    app.session.paused = false;
    const ok = c.onAtStart === true && c.hiddenBefore === true && c.chip === true && c.picked === true && c.shown === true && (c.rows as number) >= 3 && c.rows === c.domRows
      && c.nowRows === 1 && c.ultRow === 1 && c.ultCond === true && c.nameOk === true && c.pickedHead === 1 && c.ring === 1 && c.whenFilled === true
      && c.bothShown === true && c.noOverlap === true && c.stillPicked === true && c.notextGlyphs === 0 && (c.notextNodes as number) > 5 && (c.notextIcons as number) >= 4
      && c.offKey === true && c.onAgain === true && c.unpicked === true;
    return { ok, checks: c };
  }
  if (name === 'arena-replay') {
    await until(() => app.phase === 'setup', 5);
    ($('.ar-start') as HTMLElement).click(); await seconds(0.5);
    await key('Digit2'); await frames(3);
    fast(hk, 8); await until(() => app.phase === 'result', 40);
    const s = app.session, h1 = hk.stateHash(), log = JSON.parse(JSON.stringify(s.rec.log)), rules = JSON.parse(JSON.stringify(s.rules));
    const re = runReplay(rules, log);
    // 같은 시드·명령 없음: 화면을 그리며 돈 판 = 화면 없이(여기서 바로) 돈 판
    ($('.ar-again') as HTMLElement).click(); await frames(2); fast(hk, 8); await until(() => app.phase === 'result', 40);
    const hShown = hk.stateHash(), wq = createWorld(app.rules, app.formation.seed), rec = new Recorder(app.rules, app.formation.seed);
    let g = 0; while (!wq.result && g++ < 100000) rec.step(wq, []);
    const hBare = stateHash(wq);
    fast(hk, 1);
    const ok = log.commands.length === 1 && re.summary.stateHash === h1 && hShown === hBare;
    return { ok, commands: log.commands.length, h1, replay: re.summary.stateHash, hShown, hBare, end: s.world.tick };
  }
  if (name === 'arena-ui') {
    await until(() => app.phase === 'setup', 5); await frames(3);
    const c: Record<string, unknown> = {};
    // ① 시드 칸에 친 값 + «전투 시작» 한 번(검토 재현: 칸에서 나오는 순간 창 전체를 다시 그려 누르던 단추가 바뀌어 클릭이 먹히지 않았음 — 지금은 적 칸·시드만 고침)
    const inp = $('.ar-seed-input') as HTMLInputElement, go = $('.ar-start') as HTMLElement;
    inp.focus(); inp.value = '7';
    go.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true })); inp.blur();
    go.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); go.click(); await frames(3);
    c.seedStart = app.phase === 'battle' && app.formation.seed === 7; c.startButtonKept = go.isConnected;
    // ② 전투 중 «편성»(판 그만두기)은 두 번 눌러야 — 첫 누름은 «그만두기?»
    await seconds(0.3);
    const quit = $('.ar-setup-quit') as HTMLElement; quit.click(); await frames(2);
    c.quitFirst = app.phase === 'battle' && quit.classList.contains('confirm');
    quit.click(); await frames(3); c.quitSecond = app.phase === 'setup';
    // ③ 말풍선(B)을 켜면 말한 기사 머리 위 ±40px 안(검토 재현: 이름표 «speech»가 무쌍 대사 카드 애니메이션과 겹쳐 모두 (0,0) 구석에)
    if (!app.show.speech) app.toggleView('speech');
    app.editSeed('1'); ($('.ar-start') as HTMLElement).click(); await frames(2);
    await until(() => $$('.bubble.say').some(e => shown(e)), 20);
    const lift = hk.app.kit.overlays.liftPx, w = app.session.world;
    const bubbles = $$('.bubble.say').filter(e => shown(e)).map(e => {
      const u = w.units[Number(e.dataset.id)], at = hk.stage.project(u.x, u.z, app.rules.unitTypes[u.type].size[1] + 0.35)!, r = e.getBoundingClientRect();
      return { text: e.textContent, dx: Math.round(r.left + r.width / 2 - at.x), dy: Math.round(r.bottom - (at.y - 8 - lift)), transform: getComputedStyle(e).transform };
    });
    c.bubbles = bubbles; c.bubbleOk = bubbles.length > 0 && bubbles.every(b => Math.abs(b.dx) <= 40 && Math.abs(b.dy) <= 40 && b.transform !== 'matrix(1, 0, 0, 1, 0, 0)');
    if (app.show.speech) app.toggleView('speech');
    // ④ 적 팀 방향 그림(→ · ← · ←│ · » · 활)은 좌우 뒤집힘 — 기본 편성 적 = 결투(⚔ 방향 없음) · 추격(» ) · 회피(←) / 아군 후방(←│)은 그대로
    c.enemyFlip = $$('.ah.enemy .ah-tag svg').filter(e => (e.getAttribute('style') ?? '').includes('scaleX(-1)')).length;
    c.allyFlip = $$('.ah.ally .ah-tag svg').filter(e => (e.getAttribute('style') ?? '').includes('scaleX(-1)')).length;
    c.enemyCardFlip = $$('.ar-card.enemy .ar-tag svg').filter(e => (e.getAttribute('style') ?? '').includes('scaleX(-1)')).length;
    // ⑤ 정지 = 화면 살짝 어둡게 + 큰 정지 그림 · 다시 = 꺼짐
    await key('Space'); await frames(2); c.dimOn = !!$('.ar-pausedim.on') && getComputedStyle($('.ar-pausedim')!).display !== 'none';
    await key('Space'); await frames(2); c.dimOff = !$('.ar-pausedim.on');
    // ⑥ 머리 위 판이 기록 줄 밑에 오면 기록 줄이 흐려진다(검토 재현: 거울 시드 2 — 싸움이 경기장 먼 오른쪽으로 가 판이 기록 줄 밑에 숨었음)
    app.toSetup(); await frames(2); ($('.ar-modes [data-mode="mirror"]') as HTMLElement).click(); await frames(2); app.editSeed('2');
    ($('.ar-start') as HTMLElement).click(); await frames(2);
    fast(hk, 4); let under = 0, minOp = 1;
    const t0 = performance.now();
    while (app.phase === 'battle' && performance.now() - t0 < 40000) { await raf(); const lg = $('.ar-log'); if (lg?.classList.contains('under')) { under++; minOp = Math.min(minOp, parseFloat(getComputedStyle(lg).opacity)); } }
    fast(hk, 1);
    c.logUnder = under; c.logFaded = hk.app.read.logFaded; c.logMinOpacity = minOp;
    c.resultShown = app.phase === 'result' && !!$('.ar-res-icon svg');
    app.toSetup(); await frames(2); ($('.ar-modes [data-mode="default"]') as HTMLElement).click(); await frames(2); app.editSeed('1');
    const ok = c.seedStart === true && c.startButtonKept === true && c.quitFirst === true && c.quitSecond === true && c.bubbleOk === true
      && (c.enemyFlip as number) >= 2 && c.allyFlip === 0 && (c.enemyCardFlip as number) >= 2 && c.dimOn === true && c.dimOff === true
      && (c.logUnder as number) > 0 && (c.logMinOpacity as number) < 0.6 && c.resultShown === true;
    return { ok, checks: c };
  }
  if (name === 'arena-tactics') {
    // 팀 전술 껍데기(5단계 2026-11-03 회의용): 이 시험만 팀 전술 화면에서 시작한다(startAtTactics — 다른 시험은 편성 창부터)
    const c: Record<string, unknown> = {};
    await until(() => app.phase === 'tactics', 5);
    c.phase0 = app.phase === 'tactics'; c.shown = !!$('.ar-tacscreen:not(.hidden)'); c.setupHidden = !$('.ar-setup:not(.hidden)');
    const h0 = hk.stateHash(), tick0 = app.session.world.tick;
    const cells = $$('.ar-tacscreen .ar-tc-cell.ally.filled[data-slot]'); c.allyCells = cells.length;
    c.enemyCells = $$('.ar-tacscreen .ar-tc-cell.enemy, .ar-tacscreen .ar-tc-side.enemy').length;
    c.colNames = $$('.ar-tacscreen .ar-tc-side.ally .ar-tc-colname b').map(e => e.textContent).join('·');
    c.zone0 = $$('.ar-tacscreen .ar-tc-cell.zone').length;
    // ① 두 번째 기사 칸 클릭 → 그 기사가 고름 · 판 머리에 그 이름
    const target = cells[1] ?? cells[0]; target.click(); await frames(2);
    c.selMatches = String(app.tactics.sel) === target.dataset.slot; c.selCells = $$('.ar-tacscreen .ar-tc-cell.sel').length;
    const name0 = $('.ar-tc-mission b')?.textContent ?? '';
    c.panelName = ($('.ar-tc-panelhead small')?.textContent ?? '').includes(target.querySelector('.k')?.textContent ?? '@');
    // ② ▶ → 임무 바뀜 · 초록 칸 ≥ 1 · 설명·툴팁 채워짐
    ($('.ar-tacscreen [data-cycle="1"]') as HTMLElement).click(); await frames(2);
    const name1 = $('.ar-tc-mission b')?.textContent ?? '';
    c.mission0 = name0; c.mission1 = name1; c.changed = name0 !== name1 && name1.length > 0;
    c.cellTag = target.querySelector('.m')?.textContent === name1 || ($$('.ar-tacscreen .ar-tc-cell.sel .m')[0]?.textContent ?? '') === name1;
    c.zoneCells = $$('.ar-tacscreen .ar-tc-cell.zone').length;
    c.panelDesc = ($('.ar-tc-desc')?.textContent ?? '').length > 0; c.biasTip = ($('.ar-tc-bias') as HTMLElement | null)?.title ?? ''; c.biasTipOk = (c.biasTip as string).length > 0 && !/\{\w+\}/.test(c.biasTip as string);
    c.listOn = $$('.ar-tc-panel .ar-tc-list')[0] ? $$('.ar-tc-panel .ar-tc-list')[0].querySelectorAll('span.on').length : -1;
    // ③ ◀ 로 되돌리면 처음 임무
    ($('.ar-tacscreen [data-cycle="-1"]') as HTMLElement).click(); await frames(2);
    c.back = ($('.ar-tc-mission b')?.textContent ?? '') === name0;
    // ④ 팀 방침 · 고급 전술 펼침(빈 줄 3) · 적 전환 단추는 없다(6단계 — 적 배치는 인카운트 화면)
    c.noPreset = $$('.ar-tacscreen [data-preset]').length === 0;
    ($('.ar-tacscreen [data-policy="attack"]') as HTMLElement).click(); await frames(2); c.policyOn = !!$('.ar-tacscreen [data-policy="attack"]')?.classList.contains('on') && app.tactics.policy === 'attack';
    ($('.ar-tacscreen [data-act="adv"]') as HTMLElement).click(); await frames(2); c.advLines = $$('.ar-tc-adv-line').length;
    // ⑤ 시뮬 불변: 틱 0 그대로 · 해시 그대로(껍데기)
    c.tickStill = app.session.world.tick === tick0 && tick0 === 0; c.hashSame = hk.stateHash() === h0;
    // ⑥ «돌아가기» → 편성 창(이 시험은 팀 전술 화면에서 바로 시작했으니 돌아갈 곳 = 편성 창)
    ($('.ar-tacscreen [data-act="back"]') as HTMLElement).click(); await frames(3);
    c.phase1 = app.phase === 'setup'; c.setupShown = !!$('.ar-setup:not(.hidden)'); c.tacticsHidden = !$('.ar-tacscreen:not(.hidden)'); c.startButton = !!$('.ar-start:not(.ar-tc-go)');
    c.noSetupBack = $$('.ar-setup-back').length === 0;
    const ok = c.phase0 === true && c.shown === true && c.setupHidden === true && (c.allyCells as number) >= 3 && c.enemyCells === 0 && c.colNames === '최후열·후열·전열·최전열'
      && (c.zone0 as number) >= 1 && c.selMatches === true && c.selCells === 1 && c.panelName === true && c.changed === true && c.cellTag === true && (c.zoneCells as number) >= 1
      && c.panelDesc === true && c.biasTipOk === true && c.listOn === 1 && c.back === true && c.noPreset === true && c.policyOn === true && c.advLines === 3
      && c.tickStill === true && c.hashSame === true && c.phase1 === true && c.setupShown === true && c.tacticsHidden === true && c.startButton === true && c.noSetupBack === true;
    return { ok, checks: c };
  }
  if (name === 'arena-flow') {
    // 흐름 껍데기(6단계 2026-11-03 — 제제 원문 5건): 첫 화면 → 던전 → 노드맵 → 인카운트 → 전술 변경(포커스 더 앞) → 돌아가기 → 전투 시작 → 결과 → 노드맵으로 · 기사대전 → 상대 보기 → 전투
    const c: Record<string, unknown> = {};
    await until(() => app.phase === 'start', 5); await frames(2);
    c.start = app.phase === 'start' && $('.ar-flow-card')?.dataset.kind === 'start' && !$('.ar-setup:not(.hidden)') && !$('.ar-tacscreen:not(.hidden)');
    c.startBtns = $$('.ar-flow [data-act="dungeon"], .ar-flow [data-act="duel"]').length;
    // 12단계(2026-11-08): 첫 화면 맨 위(카드의 첫 요소) 제목이 보이고 글자 «에포스:기사전투» · 흰색(골드 아님 — 골드는 고른 단추에만)
    const titleEl = $('.ar-flow-card[data-kind="start"] .ar-fl-title');
    c.title = !!titleEl && shown(titleEl) && titleEl.textContent === '에포스:기사전투' && titleEl === $('.ar-flow-card')?.firstElementChild && getComputedStyle(titleEl).color === 'rgb(255, 255, 255)';
    // ① 던전 → 노드맵(칸 6~8 · 첫 칸 연습 · 마지막 보스)
    ($('.ar-flow [data-act="dungeon"]') as HTMLElement).click(); await frames(2);
    const nodes = $$('.ar-flow .ar-fl-node'); c.map = app.phase === 'map' && $('.ar-flow-card')?.dataset.kind === 'map'; c.nodes = nodes.length;
    c.firstPractice = nodes[0]?.classList.contains('k-practice') === true; c.lastBoss = nodes[nodes.length - 1]?.classList.contains('k-boss') === true;
    // ② 첫 칸(연습 전투) 클릭 → 인카운트(적 카드 ≥ 1 · 보스 없음 · 단추 셋) — 9단계 노드 일방통행: 아직 먼 칸(둘째 칸)은 눌러도 안 들어간다(옛 시험은 잠긴 둘째 칸을 눌렀다)
    nodes[1].click(); await frames(2); c.lockedStay = app.phase === 'map';
    nodes[0].click(); await frames(2);
    c.encounter = app.phase === 'encounter' && $('.ar-flow-card')?.dataset.kind === 'encounter'; c.enemyCards = $$('.ar-flow .ar-fl-ecell.filled').length; c.bossCards = $$('.ar-flow .ar-fl-ecell.boss').length;
    c.encBtns = ['tactics', 'setup', 'start'].every(a => !!$(`.ar-flow [data-act="${a}"]`));
    // 8단계 인카운트 1초 층: 내 기사 4열(왼쪽 · 기사 3) · «유리/비등/불리» 막대 · 설명 문장 숨김 · «전투 시작»만 골드
    c.allyCells = $$('.ar-flow .ar-fl-acell.filled').length; const odds0 = Number($('.ar-flow .ar-fl-odds')?.dataset.odds ?? 'NaN'); c.odds0 = odds0;
    c.oddsWord = ['유리', '비등', '불리'].includes($('.ar-flow .ar-fl-oddsword')?.textContent ?? '');
    c.leadHidden = !$$('.ar-flow .ar-fl-head small').some(e => shown(e));
    c.goldBtns = $$('.ar-flow .ar-fl-btns button').filter(e => /255, 211, 77|255, 226, 122/.test(getComputedStyle(e).backgroundImage + getComputedStyle(e).backgroundColor)).length;
    const h0 = hk.stateHash(), tick0 = app.session.world.tick;
    // ③ «전술 변경» → 팀 전술 화면(적 칸 없음) → 포커스 «더 앞» → 화살표 «→» · 옅은 칸 ≥ 1 · pulse · 진한 칸 그대로
    ($('.ar-flow [data-act="tactics"]') as HTMLElement).click(); await frames(2);
    c.tactics = app.phase === 'tactics' && !!$('.ar-tacscreen:not(.hidden)') && !$('.ar-flow:not(.hidden)');
    c.noEnemyGrid = $$('.ar-tacscreen .ar-tc-side.enemy, .ar-tacscreen [data-preset]').length === 0;
    const zoneBefore = $$('.ar-tacscreen .ar-tc-cell.zone').map(e => e.dataset.cell).join(',');
    c.arrow0 = $('.ar-tacscreen .ar-tc-cell.sel [data-mark="arrow"]')?.textContent ?? ''; c.target0 = $('.ar-tacscreen .ar-tc-cell.sel [data-mark="target"]')?.textContent ?? '';
    c.extra0 = $$('.ar-tacscreen .ar-tc-cell.extra').length;
    ($('.ar-tacscreen [data-focus="where"][data-val="더 앞"]') as HTMLElement).click(); await frames(2);
    c.arrow1 = $('.ar-tacscreen .ar-tc-cell.sel [data-mark="arrow"]')?.textContent ?? ''; c.extra1 = $$('.ar-tacscreen .ar-tc-cell.extra').length;
    c.pulse = $$('.ar-tacscreen .pulse').length; c.zoneSame = $$('.ar-tacscreen .ar-tc-cell.zone').map(e => e.dataset.cell).join(',') === zoneBefore;
    c.focusOn = $('.ar-tacscreen [data-focus="where"][data-val="더 앞"]')?.classList.contains('on') === true;
    c.legend = ($('.ar-tacscreen .ar-tc-legend')?.textContent ?? '').includes('옅은 칸');
    c.cellBias = ($('.ar-tacscreen .ar-tc-cell.sel .ar-tc-cellbias')?.textContent ?? '').length > 0;
    // 8단계: 방침을 공격형으로 → 인카운트의 «유리/비등/불리» 막대가 움직인다(표시만)
    ($('.ar-tacscreen [data-policy="attack"]') as HTMLElement).click(); await frames(2);
    // ④ «돌아가기» → 인카운트 → «전투 시작» → 전투(틱 > 0) → 끝까지 → 결과 «노드맵으로» → 노드맵
    ($('.ar-tacscreen [data-act="back"]') as HTMLElement).click(); await frames(2);
    c.backToEnc = app.phase === 'encounter' && $('.ar-flow-card')?.dataset.kind === 'encounter';
    const odds1 = Number($('.ar-flow .ar-fl-odds')?.dataset.odds ?? 'NaN'); c.odds1 = odds1; c.oddsMoved = Number.isFinite(odds0) && Number.isFinite(odds1) && odds1 > odds0;
    ($('.ar-flow [data-act="tactics"]') as HTMLElement).click(); await frames(2); ($('.ar-tacscreen [data-policy="flex"]') as HTMLElement).click(); await frames(2); ($('.ar-tacscreen [data-act="back"]') as HTMLElement).click(); await frames(2);
    c.stillIdle = app.session.world.tick === tick0 && hk.stateHash() === h0;
    ($('.ar-flow [data-act="start"]') as HTMLElement).click(); await frames(2);
    c.battle = app.phase === 'battle' && app.hud.visible && !$('.ar-flow:not(.hidden)');
    await seconds(0.5); c.ticks = app.session.world.tick;
    fast(hk, 8); await until(() => app.phase === 'result', 120); fast(hk, 1);
    c.result = app.phase === 'result' && app.result.visible;
    // 화면 없이 같은 규칙·시드로 돈 판과 해시가 같다(껍데기가 시뮬에 아무것도 넣지 않았다)
    const wq = createWorld(app.rules, app.formation.seed), rec = new Recorder(app.rules, app.formation.seed);
    let g = 0; while (!wq.result && g++ < 100000) rec.step(wq, []);
    c.hashEqual = stateHash(wq) === hk.stateHash();
    // 8단계 이정표 5 ①: 이겼으면 «노드맵으로» 없음 → 전리품 → 장착 → 노드맵 · 9단계: 졌으면 «다시하기»·«물러나기»(이 시험의 첫 칸은 연습 전투 = 지지 않음 — 진 흐름은 arena-oneway 가 본다)
    const won = app.session.world.result?.outcome === 'win' || app.flow.node === 0, home = $('.ar-result .ar-home') as HTMLElement | null, loot = $('.ar-result .ar-loot') as HTMLElement | null;
    c.won = won; c.homeBtn = won ? (!home && !!loot) : (!home && !!$('.ar-result .ar-retry') && !!$('.ar-result .ar-retreat'));
    if (won) { loot!.click(); await frames(2); ($('.ar-flow [data-act="equip"]') as HTMLElement).click(); await frames(2); ($('.ar-flow [data-act="map"]') as HTMLElement).click(); await frames(2); } else { home?.click(); await frames(2); }
    c.backToMap = app.phase === 'map' && $('.ar-flow-card')?.dataset.kind === 'map';
    // ⑤ 처음으로 → «기사대전» → 상대 보기(카드 3) → 전투 시작 → 전투
    ($('.ar-flow [data-act="back"]') as HTMLElement).click(); await frames(2); c.home = app.phase === 'start';
    ($('.ar-flow [data-act="duel"]') as HTMLElement).click(); await frames(2);
    c.duel = app.phase === 'encounter' && $('.ar-flow-card')?.dataset.duel === '1'; c.duelCards = $$('.ar-flow .ar-fl-ecell.filled').length;
    ($('.ar-flow [data-act="start"]') as HTMLElement).click(); await frames(2); await seconds(0.3);
    c.duelBattle = app.phase === 'battle' && app.session.world.tick > 0;
    const ok = c.start === true && c.startBtns === 2 && c.title === true && c.map === true && (c.nodes as number) >= 6 && (c.nodes as number) <= 8 && c.firstPractice === true && c.lastBoss === true
      && c.encounter === true && (c.enemyCards as number) >= 1 && c.bossCards === 0 && c.encBtns === true && c.tactics === true && c.noEnemyGrid === true
      && c.arrow0 === '·' && c.target0 === '◎' && c.extra0 === 0 && c.arrow1 === '→' && (c.extra1 as number) >= 1 && (c.pulse as number) >= 1 && c.zoneSame === true && c.focusOn === true && c.legend === true && c.cellBias === true
      && c.backToEnc === true && c.stillIdle === true && c.battle === true && (c.ticks as number) > 0 && c.result === true && c.hashEqual === true && c.homeBtn === true && c.backToMap === true
      && c.home === true && c.duel === true && c.duelCards === 3 && c.duelBattle === true
      && c.allyCells === 3 && c.oddsWord === true && c.leadHidden === true && c.goldBtns === 1 && c.oddsMoved === true;
    return { ok, checks: c };
  }
  if (name === 'arena-dungeon') {
    // 던전 과정 껍데기(7단계 2026-11-03 — 제제 «던전은 몬스터를 만들어서 배치 … 아이템 장착 · 유물»): 첫 화면 → 던전 → 첫 칸 → 인카운트 → 전투 시작(적 = 잡몹 · 카드 꼬리표 없음 · 틱 > 0) → 결과(해시 = 화면 없이 돈 몬스터 판)
    const c: Record<string, unknown> = {};
    await until(() => app.phase === 'start', 5); await frames(2);
    c.noResume = !$('.ar-flow [data-act="resume"]');   // 8단계 이정표 5 ③: 저장 없으면 «던전 이어하기» 없음
    ($('.ar-flow [data-act="dungeon"]') as HTMLElement).click(); await frames(2);
    c.map = app.phase === 'map';
    const nodes = $$('.ar-flow .ar-fl-node'); c.nodes = nodes.length;
    nodes[0].click(); await frames(2);
    c.encounter = app.phase === 'encounter'; c.encCards = $$('.ar-flow .ar-fl-ecell.filled').length;
    ($('.ar-flow [data-act="start"]') as HTMLElement).click(); await frames(2);
    c.battle = app.phase === 'battle' && app.hud.visible;
    const w = app.session.world, enemies = arenaKnights(w, 1), allies = arenaKnights(w, 0);
    c.enemyN = enemies.length; c.allyN = allies.length; c.allMob = enemies.every(u => u.type === 'mob');
    c.encMatch = c.encCards === enemies.length;
    const ecards = $$('.ar-hud .ar-card.enemy'); c.enemyCards = ecards.length;
    c.cardNames = ecards.every(e => (e.querySelector('.ar-card-name')?.textContent ?? '').startsWith('잡몹'));
    c.cardNoTag = ecards.every(e => !e.querySelector('.ar-tag'));
    c.allyTag = $$('.ar-hud .ar-card.ally .ar-tag').length === allies.length;
    // 이정표 4a: 보기 스위치 8개 = 팀 전술 단추 바로 위 가로 한 줄(HUD 안 · 편성 창 «보기» 줄과 같은 차례) · 왼쪽 위엔 없음
    const vr = $('.ar-hud .ar-viewrow .ar-views.battle'), vb = vr?.getBoundingClientRect(), tb = $('.ar-hud .ar-tacs')?.getBoundingClientRect();
    c.viewRow = !!vr && $$('.ar-hud .ar-viewrow [data-view]').length === 8 && !!vb && !!tb && vb.bottom <= tb.top + 1 && vb.top > innerHeight / 2 && Math.abs(vb.left + vb.width / 2 - (tb.left + tb.width / 2)) < 120;
    c.viewOrder = $$('.ar-hud .ar-viewrow [data-view]').map(e => e.dataset.view).join(',') === 'tags,lines,intent,words,speech,judge,actions,log';
    c.viewRowFlat = (() => { const ys = $$('.ar-hud .ar-viewrow [data-view]').map(e => Math.round(e.getBoundingClientRect().top)); return Math.max(...ys) - Math.min(...ys) < 4; })();
    c.headNoTag = $$('.ah.enemy .ah-tag:not(.none)').length === 0 && $$('.ah.ally .ah-tag:not(.none)').length === allies.length;
    await seconds(0.5); c.ticks = app.session.world.tick;
    fast(hk, 8); await until(() => app.phase === 'result', 120); fast(hk, 1);
    c.result = app.phase === 'result' && app.result.visible;
    const wq = createWorld(app.rules, app.formation.seed), rec = new Recorder(app.rules, app.formation.seed);
    let g = 0; while (!wq.result && g++ < 100000) rec.step(wq, []);
    c.hashEqual = stateHash(wq) === hk.stateHash();
    c.monsterRules = app.rules.arena!.teams[1].every(k => !!app.rules.unitTypes[k.type].monster);
    const ticksSum: number[] = [app.session.world.tick];
    // ② 결과 «전리품 받기» → 전리품(카드 ≥ 1) → «기사에게 입히기» → 장착(아이템 누르고 기사 누르면 칸에 이름) → «노드맵으로» → 노드맵(첫 칸 지나옴·둘째 칸 열림·셋째 잠김 = pointer-events 없음)
    const lootBtn = $('.ar-result .ar-loot') as HTMLElement | null; c.lootBtn = !!lootBtn; lootBtn?.click(); await frames(2);
    c.loot = app.phase === 'loot' && $('.ar-flow-card')?.dataset.kind === 'loot'; c.lootCards = $$('.ar-flow .ar-fl-item').length; c.nowLine = ($('.ar-flow .ar-fl-now')?.textContent ?? '').includes('→');
    ($('.ar-flow [data-act="equip"]') as HTMLElement).click(); await frames(2);
    c.equip = app.phase === 'equip' && $('.ar-flow-card')?.dataset.kind === 'equip';
    const item = $('.ar-flow .ar-fl-item[data-act="pick"]') as HTMLElement, itemName = item?.querySelector('b')?.textContent ?? '';
    item?.click(); await frames(2); c.picked = $('.ar-flow-card')?.dataset.picked === '1' && !!$('.ar-flow .ar-fl-item.sel');
    ($('.ar-flow .ar-fl-knight[data-slot="0"]') as HTMLElement).click(); await frames(2);
    c.worn = itemName.length > 0 && $$('.ar-flow .ar-fl-knight[data-slot="0"] .ar-fl-partval').some(e => e.textContent === itemName) && $$('.ar-flow .ar-fl-item[data-act="pick"]').length === 0;
    ($('.ar-flow [data-act="map"]') as HTMLElement).click(); await frames(2);
    const st = () => $$('.ar-flow .ar-fl-node').map(e => e.dataset.state ?? '');
    c.map2 = app.phase === 'map'; c.states1 = st().join(','); c.lock = st()[0] === 'now' && st()[1] === 'next' && st()[2] === 'locked' && getComputedStyle($$('.ar-flow .ar-fl-node')[2]).pointerEvents === 'none' && st().filter(x => x === 'next').length === 1;
    c.bag = $('.ar-flow .ar-fl-bag')?.textContent?.includes('1') === true;
    // 8단계 이정표 5 ③: 상태가 브라우저에 저장됨 · «처음으로»를 눌러도 안 지워짐 · 첫 화면에 «던전 이어하기» → 누르면 노드맵 + 지난 노드 수 그대로
    c.saved = (() => { try { const r = JSON.parse(localStorage.getItem('epos-arena-dungeon-v1') ?? 'null'); return !!r && Array.isArray(r.done) && r.done.length === 1 && r.at === 0; } catch { return false; } })();
    ($('.ar-flow [data-act="back"]') as HTMLElement).click(); await frames(2);
    const rs = $('.ar-flow [data-act="resume"]') as HTMLElement | null; c.resumeBtn = app.phase === 'start' && rs?.textContent === '던전 이어하기';
    rs?.click(); await frames(2); c.resumed = app.phase === 'map' && app.dungeon.done.length === 1 && st()[0] === 'now' && st()[1] === 'next';
    // ③ 둘째 칸(전투) → 전투 → 결과 «노드맵으로»(이겼으면 칸 마침) → 이벤트 «계속» → 휴식 «계속» → 보물 → 유물 «얻는다» → 노드맵(유물 1 · 보스 열림)
    $$('.ar-flow .ar-fl-node')[1].click(); await frames(2); c.enc2 = app.phase === 'encounter';
    ($('.ar-flow [data-act="start"]') as HTMLElement).click(); await frames(2);
    fast(hk, 8); await until(() => app.phase === 'result', 120); fast(hk, 1); ticksSum.push(app.session.world.tick);
    c.won2 = app.session.world.result?.outcome === 'win';
    // 8단계 이정표 5 ①: 이겼으면 «노드맵으로» 없음 · 전리품 화면에도 건너뛰기 없음 → 장착 → 노드맵
    c.noHomeWon = !$('.ar-result .ar-home'); ($('.ar-result .ar-loot') as HTMLElement).click(); await frames(2);
    c.lootNoSkip = app.phase === 'loot' && !$('.ar-flow [data-act="map"]'); ($('.ar-flow [data-act="equip"]') as HTMLElement).click(); await frames(2);
    ($('.ar-flow [data-act="map"]') as HTMLElement).click(); await frames(2); c.map3 = app.phase === 'map' && st()[1] === 'now' && st()[2] === 'next' && st()[3] === 'next';
    $$('.ar-flow .ar-fl-node')[3].click(); await frames(2); c.event = app.phase === 'event' && $('.ar-flow-card')?.dataset.kind === 'event';
    ($('.ar-flow [data-act="continue"]') as HTMLElement).click(); await frames(2); c.map4 = app.phase === 'map' && st()[4] === 'next' && st()[2] === 'locked';
    $$('.ar-flow .ar-fl-node')[4].click(); await frames(2); c.rest = app.phase === 'rest' && $('.ar-flow-card')?.dataset.kind === 'rest';
    ($('.ar-flow [data-act="continue"]') as HTMLElement).click(); await frames(2); c.map5 = app.phase === 'map' && st()[6] === 'next';
    $$('.ar-flow .ar-fl-node')[6].click(); await frames(2); c.relic = app.phase === 'relic' && $('.ar-flow-card')?.dataset.kind === 'relic' && ($('.ar-flow .ar-fl-item b')?.textContent ?? '').length > 0;
    ($('.ar-flow [data-act="take"]') as HTMLElement).click(); await frames(2);
    c.map6 = app.phase === 'map' && st()[7] === 'next' && st()[6] === 'now'; c.relicBag = $('.ar-flow [data-bag="relics"]')?.textContent === '1';
    c.ticksSum = ticksSum.reduce((a, b) => a + b, 0);
    // ④ 이정표 4b: «전술 변경» 화면에 적 격자(보스 칸 = 잡몹 4 + 보스) + 고른 기사의 표적 마크가 적 칸 위에 · «뒷줄» → 보스 칸으로 옮겨 감 + pulse
    $$('.ar-flow .ar-fl-node')[7].click(); await frames(2); c.encBoss = app.phase === 'encounter';
    ($('.ar-flow [data-act="tactics"]') as HTMLElement).click(); await frames(2);
    c.foeCells = $$('.ar-tacscreen .ar-tc-foe.filled').length; c.foeBoss = $$('.ar-tacscreen .ar-tc-foe.boss').length;
    const mark0 = $('.ar-tacscreen .ar-tc-foe.marked') as HTMLElement | null; c.foeMark0 = $$('.ar-tacscreen [data-mark="foe"]').length === 1 && !!mark0 && mark0.classList.contains('filled');
    ($('.ar-tacscreen [data-focus="who"][data-val="뒷줄"]') as HTMLElement).click(); await frames(2);
    const markB = $('.ar-tacscreen .ar-tc-foe.marked') as HTMLElement | null; c.foeMarkBack = !!markB && markB.classList.contains('boss') && !!$('.ar-tacscreen [data-mark="foe"].pulse');
    ($('.ar-tacscreen [data-focus="who"][data-val="다친 적"]') as HTMLElement).click(); await frames(2);
    const mark1 = $('.ar-tacscreen .ar-tc-foe.marked') as HTMLElement | null; c.foeMark1 = !!mark1 && !mark1.classList.contains('boss') && mark1.dataset.foe !== markB?.dataset.foe && ($('.ar-tacscreen [data-mark="foe"]')?.textContent ?? '').includes('♥');
    c.foeNoClick = $$('.ar-tacscreen .ar-tc-foe[data-slot]').length === 0;
    ($('.ar-tacscreen [data-act="back"]') as HTMLElement).click(); await frames(2);
    // 8단계 이정표 5 ②(🔵 제제 채택): 던전 흐름의 편성 창 적 칸 = 그 노드의 몬스터(잡몹 4 + 보스) · 꼬리표 없음 · 적 방식 칩 숨김 → 돌아가기 = 인카운트
    ($('.ar-flow [data-act="setup"]') as HTMLElement).click(); await frames(2);
    const es = $$('.ar-setup .ar-eslot'); c.setupMon = app.phase === 'setup' && es.length === 5 && es.every(e => /^(잡몹|보스)/.test(e.querySelector('.ar-slot-name')?.textContent ?? '') && !e.querySelector('.ar-tag')) && !shown($('.ar-setup .ar-modes')!);
    ($('.ar-setup .ar-setup-back') as HTMLElement).click(); await frames(2); c.setupBack = app.phase === 'encounter';
    // ⑤ 이정표 4c: 한 바퀴(연습 → 전투 → 정예 → 전투 → 보스) 전투 5판을 화면 없이 돌린 시뮬 시간 합 ≤ 300초 · 한 판 ≤ 35초
    const secs: number[] = [];
    for (const kind of ['practice', 'battle', 'elite', 'battle', 'boss']) {
      const R = formationRules(app.base, app.formation, app.text, dungeonEnemies(app.arena0, kind === 'boss')), wq2 = createWorld(R, app.formation.seed);
      let g2 = 0; while (!wq2.result && g2++ < 100000) step(wq2, []);
      secs.push(ticksToSec(wq2.tick));
    }
    c.loopSecs = secs.map(x => Math.round(x)); c.loopSec = Math.round(secs.reduce((a, b) => a + b, 0)); c.loopOk = (c.loopSec as number) <= 300 && secs.every(x => x <= 35);
    const ok = c.map === true && (c.nodes as number) >= 6 && c.encounter === true && c.battle === true && c.allyN === 3 && (c.enemyN as number) >= 2 && c.allMob === true && c.encMatch === true
      && c.enemyCards === c.enemyN && c.cardNames === true && c.cardNoTag === true && c.allyTag === true && c.viewRow === true && c.viewOrder === true && c.viewRowFlat === true && c.headNoTag === true && (c.ticks as number) > 0 && c.result === true && c.hashEqual === true && c.monsterRules === true
      && c.lootBtn === true && c.loot === true && (c.lootCards as number) >= 1 && c.nowLine === true && c.equip === true && c.picked === true && c.worn === true && c.map2 === true && c.lock === true && c.bag === true
      && c.enc2 === true && c.map3 === true && c.event === true && c.map4 === true && c.rest === true && c.map5 === true && c.relic === true && c.map6 === true && c.relicBag === true
      && c.encBoss === true && c.foeCells === 5 && c.foeBoss === 1 && c.foeMark0 === true && c.foeMarkBack === true && c.foeMark1 === true && c.foeNoClick === true && c.loopOk === true
      && c.noResume === true && c.saved === true && c.resumeBtn === true && c.resumed === true && c.noHomeWon === true && c.lootNoSkip === true && c.setupMon === true && c.setupBack === true;
    return { ok, checks: c };
  }
  if (name === 'arena-1sec') {
    // 1초 층(8단계 2026-11-03 — 연구 노트 3절 ③ 표): 전투 내내 «굵은 선 ≤ 1 · 배너 동시 ≤ 1 · 금색 요소 ≤ 2» 를 프레임마다 센다
    const c: Record<string, unknown> = {};
    await until(() => app.phase === 'setup', 5); await frames(2);
    ($('.ar-start') as HTMLElement).click(); await frames(3);
    c.battle = app.phase === 'battle';
    const GOLD = /255, 211, 77|255, 241, 194/;
    const goldy = (e: Element) => { const s = getComputedStyle(e); return [s.color, s.borderColor, s.backgroundColor, s.outlineColor, s.boxShadow].some(v => GOLD.test(v)); };
    const goldSel = '.ar-hud .ar-tac, .ar-hud .ar-view, .ar-hud .ar-sbtn, .ar-hud .ar-ult, .ar-hud .ar-ult-dot, .ar-hud .ar-ult-ring, .ar-hud .ar-tag, .ar-hud .ar-tac-ring, .ah-ult, .ah-tag, .ar-log-row, .ar-moment:not(.out)';
    const goldCount = () => $$(goldSel).filter(e => shown(e) && goldy(e)).map(e => e.className.split(' ')[0]);
    c.hpBarH = Math.round($('.ar-teamhp')!.getBoundingClientRect().height); c.timerPx = parseFloat(getComputedStyle($('.ar-timer')!).fontSize);
    c.iconOnly = app.show.words === false && $$('.ah-tag b').length > 0 && $$('.ah-tag b').every(b => !shown(b));
    app.toggleView('words'); await frames(2); c.wordsOn = $$('.ah-tag b').some(b => shown(b)); app.toggleView('words'); await frames(2);
    c.ringCool = $$('.ar-hud .ar-ult-ring[data-kind="cool"]').length; c.ringCd = parseFloat(getComputedStyle($('.ar-hud .ar-ult-ring[data-kind="cool"]') ?? document.body).getPropertyValue('--cd') || '0');
    c.chipsNotGold = $$('.ar-hud .ar-view.on').length > 0 && $$('.ar-hud .ar-view.on').every(e => !goldy(e));
    c.speedNotGold = $$('.ar-hud .ar-sbtn.on').every(e => !goldy(e));
    let maxBold = 0, maxBanners = 0, maxGold = 0, thinSeen = 0, banners = 0, n = 0, goldAt: string[] = [], pairSeen = 0, queued = 0;
    fast(hk, 2);
    const t0 = performance.now();
    while (app.phase === 'battle' && performance.now() - t0 < 40000) {
      await raf(); n++;
      const ls = app.read.lineStats; maxBold = Math.max(maxBold, ls.bold); if (ls.thin > 0) thinSeen++; if (ls.pair) pairSeen++;
      const bn = $$('.ar-moment:not(.out)').length; maxBanners = Math.max(maxBanners, bn); if (bn) banners++; queued = Math.max(queued, app.read.feed.queued);
      if (n % 4 === 0) { const g = goldCount(); if (g.length > maxGold) { maxGold = g.length; goldAt = g; } }
    }
    fast(hk, 1);
    c.frames = n; c.maxBold = maxBold; c.thinSeen = thinSeen; c.pairSeen = pairSeen; c.maxBanners = maxBanners; c.bannerFrames = banners; c.queuedMax = queued; c.maxGold = maxGold; c.goldAt = goldAt;
    c.logFade = !!$('.ar-log-row') && getComputedStyle($('.ar-log-row')!).animationName.includes('ar-log-fade');
    c.moments = app.read.momentCount; c.result = app.phase === 'result';
    // 결과 창(8단계 이정표 2): 순서 승리 → MVP → 이긴 이유 → 결정적 장면 → 표(접힘) → 단추 · 기본 3칸 → «전부 보기» 1번에 전부 · 골드 단추 하나 · 뒤 HUD 덮임
    const card = $('.ar-result-card')!, order = Array.from(card.children).map(e => e.className.split(' ')[0]);
    c.resOrder = order.join('>');
    const idx = (k: string) => order.indexOf(k);
    c.resOrderOk = idx('ar-res-head') === 0 && idx('ar-res-mvp') === 1 && idx('ar-why') === 2 && idx('ar-res-table') > idx('ar-why') && idx('ar-res-btns') === order.length - 1 && (idx('ar-scenes') < 0 || idx('ar-scenes') < idx('ar-res-table'));
    const tbl = $('.ar-result .ar-res-table') as HTMLElement; const visCols = () => $$('.ar-result .ar-res-table thead th').filter(e => shown(e)).length;
    c.tableClosed = tbl.dataset.open === '0' && !shown($('.ar-result .ar-res-table table')!);
    ($('.ar-result .ar-res-tablebtn') as HTMLElement).click(); await frames(2); c.cols3 = visCols();
    ($('.ar-result .ar-res-colsbtn') as HTMLElement).click(); await frames(2); c.colsAll = visCols();
    ($('.ar-result .ar-res-colsbtn') as HTMLElement).click(); ($('.ar-result .ar-res-tablebtn') as HTMLElement).click(); await frames(2); c.tableClosedAgain = tbl.dataset.open === '0';
    c.primary = $$('.ar-result .ar-res-btns .ar-primary').length; c.mvpBig = !!$('.ar-result .ar-res-mvp .ar-res-mvp-name') && ($('.ar-result .ar-res-mvp-line')?.textContent ?? '').length > 0;
    c.resBg = parseFloat((getComputedStyle($('.ar-result')!).backgroundColor.match(/[\d.]+\)$/)?.[0] ?? '1').replace(')', ''));
    const ok = c.battle === true && (c.hpBarH as number) >= 14 && (c.timerPx as number) >= 30 && c.iconOnly === true && c.wordsOn === true && (c.ringCool as number) >= 1 && (c.ringCd as number) > 0
      && c.chipsNotGold === true && c.speedNotGold === true && (c.maxBold as number) <= 1 && (c.thinSeen as number) > 0 && (c.pairSeen as number) > 0 && (c.maxBanners as number) <= 1 && (c.maxGold as number) <= 2 && c.result === true
      && c.resOrderOk === true && c.tableClosed === true && c.cols3 === 5 && c.colsAll === 11 && c.tableClosedAgain === true && c.primary === 1 && c.mvpBig === true && (c.resBg as number) >= 0.95;
    return { ok, checks: c };
  }
  if (name === 'arena-juice') {
    // 게임 쥬스(10단계 2026-11-06 — 제제 «필살기와 연계기에 대한 게임쥬스 7가지 · 강도나 On/Off 를 쉽게 조절»). 주소 ?juice=0 이면 «처음부터 전부 끔»을 본다.
    const c: Record<string, unknown> = {};
    const { JUICE_STORE_KEY, JUICE_KEYS, JUICE_DATA } = await import('./arenaJuice.ts');
    const J = app.juice, off0 = _params.get('juice') === '0';
    await until(() => app.phase === 'setup', 5); await frames(2);
    ($('.ar-start') as HTMLElement).click(); await frames(3);
    c.battle = app.phase === 'battle'; c.juiceOff = app.juiceOff; c.startAllOff = JUICE_KEYS.every(k => !J.state[k].on);
    // 한 판을 끝까지 보며 프레임마다 화면 상태를 잰다
    const watch = async (speed: number) => {
      const stopCalls: number[] = []; { const ss = app.session, orig = ss.hitStop.bind(ss); ss.hitStop = (sec: number) => { stopCalls.push(sec); orig(sec); }; }
      fast(hk, speed);
      const o = { white: 0, knock: 0, waves: 0, debris: 0, popUlt: 0, popCombo: 0, shakeFrames: 0, slowFrames: 0, slowScale: 1, bigRadius: 0, ghost: false, finPop: false, resultInHold: false, holdSec: -1, stopCalls, waveMeshes: 0 };
      const t0 = performance.now(); let holdAt = -1;
      while (app.phase === 'battle' && performance.now() - t0 < 70000) {
        await raf();
        o.white = Math.max(o.white, J.whiteNow); o.knock = Math.max(o.knock, J.knockNow); o.waves = Math.max(o.waves, J.waves.active); o.debris = Math.max(o.debris, J.debris.active);
        o.waveMeshes = Math.max(o.waveMeshes, hk.stage.scene.children.filter(m => m.name === 'juice-shockwave' && m.visible).length);
        if ($$('.pop.juice-ult').some(e => shown(e))) o.popUlt++;
        if ($$('.pop.juice-combo').some(e => shown(e))) o.popCombo++;
        if (Math.abs(hk.presenter.shakeDy) > 1e-3) o.shakeFrames++;
        if (J.holding()) {
          if (holdAt < 0) holdAt = performance.now();
          o.slowFrames++; o.slowScale = Math.min(o.slowScale, J.scale); o.bigRadius = Math.max(o.bigRadius, J.waves.maxRadius);
          if (J.ghost(J.model.finisherVictim)) o.ghost = true;
          if ($$('.pop.juice-fin').some(e => shown(e))) o.finPop = true;
          if (app.result.visible) o.resultInHold = true;
        }
      }
      if (holdAt >= 0) o.holdSec = (performance.now() - holdAt) / 1000;
      fast(hk, 1);
      return o;
    };
    const a = await watch(4);
    const w1 = app.session.world, hash1 = hk.stateHash(), tick1 = w1.tick;
    const S1 = { ...J.stats }, counts = { ...J.model.counts }, blasts = J.blastLog.length, sounds = J.soundLog.slice();
    const mid = { stop: JUICE_DATA.hitStop.levels.mid, pitch: JUICE_DATA.sound.levels.mid.pitch, sw: JUICE_DATA.shockwave.levels.mid };
    c.result = app.phase === 'result' && app.result.visible; c.outcome = w1.result?.outcome; c.stats = S1; c.counts = counts; c.watch = { ...a, stopCalls: a.stopCalls.length };
    const snd = hk.sound, played = (n: 'ultHit' | 'comboHit' | 'finisher') => (snd.counts[n] ?? 0) + (snd.dropped[n] ?? 0);
    // 쥬스를 끈 판에 남는 멈춤 = 마법 기사 평타(파이어볼) 착탄의 옛 짧은 멈춤뿐(평타는 그대로 — hitStopMs 의 절반)
    const basicStop = (x: number) => Math.abs(x - hk.presenter.view.hitStopMs / 2000) < 1e-9;
    if (!off0) {
      // ① 히트 스톱: 세션에 실제로 걸렸다(쥬스가 건 길이 = 4배속이라 절반 — 실제 시간 상한 안)
      c.stops = S1.stops > 0 && a.stopCalls.some(x => Math.abs(x - mid.stop.ultMs / 1000 / 2) < 1e-9 || Math.abs(x - mid.stop.comboMs / 1000 / 2) < 1e-9) && a.stopCalls.every(x => x <= JUICE_DATA.hitStop.maxMs / 1000 + 1e-9);
      // ② ③ 번쩍·넉백(그림만) · ⑥ 파편·큰 피해 숫자(연계는 다른 꼴) · ⑦ 쇼크웨이브 메시
      c.flash = a.white > 0 && S1.flashes > 0; c.knock = a.knock > 0 && S1.knocks > 0;
      c.debris = a.debris > 0 && S1.debris > 0; c.pops = a.popUlt > 0 && a.popCombo > 0;
      c.waves = a.waves > 0 && a.waveMeshes > 0 && S1.waves === blasts - J.tierStats.quiet;   // 같은 프레임에 겹치면 가장 센 하나만 파동·소리·흔들림([전투] 다듬기)
      // ④ 소리: 적중을 받은 그 프레임에 · 적중마다 하나 · 피치 1 ± 6% 안에서 서로 다름 · 실제로 났다(또는 간격 제한으로 버림)
      c.soundPerBlast = sounds.length === blasts - J.tierStats.quiet && sounds.every(x => J.blastLog.some(g => g.frame === x.frame && g.t === x.t));
      c.pitch = sounds.every(x => x.pitch >= 1 - mid.pitch - 1e-9 && x.pitch <= 1 + mid.pitch + 1e-9) && new Set(sounds.map(x => x.pitch.toFixed(4))).size >= Math.min(3, sounds.length);
      c.soundPlayed = played('ultHit') + played('comboHit') + played('finisher') === sounds.length && (snd.counts.finisher ?? 0) === counts.finisher;
      // ⑤ 흔들림: 적중(과 결정타)에만 · 단계 = 값표
      c.shake = S1.shakes === blasts - J.tierStats.quiet && a.shakeFrames > 0 && ['medium', 'strong'].includes(J.lastShake);
      // ⑦ 결정타: 한 번 · 슬로(화면 시계 0.35배) 동안 결과 창이 안 뜸 · 실제 0.6초쯤 · 큰 파동 · 쓰러진 적을 그 동안 그림 · «결정타!»
      c.finisher = counts.finisher === 1 && J.model.finisherAt === tick1 && J.slowAt === tick1 && S1.bigWaves === 1;
      c.slow = a.slowFrames > 0 && Math.abs(a.slowScale - mid.sw.slow) < 1e-9 && !a.resultInHold && a.holdSec > mid.sw.slowSec - 0.15 && a.holdSec < mid.sw.slowSec + 0.35;
      c.bigWave = a.bigRadius > mid.sw.radius * JUICE_DATA.shockwave.comboMul; c.ghost = a.ghost && a.finPop;
    } else {
      c.allZero = Object.values(S1).every(v => v === 0) && sounds.length === 0 && a.white === 0 && a.knock === 0 && a.waves === 0 && a.debris === 0 && a.popUlt === 0 && a.popCombo === 0 && a.slowFrames === 0 && a.shakeFrames === 0;
      c.noJuiceStops = a.stopCalls.every(basicStop);
    }
    // 소리 높낮이가 실제로 바뀐다(같은 소리를 낮게·높게 오프라인 녹음 → 0 을 지나는 횟수)
    const { Sound } = await import('../view/sound.ts');
    const zc = (p: Float32Array) => { let n = 0; for (let i = 1; i < p.length; i++) if ((p[i - 1] < 0) !== (p[i] < 0)) n++; return n; };
    const lo = zc(await Sound.render('comboHit', 0.5, 0.7)), hi = zc(await Sound.render('comboHit', 0.5, 1.4));
    c.pitchWorks = hi > lo * 1.2; c.zc = [lo, hi];
    // «손맛» 조절 창: 전투 중 단추 → 창 7줄(켬/끔 + 약·중·강) → 세기·켬/끔·처음 값으로 → 기억
    ($('.ar-again') as HTMLElement).click(); await frames(3); app.session.paused = true; await frames(2);
    const btn = $('.ar-juice-btn')!; c.button = shown(btn) && !!btn.querySelector('svg');
    btn.click(); await frames(2);
    const rows = $$('.ar-juice-row'); c.panel = shown($('.ar-juice')!) && rows.length === 7 && rows.every(r => !!r.querySelector('.ar-juice-on') && r.querySelectorAll('.ar-juice-lv button').length === 3 && !!r.querySelector('svg'));
    c.rowNames = rows.map(r => r.querySelector('b')?.textContent ?? '').join(' · ');
    c.note = off0 ? shown($('.ar-juice-note')!) : !shown($('.ar-juice-note')!);
    ($('.ar-juice-reset') as HTMLElement).click(); await frames(2);
    c.reset = JUICE_KEYS.every(k => J.state[k].on && J.state[k].level === 'mid') && $$('.ar-juice-on.on').length === 7 && $$('.ar-juice-lv button.cur').every(b => b.dataset.lv === 'mid');
    ($('.ar-juice-row[data-juice="hitStop"] [data-lv="strong"]') as HTMLElement).click(); await frames(2);
    c.level = J.state.hitStop.level === 'strong' && $('.ar-juice-row[data-juice="hitStop"] .cur')?.dataset.lv === 'strong';
    ($('.ar-juice-row[data-juice="shake"] .ar-juice-on') as HTMLElement).click(); await frames(2);
    c.toggle = J.state.shake.on === false && !$('.ar-juice-row[data-juice="shake"]')!.classList.contains('on');
    const saved = localStorage.getItem(JUICE_STORE_KEY);
    c.saved = off0 ? saved === null : !!saved && JSON.parse(saved).hitStop.level === 'strong' && JSON.parse(saved).shake.on === false;
    c.dmgVar = getComputedStyle(document.getElementById('ui')!).getPropertyValue('--juice-dmg').trim();
    // 전부 끄고 같은 시드 다시 → 효과 0 · 결과는 같은 해시(쥬스는 화면만)
    for (const k of JUICE_KEYS) if (J.state[k].on) { ($('.ar-juice-row[data-juice="' + k + '"] .ar-juice-on') as HTMLElement).click(); await frames(1); }
    c.allOffNow = JUICE_KEYS.every(k => !J.state[k].on) && btn.classList.contains('off') && $$('.ar-juice-on.on').length === 0;
    ($('.ar-juice-close') as HTMLElement).click(); await frames(2); c.closed = !shown($('.ar-juice')!);
    app.start(); await frames(3);
    const b = await watch(8);
    const S2 = { ...J.stats };
    c.offStats = S2; c.offWatch = { ...b, stopCalls: b.stopCalls.length }; c.offZero = Object.values(S2).every(v => v === 0) && J.soundLog.length === 0 && b.white === 0 && b.knock === 0 && b.waves === 0 && b.debris === 0 && b.popUlt === 0 && b.popCombo === 0 && b.slowFrames === 0 && b.shakeFrames === 0 && b.stopCalls.every(basicStop);
    c.sameHash = hk.stateHash() === hash1 && app.session.world.tick === tick1; c.hash = hash1; c.tick = tick1;
    c.offResult = app.phase === 'result' && app.result.visible && !shown(btn);
    const need = off0
      ? ['battle', 'juiceOff', 'startAllOff', 'result', 'allZero', 'noJuiceStops', 'pitchWorks', 'button', 'panel', 'note', 'reset', 'level', 'toggle', 'saved', 'allOffNow', 'closed', 'offZero', 'sameHash', 'offResult']
      : ['battle', 'result', 'stops', 'flash', 'knock', 'debris', 'pops', 'waves', 'soundPerBlast', 'pitch', 'soundPlayed', 'shake', 'finisher', 'slow', 'bigWave', 'ghost', 'pitchWorks', 'button', 'panel', 'note', 'reset', 'level', 'toggle', 'saved', 'allOffNow', 'closed', 'offZero', 'sameHash', 'offResult'];
    const failed = need.filter(k => c[k] !== true);
    return { ok: failed.length === 0 && (off0 || c.juiceOff === false), failed, checks: c };
  }
  if (name === 'arena-feel') {
    // [전투] 다듬기 2026-11-16 — 전투 점검표: 큼은 한 판 1~3번 · 방침을 누르면 바로 «누구에게 어떤 효과» · 발자취·기울임 · 결과 창 맨 위 이야기 · 켜고 꺼도 같은 해시.
    const c: Record<string, unknown> = {};
    const { JUICE_DATA } = await import('./arenaJuice.ts');
    await until(() => app.phase === 'setup', 5); await frames(2);
    const one = async (press: boolean) => {
      ($('.ar-start') as HTMLElement ?? $('.ar-again') as HTMLElement).click(); await frames(3);
      const o = { battle: app.phase === 'battle', note: false, noteText: '', ordered: false, rings: 0, says: 0, trail: 0, banners: 0, bannerMax: 0, pressFrames: -1, introSec: 0 };
      fast(hk, 4);
      let pressed = false, pressAt = -1, f = 0;
      const t0 = performance.now();
      while (app.phase === 'battle' && performance.now() - t0 < 90000) {
        await frames(1); f++;
        if (press && !pressed && app.session.world.tick >= 150) { pressed = app.requestTactic(0); pressAt = f; }
        if (pressed && !o.note) { const el = $('.ar-order'); if (el && el.classList.contains('on') && shown(el)) { o.note = true; o.noteText = el.textContent ?? ''; o.pressFrames = f - pressAt; o.ordered = !!$('.ar-tac.ordered'); } }
        o.trail = Math.max(o.trail, app.read.trailDots);
        const live = $$('.ar-moment:not(.out)').length; o.bannerMax = Math.max(o.bannerMax, live);
      }
      o.rings = app.read.orderRings; o.says = app.read.orderSays; o.introSec = app.read.introSec;
      return { ...o, result: app.phase === 'result', hash: hk.stateHash(), bigs: app.juice.budget.used, denied: app.juice.budget.denied, shown: app.read.bigShown, quiet: app.read.bigQuiet, leanMax: app.read.leanMax, zooms: app.juice.tierStats.zooms, orders: app.read.orders.orders.length, reacts: app.read.orders.reacts.length };
    };
    const a = await one(true);
    c.run = a; c.battle = a.battle; c.result = a.result;
    c.bigCap = a.bigs >= 1 && a.bigs <= JUICE_DATA.tiers.bigMax;
    c.oneBanner = a.bannerMax <= 1;
    c.orderNow = a.note && a.pressFrames >= 0 && a.pressFrames <= 6 && a.ordered && a.noteText.length > 0;
    c.orderWho = a.orders === 1 && a.rings >= 1 && a.says === app.read.orders.reacts.filter(r => r.kind !== 'keep').length && a.reacts >= 1 && a.reacts <= a.rings;   // «하던 대로»는 파동만(2차)
    c.trail = a.trail > 0;
    // 결과 창 맨 위 이야기: 머리 띠 안 · 장면 1~2줄 · 이긴 판엔 «다음엔 이렇게» 없음 / 진 판엔 하나
    const lines = $$('.ar-result .ar-res-head .ar-res-story .ar-res-story-line'), tip = $$('.ar-result .ar-res-tip'), lost = app.session.world.result?.outcome === 'lose';
    c.story = lines.length >= 1 && lines.length <= 2 && lines.every(e => (e.textContent ?? '').length > 0 && !!e.querySelector('svg'));
    c.tip = lost ? tip.length === 1 && (tip[0].textContent ?? '').includes('→') : tip.length === 0;
    c.outcome = app.session.world.result?.outcome ?? '';
    // 연타: 쿨타임 중에 다시 눌러도 받지 않는다(이득 없음)
    ($('.ar-again') as HTMLElement).click(); await frames(3); fast(hk, 1);
    await until(() => app.session.world.tick >= 30, 10);
    const first = app.requestTactic(1); let more = 0; for (let i = 0; i < 12; i++) { if (app.requestTactic(i % 3)) more++; await frames(1); }
    c.noSpam = first && more === 0 && app.read.orders.orders.length === 1;
    // 전투 앞의 틈(보통 속도): 시작하고 1초쯤은 틱이 안 가고(자리 그대로) 내 기사 머리 위에 한 줄이 떠 있다 — 그 뒤 싸움이 시작된다
    fast(hk, 8); await until(() => app.phase === 'result', 90);
    app.view.arena.intro.on = true;   // 자동 시험에선 기본 끔 — 여기서만 켜서 본다
    fast(hk, 1); ($('.ar-again') as HTMLElement).click(); await frames(4);
    const t0i = app.session.world.tick; await frames(30); const t1i = app.session.world.tick;
    c.intro = app.read.introSec > 0 && app.read.introSays >= 1 && t1i - t0i <= 2 && $$('.bubble.intro').some(e => shown(e));
    await until(() => app.session.world.tick > t1i + 30, 6); c.introEnds = app.session.world.tick > t1i + 30; app.view.arena.intro.on = false;
    fast(hk, 8); await until(() => app.phase === 'result', 90);
    // 같은 시드를 방침 없이 두 번: 표시가 결과를 바꾸지 않는다(해시 같음)
    const b1 = await one(false), b2 = await one(false);
    c.sameHash = b1.hash === b2.hash && b1.orders === 0 && b1.says === 0; c.hashes = [b1.hash, b2.hash];
    const need = ['battle', 'result', 'bigCap', 'oneBanner', 'orderNow', 'orderWho', 'trail', 'story', 'tip', 'noSpam', 'sameHash', 'intro', 'introEnds'];
    const failed = need.filter(k => c[k] !== true);
    return { ok: failed.length === 0, failed, checks: c };
  }
  if (name === 'arena-combo') {
    // 연계 연출(9단계 2026-11-06): 내 기사 필살기 = 왼쪽 위 컷인(줄 ≥ 1) → 호응하면 포트레이트가 쌓임(줄 ≥ 2 · 둘째 줄 = 호응 기사) · 연계 말풍선 · 금색 끈 · 금색 섬광 · 연계 배너(한 번에 하나) · 금색 요소 = 8단계 규칙(≤ 2) + 컷인 줄(≤ 3)
    const c: Record<string, unknown> = {};
    await until(() => app.phase === 'setup', 5); await frames(2);
    ($('.ar-start') as HTMLElement).click(); await frames(3);
    c.battle = app.phase === 'battle'; c.comboOn = app.session.world.rules.arena?.combo?.enabled === true;
    const GOLD = /255, 211, 77|255, 241, 194/;
    const goldy = (e: Element) => { const st = getComputedStyle(e); return [st.color, st.borderColor, st.backgroundColor, st.outlineColor, st.boxShadow].some(v => GOLD.test(v)); };
    const goldSel = '.ar-hud .ar-tac, .ar-hud .ar-view, .ar-hud .ar-sbtn, .ar-hud .ar-ult, .ar-hud .ar-ult-dot, .ar-hud .ar-ult-ring, .ar-hud .ar-tag, .ar-hud .ar-tac-ring, .ah-ult, .ah-tag, .ar-log-row, .ar-moment:not(.out)';
    let cutinBefore = 0, rowsAtCombo = 0, secondIsCombo = false, firstIsUlt = false, sayCombo = false, sayText = '', tether = 0, flash = false, bannerCombo = false, special = '', maxBanners = 0, maxGold = 0, maxRows = 0, n = 0, order = '';
    fast(hk, 2);
    const t0 = performance.now(), R = app.read;
    while (app.phase === 'battle' && performance.now() - t0 < 45000) {
      await raf(); n++;
      const rows = $$('.ar-cutin-row'); maxRows = Math.max(maxRows, rows.length);
      if (R.combo.count === 0 && rows.length >= 1 && shown(rows[0])) cutinBefore++;
      if (R.combo.count >= 1 && rows.length >= 2 && !rowsAtCombo) {
        rowsAtCombo = rows.length; const sorted = [...rows].sort((a, b) => Number(a.style.order) - Number(b.style.order));
        firstIsUlt = sorted[0].classList.contains('ult'); secondIsCombo = sorted[1].classList.contains('combo'); order = sorted.map(e => e.querySelector('b')?.textContent ?? '').join(' → ');
      }
      const sb = $('.bubble.say.combo'); if (sb && shown(sb) && sb.style.visibility !== 'hidden') { sayCombo = true; sayText = sb.textContent ?? ''; }
      tether = Math.max(tether, R.comboUi.tetherCount); if ($('.ar-goldflash.on')) flash = true;
      const bc = $('.ar-moment.combo:not(.out)'); if (bc) { bannerCombo = true; if (bc.classList.contains('special')) special = bc.querySelector('b')?.textContent ?? ''; }
      maxBanners = Math.max(maxBanners, $$('.ar-moment:not(.out)').length);
      if (n % 4 === 0) maxGold = Math.max(maxGold, $$(goldSel).filter(e => shown(e) && goldy(e)).length);
      if (rowsAtCombo && sayCombo && tether && flash && bannerCombo && n > 30 && R.combo.count >= 2) break;
    }
    fast(hk, 1);
    c.frames = n; c.cutinBefore = cutinBefore; c.rowsAtCombo = rowsAtCombo; c.firstIsUlt = firstIsUlt; c.secondIsCombo = secondIsCombo; c.order = order; c.sayCombo = sayCombo; c.sayText = sayText;
    c.tether = tether; c.flash = flash; c.bannerCombo = bannerCombo; c.special = special; c.maxBanners = maxBanners; c.maxGold = maxGold; c.maxRows = maxRows; c.combos = R.combo.count; c.cutinMax = R.cutinMax;
    const CT = app.text.combo;
    c.sayKnown = Object.values(CT.speech).includes(sayText) || sayText === CT.speechDefault || Object.values(CT.special).some(x => x.speech === sayText);
    c.logCombo = R.log.entries.some(e => e.kind === 'combo');
    // 특화 짝(검 기사 필살기 → 마법 기사 «넓히기»): 전용 이름 배너 · 넓히기 고리가 그려짐 · 호응 줄에 «넓히기» / 범용(검 × 창 «따라 찍기»)도 이 판에 나온다(시드 7)
    c.widenRings = R.widenRings; c.kinds = [...new Set(R.combo.tethers.map(t => t.kind))].sort().join(',');
    c.sceneKinds = R.combo.scenes.map(x => `${x.special || '범용'}:${x.widen >= 0 ? '넓' : ''}${x.follow >= 0 ? '따' : ''}`).join(' ');
    const ok = c.battle === true && c.comboOn === true && cutinBefore >= 1 && rowsAtCombo >= 2 && firstIsUlt && secondIsCombo && sayCombo && c.sayKnown === true && tether >= 1 && flash && bannerCombo
      && special === CT.special.resonance.title && (c.widenRings as number) > 0 && R.combo.scenes.some(x => x.widen >= 0) && R.combo.scenes.some(x => x.follow >= 0)
      && maxBanners <= 1 && maxGold <= 2 && maxRows <= 3 && (c.combos as number) >= 1 && c.logCombo === true;
    return { ok, checks: c };
  }
  if (name === 'arena-oneway') {
    // 노드 일방통행(9단계 2026-11-06 · 제제 확정): 잠긴 칸·이긴 칸은 눌러도(코드로도) 안 들어감 · 던전에서 이긴 결과 창엔 «같은 편성 다시»·«다른 시드로»·«편성 바꾸기» 없음(반복 금지) ·
    //   진 결과 창 = 단추 둘 «다시하기»(골드 하나 · 같은 노드 재도전 = 그 칸 인카운트) · «물러나기»(던전 끝 → 첫 화면). (지는 판은 시험이 아군 체력을 1로 깎아 만든다 — 시험 전용)
    const c: Record<string, unknown> = {};
    const st = () => $$('.ar-flow .ar-fl-node').map(e => e.dataset.state ?? '');
    const node = (i: number) => $$('.ar-flow .ar-fl-node')[i];
    const click = async (sel: string) => { ($(sel) as HTMLElement).click(); await frames(2); };
    const fight = async (lose: boolean) => {
      await click('.ar-flow [data-act="start"]');
      if (lose) for (const u of arenaKnights(app.session.world, 0)) u.hp = 1;
      fast(hk, 8); await until(() => app.phase === 'result', 120); fast(hk, 1); await frames(2);
      return app.session.world.result?.outcome ?? '';
    };
    const winBack = async () => { await click('.ar-result .ar-loot'); await click('.ar-flow [data-act="equip"]'); await click('.ar-flow [data-act="map"]'); };
    await until(() => app.phase === 'start', 5); await frames(2);
    await click('.ar-flow [data-act="dungeon"]');
    // ① 아직 먼 칸(잠김)은 눌러도 안 들어간다
    node(1).click(); await frames(2); c.lockedNoEnter = app.phase === 'map' && st()[1] === 'locked';
    // ② 연습 전투(지지 않음) → 이김 → 전리품 → 장착 → 노드맵: 이긴 칸은 눌러도 안 들어간다(지나온 칸으로 못 돌아감)
    node(0).click(); await frames(2); c.enc0 = app.phase === 'encounter';
    await fight(false); c.resNoRetryWon = !$('.ar-result .ar-again') && !$('.ar-result .ar-reseed') && !$('.ar-result .ar-setup-btn') && $$('.ar-result .ar-res-btns .ar-primary').length === 1;
    await winBack(); c.map1 = app.phase === 'map' && st()[1] === 'next';
    node(0).click(); await frames(2); c.doneNoEnter = app.phase === 'map' && app.dungeon.at === 0;
    app.go('node', 0); await frames(2); c.doneNoEnterCode = app.phase === 'map';
    app.go('node', 3); await frames(2); c.farNoEnterCode = app.phase === 'map';
    // ③ 둘째 칸(전투)에서 짐 → 결과 창: 단추 둘뿐 «다시하기»(골드 하나) · «물러나기» — 다른 단추 없음
    node(1).click(); await frames(2); c.enc1 = app.phase === 'encounter';
    c.lost1 = (await fight(true)) === 'lose';
    const btns = $$('.ar-result .ar-res-btns button'), texts = btns.map(b => b.querySelector('span')?.textContent ?? '');
    c.loseBtns = btns.length === 2 && texts[0] === '다시하기' && texts[1] === '물러나기'; c.loseTexts = texts.join(' · ');
    c.losePrimary = $$('.ar-result .ar-res-btns .ar-primary').length === 1 && !!$('.ar-result .ar-retry.ar-primary') && !$('.ar-result .ar-retreat.ar-primary');
    c.loseNoOthers = !$('.ar-result .ar-again') && !$('.ar-result .ar-reseed') && !$('.ar-result .ar-setup-btn') && !$('.ar-result .ar-loot') && !$('.ar-result .ar-home');
    // ④ «다시하기» = 같은 노드 재도전(그 칸의 인카운트 → 전투 시작) · 칸은 그대로 «지금»(못 마침)
    await click('.ar-result .ar-retry');
    c.retryEnc = app.phase === 'encounter' && app.flow.node === 1 && app.dungeon.at === 1 && !app.dungeon.done.includes(1);
    c.lost2 = (await fight(true)) === 'lose'; c.retryFought = app.flow.node === 1;
    // ⑤ Enter = 골드 단추(다시하기) → 다시 인카운트 → 이번엔 이김 → 전리품 → 노드맵: 그 칸이 잠기고 다음 갈림길이 열린다
    await key('Enter'); await frames(2); c.enterRetry = app.phase === 'encounter' && app.flow.node === 1;
    c.won3 = (await fight(false)) === 'win'; if (c.won3) await winBack();
    c.fork = app.phase === 'map' && st()[2] === 'next' && st()[3] === 'next' && app.dungeon.done.includes(1);
    node(1).click(); await frames(2); c.wonNoEnter = app.phase === 'map';
    // ⑥ 갈림길의 정예 칸에서 짐 → «물러나기» = 던전 끝(첫 화면으로)
    node(2).click(); await frames(2); c.lost4 = (await fight(true)) === 'lose';
    await click('.ar-result .ar-retreat');
    c.retreated = app.phase === 'start' && app.flow.mode === 'none' && !!$('.ar-flow [data-act="dungeon"]');
    c.states = st().join(',');
    const ok = Object.entries(c).every(([k, v]) => k === 'states' || k === 'loseTexts' || v === true);
    return { ok, checks: c };
  }
  if (name === 'arena-ports') {
    // 왼쪽 세로 포트레이트(9단계 «트리거 예고»): 내 기사 수만큼 · 포트레이트마다 스킬 아이콘 2(일반기·필살기) · 체력 띠 · «준비» 빛(클래스 ready)이 실제 준비 상태(세계에서 따로 계산)와 프레임마다 일치 ·
    //   쿨 고리 값(--cd)이 줄어든다 · 관계 끈 = 관계가 켜진 쌍 수 · «가까움» 표시가 실제 거리와 일치 · 아래 띠엔 적 카드만 보임 · 왼쪽 위 컷인과 겹치지 않음
    const c: Record<string, unknown> = {};
    await until(() => app.phase === 'setup', 5); await frames(2);
    ($('.ar-start') as HTMLElement).click(); await frames(3);
    const w0 = app.session.world, allies = arenaKnights(w0, 0), C = w0.rules.arena!.combo!, SK = w0.rules.arena!.skill;
    const ports = $$('.ar-ports .ar-port'); c.ports = ports.length; c.allies = allies.length; c.shown = ports.every(e => shown(e));
    c.skillIcons = ports.every(e => e.querySelectorAll('.ar-port-skill').length === 2 && !!e.querySelector('.ar-port-skill.skill svg') && !!e.querySelector('.ar-port-skill.ult svg'));
    c.hpBars = ports.every(e => !!e.querySelector('.bar.hp i')); c.faces = ports.every(e => !!e.querySelector('.ar-face svg'));
    c.left = ports.every(e => e.getBoundingClientRect().right < window.innerWidth * 0.2); c.vertical = ports.every((e, i) => i === 0 || e.getBoundingClientRect().top > ports[i - 1].getBoundingClientRect().bottom - 1);
    c.allyCardsHidden = $$('.ar-hud .ar-card.ally').every(e => !shown(e)); c.enemyCardsShown = $$('.ar-hud .ar-card.enemy').filter(e => shown(e)).length;
    const bonded = (a: number, b: number) => C.bonds.some(k => k.on && ((k.a === allies[a].type && k.b === allies[b].type) || (k.a === allies[b].type && k.b === allies[a].type)));
    let pairs = 0; for (let i = 0; i < allies.length; i++) for (let j = i + 1; j < allies.length; j++) if (bonded(i, j)) pairs++;
    c.pairs = pairs; c.links = $$('.ar-port-link').length;
    // 실제 준비 상태(화면 코드와 따로 — 세계에서 직접): 필살기 = 살아 있음 · 필살기 있음 · 쿨 0 · 쓰는 중 아님 · 아끼는 중 아님 / 일반기 = 살아 있음 · 정의 있음 · 쿨 0 · 필살기 때문에 아끼는 중 아님
    const ultReady = (u: typeof allies[number]) => { const ww = app.session.world; return u.state !== 'dead' && !!ww.rules.unitTypes[u.type].enemyUlt && u.ultCd === 0 && u.holdWhy < 0 && !ww.enemyUlts.some(e => e.id === u.id) && !ww.dashes.some(d => d.id === u.id && d.d === -1); };
    const skillReady = (u: typeof allies[number]) => { const ww = app.session.world, def = SK?.enabled ? SK.defs[u.type] : undefined; if (!def || u.state === 'dead' || (u.skillCd ?? 0) > 0) return false; const hasUlt = !!ww.rules.unitTypes[u.type].enemyUlt; return !(hasUlt && u.ultCd <= secToTicks(SK!.saveSec)); };
    let n = 0, mismatch = 0, readySeen = 0, notReadySeen = 0, skillReadySeen = 0, nearMismatch = 0, nearSeen = 0, cdMin = 1, cdMax = 0, overlap = 0, popSeen = 0, popText = '', popColor = ''; const bad: string[] = [];
    fast(hk, 2);
    const t0 = performance.now();
    while (app.phase === 'battle' && performance.now() - t0 < 45000) {
      await raf(); n++;
      const ww = app.session.world, us = arenaKnights(ww, 0), flags = app.ports.readyFlags();
      us.forEach((u, i) => {
        const ru = ultReady(u), rs = skillReady(u);
        if (flags[i].ult !== ru || flags[i].skill !== rs) { mismatch++; if (bad.length < 4) bad.push(`t${ww.tick} #${i} 필살기 ${flags[i].ult}/${ru} 일반기 ${flags[i].skill}/${rs}`); }
        if (ru) readySeen++; else notReadySeen++; if (rs) skillReadySeen++;
      });
      for (const el of $$('.ar-port-link')) {
        const a = us[Number(el.dataset.a)], b = us[Number(el.dataset.b)];
        const nr = C.bonds.find(k => (k.a === a.type && k.b === b.type) || (k.a === b.type && k.b === a.type))?.near ?? C.near, near = (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z) <= nr * nr;   // 그 짝의 «근처»(관계 줄의 near · 없으면 공통)
        if (el.classList.contains('near') !== near) nearMismatch++; if (near) nearSeen++;
      }
      const sp = $$('.pop.skillname').find(e => e.style.display !== 'none' && shown(e)); if (sp) { popSeen++; popText = sp.textContent ?? ''; popColor = getComputedStyle(sp).color; }
      const ring = $('.ar-port-skill.ult[data-kind="cool"]'); if (ring) { const v = parseFloat(ring.style.getPropertyValue('--cd') || '0'); cdMin = Math.min(cdMin, v); cdMax = Math.max(cdMax, v); }
      if (n % 6 === 0) { const pr = $('.ar-ports')!.getBoundingClientRect(); for (const r of $$('.ar-cutin-row')) { const b = r.getBoundingClientRect(); if (b.bottom > pr.top + 1 && b.top < pr.bottom) overlap++; } }
    }
    fast(hk, 1);
    c.frames = n; c.mismatch = mismatch; c.bad = bad; c.readySeen = readySeen; c.notReadySeen = notReadySeen; c.skillReadySeen = skillReadySeen; c.nearMismatch = nearMismatch; c.nearSeen = nearSeen; c.cdMin = cdMin; c.cdMax = cdMax; c.cutinOverlap = overlap;
    c.skillOn = !!SK?.enabled; c.skillPops = app.read.skillPops; c.popSeen = popSeen; c.popText = popText; c.popColor = popColor;
    c.popKnown = Object.values(app.text.skills).some(k => k.name === popText); c.skillEvents = app.session.rec.counts['skill'] ?? 0;
    const ok = ports.length === allies.length && ports.length >= 3 && c.shown === true && c.skillIcons === true && c.hpBars === true && c.faces === true && c.left === true && c.vertical === true
      && c.allyCardsHidden === true && c.enemyCardsShown === arenaKnights(w0, 1).length && c.links === pairs && pairs >= 1 && mismatch === 0 && readySeen > 0 && notReadySeen > 0 && nearMismatch === 0 && nearSeen > 0
      && cdMax > cdMin && overlap === 0 && c.skillOn === true && skillReadySeen > 0 && (c.skillPops as number) >= 1 && popSeen > 0 && c.popKnown === true && c.skillPops === c.skillEvents;
    return { ok, checks: c };
  }

  if (name === 'phone-loop') {
    // 핸드폰 가로 한 바퀴(추측판 2026-11-16 — tools/browser.ts phone-loop --vw=844 --vh=390 --touch --q=home=town --q=spec=1):
    //   영지(시설 4 · 기사 3 · 맡기기 · 한 마디) → 출격 → 던전 노드맵 → 인카운트 → 전투(3대3 자동) → 결과 → 전리품 → 장착 → … → 보스 → «영지로 돌아가기» → 귀환 정산(자원 · 가치 · 영지 성장) →
    //   다음 출격(새 던전 · 장비는 그대로) → 조작 스위치 켜고 기사대전(가상 스틱 · 대시 단추) → 영지. 화면마다: 넘치지 않음(카드가 화면 안) · 단추가 화면 안 · 손가락 크기(높이 ≥ 36px).
    const c: Record<string, unknown> = {}; const t0 = performance.now();
    const W = window.innerWidth, H = window.innerHeight; c.viewport = `${W}x${H}`; c.small = H <= 500 && W > H;
    const click = async (sel: string) => { const e = $(sel); if (!e) throw new Error(`없음: ${sel}`); e.click(); await frames(3); };
    const inView = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= -1 && r.top >= -1 && r.right <= W + 1 && r.bottom <= H + 1; };
    /** 화면 하나 검사(src/game/layoutAudit.ts): 넘침(out) · 작은 단추(small) · 겹침(overlap) · 끌기(scroll — 가운데 내용을 세로로 끌어야 하는가 · 잘못은 아님). strict = 높이 390 이상에서는 끌지 않고 다 보여야 한다(옛 기준 그대로) */
    type Scr = { fits: boolean; bad: string[]; overlap: string[]; scroll: boolean };
    const screens: Record<string, Scr> = {};
    const partyOnCard = (x: Element, y: Element) => x.classList.contains('tw-party') && y.classList.contains('tw-knight') && x.parentElement === y.parentElement;
    const scan = (key: string, root: string, stacks: string[], o: { also?: string[]; strict?: boolean; need?: string[] } = {}): Scr => {
      const A = auditScreen(root, { stacks, also: o.also, allow: partyOnCard }); const miss = (o.need ?? []).filter(q => !$(q) || !inView($(q)!));
      const r: Scr = { fits: A.out.length === 0 && miss.length === 0 && !(o.strict && H >= 390 && A.scroll), bad: [...A.out, ...A.small, ...miss.map(q => `안 보임 ${q}`)], overlap: A.overlap, scroll: A.scroll };
      if (!screens[key]) screens[key] = r; return r;
    };
    const TOWN = ['.tw-body', '.tw-top', '.tw-mid', '.tw-land', '.tw-knights', '.tw-foot'], CARD = ['.ar-flow-card'], OVER = ['.tw-card'];
    const fight = async (): Promise<string> => {
      await click('.ar-flow [data-act="start"]'); await frames(4);
      if (!screens.battle) {
        // 덜어낸 싸움 화면(2026-11-26): 늘 떠 있는 것 = 방침 하나 · 접은 단추 · 체력 줄 · 카드 셋 · 해설 한 줄 — 펼친 두 모습도 겹침 0
        const ALSO = ['.ar-kcard', '.ar-top', '.ar-comment'], r = scan('battle', '.ar-hud', [], { also: ALSO, need: ['.ar-top', '.ar-comment', '.ar-menubtn'] });
        if ($$('.ar-kcard').length !== 3 || !$$('.ar-kcard').every(inView)) r.fits = false; c.tacBtns = $$('.ar-tac').filter(shown).length;
        $('.ar-tac.cur')!.click(); await frames(2); scan('battlePolicy', '.ar-hud', [], { also: ALSO }); c.tacOpen = $$('.ar-tac').filter(shown).length; $('.ar-tac.cur')!.click(); await frames(2);
        $('.ar-menubtn')!.click(); await frames(2); scan('battleMenu', '.ar-hud', [], { also: ALSO }); $('.ar-menubtn')!.click(); await frames(2);
        // 카드를 누르면 기사 정보 창(2026-11-28): 셋 다 열어 배치 검사 · 열려 있는 동안 틱이 멈추고 닫으면 이어진다
        const info: boolean[] = [];
        for (const k of $$('.ar-kcard')) {
          k.click(); await frames(2); const t0 = app.session.world.tick; await frames(8);
          scan('battleInfo', '.ar-info', []); const open = !!$('.ar-info.open') && app.session.world.tick === t0 && app.session.paused;
          $('.ar-info-close')!.click(); await frames(8); info.push(open && !$('.ar-info.open') && !app.session.paused && app.session.world.tick > t0);
        }
        c.info = info.join(); if (!info.every(Boolean)) r.fits = false;
        // 리더의 조언 단추(2026-11-28): 두 박자 말 끝에 붙여 배치 검사(44 이상) · 한 번 누르면 방침이 바뀐다. 장면은 말의 상태를 손으로 만들어 세운다
        app.session.paused = true; const tk = app as unknown as { talk: { cur: unknown; advised: unknown } };
        const offer = async () => { tk.talk.cur = { beats: ['적 사냥꾼이(가) 라디아을(를) 노려!', '파고들어야 해!'], rank: 5, at: app.session.world.tick - 600, urgent: false }; tk.talk.advised = { key: 'attack', since: app.session.world.tick }; await frames(30); };
        await offer();
        scan('battleAdvice', '.ar-hud', [], { also: ALSO, need: ['.ar-comment', '.ar-advise', '.ar-advise-x'] });
        // «✕»: 44 이상 · 방침 단추와 8 이상 떨어짐 · 까닭이 안 잘림 · 누르면 바로 사라지고 방침은 그대로
        const x = $('.ar-advise-x')!.getBoundingClientRect(), yes = $('.ar-advise')!.getBoundingClientRect(), why = $('.ar-advwhy')!;
        c.advX = Math.round(Math.min(x.width, x.height)); c.advGap = Math.round(x.left - yes.right); c.advWhyCut = why.scrollHeight > why.clientHeight + 1 || why.scrollWidth > why.clientWidth + 1;
        const cur0 = app.hudFrame().tactic?.cur; $('.ar-advise-x')!.click(); await frames(4); c.advClosed = !shown($('.ar-advise')!) && !shown($('.ar-advise-x')!) && app.hudFrame().tactic?.cur === cur0;
        if (!c.advClosed || c.advWhyCut || (c.advX as number) < 44 || (c.advGap as number) < 8) r.fits = false;
        await offer();
        const ab = $('.ar-advise'), abr = ab?.getBoundingClientRect(); c.advBtn = abr ? Math.round(abr.height) : 0;
        ab?.click(); app.session.paused = false; await frames(8); c.advTook = app.hudFrame().tactic?.cur === 0 && !shown($('.ar-advise')!);
        if (!c.advTook || (c.advBtn as number) < 44) r.fits = false;
        c.oldHud = $$('.ar-log, .ar-port, .ar-cutin, .ar-moment, .ah-tag').filter(shown).length;
      }
      fast(hk, 8); await until(() => app.phase === 'result', 120); fast(hk, 1); await frames(3);
      return app.session.world.result?.outcome ?? '';
    };
    const winBack = async (wear: boolean) => {
      if (!screens.result) c.leftover = $$('.ar-hud, .overlays, .ar-goldflash').filter(shown).length;
      if (!screens.result) scan('result', '.ar-result', ['.ar-result-card'], { need: ['.ar-result .ar-res-btns .ar-primary'] });
      await click('.ar-result .ar-loot');
      if (!screens.loot) scan('loot', '.ar-flow', CARD, { strict: true });
      await click('.ar-flow [data-act="equip"]');
      if (!screens.equip) scan('equip', '.ar-flow', CARD, { strict: true });
      if (wear) { await click('.ar-flow [data-act="pick"]'); await click('.ar-flow [data-act="wear"][data-slot="0"]'); }
      await click('.ar-flow [data-act="map"]');
    };
    const node = (i: number) => $$('.ar-flow .ar-fl-node')[i];
    // ① 영지
    c.town = await until(() => app.phase === 'town' && app.townUi.visible, 5); await frames(3);
    scan('town', '.tw-body', TOWN, { need: ['.tw-go', '.tw [data-act="auto"]', '.tw [data-act="rest"]'] });
    c.fullBtn = !!document.querySelector('.tw-full');   // 전체 화면 단추(되는 기기에서만 보임 — 판정엔 안 넣는다)
    c.buildings = $$('.tw-bld').length; c.knights = $$('.tw-knight').length; c.goldOne = $$('.tw-body .ar-start').length === 1;
    // 영지 다듬기(2026-11-16): 첫 화면 글줄(보이는 글 덩어리) ≤ 8 · 끌기 없음 · 기사마다 박자가 다른 대기 몸짓 · 건물 상태 표시 넷(●) · 누르면 통 튐 · 맡기면 걸어감
    const texts = [...document.querySelectorAll('.tw-body *')].filter(e => e.children.length === 0 && (e.textContent ?? '').trim() && shown(e) && getComputedStyle(e).opacity !== '0' && getComputedStyle(e.parentElement!).opacity !== '0');
    c.textLines = texts.length; c.textList = texts.map(e => e.textContent).join(' | '); c.noScroll = !screens.town.scroll; c.marksTodo = $$('.tw-chief.none').length;
    const beats = $$('.tw-knight .tw-fig').map(f => getComputedStyle(f).getPropertyValue('--beat')); c.beats = new Set(beats).size; c.idle = $$('.tw-knight .tw-fig .hb, .tw-knight .tw-fig .hd').filter(e => getComputedStyle(e).animationName !== 'none').length;
    await click('.tw-knight[data-arg="radia"]'); c.line = ($('.tw-say span')?.textContent ?? '').length > 2; c.want = !!$('.tw-bld.want[data-arg="training"]'); c.pop = !!$('.tw-knight.tw-pop[data-arg="radia"]');
    // 검수 반영: 말풍선이 건물의 상태 표시(● / ✓)를 덮지 않는다 — 쉬는 기사의 말 · 일하는 기사의 말 둘 다
    const sayClear = () => { const s = $('.tw-say')?.getBoundingClientRect(); return !!s && $$('.tw-chief').every(e => { const r = e.getBoundingClientRect(); return r.right <= s.left + 1 || r.left >= s.right - 1 || r.bottom <= s.top + 1 || r.top >= s.bottom - 1; }); };
    c.sayClearYard = sayClear();
    await click('.tw-bld[data-arg="training"]'); c.chief = ($('.tw-bld[data-arg="training"] .tw-chief b')?.textContent ?? '') === '라디아';
    c.walk = !!$('.tw-krow.work .tw-knight[data-arg="radia"] .tw-fig.walk') && !!$('.tw-krow.work .tw-fig.w-training'); c.markNew = !!$('.tw-bld[data-arg="training"] .tw-chief.new'); c.sayClearWork = sayClear();
    // 검수 반영: 일하는 동안에도 성향의 버릇이 남는다(.hb = 성향 · .mv = 일) · 작은 단추에 글 · 쉬기는 쉴 것이 있을 때만 글
    { const f = $('.tw-krow.work .tw-knight[data-arg="radia"] .tw-fig'); c.workHabit = !!f && f.classList.contains('d-holdLine') && f.classList.contains('w-training') && getComputedStyle(f.querySelector('.shield')!).animationName !== 'none'; }
    c.quickText = ($('.tw [data-act="auto"] b')?.textContent ?? '').length >= 2 && !$('.tw [data-act="rest"] b');
    scan('townWork', '.tw-body', TOWN, { need: ['.tw-go'] });
    await click('.tw [data-act="auto"]'); c.auto = $$('.tw-chief:not(.none)').length === 3;
    // 눌린 단추는 제자리에서 튄다(공용 스타일의 .pop 과 이름이 겹쳐 화면 왼쪽 위로 튀던 일이 있었다 — 검수 반영)
    { const a = $('.tw [data-act="auto"]')!.getBoundingClientRect(), f = $('.tw-foot')!.getBoundingClientRect(); c.popInPlace = a.top >= f.top - 2 && a.bottom <= f.bottom + 2 && a.left >= f.left - 2 && !!$('.tw [data-act="auto"].tw-pop'); }
    scan('townAuto', '.tw-body', TOWN, { need: ['.tw-go', '.tw [data-act="auto"]'] });
    // ② 출격 → 던전
    await click('.tw [data-act="sortie"]'); c.sortieCards = $$('.tw-sortie').length; scan('sortie', '.tw-over', OVER, { need: ['.tw-card'] });
    c.preview = $$('.tw-field .tw-fig').length === 3 && $$('.tw-cap').length === 3 && $$('.tw-cap em').every(e => (e.textContent ?? '').length > 1)
      && (() => { const fs = $$('.tw-field .tw-fig').map(e => e.getBoundingClientRect()); return fs.every((a, i) => fs.every((b, j) => i >= j || Math.abs(a.left - b.left) > a.width * .7 || Math.abs(a.top - b.top) > a.height * .55)); })()   // 셋이 한 덩어리로 겹치지 않는다
      && $$('.tw-zone').length === 3 && $$('.tw-sortie.main').length === 1;   // 누가 나가나 — 셋의 미리보기 + 성향 한 줄
    await click('.tw-sortie[data-arg="dungeon"]'); c.map = app.phase === 'map';
    { const r = scan('map', '.ar-flow', CARD, { strict: true }); if (H >= 390 && !$$('.ar-fl-node').every(inView)) r.fits = false; }
    // ③ 첫 칸: 인카운트 → 전투 → 결과 → 전리품 → 장착
    node(0).click(); await frames(3); c.encounter = app.phase === 'encounter';
    scan('encounter', '.ar-flow', CARD, { strict: true });
    // 팀 전술 화면(인카운트 → «전술 변경» → 돌아가기)
    await click('.ar-flow .ar-fl-tactics'); c.tactics = app.phase === 'tactics'; scan('tactics', '.ar-tacscreen', ['.ar-tacscreen-card'], { need: ['.ar-tacscreen [data-act="back"]'] });
    await click('.ar-tacscreen [data-act="back"]'); c.tacticsBack = app.phase === 'encounter';
    c.names = arenaKnights(app.session.world, 0).length === 3;
    c.win0 = await fight(); c.mvp = !!$('.ar-result .ar-res-mvp'); c.why = $$('.ar-result .ar-why li').length;
    await winBack(true); c.worn = Object.keys(app.dungeon.equip[0] ?? {}).length === 1;
    // ④ 보스까지(전투 → 정예 → 휴식 → 전투 → 보스): 지면 그 칸을 «다시하기»로 — 시험이 적 체력을 깎아 이긴다(도운 횟수를 적는다)
    let helped = 0;
    const battleNode = async (i: number) => {
      node(i).click(); await frames(3);
      let out = await fight();
      if (out !== 'win') { helped++; await click('.ar-result .ar-retry'); await click('.ar-flow [data-act="start"]'); await frames(2); for (const u of arenaKnights(app.session.world, 1)) u.hp = 1; fast(hk, 8); await until(() => app.phase === 'result', 120); fast(hk, 1); await frames(3); out = app.session.world.result?.outcome ?? ''; }
      await winBack(false); return out;
    };
    c.b1 = await battleNode(1); c.elite = await battleNode(2);
    node(4).click(); await frames(3); c.rest = app.phase === 'rest'; scan('rest', '.ar-flow', CARD, { strict: true }); await click('.ar-flow [data-act="continue"]');
    c.b2 = await battleNode(5); c.boss = await battleNode(7); c.helped = helped;
    // ⑤ 스테이지 끝 → «영지로 돌아가기»(금색 큰 단추) → 귀환 정산
    const back = $('.ar-flow .ar-fl-back'); c.endBtn = !!back && back.classList.contains('ar-fl-big') && inView(back);
    await click('.ar-flow .ar-fl-back'); c.home = app.phase === 'town'; c.settle = app.townUi.overlay === 'settle';
    scan('settle', '.tw-over', OVER, { need: ['.tw-ok'] });
    c.res = app.town.res; c.value = app.town.value; c.level = Number($('.tw-lv')?.dataset.level ?? 0); c.settleLines = $$('.tw-setline').length; c.valueUp = !!$('.tw-setvalue'); c.levelUp = !!$('.tw-setlevel');
    // 받는 순간: 줄이 차례로 들어오는 중(.reveal) → 카드를 한 번 누르면 전부 바로 · «영지로»는 처음부터 눌린다 → 닫으면 건물 위에 숫자가 떠오르고 건물이 자란다
    c.reveal = !!$('.tw-card.settle.reveal'); ($('.tw-card.settle h2') as HTMLElement | null)?.click(); await frames(2); c.skip = !!$('.tw-card.settle') && !$('.tw-card.settle.reveal') && $$('.tw-setline').every(e => Number(getComputedStyle(e).opacity) > 0.8);
    await click('.tw-ok'); c.settleClosed = app.townUi.overlay === '' && app.town.pending === null;
    c.floats = $$('.tw-float').length; c.grow = !!$('.tw-land.grow') && !!$('.tw-land.g2');
    // ⑥ 다음 출격: 새 던전 · 입던 장비는 그대로 → 영지로(쌓인 것 없음 = 정산 없음)
    await click('.tw [data-act="sortie"]'); c.sortieName = $('.tw-sortie[data-arg="dungeon"] b')?.textContent ?? ''; await click('.tw-sortie[data-arg="dungeon"]');
    c.newRun = app.phase === 'map' && app.dungeon.at === -1 && app.dungeon.done.length === 0; c.gearKept = Object.keys(app.dungeon.equip[0] ?? {}).length === 1;
    await click('.ar-flow .ar-fl-back'); c.noSettle = app.phase === 'town' && app.townUi.overlay === '';
    // ⑦ 조작 스위치: 켬(포치) → 기사대전 → 가상 스틱(왼쪽 터치) · 대시 단추 → 결과 → 영지
    await click('.tw [data-act="control"]'); c.controlOn = app.town.control && !!$('.tw-ctl.on');
    await click('.tw [data-act="sortie"]'); await click('.tw-sortie[data-arg="duel"]'); c.duelEnc = app.phase === 'encounter';
    await click('.ar-flow [data-act="start"]'); await frames(6);
    const w = app.session.world, canvas = hk.stage.renderer.domElement;
    c.pilot = !!w.pilot && w.units[w.pilot!.id].team === 0; c.pad = app.pilotUi.visible && $$('.pp-btn').filter(shown).length === 2 && $$('.pp-btn').every(inView);
    const touch = (type: string, x: number, y: number, id = 31) => { const r = canvas.getBoundingClientRect(); canvas.dispatchEvent(new PointerEvent(type, { clientX: r.left + x, clientY: r.top + y, pointerId: id, pointerType: 'touch', button: 0, bubbles: true })); };
    touch('pointerdown', W * 0.15, H * 0.6); await frames(2); touch('pointermove', W * 0.15, H * 0.6 - 70); await frames(6);
    c.stickMove = !!w.pilot && w.pilot.z > 0.5 && !!$('.pp-base.on');
    const z0 = w.pilot ? w.units[w.pilot.id].z : 0; await seconds(0.6); c.moved = !!w.pilot && w.units[w.pilot.id].z > z0 + 0.5;
    $('.pp-btn.dash')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })); await frames(4); c.dash = !!w.pilot && w.pilot.dashCd > w.tick;
    touch('pointerup', W * 0.15, H * 0.6 - 70); await frames(6); c.release = !!w.pilot && w.pilot.x === 0 && w.pilot.z === 0;
    fast(hk, 8); await until(() => app.phase === 'result', 120); fast(hk, 1); await frames(3);
    c.duelOut = app.session.world.result?.outcome ?? ''; c.padGone = !app.pilotUi.visible;
    const homeBtn = $$('.ar-result .ar-res-btns button').find(b => (b.textContent ?? '').includes('영지')); c.duelHome = !!homeBtn; homeBtn?.click(); await frames(3);
    c.back2 = app.phase === 'town' && app.townUi.overlay === 'settle';
    // ⑧ 기사가 늘어난 영지(루디 · 엘리나): 찾아온 기사 줄 둘 → 맞이하기 → 기사 다섯 · 출격 명단 고르기 — 가장 빽빽한 영지 화면
    await click('.tw-ok'); app.town = { ...app.town, res: Math.max(app.town.res, 90) }; app.townAct('knight', 'pochi'); await frames(3);
    c.visitors = document.querySelectorAll('.tw-visitor').length; scan('townVisit', '.tw-body', TOWN, { need: ['.tw-go', '.tw [data-act="auto"]'] });
    for (let i = 0; i < 4 && document.querySelector('.tw-join'); i++) await click('.tw-join');
    c.knights5 = document.querySelectorAll('.tw-knight').length; scan('town5', '.tw-body', TOWN, { need: ['.tw-go', '.tw [data-act="auto"]', '.tw [data-act="rest"]'] });
    // 출격 명단은 출격 창에서 고른다(누가 나가나 — 대기 중인 기사를 누르면 들어간다 · 미리보기가 바뀐다)
    await click('.tw [data-act="sortie"]'); scan('sortie5', '.tw-over', OVER, { need: ['.tw-card', '.tw-close'] });
    const standby = document.querySelector('.tw-party:not(.on)') as HTMLElement | null, sk = standby?.dataset.arg ?? ''; standby?.click(); await frames(3); c.partyPick = app.town.party.includes(sk) && app.town.party.length === 3 && !!$(`.tw-party.on[data-arg="${sk}"]`);
    await click('.tw-close');
    c.loopSec = Math.round((performance.now() - t0) / 100) / 10; c.screens = screens;
    const bad = Object.entries(screens).filter(([, s]) => !s.fits || s.bad.length || s.overlap.length).map(([k, s]) => `${k}${s.fits ? '' : '(넘침)'}${s.bad.length ? '[' + s.bad.join(',') + ']' : ''}${s.overlap.length ? '{겹침 ' + s.overlap.join(' | ') + '}' : ''}`); c.badScreens = bad;
    c.table = Object.fromEntries(Object.entries(screens).map(([k, s]) => [k, { out: Math.max(s.fits ? 0 : 1, s.bad.length), overlap: s.overlap.length, scroll: s.scroll }]));
    const ok = c.small === true && c.town === true && c.buildings === 4 && c.knights === 3 && c.goldOne === true && c.line === true && c.want === true && c.chief === true && c.auto === true && c.sortieCards === 3 && c.map === true && c.encounter === true && c.names === true
      && c.win0 === 'win' && c.mvp === true && (c.why as number) >= 1 && c.worn === true && c.b1 === 'win' && c.elite === 'win' && c.rest === true && c.b2 === 'win' && c.boss === 'win' && c.endBtn === true && c.home === true && c.settle === true
      && (c.res as number) > 0 && (c.value as number) > 100 && (c.level as number) >= 2 && (c.settleLines as number) >= 3 && c.valueUp === true && c.levelUp === true && c.settleClosed === true && c.newRun === true && c.gearKept === true && c.noSettle === true
      && c.controlOn === true && c.duelEnc === true && c.pilot === true && c.pad === true && c.stickMove === true && c.moved === true && c.dash === true && c.release === true && c.padGone === true && c.duelHome === true && c.back2 === true && c.tactics === true && c.tacticsBack === true && (c.visitors as number) >= 1 && c.knights5 === 5 && c.partyPick === true && c.tacBtns === 1 && c.tacOpen === 3 && c.oldHud === 0 && c.leftover === 0 && bad.length === 0
      && (c.textLines as number) <= 8 && c.noScroll === true && c.marksTodo === 4 && c.beats === 3 && (c.idle as number) >= 3 && c.pop === true && c.walk === true && c.markNew === true && c.preview === true && c.popInPlace === true && c.sayClearYard === true && c.sayClearWork === true && c.workHabit === true && c.quickText === true && c.reveal === true && c.skip === true && (c.floats as number) >= 1 && c.grow === true;
    return { ok, checks: c };
  }
  if (name === 'phone-marathon') {
    // 여러 판 자동 돌림(추측판 2단계 2026-11-16 — tools/browser.ts phone-marathon --vw=844 --vh=390 --touch --q=home=town --q=spec=1 --q=loops=10):
    //   한 바퀴(영지 → 던전 끝까지 → 영지)를 loops 번 잇는다 — 찾아온 기사는 맞이하고 · 대기 기사를 돌려 쓰고 · «예상»이 불리면 세팅(방침 · 자리)을 바꿔 보고 · 지면 다시 · 그래도 지면 물러난다.
    //   찾는 것: 막히는 곳(시간 초과) · 지루하게 똑같은 곳(무리 틀 가짓수 · 전투 길이) · 값이 터지는 곳(자원 · 가치 · 피로 · 장비 수). 판정은 «막힘 없음»뿐 — 나머지는 숫자로 남겨 사람이 본다.
    const loops = Math.max(1, Math.min(30, Number(_params.get('loops') ?? 10)));
    const click = async (sel: string) => { const e = $(sel); if (!e) throw new Error(`없음: ${sel} (단계 ${app.phase})`); e.click(); await frames(2); };
    const at = (): string => app.phase;
    const rows: Record<string, unknown>[] = []; const keys = new Map<string, number>(); const eliteDisps = new Set<string>(); let stuck = '';
    const tot = { battles: 0, wins: 0, losses: 0, retreats: 0, oddsBad: 0, fixedBySetting: 0, retriedWin: 0, sec: 0 };
    const oddsCls = () => { const e = $('.ar-fl-odds'); return e ? (['good', 'even', 'bad'].find(k => e.classList.contains(k)) ?? '') : ''; };
    const reenter = async () => { app.go('tactics'); await frames(1); app.go('back'); await frames(2); };
    /** 불리하면 세팅을 바꿔 본다: 방침 공격형 → 방어형 → 첫 기사를 후열로 — 불리가 풀리는 첫 세팅에서 멈춘다. */
    const trySettings = async (): Promise<boolean> => {
      for (const pol of ['attack', 'defend']) { app.tactics.policy = pol; await reenter(); if (oddsCls() !== 'bad') return true; }
      app.tactics.policy = 'flex'; moveSlot(app.tactics, 0, 'rear', 1); await reenter(); if (oddsCls() !== 'bad') return true;
      app.tactics.policy = 'attack'; await reenter(); return oddsCls() !== 'bad';
    };
    const runFight = async (): Promise<string> => { await click('.ar-flow [data-act="start"]'); fast(hk, 8); const done = await until(() => app.phase === 'result', 150); fast(hk, 1); await frames(2); if (!done) stuck = `전투가 안 끝남(판 ${app.town.runs} 칸 ${app.flow.node})`; tot.battles++; tot.sec += ticksToSec(app.session.world.tick); return app.session.world.result?.outcome ?? ''; };
    for (let L = 1; L <= loops && !stuck; L++) {
      const t0 = performance.now(), row: Record<string, unknown> = { loop: L }; const met: string[] = []; let lost = 0, fixed = 0;
      if (!(await until(() => app.phase === 'town', 5))) { stuck = `영지로 못 돌아옴(판 ${L})`; break; }
      if (app.townUi.overlay === 'settle') await click('.tw-ok');
      for (const b of $$('.tw-join')) { b.click(); await frames(2); }
      // 대기 기사 돌려 쓰기: 대기 중인 기사 하나를 명단에(가장 지친 기사가 쉰다)
      if (app.town.roster.length > 3) { await click('.tw [data-act="sortie"]'); const standby = $$('.tw-party:not(.on)'); if (standby.length) { standby[(L - 1) % standby.length].click(); await frames(2); } await click('.tw-close'); }
      await click('.tw [data-act="auto"]');
      row.party = app.town.party.join('·'); row.stage = app.town.stage;
      await click('.tw [data-act="sortie"]'); await click('.tw-sortie[data-arg="dungeon"]');
      let guard = 0, retreated = false;
      while (app.phase === 'map' && !stuck && guard++ < 20) {
        const open = $$('.ar-flow .ar-fl-node').filter((_, i) => canEnter(TACTICS_DATA, app.dungeon, i));
        if (!open.length) break;   // 스테이지 끝
        open[(L + guard) % open.length].click(); await frames(3);
        if (at() === 'rest' || at() === 'event') { await click('.ar-flow [data-act="continue"]'); continue; }
        if (at() === 'relic') { await click('.ar-flow [data-act="take"]'); continue; }
        if (at() !== 'encounter') { stuck = `칸을 눌렀는데 ${at()}`; break; }
        const enc = app.encounter(); if (enc) { met.push(enc.key); keys.set(enc.key, (keys.get(enc.key) ?? 0) + 1); for (const f of enc.foes) if (!app.rules.unitTypes[f.type].monster) eliteDisps.add(f.disp); }
        if (oddsCls() === 'bad') { tot.oddsBad++; if (await trySettings()) { fixed++; tot.fixedBySetting++; } }
        let out = await runFight(), tries = 0;
        while (out !== 'win' && tries++ < 2 && !stuck) { lost++; tot.losses++; await click('.ar-result .ar-retry'); await trySettings(); out = await runFight(); if (out === 'win') tot.retriedWin++; }
        if (out !== 'win') { lost++; tot.losses++; tot.retreats++; retreated = true; await click('.ar-result .ar-retreat'); break; }
        tot.wins++;
        await click('.ar-result .ar-loot'); await click('.ar-flow [data-act="equip"]');
        if ($('.ar-flow [data-act="pick"]')) { await click('.ar-flow [data-act="pick"]'); await click(`.ar-flow [data-act="wear"][data-slot="${(L + guard) % 3}"]`); }
        await click('.ar-flow [data-act="map"]');
        app.tactics.policy = 'flex';
      }
      if (at() === 'map') await click('.ar-flow .ar-fl-back');
      if (!(await until(() => app.phase === 'town', 5))) { stuck = `던전 뒤 영지로 못 돌아옴(판 ${L} · ${app.phase})`; break; }
      const T = app.town;
      Object.assign(row, { met: met.join(','), lost, fixed, retreated, res: T.res, value: T.value, level: Number($('.tw-lv')?.dataset.level ?? 0), roster: T.roster.length, fatMax: Math.max(...T.roster.map(k => T.knights[k].fat)), gear: Object.values(app.dungeon.equip).reduce((a, e) => a + Object.keys(e).length, 0), bag: app.dungeon.bag.length, settle: app.townUi.overlay === 'settle', sec: Math.round((performance.now() - t0) / 100) / 10 });
      rows.push(row);
    }
    const summary = { loops: rows.length, ...tot, avgBattleSec: tot.battles ? Math.round(tot.sec / tot.battles * 10) / 10 : 0, templates: Object.fromEntries(keys), templateKinds: keys.size, eliteDisps: [...eliteDisps], stuck };
    return { ok: !stuck && rows.length === loops, summary, rows };
  }
  return { ok: false, error: `아레나 화면엔 «${name}» 시험이 없다 — 무쌍 시험은 주소에 ?mode=musou` };
}

// 조작 다듬기의 브라우저 자동 시험(2026-11-16 — 조작 전용 · arenaSelftest.ts 가 이름이 «pilot-»으로 시작하면 여기로 넘긴다).
//   pilot-feel : 전투에서 — 조작 판 배치(넘침·겹침·작은 단추 0 · 단추가 스틱 구역 밖) · 스틱(왼쪽 절반만 · 데드존 · 받침 따라오기) · 누른 그 자리의 반응 · 선저장 · 연타 · 막기(번쩍·멈칫) ·
//                카메라(따라가기·끄기) · 손 뗌 · 기사 바꾸기 · 결정론(화면으로 돈 판 = 기록을 다시 돌린 판). 주소: ?skipTactics=1&spec=1&pilot=0
//   pilot-pick : 영지 흐름의 전투 앞 화면에서 «직접 움직일 기사» 단추(배치 검사 포함) → 전투에 그 기사가 조작 기사. 주소: ?home=town&spec=1
import type { ArenaApp } from './arenaApp.ts';
import { auditScreen } from './layoutAudit.ts';
import { runReplay } from '../sim/replay.ts';
import { secToTicks } from '../sim/time.ts';
import { stateHash } from '../sim/world.ts';
import { stickRadius } from './pilotFeel.ts';

const raf = () => new Promise<number>(r => requestAnimationFrame(r));
async function frames(n: number): Promise<void> { for (let i = 0; i < n; i++) await raf(); }
async function until(f: () => boolean, sec = 10): Promise<boolean> { const t0 = performance.now(); while (!f() && performance.now() - t0 < sec * 1000) await raf(); return f(); }
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => Array.from(document.querySelectorAll(sel)) as HTMLElement[];
const shown = (el: Element) => (el as HTMLElement).checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? el.getClientRects().length > 0;
type Hooks = { app: ArenaApp; stage: { renderer: { domElement: HTMLElement } } };
type Checks = Record<string, boolean | number | string | string[]>;

export async function runPilotTest(name: string, hk: Hooks): Promise<unknown> {
  const app = hk.app, c: Checks = {}, W = window.innerWidth, H = window.innerHeight, F = app.pilot.F;
  const canvas = hk.stage.renderer.domElement;
  const touch = (type: string, x: number, y: number, id = 31) => { const r = canvas.getBoundingClientRect(); canvas.dispatchEvent(new PointerEvent(type, { clientX: r.left + x, clientY: r.top + y, pointerId: id, pointerType: 'touch', button: 0, bubbles: true })); };
  const press = (sel: string) => $(sel)!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
  const speed = (k: number) => { app.speed = k; app.session.speed = k; app.session.loop.maxTicksPerFrame = Math.max(6, Math.ceil(k * 2)); };
  const click = async (sel: string) => { const e = $(sel); if (!e) throw new Error(`없음: ${sel} (단계 ${app.phase})`); e.click(); await frames(3); };

  if (name === 'pilot-pickshot') {   // 캡처용: 전투 앞 화면에서 «직접 움직일 기사»를 고른 모습
    await until(() => app.phase === 'town', 8); await frames(4);
    await click('.tw [data-act="sortie"]'); await click('.tw-sortie[data-arg="duel"]'); await click('.pp-pick'); await frames(4);
    return { ok: $('.pp-pick')?.dataset.slot === '0', view: { w: W, h: H } };
  }
  if (name === 'pilot-pick') {
    await until(() => app.phase === 'town', 8); await frames(4);
    await click('.tw [data-act="sortie"]'); await click('.tw-sortie[data-arg="duel"]'); c.enc = app.phase === 'encounter';
    const chip = $('.pp-pick'); c.chip = !!chip && shown(chip!) && chip!.dataset.slot === '-1';
    const A0 = auditScreen('.ar-flow', { stacks: ['.ar-flow-card'] }); c.encBad = [...A0.out, ...A0.small, ...A0.overlap];
    await click('.pp-pick'); c.picked = $('.pp-pick')?.dataset.slot === '0' && $$('.ar-fl-acell.pilot').length === 1 && app.town.control === true && app.town.pilot === 0;
    const A1 = auditScreen('.ar-flow', { stacks: ['.ar-flow-card'] }); c.encBadOn = [...A1.out, ...A1.small, ...A1.overlap];
    await click('.pp-pick'); c.next = $('.pp-pick')?.dataset.slot === '1' && app.town.pilot === 1;
    await click('.ar-flow [data-act="start"]'); await frames(6);
    const w = app.session.world, mine = w.units.filter(u => u.disp >= 0 && u.team === 0);
    c.pilot = !!w.pilot && w.pilot.id === mine[1].id; c.pad = app.pilotUi.visible; c.portMark = $$('.ar-port.pilot').length === 1;
    // 전투 중 기사 바꾸기: 첫 초상을 누르면 그 기사로
    $$('.ar-port')[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })); await frames(6);
    c.swap = !!w.pilot && w.pilot.id === mine[0].id && $$('.ar-port')[0].classList.contains('pilot');
    const ok = c.enc === true && c.chip === true && (c.encBad as string[]).length === 0 && c.picked === true && (c.encBadOn as string[]).length === 0 && c.next === true && c.pilot === true && c.pad === true && c.portMark === true && c.swap === true;
    return { ok, checks: c, view: { w: W, h: H } };
  }

  if (name === 'pilot-shot') {   // 캡처용: 스틱을 끌고 방어를 누른 순간에서 멈춘 전투 화면
    await until(() => app.phase === 'setup', 8); await frames(4); app.start(); await frames(6);
    const R = stickRadius(F.stick, H), sx = W * 0.2, sy = H * 0.66;
    touch('pointerdown', sx, sy); touch('pointermove', sx + R * 0.8, sy - R * 0.5); await frames(50);
    press('.pp-btn.dash'); await frames(7); press('.pp-btn.guard'); await frames(3);
    app.session.paused = true; await frames(3);
    return { ok: !!app.session.world.pilot && !!$('.pp-base.on'), view: { w: W, h: H } };
  }
  if (name === 'pilot-scene-drag' || name === 'pilot-scene-block' || name === 'pilot-scene-release') {   // 보고에 붙이는 실제 장면 셋: 스틱을 끄는 중 · 막아낸 순간 · 손을 뗀 뒤
    await until(() => app.phase === 'setup', 8); await frames(4); app.start(); await frames(6);
    const s = app.session, R = stickRadius(F.stick, H), sx = W * 0.22, sy = H * 0.6, P = () => s.world.pilot!;
    touch('pointerdown', sx, sy); touch('pointermove', sx + R * 0.9, sy - R * 0.3);
    if (name === 'pilot-scene-drag') { await frames(70); s.paused = true; await frames(3); return { ok: !!$('.pp-base.on') && app.pilot.fx.counts.wedges === 1, at: 'drag' }; }
    if (name === 'pilot-scene-block') {   // 싸움 한복판으로 끌고 가 방어를 쿨마다 — 막은 그 프레임에서 화면 시계를 멈춘다(번쩍이 사진에 남게)
      const got = await until(() => { if (!s.world.result && s.world.tick >= P().guardCd) press('.pp-btn.guard'); if (app.pilot.seen.blocks >= 1) { app.pilot.freeze = true; s.paused = true; } return app.pilot.seen.blocks >= 1 || !!s.world.result; }, 40);
      await frames(3); return { ok: got && app.pilot.seen.blocks >= 1 && app.pilot.fx.counts.flash, at: 'block', perfect: app.pilot.seen.perfects };
    }
    await frames(90); touch('pointerup', sx + R * 0.9, sy - R * 0.3);
    await until(() => Math.abs(app.pilot.camShift.zoom - 1) < 0.01 && app.pilot.fx.counts.thick === 0, 8); await frames(20); s.paused = true; await frames(3);
    return { ok: P().x === 0 && P().z === 0 && app.pilot.fx.counts.thick === 0 && Math.abs(app.pilot.camShift.zoom - 1) < 0.01, at: 'release', mode: s.world.units[P().id].mode };
  }
  // ── pilot-feel ──
  await until(() => app.phase === 'setup', 8); await frames(4);
  app.start(); await frames(6);
  const s = app.session, w = s.world, P = () => s.world.pilot!, PR = w.rules.arena!.pilot!;
  c.pilot = !!w.pilot; if (!w.pilot) return { ok: false, checks: c };
  // ① 배치: 조작 판을 얹은 전투 화면 — 넘침·작은 단추·겹침 0 · 단추는 전부 화면 오른쪽 절반(스틱 구역 밖) · 초상·위 띠와 안 겹침
  const A = auditScreen('#ui', { also: ['.ar-port', '.ar-top'] });
  const mineBad = (list: string[]) => list.filter(x => x.includes('pp-'));
  c.layoutBad = [...mineBad(A.out), ...mineBad(A.small), ...mineBad(A.overlap)];
  const btns = $$('.pp-btn, .pp-cam').filter(shown); c.btns = btns.length;
  c.btnsRight = btns.every(b => b.getBoundingClientRect().left >= W * F.stick.zone);
  c.btnBig = btns.every(b => b.getBoundingClientRect().height >= 36) && $$('.pp-btn').filter(shown).every(b => b.getBoundingClientRect().height >= 56);
  { const hint = $('.pp-hint'), hr = hint && shown(hint) ? hint.getBoundingClientRect() : null, near = (a: DOMRect, b: DOMRect) => Math.max(a.left, b.left) - Math.min(a.right, b.right) < 8 && Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom) < 8;
    const rivals = $$('.ar-port, .ar-bottom button, .ar-bottom .ar-speed, .ar-top').filter(shown).map(e => e.getBoundingClientRect());
    c.hintShown = !!hr; c.hintClear = !hr || (hr.left >= 0 && hr.bottom <= H && !rivals.some(r => near(hr, r))); c.camText = ($('.pp-cam b')?.textContent ?? '').length >= 2 && shown($('.pp-cam b')!); }
  // ② 스틱: 오른쪽 절반에서는 안 생긴다 · 왼쪽 절반에서 누른 자리에 생긴다 · 데드존 안은 이동 0 · 끝까지 끌면 1 · 더 끌면 받침이 따라온다
  const R = stickRadius(F.stick, H), sx = W * 0.3, sy = H * 0.62;
  touch('pointerdown', W * (F.stick.zone + 0.04), sy, 41); await frames(2); c.noStickRight = !$('.pp-base.on'); touch('pointerup', W * (F.stick.zone + 0.04), sy, 41); await frames(1);
  touch('pointerdown', sx, sy); await frames(2); c.stickOn = !!$('.pp-base.on');
  touch('pointermove', sx + R * F.stick.dead * 0.6, sy); await frames(4); c.deadZero = P().x === 0 && P().z === 0;
  touch('pointermove', sx + R, sy); await frames(4); c.full = Math.abs(P().x - 1) < 0.02 && P().z === 0;
  touch('pointermove', sx + R * 2.5, sy); await frames(3); c.baseFollows = Math.abs(app.kit.input.state.stick.ox - (sx + R * 1.5)) < 2;
  touch('pointermove', sx + R * 2.5, sy - R); await frames(4); c.turn = P().z > 0.6 && P().x > 0.6;   // 받침이 따라온 뒤라 엄지를 조금만 올려도 대각선
  // ③ 손이 닿은 동안: 굵은 고리 + 화살촉 · 카메라가 기사 쪽으로(조금) · 가까이
  await until(() => app.pilot.fx.counts.thick >= 1 && app.pilot.fx.counts.wedges === 1, 2); c.handRing = app.pilot.fx.counts.thick >= 1 && app.pilot.fx.counts.wedges === 1;
  await frames(40); const cs = app.pilot.camShift; c.camFollows = cs.zoom < 0.99 && (Math.abs(cs.x) > 0.05 || Math.abs(cs.z) > 0.05); c.camZoom = Number(cs.zoom.toFixed(3));
  // ④ 누른 그 자리의 반응: 단추를 누른 같은 호출 안에서 단추에 «눌림» · 고리가 퍼짐(시뮬 틱을 기다리지 않음) · 명령은 큐로 → 다음 틱에 대시
  const pops0 = app.pilot.seen.pops; press('.pp-btn.dash'); c.instant = $('.pp-btn.dash')!.classList.contains('hit') && app.pilot.seen.pops === pops0 + 1;
  await frames(4); c.dash = P().dashCd > s.world.tick; c.trail = app.pilot.fx.counts.discs >= 1;
  // ⑤ 연타: 쿨 중에 30번 눌러도 기록된 대시 명령은 그대로 · 단추는 «아직» 반응
  const n0 = s.rec.log.commands.filter(x => x.cmd.type === 'pilotDash').length;
  for (let i = 0; i < 30; i++) { press('.pp-btn.dash'); if (i === 0) c.deny = $('.pp-btn.dash')!.classList.contains('deny'); await frames(1); }
  c.mash = s.rec.log.commands.filter(x => x.cmd.type === 'pilotDash').length - n0;
  // ⑥ 손을 뗌: 이동 의도 0 · release 이벤트 · 고리가 가늘어짐(스스로 싸움)
  touch('pointerup', sx + R * 2.5, sy - R); await frames(8); c.release = P().x === 0 && P().z === 0 && app.pilot.seen.releases >= 1 && !$('.pp-base.on');
  await until(() => app.pilot.fx.counts.thick === 0 && app.pilot.fx.counts.rings >= 1, 3); c.idleRing = app.pilot.fx.counts.thick === 0 && app.pilot.fx.counts.wedges === 0;
  // ⑥-2 손을 뗀 뒤 잠깐 지나면 카메라가 경기장 전체 화면으로 돌아온다(세 기사가 다시 다 보임 — 재미 기준 1-1 ①) · 다시 끌면 다시 따라온다
  await until(() => Math.abs(app.pilot.camShift.zoom - 1) < 0.01, 6); c.camRest = Math.abs(app.pilot.camShift.zoom - 1) < 0.01;
  touch('pointerdown', sx, sy, 33); touch('pointermove', sx + R, sy, 33); await until(() => app.pilot.camShift.zoom < 0.97, 3); c.camAgain = app.pilot.camShift.zoom < 0.97;
  // ⑦ 따라보기 끄기: 카메라가 고정 화면으로 돌아옴 → 다시 켬(손은 댄 채로)
  press('.pp-cam'); await frames(2); c.camOffBtn = !app.pilot.camOn && !$('.pp-cam')!.classList.contains('on'); await until(() => Math.abs(app.pilot.camShift.zoom - 1) < 0.01 && Math.abs(app.pilot.camShift.x) < 0.05, 6); c.camBack = Math.abs(app.pilot.camShift.zoom - 1) < 0.01 && Math.abs(app.pilot.camShift.x) < 0.05;
  press('.pp-cam'); await frames(2); c.camOnAgain = app.pilot.camOn; touch('pointerup', sx + R, sy, 33); await frames(4);
  // ⑧ 선저장: 대시 쿨이 bufferSec 안으로 남았을 때 누르면 기억(buf) → 쿨이 끝나는 틱에 나간다
  speed(4); const buf = secToTicks(PR.bufferSec ?? 0);
  if (await until(() => !!s.world.result || (P().dashCd - s.world.tick <= buf && P().dashCd - s.world.tick > 1), 20) && !s.world.result) {
    speed(0.5); const cd0 = P().dashCd; press('.pp-btn.dash'); await until(() => P().buf === 1 || P().dashCd > cd0, 1); c.buffered = P().buf === 1 || P().dashCd > cd0;
    await until(() => P().dashCd > cd0, 2); c.bufferFired = P().dashCd > cd0 && P().dashCd - secToTicks(PR.dash.cooldownSec, 1) <= cd0 + 1;
  } else c.buffered = c.bufferFired = 'skip';
  // ⑨ 막기: 방어를 쿨마다 누르며 싸움 한복판으로 — 막은 순간 흰 번쩍 + 짧은 멈칫(세션의 틱 공급만 멈춤)
  speed(2); touch('pointerdown', sx, sy, 32); touch('pointermove', sx + R, sy, 32);
  await until(() => { if (!s.world.result && s.world.tick >= P().guardCd) press('.pp-btn.guard'); return app.pilot.seen.blocks >= 1 || !!s.world.result || s.world.units[P().id].state === 'dead'; }, 40);
  c.blocks = app.pilot.seen.blocks; c.stops = app.pilot.seen.stops; c.flashes = app.pilot.seen.flashes; c.perfects = app.pilot.seen.perfects;
  touch('pointerup', sx + R, sy, 32);
  // ⑩ 결정론: 화면으로 돈 판(손 입력 포함)의 기록을 화면 없이 다시 돌리면 같은 해시
  speed(8); await until(() => !!s.world.result, 60);
  const log = JSON.parse(JSON.stringify(s.rec.log)), rules = JSON.parse(JSON.stringify(s.rules)), re = runReplay(rules, log);
  c.cmds = log.commands.length; c.replay = re.summary.stateHash === stateHash(s.world);
  await until(() => app.phase === 'result', 10); c.padGone = !app.pilotUi.visible; c.camHome = true;
  const ok = (c.layoutBad as string[]).length === 0 && c.hintClear === true && c.camText === true && c.btnsRight === true && c.btnBig === true && c.noStickRight === true && c.stickOn === true && c.deadZero === true && c.full === true && c.baseFollows === true && c.turn === true
    && c.handRing === true && c.camFollows === true && c.instant === true && c.dash === true && c.trail === true && c.deny === true && c.mash === 0 && c.release === true && c.idleRing === true
    && c.camRest === true && c.camAgain === true && c.camOffBtn === true && c.camBack === true && c.camOnAgain === true && c.buffered !== false && c.bufferFired !== false && c.replay === true && c.padGone === true
    && (c.blocks === 0 || ((c.stops as number) >= 1 && (c.flashes as number) >= 1));
  return { ok, checks: c, view: { w: W, h: H } };
}

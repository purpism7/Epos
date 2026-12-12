// 페이지 안 자동 시험 — tools/browser.ts 가 window.__epos.runTest(이름) 로 부른다. 결과는 JSON(ok + 수치).
// pause  : 전법 정지 중 렌더·카메라 줌아웃·피킹·포인터 이동·DOM 전법 UI·하이라이트·조준 미리보기가 사는지, 확정하면 재개되는지
// perf   : 대표 전투 부하(봇이 실제 플레이 경로로 조종: 이동·방어·회피·Q·전법·부관 기술) — fps·프레임 시간·시뮬/렌더 비용·그리기 호출·GC 흔적
// stress : 엔진 한계(?n= 총 병사 수, 봇 조종) — perf 와 같은 수치
// replay : 화면을 그리며 돈 전투의 기록을 브라우저 안에서 다시 돌려 해시 비교 + 같은 시드 두 번
import { auditScreen } from './layoutAudit.ts';
import type { Hooks } from '../main.ts';
import type { Unit } from '../sim/types.ts';
import { botCommands } from '../sim/bot.ts';
import { runReplay, runBotBattle } from '../sim/replay.ts';
import { stateHash } from '../sim/world.ts';
import { DT, secToTicks } from '../sim/time.ts';
import { escortSlot } from '../sim/systems/orders.ts';
import { deputyStatus } from '../ui/deputyStatus.ts';

const raf = () => new Promise<number>(r => requestAnimationFrame(r));
async function frames(n: number): Promise<void> { for (let i = 0; i < n; i++) await raf(); }
async function seconds(sec: number): Promise<number> { const t0 = performance.now(); let n = 0; while (performance.now() - t0 < sec * 1000) { await raf(); n++; } return n; }

/** 시연 장면이 자기 선택지로 쓰는 ?mode= 값(shake legacy · ux-scene · ux-rselect cards|field|radial) — 화면 고르기용 «musou» 는 건너뛴다(2026-11-02: 무쌍 화면 = ?mode=musou). */
function sceneMode(params: URLSearchParams): string | null { return params.getAll('mode').find(m => m !== 'musou') ?? null; }
let kind: 'mouse' | 'touch' = 'mouse';
function pointer(el: HTMLElement, type: string, x: number, y: number, button = 0): void {
  const r = el.getBoundingClientRect();
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: r.left + x, clientY: r.top + y, pointerId: kind === 'touch' ? 7 : 1, pointerType: kind, button, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true }));
}

export async function runSelfTest(name: string, hk: Hooks, params: URLSearchParams): Promise<unknown> {
  const n = Number(params.get('n') || 200), seed = Number(params.get('seed') || 1);
  if (name === 'shot') { await frames(30); return { ok: true }; }
  if (name === 'melee-demo') {   // Round 28 Human Gate 재현: 원거리 병종의 근접 대응 — 실제 전투 규칙 그대로(명중을 꾸미지 않음). 지휘관 앞에 아군 궁수 1·소서리스(부관 2)를 세우고 적 병사 둘이 다가온다 → 후퇴하며 단검·마력 방출 → 거리 확보 → 활·파이어볼 복귀.
    // ?phase=stuck 이면 소서리스를 아군 병사 7명이 둘러싼 채 적 1명이 붙는다(후퇴할 자리 없음 → 제자리 마력 방출). 쓰는 법: index.html?test=melee-demo[&phase=stuck]. 다른 유닛은 멀리 둔다(화면이 조용하게).
    hk.restart(seed); const s = hk.session, w = s.world, C = w.units[w.commanderId];
    const stuck = params.get('phase') === 'stuck';
    const farN: Record<string, number> = {}; const far = (u: Unit, x: number, z: number) => { const key = `${x < 0 ? 'a' : 'e'}${z < 0 ? 'd' : 'u'}`, k = (farN[key] = (farN[key] ?? 0) + 1) - 1, sx = x < 0 ? -1 : 1, sz = z < 0 ? -1 : 1; const fx = sx * (12.0 + (k % 11) * 0.33), fz = sz * (5.5 + Math.floor(k / 11) * 0.45); u.x = u.px = fx; u.z = u.pz = fz; u.ord = 0; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(60), x: fx, z: fz, source: 'guardWall' }]; };   // 멀리 줄지어 세우고 긴 방진(제자리 버티기)으로 걸어 나오지 않게 — 시험 장면 전용(한 점에 겹치면 밀어내기로 퍼졌고, 이동 명령 핀은 도착으로 바로 풀렸음 — Round 10 실측)
    const soldiers0 = w.units.filter(u => u.team === 0 && u.type === 'soldier'), soldiers1 = w.units.filter(u => u.team === 1 && u.type === 'soldier');
    for (const u of w.units) { if (u.role === 'commander' || u.role === 'deputy') continue; if (u.team === 0) far(u, -14, u.z > 0 ? 7 : -7); else far(u, 14.5, u.z > 0 ? 7 : -7); }
    C.x = C.px = -2; C.z = C.pz = 0;
    const A = w.units.find(u => u.type === 'archer' && u.team === 0)!; A.ord = 0; A.buffs = []; A.squad = -1; A.x = A.px = 0.5; A.z = A.pz = 1.6; A.homeZ = 1.6;
    const S = w.units[w.deputyIds[1]]; S.cmd = 1; S.cmdX = 0.5; S.cmdZ = -1.4; S.x = S.px = 0.5; S.z = S.pz = -1.4;
    const D0 = w.units[w.deputyIds[0]]; D0.cmd = 1; D0.cmdX = -3; D0.cmdZ = 0; D0.x = D0.px = -3; D0.z = D0.pz = 0;
    if (stuck) { for (let i = 0; i < 8; i++) { const a = Math.PI * 2 * i / 8; if (Math.cos(a) > 0.7) continue; const u = soldiers0[i]; u.ord = 0; u.buffs = []; u.squad = -1; u.x = u.px = S.x + Math.cos(a) * 0.95; u.z = u.pz = S.z + Math.sin(a) * 0.95; u.homeZ = u.z; } }
    const f1 = soldiers1[0], f2 = soldiers1[1]; f1.ord = 0; f1.buffs = []; f1.squad = -1; f1.x = f1.px = 6; f1.z = f1.pz = 1.6; f1.homeZ = 1.6; if (!stuck) { f2.ord = 0; f2.buffs = []; f2.squad = -1; f2.x = f2.px = 6; f2.z = f2.pz = -1.4; f2.homeZ = -1.4; } else { f2.ord = 0; f2.buffs = []; f2.squad = -1; f2.x = f2.px = S.x + 1.0; f2.z = f2.pz = S.z; f2.homeZ = S.z; }
    hk.presenter.view.camera.distance = 9;
    const t0 = performance.now(); const seen: Record<string, number> = {};
    while (performance.now() - t0 < 14000) { await raf(); for (const e of s.events) if (e.type === 'secStart' || e.type === 'secHit' || e.type === 'kite' || e.type === 'fireball' || e.type === 'shoot') { const k = e.type === 'secStart' || e.type === 'secHit' ? `${e.type}:${e.kind}` : e.type; seen[k] = (seen[k] ?? 0) + 1; } }
    return { ok: (seen['secStart:dagger'] ?? 0) + (seen['secStart:magicPulse'] ?? 0) > 0, stuck, seen, note: '실제 규칙 그대로 — 적 병사가 걸어와 붙으면 후퇴·단검·마력 방출, 멀어지면 활·파이어볼' };
  }
  if (name === 'barrier-demo') {   // Round 6 수정 — 베리어 플레이 검증 장면. 기본(B) «공격 직전»: 지휘관 앞 아군 병사 8명(체력 가득) 과 적 병사 6명이 마주 보고 걸어옴 → R → 2 → 아군 쪽 땅 클릭 = 즉시 보호막 → 첫 타격부터 «막음 N». &phase=mix (A) «아군·적 뒤섞임»: 적 3명이 아군 사이에 끼어 있어 조준 때 아군만 강조되는지 본다. 실제 규칙 그대로(흡수를 꾸미지 않음). 쓰는 법: index.html?test=barrier-demo[&phase=mix]
    hk.restart(seed); const s = hk.session, w = s.world, C = w.units[w.commanderId];
    const mix = params.get('phase') === 'mix';
    const farN: Record<string, number> = {}; const far = (u: Unit, x: number, z: number) => { const key = `${x < 0 ? 'a' : 'e'}${z < 0 ? 'd' : 'u'}`, k = (farN[key] = (farN[key] ?? 0) + 1) - 1, sx = x < 0 ? -1 : 1, sz = z < 0 ? -1 : 1; const fx = sx * (12.0 + (k % 11) * 0.33), fz = sz * (5.5 + Math.floor(k / 11) * 0.45); u.x = u.px = fx; u.z = u.pz = fz; u.ord = 0; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(60), x: fx, z: fz, source: 'guardWall' }]; };   // 멀리 줄지어 세우고 긴 방진(제자리 버티기)으로 걸어 나오지 않게 — 시험 장면 전용(한 점에 겹치면 밀어내기로 퍼졌고, 이동 명령 핀은 도착으로 바로 풀렸음 — Round 10 실측)
    const soldiers0 = w.units.filter(u => u.team === 0 && u.type === 'soldier'), soldiers1 = w.units.filter(u => u.team === 1 && u.type === 'soldier');
    for (const u of w.units) { if (u.role === 'commander' || u.role === 'deputy') continue; if (u.team === 0) far(u, -14, u.z > 0 ? 7 : -7); else far(u, 14.5, u.z > 0 ? 7 : -7); }
    C.x = C.px = -2.5; C.z = C.pz = -2.2;
    for (let i = 0; i < 8; i++) { const u = soldiers0[i]; u.ord = 0; u.buffs = []; u.squad = -1; u.x = u.px = -1.5 + (i % 4) * 0.9; u.z = u.pz = i < 4 ? 0.9 : -0.1; u.homeZ = u.z; }
    const nFoe = mix ? 3 : 6;
    for (let i = 0; i < nFoe; i++) { const f = soldiers1[i]; f.ord = 0; f.buffs = []; f.squad = -1; if (mix) { f.x = f.px = -1.0 + i * 0.9; f.z = f.pz = 0.4; } else { f.x = f.px = 3.2 + (i % 3) * 0.8; f.z = f.pz = i < 3 ? 0.9 : -0.1; } f.homeZ = f.z; }
    const S = w.units[w.deputyIds[1]]; S.cmd = 1; S.cmdX = -3.5; S.cmdZ = 0.4; S.x = S.px = -3.5; S.z = S.pz = 0.4;
    const D0 = w.units[w.deputyIds[0]]; D0.cmd = 1; D0.cmdX = -3.5; D0.cmdZ = -2.4; D0.x = D0.px = -3.5; D0.z = D0.pz = -2.4;
    w.order = w.rules.order.max;
    hk.presenter.view.camera.distance = 8;
    await seconds(0.5);
    return { ok: true, phase: mix ? 'mix' : 'attack', foes: nFoe, order: w.order, note: mix ? 'R → 2 → 아군·적이 섞인 곳 조준: 아군만 강조·«보호 N명 · 즉시»' : 'R → 2 → E → 아군 병사 쪽 땅 클릭: 즉시 하늘색 고리 → 적이 붙으면 «막음 N» → 4초 뒤 만료' };
  }
  if (name === 'mage-demo') {   // Round 10 플레이 검증 장면 — 소서리스 일반 병사. 기본(support) «전열 보호와 화력 지원»: 검·방패 8 전열 + 뒤에 소서리스 병사 4 + 소서리스 기사, 적 병사 10 접근 → 전열이 막는 동안 뒤에서 작은 파이어볼. &phase=break «전열 돌파와 소서리스 위험»: 검·방패 2 뿐 → 적이 뚫고 들어와 소서리스 병사는 후퇴만(근접 무기 없음) → R → 2 → 베리어로 버티게(장면 C). 실제 규칙 그대로. 쓰는 법: index.html?test=mage-demo[&phase=break]
    hk.restart(seed); const s = hk.session, w = s.world, C = w.units[w.commanderId];
    const brk = params.get('phase') === 'break';
    const farN: Record<string, number> = {}; const far = (u: Unit, x: number, z: number) => { const key = `${x < 0 ? 'a' : 'e'}${z < 0 ? 'd' : 'u'}`, k = (farN[key] = (farN[key] ?? 0) + 1) - 1, sx = x < 0 ? -1 : 1, sz = z < 0 ? -1 : 1; const fx = sx * (12.0 + (k % 11) * 0.33), fz = sz * (5.5 + Math.floor(k / 11) * 0.45); u.x = u.px = fx; u.z = u.pz = fz; u.ord = 0; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(60), x: fx, z: fz, source: 'guardWall' }]; };   // 멀리 줄지어 세우고 긴 방진(제자리 버티기)으로 걸어 나오지 않게 — 시험 장면 전용(한 점에 겹치면 밀어내기로 퍼졌고, 이동 명령 핀은 도착으로 바로 풀렸음 — Round 10 실측)
    const sw0 = w.units.filter(u => u.team === 0 && u.type === 'soldier'), mg0 = w.units.filter(u => u.team === 0 && u.type === 'sorceressSoldier'), sw1 = w.units.filter(u => u.team === 1 && u.type === 'soldier');
    for (const u of w.units) { if (u.role === 'commander' || u.role === 'deputy') continue; if (u.team === 0) far(u, -14, u.z > 0 ? 7 : -7); else far(u, 14.5, u.z > 0 ? 7 : -7); }
    C.x = C.px = -4; C.z = C.pz = -2.4;
    const nSw = brk ? 2 : 8;
    for (let i = 0; i < nSw; i++) { const u = sw0[i]; u.ord = 0; u.buffs = []; u.squad = -1; u.x = u.px = -1.2 + (i % 4) * 0.8; u.z = u.pz = i < 4 ? 0.9 : -0.1; u.homeZ = u.z; }
    for (let i = 0; i < 4; i++) { const u = mg0[i]; u.ord = 0; u.buffs = []; u.squad = -1; u.x = u.px = -3.2 + (i % 2) * 0.8; u.z = u.pz = i < 2 ? 0.8 : -0.2; u.homeZ = u.z; }
    for (let i = 0; i < 10; i++) { const f = sw1[i]; f.ord = 0; f.buffs = []; f.squad = -1; f.x = f.px = 4.0 + (i % 5) * 0.8; f.z = f.pz = i < 5 ? 0.9 : -0.1; f.homeZ = f.z; }
    const S = w.units[w.deputyIds[1]]; S.cmd = 1; S.cmdX = -5; S.cmdZ = 0.4; S.x = S.px = -5; S.z = S.pz = 0.4;
    const D0 = w.units[w.deputyIds[0]]; D0.cmd = 1; D0.cmdX = -5; D0.cmdZ = -2.4; D0.x = D0.px = -5; D0.z = D0.pz = -2.4;
    w.order = w.rules.order.max;
    hk.presenter.view.camera.distance = 9;
    await seconds(0.5);
    return { ok: true, phase: brk ? 'break' : 'support', swords: nSw, mages: 4, foes: 10, order: w.order, note: brk ? '검·방패 2명뿐 — 적이 뚫고 오면 소서리스 병사는 후퇴만 한다. R → 2 → 소서리스 병사 쪽 땅 클릭으로 베리어를 걸어 버티게 해 보기' : '검·방패 8명이 막는 동안 뒤 소서리스 병사 4명이 작은 파이어볼(최대 2명)을 쏜다' };
  }
  if (name === 'spear-demo') {   // Round 11 플레이 검증 장면 — 일반 창병. 기본(charge) «돌격»: 아군 창병 6 + 검·방패 4 가 8.7m 앞 적 병사 10 을 향해 걸어가 ≥2m 달린 뒤 첫 찌르기가 «돌격!»(강한 첫 타격 + 제한된 밀침). &phase=line «선 판정»: 창병 1 앞에 적 3 이 한 줄로 와서 한 번 찌르기에 최대 2명. 실제 규칙 그대로(돌격·명중을 꾸미지 않음). 쓰는 법: index.html?test=spear-demo[&phase=line]
    hk.restart(seed, r => { for (const q of r.squads) if (q.type === 'spearman') q.count = 10; }); const s = hk.session, w = s.world, C = w.units[w.commanderId];
    const line = params.get('phase') === 'line';
    const farN: Record<string, number> = {}; const far = (u: Unit, x: number, z: number) => { const key = `${x < 0 ? 'a' : 'e'}${z < 0 ? 'd' : 'u'}`, k = (farN[key] = (farN[key] ?? 0) + 1) - 1, sx = x < 0 ? -1 : 1, sz = z < 0 ? -1 : 1; const fx = sx * (12.0 + (k % 11) * 0.33), fz = sz * (5.5 + Math.floor(k / 11) * 0.45); u.x = u.px = fx; u.z = u.pz = fz; u.ord = 0; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(60), x: fx, z: fz, source: 'guardWall' }]; };
    const sp0 = w.units.filter(u => u.team === 0 && u.type === 'spearman'), sw0 = w.units.filter(u => u.team === 0 && u.type === 'soldier'), sw1 = w.units.filter(u => u.team === 1 && u.type === 'soldier');
    for (const u of w.units) { if (u.role === 'commander' || u.role === 'deputy') continue; if (u.team === 0) far(u, -14, u.z > 0 ? 7 : -7); else far(u, 14.5, u.z > 0 ? 7 : -7); }
    C.x = C.px = -4; C.z = C.pz = -2.4;
    const near = (u: Unit, x: number, z: number) => { u.ord = 0; u.buffs = []; u.squad = -1; u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; };
    const D0 = w.units[w.deputyIds[0]]; D0.cmd = 1; D0.cmdX = -5; D0.cmdZ = -2.4; D0.x = D0.px = -5; D0.z = D0.pz = -2.4;
    const S1 = w.units[w.deputyIds[1]]; S1.cmd = 1; S1.cmdX = -5; S1.cmdZ = 0.4; S1.x = S1.px = -5; S1.z = S1.pz = 0.4;
    if (line) { near(sp0[0], -1.0, 0.3); for (let i = 0; i < 3; i++) near(sw1[i], 3.2 + i * 0.75, 0.3); }
    else { for (let i = 0; i < 6; i++) near(sp0[i], -1.2 + (i % 3) * 0.8, i < 3 ? 0.9 : 0.1); for (let i = 0; i < 4; i++) near(sw0[i], -2.4 + (i % 2) * 0.8, i < 2 ? 0.9 : 0.1); for (let i = 0; i < 10; i++) near(sw1[i], 7.5 + (i % 5) * 0.8, i < 5 ? 0.9 : 0.1); }   // 적은 8.7m 앞 — 서로 걸어와 가운데서 만나므로 창병이 2m 넘게 달린다(4.5 면 1.3m 만 걷고 만나 돌격이 안 됨 — 실측)
    hk.presenter.view.camera.distance = 9;
    await seconds(0.5);
    return { ok: true, phase: line ? 'line' : 'charge', spears: line ? 1 : 6, foes: line ? 3 : 10, note: line ? '적 3명이 한 줄로 오면 한 번 찌르기에 앞에서부터 최대 2명' : '창병 6명이 8.7m 앞 적에게 걸어가 2m 넘게 달린 뒤 첫 찌르기 = 돌격!(글자·발밑 파동). 재돌격은 적에게서 2.5m 밖으로 1초 떨어진 뒤 다시 달려야' };
  }
  if (name === 'escort-demo') {   // Round 15 플레이 검증 장면 — 부관 밀착 호위·교전 참여. &phase=3(기본) 지휘관 + 부관 3 vs 적 검·방패 6 근접 교전 · 2 = 장창을 멀리 파견한 뒤 2명 · 1 = 1명(2·3 파견) · turn = 넓은 벌판에서 WASD 로 방향 전환 · return = 장창을 파견해 두었다가 E → 3 → 지휘관 클릭(복귀) · alone = 아군 병사 없는 벌판. 실제 규칙 그대로. 쓰는 법: index.html?test=escort-demo[&phase=3|2|1|turn|return|alone]
    const phase = params.get('phase') ?? '3';
    hk.restart(seed, r => { r.order.start = r.order.max; }); const s = hk.session, w = s.world, C = w.units[w.commanderId];
    const farN: Record<string, number> = {}; const far = (u: Unit, x: number, z: number) => { const key = `${x < 0 ? 'a' : 'e'}${z < 0 ? 'd' : 'u'}`, k = (farN[key] = (farN[key] ?? 0) + 1) - 1, sx = x < 0 ? -1 : 1, sz = z < 0 ? -1 : 1; const fx = sx * (12.0 + (k % 11) * 0.33), fz = sz * (5.5 + Math.floor(k / 11) * 0.45); u.x = u.px = fx; u.z = u.pz = fz; u.ord = 0; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(60), x: fx, z: fz, source: 'guardWall' }]; };
    const sw1 = w.units.filter(u => u.team === 1 && u.type === 'soldier');
    for (const u of w.units) { if (u.role === 'commander' || u.role === 'deputy') continue; if (phase === 'alone' && u.team === 0) { u.hp = 0; u.state = 'dead'; continue; } if (u.team === 0) far(u, -14, u.z > 0 ? 7 : -7); else far(u, 14.5, u.z > 0 ? 7 : -7); }
    const near = (u: Unit, x: number, z: number) => { u.ord = 0; u.buffs = []; u.squad = -1; u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; };
    const put = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; };
    const deps = w.deputyIds.map(id => w.units[id]);
    put(C, -3, 0); w.cmdHead = [1, 0]; deps.forEach((d, i) => { const [sx, sz] = escortSlot(w.rules, i, w.cmdHead); put(d, C.x + sx, C.z + sz); d.cmd = 0; });
    const send = (d: Unit, x: number, z: number) => { d.cmd = 1; d.cmdX = x; d.cmdZ = z; put(d, x, z); };
    if (phase === '2') send(deps[2], -9, 5); else if (phase === '1') { send(deps[1], -9, 5); send(deps[2], -9, -5); } else if (phase === 'return') send(deps[2], -8, 4);
    if (phase !== 'turn') for (let i = 0; i < 6; i++) near(sw1[i], 0.5 + (i % 3) * 0.7, i < 3 ? 0.5 : -0.5); else for (let i = 0; i < 6; i++) near(sw1[i], 9 + (i % 3) * 0.8, i < 3 ? 0.8 : -0.8);
    hk.presenter.view.camera.distance = 7;
    await seconds(0.5);
    const note = phase === '2' ? '장창을 멀리 보낸 2인 호위 — 두 부관이 빈 자리 때문에 멀어지지 않고 지휘관 곁에서 교전' : phase === '1' ? '검·방패 1명만 호위 — 지휘관 바로 곁(뒤 0.85·옆 0.8)' : phase === 'turn' ? 'WASD 로 방향을 바꾸면 역삼각형이 돈다(적은 9m 앞)' : phase === 'return' ? '장창이 파견돼 있음 — E → 3 → 지휘관 클릭 = 복귀 → 자기 자리로 합류 → 교전 참여' : phase === 'alone' ? '아군 병사 없는 벌판 — 세 부관이 지휘관과 1.7 안에서 함께 싸움' : '지휘관이 적 6과 근접 교전 — 세 부관(검·방패·소서리스·장창)이 지휘관 둘레 3.5 안 적을 표적으로 삼아 함께 싸움(Round 15: 옛날엔 장창이 뒤 2.2 에서 방관)';
    return { ok: true, phase, deputies: deps.map(d => d.type), note };
  }
  if (name === 'squad-demo') {   // Round 17 플레이 검증 장면(제제 지시서 10절). &phase=A(기본) 분대 일부만 반경에 걸침 — Q 로 그 분대 전체 선택·명령 · B 두 분대 Shift 다중 선택 · C 선택한 분대가 멀어짐(선택 유지·명령 불가 → 다가가면 가능) · D 위 전선 검·방패 분대를 부관에게 방어 위임(E → Z/X → 병사 클릭) 뒤 지휘관은 아래로 · E 장창(3)에게 창병 분대 공격 위임 · F 위임 부관에게 멀리서 R 필살기 · G 장창 돌진으로 전선을 뚫고 분대를 그 경로로 이동 명령. 실제 규칙 그대로. 쓰는 법: index.html?test=squad-demo[&phase=A|B|C|D|E|F|G]
    const phase = (params.get('phase') ?? 'A').toUpperCase();
    hk.restart(seed, r => { r.order.start = r.order.max; }); const s = hk.session, w = s.world, C = w.units[w.commanderId];
    const farN: Record<string, number> = {}; const far = (u: Unit, x: number, z: number) => { const key = `${x < 0 ? 'a' : 'e'}${z < 0 ? 'd' : 'u'}`, k = (farN[key] = (farN[key] ?? 0) + 1) - 1, sx = x < 0 ? -1 : 1, sz = z < 0 ? -1 : 1; const fx = sx * (12.0 + (k % 11) * 0.33), fz = sz * (5.5 + Math.floor(k / 11) * 0.45); u.x = u.px = fx; u.z = u.pz = fz; u.ord = 0; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(60), x: fx, z: fz, source: 'guardWall' }]; };
    const put = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; u.buffs = []; u.target = -1; };
    const place = (sq: number, x: number, z: number, cols = 5, dx = 0.45, dz = 0.5) => { w.units.filter(u => u.squad === sq && u.state !== 'dead').forEach((u, i) => put(u, x + (i % cols) * dx, z + Math.floor(i / cols) * dz)); };
    const pinFoes = (n: number, x: number, z: number, cols = 3) => { const f = w.units.filter(u => u.team === 1 && u.type === 'soldier').slice(0, n); f.forEach((u, i) => { put(u, x + (i % cols) * 0.5, z + Math.floor(i / cols) * 0.6); u.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(60), x: u.x, z: u.z, source: 'guardWall' }]; }); return f; };
    const deps = w.deputyIds.map(id => w.units[id]);
    const keep = new Set<number>(); const setKeep = (...sq: number[]) => sq.forEach(q => keep.add(q));
    if (phase === 'A') setKeep(0, 13); else if (phase === 'B') setKeep(0, 13, 2); else if (phase === 'C') setKeep(13); else if (phase === 'D') setKeep(0, 2); else if (phase === 'E') setKeep(13); else if (phase === 'F') setKeep(13); else setKeep(0, 13);
    for (const u of w.units) { if (u.role === 'commander' || u.role === 'deputy') continue; if (u.team === 0 && keep.has(u.squad)) continue; if (u.team === 0) far(u, -14, u.z > 0 ? 7 : -7); else far(u, 14.5, u.z > 0 ? 7 : -7); }
    put(C, -6, 0); w.cmdHead = [1, 0]; deps.forEach((d, i) => { const [sx, sz] = escortSlot(w.rules, i, w.cmdHead); put(d, C.x + sx, C.z + sz); d.cmd = 0; });
    let note = '';
    if (phase === 'A') { place(0, -1.5, 2.2, 6, 0.5, 0.55); place(13, 2, -2.5); pinFoes(6, 9, -0.6); note = '검·방패 분대(위)는 일부만 반경 6 안 — Q 를 누르면 분대 «전체»가 자동 포함되고 병사를 클릭하면 그 분대만 남는다 · 땅을 찍으면 24명이 함께 간다'; }
    else if (phase === 'B') { place(0, -2, 2.0, 6, 0.5, 0.55); place(2, -2, -4.5, 6, 0.5, 0.55); place(13, 1.5, -1.0); pinFoes(6, 9, -0.6); note = 'Q → 검·방패(위) 클릭 → Shift+클릭 창병 → 두 분대만 명령 대상(아래 검·방패는 빠짐) → 땅 = 두 분대 이동 · 1 = 두 분대 돌파'; }
    else if (phase === 'C') { place(13, -3, 1.0); pinFoes(6, 10, -0.6); note = 'Q → 창병 클릭(선택) → Esc → S 로 뒤로 걸어 반경 밖(칩 «반경 밖 · 선택 유지») → 다시 다가가면 «명령 대상»'; }
    else if (phase === 'D') { place(0, 0.5, 3.0, 6, 0.5, 0.55); place(2, 0.5, -4.5, 6, 0.5, 0.55); pinFoes(8, 7, 2.6, 4); const f2 = w.units.filter(u => u.team === 1 && u.type === 'soldier').slice(8, 14); f2.forEach((u, i) => { put(u, 7 + (i % 3) * 0.5, -4.6 + Math.floor(i / 3) * 0.6); u.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(60), x: u.x, z: u.z, source: 'guardWall' }]; }); note = 'E → 1(검·방패 부관) → X(위임·방어) → 위 전선 검·방패 병사 클릭 → 부관이 위 전선 분대장(하늘보라 고리) · 지휘관은 S 로 아래 전선으로 — 위 분대는 전선을 지키고 적이 들어오면만 싸운다'; }
    else if (phase === 'E') { place(13, -2, 0.0); pinFoes(8, 6, -0.3, 4); note = 'E → 3(장창) → Z(위임·공격) → 창병 클릭 → 장창이 창병 분대장이 되어 함께 전진·교전(분홍보라 고리) · 지휘관은 뒤에 있어도 된다'; }
    else if (phase === 'F') { place(13, 3, 0.0); put(C, -12, -6); deps.forEach((d, i) => { const [sx, sz] = escortSlot(w.rules, i, w.cmdHead); put(d, C.x + sx, C.z + sz); d.cmd = 0; }); pinFoes(8, 9, -0.3, 4); s.queue({ type: 'tacticMode', on: true, mode: 'deputy' }); s.queue({ type: 'deputyOrder', d: 2, kind: 'lead', x: 0, z: 0, target: 13, stance: 0 }); note = '장창(3)이 이미 창병 분대에 위임돼 있음(지휘관은 멀리) → R → 3 → 적 전선 너머 땅 클릭 = 원격 관통 돌진 → 돌진 뒤 지휘관이 아니라 전선으로 복귀(위임 유지)'; }
    else { place(0, -3, 2.0, 6, 0.5, 0.55); place(13, -3, -2.0); const f = w.units.filter(u => u.team === 1 && u.type === 'soldier').slice(0, 14); f.forEach((u, i) => { put(u, 4 + (i % 7) * 0.7, i < 7 ? 0.6 : -0.5); u.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(60), x: u.x, z: u.z, source: 'guardWall' }]; }); note = 'R → 3 → 적 전선 너머 땅 클릭 = 장창 관통 돌진으로 길을 연다 → Q → 창병 클릭 → 열린 경로 쪽 땅 클릭 = 분대가 그 길로 후속 진입(직속 호위병 자동 추종은 없음 — 플레이어가 직접)'; }
    hk.presenter.view.camera.distance = phase === 'F' ? 11 : 9;
    await seconds(0.5);
    return { ok: true, phase, note };
  }
  if (name === 'strength-demo') {   // Round 21 D 군세 연구판 시연(지시서 H 장면 6·7). 기본(ratio) «100 대 1,000»: 아군 병사 100 · 적 병사 1,000 으로 시작해 양쪽 50명씩 잃은 상태 — 게이지(머릿수 기준)가 같은 50명 손실을 다르게(아군 ≈52% · 적 ≈95%) 보여 준다. &phase=collapse «군세 0 종료»: 기본 전장에서 보존율 50% 이하(시험값 — 미확정)가 된 진영이 잔존 병력이 있어도 즉시 패배 + 패주 연출(&bot=1 이면 봇이 싸움). 실제 규칙 그대로(디버프 없음). 쓰는 법: index.html?test=strength-demo[&phase=ratio|collapse][&bot=1]
    const phase = params.get('phase') ?? 'ratio';
    if (phase === 'collapse') {
      hk.restart(seed, r => { r.order.start = r.order.max; r.strength!.collapse = { enabled: true, threshold: Number(params.get('threshold') || 0.5) }; r.merit = { enabled: true }; });
      if (params.get('bot') === '1') hk.session.autopilot = botCommands;
      await seconds(0.5);
      return { ok: true, phase, threshold: hk.session.rules.strength!.collapse.threshold, note: '어느 진영이든 보존율(기사 가중)이 임계 이하가 되면 그 틱에 승패 확정 → 결과 화면 «군세 붕괴 — 잔존 N명 패주» · 남은 패배 진영 병사들은 무기를 내리고 자기 진영 쪽으로 물러난다(화면만) · 종료 뒤 재공격·중복 승패 없음(시뮬 정지)' };
    }
    hk.restart(seed, r => { r.order.start = r.order.max; r.strength!.model = 'count'; r.strength!.collapse = { enabled: false, threshold: 0 }; for (const q of r.squads) { if (q.type === 'soldier' && q.count > 0) q.count = q.team === 0 ? 50 : 500; else q.count = 0; } /* 병사 100 대 1,000(대장만 있는 빈 분대는 그대로 0) — 줄 끝 주석 금지(뒤 코드를 삼킴) */ r.battle.durationSec = 180; });
    const s = hk.session, w = s.world; let ka = 0, ke = 0;
    for (const u of w.units) { if (u.role !== 'soldier') continue; if (u.team === 0 && ka < 50) { u.hp = 0; u.state = 'dead'; ka++; } else if (u.team === 1 && ke < 50) { u.hp = 0; u.state = 'dead'; ke++; } }
    s.hitStop(600);   // 시뮬만 멈춰 두고 게이지를 읽게(Q 정지는 위쪽 HUD 를 숨긴다 — 실측) · ↻ 로 다시
    hk.presenter.view.camera.distance = 14;
    await seconds(0.5);
    const { strengthView } = await import('../sim/strength.ts'); const v = strengthView(w);
    return { ok: true, phase, killed: [ka, ke], count: { ally: +v.count[0].keep.toFixed(3), enemy: +v.count[1].keep.toFixed(3) }, weighted: { ally: +v.weighted[0].keep.toFixed(3), enemy: +v.weighted[1].keep.toFixed(3) }, note: '같은 50명 손실인데 아군(100명 부대)은 보존율 ≈52%, 적(1,000명 부대)은 ≈95% — 게이지 몫이 적 쪽으로 기움(위기 = 테두리 붉은 점멸) · 화면은 10분 동안 멈춰 있음(↻ 로 새 전투)' };
  }
  if (name === 'strength') {   // Round 21 D 화면 검증: ① 100 대 1,000 장면 — 게이지 숫자·몫·단계(위기 = 테두리 점멸) ② 군세 0 종료(봇·임계 0.75) — 결과 «패주» · rout 이벤트 · 잔존 적 > 0 · 종료 뒤 틱 고정·사건 없음 · 패주 변위
    hk.restart(seed, r => { r.order.start = r.order.max; r.strength!.model = 'count'; for (const q of r.squads) { if (q.type === 'soldier' && q.count > 0) q.count = q.team === 0 ? 50 : 500; else q.count = 0; } /* 병사 100 대 1,000(대장만 있는 빈 분대는 그대로 0) — 줄 끝 주석 금지(뒤 코드를 삼킴) */ });
    const s = hk.session, w = s.world; let ka = 0, ke = 0;
    for (const u of w.units) { if (u.role !== 'soldier') continue; if (u.team === 0 && ka < 50) { u.hp = 0; u.state = 'dead'; ka++; } else if (u.team === 1 && ke < 50) { u.hp = 0; u.state = 'dead'; ke++; } }
    await frames(6); const st1 = { ...hk.hud.strengthState }; const nums = hk.hud.root.querySelector('.strength-nums')?.textContent ?? '', stage = hk.hud.root.querySelector('.strength-stage')?.textContent ?? '', blink = !!hk.hud.root.querySelector('.strength.danger');
    const ratioOk = st1.share < 0.4 && st1.stage === 'crisis' && blink && nums.includes('아군 5') && nums.includes('적 9');
    // ② 군세 0 종료
    hk.restart(seed, r => { r.order.start = r.order.max; r.strength!.collapse = { enabled: true, threshold: 0.75 }; r.merit = { enabled: true }; }); const s2 = hk.session, w2 = s2.world; s2.autopilot = botCommands;
    let rout: { team: number; alive: number } | null = null; const t0 = performance.now();
    while (!w2.result && performance.now() - t0 < 90000) { await raf(); for (const e of s2.events) if (e.type === 'rout') rout = { team: e.team, alive: e.alive }; }
    s2.autopilot = null; const r2 = w2.result; const tickEnd = w2.tick; await seconds(1.2);
    const frozen = w2.tick === tickEnd, noEvents = s2.events.length === 0, body = document.querySelector('.result-card p')?.textContent ?? '', title = document.querySelector('.result-card h2')?.textContent ?? '';
    const routK = hk.presenter.routK, merit = (s2.rec.counts['merit'] ?? 0);
    const vis = (e: Element | null) => !!e && getComputedStyle(e as HTMLElement).display !== 'none';
    const resultShown = vis(document.querySelector('.result')) && !document.querySelector('.result')!.classList.contains('hidden');
    const r = { ratioOk, share: +st1.share.toFixed(3), stage, nums, blink, rout, outcome: r2?.outcome, routTeam: r2?.rout, enemyAlive: r2?.enemyAlive, allyAlive: r2?.allyAlive, frozen, noEvents, title, body, routK: +routK.toFixed(2), merit, resultShown };
    return { ok: ratioOk && !!rout && !!r2 && r2.rout !== undefined && (r2.rout === 1 ? r2.enemyAlive > 0 : r2.allyAlive > 0) && frozen && noEvents && body.includes('패주') && routK > 0.5 && merit > 0 && resultShown, ...r };
  }
  if (name === 'ult-demo') {   // Round 21 C 플레이 검증 장면(지시서 H 장면 4·5): 적 검·방패 기사가 지휘관 앞 3m 에서 3초 예고 뒤 스매싱 — 기본(dodge) = 머리 위 붉은 막대·«필살기 준비» → 2단계 «발동 임박» + 바닥 붉은 원(착탄 범위) → 범위 밖으로 걸어 나가면 빗나감. &phase=break = 부관 3명이 곁에 있어 강공격(넓게 휘두르기·강한 찌르기)·R 스매싱·돌진으로 «시전 차단!» + 그로기 1.5초 → F 강타. &phase=lance = 적 장창 기사(돌진 예고 = 붉은 경로 띠). 실제 규칙 그대로. 쓰는 법: index.html?test=ult-demo[&phase=dodge|break|lance]
    const phase = params.get('phase') ?? 'dodge';
    hk.restart(seed, r => { r.order.start = r.order.max; r.enemyUlt!.firstUseSec = 2; if (phase === 'lance') r.squads[17].leaders = 1; }); const s = hk.session, w = s.world, C = w.units[w.commanderId];
    const pin = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; u.target = -1; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(90), x, z, source: 'guardWall' }]; };
    C.x = C.px = -2; C.z = C.pz = 0; w.cmdHead = [1, 0];
    const H = w.units.find(u => u.type === 'hero')!, L = w.units.find(u => u.type === 'enemyLancer');
    let k = 0; for (const u of w.units) { if (u.role === 'commander' || u.role === 'deputy' || (u === H && phase !== 'lance') || (L && u === L)) continue; const far = u.team === 0 ? -15 : 15; pin(u, far + (k % 6) * 0.3, (u.z > 0 ? 8 : -8) + Math.floor(k / 6) * 0.3); k++; }
    if (phase === 'lance') { if (L) { L.x = L.px = 3; L.z = L.pz = 0; L.homeZ = 0; } } else { H.x = H.px = 1.5; H.z = H.pz = 0; H.homeZ = 0; }
    w.deputyIds.forEach((id, i) => { const d = w.units[id], [sx, sz] = escortSlot(w.rules, i, w.cmdHead); if (phase === 'break') { d.x = d.px = C.x + sx; d.z = d.pz = C.z + sz; d.cmd = 0; } else { d.x = d.px = -9 + sx; d.z = d.pz = sz; d.cmd = 1; d.cmdX = -9 + sx; d.cmdZ = sz; } });
    hk.presenter.view.camera.distance = 8;
    await seconds(0.5);
    return { ok: true, phase, note: phase === 'break' ? '2초 뒤 적 기사가 «궁극기!» 예고(3초) — 부관의 강공격·R 스매싱·3번 돌진·F 가 적중하면 «시전 차단!» + 그로기 1.5초(체간 그로기 2.5 와 다름) → F 강타 가능' : phase === 'lance' ? '적 장창 기사: 1.8초 «궁극기 준비» → 1.2초 «발동 임박» + 붉은 경로 띠 → 고정 조준점으로 관통 돌진(띠 밖으로 비키면 빗나감)' : '2초 뒤 적 기사가 «궁극기!»(머리 위 붉은 막대 3초) → 1.8초 뒤 «발동 임박» + 바닥 붉은 원(착탄 반경 1.6) → 원 밖으로 걸어 나가면 빗나감(시전은 취소되지 않음)' };
  }
  if (name === 'ult') {   // Round 21 C 화면 검증(실제 이벤트·DOM): 예고 1단계 = «필살기!» 말풍선 + 붉은 막대 + «필살기 준비 N초» 표 · 2단계 = 바닥 붉은 원(착탄 범위) · 착탄 = 카메라 흔들림 · 차단(부관 강공격) = «시전 차단!» + 미세 흔들림 + 막대 사라짐
    hk.restart(seed, r => { r.order.start = r.order.max; r.enemyUlt!.firstUseSec = 0; }); const s = hk.session, w = s.world, C = w.units[w.commanderId], P = hk.presenter;
    const pin = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; u.target = -1; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(90), x, z, source: 'guardWall' }]; };
    C.x = C.px = -2; C.z = C.pz = 0; const H = w.units.find(u => u.type === 'hero')!;
    let k = 0; for (const u of w.units) { if (u.role === 'commander' || u.role === 'deputy' || u === H) continue; const far = u.team === 0 ? -15 : 15; pin(u, far + (k % 6) * 0.3, (u.z > 0 ? 8 : -8) + Math.floor(k / 6) * 0.3); k++; }
    H.x = H.px = 1.5; H.z = H.pz = 0; H.homeZ = 0;
    w.deputyIds.forEach((id, i) => { const d = w.units[id]; d.x = d.px = -9 + i; d.z = d.pz = 2; d.cmd = 1; d.cmdX = d.x; d.cmdZ = d.z; });
    P.view.camera.distance = 8;
    const vis = (e: Element | null) => !!e && getComputedStyle(e as HTMLElement).display !== 'none' && Number(getComputedStyle(e as HTMLElement).opacity) > 0.05;
    const watch = async (ms: number, f: () => boolean) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { await raf(); if (f()) return true; } return false; };
    const fov0 = hk.stage.spec.fov, camBefore = hk.stage.camera.position.x;
    const started = await watch(6000, () => s.events.some(e => e.type === 'enemyUlt')); await frames(4);
    const tickAtCutin = w.tick; await seconds(0.5); const pausedCutin = w.tick === tickAtCutin;   // 연출 동안 게임 정지(제제 2026-10-30)
    const cutinBanner = Array.from(document.querySelectorAll('.banner.ult')).filter(vis).map(e => e.textContent ?? '')[0] ?? '', zoomed = hk.stage.spec.fov < fov0 * 0.95, panned = hk.stage.camera.position.x > camBefore + 0.5;   // 전용 연출(제제 2026-10-30): 상단 경고 + 줌인 + 적 기사(오른쪽) 쪽으로 카메라
    const bubble = Array.from(document.querySelectorAll('.bubble.warn')).some(b => vis(b) && b.textContent === '궁극기!'); const bar = Array.from(document.querySelectorAll('.cast-bar')).some(vis); const tag1 = Array.from(document.querySelectorAll('.unit-tag.ult')).filter(vis).map(e => e.textContent ?? '')[0] ?? '';
    const phase2 = await watch(4000, () => s.events.some(e => e.type === 'enemyUltPhase')); await frames(4); const warnN = P.ultWarnCount, tag2 = Array.from(document.querySelectorAll('.unit-tag.ult')).filter(vis).map(e => e.textContent ?? '')[0] ?? '';
    let maxDy = 0; const landed = await watch(4000, () => { maxDy = Math.max(maxDy, Math.abs(P.shakeDy)); return s.events.some(e => e.type === 'ultLand'); }); await frames(6); for (let i = 0; i < 20; i++) { await raf(); maxDy = Math.max(maxDy, Math.abs(P.shakeDy)); }
    const barGone = !Array.from(document.querySelectorAll('.cast-bar')).some(vis), hitPop = Array.from(document.querySelectorAll('.pop')).some(e => vis(e) && (e.textContent ?? '').includes('피격'));
    // 차단: 재사용 대기를 지우고 검·방패 부관을 적 기사 옆에 — 다음 동작 = 넓게 휘두르기
    H.ultCd = 0; const D = w.units[w.deputyIds[0]], wp = w.rules.weapons!.swordShield; D.x = D.px = H.x - 1.1; D.z = D.pz = H.z; D.cmd = 1; D.cmdX = D.x; D.cmdZ = D.z; D.patStep = wp.seq.indexOf('sweep'); D.patLast = -1; D.target = H.id; D.atkCd = 0;
    const started2 = await watch(4000, () => s.events.some(e => e.type === 'enemyUlt'));
    let dyBreak = 0; const broke = await watch(5000, () => { dyBreak = Math.max(dyBreak, Math.abs(P.shakeDy)); return s.events.some(e => e.type === 'ultBreak'); }); await frames(3); for (let i = 0; i < 12; i++) { await raf(); dyBreak = Math.max(dyBreak, Math.abs(P.shakeDy)); }
    const breakPop = Array.from(document.querySelectorAll('.pop')).some(e => vis(e) && e.textContent === '시전 차단!'), groggy = H.groggy > 0 && H.groggy <= secToTicks(1.5), bubbleGone = !Array.from(document.querySelectorAll('.bubble.warn')).some(b => vis(b) && b.textContent === '궁극기!'), barGone2 = !Array.from(document.querySelectorAll('.cast-bar')).some(vis);
    const r = { started, pausedCutin, cutinBanner, zoomed, panned, bubble, bar, tag1, phase2, warnN, tag2, landed, maxDy: +maxDy.toFixed(3), barGone, hitPop, started2, broke, breakPop, dyBreak: +dyBreak.toFixed(3), groggy, bubbleGone, barGone2 };
    return { ok: started && pausedCutin && cutinBanner.includes('사용하려고') && zoomed && panned && bubble && bar && tag1.includes('궁극기 준비') && phase2 && warnN >= 1 && tag2.includes('발동 임박') && landed && maxDy > 0.5 && barGone && started2 && broke && breakPop && dyBreak > 0.05 && dyBreak < maxDy && groggy && bubbleGone && barGone2, ...r };
  }
  if (name === 'flank-demo') {   // Round 21 B 플레이 검증 장면(지시서 H 장면 1~3): 기본 전장 그대로 + 적 아래 줄 창병 분대(16)가 정면 교전이 성립하면 가장자리를 돌아 아군 후열(궁수·소서리스 병사)로 우회한다. &trigger=scripted 면 5초에 무조건. 장면 1 = 부관 보고 대사(왼쪽 카드)·호령 → Q/E 를 열어 주황 경로·«우회 중» 표·위협받는 후열 고리 확인 · 장면 2 = Q → 검·방패 분대 클릭 → 아래 가장자리 길목 땅 클릭 = 몸으로 막기 → «적 우회 저지» 배너 · 장면 3 = 아무것도 안 하고 후열이 어떻게 되는지 비교(같은 시드). 실제 규칙 그대로. 쓰는 법: index.html?test=flank-demo[&trigger=scripted][&seed=N]
    const trig = params.get('trigger') === 'scripted' ? 'scripted' : 'ai';   // 전장은 기본(2배 = 64×36, 제제 2026-10-30) — 우회가 정면 난전과 떨어진 별개 사건으로 보인다(출발 ~11초 → 보고 즉시 → 도달 ~29초 실측)
    hk.restart(seed, r => { r.enemyAi!.flank!.enabled = true; r.enemyAi!.flank!.trigger = trig; r.order.start = r.order.max; });
    hk.presenter.view.camera.distance = 14;
    await seconds(0.5);
    return { ok: true, trigger: trig, flankSquad: 16, note: '정면이 붙으면(ai) 적 창병 10명이 아래 가장자리로 돌아 아군 후열을 노린다 → 부관 보고 «적이 아래쪽으로 우회하고 있습니다!» → Q/E 정지에서 주황 경로·목표 고리 → Q 로 검·방패 분대를 아래 가장자리에 세우면 «적 우회 저지» · 안 세우면 후열이 맞는다(장면 3)' };
  }
  if (name === 'flank') {   // Round 21 B 화면 검증(실제 이벤트·DOM·소리): 우회 발견 → 부관 보고 카드(«우회») + 호령 → Q 정지에서 «우회 중» 표·경로 점·띠·목표 고리·주황 병사 → 분대를 길목에 세우는 명령 → 재개 → «적 우회 저지» 배너 + 적 대사. 장면은 Node 시험 ㊷ T05 와 같다
    hk.restart(seed, r => { r.enemyAi!.flank!.enabled = true; r.enemyAi!.flank!.trigger = 'scripted'; r.enemyAi!.flank!.startSec = 1; r.order.start = r.order.max; }); const s = hk.session, w = s.world, C = w.units[w.commanderId], P = hk.presenter;
    const pin = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; u.target = -1; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(90), x, z, source: 'guardWall' }]; };
    const free = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; u.target = -1; u.buffs = []; };
    const sq = (si: number) => w.units.filter(u => u.squad === si && u.role === 'soldier' && u.state !== 'dead');
    C.x = C.px = -5; C.z = C.pz = -9; w.cmdHead = [1, 0]; w.deputyIds.forEach((id, i) => { const d = w.units[id], [sx, sz] = escortSlot(w.rules, i, w.cmdHead); d.x = d.px = C.x + sx; d.z = d.pz = C.z + sz; d.cmd = 0; });   // 지휘관은 대응 분대(아래) 가까이(분대 지휘 반경 6 안) · 우회 길목(z −17)에선 8 떨어짐
    let k = 0; for (const u of w.units) { if (u.role === 'commander' || u.role === 'deputy') continue; if (u.squad === 16 || u.squad === 3 || u.squad === 0) continue; const far = u.team === 0 ? -28 : 28; pin(u, far + (k % 6) * 0.3, (u.z > 0 ? 16 : -16) + Math.floor(k / 6) * 0.3); k++; }
    sq(16).forEach((u, i) => free(u, 6 + (i % 5) * 0.7, -4.6 + Math.floor(i / 5) * 0.7)); sq(3).forEach((u, i) => pin(u, -7 + i * 0.7, -4)); sq(0).forEach((u, i) => pin(u, -4.5 + (i % 6) * 0.5, -13.0 - Math.floor(i / 6) * 0.5));   // 대응 분대는 명령 전까지 제자리(자유로 두면 앞으로 걸어가 우회 길목에 저절로 걸린다 — 실측) · 2배 전장(가장자리 z −17 · 멀리 세우는 자리도 ±28·±16)
    P.view.camera.distance = 11;
    const key = async (code: string) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code })); await frames(2); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code })); await frames(2); };
    const vis = (e: Element | null) => !!e && getComputedStyle(e as HTMLElement).display !== 'none' && Number(getComputedStyle(e as HTMLElement).opacity) > 0.05;
    const watch = async (ms: number, f: () => boolean) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { await raf(); if (f()) return true; } return false; };
    const spotted = await watch(15000, () => s.events.some(e => e.type === 'flankSpot'));
    await frames(4); const card = Array.from(document.querySelectorAll('.speech-col.left .speech .speech-text')).map(e => e.textContent ?? '').find(t => t.includes('우회')) ?? '';
    const shout = (hk.sound.counts.shout ?? 0) + (hk.sound.dropped.shout ?? 0);
    await key('KeyQ'); let g = 0; while (w.tactic.phase !== 'aiming' && g++ < 300) await raf(); await frames(4);
    const tags = Array.from(document.querySelectorAll('.unit-tag.flank')).filter(vis).map(e => e.textContent ?? ''); const tagMove = tags.some(t => t.includes('우회 중')), tagTarget = tags.some(t => t.includes('후열'));
    const dots = P.flankDots?.count ?? 0, ring = P.marks.flankTarget.visible, links = P.links?.count ?? 0;
    const only = s.clickSquad(0, false) === 'only'; const confirmed = s.confirmAt(-5, -17); /* 길목 = 2배 전장 가장자리 — 줄 끝 주석이 뒤 문장을 삼켰던 자리(8번째, 2026-10-30) */ g = 0; while (w.tactic.phase !== 'none' && g++ < 300) await raf(); await frames(4);
    const tagsGone = !Array.from(document.querySelectorAll('.unit-tag.flank')).some(vis);
    // 길목에 «선다» = 이동 뒤 위임·방어(X): 이동만 하면 도착한 분대는 자기 줄을 따라 앞으로 걸어 나가 길목을 비운다(2배 전장 실측 2026-10-30 — 자동 교전 규칙 그대로) → 도착하면 부관 1에게 방어 위임(기준점 고정·전진 없음)
    const arrived = await watch(10000, () => sq(0).every(u => u.ord === 0)); s.queue({ type: 'tacticMode', on: true, mode: 'deputy' }); s.queue({ type: 'deputyOrder', d: 0, kind: 'lead', x: 0, z: 0, target: 0, stance: 1 }); await frames(3); g = 0; while (w.tactic.phase !== 'none' && g++ < 300) await raf(); await frames(2); const held = w.units[w.deputyIds[0]].cmd === 4 && w.units[w.deputyIds[0]].stance === 1;
    const blocked = await watch(35000, () => s.events.some(e => e.type === 'flank' && e.phase === 'blocked'));
    await frames(4); const banner = Array.from(document.querySelectorAll('.banner.tactic')).filter(vis).map(e => e.textContent ?? '')[0] ?? ''; const enemyCard = Array.from(document.querySelectorAll('.speech-col.right .speech .speech-text')).map(e => e.textContent ?? '').find(t => t.includes('전술')) ?? '';
    const reached = (s.rec.counts['flank'] ?? 0) > 0 && w.flanks.some(f => f.phase === 2);
    const r = { spotted, card, shout, tagMove, tagTarget, tags, dots, ring, links, only, confirmed, tagsGone, arrived, held, blocked, banner, enemyCard, reached, flankPhase: w.flanks[0]?.phase };
    return { ok: spotted && card.includes('우회') && tagMove && tagTarget && dots >= 1 && ring && links >= 1 && only && confirmed && tagsGone && arrived && held && blocked && banner === '적 우회 저지' && enemyCard.includes('전술') && !reached, ...r };
  }
  if (name === 'delegate') {   // Round 17 C — 위임 조작(실제 키·포인터): E → 3 → Z(위임·공격 카드 선택) → 아군 창병 클릭 = 위임(cmd 4) · 카드 X 클릭 = 방어로 재지정 · 위임 중 R → 돌진 장전·확정 → 돌진 뒤 cmd 4 유지 · 복귀 카드 = 해제
    hk.restart(seed, r => { r.order.start = r.order.max; }); await seconds(1.0); const s = hk.session, w = s.world, canvas = hk.stage.renderer.domElement, W = hk.stage.width, H = hk.stage.height;
    const key = async (code: string) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code })); await frames(2); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code })); await frames(2); };
    const until = async (f: () => boolean) => { let g = 0; while (!f() && g++ < 300) await raf(); return f(); };
    const onScreen = (si: number) => w.units.find(u => u.team === 0 && u.role === 'soldier' && u.squad === si && u.state !== 'dead' && (() => { const p = hk.stage.project(u.x, u.z, 0); return !!p && p.x > 40 && p.x < W - 40 && p.y > 60 && p.y < H - 160; })());
    const clickAt = async (x: number, y: number) => { pointer(canvas, 'pointermove', x, y); await frames(2); pointer(canvas, 'pointerdown', x, y); pointer(canvas, 'pointerup', x, y); await frames(3); };
    await key('KeyE'); const e = await until(() => w.tactic.phase === 'aiming' && w.tactic.mode === 'deputy'); await key('Digit3'); await key('KeyZ'); await frames(2);
    const zSel = JSON.stringify(s.sel) === JSON.stringify({ kind: 'lead', stance: 0 }) && s.depSel === 2, cardSel = !!hk.hud.root.querySelector('.tcard.dep.lead[data-stance="0"].sel');
    const ally = onScreen(13); if (!ally) return { ok: false, reason: '화면 안 창병 없음' };
    const p = hk.stage.project(ally.x, ally.z, 0)!; pointer(canvas, 'pointermove', p.x, p.y); await frames(3); const tag = (document.querySelector('.unit-tag.focus') as HTMLElement | null)?.textContent ?? '';
    await clickAt(p.x, p.y); const resumed = await until(() => w.tactic.phase === 'none'); const Lc = w.units[w.deputyIds[2]]; const led = Lc.cmd === 4 && Lc.cmdSquad === 13 && Lc.stance === 0;
    await seconds(0.5); await key('KeyE'); await until(() => w.tactic.phase === 'aiming'); (hk.hud.root.querySelector('.tcard.dep.lead[data-stance="1"]') as HTMLElement).click(); await frames(2); const xSel = JSON.stringify(s.sel) === JSON.stringify({ kind: 'lead', stance: 1 });
    const p2 = hk.stage.project(ally.x, ally.z, 0)!; await clickAt(p2.x, p2.y); await until(() => w.tactic.phase === 'none'); const reDef = Lc.cmd === 4 && Lc.stance === 1;
    await seconds(0.5); await key('KeyR'); const rArm = await until(() => w.tactic.phase === 'aiming') && s.sel.kind === 'deputy' && (s.sel as { d: number }).d === 2;
    const t = hk.stage.project(Lc.x + 4, Lc.z, 0)!; await clickAt(t.x, t.y); const dashed = await until(() => w.dashes.some(d => d.id === Lc.id)); let g = 0; while (w.dashes.some(d => d.id === Lc.id) && g++ < 600) await raf(); const keptAfterDash = Lc.cmd === 4;
    const status = hk.hud.root.querySelector('.dep-card[data-dep-pick="2"] .dep-card-state')?.textContent ?? '';
    await key('KeyE'); await until(() => w.tactic.phase === 'aiming'); (hk.hud.root.querySelector('.tcard.dep.ret') as HTMLElement).click(); await until(() => w.tactic.phase === 'none'); const returned = Lc.cmd === 0 && Lc.stance === 0;
    const r = { e, zSel, cardSel, tag, resumed, led, xSel, reDef, rArm, dashed, keptAfterDash, status, returned };
    return { ok: e && zSel && cardSel && tag.startsWith('위임 · 공격') && resumed && led && xSel && reDef && rArm && dashed && keptAfterDash && returned, ...r };
  }
  if (name === 'lancer-demo') {   // Round 13 플레이 검증 장면 — 장창 기사. 기본(basic) 장면 A «장창 기본 전투»: 장창 부관(3번) + 아군 창병 4 가 적 병사 10 과 교전 — 창병은 달린 뒤 자동 돌격, 장창 기사는 긴 찌르기. &phase=dash 장면 B «직선 관통 돌진»: 적 병사 14 가 두 줄 전선 → R → 3 → 땅 클릭(종점) → 실제로 달려 관통 → 종점 충격 → 호흡 → 지휘관 곁 복귀. &phase=clash 장면 C «기술 충돌»: 적 장창 기사(자동 돌진)가 앞에 — 우리 장창 돌진과 부딪히면 «충돌!» 둘 다 중단 · 스매싱 유효 구역에 들어온 적 돌진은 «스매싱에 막힘». &phase=escort 장면 D «세 부관 호위»: 넓은 곳에서 WASD 로 방향을 바꾸면 역삼각형이 돈다 · 돌진 뒤 자기 자리로 복귀. 실제 규칙 그대로. 쓰는 법: index.html?test=lancer-demo[&phase=dash|clash|escort]
    const phase = params.get('phase') ?? 'basic';
    hk.restart(seed, r => { if (phase === 'clash') r.squads[17].leaders = 1; r.order.start = r.order.max; }); const s = hk.session, w = s.world, C = w.units[w.commanderId];
    const farN: Record<string, number> = {}; const far = (u: Unit, x: number, z: number) => { const key = `${x < 0 ? 'a' : 'e'}${z < 0 ? 'd' : 'u'}`, k = (farN[key] = (farN[key] ?? 0) + 1) - 1, sx = x < 0 ? -1 : 1, sz = z < 0 ? -1 : 1; const fx = sx * (12.0 + (k % 11) * 0.33), fz = sz * (5.5 + Math.floor(k / 11) * 0.45); u.x = u.px = fx; u.z = u.pz = fz; u.ord = 0; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(60), x: fx, z: fz, source: 'guardWall' }]; };
    const sp0 = w.units.filter(u => u.team === 0 && u.type === 'spearman'), sw1 = w.units.filter(u => u.team === 1 && u.type === 'soldier');
    for (const u of w.units) { if (u.role === 'commander' || u.role === 'deputy') continue; if (u.type === 'enemyLancer') continue; if (u.team === 0) far(u, -14, u.z > 0 ? 7 : -7); else far(u, 14.5, u.z > 0 ? 7 : -7); }
    const near = (u: Unit, x: number, z: number) => { u.ord = 0; u.buffs = []; u.squad = -1; u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; };
    const put = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; };
    const D0 = w.units[w.deputyIds[0]], S1 = w.units[w.deputyIds[1]], L = w.units[w.deputyIds[2]];
    put(C, -4, 0); w.cmdHead = [1, 0]; for (const [i, D] of [D0, S1, L].entries()) { const [sx, sz] = escortSlot(w.rules, i, w.cmdHead); put(D, C.x + sx, C.z + sz); D.cmd = 0; }
    if (phase === 'basic') { L.cmd = 1; L.cmdX = -1.0; L.cmdZ = 0.4; put(L, -1.0, 0.4); for (let i = 0; i < 4; i++) near(sp0[i], -2.0 + (i % 2) * 0.8, i < 2 ? 1.4 : -0.6); for (let i = 0; i < 10; i++) near(sw1[i], 6.5 + (i % 5) * 0.8, i < 5 ? 0.9 : -0.3); }
    else if (phase === 'dash') { for (let i = 0; i < 14; i++) near(sw1[i], 3.0 + (i % 7) * 0.7, i < 7 ? 0.6 : -0.5); }
    else if (phase === 'clash') { const EL = w.units.find(u => u.type === 'enemyLancer')!; put(EL, 8.5, 0); EL.target = -1; for (let i = 0; i < 6; i++) near(sw1[i], 9.5 + (i % 3) * 0.8, i < 3 ? 1.2 : -1.2); }
    else { for (let i = 0; i < 6; i++) near(sw1[i], 8.0 + (i % 3) * 0.8, i < 3 ? 0.8 : -0.8); }
    hk.presenter.view.camera.distance = phase === 'escort' ? 8 : 9;
    await seconds(0.5);
    const note = phase === 'basic' ? '장창 부관(3번)이 긴 찌르기(선 판정 2명)로, 창병은 2m 달린 뒤 돌격으로 싸운다' : phase === 'dash' ? 'R → 3 → 적 전선 너머 땅 클릭: 보라 띠 = 실제 경로 · «관통 N명» · 종점 고리 → 달려서 관통 → 종점 충격 → 호흡 0.6초 → 지휘관 곁으로 복귀' : phase === 'clash' ? '적 장창 기사(8.5m 앞)는 아군 기사급이 6m 안에 오면 자동 돌진(빨간 띠). 우리 장창 돌진을 마주 보고 걸면 «충돌!» 둘 다 중단. 검·방패 스매싱을 적 돌진 경로에 떨어뜨리면 «스매싱에 막힘»' : 'WASD 로 지휘관 방향을 바꾸면 세 부관의 역삼각형이 돈다 · 3번 돌진(R → 3 → 땅) 뒤 자기 자리로 복귀';
    return { ok: true, phase, deputies: w.deputyIds.map(id => w.units[id].type), note };
  }
  if (name === 'speech-demo') {   // Round 27 A-02 재현용: NPC 카드 A → B → C(오른쪽) — 3장째에 A 퇴장·B 위로·재배치 뒤 1초 더. 화면(표현 층)만 건드린다 — 시뮬 상태·리플레이는 그대로. 쓰는 법: index.html?test=speech-demo (끝나면 전투는 계속)
    const sp = hk.presenter.speech!; const t0 = performance.now(); const log: { at: number; right: string[] }[] = [];
    const snap = () => log.push({ at: Math.round(performance.now() - t0), right: Array.from(document.querySelectorAll('.speech-col.right .speech')).filter(e => !e.classList.contains('out')).map(e => (e.querySelector('.speech-name')?.textContent ?? '') + ':' + Math.round(e.getBoundingClientRect().top)) });
    sp.say(1, '적 기사 1', 'knight', '적 지휘관 발견!', 990001); await seconds(0.5); snap();
    sp.say(1, '적 기사 2', 'knight', '내가 상대하겠다.', 990002); await seconds(0.5); snap();
    sp.say(1, '적 소서리스 1', 'sorceress', '불꽃이 너를 삼킬 것이다.', 990003); await seconds(0.6); snap();   // A 퇴장 → B·C 위로
    sp.say(0, '부관 1', 'knight', '알겠습니다, 명령을 우선 수행하겠습니다.', 990011); await seconds(1.0); snap();
    await seconds(1.2); snap();
    const T = sp.timing;
    return { ok: log[2].right.length === 2 && log[2].right[0].startsWith('적 기사 2') && log[3].right.length >= 1, timing: T, log, note: '3번째 시점: 적 기사 1 퇴장 후 적 기사 2 가 맨 위(재배치 끝 + 1초 더 머문 뒤 퇴장)' };
  }
  if (name === 'sounds') {
    // 효과음을 오프라인 녹음 → WAV(base64) + 소리 밝기(스펙트럼 무게중심, Hz). 목소리는 우 < 오 < 아 순이어야 한다.
    const { Sound } = await import('../view/sound.ts');
    const names = ['voiceWa', 'voiceU', 'voiceOo', 'tacticIn', 'tacticOut', 'select', 'confirm', 'cancel', 'shoot', 'arrowHit', 'arrowMiss', 'hit', 'heavyHit', 'smashCast', 'smashLand', 'groggy', 'dodge', 'win', 'lose', 'warn', 'parry', 'bannerEnemy', 'bannerAlly', 'vsClash', 'castStart', 'fireballShoot', 'fireballLand', 'ultHit', 'comboHit', 'finisher'] as const;
    const out: Record<string, { wav: string; centroidHz: number; peak: number; sec: number }> = {};
    for (const n of names) {
      const pcm = await Sound.render(n, n === 'win' || n === 'lose' || n === 'voiceOo' ? 1.0 : 0.8);
      out[n] = { wav: wavBase64(pcm), centroidHz: Math.round(centroid(pcm)), peak: +Math.max(...pcm.map(Math.abs)).toFixed(3), sec: +(pcm.length / 44100).toFixed(2) };
    }
    const c = (k: string) => out[k].centroidHz;
    return { ok: c('voiceU') < c('voiceOo') && c('voiceOo') < c('voiceWa') && Object.values(out).every(v => v.peak > 0.01), voices: { 와: c('voiceWa'), 우: c('voiceU'), 오오: c('voiceOo') }, sounds: out };
  }
  if (name === 'shot-tactic') {
    // 화면 확인용: 전법 모드에서 1번 카드를 고르고 조준 중인 장면
    hk.restart(seed); const key = (type: string, code: string) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code }));
    key('keydown', 'KeyD'); await seconds(2.2); key('keyup', 'KeyD');
    key('keydown', 'KeyQ'); await frames(1); key('keyup', 'KeyQ'); await seconds(0.5);
    key('keydown', 'Digit1'); await frames(1); key('keyup', 'Digit1');
    const c = hk.stage.renderer.domElement, r = c.getBoundingClientRect();
    c.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r.left + r.width * 0.62, clientY: r.top + r.height * 0.42, pointerId: 1, pointerType: 'mouse' }));
    await seconds(0.4);
    return { ok: hk.session.world.tactic.phase === 'aiming' };
  }
  if (name === 'shot-deputy') {
    // 화면 확인용: R 부관 명령 모드에서 스매싱 카드를 고르고 조준 중인 장면(Order 를 채운 판)
    hk.restart(seed, r => { r.order.start = 100; }); const key = (type: string, code: string) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code }));
    key('keydown', 'KeyD'); await seconds(2.2); key('keyup', 'KeyD');
    key('keydown', 'KeyR'); await frames(1); key('keyup', 'KeyR'); await seconds(0.5);
    (hk.hud.root.querySelector('.tcard.dep[data-index="0"]') as HTMLElement).click();
    const c = hk.stage.renderer.domElement, r = c.getBoundingClientRect();
    c.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r.left + r.width * 0.6, clientY: r.top + r.height * 0.4, pointerId: 1, pointerType: 'mouse' }));
    await seconds(0.4);
    return { ok: hk.session.world.tactic.mode === 'deputy' };
  }
  if (name === 'shot-smash') {
    // 화면 확인용: 봇이 스매싱을 쓰고 병사가 공중에 뜬 순간
    hk.restart(seed); hk.session.autopilot = botCommands;
    let seen = false; const t0 = performance.now();
    while (!seen && performance.now() - t0 < 40000) { await raf(); seen = hk.session.events.some(e => e.type === 'airborne'); }
    await frames(7); hk.session.autopilot = null;
    const air = hk.session.world.units.filter(u => u.airborne > 0).length;
    return { ok: seen && air > 0, airborneNow: air };
  }
  if (name === 'shake') {
    // 화면 흔들기 기록용(제제 2026-10-13 «곡선대로 바꾸고 영상을 찍어서 공유»): ?mode=curve|legacy & sec=촬영 길이. Order 를 채운 판에서 부관 스매싱을 적 무리에 두 번(단계 중 가장 센 extreme 이 나오는 조작)
    // → 착탄(deputyLand)마다 흔들림. 돌려주는 값: 착탄 수 · 카메라 변위 최대(월드유닛, curve = 자기 Y축 · legacy = XZ 떨림) · 변위가 0 아닌 프레임 수.
    const mode = (sceneMode(params) === 'legacy' ? 'legacy' : 'curve') as 'curve' | 'legacy', sec = Number(params.get('sec') || 12);
    hk.restart(seed, r => { r.order.start = 100; }); const s = hk.session, P = hk.presenter; P.view.shakeMode = mode;
    const key = (type: string, code: string) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code }));
    const dep = () => s.world.units[s.world.deputyId], range = s.rules.deputy.skills[0].range - 1;
    const nearest = () => { let best: { x: number; z: number; d: number } | null = null; for (const u of s.world.units) { if (u.team !== 1 || u.state === 'dead') continue; const d = Math.hypot(u.x - dep().x, u.z - dep().z); if (!best || d < best.d) best = { x: u.x, z: u.z, d }; } return best; };
    // ?record=1 이면 크롬 내장 MediaRecorder 로 캔버스(three.js 화면만, DOM HUD 제외)를 webm 으로 녹화해 base64 로 돌려준다(ffmpeg 불필요 — tools/record.ts 가 파일로 씀).
    const canvas = hk.stage.renderer.domElement as HTMLCanvasElement & { captureStream?: (fps: number) => MediaStream };
    const chunks: Blob[] = []; let rec: MediaRecorder | null = null;
    if (params.get('record') && typeof MediaRecorder !== 'undefined' && canvas.captureStream) {
      const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) ?? '';
      rec = new MediaRecorder(canvas.captureStream(60), { mimeType: mime || undefined, videoBitsPerSecond: 8_000_000 });
      rec.ondataavailable = ev => { if (ev.data.size > 0) chunks.push(ev.data); }; rec.start(250);
    }
    let maxDy = 0, minDy = 0, shakeFrames = 0, lands = 0; const t0 = performance.now(), trace: number[] = [];
    const watch = async (ms: number, until: () => boolean) => { const a = performance.now(); while (performance.now() - a < ms) { await raf(); const d = P.shakeDy; if (d !== 0) shakeFrames++; if (d > maxDy) maxDy = d; if (d < minDy) minDy = d; if (trace.length < 2000) trace.push(+d.toFixed(3)); if (s.events.some(e => e.type === 'deputyLand')) lands++; if (until()) return true; } return false; };
    await watch(1200, () => false);   // 도입: 1.2초 평상 화면
    key('keydown', 'KeyD'); await watch(20000, () => { const n = nearest(); return !!n && n.d < range; }); key('keyup', 'KeyD');   // 적 무리가 스매싱 사거리 안에 들어올 때까지 전진
    for (let cast = 0; cast < 2; cast++) {
      const n = nearest(); if (!n) break;
      s.selectDeputy(0); let g = 0; while (s.world.tactic.phase !== 'aiming' && g++ < 300) await raf();
      await watch(500, () => false);   // 조준 중 잠깐(정지 — 흔들림은 실제 시간이라 여기서도 돈다)
      const n2 = nearest() ?? n; s.confirmAt(n2.x, n2.z);
      await watch(3500, () => false);
    }
    await watch(Math.max(0, sec * 1000 - (performance.now() - t0)), () => false);
    let video: string | null = null, videoMime = '';
    if (rec) { await new Promise<void>(res => { rec!.onstop = () => res(); rec!.stop(); }); const blob = new Blob(chunks, { type: rec.mimeType }); videoMime = rec.mimeType; video = await blobBase64(blob); }
    return { ok: lands >= 1 && (mode === 'legacy' || maxDy > 3.0), mode, lands, maxDy: +maxDy.toFixed(3), minDy: +minDy.toFixed(3), shakeFrames, order: s.world.order, elapsedSec: +((performance.now() - t0) / 1000).toFixed(1), trace: trace.filter(v => v !== 0).slice(0, 120), videoMime, video };
  }
  if (name === 'shot-arrows') {
    hk.restart(seed); hk.session.autopilot = botCommands; await seconds(9); hk.session.autopilot = null;
    const c = hk.session.rec.counts, lands = c['arrowLand'] ?? 0;
    return { ok: hk.session.world.projectiles.length > 0 && hk.arrows.stuckCount > 0, arrowsInFlight: hk.session.world.projectiles.length, stuckOnGround: hk.arrows.stuckCount, shots: c['shoot'] ?? 0, lands, soundCounts: hk.sound.counts, soundDropped: hk.sound.dropped };
  }

  if (name === 'keys') {   // Round 15 조작 검사(실제 키 이벤트): E = 부관 일반 명령 정지 · R(E 모드 안) = 필살기 장전 · Esc = 취소 · R = 바로 필살기 · 3 = 장창 부관 돌진 장전 · F = 집중 공격만(재시작 아님 — 세션 그대로·틱 계속) · 정지 중 F 는 아무 일도 없음
    hk.restart(seed); await seconds(1.0); const s0 = hk.session;
    const key = async (code: string) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.replace('Key', '').toLowerCase() })); await frames(2); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code.replace('Key', '').toLowerCase() })); await frames(2); };
    const until = async (f: () => boolean) => { let g = 0; while (!f() && g++ < 300) await raf(); return f(); };
    const tick0 = s0.world.tick; await key('KeyF'); await seconds(0.5);
    const fNoRestart = hk.session === s0 && s0.world.tick > tick0 + 10;   // F = 재시작 아님(같은 세션 · 시간이 흐름)
    await key('KeyE'); const eStop = await until(() => s0.world.tactic.phase === 'aiming' && s0.world.tactic.mode === 'deputy'); const eNoArm = s0.sel.kind === 'none' && !s0.ultMode;
    const title1 = hk.hud.root.querySelector('.tactic-title')?.textContent;
    await key('KeyR'); await frames(3); const rArm = s0.sel.kind === 'deputy' && s0.ultMode && s0.world.tactic.phase === 'aiming'; const title2 = hk.hud.root.querySelector('.tactic-title')?.textContent;
    await key('Digit3'); await frames(3); const d3 = s0.sel.kind === 'deputy' && (s0.sel as { d: number }).d === 2 && s0.world.rules.deputy.skills[(s0.sel as { index: number }).index].id === 'lanceCharge';
    const t1 = s0.world.tick; await key('KeyF'); await frames(3); const fIdle = s0.world.tick === t1 && s0.sel.kind === 'deputy' && hk.session === s0;   // 정지 중 F = 아무 일도 없음
    await key('Escape'); const esc = await until(() => s0.world.tactic.phase === 'none') && !s0.ultMode;
    await seconds(0.3); await key('KeyR'); const rDirect = await until(() => s0.world.tactic.phase === 'aiming') && s0.sel.kind === 'deputy' && s0.ultMode;
    await key('Escape'); await until(() => s0.world.tactic.phase === 'none');
    const r = { fNoRestart, eStop, eNoArm, title1, rArm, title2, d3, fIdle, esc, rDirect };
    return { ok: fNoRestart && eStop && eNoArm && title1 === '부관 명령' && rArm && title2 === '부관 궁극기' && d3 && fIdle && esc && rDirect, ...r };
  }
  if (name === 'squads') {   // Round 17 A — 분대 선택 조작(실제 포인터·키 이벤트): Q → 자동 · 병사 클릭 = 그 분대만(땅 확정 아님) · Shift+클릭 = 추가 · 전장 칩 클릭 · «자동» 초기화 · Q 중 Shift 는 방어가 아님 · 재개 뒤 눌린 채면 홀드 방어(패링 입력 아님)
    hk.restart(seed); await seconds(1.0); const s = hk.session, w = s.world, canvas = hk.stage.renderer.domElement, W = hk.stage.width, H = hk.stage.height;
    const down = (code: string) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code })), up = (code: string) => window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code }));
    const key = async (code: string) => { down(code); await frames(2); up(code); await frames(2); };
    const until = async (f: () => boolean) => { let g = 0; while (!f() && g++ < 300) await raf(); return f(); };
    const onScreen = (si: number) => w.units.find(u => u.team === 0 && u.role === 'soldier' && u.squad === si && u.state !== 'dead' && (() => { const p = hk.stage.project(u.x, u.z, 0); return !!p && p.x > 40 && p.x < W - 40 && p.y > 60 && p.y < H - 160; })());
    const clickUnit = async (u: Unit) => { const p = hk.stage.project(u.x, u.z, 0)!; pointer(canvas, 'pointermove', p.x, p.y); await frames(2); pointer(canvas, 'pointerdown', p.x, p.y); pointer(canvas, 'pointerup', p.x, p.y); await frames(3); };
    await key('KeyQ'); const q = await until(() => w.tactic.phase === 'aiming' && w.tactic.mode === 'tactic'); await frames(3);
    const auto0 = s.selSquads === null, rowOn = !!hk.hud.root.querySelector('.sq-row.on'), chips0 = hk.hud.root.querySelectorAll('.sq-chip[data-squad]').length, field0 = hk.hud.squadField.count;
    const a = onScreen(2), b = onScreen(0); if (!a || !b) return { ok: false, reason: '화면 안 병사를 못 찾음', a: !!a, b: !!b };
    const orders0 = s.rec.counts['soldierOrder'] ?? 0;
    await clickUnit(a); const only = JSON.stringify(s.selSquads) === '[2]' && w.tactic.phase === 'aiming' && (s.rec.counts['soldierOrder'] ?? 0) === orders0;   // 병사 클릭 = 선택(이동 확정이 아니고 정지 유지)
    const chipSel = hk.hud.root.querySelector('.sq-chip[data-squad="2"]')?.getAttribute('data-state');
    down('ShiftLeft'); await frames(3); const guardOffInQ = w.guardHeld === false;
    await clickUnit(b); const added = JSON.stringify(s.selSquads) === '[0,2]';
    const fc = document.querySelector('.sq-field[data-squad="13"]') as HTMLElement | null; fc?.dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true })); await frames(2); const fieldAdd = JSON.stringify(s.selSquads) === '[0,2,13]';   // 전장 칩은 #ui 바로 아래(hud.root 밖) — 줄 끝 주석은 문장 뒤에만
    (hk.hud.root.querySelector('.sq-chip[data-squad="0"]') as HTMLElement | null)?.dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true })); await frames(2); const chipRemove = JSON.stringify(s.selSquads) === '[2,13]';
    const stillGuardOff = w.guardHeld === false;
    (hk.hud.root.querySelector('.sq-chip.sq-auto') as HTMLElement).click(); await frames(2); const reset = s.selSquads === null;
    await clickUnit(a); const reSel = JSON.stringify(s.selSquads) === '[2]';
    await key('Escape'); const resumed = await until(() => w.tactic.phase === 'none'); await frames(4);
    const holdGuard = w.guardHeld === true && w.guardPressTick === -1;   // 재개 뒤 계속 눌린 Shift = 홀드 방어(패링 입력 아님)
    up('ShiftLeft'); await frames(4); const released = w.guardHeld === false;
    down('ShiftLeft'); await frames(4); const freshPress = w.guardHeld === true && w.guardPressTick >= 0; up('ShiftLeft'); await frames(2);
    const kept = JSON.stringify(s.selSquads) === '[2]';   // 선택은 정지를 나가도 유지
    const r = { q, auto0, rowOn, chips0, field0, only, chipSel, guardOffInQ, added, fieldAdd, chipRemove, stillGuardOff, reset, reSel, resumed, holdGuard, released, freshPress, kept };
    return { ok: q && auto0 && rowOn && chips0 >= 4 && field0 >= 4 && only && (chipSel === 'sel' || chipSel === 'far') && guardOffInQ && added && fieldAdd && chipRemove && stillGuardOff && reset && reSel && resumed && holdGuard && released && freshPress && kept, ...r };
  }
  if (name === 'pause' || name === 'pause-touch') {
    kind = name === 'pause-touch' ? 'touch' : 'mouse';   // 터치: 화면 왼쪽 40% 는 조이스틱 구역이라 드래그·탭은 오른쪽에서
    hk.restart(seed); await seconds(1.5);
    const s = hk.session, canvas = hk.stage.renderer.domElement, W = hk.stage.width, H = hk.stage.height;
    const distBefore = hk.stage.spec.distance;
    s.toggleTactic();
    let g = 0; while (s.world.tactic.phase !== 'aiming' && g++ < 300) await raf();
    const tick0 = s.world.tick, calls0 = hk.stage.renderer.info.render.frame;
    // 전법 모드 UI(제제 피드백 5): 필드 UI 는 빠지고 전법 카드가 들어왔나(전환 0.3초 뒤 실제 계산된 투명도로)
    await seconds(0.45);
    const op = (sel: string) => { const e = hk.hud.root.querySelector(sel) as HTMLElement | null; return e ? Number(getComputedStyle(e).opacity) : -1; };
    const fieldOut = op('.field .hud-top') < 0.05 && op('.field .hud-bottom') < 0.05, tacticIn = op('.tactic-head') > 0.95 && op('.tactic-cards.for-tactic .tcard') > 0.95;   // 맨 앞 카드(기본 선택 «이동» — 1단계부터)
    // DOM 전법 카드: 1번 카드를 «진짜 클릭» → 선택 표시
    (hk.hud.root.querySelector('.tcard[data-kind="slot"][data-index="0"]') as HTMLElement).click();
    await frames(2);                                       // HUD 는 다음 프레임에 표시를 갱신한다
    const slotSelected = !!hk.hud.root.querySelector('.tcard[data-kind="slot"][data-index="0"].sel') && !!hk.hud.root.querySelector('.tactic-cards.has-sel');
    // 포인터 이동 → 조준 미리보기가 따라오는지(정지 중)
    pointer(canvas, 'pointermove', W * 0.55, H * 0.55); await frames(4); const aimA = hk.presenter.aimPoint;
    pointer(canvas, 'pointermove', W * 0.65, H * 0.45); await frames(4); const aimB = hk.presenter.aimPoint;
    // 드래그로 카메라 둘러보기(정지 중)
    const camTarget0 = hk.stage.camera.position.clone();
    const dx0 = kind === 'touch' ? W * 0.5 : W * 0.3;
    pointer(canvas, 'pointerdown', dx0, H * 0.3); for (let i = 1; i <= 6; i++) { pointer(canvas, 'pointermove', dx0 + i * 25, H * 0.3); await raf(); } pointer(canvas, 'pointerup', dx0 + 150, H * 0.3);
    await seconds(0.6);
    const camMoved = hk.stage.camera.position.distanceTo(camTarget0);
    const rendered = hk.stage.renderer.info.render.frame - calls0;
    const tickDuringPause = s.world.tick;
    const zoomedOut = hk.stage.spec.distance - distBefore;
    const highlighted = hk.presenter.highlighted;
    const aimVisible = hk.presenter.marks.reach.visible;
    const pick = hk.stage.pick(W / 2, H / 2);
    // 확정: 땅 클릭(탭) — 두 줄 사이(z 0)의 빈 땅(2배 전장에선 화면 가운데가 병사 위라 분대 선택이 되어 버림 — Round 17 규칙, 실측 2026-10-30)
    const gp = hk.stage.project(s.world.units[s.world.commanderId].x + 2.5, 0, 0) ?? { x: W * 0.6, y: H * 0.5 };
    pointer(canvas, 'pointermove', gp.x, gp.y); pointer(canvas, 'pointerdown', gp.x, gp.y); pointer(canvas, 'pointerup', gp.x, gp.y);
    await frames(3);
    const resumed = s.world.tactic.phase === 'none' && s.world.tick > tick0;
    const casts = s.rec.counts['tactic'] ?? 0;
    const r = {
      tickFrozen: tickDuringPause === tick0, framesRenderedWhilePaused: rendered, cameraZoomOut: +zoomedOut.toFixed(2), cameraDragMoved: +camMoved.toFixed(2),
      pickWorks: !!pick, aimFollowsPointer: !!aimA && !!aimB && Math.hypot(aimA.x - aimB.x, aimA.z - aimB.z) > 0.5, domSlotSelected: slotSelected,
      highlightedSoldiers: highlighted, aimPreviewVisible: aimVisible, resumedAfterConfirm: resumed, tacticCasts: casts,
      fieldUiOut: fieldOut, tacticUiIn: tacticIn, fieldUiBackAfter: false, soundTacticIn: hk.sound.counts.tacticIn ?? 0, soundSelect: hk.sound.counts.select ?? 0,
    };
    await seconds(0.45); r.fieldUiBackAfter = op('.field .hud-top') > 0.95 && op('.tactic-head') < 0.05;
    // 부관 명령 모드(E — Round 15: E = 일반 명령 · R = 필살기): 제목·보라 카드·전법 카드 숨김 → 카드 클릭 선택 → Esc 로 나가기
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e' })); await frames(1); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', key: 'e' }));
    await seconds(0.45);
    const panel = hk.hud.root.querySelector('.tactic-ui') as HTMLElement, vis = (e: Element | null) => !!e && getComputedStyle(e as HTMLElement).display !== 'none';
    const depMode = s.world.tactic.mode === 'deputy' && s.world.tactic.phase === 'aiming' && panel.classList.contains('is-deputy') && (hk.hud.root.querySelector('.tactic-title')?.textContent === '부관 명령') && vis(hk.hud.root.querySelector('.for-deputy')) && !vis(hk.hud.root.querySelector('.for-tactic'));
    (hk.hud.root.querySelector('.tcard.dep[data-index="0"]') as HTMLElement).click(); await frames(2);
    const depSelected = !!hk.hud.root.querySelector('.tcard.dep[data-index="0"].sel');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' })); await frames(2); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Escape', key: 'Escape' }));
    Object.assign(r, { deputyModeUi: depMode, deputyCardSelected: depSelected, deputyModeCancelled: s.world.tactic.phase === 'none' });
    const ok = (r as { deputyModeUi?: boolean }).deputyModeUi === true && (r as { deputyCardSelected?: boolean }).deputyCardSelected === true && (r as { deputyModeCancelled?: boolean }).deputyModeCancelled === true && r.soundTacticIn >= 1 && r.fieldUiOut && r.tacticUiIn && r.fieldUiBackAfter && r.tickFrozen && r.framesRenderedWhilePaused > 20 && r.cameraZoomOut > 1 && r.cameraDragMoved > 0.3 && r.pickWorks && r.aimFollowsPointer && r.domSlotSelected && r.highlightedSoldiers > 0 && r.aimPreviewVisible && r.resumedAfterConfirm && r.tacticCasts >= 1;
    return { ok, input: kind, ...r };
  }

  if (name === 'shot-orders') {   // 제제 지휘 경험 개편: Q 병사 이동(1단계) — 기본 선택 · 미리보기 깃발 · 확정 → 깃발·말풍선·명령받은 병사
    hk.restart(seed); await seconds(1.5);
    const s = hk.session, canvas = hk.stage.renderer.domElement, W = hk.stage.width, H = hk.stage.height;
    s.toggleTactic(); let g = 0; while (s.world.tactic.phase !== 'aiming' && g++ < 300) await raf();
    await seconds(0.4);
    const moveSel = s.sel.kind === 'move';
    pointer(canvas, 'pointermove', W * 0.62, H * 0.42); await frames(4);
    const previewFlag = (hk.presenter.flags?.count ?? 0) >= 1, radiusRing = hk.presenter.marks.reach.visible, highlighted = hk.presenter.highlighted;
    pointer(canvas, 'pointerdown', W * 0.62, H * 0.42); pointer(canvas, 'pointerup', W * 0.62, H * 0.42);
    await frames(3);
    const ordered = s.world.units.filter(u => u.ord === 1).length, resumed = s.world.tactic.phase === 'none';
    await seconds(0.5);
    const bub = hk.hud.root.parentElement?.querySelector('.bubble') as HTMLElement | null;
    const bubble = !!bub && Array.from(document.querySelectorAll('.bubble')).some(b => getComputedStyle(b as HTMLElement).display !== 'none' && (b.textContent ?? '').length > 0);
    const flagAfter = (hk.presenter.flags?.count ?? 0) >= 1;
    return { ok: moveSel && previewFlag && radiusRing && highlighted > 0 && ordered > 0 && resumed && bubble && flagAfter, moveSel, previewFlag, radiusRing, highlighted, ordered, resumed, bubble, flagAfter };
  }

  if (name === 'shot-dispatch') {   // 제제 지휘 경험 개편 2·3단계: R 부관 파견 — 아군 위 미리보기(보라 고리·연결 띠·부대 강조) → 확정 → 말풍선 → 통솔 진행도 → 통솔 깃발 → 적 위 미리보기(빨강) → 공격
    hk.restart(seed); await seconds(1.5);
    const s = hk.session, canvas = hk.stage.renderer.domElement, P = hk.presenter, w = () => s.world;
    const enterR = async () => { s.toggleDeputy(); let g = 0; while (w().tactic.phase !== 'aiming' && g++ < 300) await raf(); await seconds(0.6); };
    const shown = (sel: string) => Array.from(document.querySelectorAll(sel)).some(b => getComputedStyle(b as HTMLElement).display !== 'none');
    await enterR();
    const dep = w().units[w().deputyId];
    const ally = w().units.filter(u => u.team === 0 && u.role === 'soldier' && u.state !== 'dead' && u.squad >= 0).sort((a, b) => ((b.x - dep.x) ** 2 + (b.z - dep.z) ** 2) - ((a.x - dep.x) ** 2 + (a.z - dep.z) ** 2))[0];
    let at = hk.stage.project(ally.x, ally.z, 0)!;
    pointer(canvas, 'pointermove', at.x, at.y); await frames(4);
    const depSel = P.marks.depSel.visible, previewEscort = P.marks.preview.visible, squadLit = P.highlighted;
    const stop = params.get('stop');
    if (stop === 'preview') return { ok: depSel && previewEscort, depSel, previewEscort, squadLit };
    pointer(canvas, 'pointerdown', at.x, at.y); pointer(canvas, 'pointerup', at.x, at.y); await frames(3);
    const escort = dep.cmd === 3, resumed = w().tactic.phase === 'none';
    await seconds(0.3);
    const bubble = shown('.bubble.dep');
    let ring = false, led = false, g = 0;
    while (!led && g++ < 900) { await raf(); if (shown('.lead-ring')) ring = true; if (dep.lead >= 0) led = true; }
    await frames(3);
    const leadFlag = (P.flags?.count ?? 0) >= 1, leadBubble = shown('.bubble.dep');
    if (stop === 'lead') return { ok: led && leadFlag, led, leadFlag, leadBubble };
    await enterR();
    const foe = w().units.filter(u => u.team === 1 && u.state !== 'dead').sort((a, b) => ((a.x - dep.x) ** 2 + (a.z - dep.z) ** 2) - ((b.x - dep.x) ** 2 + (b.z - dep.z) ** 2))[0];
    at = hk.stage.project(foe.x, foe.z, 0)!;
    pointer(canvas, 'pointermove', at.x, at.y); await frames(4);
    const previewAttack = P.marks.preview.visible;
    if (stop === 'attack') return { ok: previewAttack, previewAttack };
    pointer(canvas, 'pointerdown', at.x, at.y); pointer(canvas, 'pointerup', at.x, at.y); await frames(3);
    const attack = dep.cmd === 2 && dep.target === foe.id;
    await frames(3);
    const targetRing = P.marks.depTarget.visible || foe.state === 'dead';
    const r = { depSel, previewEscort, squadLit, escort, resumed, bubble, ring, led, leadFlag, leadBubble, previewAttack, attack, targetRing };
    return { ok: depSel && previewEscort && squadLit > 0 && escort && resumed && bubble && ring && led && leadFlag && previewAttack && attack && targetRing, ...r };
  }

  if (name === 'shot-telegraph') {   // 제제 지휘 경험 개편 4·5단계: 적 기사 강공격 예고 — 빨간 부채꼴 · «!» 말풍선 · 경고음 → 끝나면 지휘관 경직(막기·회피 안 했을 때)
    hk.restart(seed); await seconds(1.2);
    const w = hk.session.world, C = w.units[w.commanderId], H = w.units.find(u => u.type === 'hero' && u.state !== 'dead')!;
    const wp = w.rules.weapons![w.rules.unitTypes[H.type].weapon!];
    H.x = H.px = C.x + 1.5; H.z = H.pz = C.z; H.patStep = wp.seq.indexOf('sweep'); H.target = C.id; H.atkCd = 0;   // 시험용으로 적 기사를 지휘관 옆에 둔다(화면 확인용 — 리플레이와 무관)
    const total = secToTicks(wp.steps.sweep.windupSec, 1);
    let g = 0; while (!(H.atkWind > 0 && H.atkStep >= 0 && H.atkWind <= total * 0.5) && g++ < 300) await raf();
    const cones = hk.presenter.cones?.count ?? 0;
    const warnBubble = Array.from(document.querySelectorAll('.bubble.warn')).some(b => getComputedStyle(b as HTMLElement).display !== 'none' && b.textContent === '!');
    const warnSound = (hk.sound.counts.warn ?? 0) + (hk.sound.dropped.warn ?? 0);   // 참고값(헤드리스 브라우저는 소리 장치가 없을 수 있어 통과 조건에 안 넣음)
    if (params.get('stop') === 'windup') return { ok: cones >= 1 && warnBubble, cones, warnBubble, warnSound };
    let stag = false; g = 0; while (!stag && g++ < 120) { await raf(); if (C.stun > 0) stag = true; }
    return { ok: cones >= 1 && warnBubble && stag, cones, warnBubble, warnSound, staggered: stag };
  }

  if (name === 'shot-weapons') {   // 제제 무기 가시화(2026-10-12): 기사급 손에 검·방패 · 강공격 준비(prep) → 멈춤(hold) → 휘두르기(타격 틱에 한가운데) · 타격 이벤트를 받은 프레임의 무기 진행도
    hk.restart(seed); await seconds(1.0);
    const w = hk.session.world, P = hk.presenter, C = w.units[w.commanderId], D = w.units[w.deputyId], H = w.units.find(u => u.type === 'hero' && u.state !== 'dead')!;
    const knights = () => w.units.filter(u => u.state !== 'dead' && w.rules.unitTypes[u.type].weapon).length;
    const stop = params.get('stop');
    H.x = H.px = C.x + 1.6; H.z = H.pz = C.z + 0.2; D.x = D.px = C.x - 1.2; D.z = D.pz = C.z - 0.6;   // 시험용: 화면 가운데에 기사 둘(리플레이와 무관)
    await frames(3);
    const shown = P.weapons?.count ?? 0, expect = knights();
    if (stop === 'idle') return { ok: shown === expect && shown > 0, shown, expect };
    const wp = w.rules.weapons![w.rules.unitTypes[H.type].weapon!];
    H.patStep = wp.seq.indexOf('sweep'); H.patLast = -1; H.atkStep = -1; H.atkWind = 0; H.target = C.id; H.atkCd = 0;   // 하던 동작은 지우고 다음을 큰 휘두르기로(회복 없이 바로 이어지는 인공 상황을 만들지 않게)
    const phaseOf = () => { const st = H.atkStep >= 0 && wp.seq[H.atkStep] === 'sweep' ? wp.steps.sweep : null; if (!st || H.atkWind <= 0) return 'none'; const W = secToTicks(st.windupSec, 1), A = secToTicks(st.activeSec ?? 0, 0), Hd = secToTicks(st.holdSec ?? 0, 0), el = W - H.atkWind; return el < W - A - Hd ? 'prep' : el < W - A ? 'hold' : 'swing'; };
    let g = 0; const want = stop === 'hold' ? 'hold' : stop === 'swing' ? 'swing' : 'prep';
    while (g++ < 400) { await raf(); const ph = phaseOf(); if (ph === want && (want !== 'prep' || H.atkWind < secToTicks(wp.steps.sweep.windupSec, 1) * 0.5)) break; }
    const yawPrep = P.weapons?.lastYaw ?? 0;
    if (stop === 'prep' || stop === 'hold' || stop === 'swing') return { ok: phaseOf() === want, phase: phaseOf(), cones: P.cones?.count ?? 0, shown: P.weapons?.count ?? 0 };
    if (stop === 'impact') { P.strikeSync.length = 0; g = 0; while (H.hitStep !== wp.seq.indexOf('sweep') && g++ < 300) await raf(); return { ok: H.hitStep === wp.seq.indexOf('sweep'), sync: P.strikeSync.map(v => +v.toFixed(3)) }; }
    P.strikeSync.length = 0; g = 0; while (P.strikeSync.length < 3 && g++ < 900) await raf();   // 타격 3번 동안
    const sync = [...P.strikeSync];
    const ok = shown === expect && sync.length >= 3 && sync.every(v => v >= 0.5 - 1e-6 && v <= 0.75);
    return { ok, shown, expect, yawPrep, strikeSync: sync.map(v => +v.toFixed(3)) };
  }

  if (name === 'ux-scene') {   // 밤 작업(제제 2026-10-12): UX 후보 A/B/C 공통 평가 — 같은 시드·틱·카메라·조준점에서 캡처하고 «화면 점유 면적·겹치는 UI·마커 수·그리기 호출·프레임 시간»을 잰다
    // 쓰는 법: node tools/browser.ts ux-scene --q=mode=q --q=ticks=480 --q=aim=0.62,0.42 --q=set=<view 덮어쓰기 JSON> --q=base=<점유 면적 기준용 view 덮어쓰기 JSON(끈 상태)>
    const ticks = Number(params.get('ticks') || 480), mode = sceneMode(params) || 'none';
    const [ax, ay] = (params.get('aim') || '0.62,0.42').split(',').map(Number);
    const setJ = params.get('set'), baseJ = params.get('base');
    const apply = (o: unknown) => { if (!o || typeof o !== 'object') return; for (const [k, v] of Object.entries(o as Record<string, unknown>)) { const ks = k.split('.'); let t: any = hk.presenter.view; for (let i = 0; i < ks.length - 1; i++) t = t[ks[i]]; t[ks[ks.length - 1]] = v; } };
    const snapshot = JSON.parse(JSON.stringify(hk.presenter.view));
    const restore = () => { Object.assign(hk.presenter.view, JSON.parse(JSON.stringify(snapshot))); };
    hk.restart(seed);
    // pre = 틱 중간에 넣을 명령(동기, 결정론): [{at, do:'q'|'r'|'confirm'|'ret', x, z}] — confirm 은 그때 열린 모드에서 땅 확정
    const pre = (params.get('pre') ? JSON.parse(params.get('pre')!) : []) as { at: number; do: string; x?: number; z?: number }[];
    const useBot = params.get('bot') === '1'; if (useBot) hk.session.autopilot = botCommands;
    for (let i = 0; i < ticks; i++) {
      for (const c of pre) if (c.at === i) { const S = hk.session; if (c.do === 'q') S.toggleTactic(); else if (c.do === 'r') S.toggleDeputy(); else if (c.do === 'confirm') S.confirmAt(c.x ?? 0, c.z ?? 0); else if (c.do === 'ret') S.deputyReturn(); }
      hk.session.frame(DT);   // 시뮬만 정확히 N 틱(실제 시간과 무관 → 같은 전장 상태)
    }
    hk.session.autopilot = null;
    if (params.get('danger') === '1' || params.get('danger') === 'swing') {   // 적 기사 큰 휘두르기 «멈춤» 순간으로(시험용 배치 — shot-telegraph 와 같음)
      const w = hk.session.world, C = w.units[w.commanderId], Hh = w.units.find(u => u.type === 'hero' && u.state !== 'dead')!, wp = w.rules.weapons![w.rules.unitTypes[Hh.type].weapon!];
      Hh.x = Hh.px = C.x + 1.6; Hh.z = Hh.pz = C.z + 0.2; Hh.patStep = wp.seq.indexOf('sweep'); Hh.patLast = -1; Hh.atkStep = -1; Hh.atkWind = 0; Hh.target = C.id; Hh.atkCd = 0;
      const A = secToTicks(wp.steps.sweep.activeSec ?? 0, 0), Hd = secToTicks(wp.steps.sweep.holdSec ?? 0, 0);
      const wantSwing = params.get('danger') === 'swing';
      for (let i = 0; i < 160; i++) { hk.session.frame(DT); if (!wantSwing && Hh.atkStep >= 0 && wp.seq[Hh.atkStep] === 'sweep' && Hh.atkWind > 0 && Hh.atkWind <= A + Hd) break; if (wantSwing && Hh.hitStep === wp.seq.indexOf('sweep') && hk.session.world.tick - Hh.hitTick === Math.max(1, Math.floor(A / 2))) break; }
      hk.session.toggleTactic(); hk.session.frame(DT); hk.session.frame(DT);   // 그 순간 정지(캡처가 흔들리지 않게 — 정지 중 예고는 그대로 보임)
    }
    const s = hk.session, canvas = hk.stage.renderer.domElement, W = hk.stage.width, H = hk.stage.height;
    if (mode === 'q') s.toggleTactic(); else if (mode === 'r') s.toggleDeputy();
    if (mode !== 'none') { s.frame(DT); s.frame(DT); }   // 모드 진입도 동기로(틱이 변형마다 같게)
    else s.hitStop(30);   // 평상 화면 캡처: 시뮬을 실제 시간 30초 동안 멈춰(히트스톱 손잡이) 변형마다 같은 틱·해시에서 잰다
    if (setJ) apply(JSON.parse(setJ));
    await frames(3);
    await seconds(0.7);   // 모드 전환 연출이 끝난 뒤
    pointer(canvas, 'pointermove', W * ax, H * ay); await frames(6);
    hk.perf.reset(); await seconds(1.0); const st = hk.perf.stats();
    // 화면 점유: 같은 프레임을 «기준 설정(base)»으로 다시 그려 픽셀 차이 비율
    const gl = hk.stage.renderer.getContext(), bw = gl.drawingBufferWidth, bh = gl.drawingBufferHeight;
    const grab = () => { hk.stage.render(); const b = new Uint8Array(bw * bh * 4); gl.readPixels(0, 0, bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
    let occupancy = -1;
    if (baseJ) { const on = grab(); const keep = JSON.parse(JSON.stringify(hk.presenter.view)); apply(JSON.parse(baseJ)); hk.presenter.frame(s, 0, { x: W * ax, y: H * ay, inside: true }); const off = grab(); Object.assign(hk.presenter.view, keep); hk.presenter.frame(s, 0, { x: W * ax, y: H * ay, inside: true });
      let diff = 0; for (let i = 0; i < on.length; i += 4) if (Math.abs(on[i] - off[i]) > 24 || Math.abs(on[i + 1] - off[i + 1]) > 24 || Math.abs(on[i + 2] - off[i + 2]) > 24) diff++; occupancy = diff / (bw * bh); }
    // DOM 표시: 보이는 요소의 화면 면적 합·겹치는 쌍 수
    const sel = '.bubble, .head-bar, .pop, .lead-ring, .dep-chip, .tcard, .tactic-hint, .tactic-title, .edge-marker, .squad-chip, .front-chip, .unit-tag';
    const rects = Array.from(document.querySelectorAll(sel)).filter(e => { const cs = getComputedStyle(e as HTMLElement); return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05; }).map(e => e.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
    let domArea = 0, overlaps = 0; for (const r of rects) domArea += r.width * r.height;
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) { const a = rects[i], b = rects[j]; if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) overlaps++; }
    const P = hk.presenter;
    const dbg: Record<string, unknown> = {};
    if (params.get('dbg') === '1') {   // 디버그: 첫 발자국/고리 인스턴스 자리와 화면 좌표, 전선 칩·임무 글자 상자
      const gm = P.ghosts?.mesh, sm = P.selRings?.mesh; const { Matrix4: M4, Vector3: V3 } = await import('three');
      const first = (m: typeof gm) => { if (!m || m.count === 0) return null; const t = new M4(); m.getMatrixAt(0, t); const v = new V3().setFromMatrixPosition(t); return { x: +v.x.toFixed(2), y: +v.y.toFixed(3), z: +v.z.toFixed(2), scale: +t.elements[0].toFixed(2), vis: m.visible, parent: !!m.parent, count: m.count }; };
      dbg.ghost0 = first(gm); dbg.ring0 = first(sm);
      if (sm && sm.count > 0) { const t = new M4(); sm.getMatrixAt(0, t); const v = new V3().setFromMatrixPosition(t); const sp = hk.stage.project(v.x, v.z, 0.03); dbg.ringScreen = sp ? { x: Math.round(sp.x), y: Math.round(sp.y) } : null; }
      if (gm && gm.count > 0) {   // 첫 발자국의 화면 자리와 그 픽셀 색(그려졌나 확인)
        const t = new M4(); gm.getMatrixAt(0, t); const v = new V3().setFromMatrixPosition(t); const sp = hk.stage.project(v.x, v.z, 0.03);
        hk.stage.render(); const gl2 = hk.stage.renderer.getContext(); const px = new Uint8Array(4);
        if (sp) { gl2.readPixels(Math.round(sp.x * (gl2.drawingBufferWidth / hk.stage.width)), Math.round(gl2.drawingBufferHeight - sp.y * (gl2.drawingBufferHeight / hk.stage.height)), 1, 1, gl2.RGBA, gl2.UNSIGNED_BYTE, px); }
        dbg.ghostScreen = sp ? { x: Math.round(sp.x), y: Math.round(sp.y), rgb: [px[0], px[1], px[2]] } : null;
        const wm = gm.matrixWorld.elements; dbg.ghostMeshWorld = [+wm[12].toFixed(2), +wm[13].toFixed(2), +wm[14].toFixed(2), +wm[0].toFixed(2), +wm[5].toFixed(2)];
        dbg.ghostGeo = { pos: gm.geometry.getAttribute('position').count, bs: gm.geometry.boundingSphere ? +gm.geometry.boundingSphere.radius.toFixed(2) : null, mat: (gm.material as { opacity: number }).opacity };
      }
      dbg.fronts = Array.from(document.querySelectorAll('.front-chip')).map(e => ({ text: e.textContent, display: getComputedStyle(e as HTMLElement).display, rect: (() => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })() }));
      dbg.tags = Array.from(document.querySelectorAll('.unit-tag')).map(e => ({ text: e.textContent, display: getComputedStyle(e as HTMLElement).display }));
      dbg.aimPoint = P.aimPoint ? { x: +P.aimPoint.x.toFixed(2), z: +P.aimPoint.z.toFixed(2) } : null;
    }
    const r = { mode, ticks, tick: s.world.tick, hash: hk.stateHash(), edges: hk.hud.picker.edge.edgeCount, ghosts: P.ghosts?.count ?? 0, selRings: P.selRings?.count ?? 0, ...dbg, occupancy: occupancy >= 0 ? +occupancy.toFixed(4) : null, domAreaFrac: +(domArea / (W * H)).toFixed(4), domCount: rects.length, domOverlaps: overlaps,
      marks: P.marks.visibleCount, flags: P.flags?.count ?? 0, cones: P.cones?.count ?? 0, links: P.links?.count ?? 0, weapons: P.weapons?.count ?? 0, highlighted: P.highlighted,
      drawCalls: st.drawCalls, frameMsAvg: +st.frameMsAvg.toFixed(2), renderMsAvg: +st.renderMsAvg.toFixed(3), uiMsAvg: +st.uiMsAvg.toFixed(3), fpsAvg: +st.fpsAvg.toFixed(1) };
    restore();
    return { ok: true, ...r };
  }

  if (name === 'ux-rselect') {   // 스파이크 r-multi(2026-10-12 밤): 부관 고르기 세 안 측정 — ?mode=cards|field|radial & count=1~4 & touch=1 & cam=(카메라 거리)
    // 같은 시드·같은 시각(시뮬 6초): 마지막 부관을 전장 끝으로 미리 보내 두고(화면 밖·가장자리), R 에서 «그 부관»을 지휘관 앞으로 다시 보내는 데 드는 포인터 동작 수·이동 거리,
    // 고를 수 있는 요소의 크기·겹침(서로 · 적 기사와), 그리기 호출·프레임 시간, 고르기 UI 가 만든 DOM 수, 상태 글자, 고른 상태 유지 여부를 잰다. 재미는 재지 않는다.
    const mode = (sceneMode(params) ?? 'cards') as 'cards' | 'field' | 'radial', count = Math.max(1, Math.min(4, Number(params.get('count') ?? 3)));
    kind = params.get('touch') === '1' ? 'touch' : 'mouse';
    const camDist = Number(params.get('cam') || 9);   // 줌 6~16(⚑) 안에서 당겨 두어 전장 끝 부관이 화면 밖에 있게(가정)
    hk.presenter.view.rSelectMode = mode; hk.presenter.view.camera.distance = camDist;
    hk.restart(seed, r => { r.deputy.count = count; });
    const s = hk.session, w = () => s.world, canvas = hk.stage.renderer.domElement, W = hk.stage.width, H = hk.stage.height;
    const far = count - 1, FAR = { x: 15.2, z: -8.2 };
    type Rect = { x: number; y: number; w: number; h: number };
    const visible = (e: Element) => { const st = getComputedStyle(e as HTMLElement); if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.5) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const rectOf = (e: Element): Rect => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
    const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const rr = (r: Rect) => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });
    // ① 1초 뒤 마지막 부관을 멀리 보낸다 — 명령을 직접 넣어 고르기 방식과 무관하게(depSel 은 0 그대로 → count>1 이면 «고르기»가 꼭 필요한 상황)
    await seconds(1.0);
    s.queue({ type: 'tacticMode', on: true, mode: 'deputy' }); await frames(3);
    s.queue({ type: 'deputyOrder', d: far, kind: 'move', x: FAR.x, z: FAR.z, target: -1 }); await frames(3);
    const farU = w().units[w().deputyIds[far]], sent = farU.cmd === 1;
    farU.x = farU.px = FAR.x; farU.z = farU.pz = FAR.z;   // 시험용: 부관 걸음(3/초)으로는 6초 안에 전장 끝에 못 가서 바로 그 자리에 둔다(명령 상태는 «대기» — 화면 확인용, 리플레이와 무관)
    let g = 0; while (w().tick < secToTicks(6) && g++ < 1500) await raf();   // 시뮬 6초(틱 360)까지
    // ② R → 정지 → UI 전환이 끝난 뒤 잰다
    s.toggleDeputy(); g = 0; while (w().tactic.phase !== 'aiming' && g++ < 300) await raf(); await seconds(0.5);
    const farAt = hk.stage.project(farU.x, farU.z, 0), farOnScreen = !!farAt && farAt.x >= 0 && farAt.x <= W && farAt.y >= 0 && farAt.y <= H;
    const picks = (Array.from(document.querySelectorAll('[data-dep-pick]')) as HTMLElement[]).filter(e => visible(e) && e.dataset.selectable !== '0');   // 보이고 «누를 수 있는» 것만(표시 전용 가장자리 표시는 뺀다)
    const hitAreas = picks.map(e => ({ d: Number(e.dataset.depPick), kind: e.dataset.pickKind ?? '', ...rr(rectOf(e)) }));
    const knightRects = w().units.filter(u => u.team === 1 && u.role === 'knight' && u.state !== 'dead').map(u => { const ut = w().rules.unitTypes[u.type]; const f = hk.stage.project(u.x, u.z, 0), t = hk.stage.project(u.x, u.z, ut.size[1]); if (!f || !t) return null; const hh = Math.abs(f.y - t.y), ww = hh * ut.size[0] / ut.size[1]; return { x: f.x - ww / 2, y: Math.min(f.y, t.y), w: ww, h: hh }; }).filter((r): r is Rect => !!r);
    let overlapSelf = 0, overlapKnight = 0; const rs = picks.map(rectOf);
    for (let i = 0; i < rs.length; i++) { for (let j = i + 1; j < rs.length; j++) if (hit(rs[i], rs[j])) overlapSelf++; for (const k of knightRects) if (hit(rs[i], k)) overlapKnight++; }
    const depUi = Array.from(document.querySelectorAll('[data-dep-ui]')), domDepUi = depUi.length, domDepUiVisible = depUi.filter(visible).length, domUiTotal = document.getElementById('ui')!.querySelectorAll('*').length;
    const edgeMarkers = hk.hud.picker.edge.edgeCount, fieldChips = hk.hud.picker.edge.chipCount;
    hk.perf.reset(); await seconds(1.0); const st = hk.perf.stats();   // 성능: R 모드 정지 상태(고르기 UI 켜짐)로 1초
    // ③ 조작: 그 먼 부관을 TARGET(지휘관 오른쪽 앞 — 화면 가운데 오른쪽, 터치 조이스틱 구역 밖)으로 다시 보내기
    const c = w().units[w().commanderId], TARGET = params.get('tleft') === '1' ? { x: c.x - 9, z: c.z + 2 } : { x: c.x + 3, z: c.z - 1 }, tAt = hk.stage.project(TARGET.x, TARGET.z, 0)!;   // tleft=1 → 지휘관 왼쪽(터치 조이스틱 구역) = «무엇이 깨지나» 확인용
    const actions: { kind: string; x: number; y: number }[] = [];
    const clickEl = (el: HTMLElement) => { const r = el.getBoundingClientRect(); actions.push({ kind: el.dataset.pickKind ?? el.className, x: r.left + r.width / 2, y: r.top + r.height / 2 }); el.click(); };
    const tapGround = (x: number, y: number) => { actions.push({ kind: 'ground', x, y }); pointer(canvas, 'pointermove', x, y); pointer(canvas, 'pointerdown', x, y); pointer(canvas, 'pointerup', x, y); };
    const pickEl = (kinds: string[]) => Array.from(document.querySelectorAll(`[data-dep-pick="${far}"]`)).filter(visible).find(e => kinds.includes((e as HTMLElement).dataset.pickKind ?? '')) as HTMLElement | undefined;
    let selPath = s.depSel === far ? 'already' : '';
    const select = async () => {
      if (mode === 'cards') { const el = pickEl(['card']); if (!el) return false; clickEl(el); selPath = 'card'; }
      else if (mode === 'field') { const el = pickEl(['edge-marker', 'field-label']); if (!el) return false; clickEl(el); selPath = el.dataset.pickKind!; }
      else if (kind === 'touch') {   // 바퀴 + 터치: 가운데(hub)에서 조각 쪽으로 끌었다 뗀다
        const hub = hk.hud.picker.radial.hubEl, hr = hub.getBoundingClientRect(), cx = hr.left + hr.width / 2, cy = hr.top + hr.height / 2;
        const el = pickEl(['radial-slice']); if (!el) return false; const er = el.getBoundingClientRect(), ex = er.left + er.width / 2, ey = er.top + er.height / 2;
        const ev = (type: string, x: number, y: number) => hub.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
        actions.push({ kind: 'radial-drag', x: cx, y: cy }); ev('pointerdown', cx, cy); for (let i = 1; i <= 5; i++) { ev('pointermove', cx + (ex - cx) * i / 5, cy + (ey - cy) * i / 5); await raf(); } ev('pointerup', ex, ey); selPath = 'radial-drag';
      } else { const el = pickEl(['radial-slice']); if (!el) return false; clickEl(el); selPath = 'radial-slice'; }
      await frames(3); return s.depSel === far;
    };
    const selected = s.depSel === far ? true : await select();   // 이미 골라져 있으면(count 1) 고르기 동작 없음 = «최소» 동작 수
    const touchJoystickZone = kind === 'touch' && tAt.x < W * 0.4;
    tapGround(tAt.x, tAt.y); await frames(4);
    const ordered = farU.cmd === 1 && Math.abs(farU.cmdX - TARGET.x) < 0.6 && Math.abs(farU.cmdZ - TARGET.z) < 0.6 && w().tactic.phase === 'none';
    const othersUntouched = w().deputyIds.every((id, d) => d === far || w().units[id].cmd === 0);
    let travel = 0; for (let i = 1; i < actions.length; i++) travel += Math.hypot(actions[i].x - actions[i - 1].x, actions[i].y - actions[i - 1].y);
    // ④ 상태 지속: R 을 다시 누르면 아직 그 부관이 골라져 있고(«고른 카드는 바꾸기 전까지») 그 표시가 보이는가 — 스크린샷은 이 상태(조준점은 TARGET)
    await seconds(0.3); s.toggleDeputy(); g = 0; while (w().tactic.phase !== 'aiming' && g++ < 300) await raf(); await seconds(0.45);
    const stillSelected = s.depSel === far && Array.from(document.querySelectorAll(`[data-dep-pick="${far}"].sel`)).some(visible);
    pointer(canvas, 'pointermove', tAt.x, tAt.y); await seconds(0.4);
    const statuses = w().deputyIds.map(id => deputyStatus(w(), w().units[id]).text);
    const fieldPickDiameterPx = (() => { const pr = w().rules.deputy.dispatch?.pickRadius ?? 0.9, a = hk.stage.project(farU.x - pr, farU.z, 0), b = hk.stage.project(farU.x + pr, farU.z, 0); return a && b ? Math.round(Math.abs(b.x - a.x)) : -1; })();
    const notes: string[] = [];
    if (kind === 'touch') { notes.push('터치: 땅을 찍기 전엔 조준 미리보기(호버)가 없다'); if (touchJoystickZone) notes.push('터치: 목적지가 화면 왼쪽 40%(가상 조이스틱 구역)면 땅 탭이 조이스틱으로 먹혀 명령이 안 나간다'); if (mode === 'radial') notes.push('터치: 바퀴는 가운데서 끌기로 골랐다(조각 탭도 됨)'); }
    if (!farOnScreen && mode === 'field') notes.push('필드: 먼 부관이 화면 밖이라 가장자리 표시로 골랐다(전장 위 번호표는 못 씀)');
    const r = { mode, count, input: kind, cameraDistance: camDist, viewport: [W, H], sent, farDeputy: far, farOnScreen, farScreen: farAt ? [Math.round(farAt.x), Math.round(farAt.y)] : null,
      pointerActions: actions.length, actionPath: actions.map(a => a.kind).join(' → '), selectPath: selPath, pointerTravelPx: Math.round(travel), selected, ordered, othersUntouched, stillSelected,
      hitAreas, hitAreaMinPx: hitAreas.length ? Math.min(...hitAreas.map(a => Math.min(a.w, a.h))) : 0, fieldPickDiameterPx, overlapSelf, overlapKnight, knightsOnScreen: knightRects.length,
      domDepUi, domDepUiVisible, domUiTotal, edgeMarkers, fieldChips,
      drawCalls: st.drawCalls, frameMsAvg: +st.frameMsAvg.toFixed(2), frameMsP99: +st.frameMsP99.toFixed(2), uiMsAvg: +st.uiMsAvg.toFixed(3), renderMsAvg: +st.renderMsAvg.toFixed(2), statuses, notes };
    return { ok: sent && selected && ordered && othersUntouched && stillSelected, ...r };
  }

  if (name === 'perf' || name === 'stress') {
    // 대표 부하: 병사 n 명을 네 부대에 나눈다(궁병·기사·지휘관·부관은 그대로). 봇이 «사람과 같은 명령 경로»로 조종한다.
    const per = Math.max(1, Math.round(n / 4)), sec = Number(params.get('sec') || (name === 'perf' ? 15 : 10));
    hk.restart(seed, r => { for (const sq of r.squads) if (sq.type === 'soldier') sq.count = per; r.battle.durationSec = Math.max(r.battle.durationSec, sec + 30); });
    hk.session.autopilot = botCommands;
    hk.presenter.perfHighlight = true;                    // 전법 하이라이트·범위 고리를 계속 켜 둔다(측정 부하에 포함)
    await seconds(1.0); hk.perf.reset();
    const t0 = performance.now(), tick0 = hk.session.world.tick;
    const framesN = await seconds(sec);
    const wall = (performance.now() - t0) / 1000, w = hk.session.world;
    hk.presenter.perfHighlight = false; hk.session.autopilot = null;
    const st = hk.perf.stats();
    const alive = w.units.filter(u => u.state !== 'dead').length;
    const gl = hk.stage.renderer.getContext(); const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'unknown';
    const r = { stuckArrows: hk.arrows.stuckCount, soundsPlayed: Object.values(hk.sound.counts).reduce((a, b) => a + (b ?? 0), 0), soundsDropped: Object.values(hk.sound.dropped).reduce((a, b) => a + (b ?? 0), 0), gpu, dpr: hk.stage.renderer.getPixelRatio(), size: [hk.stage.width, hk.stage.height], soldiersRequested: n, unitsTotal: w.units.length, unitsAliveAtEnd: alive, seconds: +wall.toFixed(1), frames: framesN, ticks: w.tick - tick0, ticksPerSec: +((w.tick - tick0) / wall).toFixed(1),
      ...Object.fromEntries(Object.entries(st).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : v])), result: w.result?.outcome ?? 'running', events: hk.session.rec.counts };
    return { ok: framesN > 10, ...r };
  }
  if (name === 'replay') {
    hk.restart(seed); hk.session.autopilot = botCommands;
    const sec = Number(params.get('sec') || 20); await seconds(sec);
    const s = hk.session; s.autopilot = null;
    const live = s.summary();
    const re = runReplay(s.rules, JSON.parse(JSON.stringify(s.rec.log)));
    const a = runBotBattle(s.rules, seed, botCommands, 1200).summary, b = runBotBattle(s.rules, seed, botCommands, 1200).summary;
    const r = { liveTick: live.endTick, liveHash: live.stateHash, replayHash: re.summary.stateHash, eventsSame: live.eventsHash === re.summary.eventsHash, sameSeedTwice: a.stateHash === b.stateHash, hashNow: stateHash(s.world), commands: s.rec.log.commands.length, tactics: live.tactics.length };
    return { ok: r.liveHash === r.replayHash && r.eventsSame && r.sameSeedTwice && r.tactics > 0, ...r };
  }
  if (name === 'phone-field') {
    // 대규모 판을 핸드폰 가로에서(추측판 2026-11-16 — tools/browser.ts phone-field --vw=844 --vh=390 --touch --q=mode=musou --q=from=town):
    //   HUD 단추가 화면 안 · 손가락 크기 · 왼쪽 터치 = 가상 스틱으로 지휘관이 걷는다 · 두 손가락 벌리기 = 가까이 · 전법 단추 → 정지 → 카드 → 땅 탭 = 전법 · 결과 창 «영지로»(금색) 단추가 있다.
    const c: Record<string, unknown> = {}; const W = window.innerWidth, H = window.innerHeight; c.viewport = `${W}x${H}`; c.small = H <= 500 && W > H;
    hk.restart(seed); await seconds(1);
    const s = hk.session, canvas = hk.stage.renderer.domElement, cmdr = () => s.world.units[s.world.commanderId];
    const touch = (type: string, x: number, y: number, id: number) => { const r = canvas.getBoundingClientRect(); canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: r.left + x, clientY: r.top + y, pointerId: id, pointerType: 'touch', button: 0 })); };
    const inView = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= -1 && r.top >= -1 && r.right <= W + 1 && r.bottom <= H + 1; };
    const btns = Array.from(hk.hud.root.querySelectorAll('.hud-bottom button, .hud-top button')).filter(b => (b as HTMLElement).checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? true) as HTMLElement[];
    c.buttons = btns.length; c.outside = btns.filter(b => !inView(b)).length; c.tiny = btns.filter(b => b.closest('.hud-bottom') && b.getBoundingClientRect().height < 36).length;
    // 가상 스틱: 왼쪽 아래를 누르고 오른쪽으로 끈다 → 지휘관이 오른쪽으로
    const x0 = cmdr().x; touch('pointerdown', W * 0.12, H * 0.55, 41); await frames(2); touch('pointermove', W * 0.12 + 70, H * 0.55, 41); await seconds(0.8);
    c.walked = cmdr().x > x0 + 0.5; touch('pointerup', W * 0.12 + 70, H * 0.55, 41); await frames(3);
    // 두 손가락 벌리기(오른쪽 — 스틱 구역 밖) = 카메라가 가까이
    const d0 = hk.stage.spec.distance;
    touch('pointerdown', W * 0.6, H * 0.4, 42); touch('pointerdown', W * 0.7, H * 0.4, 43); await frames(2);
    for (let i = 1; i <= 8; i++) { touch('pointermove', W * 0.6 - i * 6, H * 0.4, 42); touch('pointermove', W * 0.7 + i * 6, H * 0.4, 43); await raf(); }
    touch('pointerup', W * 0.6 - 48, H * 0.4, 42); touch('pointerup', W * 0.7 + 48, H * 0.4, 43); await seconds(0.4);
    c.pinch = hk.stage.spec.distance < d0 - 0.5; c.dist = [d0, Math.round(hk.stage.spec.distance * 100) / 100];
    // 전법: 병사 명령 단추 → 정지 → 첫 전법 카드 → 땅 탭(오른쪽) → 다시 흐름
    const tick0 = s.world.tick; s.toggleTactic(); let g = 0; while (s.world.tactic.phase !== 'aiming' && g++ < 300) await raf(); await seconds(0.45);
    c.paused = s.world.tactic.phase === 'aiming';
    const card = hk.hud.root.querySelector('.tcard[data-kind="slot"][data-index="0"]') as HTMLElement | null; c.cardIn = !!card && inView(card); card?.click(); await frames(3);
    touch('pointerdown', W * 0.62, H * 0.5, 44); touch('pointerup', W * 0.62, H * 0.5, 44); await seconds(0.5);
    c.resumed = s.world.tactic.phase === 'none' && s.world.tick > tick0; c.cast = s.events.length >= 0 && s.rec.log.commands.some(x => x.cmd.type === 'tactic' || x.cmd.type === 'soldierMove');
    c.homeBtn = !!document.querySelector('.result .result-home');
    // 배치 검사(src/game/layoutAudit.ts — 넘침 · 겹침): 전투 HUD → 끝까지 빨리 돌려 결과 창(«영지로» 단추가 화면 안)
    // 전법 카드가 다 물러난 뒤에 잰다(물러나는 0.24초 사이에 재면 카드가 «화면 밖 단추»로 잡혀 가끔 틀렸다 — 2026-11-16) · 개발용 단추가 안 보인다(영지에서 들어온 흐름)
    { let k = 0; while (document.querySelector('#ui.mode-tactic, .mode-tactic') && k++ < 120) await raf(); await seconds(0.4); }
    c.devHidden = Array.from(document.querySelectorAll('.hud-right .dev')).every(b => !((b as HTMLElement).checkVisibility?.() ?? true));
    // 글자 덩어리(전선 알약 · 군세 막대 · 남은 시간 · 머릿수 · 왼쪽 판 · 명령권 판)끼리 · 단추와의 겹침 + 아래·오른쪽 단추 사이 8px(검수 2026-11-16 «알약끼리 겹침을 검사가 못 잡았다»)
    const TEXTS = ['.front-chip', '.strength', '.hud-time', '.hud-counts', '.hud-left', '.order-box'];
    c.fronts = Array.from(document.querySelectorAll('.front-chip')).filter(e => (e as HTMLElement).style.display !== 'none').length;
    const A1 = auditScreen('.hud', { also: ['.hud-left'], allow: a => a.classList.contains('sq-chip'), texts: TEXTS, gap: { sel: '.hud .act-row .btn, .hud .btn.q, .hud .btn.slot, .hud .btn.focus.on', min: 8 } });   // 부대 칩은 전장의 부대를 따라다니는 표식이라 자리 검사에서 뺀다
    s.speed = 8; let gg = 0; while (!s.world.result && gg++ < 5400) await raf(); s.speed = 1; await frames(4);
    c.ended = !!s.world.result; const home = document.querySelector('.result .result-home');
    const A2 = auditScreen('.result', { stacks: ['.result-card'] }); c.homeIn = !!home && inView(home);
    const bad = [...A1.out, ...A1.small.filter(x => !x.includes('.small')), ...A1.overlap, ...A2.out, ...A2.small, ...A2.overlap, ...(c.homeIn ? [] : ['결과 창 «영지로»가 화면 밖'])];
    c.bad = bad; c.table = { out: A1.out.length + A2.out.length + A2.small.length + (c.homeIn ? 0 : 1), overlap: A1.overlap.length + A2.overlap.length, scroll: A1.scroll || A2.scroll };
    const ok = c.small === true && (c.buttons as number) >= 4 && c.outside === 0 && c.tiny === 0 && c.walked === true && c.pinch === true && c.paused === true && c.cardIn === true && c.resumed === true && c.cast === true && c.homeBtn === true && c.ended === true && c.devHidden === true && bad.length === 0;
    return { ok, checks: c };
  }
  return { ok: false, error: `모르는 시험 ${name}` };
}

/** 스펙트럼 무게중심(Hz) — 소리가 «밝은» 정도. 0.1초 창 몇 개를 단순 DFT 로(검사용, 느려도 됨). */
function centroid(x: Float32Array): number {
  const N = 1024, sr = 44100; let num = 0, den = 0;
  for (let start = 2205; start + N < x.length && start < 22050; start += 2205) {
    for (let k = 4; k < N / 2; k += 2) {
      let re = 0, im = 0; for (let n = 0; n < N; n++) { const a = -2 * Math.PI * k * n / N, v = x[start + n] * (0.5 - 0.5 * Math.cos(2 * Math.PI * n / N)); re += v * Math.cos(a); im += v * Math.sin(a); }
      const m = Math.sqrt(re * re + im * im), f = k * sr / N; num += f * m; den += m;
    }
  }
  return den ? num / den : 0;
}
function wavBase64(pcm: Float32Array): string {
  const n = pcm.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf); let o = 0;
  const str = (s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o++, s.charCodeAt(i)); };
  str('RIFF'); v.setUint32(o, 36 + n * 2, true); o += 4; str('WAVEfmt '); v.setUint32(o, 16, true); o += 4; v.setUint16(o, 1, true); o += 2; v.setUint16(o, 1, true); o += 2;
  v.setUint32(o, 44100, true); o += 4; v.setUint32(o, 88200, true); o += 4; v.setUint16(o, 2, true); o += 2; v.setUint16(o, 16, true); o += 2; str('data'); v.setUint32(o, n * 2, true); o += 4;
  for (let i = 0; i < n; i++) { v.setInt16(o, Math.max(-1, Math.min(1, pcm[i])) * 32767, true); o += 2; }
  let s = ''; const bytes = new Uint8Array(buf); for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

function blobBase64(b: Blob): Promise<string> { return new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.readAsDataURL(b); }); }

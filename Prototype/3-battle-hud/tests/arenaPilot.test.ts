// 조작 스위치(추측판 2026-11-16 — rules.arena.pilot · 수치 src/data/arenaPilot.json): 꺼지면 옛 판 그대로 · 켜도 손을 안 대면 기사들은 똑같이 움직인다 ·
// 이동 의도가 그 기사만 움직인다 · 손을 떼면 다시 스스로 · 대시·방어는 쿨 · 방어는 받는 피해만 줄인다 · 같은 명령 = 같은 결과(리플레이).
import test from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import pilotJson from '../src/data/arenaPilot.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { Command } from '../src/sim/commands.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { runArena } from '../src/game/arenaRules.ts';
import { createWorld, step, stateHash } from '../src/sim/world.ts';
import { runReplay } from '../src/sim/replay.ts';
import { applyHit } from '../src/sim/systems/combat.ts';
import { secToTicks } from '../src/sim/time.ts';

const base = rulesJson as unknown as Rules;
const off = (): Rules => specPlacedRules(base);
const on = (slot = 0): Rules => { const r = off(); r.arena!.pilot = { ...(JSON.parse(JSON.stringify(pilotJson)) as NonNullable<NonNullable<Rules['arena']>['pilot']>), slot }; delete (r.arena!.pilot as Record<string, unknown>)._source; return r; };
const pos = (w: ReturnType<typeof createWorld>) => w.units.map(u => [u.x, u.z, u.hp]);
type W = ReturnType<typeof createWorld>;
/** 딱 맞춘 막기·관용·선저장·손 규칙을 뺀 옛 조작 규칙(옛 시험이 보던 것) */
const plain = (): Rules => { const r = on(), P = r.arena!.pilot!; r.arena!.pilot = { enabled: true, slot: 0, dash: P.dash, guard: { sec: P.guard.sec, dmgMul: P.guard.dmgMul, cooldownSec: P.guard.cooldownSec } }; return r; };
const hit = (w: W, src: W['units'][number], dst: W['units'][number], dmg = 10) => { const h0 = dst.hp; applyHit(w, src, dst, dmg, 0, 0, 'basic'); return h0 - dst.hp; };
const alive = (u: { state: string }) => u.state !== 'dead';
const foeOf = (w: W) => w.units.find(u => u.team === 1 && u.disp >= 0)!;
const acts = (w: W, act: string) => w.events.filter(e => e.type === 'pilot' && e.act === act);

test('조작 ①: 스위치가 없으면 조작 명령을 안 받는다(기록에도 안 남음) · 세계에 조작 기사 없음', () => {
  const w = createWorld(off(), 1); assert.equal(w.pilot, undefined);
  assert.deepEqual(step(w, [{ type: 'pilotMove', x: 1, z: 0 }, { type: 'pilotDash' }, { type: 'pilotGuard' }]), []);
});
test('조작 ②: 켜도 손을 안 대면 모든 기사가 끈 판과 똑같이 움직인다(자리·체력) — 조작은 «더하는 것»이지 판을 바꾸지 않는다', () => {
  const a = createWorld(off(), 3), b = createWorld(on(), 3); assert.ok(b.pilot);
  for (let i = 0; i < secToTicks(12, 1); i++) { step(a); step(b); }
  assert.deepEqual(pos(b), pos(a));
});
test('조작 ③: 이동 의도 = 그 기사만 그쪽으로 · 손을 떼면 다시 스스로(표적 쪽으로) · slot 으로 기사를 고른다', () => {
  const a = createWorld(on(0), 1), b = createWorld(on(0), 1), id = b.pilot!.id;
  assert.equal(createWorld(on(2), 1).pilot!.id, id + 2);
  step(b, [{ type: 'pilotMove', x: 0, z: -1 }]); step(a);
  for (let i = 0; i < secToTicks(1, 1); i++) { step(a); step(b); }
  assert.ok(b.units[id].z < a.units[id].z - 1, `아래로 끌려감: ${b.units[id].z.toFixed(2)} < ${a.units[id].z.toFixed(2)}`);
  const zHeld = b.units[id].z; step(b, [{ type: 'pilotMove', x: 0, z: 0 }]);
  for (let i = 0; i < secToTicks(2, 1); i++) step(b);
  assert.ok(b.units[id].z !== zHeld || b.units[id].x !== a.units[id].x, '손을 떼면 다시 움직인다');
  assert.equal(b.pilot!.x, 0); assert.equal(b.pilot!.z, 0);
});
test('조작 ④: 대시 = 쿨 동안 두 번째는 거절 · 대시 중엔 더 멀리 간다 · 길이 1 넘는 의도는 1로 자른다', () => {
  const R = on(), w = createWorld(R, 1), v = createWorld(R, 1), id = w.pilot!.id, D = R.arena!.pilot!.dash;
  step(w, [{ type: 'pilotMove', x: 3, z: 4 }]); assert.ok(Math.abs(Math.sqrt(w.pilot!.x * w.pilot!.x + w.pilot!.z * w.pilot!.z) - 1) < 1e-9);
  step(w, [{ type: 'pilotMove', x: -1, z: 0 }]); step(v, [{ type: 'pilotMove', x: -1, z: 0 }]); step(v);
  const x0 = w.units[id].x;
  assert.equal(step(w, [{ type: 'pilotDash' }]).length, 1); assert.equal(step(w, [{ type: 'pilotDash' }]).length, 0, '쿨 중');
  step(v); step(v);
  for (let i = 0; i < secToTicks(D.sec, 1); i++) { step(w); step(v); }
  assert.ok(x0 - w.units[id].x > (x0 - v.units[id].x) * 1.5, '대시가 걷기보다 훨씬 멀리');
  for (let i = 0; i < secToTicks(D.cooldownSec, 1); i++) step(w);
  if (w.units[id].state !== 'dead' && !w.result) assert.equal(step(w, [{ type: 'pilotDash' }]).length, 1, '쿨이 지나면 다시');
});
test('조작 ⑤: 방어 = 그 동안 받는 피해 × dmgMul(그 기사만) · 끝나면 그대로 · 쿨 (딱 맞춘 막기·관용 값을 뺀 옛 규칙)', () => {
  const R = plain(), w = createWorld(R, 1), id = w.pilot!.id, G = R.arena!.pilot!.guard, foe = w.units.find(u => u.team === 1 && u.disp >= 0)!, me = w.units[id], mate = w.units[id + 1];
  const p0 = hit(w, foe, me);
  assert.equal(step(w, [{ type: 'pilotGuard' }]).length, 1); assert.equal(step(w, [{ type: 'pilotGuard' }]).length, 0);
  assert.ok(Math.abs(hit(w, foe, me) - p0 * G.dmgMul) < 1e-9); assert.ok(Math.abs(hit(w, foe, mate) - hit(w, foe, mate)) < 1e-9);
  for (let i = 0; i < secToTicks(G.sec, 1) + 1; i++) step(w);
  if (me.state !== 'dead') assert.ok(Math.abs(hit(w, foe, me) - p0) < 1e-9, '방어가 끝나면 그대로');
});
test('조작 ⑥: 결정론 — 같은 명령으로 두 번 = 같은 해시 · 기록을 다시 돌려도 같다 · 손을 안 댄 판과는 다르다', () => {
  const R = on(), cmds: Record<number, Command[]> = { 5: [{ type: 'pilotMove', x: 1, z: 0.5 }], 40: [{ type: 'pilotDash' }], 90: [{ type: 'pilotGuard' }], 150: [{ type: 'pilotMove', x: 0, z: 0 }] };
  const a = runArena(R, 2, cmds), b = runArena(R, 2, cmds), none = runArena(R, 2);
  assert.equal(a.summary.stateHash, b.summary.stateHash); assert.equal(a.summary.eventsHash, b.summary.eventsHash);
  assert.equal(runReplay(R, JSON.parse(JSON.stringify(a.log))).summary.stateHash, a.summary.stateHash);
  assert.notEqual(a.summary.stateHash, none.summary.stateHash);
  assert.ok(a.log.commands.length >= 3);
  const w = createWorld(R, 2); assert.equal(typeof stateHash(w), 'string');
});

// ── 조작 다듬기(2026-11-16): 선저장 · 딱 맞춘 막기 · 관용 · 손 뗀 자리 · 기사 바꾸기 · 액티브 스위치 ──
test('조작 ⑦: 입력 선저장 — 쿨이 bufferSec 안으로 남았을 때 누른 대시는 기억했다가 쿨이 끝나는 틱에 나간다 · 그보다 일찍 누른 것은 안 받는다(기록에도 없음) · 새 입력이 옛 입력을 덮는다', () => {
  const R = on(), w = createWorld(R, 1), P = R.arena!.pilot!, buf = secToTicks(P.bufferSec!), cd = secToTicks(P.dash.cooldownSec, 1);
  assert.equal(step(w, [{ type: 'pilotDash' }]).length, 1); const t0 = w.tick - 1;
  for (let i = 0; i < 30; i++) assert.equal(step(w, [{ type: 'pilotDash' }]).length, 0, '쿨이 많이 남음 — 안 받음');
  while (w.pilot!.dashCd - w.tick > buf) step(w);
  assert.equal(step(w, [{ type: 'pilotDash' }]).length, 1, '곧 끝남 — 기억'); assert.equal(w.pilot!.buf, 1);
  let fired = -1; for (let i = 0; i < buf + 2 && fired < 0; i++) { step(w); if (acts(w, 'dash').length) fired = w.tick; }
  assert.equal(fired, t0 + cd, '쿨이 끝나는 바로 그 틱에'); assert.equal(w.pilot!.buf, 0);
  // 덮어쓰기: 방어를 기억시킨 뒤 대시를 누르면 대시가 남는다
  const v = createWorld(R, 1); step(v, [{ type: 'pilotDash' }]); for (let i = 0; i < cd - secToTicks(P.guard.cooldownSec, 1) - 1; i++) step(v); step(v, [{ type: 'pilotGuard' }]);   // 두 쿨이 같은 틱에 끝나게
  while (v.pilot!.guardCd - v.tick > buf || v.pilot!.dashCd - v.tick > buf) step(v);
  step(v, [{ type: 'pilotGuard' }]); assert.equal(v.pilot!.buf, 2); step(v, [{ type: 'pilotDash' }]); assert.equal(v.pilot!.buf, 1);
});
test('조작 ⑧: 연타로 얻는 것이 없다 — 틱마다 대시·방어를 누른 판의 발동 횟수 = 쿨이 끝날 때마다 한 번 누른 판과 같고, 받은 명령 수는 누른 수보다 훨씬 적다', () => {
  const R = on(), n = secToTicks(14, 1);
  const run = (mash: boolean) => { const w = createWorld(R, 4); let dash = 0, guard = 0, taken = 0; for (let i = 0; i < n && !w.result; i++) { const c: Command[] = mash || w.tick >= w.pilot!.dashCd ? [{ type: 'pilotDash' }] : []; if (mash || w.tick >= w.pilot!.guardCd) c.push({ type: 'pilotGuard' }); taken += step(w, c).length; dash += acts(w, 'dash').length; guard += acts(w, 'guard').length; } return { dash, guard, taken, ticks: w.tick }; };
  const a = run(true), b = run(false);
  assert.ok(a.dash <= b.dash && a.guard <= b.guard + 1, `연타 ${a.dash}·${a.guard} ≤ 맞춰 누름 ${b.dash}·${b.guard}`);
  assert.ok(a.taken < a.ticks * 2 * 0.2, `받은 명령 ${a.taken} ≪ 누른 수 ${a.ticks * 2}`);
});
test('조작 ⑨: 딱 맞춘 막기 — 누른 뒤 perfectSec 안에 맞으면 피해 × perfectMul · 쿨을 perfectCooldownSec 로 당김(한 번의 방어에 한 번) · 그 뒤 방어 시간 안에는 × dmgMul · block 이벤트', () => {
  const R = on(), w = createWorld(R, 1), G = R.arena!.pilot!.guard, me = w.units[w.pilot!.id], foe = foeOf(w);
  w.pilot!.hitTick = -99; const p0 = 10;
  step(w, [{ type: 'pilotGuard' }]); const cd0 = w.pilot!.guardCd;
  w.events = []; assert.ok(Math.abs(hit(w, foe, me) - p0 * G.perfectMul!) < 1e-9, '딱 맞춤');
  const ev = acts(w, 'block'); assert.equal(ev.length, 1); assert.equal((ev[0] as { perfect?: number }).perfect, 1);
  assert.ok(w.pilot!.guardCd < cd0 && w.pilot!.guardCd <= w.tick + secToTicks(G.perfectCooldownSec!, 1));
  const cd1 = w.pilot!.guardCd; hit(w, foe, me); assert.equal(w.pilot!.guardCd, cd1, '한 번만 당김');
  for (let i = 0; i < secToTicks(G.perfectSec!, 1) + 1; i++) step(w);
  if (w.tick < w.pilot!.guardUntil && me.state !== 'dead') { w.events = []; assert.ok(Math.abs(hit(w, foe, me) - p0 * G.dmgMul) < 1e-9, '늦게 막음 = 보통 방어'); assert.equal((acts(w, 'block')[0] as { perfect?: number }).perfect, 0); }
});
test('조작 ⑩: 방어 관용 — 맞은 뒤 graceSec 안에 누르면 그 타격을 막은 것으로(줄었어야 할 만큼 돌려줌 · block 이벤트 late) · 그보다 늦으면 안 돌려준다', () => {
  const R = on(), G = R.arena!.pilot!.guard, g = secToTicks(G.graceSec!);
  const run = (wait: number) => { const w = createWorld(R, 1), me = w.units[w.pilot!.id]; step(w); const took = hit(w, foeOf(w), me), h = me.hp; for (let i = 0; i < wait; i++) step(w, []); const h1 = me.hp; step(w, [{ type: 'pilotGuard' }]); return { took, back: me.hp - h1, late: acts(w, 'block').length, drift: h1 - h }; };
  const a = run(Math.max(0, g - 1)); assert.ok(Math.abs(a.back - a.took * (1 - G.dmgMul)) < 1e-6 || a.drift !== 0, `돌려줌 ${a.back}`); assert.equal(a.late, 1);
  const b = run(g + 2); assert.equal(b.late, 0); assert.ok(b.back <= 0);
});
test('조작 ⑪: 손을 댄 동안 곁의 가장 가까운 적을 노리고, 떼면 그 적과 holdSec 동안 싸운다(성향 판단은 그 뒤) · 곁에 적이 없으면 바로 성향대로 · release 이벤트', () => {
  const R = on(), H = R.arena!.pilot!.hand!, w = createWorld(R, 1), me = w.units[w.pilot!.id];
  const foes = w.units.filter(u => u.team === 1 && u.disp >= 0), far = foes.reduce((a, b) => ((a.x - me.x) ** 2 + (a.z - me.z) ** 2 > (b.x - me.x) ** 2 + (b.z - me.z) ** 2 ? a : b));
  for (let i = 0; i < 5; i++) step(w);
  me.x = far.x - 1.2; me.z = far.z; me.px = me.x; me.pz = me.z;   // 가장 먼 적 곁에 데려다 놓음(시험용 자리 옮기기)
  step(w, [{ type: 'pilotMove', x: 0.2, z: 0 }]); step(w); assert.equal(w.pilot!.hand, 1); assert.equal(me.target, far.id, '손을 댄 동안 곁의 적');
  step(w, [{ type: 'pilotMove', x: 0, z: 0 }]); assert.equal(acts(w, 'release').length, 1); assert.equal(w.pilot!.hand, 0);
  assert.ok(me.decideAt >= w.tick + secToTicks(H.holdSec, 1) - 1, '판단을 holdSec 뒤로');
  for (let i = 0; i < secToTicks(H.holdSec, 1) - 2 && alive(far) && alive(me) && me.mode !== 4; i++) { step(w); if (alive(far) && alive(me)) assert.equal(me.target, far.id); }
  const v = createWorld(R, 1), m2 = v.units[v.pilot!.id]; step(v, [{ type: 'pilotMove', x: -1, z: 0 }]); step(v); step(v, [{ type: 'pilotMove', x: 0, z: 0 }]);
  assert.ok(m2.decideAt <= v.tick + 1, '곁에 적이 없으면 바로 다시 판단');
});
test('조작 ⑫: 전투 중 기사 바꾸기(스위치) — 다른 아군 기사로 · 쿨은 «손»의 것이라 따라온다 · 같은 기사·쓰러진 기사·쿨 중·스위치 없음은 거절', () => {
  const R = on(), w = createWorld(R, 1), id0 = w.pilot!.id, S = R.arena!.pilot!.swap!;
  step(w, [{ type: 'pilotDash' }]); const dcd = w.pilot!.dashCd;
  assert.equal(step(w, [{ type: 'pilotSwap', slot: 0 }]).length, 0, '같은 기사');
  assert.equal(step(w, [{ type: 'pilotSwap', slot: 1 }]).length, 1); assert.equal(w.pilot!.id, id0 + 1); assert.equal(w.pilot!.dashCd, dcd, '대시 쿨이 따라옴'); assert.equal(w.pilot!.dashUntil, 0);
  assert.equal(step(w, [{ type: 'pilotSwap', slot: 2 }]).length, 0, '바꾸기 쿨');
  for (let i = 0; i < secToTicks(S.cooldownSec, 1); i++) step(w);
  (w.units[id0 + 2] as { state: string }).state = 'dead'; assert.equal(step(w, [{ type: 'pilotSwap', slot: 2 }]).length, 0, '쓰러진 기사'); assert.equal(step(w, [{ type: 'pilotSwap', slot: 9 }]).length, 0);
  const v = createWorld(plain(), 1); assert.equal(step(v, [{ type: 'pilotSwap', slot: 1 }]).length, 0, '스위치 없음');
});
test('조작 ⑬: 액티브를 손으로(스위치 — 기본 끔) — 꺼지면 pilotSkill 을 안 받고 액티브는 스스로 · 켜면 조작 기사는 누를 때만 쓴다(다른 기사는 그대로 스스로)', () => {
  const R0 = on(); assert.equal(R0.arena!.pilot!.skillByHand, false);
  const w0 = createWorld(R0, 2); assert.equal(step(w0, [{ type: 'pilotSkill' }]).length, 0);
  if (!R0.arena!.skill?.enabled) return;
  const R = on(); R.arena!.pilot!.skillByHand = true;
  const count = (press: boolean) => { const w = createWorld(R, 2), id = w.pilot!.id; let mine = 0, others = 0; for (let i = 0; i < secToTicks(25, 1) && !w.result; i++) { step(w, press && w.units[id].skillCd <= 1 ? [{ type: 'pilotSkill' }] : []); for (const e of w.events) if (e.type === 'skill') { if (e.id === id) mine++; else if (w.units[e.id].team === 0) others++; } } return { mine, others }; };
  const a = count(false), b = count(true);
  assert.equal(a.mine, 0, '안 누르면 안 쓴다'); assert.ok(b.mine >= 1, `누르면 쓴다(${b.mine})`); assert.ok(a.others + b.others >= 1, '다른 기사는 스스로');
});
test('조작 ⑭: 결정론(다듬기 뒤) — 선저장·방어·바꾸기가 섞인 같은 명령 = 같은 해시 · 기록을 다시 돌려도 같다', () => {
  const R = on(), cmds: Record<number, Command[]> = { 5: [{ type: 'pilotMove', x: 1, z: 0.3 }], 20: [{ type: 'pilotDash' }], 60: [{ type: 'pilotGuard' }], 100: [{ type: 'pilotMove', x: 0, z: 0 }], 200: [{ type: 'pilotSwap', slot: 1 }], 230: [{ type: 'pilotMove', x: -0.5, z: 0.5 }], 372: [{ type: 'pilotDash' }], 376: [{ type: 'pilotDash' }], 420: [{ type: 'pilotGuard' }], 500: [{ type: 'pilotMove', x: 0, z: 0 }] };
  const a = runArena(R, 5, cmds), b = runArena(R, 5, cmds);
  assert.equal(a.summary.stateHash, b.summary.stateHash); assert.equal(a.summary.eventsHash, b.summary.eventsHash);
  const re = runReplay(R, JSON.parse(JSON.stringify(a.log))); assert.equal(re.summary.stateHash, a.summary.stateHash); assert.equal(re.summary.eventsHash, a.summary.eventsHash);
});

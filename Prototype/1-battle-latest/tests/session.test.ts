// 게임 층(세션) 시험 — 입력 의도 → 명령 → 시뮬. 브라우저 없이.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { Session } from '../src/game/session.ts';
import { runReplay } from '../src/sim/replay.ts';
import { botCommands as botCommandsRef } from '../src/sim/bot.ts';

/** 옛 전장(32×18 · 60초 · 분대 x 절반)으로 되돌린 규칙 — 이 파일의 장면·좌표는 그 전제(2026-10-30 전장 2배 뒤에도 기계 시험은 그대로). 골든은 sim.test ④ 가 진짜 기본값으로 본다. */
const rules = ((r: Rules) => { r.battle.durationSec = 60; r.battle.halfW = 16; r.battle.halfD = 9; r.battle.laneZ = 4; r.player.startX = -12; for (const q of r.squads) q.x = q.x / 2; return r; })(JSON.parse(JSON.stringify(rulesJson)) as Rules);
/** 감속 스위치를 켠 규칙(기본은 Q 즉시 정지 — slowSec 0). 감속 경로도 계속 시험한다(★11 스위치). */
const slowRules = (() => { const r = JSON.parse(JSON.stringify(rules)) as Rules; r.tactics.slowSec = 0.12; r.tactics.slowScale = 0.25; return r; })();
const frames = (s: Session, sec: number, fps = 60) => { for (let i = 0; i < sec * fps; i++) s.frame(1 / fps); };

test('전법 UX(감속 스위치 켬): Q → 감속(틱 공급 느림) → 정지(틱 0) → 슬롯 고르고 땅 확정 → 같은 프레임에 재개', () => {
  const rules = slowRules;
  const s = new Session(rules, 1);
  frames(s, 2);
  s.toggleTactic(); s.frame(1 / 60);
  assert.equal(s.world.tactic.phase, 'slowing');
  assert.equal(s.loop.simScale, rules.tactics.slowScale, '감속 배율');
  let guard = 0; while (s.world.tactic.phase === 'slowing' && guard++ < 600) s.frame(1 / 60);
  assert.equal(s.world.tactic.phase, 'aiming');
  const t = s.world.tick; frames(s, 3);                     // 3초 동안 정지
  assert.equal(s.world.tick, t, '정지 중 틱 그대로');
  s.selectSlot(0); assert.deepEqual(s.sel, { kind: 'slot', index: 0 });
  assert.ok(s.confirmAt(-5, 3)); s.frame(1 / 60);
  assert.equal(s.world.tactic.phase, 'none'); assert.ok(s.world.tick > t, '재개'); assert.ok(s.world.slots[0].cd > 0);
});

test('슬롯 키를 바로 누르면 전법 모드로 들어가며 미리 고른다 · Esc 취소', () => {
  const s = new Session(rules, 1); frames(s, 1);
  s.selectSlot(1); let g = 0; while (s.world.tactic.phase !== 'aiming' && g++ < 600) s.frame(1 / 60);
  assert.deepEqual(s.sel, { kind: 'slot', index: 1 });
  s.cancel(); s.frame(1 / 60); assert.equal(s.world.tactic.phase, 'none'); assert.deepEqual(s.sel, { kind: 'none' });
});

test('세션으로 한 플레이(사람 입력 흉내, 프레임 간격 들쭉날쭉) → 기록 → 리플레이 동일', () => {
  const s = new Session(rules, 5);
  const dts = [1 / 60, 1 / 30, 1 / 144, 1 / 50, 1 / 90];
  for (let i = 0; i < 1500 && !s.world.result; i++) {
    if (i === 30) s.setMove(1, 0.3); if (i === 300) s.setMove(0, -1); if (i === 400) s.setGuard(true); if (i === 460) s.setGuard(false);
    if (i === 500) s.dodge(-1, 0);
    if (i === 600) s.selectSlot(0);
    if (s.world.tactic.phase === 'aiming' && s.sel.kind === 'slot') s.confirmAt(2, 1);
    s.frame(dts[i % dts.length]);
  }
  const live = s.summary();
  const re = runReplay(rules, JSON.parse(JSON.stringify(s.rec.log)));
  assert.equal(re.summary.stateHash, live.stateHash); assert.equal(re.summary.eventsHash, live.eventsHash);
  assert.ok(live.counts['tactic'] >= 1, '전법이 실제로 나갔다');
});

test('자동 조종(봇): 감속 → 정지가 프레임 끝에 걸려도 멈춰 서지 않는다(실측 버그 회귀 시험) — 60fps 로 30초 = 약 1800틱', () => {
  const s = new Session(rules, 1); s.autopilot = (w) => botCommandsRef(w);
  for (let i = 0; i < 30 * 60 && !s.world.result; i++) s.frame(1 / 60);
  assert.ok(s.world.result || s.world.tick > 1500, `틱 ${s.world.tick} — 정지에서 못 빠져나옴`);
  assert.ok((s.rec.counts['tactic'] ?? 0) + (s.rec.counts['deputySkill'] ?? 0) >= 2, '봇이 전법·전용기를 실제로 썼다');
});

test('게임 속도는 화면 주사율·입력 빈도와 무관(60·120·144Hz × 매 프레임 바뀌는 조이스틱 입력 → 실제 2초 ≈ 120틱, 감속 구간 길이 같음) — 적대검증 실측 버그 회귀 시험', () => {
  const took: number[] = []; const rules = slowRules;
  for (const hz of [60, 120, 144]) {
    const s = new Session(rules, 1);
    for (let i = 0; i < 2 * hz; i++) { s.setMove(Math.sin(i * 0.37) * 0.9, Math.cos(i * 0.23) * 0.9); s.frame(1 / hz); }
    assert.ok(Math.abs(s.world.tick - 120) <= 2, `${hz}Hz: 2초에 ${s.world.tick}틱(120 이어야)`);
    // 감속 구간: Q 뒤 aiming 까지 걸린 실제 시간
    s.toggleTactic(); let t = 0, i = 0;
    while (s.world.tactic.phase !== 'aiming' && i++ < hz * 5) { s.setMove(Math.sin(i) * 0.5, 0.3); s.frame(1 / hz); t += 1 / hz; }
    // 감속 = Q 가 적용된 틱 다음부터 (감속 틱 − 1)개를 slowScale 배속으로: 실제 시간 = (n−1) ÷ slowScale ÷ 60
    const slowTicks = Math.round(rules.tactics.slowSec * 60), expect = (slowTicks - 1) / rules.tactics.slowScale / 60;
    took.push(t);
    assert.ok(Math.abs(t - expect) <= 1 / hz + 0.01, `${hz}Hz: 감속 ${(t * 1000).toFixed(0)}ms (설계 ${(expect * 1000).toFixed(0)}ms)`);
  }
  assert.ok(Math.max(...took) - Math.min(...took) < 0.03, `주사율마다 감속 길이 차이 ${took.map(x => (x * 1000).toFixed(0)).join('/')}ms`);
});

test('전법 UX(기본 — 제제 결정 2026-10-11): Q 를 누르는 그 프레임에 바로 정지, 정지 중 틱 0', () => {
  for (const hz of [60, 144]) {
    const s = new Session(rules, 1); for (let i = 0; i < hz; i++) s.frame(1 / hz);
    const t0 = s.world.tick; s.toggleTactic(); s.frame(1 / hz);
    assert.equal(s.world.tactic.phase, 'aiming', `${hz}Hz: 바로 정지`);
    assert.ok(s.world.tick - t0 <= 1, `${hz}Hz: Q 뒤 진행 틱 ${s.world.tick - t0}`);
    const t1 = s.world.tick; for (let i = 0; i < hz; i++) s.frame(1 / hz); assert.equal(s.world.tick, t1);
  }
});

/** 화면이 그리는 시점(틱 단위) — 화살은 `w.tick + alpha`(present.ts), 유닛은 그보다 한 틱 앞의 보간이라 둘 다 이 값에 따라 움직인다. */
const drawnClock = (s: Session) => s.world.tick + Math.min(1, s.loop.alpha);
/** «뒤로» 판정 허용치(틱) — 정지 중 누산기는 한 틱 직전(1−1e-9)에 서므로 그 부동소수 몫만 봐준다. 실측 버그는 최대 ~0.6틱. */
const EPS = 1e-6;

test('144Hz 에서 Q·R 로 정지에 들어가는 프레임에 화면이 뒤로 튀지 않는다(보간 계수 유지) · 정지 중 고정 · 재개 뒤 실제 1초 ≈ 60틱 — 적대검증 2026-10-11 실측 버그 회귀 시험', () => {
  const hz = 144;
  for (const enter of ['Q', 'R'] as const) for (let k = 0; k < 12; k++) {   // 144Hz 는 12프레임마다 누산기 위상이 한 바퀴 → 모든 위상에서 눌러 본다
    const s = new Session(rules, 1); for (let i = 0; i < hz + k; i++) s.frame(1 / hz);
    if (enter === 'Q') s.toggleTactic(); else s.toggleDeputy();
    let c0 = 0, a0 = 0, t0 = 0, g = 0;
    while (s.world.tactic.phase !== 'aiming' && g++ < 10) { c0 = drawnClock(s); a0 = s.loop.alpha; t0 = s.world.tick; s.frame(1 / hz); }   // 틱 경계가 와야 적용된다(144Hz 는 2~3프레임에 한 틱)
    assert.equal(s.world.tactic.phase, 'aiming', `${enter} k=${k}: 정지`);
    const c1 = drawnClock(s);   // 정지에 들어간 바로 그 프레임 — c0 은 그 직전 프레임
    if (s.world.tick === t0) assert.ok(s.loop.alpha >= a0 - EPS, `${enter} k=${k}: 틱 그대로인데 보간 계수 ${a0.toFixed(3)} → ${s.loop.alpha.toFixed(3)}(줄면 화살·유닛이 뒤로 튐)`);
    assert.ok(c1 >= c0 - EPS, `${enter} k=${k}: 정지 진입 프레임에 화면이 뒤로 ${(c0 - c1).toFixed(3)}틱`);
    for (let i = 0; i < hz; i++) s.frame(1 / hz);
    assert.equal(drawnClock(s), c1, `${enter} k=${k}: 정지 중 화면 고정`);
    s.cancel(); s.frame(1 / hz);
    assert.equal(s.world.tactic.phase, 'none', `${enter} k=${k}: 재개`);
    assert.ok(drawnClock(s) > c1, `${enter} k=${k}: 재개하면 앞으로`);
    const t2 = s.world.tick; for (let i = 0; i < hz; i++) s.frame(1 / hz);
    assert.ok(Math.abs(s.world.tick - t2 - 60) <= 1, `${enter} k=${k}: 재개 뒤 실제 1초 = ${s.world.tick - t2}틱(60 이어야, ★5)`);
  }
});

test('144Hz 자동 조종: 날던 화살의 화면 위치(진행률)는 정지 진입·재개를 지나도 뒤로 가지 않는다 — 시드 4 화살 261 이 0.262 → 0.179 로 물러났던 실측 버그 회귀 시험', () => {
  const s = new Session(rules, 4); s.autopilot = (w) => botCommandsRef(w);
  const prog = (p: { launchTick: number; arriveTick: number }) => (drawnClock(s) - p.launchTick) / Math.max(1, p.arriveTick - p.launchTick);
  let last = new Map<number, number>(), entriesInFlight = 0;
  for (let f = 0; f < 144 * 30 && !s.world.result; f++) {
    const was = s.world.tactic.phase; s.frame(1 / 144);
    const now = new Map<number, number>();
    for (const p of s.world.projectiles) {
      const v = prog(p), before = last.get(p.id); now.set(p.id, v);
      if (before !== undefined) assert.ok(v >= before - EPS, `프레임 ${f} 화살 ${p.id}: 진행률 ${before.toFixed(3)} → ${v.toFixed(3)}(뒤로)`);
    }
    if (was !== 'aiming' && (s.world.tactic.phase === 'aiming' || s.events.some(e => e.type === 'tacticMode' && e.phase === 'aiming')) && now.size) entriesInFlight++;
    last = now;
  }
  assert.ok(entriesInFlight >= 1, `화살이 날고 있을 때 정지 진입이 한 번은 있어야 시험이 뜻이 있다(${entriesInFlight})`);
});

test('부관 명령 모드(R, 제제 결정 2026-10-11): R → 정지 + 부관 모드 · 카드 고르고 땅 확정 · Q 로 전법 모드 전환 · 다시 R 은 나가기', () => {
  const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100;
  const s = new Session(r, 1); for (let i = 0; i < 120; i++) s.frame(1 / 60);
  s.toggleDeputy(); s.frame(1 / 60);
  assert.equal(s.world.tactic.phase, 'aiming'); assert.equal(s.world.tactic.mode, 'deputy');
  s.toggleTactic(); s.frame(1 / 60); assert.equal(s.world.tactic.mode, 'tactic', 'Q → 전법 모드로 바뀜'); assert.equal(s.world.tactic.phase, 'aiming');
  s.toggleDeputy(); s.frame(1 / 60); assert.equal(s.world.tactic.mode, 'deputy');
  s.selectDeputy(0); assert.deepEqual(s.sel, { kind: 'deputy', index: 0, d: 0 });
  const dp = s.world.units[s.world.deputyIds[0]]; assert.ok(s.confirmAt(dp.x + 1.5, dp.z)); s.frame(1 / 60);   // 피해 범위 인근 = 즉시 시전(멀면 걸어감 — Round 21)
  assert.equal(s.world.tactic.phase, 'none', '확정하면 재개'); assert.ok(s.world.order < 100, 'Order 소모');
  s.toggleDeputy(); s.frame(1 / 60); s.toggleDeputy(); s.frame(1 / 60); assert.equal(s.world.tactic.phase, 'none', '다시 R = 나가기');
});

test('병사 명령 모드(제제 지휘 경험 개편 1단계): Q → «이동»이 골라져 있음 · 땅 확정 → 이동 명령 · 바로 재개 · 리플레이 동일', () => {
  const s = new Session(rules, 2); for (let i = 0; i < 90; i++) s.frame(1 / 60);
  s.toggleTactic(); s.frame(1 / 60);
  assert.equal(s.world.tactic.phase, 'aiming'); assert.deepEqual(s.sel, { kind: 'move' }, 'Q → 이동 기본 선택');
  assert.ok(s.moveCandidates() > 0);
  const c = s.world.units[s.world.commanderId];
  assert.ok(s.confirmAt(c.x + 3, c.z - 2)); s.frame(1 / 60);
  assert.equal(s.world.tactic.phase, 'none', '확정하면 재개');
  assert.ok(s.world.units.some(u => u.ord === 1), '병사들이 이동 명령을 받음');
  assert.ok(s.rec.log.commands.some(c => c.cmd.type === 'soldierMove'), '이동 명령이 기록됨');
  for (let i = 0; i < 300; i++) s.frame(1 / 60);
  const re = runReplay(rules, s.rec.log);
  assert.equal(re.summary.stateHash, s.summary().stateHash, '리플레이 = 같은 전투');
});

test('부관 파견(제제 지휘 경험 개편 2단계): R → 찍은 대상이 명령 — 적 = 공격 · 아군 병사 = 그 부대 호위 · 지휘관 = 복귀 · 빈 땅 = 이동 · 복귀 카드 · 리플레이 동일', () => {
  const s = new Session(rules, 2); for (let i = 0; i < 90; i++) s.frame(1 / 60);
  const w = s.world, c = w.units[w.commanderId];
  const foe = w.units.find(u => u.team === 1 && u.state !== 'dead')!, ally = w.units.find(u => u.team === 0 && u.role === 'soldier' && u.state !== 'dead' && u.squad >= 0)!;
  assert.equal(s.resolveDeputyTarget(foe.x, foe.z).kind, 'attack');
  assert.deepEqual(s.resolveDeputyTarget(ally.x, ally.z), { kind: 'escort', target: ally.squad, x: ally.x, z: ally.z });
  assert.equal(s.resolveDeputyTarget(c.x, c.z).kind, 'return');
  assert.equal(s.resolveDeputyTarget(40, 40).kind, 'move', '아무것도 없는 땅 = 이동');
  s.toggleDeputy(); s.frame(1 / 60);
  assert.equal(s.world.tactic.mode, 'deputy'); assert.deepEqual(s.sel, { kind: 'none' }, 'R → 카드 안 고른 상태 = 파견');
  assert.ok(s.confirmAt(ally.x, ally.z)); s.frame(1 / 60);
  assert.equal(s.world.tactic.phase, 'none', '확정하면 재개'); assert.equal(w.units[w.deputyId].cmd, 3, '호위');
  for (let i = 0; i < 120; i++) s.frame(1 / 60);
  assert.equal(s.deputyReturn(), false, '정지 밖에선 복귀 카드 무효');
  s.toggleDeputy(); s.frame(1 / 60); assert.ok(s.deputyReturn()); s.frame(1 / 60);
  assert.equal(w.units[w.deputyId].cmd, 0, '복귀 = 동행'); assert.equal(s.world.tactic.phase, 'none');
  for (let i = 0; i < 120; i++) s.frame(1 / 60);
  assert.equal(runReplay(rules, s.rec.log).summary.stateHash, s.summary().stateHash, '리플레이 = 같은 전투');
});

test('120·144Hz 에서 Q·1 로 골라 둔 것이 풀리지 않는다(틱 0개인 프레임에 눌러도) — 적대검증 2026-10-11 실측: 120Hz 6/12 · 144Hz 5/12 에서 «이동»이 풀려 땅 클릭이 무시됨', () => {
  for (const hz of [60, 120, 144]) for (let off = 0; off < 12; off++) {
    const s = new Session(rules, 2); for (let i = 0; i < 90 * hz / 60 + off; i++) s.frame(1 / hz);
    s.toggleTactic(); for (let k = 0; k < 4 && s.world.tactic.phase !== 'aiming'; k++) s.frame(1 / hz);   // 틱 한 번(1/60초) 안에 정지
    assert.equal(s.world.tactic.phase, 'aiming', `${hz}Hz +${off}: 정지`); assert.deepEqual(s.sel, { kind: 'move' }, `${hz}Hz +${off}: «이동» 유지`);
    const c = s.world.units[s.world.commanderId]; assert.ok(s.confirmAt(c.x + 2, c.z), `${hz}Hz +${off}: 땅 클릭이 먹힘`);
    const s2 = new Session(rules, 2); for (let i = 0; i < 90 * hz / 60 + off; i++) s2.frame(1 / hz);
    s2.selectSlot(0); for (let k = 0; k < 4 && s2.world.tactic.phase !== 'aiming'; k++) s2.frame(1 / hz);
    assert.deepEqual(s2.sel, { kind: 'slot', index: 0 }, `${hz}Hz +${off}: 1 키 선택 유지`);
  }
});

test('흐린 «복귀» 카드(이미 동행 중)는 명령을 보내지 않는다 — 정지도 그대로', () => {
  const r3 = JSON.parse(JSON.stringify(rules)) as Rules; r3.deputy.count = 3; delete r3.deputy.roster;   // 제제 2026-10-14: 기본 부관 1(시험용) — 이 시험은 3명 규칙으로
  const s = new Session(r3, 2); for (let i = 0; i < 60; i++) s.frame(1 / 60);
  s.toggleDeputy(); s.frame(1 / 60);
  assert.equal(s.world.units[s.world.deputyId].cmd, 0);
  assert.equal(s.deputyReturn(), false); s.frame(1 / 60); assert.equal(s.world.tactic.phase, 'aiming', '정지 유지');
});

test('부관 여럿 고르기(스파이크 r-multi): depSel 기본 0 · selectDeputyUnit(d) → 다음 R 명령은 그 부관에게 · 고른 것은 모드를 나가도 유지 · 죽은 부관은 못 고름(살아 있는 첫 부관으로) · deputyAt 찍기 판정 · 복귀 카드도 고른 부관 · 리플레이 동일', () => {
  const r = JSON.parse(JSON.stringify(rules)) as Rules; r.deputy.count = 3; delete r.deputy.roster;
  const s = new Session(r, 2); for (let i = 0; i < 90; i++) s.frame(1 / 60);
  const w = s.world; assert.equal(w.deputyIds.length, 3); assert.equal(s.depSel, 0);
  assert.ok(s.selectDeputyUnit(2)); s.frame(1 / 60);
  assert.equal(w.tactic.mode, 'deputy'); assert.equal(w.tactic.phase, 'aiming', '고르면서 부관 명령 모드로'); assert.equal(s.depSel, 2);
  const far = w.units[w.deputyIds[2]];
  assert.ok(s.confirmAt(10, -7)); s.frame(1 / 60);
  assert.equal(w.tactic.phase, 'none'); assert.equal(far.cmd, 1, '셋째 부관이 명령을 받음'); assert.equal(w.units[w.deputyIds[0]].cmd, 0, '첫째는 그대로 동행');
  assert.equal(s.depSel, 2, '모드를 나가도 고른 번호 유지');
  for (let i = 0; i < 120; i++) s.frame(1 / 60);
  assert.equal(s.deputyAt(far.x, far.z), 2, '찍기 판정 = 그 부관'); assert.equal(s.deputyAt(far.x + 5, far.z + 5), -1);
  s.toggleDeputy(); s.frame(1 / 60); assert.ok(s.deputyReturn(), '복귀 카드는 고른 부관(2)에게'); s.frame(1 / 60); assert.equal(far.cmd, 0);
  assert.equal(s.selectDeputyUnit(5), false, '없는 번호');
  for (let i = 0; i < 60; i++) s.frame(1 / 60);
  assert.equal(runReplay(r, JSON.parse(JSON.stringify(s.rec.log))).summary.stateHash, s.summary().stateHash, '리플레이 = 같은 전투(기록된 명령만으로)');
  far.hp = 0; far.state = 'dead';   // 이 아래는 손으로 죽인 상태라 리플레이 비교 대상이 아니다
  assert.equal(s.selectDeputyUnit(2), false, '죽은 부관은 못 고름'); s.toggleDeputy(); s.frame(1 / 60);
  assert.equal(s.depSel, 0, 'R 로 들어갈 때 죽은 부관이 골라져 있으면 살아 있는 첫 부관으로'); s.cancel(); s.frame(1 / 60);
});

test('부관 필살기 슬롯(제제 2026-10-12 오후): E = 고른 부관의 필살기(d 가 붙는다) · 숫자로 고른 부관이 쓴다 · 쓰러진 부관은 못 씀 · 옛 명령(d 없음) = 부관 1', () => {
  const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100; r.deputy.count = 3; delete r.deputy.roster;
  const s = new Session(r, 1); for (let i = 0; i < 120; i++) s.frame(1 / 60);
  assert.ok(s.armUlt(), 'E: 모드 밖에서도 들어가며 장전'); s.frame(1 / 60); s.frame(1 / 60);
  assert.equal(s.world.tactic.mode, 'deputy'); assert.deepEqual(s.sel, { kind: 'deputy', index: 0, d: 0 });
  assert.ok(s.selectDeputyUnit(2), '2 번 → 부관 3'); assert.deepEqual(s.sel, { kind: 'none' }, '부관을 바꾸면 장전은 풀림');
  assert.ok(s.armUlt()); assert.deepEqual(s.sel, { kind: 'deputy', index: 0, d: 2 }, '필살기는 고른 부관(3)의 것');
  const d2 = s.world.units[s.world.deputyIds[2]], x0 = d2.x;
  assert.ok(s.confirmAt(d2.x + 1.5, d2.z)); for (let i = 0; i < 12; i++) s.frame(1 / 60);
  assert.ok(s.world.deputyCasts[2] !== null || d2.x > x0 + 0.5, '부관 3 이 조준점으로 달려가거나 이미 터짐'); assert.equal(s.world.deputyCasts[0], null, '부관 1 은 안 쓴다');
  assert.ok(s.world.order < 100, 'Order 소모');
  // 쓰러진 부관: 필살기 못 씀 + 고르기 실패
  s.world.units[s.world.deputyIds[1]].state = 'dead';
  assert.equal(s.selectDeputyUnit(1), false, '쓰러진 부관은 못 고름');
  for (const id of s.world.deputyIds) s.world.units[id].state = 'dead';
  assert.equal(s.armUlt(), false, '모두 쓰러지면 필살기 없음');
});

test('패링 입력과 정지(제제 지시 2026-10-13 7절): 정지 중 Shift = 홀드만(패링 입력 아님) · 재개 뒤 새로 누르면 기록 · 떼면 −1 · 봇은 hold', () => {
  const s = new Session(rules, 1); for (let i = 0; i < 60; i++) s.frame(1 / 60);
  s.setGuard(true); s.frame(1 / 60); assert.ok(s.world.guardPressTick >= 0, '전투 중 새로 누름 = 기록');
  s.setGuard(false); s.frame(1 / 60); assert.equal(s.world.guardPressTick, -1, '떼면 −1');
  s.toggleTactic(); s.frame(1 / 60); assert.equal(s.world.tactic.phase, 'aiming');
  s.setGuard(true); s.frame(1 / 60); assert.equal(s.world.guardHeld, true, '정지 중 홀드는 기록'); assert.equal(s.world.guardPressTick, -1, '정지 중 누름 = 패링 입력 아님');
  s.cancel(); s.frame(1 / 60); assert.equal(s.world.tactic.phase, 'none'); assert.equal(s.world.guardPressTick, -1, '재개해도 선입력은 패링 입력 아님');
  for (let i = 0; i < 5; i++) s.frame(1 / 60);
  s.setGuard(false); s.frame(1 / 60); s.setGuard(true); s.frame(1 / 60); assert.ok(s.world.guardPressTick >= 0, '재개 뒤 새 입력은 기록');
  const bot = new Session(rules, 1); bot.autopilot = botCommandsRef; for (let i = 0; i < 1200; i++) { bot.frame(1 / 60); assert.equal(bot.world.guardPressTick, -1, '봇은 패링 입력을 만들지 않는다'); }
});

test('E 분기(제제 Round 10): 집중 공격 대상이 없으면 focus() = false(→ 필살기) · 그로기 적 기사 + 부관 있으면 focus() = true 로 명령 · R 모드 정지 중엔 false', () => {
  const s = new Session(rules, 1); for (let i = 0; i < 60; i++) s.frame(1 / 60);
  assert.equal(s.focusCandidate(), null); assert.equal(s.focus(), false, '대상 없음 → 필살기 쪽');
  const w = s.world, H = w.units.find(u => u.type === 'hero')!, C = w.units[w.commanderId];
  H.x = H.px = C.x + 2; H.z = H.pz = C.z; H.groggy = 120; H.state = 'groggy'; H.posture = 0;
  assert.ok(s.focusCandidate(), '대상 보임'); assert.ok(s.focus()); s.frame(1 / 60); assert.ok(w.events.some(e => e.type === 'focus') || w.units[w.deputyIds[0]].focus === H.id || w.deputyIds.some(id => w.units[id].focus === H.id), '명령이 들어감');
  assert.ok(w.cine, '시네마틱 시작(Round 16)'); s.toggleDeputy(); s.frame(1 / 60); assert.equal(w.tactic.phase, 'none', '시네마틱 중 R 정지는 거부'); assert.equal(s.focusCandidate(), null, '시네마틱 중 E 없음');
  for (let i = 0; i < 90 && w.cine; i++) s.frame(1 / 60); assert.equal(w.cine, null, '시네마틱 끝');
  H.groggy = 120; H.state = 'groggy'; H.focusLock = 0;
  s.toggleDeputy(); s.frame(1 / 60); assert.equal(w.tactic.phase, 'aiming'); assert.equal(s.focusCandidate(), null, 'R 모드 정지 중엔 집중 공격 없음(E = 필살기)');
});

test('Round 26 편성(Round 13: 부관 3명 — 1 검·방패 · 2 소서리스 · 3 장창) · 소서리스를 고르고 E 를 눌러도 장전 없음(필살기 없음) · 검·방패는 장전됨 · 적 소서리스 1명(기사급)', () => {
  const s = new Session(rules, 1); const w = s.world;
  assert.equal(w.deputyIds.length, 3); assert.equal(w.units[w.deputyIds[0]].type, 'deputy'); assert.equal(w.units[w.deputyIds[1]].type, 'sorceress'); assert.equal(w.units[w.deputyIds[2]].type, 'lancer');
  assert.equal(w.units.filter(u => u.type === 'enemySorceress').length, 1); assert.equal(w.units.find(u => u.type === 'enemySorceress')!.role, 'knight');
  for (let i = 0; i < 60; i++) s.frame(1 / 60);
  assert.ok(s.selectDeputyUnit(1)); s.frame(1 / 60); assert.equal(s.armUlt(), true, '소서리스: E = 베리어 장전(Round 6 수정 — Round 26 때는 «필살기 없음»)'); assert.equal(s.sel.kind, 'deputy'); if (s.sel.kind === 'deputy') { assert.equal(s.sel.index, s.rules.deputy.skills.findIndex(k => k.id === 'barrier')); assert.equal(s.sel.d, 1); }
  assert.ok(s.selectDeputyUnit(0)); assert.ok(s.armUlt(), '검·방패: 장전'); assert.deepEqual(s.sel, { kind: 'deputy', index: 0, d: 0 });
  s.cancel(); s.frame(1 / 60);
});

test('Round 15 조작(제제 2026-10-25 확정): E = 부관 일반 명령(정지 · 장전 없음) · R = 필살기 모드(들어가면서 고른 부관 필살기 장전 · 1/2/3 = 부관 바꾸면 그 부관 것 장전) · E↔R 전환은 정지 유지 · 같은 키 다시 = 나가기 · Esc·확정 뒤 필살기 모드 해제 · F 집중 공격은 세션 밖(키 처리)에서 재시작과 분리', () => {
  const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100;
  const s = new Session(r, 1); for (let i = 0; i < 120; i++) s.frame(1 / 60);
  s.toggleDeputy(); s.frame(1 / 60);   // E
  assert.equal(s.world.tactic.phase, 'aiming'); assert.equal(s.world.tactic.mode, 'deputy'); assert.deepEqual(s.sel, { kind: 'none' }, 'E = 일반 명령(장전 없음)'); assert.equal(s.ultMode, false);
  assert.ok(s.toggleUlt()); s.frame(1 / 60);   // E 모드에서 R → 필살기 모드로(정지 유지)
  assert.equal(s.world.tactic.phase, 'aiming'); assert.equal(s.ultMode, true); assert.deepEqual(s.sel, { kind: 'deputy', index: 0, d: 0 }, 'R = 고른 부관(1)의 필살기 장전');
  assert.ok(s.selectDeputyUnit(2)); assert.deepEqual(s.sel, { kind: 'deputy', index: 2, d: 2 }, '3 = 장창 부관으로 바꾸면 관통 돌진 장전');
  assert.ok(s.selectDeputyUnit(1)); assert.deepEqual(s.sel, { kind: 'deputy', index: 1, d: 1 }, '2 = 소서리스 베리어');
  s.toggleDeputy(); s.frame(1 / 60);   // R 모드에서 E → 일반 명령으로(정지 유지)
  assert.equal(s.world.tactic.phase, 'aiming'); assert.equal(s.ultMode, false); assert.deepEqual(s.sel, { kind: 'none' });
  s.toggleDeputy(); s.frame(1 / 60); assert.equal(s.world.tactic.phase, 'none', 'E 다시 = 나가기');
  assert.ok(s.toggleUlt()); s.frame(1 / 60); assert.equal(s.world.tactic.phase, 'aiming'); assert.equal(s.ultMode, true); assert.equal(s.sel.kind, 'deputy', '전투 중 R = 정지 + 바로 장전(E 를 거칠 필요 없음)');
  assert.ok(s.toggleUlt()); s.frame(1 / 60); assert.equal(s.world.tactic.phase, 'none', 'R 다시 = 나가기'); assert.equal(s.ultMode, false);
  assert.ok(s.toggleUlt()); s.frame(1 / 60); s.cancel(); s.frame(1 / 60); assert.equal(s.ultMode, false, 'Esc = 필살기 모드 해제');
  assert.ok(s.toggleUlt()); s.frame(1 / 60); const dp = s.world.units[s.world.deputyIds[s.depSel]]; assert.ok(s.confirmAt(dp.x + 1.5, dp.z)); s.frame(1 / 60);
  assert.equal(s.world.tactic.phase, 'none', '확정 = 재개'); assert.equal(s.ultMode, false); assert.ok(s.world.order < 100, 'Order 소모(필살기)');
  s.toggleDeputy(); s.frame(1 / 60); const ally = s.world.units.find(u => u.team === 0 && u.role === 'soldier' && u.state !== 'dead' && u.squad >= 0)!; assert.ok(s.confirmAt(ally.x, ally.z)); s.frame(1 / 60);
  assert.equal(s.world.units[s.world.deputyIds[s.depSel]].cmd, 3, 'E 모드 땅/아군 클릭 = 파견(호위) — Order 그대로'); 
  for (let i = 0; i < 300; i++) s.frame(1 / 60); const re = runReplay(r, s.rec.log); assert.equal(re.summary.stateHash, s.summary().stateHash, '리플레이 = 같은 전투');
});

test('Round 17 A 분대 선택(제제 2026-10-25): 기본 자동 · 병사 클릭 = 그 분대만 · 같은 분대 다시 = 자동 · Shift = 넣기/빼기(비면 자동) · 명령 뒤에도 유지 · 멀어져도 유지(명령 가능만 바뀜) · 전멸 분대만 지움 · 초기화 · 명령에 squads 가 붙는다(자동이면 안 붙음)', () => {
  const s = new Session(rules, 1); for (let i = 0; i < 60; i++) s.frame(1 / 60); const w = s.world;
  assert.equal(s.squadMode(), true); assert.equal(s.selSquads, null, '처음 = 자동');
  const sol = (si: number) => w.units.find(u => u.team === 0 && u.role === 'soldier' && u.squad === si && u.state !== 'dead')!;
  assert.equal(s.squadAt(sol(0).x, sol(0).z), 0, '병사 자리 → 그 분대'); assert.equal(s.squadAt(12, 0), -1, '빈 땅 → −1');
  assert.equal(s.clickSquad(2, false), 'only'); assert.deepEqual(s.selSquads, [2]);
  assert.equal(s.clickSquad(2, false), 'auto'); assert.equal(s.selSquads, null, '같은 분대 다시 클릭 = 해제 → 자동');
  assert.equal(s.clickSquad(0, false), 'only'); assert.equal(s.clickSquad(13, true), 'add'); assert.deepEqual(s.selSquads, [0, 13], 'Shift = 추가(오름차순)');
  assert.equal(s.clickSquad(2, false), 'only'); assert.deepEqual(s.selSquads, [2], '보통 클릭 = 그 분대만 남김');
  assert.equal(s.clickSquad(0, true), 'add'); assert.equal(s.clickSquad(2, true), 'remove'); assert.deepEqual(s.selSquads, [0]); assert.equal(s.clickSquad(0, true), 'remove'); assert.equal(s.selSquads, null, 'Shift 로 다 빼면 자동');
  assert.equal(s.clickSquad(99, false), 'none', '없는 분대 무시');
  // 선택 유지(3-4): 명령이 나가도 그대로 · 멀어져도 그대로(2-2)
  s.clickSquad(0, false); s.clickSquad(13, true); s.toggleTactic(); s.frame(1 / 60); assert.equal(w.tactic.phase, 'aiming'); assert.equal(s.sel.kind, 'move');
  const pk = s.squadPick()!; assert.deepEqual(pk.selected, [0, 13]); assert.ok(pk.picked.length >= 1, '가까운 분대는 명령 가능');
  assert.ok(s.confirmAt(-4, 2)); const cmd = s['pending' as never] as unknown as { type: string; squads?: string }[]; assert.equal(cmd[0].type, 'soldierMove'); assert.equal(cmd[0].squads, '0,13', '수동 선택이면 명령에 squads 문자열');
  s.frame(1 / 60); assert.equal(w.tactic.phase, 'none'); assert.deepEqual(s.selSquads, [0, 13], '명령 뒤에도 선택 유지');
  const C = w.units[w.commanderId]; C.x = C.px = 15; C.z = C.pz = -8;   // 멀어짐
  for (let i = 0; i < 3; i++) s.frame(1 / 60);
  assert.deepEqual(s.selSquads, [0, 13], '멀어져도 선택 유지'); assert.deepEqual(s.squadPick()!.picked, [], '지금은 직접 명령 불가'); assert.deepEqual(s.squadPick()!.skipped, [0, 13]); assert.equal(s.moveCandidates(), 0);
  s.toggleTactic(); s.frame(1 / 60); assert.equal(s.confirmAt(10, 0), false, '받을 분대 없음 → 확정 안 됨(정지 유지)'); s.cancel(); s.frame(1 / 60);
  for (const u of w.units) if (u.squad === 13) { u.state = 'dead'; u.hp = 0; }   // 분대 13 전멸
  for (let i = 0; i < 3; i++) s.frame(1 / 60); assert.deepEqual(s.selSquads, [0], '전멸한 분대만 선택에서 빠짐');
  s.resetSquads(); assert.equal(s.selSquads, null);
  s.toggleTactic(); s.frame(1 / 60); const C2 = w.units[w.commanderId]; C2.x = C2.px = -9; C2.z = C2.pz = 4;
  assert.ok(s.confirmAt(-4, 4)); const cmd2 = s['pending' as never] as unknown as { type: string; squads?: string }[]; assert.equal(cmd2[0].squads, undefined, '자동이면 squads 를 붙이지 않는다(옛 명령 모양)'); s.frame(1 / 60);
  // 스위치 끄면 분대 UI 없음
  const off = JSON.parse(JSON.stringify(rules)) as Rules; off.orders!.squad!.enabled = false; const s2 = new Session(off, 1); assert.equal(s2.squadMode(), false); assert.equal(s2.clickSquad(0, false), 'none'); assert.equal(s2.squadPick(), null);
});

test('Round 17 C 위임 조작(제제 2026-10-25): Z/X = 위임 카드(부관 모드 들어가면서) · 같은 카드 다시 = 해제 · 땅·적 클릭 = 명령 없음(정지 유지) · 아군 병사 클릭 = 그 분대 위임(stance 붙음) · 위임 중 R 필살기 · 복귀 카드 · 리플레이', () => {
  const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100; const s = new Session(r, 1); for (let i = 0; i < 60; i++) s.frame(1 / 60); const w = s.world;
  assert.ok(s.selectLead(0)); s.frame(1 / 60); assert.equal(w.tactic.phase, 'aiming'); assert.equal(w.tactic.mode, 'deputy'); assert.deepEqual(s.sel, { kind: 'lead', stance: 0 }, 'Z = 위임·공격(부관 모드 들어가면서)');
  assert.ok(s.selectLead(1)); assert.deepEqual(s.sel, { kind: 'lead', stance: 1 }, 'X = 방어로 바꿈'); assert.ok(s.selectLead(1)); assert.deepEqual(s.sel, { kind: 'none' }, '같은 카드 다시 = 해제'); assert.ok(s.selectLead(1));
  assert.equal(s.confirmAt(12, 0), false, '빈 땅 = 명령 없음'); assert.equal(w.tactic.phase, 'aiming', '정지 유지'); assert.deepEqual(s.sel, { kind: 'lead', stance: 1 });
  const foe = w.units.find(u => u.team === 1 && u.role === 'soldier')!; assert.equal(s.confirmAt(foe.x, foe.z), false, '적 = 명령 없음');
  s.depSel = 2; const ally = w.units.find(u => u.team === 0 && u.role === 'soldier' && u.squad === 13)!; assert.ok(s.confirmAt(ally.x, ally.z), '아군 병사 = 위임'); s.frame(1 / 60);
  const Lc = w.units[w.deputyIds[2]]; assert.equal(w.tactic.phase, 'none', '재개'); assert.equal(Lc.cmd, 4); assert.equal(Lc.cmdSquad, 13); assert.equal(Lc.stance, 1); assert.deepEqual(s.sel, { kind: 'none' });
  for (let i = 0; i < 120; i++) s.frame(1 / 60);
  assert.ok(s.toggleUlt()); s.frame(1 / 60); assert.deepEqual(s.sel, { kind: 'deputy', index: 2, d: 2 }, '위임 중인 장창을 고른 채 R = 돌진 장전'); assert.ok(s.confirmAt(Lc.x + 4, Lc.z)); s.frame(1 / 60); assert.ok(w.dashes.some(d => d.id === Lc.id), '원격 돌진 시작'); assert.equal(Lc.cmd, 4);
  for (let i = 0; i < 300; i++) s.frame(1 / 60); assert.equal(Lc.cmd, 4, '돌진 뒤에도 위임 유지');
  s.toggleDeputy(); s.frame(1 / 60); assert.ok(s.deputyReturn()); s.frame(1 / 60); assert.equal(Lc.cmd, 0, '복귀 카드 = 위임 해제'); assert.equal(Lc.stance, 0);
  for (let i = 0; i < 120; i++) s.frame(1 / 60); const re = runReplay(r, s.rec.log); assert.equal(re.summary.stateHash, s.summary().stateHash, '리플레이 = 같은 전투');
  const off = JSON.parse(JSON.stringify(rules)) as Rules; delete off.deputy.lead; const s2 = new Session(off, 1); assert.equal(s2.selectLead(0), false, '규칙 없음 = 위임 카드 없음');
});

test('Round 17 D 통합(제제 2026-10-25): 한 전투에서 직접 지휘(Q 분대 다중 선택 이동·전법)와 부관 위임(방어·공격)이 동시에 돌아감 · 위임 중 원격 R · F 는 위임 부관을 안 뽑음 · 한 멈춤 = 명령 하나 · Order 소비 · 같은 입력 = 같은 해시 · 리플레이 동일', () => {
  const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100;
  const play = () => {
    const s = new Session(r, 3); const w = s.world; const f = (n: number) => { for (let i = 0; i < n; i++) s.frame(1 / 60); };
    const sol = (si: number) => w.units.find(u => u.team === 0 && u.role === 'soldier' && u.squad === si && u.state !== 'dead')!;
    s.setMove(1, 0); f(60);
    // ① 위 전선 검·방패(분대 0)를 부관 1 에게 방어 위임
    s.selectDeputyUnit(0); f(1); assert.ok(s.selectLead(1)); const a = sol(0); assert.ok(s.confirmAt(a.x, a.z)); f(1); const D0 = w.units[w.deputyIds[0]]; assert.equal(D0.cmd, 4); assert.equal(D0.stance, 1);
    // ② 창병(분대 13)을 장창(3)에게 공격 위임
    f(30); s.selectDeputyUnit(2); f(1); assert.ok(s.selectLead(0)); const b = sol(13); assert.ok(s.confirmAt(b.x, b.z)); f(1); const Lc = w.units[w.deputyIds[2]]; assert.equal(Lc.cmd, 4); assert.equal(Lc.stance, 0);
    // ③ Q: 자동 선택엔 위임 분대가 없다 · 아래 분대 둘(2 검·방패 · 14 창병)을 Shift 로 골라 이동
    f(30); s.toggleTactic(); f(1); const auto = s.squadPick()!; assert.ok(!auto.picked.includes(0) && !auto.picked.includes(13), '위임 분대는 자동에서 제외');
    s.clickSquad(2, false); s.clickSquad(14, true); const pk = s.squadPick()!; assert.deepEqual(pk.selected, [2, 14]); assert.ok(pk.picked.length >= 1);
    assert.ok(s.confirmAt(w.units[w.commanderId].x + 3, -3)); f(1); assert.equal(w.tactic.phase, 'none'); assert.ok(w.units.some(u => u.squad === 2 && u.ord === 1) || w.units.some(u => u.squad === 14 && u.ord === 1), '직접 지휘 분대가 이동');
    assert.equal(D0.cmd, 4, '위임은 그대로'); assert.equal(Lc.cmd, 4);
    // ④ 전법(1 돌파)도 선택 분대에만 · 한 멈춤에 두 번째 명령은 거절
    f(120); s.selectSlot(0); f(1); const before = w.units.filter(u => u.buffs.length).length; assert.ok(s.confirmAt(w.units[w.commanderId].x + 4, -3)); f(1); assert.ok(w.units.filter(u => u.buffs.length).length > before, '돌파 적용');
    assert.ok(w.units.filter(u => u.squad === 0).every(u => u.buffs.length === 0), '위임 분대(수동 선택 밖)엔 전법이 안 간다');
    // ⑤ 위임 중인 장창에게 원격 R(관통 돌진) — Order 소비 · 돌진 뒤 위임 유지
    f(180); s.depSel = 2; const o0 = w.order; assert.ok(s.toggleUlt()); f(1); assert.deepEqual(s.sel, { kind: 'deputy', index: 2, d: 2 }); assert.ok(s.confirmAt(Lc.x - 4, Lc.z)); f(1); assert.ok(w.order < o0, 'Order 소비'); assert.ok(w.dashes.some(d => d.id === Lc.id));   // 아군 쪽으로 짧게(적 무리로 혼자 뛰어들면 쓰러져 위임이 «사망 정리»로 끝난다 — 시드 3 실측)
    f(360); assert.equal(Lc.state !== 'dead', true, '장창 생존'); assert.equal(Lc.cmd, 4, '돌진 뒤 위임 유지'); assert.equal(D0.cmd, 4);
    // ⑥ F 는 위임 부관을 뽑지 않는다(후보가 있어도 부관 2 소서리스는 캐스터라 제외 → 후보 없음 = false)
    const fc = s.focusCandidate(); assert.ok(!fc || (fc.d !== 0 && fc.d !== 2), 'F 후보는 위임 부관이 아님');
    f(600); return s;
  };
  const s1 = play(), s2 = play();
  assert.equal(s1.summary().stateHash, s2.summary().stateHash, '같은 입력 = 같은 해시');
  const re = runReplay(r, JSON.parse(JSON.stringify(s1.rec.log))); assert.equal(re.summary.stateHash, s1.summary().stateHash); assert.equal(re.summary.eventsHash, s1.summary().eventsHash, '리플레이 동일');
  assert.ok((s1.rec.counts['lead'] ?? 0) >= 2 && (s1.rec.counts['soldierOrder'] ?? 0) >= 1 && (s1.rec.counts['tactic'] ?? 0) >= 1 && (s1.rec.counts['dashStart'] ?? 0) >= 1, JSON.stringify(s1.rec.counts));
});

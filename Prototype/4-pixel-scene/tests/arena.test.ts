// v0 아레나(기사 N vs N 성향 자동 전투) 시험 — 구현 지시서 02_시스템설계/v0-아레나-설계.md 5절 1~6 + 아레나 골든.
// 원칙: 성향 서명 행동은 «성향만 바꾸고 나머지 같은» 작은 장면에서, 대조군(축 기본값 성향)과 값이 실제로 다르게 나오는지 함께 본다(빈 시험 금지).
// 대조군 = «스킬 아끼기»(축 가중치·움직임이 기본값 그대로 — 필살기를 안 쓰는 장면에선 기본 성향과 같다) · 필살기 시험의 대조군 = «위험 회피»(체력이 가득하면 기본과 같고 필살기를 바로 씀).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { ArenaKnight, Rules } from '../src/sim/rules.ts';
import type { SimEvent, Unit, World } from '../src/sim/types.ts';
import type { Command } from '../src/sim/commands.ts';
import { createWorld, step, stateHash } from '../src/sim/world.ts';
import { runReplay } from '../src/sim/replay.ts';
import { arenaKnights, dispositionKeys, MODE_GUARD, MODE_HOLD, MODE_REAR, MODE_RETREAT } from '../src/sim/arena.ts';
import { scoreTargets } from '../src/sim/systems/disposition.ts';
import { arenaRulesFrom, mergeRules, resultKey, runArena } from '../src/game/arenaRules.ts';

const base = rulesJson as unknown as Rules;
const arena = (): Rules => arenaRulesFrom(base);
const GOLDEN = new URL('./fixtures/golden-arena.json', import.meta.url);
const T = (s: number) => Math.round(s * 60);

type K = { type?: string; disp: string; x: number; z: number; hp?: number };
/** 작은 장면: 팀마다 기사(종류 기본 검 기사 · 성향 · 자리 · 체력 비율) — 자리 흔들림 0 · 필살기 첫 사용 대기 999초(필살기 장면만 mut 로 0) · 앵커 = 놓은 자리. */
function scene(t0: K[], t1: K[], mut?: (r: Rules) => void): { w: World; a: Unit[]; b: Unit[] } {
  const r = arena(), A = r.arena!;
  const team = (ks: K[], p: string) => ks.map((k, i) => ({ type: k.type ?? 'knightSword', name: `${p}${i}`, disp: k.disp, row: 'front' as const }));
  A.teams = [team(t0, 'a'), team(t1, 'b')]; A.teamSize = Math.max(t0.length, t1.length); A.spawn.jitter = 0; r.enemyUlt!.firstUseSec = 999;
  mut?.(r);
  const w = createWorld(r, 1), a = arenaKnights(w, 0), b = arenaKnights(w, 1);
  const put = (u: Unit, k: K) => { u.x = u.px = u.anchorX = k.x; u.z = u.pz = u.anchorZ = k.z; if (k.hp !== undefined) u.hp = w.rules.unitTypes[u.type].hp * k.hp; };
  t0.forEach((k, i) => put(a[i], k)); t1.forEach((k, i) => put(b[i], k));
  return { w, a, b };
}
function run(w: World, ticks: number, cmds: Record<number, Command[]> = {}): SimEvent[] {
  const ev: SimEvent[] = [];
  for (let i = 0; i < ticks && !w.result; i++) { step(w, cmds[i] ?? []); ev.push(...w.events); }
  return ev;
}
const of = <K2 extends SimEvent['type']>(ev: SimEvent[], t: K2) => ev.filter(e => e.type === t) as Extract<SimEvent, { type: K2 }>[];
const d = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z));

test('아레나 0 — 덮어쓰기 규칙(mergeRules): 바탕은 그대로 · 객체는 깊게 합침(battle.winEnemyRatio 유지 · 기존 unitTypes 유지) · 배열은 바꿔 끼움(squads: []) · _source 도 합침 · rules.json 엔 arena 키가 없다(꺼짐 = 옛 무쌍)', () => {
  const before = JSON.stringify(base), r = arena();
  assert.equal(JSON.stringify(base), before, '바탕 규칙을 고치지 않는다');
  assert.equal((base as Rules).arena, undefined, 'rules.json 에는 arena 가 없다 — 기본은 무쌍');
  assert.equal(r.arena!.enabled, true); assert.deepEqual(r.squads, []); assert.equal(r.battle.halfW, 8); assert.equal(r.battle.halfD, 4.5); assert.equal(r.battle.durationSec, 60);
  assert.equal(r.battle.winEnemyRatio, base.battle.winEnemyRatio, '덮개에 없는 키는 바탕 그대로');
  assert.ok(r.unitTypes.soldier && r.unitTypes.knightSword && r.unitTypes.knightLance && r.unitTypes.knightSorc, '기존 종류 + 새 기사 3종');
  assert.ok(Object.keys(r._source).length > Object.keys(base._source).length, '_source 도 합쳐진다');
  const m = mergeRules({ a: { b: 1, c: [1, 2] }, d: 1 }, { a: { c: [3] }, e: { f: 2 } });
  assert.deepEqual(m, { a: { b: 1, c: [3] }, d: 1, e: { f: 2 } });
  const w = createWorld(base, 1); assert.ok(w.units.every(u => u.disp === -1), '무쌍 세계엔 성향 유닛이 없다');
});

test('아레나 1 — 세계: 기사 6명(3 vs 3) · 병사 0 · 지휘관은 «빈 자리»(쓰러짐 · 판정·통계에서 빠짐) · 팀 0 왼쪽/팀 1 오른쪽 · 4 vs 4 스위치 = 8명 · 성향 10종 = 볼트 순서 · 성향은 능력치를 안 건드림 · 기사 3종은 양 팀 같은 수치', () => {
  const r = arena(), w = createWorld(r, 1), ks = arenaKnights(w);
  assert.equal(ks.length, 6); assert.equal(w.units.filter(u => u.role === 'soldier').length, 0); assert.equal(w.deputyIds.length, 0);
  const c = w.units[w.commanderId]; assert.equal(c.state, 'dead'); assert.equal(c.disp, -1); assert.ok(!ks.includes(c));
  assert.ok(arenaKnights(w, 0).every(u => u.x < 0) && arenaKnights(w, 1).every(u => u.x > 0));
  assert.deepEqual(arenaKnights(w, 0).map(u => u.type), arenaKnights(w, 1).map(u => u.type), '기본 편성: 두 팀 같은 종류 구성');
  assert.deepEqual(w.startCounts, [3, 3]);
  const r4 = arena(); r4.arena!.teamSize = 4; assert.equal(arenaKnights(createWorld(r4, 1)).length, 8, '4 vs 4 스위치');
  assert.deepEqual(dispositionKeys(r), ['duel', 'protect', 'rearguard', 'breakthrough', 'evasive', 'aoe', 'saveSkill', 'noRetreat', 'pursuit', 'holdLine'], '볼트 C-Epos-성향및선호 ① 10종 순서');
  const allowed = new Set(['label', 'wMul', 'wAdd', 'move', 'run', 'rearDist', 'engageRadius', 'kiteStartMul', 'kiteStopMul', 'guardDist', 'threatRadius', 'anchorRadius', 'retreatHp', 'noRetreat', 'ult', 'ultMin', 'ultWaitSec', 'saveHp', 'saveTimeFrac']);
  for (const [k, v] of Object.entries(r.dispositions!)) for (const f of Object.keys(v)) assert.ok(allowed.has(f), `성향 ${k}.${f} — 성향은 선택(정책)만, 능력치 칸 금지`);
  for (const t of ['knightSword', 'knightLance', 'knightSorc']) { const u = r.unitTypes[t]; assert.equal(u.role, 'knight'); assert.equal(u.heroic, undefined); assert.equal(u.autoDash, undefined, '자동 돌진은 끔(필살기와 겹침)'); }
  assert.equal(r.unitTypes.knightSword.enemyUlt, 'smash'); assert.equal(r.unitTypes.knightLance.enemyUlt, 'lanceCharge'); assert.equal(r.unitTypes.knightSorc.enemyUlt, undefined);
  const done = runArena(r, 3); assert.ok(done.summary.allyAlive <= 3 && done.summary.enemyAlive <= 3, '생존 수 = 기사만(지휘관 빈 자리 안 셈)');
  assert.ok(!done.deaths.some(x => x.id === w.commanderId), '지휘관 빈 자리는 격파 기록에 없다');
  assert.throws(() => { const bad = arena(); bad.arena!.teams[0][0].disp = 'nope'; createWorld(bad, 1); }, /성향 «nope»/, '없는 성향 = 바로 알림');
});

test('아레나 2 — 결정론·리플레이: 같은 시드·같은 명령(팀 전술 포함) = 같은 해시 · 다른 시드 = 다른 판(자리 흔들림) · 기록 왕복(JSON) = 같은 요약 · 아레나에선 팀 전술 말고 다른 명령은 안 먹음', () => {
  const r = arena(), cmds: Record<number, Command[]> = { 300: [{ type: 'teamTactic', tactic: 'attack' }], 900: [{ type: 'teamTactic', tactic: 'defend' }], 1500: [{ type: 'teamTactic', tactic: 'flex' }] };
  const a = runArena(r, 5, cmds), b = runArena(r, 5, cmds);
  assert.equal(a.summary.stateHash, b.summary.stateHash); assert.equal(a.summary.eventsHash, b.summary.eventsHash);
  assert.equal(a.summary.counts['teamTactic'], 3, '팀 전술 세 번 모두 적용(쿨 6초 밖)');
  assert.deepEqual(a.log.commands.map(c => c.tick), [300, 900, 1500], '적용된 명령만 기록');
  const c = runArena(r, 6, cmds); assert.notEqual(c.summary.stateHash, a.summary.stateHash, '다른 시드 = 다른 판');
  const re = runReplay(r, JSON.parse(JSON.stringify(a.log))); assert.deepEqual(re.summary, a.summary, '리플레이 왕복');
  const file = JSON.parse(JSON.stringify({ format: 'epos-musou-replay/1', rules: r, log: a.log }));
  assert.equal(runReplay(file.rules, file.log).summary.stateHash, a.summary.stateHash, '규칙 포함 기록 파일로도 재현');
  const w = createWorld(r, 1);
  assert.equal(step(w, [{ type: 'move', x: 1, z: 0 }, { type: 'tacticMode', on: true }, { type: 'guard', on: true }, { type: 'dodge', x: 1, z: 0 }]).length, 0, '조작 보류 — 다른 명령은 거절');
  assert.equal(w.tactic.phase, 'none'); assert.equal(w.guardHeld, false);
});

test('아레나 3 — 성향 서명 행동(성향만 바꾼 작은 장면 · 대조군과 실제로 다른 값): 전방 돌파 · 후방 유지(근접·원거리) · 보호 우선 · 결투 선호 · 위험 회피/후퇴 거부 · 광역 스킬 선호 · 스킬 아끼기 · 추격 집착 · 라인 고수', () => {
  const hold = (x: number, z: number, more: Partial<K> = {}): K => ({ disp: 'holdLine', x, z, ...more });
  // ── 전방 돌파: 앞 적(B)을 지나쳐 뒤 적(C)에게 · 대조군은 가까운 B
  {
    const mk = (disp: string) => scene([{ disp, x: -4, z: -1 }], [hold(0, 1.5), hold(4, -1)]);
    const s = mk('breakthrough'), ev = run(s.w, T(4)), c = mk('saveSkill'), evc = run(c.w, T(4));
    const i0 = of(ev, 'intent').find(e => e.id === s.a[0].id)!, c0 = of(evc, 'intent').find(e => e.id === c.a[0].id)!;
    assert.equal(i0.target, s.b[1].id, '돌파 = 뒤 적'); assert.equal(i0.reason, 'backline');
    assert.equal(c0.target, c.b[0].id, '대조군 = 가까운 앞 적'); assert.equal(c0.reason, 'nearest');
    assert.ok(s.a[0].x > s.b[0].x && d(s.a[0], s.b[1]) < 2.2, `돌파: 앞 적을 지나 뒤 적 곁(${s.a[0].x.toFixed(1)}, 뒤 적까지 ${d(s.a[0], s.b[1]).toFixed(2)})`);
    assert.ok(d(c.a[0], c.b[0]) < 2.2 && c.a[0].x < c.b[0].x + 1, '대조군은 앞 적과 싸움');
  }
  // ── 후방 유지(근접): 가장 앞 아군 1.5 뒤에 선다(둘레 2.5 안에 적이 없으면 표적 없음) · 대조군은 적에게 간다
  {
    const mk = (disp: string) => scene([hold(0, 0), { disp, x: -1, z: 1 }], [hold(6, 0)]);
    const s = mk('rearguard'), ev = run(s.w, T(2.5)), c = mk('saveSkill'); run(c.w, T(2.5));
    const R = s.a[1], F = s.a[0];
    assert.equal(R.mode, MODE_REAR); assert.equal(R.target, -1);
    assert.ok(Math.abs(R.x - (F.x - 1.5)) < 0.35 && Math.abs(R.z - F.z) < 0.35, `앞 아군 1.5 뒤(${R.x.toFixed(2)},${R.z.toFixed(2)})`);
    assert.ok(of(ev, 'intent').some(e => e.id === R.id && e.mode === 'rear'));
    assert.ok(c.a[1].x > 2 && c.a[1].target === c.b[0].id, `대조군은 적에게 간다(x ${c.a[1].x.toFixed(1)})`);
  }
  // ── 후방 유지(원거리 — 기존 kite 재사용): 사거리 60%(2.1) 안에 오면 바로 물러섬 · 대조군은 1.2 안이 돼서야
  {
    const mk = (disp: string) => scene([{ type: 'knightSorc', disp, x: 0, z: 0 }], [hold(1.9, 0)]);
    const s = mk('rearguard'), ev = run(s.w, 5), c = mk('saveSkill'), evc = run(c.w, 5);
    const k = of(ev, 'kite').find(e => e.id === s.a[0].id);
    assert.ok(k && k.threat === s.b[0].id && k.t <= 1, `후방 유지 마법 기사: 첫 틱에 물러섬(${JSON.stringify(k)})`);
    assert.equal(of(evc, 'kite').length, 0, '대조군: 1.9 거리에선 안 물러섬(기본 1.2)');
  }
  // ── 후방 유지 = 사거리 안 원거리·시전자 위협 우선(볼트 C-Epos ② 파생 규칙 — ranged 축, 검토 반영 2026-11-02): 더 가까운 검 기사보다 사거리 안 적 마법 기사 · 대조군은 가까운 검 기사
  {
    const mk = (disp: string) => scene([{ type: 'knightSorc', disp, x: 0, z: 0 }], [hold(2.0, 0), { type: 'knightSorc', disp: 'holdLine', x: 3.3, z: 0.9 }]);
    const s = mk('rearguard'), ev = run(s.w, 2), c = mk('saveSkill'); run(c.w, 2);
    const i0 = of(ev, 'intent').find(e => e.id === s.a[0].id)!;
    assert.equal(i0.target, s.b[1].id, '후방 유지 = 사거리 안 적 마법 기사'); assert.equal(i0.reason, 'ranged');
    assert.equal(c.a[0].target, c.b[0].id, '대조군 = 가까운 검 기사');
  }
  // ── 보호 우선: 약한 아군(W) 곁 · W 에게 붙은 적(C)을 먼저 · 위협이 없으면 W 와 적 사이에 막아섬 · 대조군은 가까운 B
  {
    const mk = (disp: string, cx: number) => scene([{ type: 'knightLance', disp, x: -1, z: -1 }, { type: 'knightSorc', disp: 'holdLine', x: -5, z: 2, hp: 0.3 }], [hold(1, -1), hold(cx, 3.3)]);
    const s = mk('protect', -4), ev = run(s.w, 20), c = mk('saveSkill', -4), evc = run(c.w, 20);
    const P = s.a[0], g = of(ev, 'guard').find(e => e.id === P.id);
    assert.ok(g && g.ally === s.a[1].id, '보호 대상 = 약한 아군(원거리·체력 낮음)');
    const i0 = of(ev, 'intent').find(e => e.id === P.id)!; assert.equal(i0.target, s.b[1].id, '그 아군에게 붙은 적'); assert.equal(i0.reason, 'protect');
    assert.equal(of(evc, 'intent').find(e => e.id === c.a[0].id)!.target, c.b[0].id, '대조군 = 가까운 적');
    const q = mk('protect', 6); run(q.w, T(3));
    assert.equal(q.a[0].mode, MODE_GUARD, '위협 없음 = 엄호 자리');
    assert.ok(d(q.a[0], q.a[1]) < 2.0, `약한 아군 곁(${d(q.a[0], q.a[1]).toFixed(2)})`);
    assert.ok(d(q.a[0], q.b[0]) < d(q.a[1], q.b[0]), '적 쪽에 막아섬');
    const qc = mk('saveSkill', 6); run(qc.w, T(3)); assert.ok(d(qc.a[0], qc.a[1]) > 3.0, '대조군은 곁에 있지 않다');
  }
  // ── 결투 선호: 고른 상대(멀리 있는 강적 B)를 끝까지 — 곁의 다친 C 가 때려도 안 바꿈 · 대조군은 때리는 C 로 바꿈
  {
    const mk = (disp: string) => { const sc = scene([{ disp, x: -6, z: 0 }], [hold(7.5, 0), hold(-5.1, 0, { hp: 0.5 })]); sc.a[0].target = sc.b[0].id; return sc; };
    const s = mk('duel'), ev = run(s.w, T(2)), c = mk('saveSkill'), evc = run(c.w, T(2));
    const A = s.a[0], mine = of(ev, 'intent').filter(e => e.id === A.id);
    assert.ok(mine.length >= 1 && mine.every(e => e.target === s.b[0].id), `결투: 표적 그대로(${mine.map(e => e.target).join(',')})`);
    assert.ok(of(ev, 'hit').some(e => e.dst === A.id && e.src === s.b[1].id), '곁의 적에게 맞았는데도');
    assert.equal(A.target, s.b[0].id);
    assert.equal(of(evc, 'intent').find(e => e.id === c.a[0].id)!.target, c.b[1].id, '대조군 = 때리는 적으로 바꿈');
    const sc = scoreTargets(s.w, s.a[0]); assert.ok(sc.length === 2, '점수 계산이 후보 둘을 본다');
  }
  // ── 위험 회피: 체력 35% 아래 + 1.5 안 적 → 2초 물러섬(자기 진영 쪽) → 끝 → 쿨 6초 · 대조군(같은 체력)은 안 물러섬
  {
    const mk = (disp: string, hp: number, mut?: (r: Rules) => void) => scene([{ disp, x: 0, z: 0, hp }], [hold(0.9, 0)], mut);
    const s = mk('evasive', 0.3), ev = run(s.w, T(1)), A = s.a[0];
    const st = of(ev, 'retreat').find(e => e.id === A.id && e.phase === 'start');
    assert.ok(st && st.t <= 1, '첫 판단에 물러섬'); assert.equal(A.mode, MODE_RETREAT); assert.ok(A.x < -1.0, `자기 진영 쪽으로(x ${A.x.toFixed(2)})`); assert.equal(A.target, -1, '물러서는 동안 표적 없음');
    const ev2 = run(s.w, T(7)), end = of(ev2, 'retreat').find(e => e.id === A.id && e.phase === 'end');
    assert.ok(end && end.t - st!.t === T(2), `2초 뒤 끝(${end?.t})`);
    assert.equal(of(ev2, 'retreat').filter(e => e.phase === 'start' && e.t < end!.t + T(6)).length, 0, '쿨 6초 동안 다시 안 물러섬');
    const c = mk('saveSkill', 0.3), evc = run(c.w, T(1)); assert.equal(of(evc, 'retreat').length, 0, '대조군은 안 물러섬');
    // 후퇴 거부: 방어형 전술(물러섬 문턱 +0.1)에서도 안 물러섬 · 대조군은 방어형이면 5% 에서 물러섬
    const def = (r: Rules) => { r.arena!.tactics!.start = 'defend'; };
    const n = mk('noRetreat', 0.05, def), evn = run(n.w, 20), cn = mk('saveSkill', 0.05, def), evcn = run(cn.w, 20);
    assert.equal(of(evn, 'retreat').length, 0, '후퇴 거부 = 방어형에서도 안 물러섬');
    assert.ok(of(evcn, 'retreat').some(e => e.phase === 'start'), '대조군 = 방어형이면 물러섬(문턱 0 + 0.1)');
  }
  // ── 광역 스킬 선호: 조준 범위(스매싱 1.6) 안 적이 하나뿐이면 필살기를 미룸(보류 이벤트 한 번) · 둘이면 바로 · 8초 넘으면 그냥 · 대조군은 바로
  {
    const ult0 = (r: Rules) => { r.enemyUlt!.firstUseSec = 0; };
    const mk = (disp: string, two: boolean) => scene([{ disp, x: 0, z: 0 }], two ? [{ type: 'knightSorc', disp: 'holdLine', x: 3, z: 0 }, { type: 'knightSorc', disp: 'holdLine', x: 3, z: 1.2 }] : [{ type: 'knightSorc', disp: 'holdLine', x: 3, z: 0 }], ult0);
    const s = mk('aoe', false), ev = run(s.w, T(3)), A = s.a[0];
    assert.equal(of(ev, 'enemyUlt').filter(e => e.id === A.id).length, 0, '하나뿐이면 미룸');
    const h = of(ev, 'ultHold').filter(e => e.id === A.id); assert.ok(h.length === 1 && h[0].reason === 'cluster', `보류 이벤트 한 번(${h.length})`);
    const ev2 = run(s.w, T(6.5)), u2 = of(ev2, 'enemyUlt').find(e => e.id === A.id);
    assert.ok(u2 && u2.t >= T(8), `8초 넘게 못 쓰면 그냥 씀(${u2?.t})`);
    const two = mk('aoe', true), ev3 = run(two.w, 10); assert.ok(of(ev3, 'enemyUlt').some(e => e.id === two.a[0].id), '둘이 모여 있으면 바로');
    const c = mk('evasive', false), evc = run(c.w, 10); assert.ok(of(evc, 'enemyUlt').some(e => e.id === c.a[0].id), '대조군 = 하나여도 바로');
  }
  // ── 스킬 아끼기: 조건 전엔 안 씀(표적 체력 > 40% · 수 같음 · 시간 넉넉) → 표적 체력 ≤ 40% 가 되면 씀 · 대조군은 바로
  {
    const ult0 = (r: Rules) => { r.enemyUlt!.firstUseSec = 0; };
    const mk = (disp: string) => scene([{ disp, x: 0, z: 0 }], [{ type: 'knightSorc', disp: 'holdLine', x: 3, z: 0 }], ult0);
    const s = mk('saveSkill'), ev = run(s.w, T(2)), A = s.a[0];
    assert.equal(of(ev, 'enemyUlt').filter(e => e.id === A.id).length, 0, '조건 전엔 안 씀');
    assert.ok(of(ev, 'ultHold').some(e => e.id === A.id && e.reason === 'save'));
    s.b[0].hp = s.w.rules.unitTypes.knightSorc.hp * 0.35; const ev2 = run(s.w, 30);
    assert.ok(of(ev2, 'enemyUlt').some(e => e.id === A.id), '표적 체력 40% 아래 = 씀');
    const c = mk('evasive'), evc = run(c.w, 10); assert.ok(of(evc, 'enemyUlt').some(e => e.id === c.a[0].id), '대조군 = 바로');
  }
  // ── 추격 집착: 다친 적(C)을 고른다(멀어도) · 대조군은 가까운 성한 적(B). (옛 «쫓을 땐 늘 달림»은 뺐다 — 검토 반영 2026-11-02: 속도 상향과 같은 효과라 볼트 층위 분담과 부딪침, 시험 아레나 9 ①)
  {
    const mk = (disp: string) => scene([{ disp, x: 0, z: 0 }], [hold(2, 0), hold(5.5, 2.5, { hp: 0.4 })]);
    const s = mk('pursuit'), ev = run(s.w, 10), c = mk('saveSkill'), evc = run(c.w, 10);
    const i0 = of(ev, 'intent').find(e => e.id === s.a[0].id)!; assert.equal(i0.target, s.b[1].id, '다친 적'); assert.equal(i0.reason, 'weakest');
    assert.equal(of(evc, 'intent').find(e => e.id === c.a[0].id)!.target, c.b[0].id, '대조군 = 가까운 성한 적');
  }
  // ── 추격 집착 = 물러서는(도망치는) 적 우선(볼트 C-Epos ② «무너진·도망치는 약체 우선» · 축 목록 예약 축 «표적_도주붕괴상태»의 v0 배선 — fleeing 축): 대조군은 가까운 적
  {
    const mk = (disp: string) => { const sc = scene([{ disp, x: 0, z: 0 }], [hold(2.5, 0), hold(3.5, 2.5)]); const F = sc.b[1]; F.mode = MODE_RETREAT; F.retreatUntil = 100; F.retX = 7; F.retZ = 3; return sc; };
    const s = mk('pursuit'), ev = run(s.w, 1), c = mk('saveSkill'); run(c.w, 1);
    const i0 = of(ev, 'intent').find(e => e.id === s.a[0].id)!; assert.equal(i0.target, s.b[1].id, '물러서는 적'); assert.equal(i0.reason, 'fleeing');
    assert.equal(c.a[0].target, c.b[0].id, '대조군 = 가까운 적');
  }
  // ── 라인 고수: 앵커 둘레 2.0 밖 적은 안 쫓고 앵커에 머묾 · 안으로 들어오면 친다 · 대조군은 쫓아감
  {
    const mk = (disp: string) => scene([{ disp, x: -4, z: 0 }], [hold(1, 0)]);
    const s = mk('holdLine'), ev = run(s.w, T(2)), A = s.a[0];
    assert.equal(A.mode, MODE_HOLD); assert.equal(A.target, -1); assert.ok(d(A, { x: -4, z: 0 }) < 0.5, '앵커에 머묾');
    assert.ok(of(ev, 'intent').some(e => e.id === A.id && e.mode === 'hold' && e.reason === 'hold'));
    const B = s.b[0]; B.x = B.px = B.anchorX = -2.5; B.z = B.pz = B.anchorZ = 0; run(s.w, T(0.5));
    assert.equal(A.target, B.id, '앵커 2.0 안으로 들어온 적 = 친다');
    const c = mk('saveSkill'); run(c.w, T(2)); assert.ok(c.a[0].x > -2 && c.a[0].target === c.b[0].id, `대조군은 쫓아감(x ${c.a[0].x.toFixed(1)})`);
  }
  void MODE_REAR;
});

test('아레나 4 — «성향만 바꾸면 결과가 달라진다»(V-04 꼴): 같은 시드 20판에서 팀 0 첫 칸(검 기사)의 성향 하나만 바꾼 판의 «승패가 바뀐 판 수»가 바탕선(같은 판에서 기사 하나를 10억분의 1 옮긴 판)보다 많고 3판 이상', () => {
  // 검토 반영 2026-11-02: 옛 기준 «결과 열쇠(승패·끝난 틱·격파 순서)가 다른 판»은 끝난 틱이 들어 있어 의미 없는 흔들림에도 바뀐다(1e-9 옮김만으로 58%) → 승패 기준 + 바탕선 비교로.
  const r = arena(), v = arena(); v.arena!.teams[0][0].disp = 'holdLine';
  const nudge = (seed: number) => { const w = createWorld(r, seed); arenaKnights(w, 0)[0].x += 1e-9; return play(w).outcome; };
  let flip = 0, base = 0, key = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const a = runArena(r, seed), b = runArena(v, seed); assert.equal(resultKey(a), a.key);
    if (a.key !== b.key) key++; if (a.summary.outcome !== b.summary.outcome) flip++; if (nudge(seed) !== a.summary.outcome) base++;
  }
  console.log(`    검 기사 성향만 바꾼 판(전방 돌파 → 라인 고수): 승패가 바뀐 판 ${flip}/20 · 바탕선(1e-9 옮김) ${base}/20 · (참고) 결과 열쇠가 다른 판 ${key}/20`);
  assert.ok(flip >= 3 && flip > base, `성향 하나를 바꾼 효과가 바탕선과 구별되지 않음(승패 바뀜 ${flip} · 바탕선 ${base})`);
});

test('아레나 5 — 승패: 상대 전멸 = 승 · 우리 전멸 = 패 · 같은 틱 둘 다 = 무승부 · 시간 끝 = 남은 체력 비율 합(판정 표시) · 같으면 무승부 · 지휘관 빈 자리는 안 셈', () => {
  const two = (mut?: (r: Rules) => void) => scene([{ disp: 'holdLine', x: -6, z: 0 }], [{ disp: 'holdLine', x: 6, z: 0 }], mut);
  const kill = (u: Unit) => { u.hp = 0; u.state = 'dead'; };
  { const s = two(); kill(s.b[0]); step(s.w); assert.deepEqual(s.w.result, { outcome: 'win', tick: 1, allyAlive: 1, enemyAlive: 0 }); }
  { const s = two(); kill(s.a[0]); step(s.w); assert.equal(s.w.result!.outcome, 'lose'); assert.equal(s.w.result!.allyAlive, 0); }
  { const s = two(); kill(s.a[0]); kill(s.b[0]); step(s.w); assert.equal(s.w.result!.outcome, 'timeout'); assert.equal(s.w.result!.judged, undefined); }
  const short = (r: Rules) => { r.battle.durationSec = 1; };
  const judge = (ha: number, hb: number) => { const s = two(short); s.a[0].hp = s.w.rules.unitTypes.knightSword.hp * ha; s.b[0].hp = s.w.rules.unitTypes.knightSword.hp * hb; run(s.w, T(2)); return s.w.result!; };
  const w1 = judge(0.8, 0.5); assert.equal(w1.outcome, 'win'); assert.equal(w1.judged, true); assert.equal(w1.tick, T(1)); assert.ok(Math.abs(w1.hpRatio![0] - 0.8) < 1e-9 && Math.abs(w1.hpRatio![1] - 0.5) < 1e-9);
  assert.equal(judge(0.4, 0.7).outcome, 'lose');
  const dr = judge(0.6, 0.6); assert.equal(dr.outcome, 'timeout'); assert.equal(dr.judged, true);
  const all = runArena(arena(), 2); assert.ok(['win', 'lose', 'timeout'].includes(all.summary.outcome)); assert.equal(all.world.units[all.world.commanderId].state, 'dead');
});

test('아레나 6 — 팀 전술(🟡 스위치): 쿨 6초 안 두 번째 거절 · 같은 전술·없는 전술 거절 · 무쌍·스위치 끔이면 거절 · 효과(축 가중치·반경 가산)가 판단에 들어감 · 판단은 다음 틱에 바로', () => {
  const r = arena(), w = createWorld(r, 1), period = T(r.arena!.decisionSec);
  run(w, 5); assert.ok(new Set(arenaKnights(w, 0).map(u => u.decideAt)).size > 1, '평소엔 판단 틱이 엇갈려 있다');
  assert.equal(step(w, [{ type: 'teamTactic', tactic: 'attack' }]).length, 1); assert.ok(w.events.some(e => e.type === 'teamTactic' && e.team === 0 && e.tactic === 'attack'));
  assert.ok(arenaKnights(w, 0).every(u => u.decideAt === w.tick + period), '판단 기준은 즉시 — 팀 0 기사 모두 바로 다음 틱에 다시 판단');
  assert.ok(arenaKnights(w, 1).some(u => u.decideAt !== w.tick + period), '상대 팀은 그대로');
  run(w, 58); assert.equal(step(w, [{ type: 'teamTactic', tactic: 'defend' }]).length, 0, '1초 뒤 = 쿨 안 → 거절');
  assert.equal(step(w, [{ type: 'teamTactic', tactic: 'nope' }]).length, 0);
  run(w, T(6)); assert.equal(step(w, [{ type: 'teamTactic', tactic: 'attack' }]).length, 0, '지금과 같은 전술 = 거절');
  assert.equal(step(w, [{ type: 'teamTactic', tactic: 'defend' }]).length, 1, '쿨이 끝나면 받음');
  assert.equal(step(createWorld(base, 1), [{ type: 'teamTactic', tactic: 'attack' }]).length, 0, '무쌍에선 없는 명령');
  const off = arena(); off.arena!.tactics!.enabled = false; assert.equal(step(createWorld(off, 1), [{ type: 'teamTactic', tactic: 'attack' }]).length, 0, '스위치 끔');
  // 효과 ①: 공격형(depth +0.1 — 검토 반영 2026-11-02 에 0.4 → 0.1, arena.json _source) = 뒤쪽 적 쪽으로 기움 — 거리가 거의 같은 두 적, 유연형은 조금 더 가까운 앞 적
  const pick = (tac: string) => { const s = scene([{ disp: 'saveSkill', x: 2, z: 0 }], [{ disp: 'holdLine', x: 0, z: 0 }, { disp: 'holdLine', x: 4.3, z: 0 }], q => { q.arena!.tactics!.start = tac; }); run(s.w, 1); return s.a[0].target === s.b[1].id ? 'back' : s.a[0].target === s.b[0].id ? 'front' : String(s.a[0].target); };
  assert.equal(pick('flex'), 'front'); assert.equal(pick('attack'), 'back');
  // 효과 ②: 공격형 leashAdd +1.5 = 라인 고수가 앵커 3.2 거리 적까지 친다 · 유연형은 그대로 자리
  const lean = (tac: string) => { const s = scene([{ disp: 'holdLine', x: -4, z: 0 }], [{ disp: 'holdLine', x: -0.8, z: 0 }], q => { q.arena!.tactics!.start = tac; }); run(s.w, 2); return s.a[0].mode; };
  assert.equal(lean('flex'), MODE_HOLD); assert.equal(lean('attack'), 0);
});

test('아레나 7 — 공정성(양 팀 같은 수치): 같은 틱에 끝나는 타격끼리·같은 틱에 발동하는 필살기끼리는 동시(먼저 처리된 쪽이 상대 것을 지우지 못함) · 거울 판 200판(두 팀 같은 편성·축 기본값 성향) 팀 0 승률 38~62%', () => {
  // ① 같은 틱 타격: 마주 선 검 기사 둘이 같은 틱에 «큰 휘두르기»(경직 0.8초)를 끝냄 → 둘 다 맞고 둘 다 경직(처리 순서 그대로였다면 팀 0 의 경직이 팀 1 타격을 지웠다)
  {
    const s = scene([{ disp: 'saveSkill', x: -0.5, z: 0 }], [{ disp: 'saveSkill', x: 0.5, z: 0 }]), A = s.a[0], B = s.b[0];
    const sweep = s.w.rules.weapons!.enemySwordShield.seq.indexOf('sweep');
    for (const [u, o] of [[A, B], [B, A]] as const) { u.target = u.atkTarget = o.id; u.atkStep = sweep; u.atkWind = 1; u.atkCd = 60; u.patLast = 0; u.aimX = o.x; u.aimZ = o.z; u.decideAt = 99; }
    const ev = run(s.w, 1), hits = of(ev, 'hit'), st = of(ev, 'stagger');
    assert.ok(hits.some(h => h.src === A.id && h.dst === B.id) && hits.some(h => h.src === B.id && h.dst === A.id), `둘 다 맞음(${JSON.stringify(hits.map(h => [h.src, h.dst]))})`);
    assert.ok(st.some(e => e.id === A.id) && st.some(e => e.id === B.id), '둘 다 경직');
  }
  // ② 같은 틱 필살기: 둘 다 바로 쓰는 성향(위험 회피 — 체력이 가득하면 기본과 같음) · 같은 틱 예고 시작 → 같은 틱 착탄 둘 다
  {
    const s = scene([{ disp: 'evasive', x: -1.5, z: 0 }], [{ disp: 'evasive', x: 1.5, z: 0 }], r => { r.enemyUlt!.firstUseSec = 0; });
    const ev = run(s.w, T(3.5)), starts = of(ev, 'enemyUlt'), lands = of(ev, 'ultLand');
    assert.equal(starts.length, 2); assert.equal(starts[0].t, starts[1].t, '같은 틱 시작');
    assert.equal(lands.length, 2, `둘 다 발동(${JSON.stringify(of(ev, 'enemyUltEnd'))})`); assert.equal(lands[0].t, lands[1].t);
  }
  // ③ 거울 판 200판(회귀 방지 — 처리 순서 이점이 다시 생기면 빨간불)
  {
    const r = arena(); for (const t of r.arena!.teams) for (const k of t) k.disp = 'saveSkill';
    let win = 0, lose = 0; for (let seed = 1; seed <= 200; seed++) { const o = runArena(r, seed).summary.outcome; if (o === 'win') win++; else if (o === 'lose') lose++; }
    const rate = win / (win + lose); console.log(`    거울 판(모두 축 기본값 성향) 200판: 팀 0 승 ${win} · 패 ${lose} · 무 ${200 - win - lose}`);
    assert.ok(rate >= 0.38 && rate <= 0.62, `팀 0 승률 ${(rate * 100).toFixed(1)}% — 한쪽으로 기움(처리 순서 이점 의심)`);
  }
});

/** 거울 비교(팀 0 칸 i ↔ 팀 1 칸 i): x·밀림 x·바라보는 쪽은 부호 반대, 나머지는 같아야 한다(부동소수 비트까지) · 표적은 «상대 팀 몇 번째 칸»으로. 다르면 처음 다른 칸·값. */
function mirrorDiff(w: World): string | null {
  const a = arenaKnights(w, 0), b = arenaKnights(w, 1), slot = (id: number, team: number) => (id < 0 ? -1 : arenaKnights(w, team).findIndex(k => k.id === id));
  for (let i = 0; i < a.length; i++) {
    const u = a[i], v = b[i];
    const F: [string, unknown, unknown][] = [['x', u.x, -v.x], ['z', u.z, v.z], ['hp', u.hp, v.hp], ['posture', u.posture, v.posture], ['state', u.state, v.state], ['mode', u.mode, v.mode],
      ['target', slot(u.target, 1), slot(v.target, 0)], ['stun', u.stun, v.stun], ['groggy', u.groggy, v.groggy], ['ultCd', u.ultCd, v.ultCd], ['kx', u.kx, -v.kx], ['kite', u.kite, v.kite], ['facing', u.facing, -v.facing]];
    for (const [n, p, q] of F) if (p !== q) return `칸 ${i} ${n}: ${String(p)} ↔ ${String(q)}`;
  }
  return null;
}
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
const FLIP: Record<string, string> = { win: 'lose', lose: 'win', timeout: 'timeout' };
function play(w: World): NonNullable<World['result']> { for (let g = 0; g < 20000 && !w.result; g++) step(w); return w.result!; }

test('아레나 8 — 처리 순서 공정성(검토 반영 2026-11-02): 흔들림 0 거울 판 = 매 틱 정확히 거울·무승부 · 편 바꾸기 짝 = 승패·끝난 틱이 늘 거울 · 같은 틱 스매싱 대 돌진은 팀과 무관 · 같은 틱 착탄에 쓰러진 돌진 기사는 출발 안 함 · 동시 묶음 이벤트 = 타격 전부 → 쓰러짐', () => {
  // ① 흔들림 0 · 두 팀 같은 편성(좌우 거울 자리) → 매 틱 정확히 거울 · 결과 무승부. 이동을 번호 순으로 그 자리에서 옮기던 때는 1 vs 1 도 틱 131 에 어긋났다(검토 실측).
  const mirrorGame = (teams: ArenaKnight[]) => {
    const r = arena(); r.arena!.spawn.jitter = 0; r.arena!.teams = [clone(teams), clone(teams)]; r.arena!.teamSize = teams.length;
    const w = createWorld(r, 1);
    for (let g = 0; g < 4000 && !w.result; g++) { step(w); const m = mirrorDiff(w); if (m) return `틱 ${w.tick} ${m}`; }
    return w.result ? w.result.outcome : '끝나지 않음';
  };
  for (const type of ['knightSword', 'knightLance', 'knightSorc']) assert.equal(mirrorGame([{ type, name: 'x', disp: 'saveSkill', row: 'front' }]), 'timeout', `1 vs 1 ${type} 거울`);
  for (const t of [0, 1] as const) assert.equal(mirrorGame(arena().arena!.teams[t].slice(0, 3)), 'timeout', `3 vs 3 거울(팀 ${t} 편성을 두 팀에)`);
  // ② 편 바꾸기 짝: 같은 시작 자리를 거울로 옮기고 편성을 맞바꿔 «먼저 처리되는 팀»(id 순)만 바꾼다 → 승패·끝난 틱이 늘 거울.
  //    총승률만 보는 ③(시험 7)으로는 «판마다 결과를 뒤집는 동전»이 안 잡힌다(검토: 고치기 전 3 vs 3 40/500 · 4 vs 4 89/500 판의 승패가 처리 순서로 바뀌었음).
  const swapBad = (r: Rules, n: number): string[] => {
    const bad: string[] = [];
    for (let seed = 1; seed <= n; seed++) {
      const r2 = clone(r); r2.arena!.teams = [clone(r.arena!.teams[1]), clone(r.arena!.teams[0])];
      const T2 = r2.arena!.tactics; if (T2) { const s0 = T2.start; T2.start = T2.enemy; T2.enemy = s0; }
      const w1 = createWorld(r, seed), w2 = createWorld(r2, seed);
      for (const t of [0, 1] as const) arenaKnights(w2, t).forEach((u, i) => { const s = arenaKnights(w1, 1 - t)[i]; u.x = u.px = u.anchorX = -s.x; u.z = u.pz = u.anchorZ = s.z; });
      const a = play(w1), b = play(w2);
      if (b.outcome !== FLIP[a.outcome] || b.tick !== a.tick) bad.push(`시드 ${seed}: ${a.outcome}@${a.tick} ↔ 편 바꿈 ${b.outcome}@${b.tick}`);
    }
    return bad;
  };
  assert.deepEqual(swapBad(arena(), 30), [], '3 vs 3 기본 편성 — 처리 순서만 바꿨는데 판이 거울로 안 감(시스템마다 끊어 보며 어디서 처음 어긋나는지 찾을 것)');
  const r4 = arena(); r4.arena!.teamSize = 4;
  assert.deepEqual(swapBad(r4, 20), [], '4 vs 4 기본 편성 — 처리 순서만 바꿨는데 판이 거울로 안 감');
  // ③ 같은 틱 스매싱(검) 대 관통 돌진(창): 팀만 바꿔도 결과가 거울 · 같은 틱에 막 출발한 돌진은 같은 틱 스매싱에 끊기지 않는다(⚠ 가정 — 발동 차례 = 스매싱 먼저)
  const clash = (lanceTeam: 0 | 1, lanceHp = 1) => {
    const L: K = { type: 'knightLance', disp: 'noRetreat', x: lanceTeam === 0 ? -1.6 : 1.6, z: 0, hp: lanceHp }, S: K = { type: 'knightSword', disp: 'noRetreat', x: lanceTeam === 0 ? 1.6 : -1.6, z: 0 };
    const s = scene(lanceTeam === 0 ? [L] : [S], lanceTeam === 0 ? [S] : [L], r => { r.enemyUlt!.firstUseSec = 0; });
    const lance = lanceTeam === 0 ? s.a[0] : s.b[0], sword = lanceTeam === 0 ? s.b[0] : s.a[0], ev = run(s.w, T(4.5));
    return { lance: lance.hp, sword: sword.hp, ev, id: lance.id };
  };
  const c0 = clash(0), c1 = clash(1);
  assert.ok(of(c0.ev, 'ultLand').length === 1 && of(c0.ev, 'dashStart').length === 1, '스매싱 착탄 1 · 돌진 출발 1');
  assert.equal(c0.lance, c1.lance, `팀만 바꿔도 창 기사 체력이 같다(${c0.lance} ↔ ${c1.lance})`); assert.equal(c0.sword, c1.sword, '검 기사 체력도 같다');
  for (const c of [c0, c1]) assert.equal(of(c.ev, 'dashCancel').filter(e => e.id === c.id && e.reason === 'smash').length, 0, '같은 틱에 막 출발한 돌진은 같은 틱 스매싱에 안 끊김');
  // ④ 같은 틱 스매싱에 쓰러진 창 기사 = 돌진 출발 없음(발동 취소 dead) — 팀과 무관
  for (const t of [0, 1] as const) {
    const c = clash(t, 0.05), mine = (e: SimEvent) => ('id' in e && e.id === c.id) || ('by' in e && e.type === 'deputySkill' && e.by === c.id);
    assert.ok(of(c.ev, 'death').some(e => e.id === c.id), '스매싱에 쓰러짐');
    assert.equal(c.ev.filter(e => (e.type === 'dashStart' || e.type === 'deputySkill') && mine(e)).length, 0, `쓰러진 기사는 돌진을 시작하지 않는다(창 기사 팀 ${t})`);
    assert.ok(of(c.ev, 'enemyUltEnd').some(e => e.id === c.id && e.reason === 'dead'), '발동 취소(dead)');
  }
  // ⑤ 동시 묶음 이벤트 순서: 맞격파(둘 다 체력 1 · 같은 틱 큰 휘두르기) → hit·strike 전부가 death 보다 앞(화면이 «쓰러진 뒤 휘두르는» 그림을 그리지 않게)
  {
    const s = scene([{ disp: 'saveSkill', x: -0.5, z: 0 }], [{ disp: 'saveSkill', x: 0.5, z: 0 }]), A = s.a[0], B = s.b[0];
    const sweep = s.w.rules.weapons!.enemySwordShield.seq.indexOf('sweep');
    for (const [u, o] of [[A, B], [B, A]] as const) { u.target = u.atkTarget = o.id; u.atkStep = sweep; u.atkWind = 1; u.atkCd = 60; u.patLast = 0; u.aimX = o.x; u.aimZ = o.z; u.decideAt = 99; u.hp = 1; }
    const ev = run(s.w, 1).map(e => e.type).filter(t => t === 'hit' || t === 'strike' || t === 'death');
    assert.deepEqual(ev, ['hit', 'strike', 'hit', 'strike', 'death', 'death'], `이벤트 순서(${ev.join(' ')})`);
    assert.equal(s.w.result!.outcome, 'timeout', '맞격파 = 무승부');
  }
});

test('아레나 9 — 볼트 규칙 충실도(검토 반영 2026-11-02): ① 성향은 걸음을 안 바꾼다(같은 장면 도달 시간·최고 속도) ② 라인 고수·후방 유지는 구역 밖이어도 맞붙은 적엔 반격(쫓아가기만 막음) ③ 위험 회피는 자연 교전 거리에서 물러섬 ④ 파이어볼 기준 적 = 성향 표적 ⑤ 필살기 대체 표적 = 성향 점수 ⑥ «유지» 배수가 실제로 끈질김을 만든다 ⑦ 기본 편성 여섯 칸의 성향은 모두 판에 효과가 있다', () => {
  // ① 같은 장면(12칸 떨어진 제자리 적)에서 쫓는 성향끼리 사거리 도달 틱·최고 속도가 같다 — 성향은 «언제 무엇을 고르나»만(볼트 C-Epos §1 · §2① «마음/다리» 층위 분담).
  //    옛 전방 돌파·추격 집착의 «늘 달리기»는 근접 접근을 35% 빠르게, 마법 기사는 원래 없던 최고 속도(4.26/초)를 냈다(검토 실측) → 기본 데이터에서 run 'always' 를 쓰는 성향은 없다(스위치 — 제제 확인 대기).
  for (const [k, v] of Object.entries(arena().dispositions!)) assert.notEqual(v.run, 'always', `성향 ${k} 에 run 'always' — ⚠ 볼트 C-Epos §2① 층위 분담과 부딪침(제제 확인 전엔 기본 데이터에 두지 않는다)`);
  for (const type of ['knightSword', 'knightLance', 'knightSorc']) {
    const seen = new Map<string, string>();
    for (const disp of ['saveSkill', 'duel', 'noRetreat', 'breakthrough', 'pursuit', 'evasive', 'aoe']) {
      const s = scene([{ type, disp, x: -6, z: 0 }], [{ disp: 'holdLine', x: 6, z: 0 }]), A = s.a[0], B = s.b[0], reach = type === 'knightSorc' ? 3.5 : s.w.rules.unitTypes[type].range + 0.9;
      let arrive = -1, top = 0, px = A.x;
      for (let i = 0; i < T(12) && arrive < 0; i++) { step(s.w); const v = Math.abs(A.x - px) * 60; px = A.x; if (v > top) top = v; if (d(A, B) <= reach) arrive = s.w.tick; }
      seen.set(disp, `${arrive}|${top.toFixed(6)}`);
    }
    assert.equal(new Set(seen.values()).size, 1, `${type}: 성향마다 도달 틱·최고 속도가 다르다 ${JSON.stringify([...seen])}`);
  }
  // ② 반격(arena.counter): 라인 고수 검 기사 — 앵커 밖 2.25 에서 찌르는 창 기사 · 방어형(반경 1.0)인데 곁에 붙은 검 기사 / 근접 후방 유지 — 방어형(교전 반경 1.5)인데 곁 1.75 에 붙은 검 기사.
  //    스위치를 끄면(옛 게이트) 셋 다 한 대도 못 때리고 맞기만 했다(검토 실측: 라인 고수 1:1 에서 준 피해 0 · 37초 패).
  const dealt = (ev: SimEvent[], id: number) => of(ev, 'hit').filter(h => h.src === id).reduce((a, h) => a + h.dmg, 0);
  for (const on of [true, false]) {
    const sw = (r: Rules) => { r.arena!.counter!.enabled = on; };
    const s1 = scene([{ disp: 'holdLine', x: -4, z: 0 }], [{ type: 'knightLance', disp: 'duel', x: 1, z: 0 }], sw), e1 = run(s1.w, T(8));
    const s2 = scene([{ disp: 'holdLine', x: -4, z: 0 }], [{ disp: 'duel', x: 1, z: 0 }], r => { sw(r); r.arena!.tactics!.start = 'defend'; }), e2 = run(s2.w, T(8));
    const s3 = scene([{ disp: 'holdLine', x: 0, z: 0 }, { disp: 'rearguard', x: -1.5, z: 0 }], [{ disp: 'holdLine', x: -1.5, z: 1.75 }], r => { sw(r); r.arena!.tactics!.start = 'defend'; }), e3 = run(s3.w, T(6));
    const got = [dealt(e1, s1.a[0].id), dealt(e2, s2.a[0].id), dealt(e3, s3.a[1].id)];
    if (on) {
      assert.ok(got.every(x => x > 0), `반격 켬: 셋 다 반격(${got.join(' · ')})`);
      assert.ok(of(e1, 'intent').some(e => e.id === s1.a[0].id && e.reason === 'counter'), '이유 = counter(반격)');
      assert.ok(d(s1.a[0], { x: -4, z: 0 }) < 1.0, `반격은 한 걸음 — 앵커에서 멀리 쫓아가지 않음(${d(s1.a[0], { x: -4, z: 0 }).toFixed(2)})`);
    } else assert.deepEqual(got, [0, 0, 0], `반격 끔(옛 게이트): 셋 다 맞기만 함(${got.join(' · ')})`);
  }
  { const s = scene([{ disp: 'holdLine', x: -4, z: 0 }], [{ type: 'knightSorc', disp: 'holdLine', x: -0.85, z: 0 }]); run(s.w, T(2)); assert.equal(s.a[0].mode, MODE_HOLD, '멀리서 쏘는 마법 기사(맞붙지 않음)는 구역 밖이면 안 쫓음'); }
  // ③ 위험 회피(체력 30%): 검 기사가 다가와 보통 교전 거리(중심 1.75)에서 칠 때 물러선다 · retreat.engaged 를 끄면(옛 «중심 1.5 안»만) 안 물러섬 · 대조군은 안 물러섬
  {
    const ret = (disp: string, engaged: boolean) => { const s = scene([{ disp, x: 0, z: 0, hp: 0.3 }], [{ disp: 'duel', x: 2.4, z: 0 }], r => { r.arena!.retreat.engaged = engaged; }); return of(run(s.w, T(5)), 'retreat').filter(e => e.phase === 'start').length; };
    assert.equal(ret('evasive', true), 1, '위험 회피 = 맞붙자 물러섬'); assert.equal(ret('evasive', false), 0, '옛 판정(1.5 안)이면 칼끼리 맞붙어도 못 물러섬'); assert.equal(ret('saveSkill', true), 0, '대조군');
  }
  // ④ 마법 기사 파이어볼 기준 적 = 성향이 고른 표적(caster.targetMode targetCluster — 볼트 «표적도 유틸리티 점수화»): 추격 집착 = 사거리 안 다친 C · 대조군 = 가까운 B · 무쌍 규칙(nearestCluster)이면 추격 집착도 B
  {
    const fire = (disp: string, mode?: 'nearestCluster') => {
      const s = scene([{ type: 'knightSorc', disp, x: 0, z: 0 }], [{ disp: 'holdLine', x: 2.6, z: -0.5 }, { disp: 'holdLine', x: 1.2, z: 3.25, hp: 0.9 }], mode ? r => { r.unitTypes.knightSorc.caster!.targetMode = mode; } : undefined);
      const f = of(run(s.w, T(5)), 'fireball').filter(e => e.src === s.a[0].id); assert.ok(f.length >= 1, `${disp}: 파이어볼을 쏨`);
      return f.every(e => e.anchor === s.b[1].id) ? 'C' : f.every(e => e.anchor === s.b[0].id) ? 'B' : 'mixed';
    };
    assert.equal(fire('pursuit'), 'C'); assert.equal(fire('saveSkill'), 'B'); assert.equal(fire('pursuit', 'nearestCluster'), 'B', '무쌍 F 규칙(가장 가까운 적 최우선)은 데이터로 그대로 고를 수 있다');
  }
  // ⑤ 필살기 대체 표적(성향 표적이 필살기 사거리 밖일 때) = 성향 점수 최고(결투 = 더 먼 검 기사(강적)) — 옛 규칙(가장 가까운 기사)이면 창 기사였다
  {
    const s = scene([{ disp: 'duel', x: -4, z: 0 }], [{ type: 'knightLance', disp: 'holdLine', x: -2.2, z: 0 }, { disp: 'holdLine', x: -1.5, z: 2.0 }, { disp: 'holdLine', x: 4, z: 0 }], r => { r.enemyUlt!.firstUseSec = 0; });
    const A = s.a[0]; A.target = s.b[2].id; A.decideAt = 99999;
    const u = of(run(s.w, 3), 'enemyUlt').find(e => e.id === A.id); assert.equal(u?.target, s.b[1].id, `대체 표적 = 성향 점수(${u?.target})`);
  }
  // ⑥ «현재 표적 유지» 배수(keep 축 w 에만 곱함 — 가법 여유 margin 엔 안 곱함)가 실제로 끈질김을 만든다: 배수를 빼면 더 가까운 적으로 바꾼다
  {
    const keeps = (disp: string, gap: number, strip: boolean) => { const s = scene([{ disp, x: -4, z: 0 }], [{ disp: 'holdLine', x: -3 + gap, z: 0 }, { disp: 'holdLine', x: -3, z: 0 }], strip ? r => { delete r.dispositions![disp].wMul; } : undefined); s.a[0].target = s.b[0].id; run(s.w, 2); return s.a[0].target === s.b[0].id; };
    assert.equal(keeps('duel', 8, false), true, '결투(유지 ×4) = 8칸 더 가까운 적이 와도 그대로'); assert.equal(keeps('duel', 8, true), false, '배수를 빼면 바꿈');
    assert.equal(keeps('noRetreat', 6, false), true, '후퇴 거부(유지 ×1.5) = 6칸이면 그대로'); assert.equal(keeps('noRetreat', 6, true), false, '배수를 빼면 바꿈');
  }
  // ⑦ 기본 편성 여섯 칸: 그 칸 성향을 «축 기본값» 성향(스킬 아끼기)으로 바꾸면 10판 중 3판 넘게 판이 달라진다(끝 자리·체력) — 효과 없는 칸(옛 적 마법 기사 «광역 스킬 선호» = 40/40 같은 판)을 막는다
  {
    const phys = (w: World) => w.units.map(u => `${u.x},${u.z},${u.hp}`).join(';');
    const R = arena(), ref = Array.from({ length: 10 }, (_, i) => phys(runArena(R, i + 1).world)), got: string[] = [];
    for (const team of [0, 1] as const) for (let slot = 0; slot < 3; slot++) {
      const v = arena(), k = v.arena!.teams[team][slot]; if (k.disp === 'saveSkill') continue; k.disp = 'saveSkill';
      let diff = 0; for (let s = 1; s <= 10; s++) if (phys(runArena(v, s).world) !== ref[s - 1]) diff++;
      got.push(`${R.arena!.teams[team][slot].name} ${diff}/10`);
      assert.ok(diff > 3, `팀 ${team} ${R.arena!.teams[team][slot].name}(${R.arena!.teams[team][slot].disp}): 축 기본값 성향으로 바꿔도 판이 거의 같다(${diff}/10)`);
    }
    console.log(`    기본 편성 칸별 «스킬 아끼기로 바꾸면 판이 달라진 판»: ${got.join(' · ')}`);
  }
});

test('아레나 골든 — 대표 판(시드 1 · 명령 없음) 요약이 기록과 같다(새 파일 tests/fixtures/golden-arena.json · 옛 골든 불변) — 규칙을 일부러 바꿨다면 npm run golden', () => {
  const a = runArena(arena(), 1);
  const s = { outcome: a.summary.outcome, endTick: a.summary.endTick, judged: a.world.result?.judged ?? false, stateHash: a.summary.stateHash, eventsHash: a.summary.eventsHash, counts: a.summary.counts,
    knights: a.knights.map(k => ({ id: k.id, team: k.team, name: k.name, disp: k.disp, alive: k.alive, hp: Math.round(k.hp * 1000) / 1000, kills: k.kills })), deaths: a.deaths };
  if (process.env.GOLDEN_UPDATE === '1' || !existsSync(GOLDEN)) { writeFileSync(GOLDEN, JSON.stringify(s, null, 2) + '\n'); return; }
  assert.deepEqual(s, JSON.parse(readFileSync(GOLDEN, 'utf8')), '아레나 대표 판이 바뀌었다. 의도한 규칙 변경이면 npm run golden, 아니면 회귀(버그)다.');
  assert.equal(stateHash(a.world), a.summary.stateHash);
});

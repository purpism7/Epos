// 9단계(2026-11-06) 일반기 시험 — 제제 확정 «기사 스킬 = 2종(일반기 1 + 필살기 1)» · «스킬(일반기)은 기사 머리 위에 스킬 이름 글자». 규칙 값·이름은 ⚑C(클로드 추측 — src/data/arenaBonds.json).
// 시연 덮개를 덮은 판(arenaPlayRules)만 본다 — 덮개 없는 옛 판은 옛 골든이 지킨다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { SimEvent, Unit, World } from '../src/sim/types.ts';
import { createWorld, step, stateHash } from '../src/sim/world.ts';
import { arenaKnights } from '../src/sim/arena.ts';
import { secToTicks } from '../src/sim/time.ts';
import { skillDefOf, skillSaved, skillState } from '../src/sim/systems/skill.ts';
import { arenaPlayRules, arenaRulesFrom, runArena } from '../src/game/arenaRules.ts';
import { skillSlot } from '../src/game/arenaPorts.ts';
import { ARENA_TEXT } from '../src/game/arenaText.ts';
import { ICONS } from '../src/ui/arenaIcons.ts';

const base = rulesJson as unknown as Rules;
const play = (): Rules => arenaPlayRules(base);
type K = { type?: string; disp: string; x: number; z: number };
/** 작은 장면(자리 흔들림 0 · 호응 끔 — 일반기만 본다 · 필살기 첫 사용 대기는 mut 로). */
function scene(t0: K[], t1: K[], mut?: (r: Rules) => void): { w: World; a: Unit[]; b: Unit[] } {
  const r = play(), A = r.arena!;
  const team = (ks: K[], p: string) => ks.map((k, i) => ({ type: k.type ?? 'knightSword', name: `${p}${i}`, disp: k.disp, row: 'front' as const }));
  A.teams = [team(t0, 'a'), team(t1, 'b')]; A.teamSize = Math.max(t0.length, t1.length); A.spawn.jitter = 0; A.combo!.enabled = false;
  mut?.(r);
  const w = createWorld(r, 1), a = arenaKnights(w, 0), b = arenaKnights(w, 1);
  const put = (u: Unit, k: K) => { u.x = u.px = u.anchorX = k.x; u.z = u.pz = u.anchorZ = k.z; };
  t0.forEach((k, i) => put(a[i], k)); t1.forEach((k, i) => put(b[i], k));
  return { w, a, b };
}
function run(w: World, ticks: number): SimEvent[] { const ev: SimEvent[] = []; for (let i = 0; i < ticks && !w.result; i++) { step(w, []); ev.push(...w.events); } return ev; }
const of = <K2 extends SimEvent['type']>(ev: SimEvent[], t: K2) => ev.filter(e => e.type === t) as Extract<SimEvent, { type: K2 }>[];

test('일반기 ① 쿨타임: 기사 종류마다 하나 · 개전 뒤 첫 사용 대기 전엔 안 씀 · 쓴 뒤 쿨타임 동안 다시 안 씀(간격 ≥ 쿨타임) · 맞은 적에게 데이터 값 그대로 · 상태 읽기 cool → ready · 적은 안 쓴다(스위치)', () => {
  const R = play(), S = R.arena!.skill!;
  assert.equal(S.enabled, true, '시연 덮개 기본 = 켬'); assert.deepEqual(Object.keys(S.defs).sort(), ['knightLance', 'knightSorc', 'knightSword'], '기사 3종 모두 일반기 하나');
  // 마법 기사(필살기 없음 = 아낌 없음)가 사거리 안 적에게: 첫 사용 = firstUseSec 뒤 · 간격 = 쿨타임
  const { w, a, b } = scene([{ type: 'knightSorc', disp: 'holdLine', x: -1.5, z: 0 }], [{ type: 'knightSword', disp: 'holdLine', x: 1.5, z: 0 }], r => { r.enemyUlt!.firstUseSec = 999; });
  const def = skillDefOf(w, a[0])!; assert.equal(def.id, 'iceArrow'); assert.equal(skillDefOf(w, b[0]), null, '적은 일반기 없음(enemy false)');
  assert.equal(skillState(w, a[0]).kind, 'cool', '개전 직후 = 첫 사용 대기(쿨)');
  const ev = run(w, 60 * 30), uses = of(ev, 'skill');
  assert.ok(uses.length >= 3, `30초에 ${uses.length}번`); assert.ok(uses.every(e => e.id === a[0].id && e.skill === 'iceArrow' && e.target === b[0].id), '쓴 기사·이름·표적');
  assert.ok(uses[0].t >= secToTicks(S.firstUseSec), `첫 사용 ${uses[0].t}틱 ≥ 첫 사용 대기`);
  for (let i = 1; i < uses.length; i++) assert.ok(uses[i].t - uses[i - 1].t >= secToTicks(def.cooldownSec), `간격 ${uses[i].t - uses[i - 1].t}틱 ≥ 쿨타임`);
  const hit = of(ev, 'hit').find(h => h.t === uses[0].t && h.src === a[0].id && h.kind === 'secondary'); assert.ok(hit, '일반기 타격(종류 secondary)'); assert.equal(hit!.dmg, def.dmg);
  // 쓴 직후 = 쿨(비율 1 근처) → 줄어듦
  const s2 = scene([{ type: 'knightSorc', disp: 'holdLine', x: -1.5, z: 0 }], [{ type: 'knightSword', disp: 'holdLine', x: 1.5, z: 0 }], r => { r.enemyUlt!.firstUseSec = 999; });
  let used = -1; for (let i = 0; i < 60 * 8 && used < 0; i++) { step(s2.w, []); if (s2.w.events.some(e => e.type === 'skill')) used = s2.w.tick; }
  const st = skillState(s2.w, s2.a[0]); assert.equal(st.kind, 'cool'); assert.ok(st.frac > 0.9 && st.frac <= 1); assert.equal(skillSlot(s2.w, s2.a[0]).kind, 'cool');
  step(s2.w, []); assert.ok(skillState(s2.w, s2.a[0]).frac < st.frac, '쿨 고리는 줄어든다');
});

test('일반기 ② 필살기 준비 시 아낌: 필살기가 준비됐거나 saveSec 안에 준비되면 일반기를 안 쓴다(순수 skillSaved) · 필살기가 없는 마법 기사는 안 아낀다 · 시뮬 — 필살기 준비 상태의 검 기사는 맞붙어 있어도 일반기 0 · 상태 = 아끼는 중 · 한 판 전체에서 «쓴 순간 필살기 쿨 > saveSec» 가 늘 성립', () => {
  const R = play(), S = R.arena!.skill!, save = secToTicks(S.saveSec);
  assert.equal(skillSaved(true, 0, save), true, '준비됨 = 아낌'); assert.equal(skillSaved(true, save, save), true, '곧 준비(saveSec 안) = 아낌'); assert.equal(skillSaved(true, save + 1, save), false); assert.equal(skillSaved(false, 0, save), false, '필살기 없음 = 안 아낌');
  // 검 기사 필살기를 «준비됐지만 쓸 수 없는» 상태로 고정(필살기 시작 사거리 0 — 예고가 시작되지 않는다): 맞붙어 싸워도 일반기는 안 나온다
  const hold = scene([{ disp: 'holdLine', x: -0.8, z: 0 }], [{ disp: 'holdLine', x: 0.8, z: 0 }], r => { r.enemyUlt!.firstUseSec = 0; r.enemyUlt!.range = 0; });
  const ev = run(hold.w, 60 * 12);
  assert.equal(of(ev, 'enemyUlt').length, 0, '이 장면에선 필살기 예고가 시작되지 않는다'); assert.ok(of(ev, 'hit').some(h => h.src === hold.a[0].id), '맞붙어 싸우는 중');
  assert.equal(of(ev, 'skill').length, 0, '필살기가 준비된 동안 일반기를 아낀다'); assert.equal(skillState(hold.w, hold.a[0]).kind, 'save'); assert.equal(skillSlot(hold.w, hold.a[0]).kind, 'save');
  // 대조군: 같은 장면에서 필살기가 한참 뒤(쿨 999초)면 일반기를 쓴다
  const free = scene([{ disp: 'holdLine', x: -0.8, z: 0 }], [{ disp: 'holdLine', x: 0.8, z: 0 }], r => { r.enemyUlt!.firstUseSec = 999; });
  assert.ok(of(run(free.w, 60 * 12), 'skill').length >= 1, '필살기가 멀면 일반기를 쓴다(대조군)');
  // 한 판 전체(기본 편성 · 시드 1~5): 일반기를 쓴 순간, 필살기가 있는 기사는 늘 필살기 쿨 > saveSec
  let n = 0;
  for (let seed = 1; seed <= 5; seed++) {
    const w = createWorld(play(), seed);
    while (!w.result) { step(w, []); for (const e of w.events) if (e.type === 'skill') { n++; const u = w.units[e.id]; assert.equal(u.team, 0, '적은 안 쓴다'); if (w.rules.unitTypes[u.type].enemyUlt) assert.ok(u.ultCd > save, `시드 ${seed} 틱 ${e.t}: 필살기 쿨 ${u.ultCd} > ${save}`); assert.ok(!w.enemyUlts.some(x => x.id === u.id), '필살기 예고 중엔 안 쓴다'); } }
  }
  assert.ok(n >= 10, `5판에 일반기 ${n}번`);
});

test('일반기 ③ 이름 표시·스위치·결정론: 종류마다 이름·그림이 문구 표에 있다(머리 위 글자) · 스위치 끔 = 일반기 0 · 덮개 두 스위치를 다 끄면 옛 판과 같은 해시 · 같은 시드 = 같은 해시 · 쿨 상태는 쓰였을 때만 해시에 섞인다', () => {
  const R = play(), T = ARENA_TEXT;
  for (const k of Object.keys(R.arena!.skill!.defs)) { assert.ok(T.skills[k]?.name, `일반기 이름 ${k}`); assert.ok(ICONS[T.skills[k].icon], `일반기 그림 ${k}`); }
  assert.equal(new Set(Object.keys(R.arena!.skill!.defs).map(k => T.skills[k].name)).size, 3, '이름은 서로 다르다');
  const a = runArena(R, 3), b = runArena(R, 3); assert.equal(a.summary.stateHash, b.summary.stateHash); assert.equal(a.summary.eventsHash, b.summary.eventsHash); assert.ok((a.summary.counts.skill ?? 0) >= 1);
  const off = play(); off.arena!.skill!.enabled = false; assert.equal(runArena(off, 3).summary.counts.skill ?? 0, 0, '스위치 끔 = 일반기 없음');
  const none = play(); none.arena!.skill!.enabled = false; none.arena!.combo!.enabled = false;
  const o = runArena(none, 3), old = runArena(arenaRulesFrom(base), 3); assert.equal(stateHash(o.world), stateHash(old.world), '두 스위치 끔 = 옛 판'); assert.equal(o.summary.eventsHash, old.summary.eventsHash);
});

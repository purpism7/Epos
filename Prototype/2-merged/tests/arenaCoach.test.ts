// 싸움 중 조언(2026-11-28 — src/game/arenaCoach.ts): 나은 것만 · 누를 수 있을 때만 · 솜씨가 낮으면 적게, 덜 효과적으로 · 진행 중인 판은 건드리지 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import textJson from '../src/data/arenaText.json' with { type: 'json' };
import { createWorld, step, stateHash } from '../src/sim/world.ts';
import { tacticKeys } from '../src/sim/arena.ts';
import { secToTicks } from '../src/sim/time.ts';
import { canSwitch, Coach, COACH_DATA, evaluateNow, pickBySkill, skillOf, tierOf, type CoachCfg, type Option } from '../src/game/arenaCoach.ts';
import { betterScore } from '../src/game/arenaAdvice.ts';
import { reasonFor } from '../src/game/arenaWhyNow.ts';
import type { ArenaText } from '../src/game/arenaText.ts';
import { coachMatchups, playCoached } from '../tools/coachRun.ts';

const M = new Map(coachMatchups().map(m => [m.key, m]));
const at = (key: string, seed: number, tick: number, start = 'flex') => { const w = createWorld(M.get(key)!.rules(seed, start), seed); while (w.tick < tick && !w.result) step(w, []); return w; };
const run = (c: Coach, w: ReturnType<typeof at>): Option | null => { c.clue(w); let p: Option | null = null; for (let i = 0; i < 100000 && !p; i++) { p = c.work(w, () => true); if (!c.thinking) break; } return p; };

test('조언 ① 데이터: 라디아는 솜씨가 높다(제안 2번 · 가장 좋은 것) · 낮은 리더는 1번 · 그다음 것 · 더 늦게 · 방침마다 말과 단추 글이 있다', () => {
  const hi = tierOf(skillOf('radia')), lo = tierOf(skillOf('nobody'));
  assert.ok(hi.perBattle > lo.perBattle && hi.rank < lo.rank && hi.lagSec < lo.lagSec && hi.miss < lo.miss);
  for (const k of tacticKeys(M.get('duel')!.rules(1, 'flex').arena!)) { const a = (textJson.commentary.advice as Record<string, { say: string; button: string }>)[k]; assert.ok(a.say && a.button, k); }
});

test('조언 ② 나은 것만: 낸 것은 전부 그대로 둘 때보다 승 수·남은 체력 차가 안 떨어지고 뚜렷이 낫다 · 같은 장면 = 같은 답 · 원래 세계는 그대로(결정론)', () => {
  const w = at('brutes', 11, 120), before = stateHash(w);
  const a = evaluateNow(w), b = evaluateNow(w);
  assert.deepEqual(a, b); assert.equal(stateHash(w), before, '돌려 보기는 진행 중인 판을 건드리지 않는다');
  assert.ok(a.length >= 1, '크게 밀리는 장면에는 나은 방침이 있다');
  for (const o of a) { assert.notEqual(o.key, 'flex'); assert.ok(o.got.wins >= o.base.wins && o.got.margin >= o.base.margin && betterScore(o.got, o.base, COACH_DATA.minMargin)); }
  // 돌려 본 뒤에 이어 싸워도, 안 돌려 본 판과 같다
  const x = at('brutes', 11, 120); while (!w.result) step(w, []); while (!x.result) step(x, []); assert.equal(stateHash(w), stateHash(x));
});

test('조언 ③ 나은 것이 없으면 제안이 없다(이미 이긴 것이나 다름없는 끝 무렵)', () => {
  const w = at('brutes', 13, 1320); assert.deepEqual(evaluateNow(w), []);
  const c = new Coach(1); assert.equal(run(c, w), null); assert.equal(c.count, 0);
});

test('조언 ④ 쉬는 시간에는 제안하지 않는다 · 이미 그 방침이면 떠 있던 것도 거둔다', () => {
  const w = at('volley', 11, 120); const o = run(new Coach(1), w)!; assert.ok(o);
  const c = new Coach(1);
  step(w, [{ type: 'teamTactic', tactic: o.key }]);
  assert.ok(!canSwitch(w)); assert.equal(run(c, w), null); assert.equal(c.count, 0); assert.ok(!c.thinking, '계산도 시작하지 않는다');
  assert.ok(!c.valid(w, o.key, w.tick));
  while (w.tick < w.arenaTacticCd[0] && !w.result) step(w, []);
  assert.ok(!c.valid(w, o.key, w.tick), '이미 그 방침');
  const fresh = at('volley', 11, 120); assert.ok(c.valid(fresh, o.key, fresh.tick)); assert.ok(!c.valid(fresh, o.key, fresh.tick - secToTicks(COACH_DATA.showSec)), '시간이 지나면 사라진다');
});

test('조언 ④-2 «✕»로 닫으면: 낸 수에 들어가고, 닫은 뒤 틈(gapSec) 동안은 다시 묻지 않는다', () => {
  const w = at('volley', 11, 120), c = new Coach(1); assert.ok(run(c, w)); assert.equal(c.count, 1);
  while (w.tick < 120 + secToTicks(COACH_DATA.gapSec - 2)) step(w, []);
  c.dismiss(w); const closed = w.tick; assert.equal(c.count, 1);
  while (w.tick < closed + secToTicks(COACH_DATA.gapSec) - 1 && !w.result) { c.clue(w); assert.equal(c.work(w, () => true), null); assert.ok(!c.thinking, '곧바로 다시 돌려 보지 않는다'); step(w, []); }
  step(w, []); c.clue(w); c.work(w, () => false); assert.ok(c.thinking || w.result, '틈이 지나면 다시 볼 수 있다');
});

test('조언 ④-3 까닭은 지금 판의 사실로만: 다친 아군이 있어야 «많이 다쳤어» · 사실이 없으면 까닭도 제안도 없다 · 적의 광역 궁극기가 예고된 동안엔 «파고들자»를 권하지 않는다', () => {
  const T = textJson as unknown as ArenaText, W = COACH_DATA.why, w = at('duel', 11, 1);
  const mine = w.units.filter(u => u.disp >= 0 && u.team === 0), foes = w.units.filter(u => u.disp >= 0 && u.team === 1), hp = (u: typeof mine[number]) => w.rules.unitTypes[u.type].hp;
  // 가득 찬 · 모여 있는 우리 · 수가 같고 이른 때: 방어형으로 댈 사실이 없다
  mine.forEach((u, i) => { u.x = -4; u.z = i; u.hp = hp(u); }); foes.forEach((u, i) => { u.x = 4; u.z = i; u.hp = hp(u); u.target = -1; });
  assert.equal(reasonFor(w, 'defend', W, T), null); assert.equal(reasonFor(w, 'flex', W, T), null);
  mine[0].hp = hp(mine[0]) * 0.2; const why = reasonFor(w, 'defend', W, T)!; assert.equal(why.id, 'allyHurt'); assert.ok(why.line.includes('다쳤어'));
  assert.equal(reasonFor(w, 'attack', W, T)!.id, 'foeShooter');
  foes[1].hp = hp(foes[1]) * 0.2; assert.equal(reasonFor(w, 'attack', W, T)!.id, 'foeHurt');
  w.enemyUlts.push({ id: foes[0].id } as (typeof w.enemyUlts)[number]); assert.equal(reasonFor(w, 'attack', W, T), null);
  const c = new Coach(1); const o: Option = { key: 'attack', base: { wins: 0, margin: 0, n: 4 }, got: { wins: 4, margin: 0.9, n: 4 } };
  assert.deepEqual(c.eligible(w, [o]), [], '이득이 커도 까닭이 없으면 내지 않는다');
});

test('조언 ④-4 따른 방침의 정반대는 이득이 훨씬 클 때만 다시 권한다', () => {
  const w = at('duel', 11, 1), u = w.units.find(x => x.disp >= 0 && x.team === 0)!; u.hp = w.rules.unitTypes[u.type].hp * 0.2;
  const o = (gain: number): Option => ({ key: 'defend', base: { wins: 1, margin: 0, n: 4 }, got: { wins: 2, margin: gain, n: 4 } });
  const c = new Coach(1); assert.equal(c.eligible(w, [o(0.15)]).length, 1);
  c.accept('attack'); assert.equal(c.eligible(w, [o(0.15)]).length, 0); assert.equal(c.eligible(w, [o(COACH_DATA.reverseMargin + 0.01)]).length, 1);
  c.begin(); assert.equal(c.eligible(w, [o(0.15)]).length, 1, '새 판에는 잊는다');
});

test('조언 ⑤ 솜씨가 낮으면 고른 것의 효과가 같거나 낮다 — 그래도 «나은 것» 안에서만', () => {
  const hi = tierOf(1), lo = tierOf(0); let n = 0, strictly = 0;
  for (const [key, seed, tick] of [['volley', 11, 1020], ['brutes', 11, 120], ['brutes', 11, 420], ['volley', 11, 420]] as const) {
    const list = evaluateNow(at(key, seed, tick)); if (!list.length) continue; n++;
    const a = pickBySkill(list, hi)!, b = pickBySkill(list, lo)!;
    assert.ok(b.got.wins < a.got.wins || (b.got.wins === a.got.wins && b.got.margin <= a.got.margin), `${key} ${seed}`); assert.ok(list.includes(b));
    if (b.key !== a.key) strictly++;
  }
  assert.ok(n >= 2 && strictly >= 1, `${n}장면 · 다른 것을 고른 장면 ${strictly}`); assert.equal(pickBySkill([], lo), null);
});

test('조언 ⑥ 실제 흐름(상대 16 × 시드 4): 제안은 누를 수 있을 때만·지금과 다른 방침만 · 한 판 상한 · 낮은 솜씨가 더 적다 · 따르면 평균은 나아진다', () => {
  // «해로운 제안»: 낼 때의 잣대로는 0(②). 그러나 어림이라 실제로 따른 뒤 진 판이 드물게 나온다(10시드 480판 재기: 라디아 제안 143판 중 이김→짐 5) — 여기서는 그 몫이 늘지 않는지 본다.
  const C: CoachCfg = COACH_DATA; let hiN = 0, loN = 0, lost = 0, before = 0, after = 0;
  for (const m of coachMatchups()) for (const seed of [11, 12, 13, 14]) {
    const R = m.rules(seed, 'flex'), off = playCoached(R, seed, 1, false, { ...C, tiers: [{ min: 0, perBattle: 0, rank: 0, miss: 0, lagSec: 0 }] });
    const hi = playCoached(R, seed, skillOf('radia'), true), lo = playCoached(R, seed, C.defaultSkill, true);
    for (const [r, s] of [[hi, skillOf('radia')], [lo, C.defaultSkill]] as const) { assert.ok(r.shown.length <= tierOf(s).perBattle); for (const x of r.shown) { assert.ok(x.canPress && !x.wasCur, `${m.key} ${seed}`); } }
    assert.equal(off.shown.length, 0);
    hiN += hi.shown.length; loN += lo.shown.length; if (hi.shown.length) { before += off.margin; after += hi.margin; if (off.win && !hi.win) lost++; }
  }
  assert.ok(hiN >= 3, `제안 ${hiN}`); assert.ok(loN <= hiN, `낮음 ${loN} ≤ 높음 ${hiN}`);
  assert.ok(after >= before, `남은 체력 차 합 ${before.toFixed(2)} → ${after.toFixed(2)}`); assert.ok(lost <= 2, `뒤집혀 진 판 ${lost}`);
});

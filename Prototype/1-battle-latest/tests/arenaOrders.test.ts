// [전투] 다듬기 2026-11-16 — 방침을 누른 직후 «누구에게 어떤 효과인지»(src/game/arenaOrders.ts — 순수): 지어낸 반응 없이 시뮬 이벤트만 읽는지 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { SimEvent } from '../src/sim/types.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { arenaKnights } from '../src/sim/arena.ts';
import { secToTicks } from '../src/sim/time.ts';
import { arenaRulesFrom } from '../src/game/arenaRules.ts';
import { ARENA_TEXT } from '../src/game/arenaText.ts';
import { defaultFormation, formationRules } from '../src/game/arenaFormation.ts';
import { OrderTracker } from '../src/game/arenaOrders.ts';
import { DEFAULT_VIEW } from '../src/game/present.ts';

const base = rulesJson as unknown as Rules, arena0 = arenaRulesFrom(base), cfg = DEFAULT_VIEW.arena.orders;

test('지시 ① 꾸민 이벤트: 받은 기사 = 그때 살아 있던 내 기사 · 의도가 바뀌면 «바꿨다» · 표적만 바뀌면 «표적 바꿈» · 끝까지 그대로면 창이 닫힐 때 «그대로» · 한 지시에 기사당 한 번 · 적의 방침은 안 센다', () => {
  const R = formationRules(base, { ...defaultFormation(arena0), seed: 3 }, ARENA_TEXT), w = createWorld(R, 3), mine = arenaKnights(w, 0).map(u => u.id), foe = arenaKnights(w, 1)[0].id;
  assert.equal(mine.length, 3);
  const tr = new OrderTracker(cfg); tr.begin(w);
  const win = secToTicks(cfg.windowSec);
  const ev = (list: SimEvent[], now: number) => tr.feed(list, now);
  assert.equal(ev([{ t: 10, type: 'teamTactic', team: 1, tactic: 'attack' }], 10).started, null, '적의 방침');
  const a = ev([{ t: 100, type: 'teamTactic', team: 0, tactic: 'attack' }, { t: 100, type: 'intent', id: mine[0], mode: 'engage', target: foe, reason: 'backline' }], 100);
  assert.deepEqual(a.started, { t: 100, tactic: 'attack', ids: mine }); assert.deepEqual(a.reacts.map(r => [r.id, r.kind, r.reason]), [[mine[0], 'changed', 'backline']]);
  const b = ev([{ t: 110, type: 'intent', id: mine[0], mode: 'engage', target: foe, reason: 'weakest' }, { t: 112, type: 'intent', id: mine[1], mode: 'engage', target: foe, reason: 'nearest' }], 112);
  assert.deepEqual(b.reacts.map(r => [r.id, r.kind]), [[mine[1], 'retarget']], '기사당 한 번 · 표적만 바뀜');
  assert.equal(ev([], 100 + win - 1).reacts.length, 0, '창이 아직 열려 있다');
  const c = ev([], 100 + win);
  assert.deepEqual(c.reacts.map(r => [r.id, r.kind]), [[mine[2], 'keep']], '끝까지 그대로');
  assert.equal(tr.live(100 + win).length, 3); assert.equal(tr.live(100 + win + secToTicks(cfg.showSec) + 1).length, 0, 'showSec 뒤엔 내린다');
  // 쓰러진 기사는 받지도 답하지도 않는다
  ev([{ t: 500, type: 'death', id: mine[2], by: foe } as SimEvent], 500);
  const d = ev([{ t: 600, type: 'teamTactic', team: 0, tactic: 'defend' }], 600); assert.deepEqual(d.started!.ids, [mine[0], mine[1]]);
  assert.deepEqual(ev([], 600 + win).reacts.map(r => r.kind), ['keep', 'keep']); assert.equal(tr.orders.length, 2);
});

test('지시 ② 실제 판(시드 1~6): 방침을 바꾸면 그 틱에 지시가 잡히고, 살아 있는 내 기사는 저마다 한 번씩 답한다(바꿨다 / 표적 바꿈 / 그대로) — 세계는 읽기만', () => {
  let orders = 0, reacts = 0, kinds = new Set<string>();
  for (let seed = 1; seed <= 6; seed++) {
    const R = formationRules(base, { ...defaultFormation(arena0), seed }, ARENA_TEXT), w = createWorld(R, seed), tr = new OrderTracker(cfg); tr.begin(w);
    const seen = new Map<string, number>(); let g = 0;
    while (!w.result && g++ < 100000) {
      step(w, w.tick === 240 ? [{ type: 'teamTactic', tactic: 'attack' }] : w.tick === 240 + secToTicks(7) ? [{ type: 'teamTactic', tactic: 'defend' }] : []);
      const out = tr.feed(w.events, w.tick);
      if (out.started) { orders++; assert.equal(out.started.t, w.tick - 1 <= out.started.t ? out.started.t : -1, '누른 틱'); for (const id of out.started.ids) assert.equal(w.units[id].team, 0); }
      for (const r of out.reacts) { reacts++; kinds.add(r.kind); const key = `${tr.orders.length}:${r.id}`; seen.set(key, (seen.get(key) ?? 0) + 1); assert.equal(w.units[r.id].team, 0); }
    }
    for (const n of seen.values()) assert.equal(n, 1, '한 지시에 기사당 한 번');
  }
  assert.ok(orders >= 6, `지시 ${orders}번`); assert.ok(reacts >= orders, `반응 ${reacts}건`); assert.ok(kinds.size >= 2, `반응 종류 ${[...kinds].join('·')}`);
});

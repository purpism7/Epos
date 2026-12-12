// 던전 무리 고르기(추측판 2단계 2026-11-16 — src/game/dungeonGen.ts): 같은 판 번호 = 같은 무리(결정론) · 판마다 달라진다 · 규칙 검사를 통과하는 명단 · 적 칸 · «예상»이 세팅에 따라 움직인다.
import test from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { moveSlot, specPlacedRules } from '../src/game/arenaFormation.ts';
import { TACTICS_DATA } from '../src/game/arenaTactics.ts';
import { createWorld } from '../src/sim/world.ts';
import { addFoeTypes, encounterFor, foeCells, FOES_DATA, simOdds } from '../src/game/dungeonGen.ts';

const base = rulesJson as unknown as Rules;
const withFoes = (key: string, place: Parameters<typeof specPlacedRules>[2] = () => {}): Rules => {
  const R = addFoeTypes(specPlacedRules(base, () => {}, place)), t = Object.values(FOES_DATA.templates).flat().find(x => x!.key === key)!;
  R.arena!.teams[1] = t.foes.map(([type, name, disp, row, z], i) => ({ type, name: `${name}${i}`, disp: disp.startsWith('@') ? 'duel' : disp, row, z })); R.arena!.teamSize = Math.max(3, t.foes.length);
  return R;
};

test('무리 ①: 같은 판 번호 · 같은 칸 = 같은 무리 · 판 번호가 다르면 전투 칸의 무리가 달라진다(20판에 틀 3종 이상) · 전투 칸이 아니면 없음', () => {
  assert.deepEqual(encounterFor('battle', 3, 1, 1), encounterFor('battle', 3, 1, 1));
  const keys = new Set<string>(); for (let run = 1; run <= 20; run++) keys.add(encounterFor('battle', run, 1, 1)!.key);
  assert.ok(keys.size >= 3, `틀 ${[...keys].join(',')}`);
  assert.equal(encounterFor('rest', 1, 4, 1), null); assert.equal(encounterFor('treasure', 1, 6, 1), null);
  const disps = new Set<string>(); for (let run = 1; run <= 30; run++) for (const f of encounterFor('elite', run, 2, 1)!.foes) disps.add(f.disp);
  assert.ok(disps.size >= 4, '정예 칸의 적 기사 성향이 판마다 다르다');
});
test('무리 ②: 스테이지가 오르면 하나씩 더(최대 2) · 연습 칸은 안 늘어난다 · 같은 이름엔 번호 · 모든 틀이 세계를 만든다(규칙 검사 통과)', () => {
  const n = (stage: number) => encounterFor('battle', 5, 1, stage)!.foes.length;
  const mx = FOES_DATA.stageExtra.max;   // [전투] 다듬기 2차: 덧붙임 상한은 데이터(지금 1)
  assert.equal(n(2), n(1) + Math.min(1, mx)); assert.equal(n(3), n(1) + Math.min(2, mx)); assert.equal(n(9), n(1) + mx);
  assert.equal(encounterFor('practice', 5, 0, 9)!.foes.length, encounterFor('practice', 5, 0, 1)!.foes.length);
  for (const [kind, list] of Object.entries(FOES_DATA.templates)) for (let i = 0; i < list!.length; i++) {
    let enc = null; for (let run = 1; run < 200 && !enc; run++) { const e = encounterFor(kind as 'battle', run, 1, 3)!; if (e.key === list![i].key) enc = e; }
    assert.ok(enc, `${kind}/${list![i].key} 가 나온다`);
    const names = enc.foes.map(f => f.name); assert.equal(new Set(names).size, names.length);
    const R = addFoeTypes(specPlacedRules(base)); R.arena!.teams[1] = enc.foes; R.arena!.teamSize = Math.max(3, enc.foes.length);
    const w = createWorld(R, 1); assert.equal(w.units.filter(u => u.team === 1 && u.disp >= 0).length, enc.foes.length);
  }
  assert.equal(addFoeTypes(specPlacedRules(base)).unitTypes.mobArcher.enemyUlt, undefined, '잡몹 궁수는 궁극기 없음');
});
test('무리 ③: 적 칸 — 적 수만큼 · 앞줄은 최전열/전열 · 뒷줄은 후열/최후열 · 보스 표시', () => {
  const R = addFoeTypes(specPlacedRules(base)), enc = encounterFor('boss', 1, 7, 3)!, at = foeCells(TACTICS_DATA, R, enc.foes, () => 't');
  assert.equal(at.size, enc.foes.length);
  assert.equal([...at.values()].filter(c => c.boss).length, 1);
  const col = (k: string) => Number(k.split(':')[0]), front = TACTICS_DATA.columns.findIndex(c => c.key === 'front');
  for (const [k, c] of at) { const f = enc.foes.find(x => x.name === c.name)!; assert.equal(col(k) >= front, f.row === 'front', `${c.name} ${k}`); }
});
test('무리 ④: «예상»은 실제로 돌린 값 — 같은 세팅 = 같은 값 · «보스와 호위»는 기본 칸이면 불리, 포치를 후열(노르테 곁)로 옮기면 나아진다(세팅이 결과를 바꾼다)', () => {
  const a = simOdds(withFoes('bossGuard'), 11), b = simOdds(withFoes('bossGuard'), 11);
  assert.deepEqual(a, b);
  const moved = simOdds(withFoes('bossGuard', st => { moveSlot(st, 0, 'rear', 1); }), 11);
  assert.ok(moved.wins > a.wins && moved.margin > a.margin, `기본 ${a.wins}/${a.n}(${a.margin.toFixed(2)}) → 옮김 ${moved.wins}/${moved.n}(${moved.margin.toFixed(2)})`);
  assert.notEqual(moved.cls, 'bad');
  assert.equal(simOdds(withFoes('few'), 11).cls, 'good');
});

import { DUNGEON_DATA, gearBonus, newRun } from '../src/game/arenaDungeon.ts';
import { TOWN_DATA } from '../src/game/town.ts';
test('무리 ⑤(2단계): 장비의 실제 효과 — 옛 던전 데이터는 «표시만»(효과 0) · 영지 데이터(gear)를 덮으면 입은 장비의 공격·체력 비율 합 · 한 기사 최대치가 작다(공격 ≤ 15% · 체력 ≤ 20%)', () => {
  const run = { ...newRun(), equip: { 0: { weapon: 'sword2', armor: 'armor2', ring: 'ring2' }, 1: { weapon: 'sword1' } } };
  assert.deepEqual(gearBonus(DUNGEON_DATA, run, 0), { atk: 0, hp: 0 });
  const DD = JSON.parse(JSON.stringify(DUNGEON_DATA)) as typeof DUNGEON_DATA; for (const it of DD.items) Object.assign(it, TOWN_DATA.gear[it.key] ?? {});
  for (const it of DD.items) assert.ok(TOWN_DATA.gear[it.key] && !it.effect.includes('표시만'), `${it.key} 에 실제 효과 글`);
  const g = gearBonus(DD, run, 0); assert.ok(Math.abs(g.atk - 0.14) < 1e-9 && Math.abs(g.hp - 0.16) < 1e-9);
  assert.ok(g.atk <= 0.15 && g.hp <= 0.2); assert.deepEqual(gearBonus(DD, run, 1), { atk: 0.05, hp: 0 }); assert.deepEqual(gearBonus(DD, run, 2), { atk: 0, hp: 0 });
});

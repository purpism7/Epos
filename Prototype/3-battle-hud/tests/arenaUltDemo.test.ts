// 궁극기 예시 장면(2026-11-29 — src/game/arenaUltDemo.ts): 그림이 규칙과 맞는가 — 맞는 대상은 시뮬의 판정 함수와 같고, 규칙 값을 바꾸면 모양과 결과가 따라 바뀐다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { createWorld, stateHash } from '../src/sim/world.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { dashTargets, dashEnd } from '../src/sim/systems/dash.ts';
import { ultDemo, type UltDemo } from '../src/game/arenaUltDemo.ts';

const R = specPlacedRules(rulesJson as unknown as Rules), FOES = ['foeFighter', 'foeLancer', 'foeArcher'], KNIGHTS = ['pochi', 'radia', 'norte'];
const defOf = (r: Rules, t: string) => r.deputy.skills.find(k => k.id === r.unitTypes[t].enemyUlt)!;
const clone = (r: Rules) => JSON.parse(JSON.stringify(r)) as Rules;
const inShape = (r: Rules, d: UltDemo): boolean[] => d.units.map((u, i) => {
  if (u.team === 0) return false; const p = d.frames[0][i], S = d.shape;
  if (S.kind === 'circle') return (p.x - S.x) * (p.x - S.x) + (p.z - S.z) * (p.z - S.z) <= S.r * S.r;
  const w = createWorld(r, 1), me = w.units.find(x => x.disp >= 0 && x.team === 0)!; me.x = S.x0; me.z = S.z0;
  const foes = w.units.filter(x => x.disp >= 0 && x.team === 1); foes.forEach((f, k) => { const q = d.frames[0][k + 1]; f.x = q.x; f.z = q.z; f.type = d.units[k + 1].type; });
  const def = defOf(r, d.units[0].type), end = dashEnd(w, me, def, S.x1, S.z1)!;
  return dashTargets(w, me, def, end).includes(foes[i - 1].id);
});

test('예시 ① 기사 셋: 모양의 크기는 규칙 값 그대로 · 맞는 대상은 규칙의 판정(원 안 · 돌진 판정 함수)과 같다 · 바깥의 하나는 안 맞는다', () => {
  for (const t of KNIGHTS) {
    const d = ultDemo(R, t, FOES)!, def = defOf(R, t); assert.ok(d, t); assert.equal(d.skill, def.id);
    if (d.shape.kind === 'circle') assert.equal(d.shape.r, def.radius); else { assert.equal(d.shape.half, def.radius); assert.equal(d.shape.endR, def.endRadius); assert.ok(d.shape.x1 - d.shape.x0 <= def.range); }
    const hit = d.units.map(u => u.hit);
    assert.deepEqual(hit, inShape(R, d), t); assert.deepEqual(hit, [false, true, true, false], t);
    assert.ok(d.hitSec >= d.goSec - 1 / 60 && d.lenSec > 2 && d.lenSec < 3.6, `${t} ${d.hitSec} ${d.lenSec}`);
  }
});

test('예시 ② 규칙을 바꾸면 그림도 바뀐다: 범위를 키우면 원이 커지고 · 밀침을 키우면 더 밀리고 · 가벼운 표적(몬스터)은 뜬다', () => {
  const big = clone(R); defOf(big, 'radia').radius = 3; assert.equal((ultDemo(big, 'radia', FOES)!.shape as { r: number }).r, 3);
  const pushed = (d: UltDemo) => { const a = d.frames[0][2], b = d.frames[d.frames.length - 1][2]; return Math.hypot(b.x - a.x, b.z - a.z); };
  const hard = clone(R); defOf(hard, 'radia').knockback *= 4; assert.ok(pushed(ultDemo(hard, 'radia', FOES)!) > pushed(ultDemo(R, 'radia', FOES)!) * 2);
  const mobs = clone(R); mobs.unitTypes.light = { ...clone(R).unitTypes.foeFighter, mass: 1 };
  assert.ok(ultDemo(mobs, 'radia', ['light'])!.frames.some(f => f[1].air), '가벼우면 뜬다'); assert.ok(!ultDemo(R, 'radia', FOES)!.frames.some(f => f[1].air), '기사는 무거워 뜨지 않는다');
});

test('예시 ②-2 시전자의 움직임도 규칙 그대로: 범위 궁극기(내려치기·화살비)는 노린 곳으로 옮겨 가서 터지고, 돌진은 길 끝까지 달린다', () => {
  for (const t of KNIGHTS) {
    const d = ultDemo(R, t, FOES)!, end = d.shape.kind === 'circle' ? d.frames[Math.round(d.goSec * 60)][0] : d.frames[d.frames.length - 1][0], to = d.shape.kind === 'circle' ? d.shape : { x: d.shape.x1, z: d.shape.z1 };
    assert.ok(Math.hypot(end.x - to.x, end.z - to.z) < 0.6, `${t} ${end.x} ${to.x}`); assert.ok(end.x - d.frames[0][0].x > 1.5);
  }
});

test('예시 ③ 규칙·진행 중인 판은 건드리지 않는다 · 궁극기가 없으면 예시도 없다 · 같은 입력 = 같은 장면', () => {
  const before = JSON.stringify(R), w = createWorld(R, 7), h = stateHash(w);
  assert.deepEqual(ultDemo(R, 'norte', FOES), ultDemo(R, 'norte', FOES));
  assert.equal(JSON.stringify(R), before); assert.equal(stateHash(w), h);
  const none = clone(R); delete none.unitTypes.radia.enemyUlt; assert.equal(ultDemo(none, 'radia', FOES), null);
});

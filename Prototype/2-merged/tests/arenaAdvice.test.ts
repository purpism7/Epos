// [전투] 다듬기 2차 2026-11-16 — 진 판의 처방을 숫자로 고르기(src/game/arenaAdvice.ts): 처방대로 하면 «처방을 고를 때 안 쓴 시드»에서도 승 수가 오르는지 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { moveSlot, specPlacedRules } from '../src/game/arenaFormation.ts';
import { runArena } from '../src/game/arenaRules.ts';
import { addFoeTypes, FOES_DATA } from '../src/game/dungeonGen.ts';
import { adviceSeeds, adviseBySim, betterScore, policyCands, scoreRules, type AdviceCand } from '../src/game/arenaAdvice.ts';

const base = rulesJson as unknown as Rules, LABEL = { attack: '공격형', defend: '방어형', flex: '유연형' };
const tpl = (key: string) => Object.values(FOES_DATA.templates).flat().find(t => t!.key === key)!;
const rulesOf = (key: string, policy: string, place: Parameters<typeof specPlacedRules>[2] = () => {}): Rules => {
  const R = addFoeTypes(specPlacedRules(base, () => {}, place)), A = R.arena!;
  A.teams[1] = tpl(key).foes.map(([type, name, disp, row, z], i) => ({ type, name: `${name}${i}`, disp, row, z })); A.teamSize = Math.max(3, A.teams[1].length); A.tactics!.start = policy;
  return R;
};
const cands = (key: string, policy: string): AdviceCand[] => [
  ...policyCands(rulesOf(key, policy), LABEL),
  { key: 'forward:1', kind: 'forward', label: '라디아', rules: rulesOf(key, policy, st => { moveSlot(st, 1, 'frontmost', 2); }) },
  { key: 'back:0', kind: 'back', label: '포치', rules: rulesOf(key, policy, st => { moveSlot(st, 0, 'rear', 1); }) },
];

test('처방 ① 고르는 법: 더 나은 것만(승 수 → 남은 체력 차) · 같은 시드면 같은 답 · 재는 시드는 그 판의 시드와 다르다 · 방침 후보 = 지금 방침 말고 · 나은 것이 없으면 없다고', () => {
  assert.ok(betterScore({ wins: 2, margin: 0, n: 3 }, { wins: 1, margin: 0.9, n: 3 }, 0.1)); assert.ok(betterScore({ wins: 2, margin: 0.3, n: 3 }, { wins: 2, margin: 0.1, n: 3 }, 0.1));
  assert.ok(!betterScore({ wins: 2, margin: 0.15, n: 3 }, { wins: 2, margin: 0.1, n: 3 }, 0.1), '조금 나은 것은 권하지 않는다'); assert.ok(!betterScore({ wins: 1, margin: 0.9, n: 3 }, { wins: 2, margin: 0, n: 3 }, 0.1));
  assert.ok(!adviceSeeds(77, 3).includes(77)); assert.equal(new Set(adviceSeeds(77, 3)).size, 3);
  const R = rulesOf('volley', 'attack'), pc = policyCands(R, LABEL);
  assert.deepEqual(pc.map(c => c.key).sort(), ['policy:defend', 'policy:flex']); assert.equal(R.arena!.tactics!.start, 'attack', '원래 규칙은 그대로'); assert.equal(pc[0].rules.arena!.tactics!.start !== 'attack', true);
  const a = adviseBySim(R, cands('volley', 'attack'), 13), b = adviseBySim(R, cands('volley', 'attack'), 13);
  assert.deepEqual(a, b, '같은 시드 = 같은 처방');
  assert.equal(adviseBySim(R, [], 13).advice, null); assert.equal(adviseBySim(R, [{ key: 'same', kind: 'policy', label: '같음', rules: R }], 13).advice, null, '지금과 같은 세팅은 권하지 않는다');
});

test('처방 ② 숫자 검증(실제 무리 · 진 판마다): 처방대로 하면 처방을 고를 때 안 쓴 시드 8판에서 승 수가 떨어지지 않고, 모두 합치면 오른다', () => {
  const HOLD = Array.from({ length: 8 }, (_, i) => 5001 + i * 7);
  let n = 0, before = 0, after = 0, down = 0;
  for (const [key, policy] of [['volley', 'attack'], ['raiders', 'attack'], ['brutes', 'defend'], ['volley', 'flex']] as const) for (let seed = 11; seed <= 16; seed++) {
    const R = rulesOf(key, policy); if (runArena(R, seed).summary.outcome === 'win') continue;
    const cs = cands(key, policy), { advice } = adviseBySim(R, cs, seed); if (!advice) continue;
    const b = scoreRules(R, HOLD).wins, a = scoreRules(cs.find(c => c.key === advice.key)!.rules, HOLD).wins;
    n++; before += b; after += a; if (a < b - 1) down++;
    assert.ok(advice.got.wins > advice.base.wins || advice.got.margin >= advice.base.margin + 0.1, '고를 때의 근거');
  }
  assert.ok(n >= 5, `처방 ${n}건`); assert.equal(down, 0, '뚜렷이 떨어진 처방 없음');
  assert.ok(after >= before + n, `처방 전 ${before} → 후 ${after}(${n}건 × 8판) — 한 건에 한 판 넘게 오른다`);
});

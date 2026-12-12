// 명세 기준 구현(src/sim/judge.ts) ↔ 실제 아레나 시뮬(systems/disposition.ts) 대조 — 명세 맞춤 판(세 인물 + 적 3) 실전에서.
// 매 틱 «판단 직전 세계»를 명세 state 꼴로 옮겨 1→4단계를 돌리고, 시뮬이 그 틱에 낸 의도(intent 이벤트)와 행동·표적·이유가 같은지 본다.
// 스킬(액티브·궁극기)은 v0 에서 판단과 따로 돌아(skill.ts · enemyUlt.ts) 여기선 뺀다. 보호 우선의 «지킴»(guard)은 v0 가 표적을 잡아 둔 채 지키므로 행동·이유만 견준다.
import test from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { World } from '../src/sim/types.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { attackRange, dispositionName, isRanged, MODE_RETREAT, REASONS, tacticKeys } from '../src/sim/arena.ts';
import { secToTicks } from '../src/sim/time.ts';
import { generate, holdOrFire, jRulesFrom, perceive, score, type JState } from '../src/sim/judge.ts';

const R = specPlacedRules(rulesJson as unknown as Rules), J = jRulesFrom(R), A = R.arena!;   // 2차: 화면과 같은 판(팀 전술 기본 칸)
const missionKeys = Object.keys(A.missions ?? {});
function jState(w: World): JState {
  const tick = w.tick + 1, sec = secToTicks(A.retreat.sec, 1), tk = tacticKeys(A);
  return { tick, timeLeftFrac: 1 - tick / w.ticks.battle, field: { halfW: R.battle.halfW, halfD: R.battle.halfD }, policy: [tk[w.arenaTactic[0]] ?? 'flex', tk[w.arenaTactic[1]] ?? 'flex'], rngDraws: 0,
    knights: w.units.filter(u => u.disp >= 0).map(u => { const ut = R.unitTypes[u.type]; return {
      id: u.id, team: u.team, key: u.type, branch: ut.branch, disposition: dispositionName(R, u.disp), mission: u.mission >= 0 ? missionKeys[u.mission] : null, stats: { judgment: ut.stats?.judgment ?? 10 },
      hp: u.state === 'dead' ? 0 : u.hp, hpMax: ut.hp, pos: [u.x, u.z], anchor: [u.anchorX, u.anchorZ], meleeRange: ut.range, attackRange: attackRange(ut), radius: ut.radius, ranged: isRanged(ut),
      targetId: u.target, lastReason: u.why >= 0 ? REASONS[u.why] : null, decideAt: 0, retreatCdUntil: u.retreatCd,
      retreating: u.retreatUntil > tick && u.retreatUntil - sec < tick, active: null, ult: null } as JState['knights'][number]; }) };
}
const MODE_TO: Record<string, string> = { engage: 'attack', hold: 'stay', guard: 'stay', rear: 'stay', retreat: 'retreat' };

test('대조 — 명세 맞춤 판 시드 1~6: 시뮬이 낸 의도마다 명세 구현의 1→4단계 결정(행동·표적·이유)이 같다', () => {
  let n = 0; const bad: string[] = [];
  for (let seed = 1; seed <= 6; seed++) {
    const w = createWorld(R, seed);
    while (!w.result) {
      const st = jState(w), wasRet = new Set(w.units.filter(u => u.mode === MODE_RETREAT).map(u => u.id));
      step(w, []);
      for (const e of w.events) {
        if (e.type !== 'intent' || wasRet.has(e.id)) continue;
        const k = st.knights.find(x => x.id === e.id)!, pol = J.policies?.[st.policy[k.team]] ?? {}, p = perceive(st, k.id, J);
        const d = holdOrFire(score(generate(p, k, J, pol), p, k, J, pol), p, k, J);
        n++;
        const want = `${MODE_TO[e.mode]}/${e.mode === 'guard' ? '-' : e.target}/${e.reason}`, got = `${d.action}/${e.mode === 'guard' ? '-' : d.targetId}/${d.reason}`;
        if (want !== got) bad.push(`시드 ${seed} 틱 ${w.tick} 기사 ${e.id}: 시뮬 ${want} · 명세 ${got}`);
      }
    }
  }
  assert.ok(n > 50, `견준 의도 ${n}개`);
  assert.deepEqual(bad.slice(0, 8), [], `어긋남 ${bad.length}/${n}`);
});

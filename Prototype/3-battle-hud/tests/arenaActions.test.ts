// v0 아레나 화면 4단계 «행동 보기» 시험(브라우저 없이 — 2026-11-03 · 경험 대장 2-8 Human Gate 1회차 HG-2 «기사 하나의 행동들이 뭐가 있고, 왜 그 행동을 하는지»):
//   ① 성향 10종 × 종류 3 의 행동 줄이 빠짐없이 만들어지고(그림·이름·«언제» 모두 있음 · {자리표시} 남지 않음) · 실제 판에서 시뮬이 낸 의도(intent 이벤트)가 전부 그 성향의 줄 안에 있다(«빠짐없이»의 실측)
//   ② 축 가중치(dispWeights)가 시뮬 weightsOf 와 같다(전술 바꿔도) · 조건 문구에 arena.json·rules.json 값이 들어가고, 규칙을 바꾸면 문구도 바뀐다(수치 박아 넣기 없음 ★7)
//   ③ «지금 고른 행동» = intent 이벤트의 mode·reason 과 같은 줄 하나 · 필살기 줄(마법 기사 = 없음 · 아끼는 중 = 무엇을 기다리는지 · 쓰는 중 = 지금)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { SimEvent } from '../src/sim/types.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { arenaKnights, dispositionName, tacticKeys, teamTacticOf } from '../src/sim/arena.ts';
import { weightsOf } from '../src/sim/systems/disposition.ts';
import { arenaRulesFrom } from '../src/game/arenaRules.ts';
import { ARENA_TEXT } from '../src/game/arenaText.ts';
import { defaultFormation, formationRules, type Formation } from '../src/game/arenaFormation.ts';
import { actionKey, actionRows, actionsModel, dispWeights, ultCondition, ultWaiting } from '../src/game/arenaActions.ts';
import { ultView } from '../src/game/arenaStats.ts';
import { ICONS } from '../src/ui/arenaIcons.ts';

const base = rulesJson as unknown as Rules;
const arena0 = arenaRulesFrom(base);
const T = ARENA_TEXT;
const DISPS = Object.keys(arena0.dispositions!), TYPES = Object.keys(T.types).filter(k => !!arena0.unitTypes[k]);   // 명세 맞춤 판의 인물 종류는 옛 판 규칙에 없다(2026-11-16)
const clone = <X,>(o: X): X => JSON.parse(JSON.stringify(o)) as X;
const formation = (patch: Partial<Formation> = {}): Formation => ({ ...defaultFormation(arena0), ...patch });
/** 아군 세 칸의 성향을 (3j + 칸) 번째로 돌려 10 편성이면 성향 10 × 종류 3(검·창·마법 = 칸 0·1·2)이 꼭 한 번씩 나온다(3 과 10 은 서로소). 적 = 거울. */
function rotated(j: number, seed: number): Formation {
  const f = formation({ enemy: 'mirror', seed });
  f.ally = f.ally.map((s, i) => ({ ...s, disp: DISPS[(3 * j + i) % DISPS.length] }));
  return f;
}
const PLACEHOLDER = /\{\w+\}/;

test('행동 보기 1 — 성향 10종 × 종류 3: 줄이 빠짐없이(그림·이름·«언제» · 자리표시 없음 · 첫 줄 간다 · 끝 줄 물러선다 · 후퇴 거부 = «이 성향은 안 함» 회색) · 성향마다 있어야 할 줄 · 실제 판의 의도가 전부 줄 안에', () => {
  const keysOf = (d: string, t: string) => actionRows(arena0, d, t, null, T).map(r => r.key);
  for (const d of DISPS) for (const t of TYPES) {
    const rows = actionRows(arena0, d, t, null, T);
    assert.ok(rows.length >= 3, `${d}/${t} 줄 ${rows.length}`);
    assert.equal(rows[0].key, 'nearest'); assert.equal(rows[rows.length - 1].key, 'retreat');
    assert.equal(new Set(rows.map(r => r.key)).size, rows.length, `${d}/${t} 줄 열쇠 겹침`);
    for (const r of rows) {
      assert.ok(ICONS[r.icon], `${d}/${t} ${r.key} 그림 «${r.icon}»`);
      assert.ok(r.label.length >= 2 && r.when.length >= 4, `${d}/${t} ${r.key} 이름·언제`);
      assert.ok(!PLACEHOLDER.test(r.when), `${d}/${t} ${r.key} 자리표시 남음: ${r.when}`);
      assert.equal(r.now, false);
    }
    const ret = rows[rows.length - 1];
    if (d === 'noRetreat') { assert.equal(ret.allowed, false); assert.equal(ret.when, T.actions.notThis); } else assert.equal(ret.allowed, true, `${d} 물러섬 줄(방어형 전술 가산이 있어 가능)`);
    // 모두에게: 다친 적(마무리 — 기본 hpLack 0.3) 줄
    assert.ok(rows.some(r => r.key === 'weakest'), `${d}/${t} 마무리 줄`);
    const u = ultCondition(arena0, d, t, T);
    if (t === 'knightSorc') { assert.equal(u.cond, T.actions.ult.cond.none); assert.equal(u.common, ''); } else { assert.notEqual(u.cond, T.actions.ult.cond.none); assert.ok(u.common.length > 10); assert.ok(!PLACEHOLDER.test(u.cond + u.common)); }
  }
  // 성향마다 있어야 할 줄(시뮬 규칙 systems/disposition.ts decide 의 갈래)
  assert.ok(keysOf('duel', 'knightSword').includes('duel'));
  assert.deepEqual(['protect', 'guard'].filter(k => keysOf('protect', 'knightLance').includes(k)), ['protect', 'guard']);
  assert.deepEqual(['protect', 'guard'].filter(k => keysOf('protect', 'knightSorc').includes(k)), ['protect', 'guard'], '원거리 보호자도 막아섬·곁(뒤 곁)');
  assert.deepEqual(['rear', 'counter', 'kite'].filter(k => keysOf('rearguard', 'knightLance').includes(k)), ['rear', 'counter'], '근접 후방 유지 = 뒤로 + 반격(구역 밖 맞붙은 적)');
  assert.deepEqual(['rear', 'counter', 'kite'].filter(k => keysOf('rearguard', 'knightSorc').includes(k)), ['kite'], '원거리 후방 유지 = 거리 유지(kite) · 구역 없음');
  assert.ok(keysOf('rearguard', 'knightSorc').includes('ranged'), '후방 유지 = 원거리부터(ranged +0.6)');
  assert.ok(keysOf('breakthrough', 'knightSword').includes('backline'));
  assert.ok(keysOf('aoe', 'knightSword').includes('cluster'));
  assert.ok(keysOf('pursuit', 'knightLance').includes('fleeing'));
  assert.deepEqual(['hold', 'counter'].filter(k => keysOf('holdLine', 'knightSword').includes(k)), ['hold', 'counter']);
  assert.deepEqual(['hold', 'counter'].filter(k => keysOf('holdLine', 'knightSorc').includes(k)), ['hold', 'counter'], '원거리 라인 고수도 구역·반격');
  for (const d of ['evasive', 'saveSkill', 'noRetreat']) assert.ok(!keysOf(d, 'knightSword').some(k => ['duel', 'backline', 'cluster', 'protect', 'fleeing', 'ranged', 'hold', 'rear', 'guard', 'counter', 'kite'].includes(k)), `${d} = 축 가산 없음 → 간다·마무리·물러섬만`);
  // 실제 판(성향 10 × 종류 3 전부 — 거울 10 편성 × 시드 2): 시뮬이 낸 의도(intent 이벤트 mode·reason)가 전부 그 성향·종류의 줄 안에 있다
  const seen = new Map<string, Set<string>>(), lookups = new Map<string, Set<string>>();
  for (let j = 0; j < DISPS.length; j++) for (const seed of [1, 2]) {
    const R = formationRules(base, rotated(j, seed), T), w = createWorld(R, seed);
    const of = (id: number) => { const u = w.units[id]; return `${dispositionName(R, u.disp)}/${u.type}`; };
    let g = 0;
    while (!w.result && g++ < 100000) {
      step(w, []);
      for (const e of w.events as SimEvent[]) if (e.type === 'intent') {
        const k = of(e.id), key = actionKey(e.mode, e.reason);
        if (!seen.has(k)) seen.set(k, new Set()); seen.get(k)!.add(key);
        if (!lookups.has(k)) { const u = w.units[e.id]; lookups.set(k, new Set(actionRows(R, dispositionName(R, u.disp), u.type, teamTacticOf(w, u.team), T).map(r => r.key))); }
        assert.ok(lookups.get(k)!.has(key), `${k} 의도 «${key}»(${e.mode}/${e.reason})가 행동 줄에 없다: ${[...lookups.get(k)!].join(',')}`);
      }
    }
  }
  assert.equal(seen.size, DISPS.length * TYPES.length, `성향 × 종류 ${DISPS.length * TYPES.length} 조합 모두 의도를 냈다(${seen.size})`);
  const got = (k: string) => seen.get(k) ?? new Set<string>();
  assert.ok(got('evasive/knightSword').has('retreat') || got('evasive/knightLance').has('retreat') || got('evasive/knightSorc').has('retreat'), '위험 회피는 실제로 물러섰다');
  assert.ok(got('holdLine/knightSword').has('hold') || got('holdLine/knightLance').has('hold'), '라인 고수는 실제로 자리를 지켰다');
  assert.ok(got('protect/knightLance').has('guard') || got('protect/knightSword').has('guard'), '보호 우선은 실제로 곁을 지켰다');
  assert.ok([...seen.values()].filter(s => s.has('nearest')).length >= 20, `«간다»를 낸 조합 ${[...seen.values()].filter(s => s.has('nearest')).length}/${seen.size}(라인 고수·보호 우선의 원거리는 두 시드 안에 안 낼 수 있다)`);
});

test('행동 보기 2 — 축 가중치 = 시뮬 weightsOf(전술 바꿔도) · 조건 문구에 규칙 값이 들어가고 규칙을 바꾸면 문구도 바뀐다(수치 박아 넣기 없음) · 팀 전술이 줄을 더한다', () => {
  // 가중치 식이 시뮬과 같다 — 실제 세계의 기사 전부(유연형 · 공격형 · 방어형)
  for (const seed of [1, 2]) for (let j = 0; j < 3; j++) {
    const R = formationRules(base, rotated(j, seed), T), w = createWorld(R, seed), A = R.arena!, tk = tacticKeys(A);
    for (const tac of tk) {
      w.arenaTactic[0] = tk.indexOf(tac);
      for (const u of arenaKnights(w)) assert.deepEqual(dispWeights(A, R.dispositions![dispositionName(R, u.disp)], teamTacticOf(w, u.team)), weightsOf(w, u), `${dispositionName(R, u.disp)} ${tac}`);
    }
  }
  // 값 끼움(기본 데이터)
  const D = arena0.dispositions!, A = arena0.arena!, row = (d: string, t: string, k: string, R: Rules = arena0, tac = null as Parameters<typeof actionRows>[3]) => actionRows(R, d, t, tac, T).find(r => r.key === k)!;
  const has = (s: string, ...parts: string[]) => { for (const p of parts) assert.ok(s.includes(p), `«${s}» 에 «${p}» 없음`); };
  has(ultCondition(arena0, 'aoe', 'knightSword', T).cond, `${D.aoe.ultMin}명`, `${D.aoe.ultWaitSec}초`);
  has(ultCondition(arena0, 'saveSkill', 'knightLance', T).cond, `${Math.round(D.saveSkill.saveHp! * 100)}%`, `${Math.round(D.saveSkill.saveTimeFrac! * 100)}%`);
  has(ultCondition(arena0, 'duel', 'knightSword', T).common, `${base.enemyUlt!.range}칸`, `${base.enemyUlt!.firstUseSec}초`, `${base.enemyUlt!.cooldownSec}초`);
  has(row('evasive', 'knightSword', 'retreat').when, `${Math.round(D.evasive.retreatHp! * 100)}%`, `${A.retreat.triggerDist}칸`, `${A.retreat.sec}초`, `${A.retreat.cooldownSec}초`);
  has(row('holdLine', 'knightSword', 'hold').when, `${D.holdLine.anchorRadius}칸`);
  has(row('rearguard', 'knightLance', 'rear').when, `${D.rearguard.engageRadius}칸`, `${D.rearguard.rearDist}칸`);
  has(row('rearguard', 'knightSorc', 'kite').when, `${Math.round(D.rearguard.kiteStartMul! * 100)}%`, `${Math.round(D.rearguard.kiteStopMul! * 100)}%`);
  has(row('rearguard', 'knightSorc', 'ranged').when, `${arena0.unitTypes.knightSorc.caster!.range}칸`);
  has(row('protect', 'knightLance', 'guard').when, `${D.protect.threatRadius}칸`, `${D.protect.guardDist}칸`);
  has(row('protect', 'knightLance', 'protect').when, `${D.protect.threatRadius}칸`);
  has(row('duel', 'knightSword', 'duel').when, `${D.duel.wMul!.keep}배`, `${(A.axes.base.strength ?? 0) + D.duel.wAdd!.strength!}`);
  has(row('aoe', 'knightSword', 'cluster').when, `${A.axes.clusterRadius}칸`);
  has(row('pursuit', 'knightLance', 'weakest').when, `${(A.axes.base.hpLack ?? 0) + D.pursuit.wAdd!.hpLack!}`);
  const defend = Object.values(A.tactics!.defs).find(d => (d.retreatHpAdd ?? 0) > 0)!;
  has(row('duel', 'knightSword', 'retreat').when, `${Math.round(defend.retreatHpAdd! * 100)}%`, '방어형');
  // 규칙을 바꾸면 문구가 따라온다(복사본 — 시뮬 데이터 파일은 그대로)
  const R2 = clone(arena0); const D2 = R2.dispositions!;
  D2.aoe.ultMin = 3; D2.aoe.ultWaitSec = 11; D2.saveSkill.saveHp = 0.5; D2.saveSkill.saveTimeFrac = 0.1; D2.evasive.retreatHp = 0.2; R2.arena!.retreat.sec = 3; D2.holdLine.anchorRadius = 4.5; R2.enemyUlt!.range = 7;
  has(ultCondition(R2, 'aoe', 'knightSword', T).cond, '3명', '11초');
  has(ultCondition(R2, 'saveSkill', 'knightLance', T).cond, '50%', '10%');
  has(ultCondition(R2, 'saveSkill', 'knightLance', T).common, '7칸');
  has(row('evasive', 'knightSword', 'retreat', R2).when, '20%', '3초');
  has(row('holdLine', 'knightSword', 'hold', R2).when, '4.5칸');
  // baseHp 스위치를 켜면 모두에게 물러섬 문턱(후퇴 거부만 빼고)
  const R3 = clone(arena0); R3.arena!.retreat.baseHp = 0.15;
  has(row('duel', 'knightSword', 'retreat', R3).when, '15%'); assert.equal(row('duel', 'knightSword', 'retreat', R3).allowed, true);
  assert.equal(row('noRetreat', 'knightSword', 'retreat', R3).allowed, false);
  // 팀 전술이 줄을 더한다: 공격형 → 뒤를 친다(depth) · 방어형 → 막아선다(allyThreat) — 결투 선호엔 원래 없던 줄 · 유연형 = 없음
  const defs = A.tactics!.defs;
  assert.ok(!actionRows(arena0, 'duel', 'knightSword', defs.flex, T).some(r => r.key === 'backline' || r.key === 'protect'));
  has(row('duel', 'knightSword', 'backline', arena0, defs.attack).when, `${defs.attack.w!.depth}`);
  has(row('duel', 'knightSword', 'protect', arena0, defs.defend).when, `${defs.defend.w!.allyThreat}`);
  has(row('evasive', 'knightSword', 'retreat', arena0, defs.defend).when, `${Math.round((D.evasive.retreatHp! + defs.defend.retreatHpAdd!) * 100)}%`);
});

test('행동 보기 3 — 지금 고른 행동 = intent 이벤트(mode·reason)와 같은 줄 하나 · «지금 → 표적 · 이유» · 필살기 줄(마법 기사 없음 · 아끼는 중 = 무엇을 기다리는지(값 들어감) · 쓰는 중 = 지금 · 쿨 = 초)', () => {
  // 기본 편성 + 아군 검 기사 «광역 스킬 선호» · 창 기사 «스킬 아끼기» 편성(아끼는 중이 나오게)
  const fs: Formation[] = [formation({ seed: 1 }), formation({ seed: 2 })];
  for (const seed of [1, 2, 3]) { const f = formation({ seed }); f.ally[0].disp = 'aoe'; f.ally[1].disp = 'saveSkill'; fs.push(f); }
  let intents = 0, holds = 0, casting = 0, cools = 0, none = 0, targetLines = 0;
  for (const f of fs) {
    const R = formationRules(base, f, T), w = createWorld(R, f.seed);
    let g = 0;
    while (!w.result && g++ < 100000) {
      step(w, []);
      const last = new Map<number, SimEvent & { type: 'intent' }>();
      for (const e of w.events as SimEvent[]) if (e.type === 'intent') last.set(e.id, e);
      for (const e of last.values()) {
        const u = w.units[e.id], m = actionsModel(w, u, T);
        intents++;
        assert.equal(m.nowKey, actionKey(e.mode, e.reason), `seed ${f.seed} 틱 ${w.tick} 기사 ${e.id}`);
        assert.equal(m.rows.filter(r => r.now).length, 1, `seed ${f.seed} 틱 ${w.tick} «지금» 줄 하나: ${m.nowKey} ∉ ${m.rows.map(r => r.key).join(',')}`);
        assert.equal(m.rows.find(r => r.now)!.key, m.nowKey);
        assert.ok(m.nowLine.length > 0 && !PLACEHOLDER.test(m.nowLine));
        if (e.mode === 'engage' && e.target >= 0 && w.units[e.target].state !== 'dead') { assert.ok(m.nowLine.includes(R.arena!.teams[w.units[e.target].team][arenaKnights(w, w.units[e.target].team).indexOf(w.units[e.target])].name), `표적 이름: ${m.nowLine}`); targetLines++; }
        assert.equal(m.rows.length, actionRows(R, dispositionName(R, u.disp), u.type, teamTacticOf(w, u.team), T).length);
      }
      if (w.tick % 30 === 0) for (const u of arenaKnights(w, undefined, true)) {
        const v = ultView(w, u, T), m = actionsModel(w, u, T);
        assert.equal(m.ult.kind, v.kind); assert.equal(m.ult.state, v.text);
        if (v.kind === 'none') { none++; assert.equal(m.ult.cond, T.actions.ult.cond.none); assert.equal(m.ult.waiting, ''); }
        if (v.kind === 'hold') { holds++; assert.equal(m.ult.note, T.actions.ult.holdNote); assert.ok(m.ult.waiting.startsWith('기다리는 것') && !PLACEHOLDER.test(m.ult.waiting), m.ult.waiting); assert.equal(ultWaiting(w, u, T), m.ult.waiting); }
        else assert.equal(m.ult.waiting, '');
        if (v.kind === 'casting') { casting++; assert.equal(m.ult.now, true); } else assert.equal(m.ult.now, false);
        if (v.kind === 'cool') { cools++; assert.match(m.ult.state, /\d+초/); }
      }
    }
  }
  assert.ok(intents > 50 && targetLines > 20, `빈 시험 아님: 의도 ${intents} · 표적 줄 ${targetLines}`);
  assert.ok(holds > 0 && casting > 0 && cools > 0 && none > 0, `필살기 상태 모두 봄: 아끼는 중 ${holds} · 쓰는 중 ${casting} · 쿨 ${cools} · 없음 ${none}`);
  // 아끼는 중 문구의 값: 광역 선호 = ultMin·ultWaitSec · 스킬 아끼기 = saveHp%
  const f = fs[2], R = formationRules(base, f, T), w = createWorld(R, f.seed), D = R.dispositions!;
  let g = 0, seenC = false, seenS = false;
  while (!w.result && g++ < 100000 && !(seenC && seenS)) {
    step(w, []);
    for (const u of arenaKnights(w, 0, true)) {
      if (u.holdWhy < 0) continue;
      const d = dispositionName(R, u.disp), s = ultWaiting(w, u, T);
      if (d === 'aoe') { seenC = true; assert.ok(s.includes(`${D.aoe.ultMin}명`) && s.includes(`${D.aoe.ultWaitSec}초`), s); }
      if (d === 'saveSkill') { seenS = true; assert.ok(s.includes(`${Math.round(D.saveSkill.saveHp! * 100)}%`), s); }
    }
  }
  assert.ok(seenC && seenS, `광역 ${seenC} · 아끼기 ${seenS} 아끼는 중을 봤다`);
});

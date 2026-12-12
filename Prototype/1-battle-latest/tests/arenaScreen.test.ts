// v0 아레나 화면 1단계 시험(브라우저 없이) — 02_시스템설계/v0-화면-설계.md 5절 «Node: 문구 표·색표 데이터 검사 · 결과 생성 함수 단위 시험» + 화면 1단계의 순수 함수.
// 문구 표(성향 10종·의도 이유 12개) · 편성 → 규칙(기본·거울·무작위·기억 값 거르기) · 결과 집계(처치·도움·그로기 유발·필살기·MVP) · 결과 머리 문구 · 카드 필살기 상태 ·
// 세션 배속·정지(틱 공급만) · 팀 전술 요청(시뮬과 같은 조건) · 고정 카메라 맞추기.
import { NAME_WORDS } from './leakWords.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { BattleResult, SimEvent } from '../src/sim/types.ts';
import { createWorld, step, stateHash } from '../src/sim/world.ts';
import { arenaKnights, HOLD_REASONS, MODE_NAMES, REASONS, tacticKeys, validateArena } from '../src/sim/arena.ts';
import { secToTicks } from '../src/sim/time.ts';
import { arenaRulesFrom, arenaSpecRules, runArena } from '../src/game/arenaRules.ts';
import { ARENA_TEXT, fillText } from '../src/game/arenaText.ts';
import { allyRoster, defaultFormation, enemyRoster, formationRules, parseFormation, randomEnemy, type Formation } from '../src/game/arenaFormation.ts';
import { ArenaStats, arenaHeadline, ratioText, remainSec, teamHpAvg, ultView } from '../src/game/arenaStats.ts';
import { Session } from '../src/game/session.ts';
import { arenaSafeArea, DEFAULT_VIEW } from '../src/game/present.ts';
import { applyStageCamera, STAGE_CAMERA, fitStageCamera, toThree } from '../src/view/stageCamera.ts';

const base = rulesJson as unknown as Rules;
const arena0 = arenaRulesFrom(base);
const T = ARENA_TEXT;
const formation = (patch: Partial<Formation> = {}): Formation => ({ ...defaultFormation(arena0), ...patch });
/** 한 판 끝까지(명령 없음) — 모든 이벤트를 모아 돌려준다. */
function battle(rules: Rules, seed: number): { w: ReturnType<typeof createWorld>; ev: SimEvent[] } {
  const w = createWorld(rules, seed), ev: SimEvent[] = [];
  let g = 0; while (!w.result && g++ < 100000) { step(w, []); ev.push(...w.events); }
  return { w, ev };
}

test('화면 1 — 문구 표(src/data/arenaText.json): 성향 10종(규칙과 같은 키·차례 · 설명 · 꼬리표 2~4자 · 색 서로 다름 · 말투 5순간) · 의도 이유 12개·의도 5종·아끼는 이유 2개가 빠짐없이 · 모르는 코드 없음 · 종류 3 · 전술 3 · 주의 글은 있는 성향·종류만 · 참고작 이름 없음', () => {
  const disps = Object.keys(arena0.dispositions!);
  assert.equal(disps.length, 10);
  assert.deepEqual(Object.keys(T.dispositions), disps, '성향 키·차례 = arena.json dispositions(볼트 10종 차례)');
  for (const k of disps) {
    const d = T.dispositions[k];
    assert.ok(d.desc.length >= 6, `${k} 설명`); assert.ok(d.tag.length >= 2 && d.tag.length <= 4, `${k} 꼬리표 «${d.tag}»`); assert.match(d.color, /^#[0-9a-f]{6}$/i, `${k} 색`);
    assert.deepEqual(Object.keys(T.speech[k] ?? {}).sort(), ['allyDown', 'firstEngage', 'protect', 'retreat', 'ult'], `${k} 말투 5순간`);
  }
  assert.equal(new Set(disps.map(k => T.dispositions[k].color)).size, 10, '성향 색은 서로 다르다');
  assert.equal(new Set(disps.map(k => T.dispositions[k].tag)).size, 10, '꼬리표 글은 서로 다르다');
  assert.equal(T.dispositions.breakthrough.desc, '앞을 지나쳐 적 뒤쪽을 노린다', '지시서 2절 문구 그대로');
  assert.deepEqual(Object.keys(T.speech).sort(), [...disps].sort());
  assert.deepEqual(Object.keys(T.intent.byReason).sort(), [...REASONS].sort(), '의도 이유 12개(시뮬 보고서 10-5) — 빠짐·모르는 코드 없음');
  assert.equal(REASONS.length, 14);   // 명세 맞춤(2026-11-16): 상성 affinity 를 끝에 더함 · 진형 이웃 돕기 help(2026-11-28)
  for (const m of MODE_NAMES) if (m !== 'engage') assert.ok(T.intent.byMode[m], `의도 ${m} 문구`);
  for (const m of Object.keys(T.intent.byMode)) assert.ok((MODE_NAMES as readonly string[]).includes(m), `모르는 의도 ${m}`);
  assert.deepEqual(Object.keys(T.intent.ultHold).sort(), [...HOLD_REASONS].sort());
  assert.deepEqual(Object.keys(T.ultState.hold).sort(), [...HOLD_REASONS].sort());
  // 명세 맞춤(2026-11-16): 세 인물·적 병종 셋은 명세 맞춤 덮개(arenaSpecRules)에만 있다 — 옛 판 종류 3 은 그대로
  const spec = arenaSpecRules(base);
  for (const [k, t] of Object.entries(T.types)) { assert.ok(arena0.unitTypes[k] || spec.unitTypes[k], `종류 ${k} 가 규칙에 있다`); assert.ok(['sword', 'lance', 'staff', 'bow'].includes(t.icon)); assert.ok(t.row === 'front' || t.row === 'back'); }
  assert.deepEqual(Object.keys(T.types).filter(k => arena0.unitTypes[k]).sort(), ['knightLance', 'knightSorc', 'knightSword']);
  assert.deepEqual(Object.keys(T.tactics), tacticKeys(arena0.arena!), '전술 문구 = 규칙 전술(키·차례)');
  for (const c of T.cautions) { assert.ok(disps.includes(c.disp), `주의 글 성향 ${c.disp}`); for (const t of c.types ?? []) assert.ok(T.types[t], `주의 글 종류 ${t}`); }
  assert.deepEqual(Object.keys(T.why.title).sort(), ['draw', 'lose', 'win']);
  const shown = JSON.stringify({ ...T, _source: undefined });
  for (const w of NAME_WORDS) assert.ok(!w.test(shown), `화면 글에 ${w}`);   // 목록 = tests/leakWords.ts
  assert.equal(fillText('비율 {a} : {e} {x}', { a: '0.62', e: 0.41 }), '비율 0.62 : 0.41 {x}');
});

test('화면 2 — 편성 → 규칙: 기본 = arena.json 팀 0·1 · 이름(기본 칸 이름 유지 · 종류가 바뀌면 종류 이름 · 겹치면 « 2») · 3 대 3/4 대 4 · 거울 = 같은 종류·성향·줄 · 무작위 = 시드마다 같고 시드가 다르면 다를 수 있음(앞 3칸은 인원과 무관) · 규칙 검사 통과 · 바탕 규칙 불변', () => {
  const before = JSON.stringify(base);
  const f = formation(), r = formationRules(base, f, T), A = r.arena!;
  assert.equal(JSON.stringify(base), before, '바탕(rules.json) 안 바뀜');
  assert.equal(A.teamSize, 3);
  assert.deepEqual(A.teams[0].map(k => [k.type, k.disp, k.row, k.name]), arena0.arena!.teams[0].slice(0, 3).map(k => [k.type, k.disp, k.row, k.name]));
  assert.deepEqual(A.teams[1], arena0.arena!.teams[1].slice(0, 3), '적 기본 편성 = arena.json 팀 1');
  validateArena(r);
  assert.equal(stateHash(runArena(r, 1).world), stateHash(runArena(arena0, 1).world), '기본 편성 규칙 = 덮개 그대로의 규칙과 같은 판(화면이 규칙을 바꾸지 않음)');
  // 이름: 둘째 칸을 검 기사로 → «검 기사 2»
  const f2 = formation(); f2.ally[1] = { type: 'knightSword', disp: 'duel', row: 'front' };
  assert.deepEqual(allyRoster(f2, arena0, T).map(k => k.name), ['검 기사', '검 기사 2', '마법 기사']);
  // 4 대 4: 넷째 칸(방패 기사) · 적 넷째
  const r4 = formationRules(base, formation({ size: 4 }), T);
  assert.equal(r4.arena!.teams[0].length, 4); assert.equal(r4.arena!.teams[0][3].name, '방패 기사'); assert.equal(arenaKnights(createWorld(r4, 1)).length, 8);
  // 거울
  const fm = formation({ enemy: 'mirror' }), em = enemyRoster(fm, arena0, T);
  assert.deepEqual(em.map(k => [k.type, k.disp, k.row]), allyRoster(fm, arena0, T).map(k => [k.type, k.disp, k.row]));
  assert.deepEqual(em.map(k => k.name), ['적 검 기사', '적 창 기사', '적 마법 기사']);
  // 무작위(시드): 같은 시드 = 같은 명단 · 시드 20개 중 여러 가지 · 마법 기사는 뒷줄 · 앞 3칸은 4 대 4 와 같음 · 규칙 검사 통과
  assert.deepEqual(randomEnemy(7, arena0, T, 3), randomEnemy(7, arena0, T, 3));
  const kinds = new Set<string>();
  for (let s = 1; s <= 20; s++) {
    const e3 = randomEnemy(s, arena0, T, 3), e4 = randomEnemy(s, arena0, T, 4);
    assert.deepEqual(e4.slice(0, 3).map(k => [k.type, k.disp]), e3.map(k => [k.type, k.disp]));
    for (const k of e4) { assert.equal(k.row, T.types[k.type].row); assert.ok(arena0.dispositions![k.disp]); }
    kinds.add(e3.map(k => `${k.type}/${k.disp}`).join(','));
    validateArena(formationRules(base, formation({ enemy: 'random', seed: s }), T));
  }
  assert.ok(kinds.size >= 15, `무작위 적이 시드마다 달라야(20개 중 ${kinds.size}가지)`);
});

test('화면 3 — 기억된 편성 거르기(parseFormation): 망가진 값·없는 종류·없는 성향·틀린 시드·인원은 그 칸만 기본값 · 맞는 칸은 그대로', () => {
  const d = defaultFormation(arena0);
  assert.deepEqual(parseFormation(null, arena0, T), d); assert.deepEqual(parseFormation('엉망', arena0, T), d); assert.deepEqual(parseFormation({ ally: 3 }, arena0, T), d);
  const p = parseFormation({ ally: [{ type: 'knightSorc', disp: 'holdLine', row: 'back' }, { type: '용', disp: '없음', row: 'side' }, null], enemy: 'mirror', seed: 42, size: 4, tactics: false }, arena0, T);
  assert.deepEqual(p.ally[0], { type: 'knightSorc', disp: 'holdLine', row: 'back' });
  assert.deepEqual(p.ally[1], d.ally[1], '틀린 칸은 기본');
  assert.deepEqual([p.enemy, p.seed, p.size, p.tactics], ['mirror', 42, 4, false]);
  const q = parseFormation({ enemy: 'boss', seed: -3, size: 5, tactics: 'yes' }, arena0, T);
  assert.deepEqual([q.enemy, q.seed, q.size, q.tactics], [d.enemy, d.seed, d.size, d.tactics]);
  assert.equal(parseFormation({ seed: 1.5 }, arena0, T).seed, 1);
});

test('화면 4 — 결과 집계(한 판 끝까지, 기본 편성 시드 1~3): 쓰러짐 = 세계 · 처치 = 상대 팀 마지막 타격 · 준/받은 피해 = 상대 팀 hit 합 · 필살기 시전 = 실제 발동 · 명중 = 필살기 타격 · 차단 = ultBreak · 그로기 유발 = 새 그로기 전부에 주인 · 생존 초 · MVP = 이긴 팀 하나 · runArena 집계와 같음', () => {
  for (const seed of [1, 2, 3]) {
    const R = formationRules(base, formation(), T), { w, ev } = battle(R, seed), st = new ArenaStats(T);
    st.begin(createWorld(R, seed)); st.feed(ev);
    const rows = st.table(w), byId = new Map(rows.map(r => [r.id, r]));
    assert.equal(rows.length, 6);
    for (const r of rows) {
      const u = w.units[r.id];
      assert.equal(r.deaths > 0, u.state === 'dead', `${r.name} 쓰러짐`);
      const dealt = ev.filter(e => e.type === 'hit' && e.src === r.id && w.units[e.dst].team !== r.team).reduce((a, e) => a + (e as { dmg: number }).dmg, 0);
      const taken = ev.filter(e => e.type === 'hit' && e.dst === r.id && w.units[e.src].team !== r.team).reduce((a, e) => a + (e as { dmg: number }).dmg, 0);
      assert.ok(Math.abs(r.dmgDealt - dealt) < 1e-9 && Math.abs(r.dmgTaken - taken) < 1e-9, `${r.name} 피해`);
      assert.equal(r.ultCasts, ev.filter(e => e.type === 'enemyUltEnd' && e.id === r.id && e.reason === 'cast').length);
      assert.equal(r.ultHits, ev.filter(e => e.type === 'hit' && e.src === r.id && e.kind === 'deputy').length);
      assert.equal(r.breaks, ev.filter(e => e.type === 'ultBreak' && e.by === r.id).length);
      assert.equal(r.ultBroken, ev.filter(e => e.type === 'ultBreak' && e.id === r.id).length);
      const died = ev.find(e => e.type === 'death' && e.id === r.id);
      assert.equal(r.aliveSec, (died ? died.t : w.result!.tick) / 60);
    }
    const deaths = ev.filter(e => e.type === 'death') as Extract<SimEvent, { type: 'death' }>[];
    assert.equal(rows.reduce((a, r) => a + r.kills, 0), deaths.filter(e => byId.has(e.by) && w.units[e.by].team !== w.units[e.id].team).length);
    const groggyPairs = new Set(ev.filter(e => e.type === 'groggy').map(e => `${(e as { id: number }).id}|${e.t}`));
    assert.ok(groggyPairs.size > 0, '그로기가 실제로 있는 판(빈 시험 아님)');
    assert.equal(rows.reduce((a, r) => a + r.groggyCaused, 0), groggyPairs.size, '새 그로기마다 주인이 하나');
    const mvps = rows.filter(r => r.mvp);
    if (w.result!.outcome === 'timeout') assert.ok(mvps.length <= 1); else { assert.equal(mvps.length, 1); assert.equal(mvps[0].team, w.result!.outcome === 'win' ? 0 : 1, 'MVP = 이긴 팀'); }
    const best = Math.max(...rows.filter(r => mvps.length && r.team === mvps[0].team).map(r => r.score)); if (mvps.length) assert.equal(mvps[0].score, best);
    const ra = runArena(R, seed);
    for (const k of ra.knights) { const r = byId.get(k.id)!; assert.equal(r.kills, k.kills); assert.ok(Math.abs(r.dmgDealt - k.dmg) < 1e-9); assert.equal(r.ultCasts <= k.ults, true); }
  }
});

test('화면 5 — 집계 규칙(작은 이벤트 줄): 체간 그로기(그로기 → 그 타격) · 시전 차단(타격 → 그로기 → ultBreak) · 한 틱 같은 기사 그로기는 한 번 · 도움 = 5초 안에 때린 다른 기사(처치한 기사 제외) · 5초 지나면 도움 아님 · MVP 점수 식', () => {
  const R = formationRules(base, formation(), T), w = createWorld(R, 1), st = new ArenaStats(T);
  st.begin(w);
  const [a1, a2, a3] = arenaKnights(w, 0).map(u => u.id), [e1, e2] = arenaKnights(w, 1).map(u => u.id);
  const hit = (t: number, src: number, dst: number, dmg = 10, kind: 'basic' | 'deputy' = 'basic'): SimEvent => ({ t, type: 'hit', src, dst, dmg, posture: 5, kind });
  st.feed([
    hit(10, a1, e1),
    { t: 12, type: 'groggy', id: e1 }, hit(12, a2, e1),
    hit(13, a2, e2, 30, 'deputy'), { t: 13, type: 'groggy', id: e2 }, { t: 13, type: 'ultBreak', id: e2, by: a2, skill: 'smash', reason: 'heavy' },
    { t: 14, type: 'groggy', id: e2 }, hit(14, a3, e2), { t: 14, type: 'groggy', id: e2 }, { t: 14, type: 'ultBreak', id: e2, by: a3, skill: 'smash', reason: 'heavy' },
    hit(150, a3, e1),
    { t: 200, type: 'death', id: e1, by: a3 },
    { t: 13 + secToTicks(5) + 1, type: 'death', id: e2, by: a1 },
  ]);
  w.result = { outcome: 'win', tick: 600, allyAlive: 3, enemyAlive: 1 };
  const rows = new Map(st.table(w).map(r => [r.id, r]));
  assert.equal(rows.get(a2)!.groggyCaused, 2, 'a2: 체간 그로기(e1) + 시전 차단(e2)');
  assert.equal(rows.get(a3)!.groggyCaused, 1, 'a3: 같은 틱 두 그로기 이벤트 = 한 번');
  assert.equal(rows.get(a2)!.breaks, 1); assert.equal(rows.get(a3)!.breaks, 1); assert.equal(rows.get(e2)!.ultBroken, 2); assert.equal(rows.get(a2)!.ultHits, 1);
  assert.equal(rows.get(a3)!.kills, 1); assert.equal(rows.get(a1)!.kills, 1);
  assert.equal(rows.get(a1)!.assists, 1, 'a1 이 10틱에 때린 e1 이 200틱에 쓰러짐(5초 안) = 도움');
  assert.equal(rows.get(a2)!.assists, 1, 'a2: e1 도움 1 · e2 는 5초 지나 쓰러짐 = 도움 아님');
  assert.equal(rows.get(a3)!.assists, 1, 'a3: e1 은 직접 처치(도움 아님) · e2 를 14틱에 때림 → e2 가 314틱에 쓰러짐 = 300틱(5초) 안(경계 포함) = 도움');
  const r1 = rows.get(a1)!, W = T.mvp.weights;
  assert.equal(r1.score, r1.dmgDealt * W.dmg + r1.kills * W.kill + r1.assists * W.assist + r1.breaks * W.break + r1.aliveFrac * W.survive);
  assert.equal([...rows.values()].filter(r => r.mvp).length, 1);
  assert.equal([...rows.values()].find(r => r.mvp)!.team, 0);
});

test('화면 6 — 결과 머리 문구(지시서 4절 · 시뮬 보고서 10-5): 시간 끝 판정 «남은 체력 비율 a : e»(팀 평균, 소수 둘째) · 동점 · 같은 틱 맞격파 = «동시 격파 — 무승부» · 전멸 승·패', () => {
  const judged = (o: BattleResult['outcome'], a: number, e: number): BattleResult => ({ outcome: o, tick: 3600, allyAlive: 2, enemyAlive: 1, judged: true, hpRatio: [a, e] });
  // 조사는 끝 숫자 소리에 맞춘다(검토 반영 2026-11-02 — 옛 문구는 «로»를 박아 «0.03 로»): 0.41(일 — ㄹ 받침) = «로» · 0.70(영) = «으로» · 0.03(삼) = «으로»
  assert.deepEqual(arenaHeadline(judged('win', 1.86, 1.23), [3, 3], T), { outcome: 'win', title: '승리', sub: '시간 끝 — 남은 체력 비율 0.62 : 0.41로 판정', hp: [0.62, 0.41], icon: 'crown' });
  assert.deepEqual(arenaHeadline(judged('lose', 0.4, 0.7), [1, 1], T), { outcome: 'lose', title: '패배', sub: '시간 끝 — 남은 체력 비율 0.40 : 0.70으로 판정', hp: [0.4, 0.7], icon: 'broken' });
  assert.equal(arenaHeadline(judged('win', 0.45, 0.09), [3, 3], T).sub, '시간 끝 — 남은 체력 비율 0.15 : 0.03으로 판정');
  // 보이는 두 수가 같은데 승패가 갈린 판(검토 실측 — 기본 편성 시드 87: 합 0.2948 : 0.2877 → 옛 «0.10 : 0.10 로 판정» + «승리») = 자릿수를 늘려 다르게 보인다
  assert.equal(arenaHeadline(judged('win', 0.2948, 0.2877), [3, 3], T).sub, '시간 끝 — 남은 체력 비율 0.098 : 0.096으로 판정');
  assert.deepEqual(ratioText(0.1, 0.1, true), ['0.1000', '0.1000'], '정말 같으면 넷째 자리에서 멈춤');
  assert.deepEqual(ratioText(0.62, 0.41, true), ['0.62', '0.41']);
  assert.equal(arenaHeadline(judged('timeout', 0.6, 0.6), [1, 1], T).sub, '시간 끝 — 남은 체력 비율 0.60 : 0.60 동점 — 무승부');
  assert.equal(arenaHeadline(judged('timeout', 0.6, 0.6), [1, 1], T).icon, 'scales');
  assert.deepEqual(arenaHeadline({ outcome: 'timeout', tick: 1500, allyAlive: 0, enemyAlive: 0 }, [3, 3], T), { outcome: 'draw', title: '무승부', sub: '동시 격파 — 무승부', hp: null, icon: 'scales' });
  assert.equal(arenaHeadline({ outcome: 'win', tick: 2103, allyAlive: 1, enemyAlive: 0 }, [3, 3], T).sub, '적 기사 전멸 · 35.0초');
  assert.equal(arenaHeadline({ outcome: 'lose', tick: 1800, allyAlive: 0, enemyAlive: 2 }, [3, 3], T).sub, '아군 기사 전멸 · 30.0초');
});

test('화면 7 — 카드·위 가운데 숫자: 필살기 상태(첫 사용 대기 = 쿨 10초 → 준비 → 예고 중 = 쓰는 중 · 마법 기사 = 없음 · 쓰러짐) · 팀 체력 평균 = 판정 값 ÷ 기사 수 · 남은 초', () => {
  const R = formationRules(base, formation(), T), w = createWorld(R, 1), [sw, , sorc] = arenaKnights(w, 0);
  assert.deepEqual(ultView(w, sw, T), { kind: 'cool', text: '쿨 10초' });
  assert.deepEqual(ultView(w, sorc, T), { kind: 'none', text: T.ultState.none });
  assert.equal(remainSec(w), 60); assert.equal(teamHpAvg(w, 0), 1); assert.equal(teamHpAvg(w, 1), 1);
  const seen: string[] = [];
  for (let i = 0; i < 60 * 20 && !w.result; i++) { step(w, []); const v = ultView(w, sw, T).kind; if (seen[seen.length - 1] !== v) seen.push(v); }
  assert.ok(seen.includes('casting') || seen.includes('hold') || seen.includes('ready'), `20초 안 상태 흐름 ${seen.join('→')}`);
  sw.state = 'dead'; assert.deepEqual(ultView(w, sw, T), { kind: 'dead', text: T.ultState.dead });
  sw.hp = 0; const a = teamHpAvg(w, 0); assert.ok(a < 1 && a > 0, '쓰러진 기사 = 0 으로 평균');
});

test('화면 8 — 세션 배속·정지(★5 틱 공급만): 60Hz 1초 = 1× 60틱 · 0.5× 30틱 · 2× 120틱 · 정지 0틱 · 결과는 배속과 무관(같은 판) · 팀 전술 요청 = 시뮬 조건(대기 중 두 번째·쿨 안·같은 전술·없는 전술·무쌍 거절)', () => {
  const R = formationRules(base, formation(), T), s = new Session(R, 1);
  const sec = () => { const t = s.world.tick; for (let i = 0; i < 60; i++) s.frame(1 / 60); return s.world.tick - t; };
  assert.equal(sec(), 60); s.speed = 0.5; assert.equal(sec(), 30); s.speed = 2; assert.equal(sec(), 120); s.paused = true; assert.equal(sec(), 0); s.paused = false; s.speed = 1; assert.equal(sec(), 60);
  // 배속을 바꿔 가며 끝까지 = 한 번에 끝까지(같은 시드 · 명령 없음)
  const fastS = new Session(R, 1); let k = 0; while (!fastS.world.result && k++ < 20000) { fastS.speed = [0.5, 1, 2][k % 3]; fastS.frame(1 / 60); }
  assert.equal(stateHash(fastS.world), stateHash(runArena(R, 1).world), '배속은 결과를 바꾸지 않는다');
  // 팀 전술
  const t = new Session(R, 2), keys = tacticKeys(R.arena!);
  for (let i = 0; i < 30; i++) t.frame(1 / 60);
  assert.equal(t.requestTeamTactic('attack'), true); assert.equal(t.requestTeamTactic('defend'), false, '아직 안 들어간 전술 명령이 있으면 거절');
  t.frame(1 / 60); assert.equal(t.world.arenaTactic[0], keys.indexOf('attack'));
  assert.equal(t.requestTeamTactic('defend'), false, '쿨 안'); assert.equal(t.requestTeamTactic('없는 전술'), false);
  for (let i = 0; i < 60 * 6; i++) t.frame(1 / 60);
  assert.equal(t.requestTeamTactic('attack'), false, '지금과 같은 전술'); assert.equal(t.requestTeamTactic('defend'), true); t.frame(1 / 60);
  assert.equal(t.world.arenaTactic[0], keys.indexOf('defend')); assert.equal(t.rec.log.commands.length, 2, '받힌 명령만 기록');
  assert.equal(new Session(base, 1).requestTeamTactic('attack'), false, '무쌍엔 팀 전술 없음');
});

test('화면 9 — 고정 카메라 맞추기(fitStageCamera, 지시서 3-1): 화면 크기 여럿(1280×720 · 844×390 · 1024×768 · 1920×1080)에서 경기장 + 여유의 네 모서리가 UI 띠를 뺀 자리 안(낮은 화면은 띠 자리를 줄임) · 위·아래 또는 옆이 딱 맞음(가장 가까운 거리) · 가로 한가운데', () => {
  const A = DEFAULT_VIEW.arena, B = arena0.battle, M = A.margin;
  const rect = { minX: -B.halfW - M.side, maxX: B.halfW + M.side, minZ: -B.halfD - M.near, maxZ: B.halfD + M.far };
  for (const [w, h] of [[1280, 720], [844, 390], [1024, 768], [1920, 1080]]) {
    const S = arenaSafeArea(A, h);
    if (h >= 600) assert.deepEqual(S, A.safe, '보통 화면 = 값 그대로'); else assert.ok(S.top + S.bottom <= A.safeMaxFrac * h + 1e-9 && S.bottom < A.safe.bottom, '낮은 화면 = 위·아래 자리를 줄임');
    const spec = { ...STAGE_CAMERA, ...A.camera }, f = fitStageCamera(spec, w, h, rect, S);
    const cam = new PerspectiveCamera(spec.fov, w / h, spec.near, spec.far); applyStageCamera(cam, { ...spec, distance: f.distance }, f.targetX, 0, f.targetZ);
    const v = new Vector3(), px = [[rect.minX, rect.minZ], [rect.maxX, rect.minZ], [rect.minX, rect.maxZ], [rect.maxX, rect.maxZ]].map(([x, z]) => { toThree(x, 0, z, v).project(cam); return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h }; });
    const top = Math.min(...px.map(p => p.y)), bottom = Math.max(...px.map(p => p.y)), left = Math.min(...px.map(p => p.x)), right = Math.max(...px.map(p => p.x));
    assert.ok(top >= S.top - 0.5 && bottom <= h - S.bottom + 0.5 && left >= S.left - 0.5 && right <= w - S.right + 0.5, `${w}×${h}: 안에 들어감 ${top.toFixed(1)}~${bottom.toFixed(1)} · ${left.toFixed(1)}~${right.toFixed(1)}`);
    const tightV = Math.abs(top - S.top) < 1.5 && Math.abs(bottom - (h - S.bottom)) < 1.5, tightH = Math.abs(left - S.left) < 1.5 || Math.abs(right - (w - S.right)) < 1.5;
    assert.ok(tightV || tightH, `${w}×${h}: 가장 가깝게(위·아래 ${top.toFixed(1)}/${bottom.toFixed(1)} 옆 ${left.toFixed(1)}/${right.toFixed(1)})`);
    assert.ok(Math.abs((left + right) / 2 - w / 2) < 1, '가로 한가운데');
  }
});

// 던전 과정 껍데기(v0 화면 7단계 2026-11-03 — 02_시스템설계/v0-구현보고-화면.md 7단계) 시험 ①: 몬스터 판(시뮬).
// 던전 흐름의 전투에서만 적 = 잡몹 4(보스 칸 = 잡몹 4 + 보스 1). 기본 판(기사 3 vs 3)은 아레나 골든(tests/arena.test.ts)이 불변을 지킨다 — 여기선 몬스터 판의 결정론·리플레이·새 골든.
import { NAME_RE } from './leakWords.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { createWorld, stateHash } from '../src/sim/world.ts';
import { ticksToSec } from '../src/sim/time.ts';
import { runReplay } from '../src/sim/replay.ts';
import { arenaKnights } from '../src/sim/arena.ts';
import { arenaRulesFrom, runArena } from '../src/game/arenaRules.ts';
import { defaultFormation, dungeonEnemies, formationRules, knightTypes, dispositionKeysOf } from '../src/game/arenaFormation.ts';
import { ARENA_TEXT } from '../src/game/arenaText.ts';
import { encounterModel, startFlow, startModel, TACTICS_DATA } from '../src/game/arenaTactics.ts';
import { ICONS } from '../src/ui/arenaIcons.ts';

const base = rulesJson as unknown as Rules, T = ARENA_TEXT, D = TACTICS_DATA;
const arena0 = arenaRulesFrom(base);
const GOLDEN = new URL('./fixtures/golden-dungeon.json', import.meta.url);
const dungeonRules = (boss: boolean, seed = 1): Rules => { const f = defaultFormation(arena0); f.seed = seed; return formationRules(base, f, T, dungeonEnemies(arena0, boss)); };

test('던전 1 — 몬스터 데이터: 잡몹·보스 종류(monster 칸 · 기사보다 작음/큼 · 보스 필살기 smash) · 명단 잡몹 4 / 보스 칸 +1(이름 구분) · 편성 창엔 안 나옴(knightTypes·성향 목록 불변) · 그림 있음', () => {
  const U = arena0.unitTypes;
  assert.equal(U.mob.monster, 'mob'); assert.equal(U.boss.monster, 'boss'); assert.equal(U.mob.role, 'knight'); assert.equal(U.boss.role, 'knight');
  assert.ok(U.mob.hp < U.knightSorc.hp && U.mob.size[1] < U.knightSword.size[1] && U.mob.speed > U.knightSword.speed, '잡몹 = 약함·작음·빠름');
  assert.ok(U.boss.hp >= U.mob.hp * 4 && U.boss.size[1] > U.knightSword.size[1] && U.boss.speed < U.knightSword.speed, '보스 = 체력 높음(잡몹의 4배 이상 — 이정표 4c 5분 한 바퀴로 300)·큼·느림');
  assert.equal(U.boss.enemyUlt, 'smash', '보스 광역 한 방 = 기존 필살기 틀'); assert.equal(U.mob.enemyUlt, undefined);
  for (const t of ['knightSword', 'knightLance', 'knightSorc']) assert.equal(U[t].monster, undefined);
  const mobs = dungeonEnemies(arena0, false), withBoss = dungeonEnemies(arena0, true);
  assert.equal(mobs.length, 4); assert.ok(mobs.every(k => k.type === 'mob')); assert.equal(new Set(mobs.map(k => k.name)).size, 4, '잡몹 이름 구분(« 2» …)');
  assert.equal(withBoss.length, 5); assert.equal(withBoss.filter(k => k.type === 'boss').length, 1); assert.equal(withBoss[4].name, '보스');
  for (const k of withBoss) assert.ok(arena0.dispositions![k.disp], `성향 ${k.disp}`);
  assert.deepEqual(knightTypes(arena0, T), ['knightSword', 'knightLance', 'knightSorc'], '편성 창 종류 목록 불변');
  assert.equal(dispositionKeysOf(arena0).length, 10, '성향 10종 불변(몬스터 성향 신설 없음)');
  for (const m of Object.values(T.monsters)) assert.ok(ICONS[m.icon], `몬스터 그림 «${m.icon}»`);
  for (const ic of ['fire', 'elite', 'heart', 'question', 'pouch', 'skull', 'blob', 'armor', 'ring', 'relic']) assert.ok(ICONS[ic], `던전 그림 «${ic}»`);
});

test('던전 2 — 몬스터 판이 돈다: 적 = 잡몹 4(이름 «잡몹») · 보스 칸 = 5 · 기사는 3 그대로 · 판이 끝난다(승·패·판정) · 몬스터는 성향 꼬리표 대신 monster 칸 · 인카운트 자리표시 수 = 실제 적 수', () => {
  for (const boss of [false, true]) {
    const R = dungeonRules(boss), w = createWorld(R, 1);
    const ally = arenaKnights(w, 0), enemy = arenaKnights(w, 1);
    assert.equal(ally.length, 3, '기사 3 그대로'); assert.equal(enemy.length, boss ? 5 : 4);
    assert.ok(enemy.every(u => !!R.unitTypes[u.type].monster), '적은 전부 몬스터');
    assert.equal(enemy.filter(u => u.type === 'boss').length, boss ? 1 : 0);
    const mobZ = enemy.filter(u => u.type === 'mob').map(u => Math.round(u.z)).sort((a, b) => a - b);
    assert.deepEqual(mobZ, [-3, -1, 1, 3], '잡몹 시작 줄 = 명단 z(흔들림 ±0.3 안)');
    const a = runArena(R, 1);
    assert.ok(a.summary.outcome === 'win' || a.summary.outcome === 'lose' || a.summary.outcome === 'timeout', `끝남: ${a.summary.outcome}`);
    assert.ok(a.summary.endTick > 0 && a.summary.endTick <= 3600);
    const N = D.flow.map.nodes.length, nodeIdx = boss ? N - 1 : 1;
    const enc = encounterModel(D, { phase: 'encounter', mode: 'dungeon', node: nodeIdx, back: 'start' }, []);
    assert.equal(enc.cells.filter(c => c.filled).length, enemy.length, '인카운트 자리표시 수 = 실제 전투 적 수');
  }
});

test('던전 3 — 결정론·리플레이·골든: 같은 시드 두 번 = 같은 해시 · 다른 시드 = 다른 판 · 기록을 다시 돌려도 같음 · 대표 판(보스 칸 · 시드 1) 요약 = tests/fixtures/golden-dungeon.json(의도한 변경이면 GOLDEN_UPDATE=1)', () => {
  const R = dungeonRules(true);
  const a = runArena(R, 1), b = runArena(R, 1), c = runArena(R, 2);
  assert.equal(a.summary.stateHash, b.summary.stateHash); assert.equal(a.summary.eventsHash, b.summary.eventsHash);
  assert.notEqual(a.summary.stateHash, c.summary.stateHash, '시드가 다르면 다른 판');
  const rp = runReplay(R, a.log); assert.equal(rp.summary.stateHash, a.summary.stateHash, '리플레이 = 같은 해시');
  assert.equal(stateHash(a.world), a.summary.stateHash);
  const s = { outcome: a.summary.outcome, endTick: a.summary.endTick, stateHash: a.summary.stateHash, eventsHash: a.summary.eventsHash, counts: a.summary.counts,
    knights: a.knights.map(k => ({ id: k.id, team: k.team, name: k.name, type: k.type, alive: k.alive, hp: Math.round(k.hp * 1000) / 1000, kills: k.kills })) };
  if (process.env.GOLDEN_UPDATE === '1' || !existsSync(GOLDEN)) { writeFileSync(GOLDEN, JSON.stringify(s, null, 2) + '\n'); return; }
  assert.deepEqual(s, JSON.parse(readFileSync(GOLDEN, 'utf8')), '던전 대표 판이 바뀌었다. 의도한 규칙 변경이면 GOLDEN_UPDATE=1 node --test tests/arenaDungeon.test.ts, 아니면 회귀(버그)다.');
});

test('던전 4 — 기본 판 불변: 던전 명단을 안 주면 formationRules 는 전과 같은 규칙(적 = 편성의 적 기사 3 · teamSize 3) · 주소 스위치 ?enemy=dungeon&node=k = 던전 k 번째 칸 인카운트부터(없는 k 는 0 · 스위치 없으면 옛 첫 단계)', () => {
  const f = defaultFormation(arena0), R0 = formationRules(base, f, T), R1 = formationRules(base, f, T, undefined), R2 = formationRules(base, f, T, []);
  assert.deepEqual(R0.arena!.teams, R1.arena!.teams); assert.deepEqual(R0.arena!.teams, R2.arena!.teams); assert.equal(R0.arena!.teamSize, 3);
  assert.ok(R0.arena!.teams[1].every(k => !R0.unitTypes[k.type].monster), '기본 판 적 = 기사');
  assert.equal(stateHash(createWorld(R0, 1)), stateHash(createWorld(R2, 1)));
  const sw = startFlow(D, new URLSearchParams('enemy=dungeon&node=2')); assert.equal(sw.phase, 'encounter'); assert.equal(sw.mode, 'dungeon'); assert.equal(sw.node, 2);
  assert.equal(startFlow(D, new URLSearchParams('enemy=dungeon&node=99')).node, 0);
  assert.equal(startFlow(D, new URLSearchParams('')).phase, 'start'); assert.equal(startFlow(D, new URLSearchParams('skipTactics=1')).phase, 'setup');
});

// ── 7단계 ②·③: 노드맵 진행 잠금 · 전리품 → 장착 → 유물(순수 arenaDungeon — 시뮬 없음) ──
import { parseRun, DUNGEON_STORE_KEY, canEnter, clearNode, DUNGEON_DATA, dungeonMapModel, enterNode, equipModel, gainLoot, lootModel, newRun, nextNodes, runEnded, noteModel, pickLoot, relicAt, relicModel, rollLoot, stashLoot, takeRelic, wearOn } from '../src/game/arenaDungeon.ts';
import { flowStep, initialFlow } from '../src/game/arenaTactics.ts';
const DD = DUNGEON_DATA, NODES = D.flow.map.nodes;
const idx = (key: string) => NODES.findIndex(n => n.key === key);

test('던전 5 — 노드맵 데이터·진행 잠금: 칸 8(연습 → … → 보스 · 열 0→5 · next 가 다 있는 칸 · 갈림길 2곳 · 종류마다 그림) · 처음엔 열 0 만 · 들어간 칸을 안 마치면 그 칸만 · 마치면 next 만 · 잠긴 칸은 못 들어감 · 모델 상태(지나온·지금·다음·잠김) · 점선 = next 수 · 지금 → 다음 선만 밝음', () => {
  assert.equal(NODES.length, 8); assert.equal(NODES[0].kind, 'practice'); assert.equal(NODES[NODES.length - 1].kind, 'boss');
  for (const n of NODES) { for (const k of n.next) assert.ok(idx(k) >= 0, `${n.key} → ${k}`); assert.ok(DD.kinds[n.kind] && ICONS[DD.kinds[n.kind].icon], `${n.kind} 그림`); for (const k of n.next) assert.ok(NODES[idx(k)].col > n.col, '왼쪽 → 오른쪽'); }
  assert.equal(NODES.filter(n => n.next.length >= 2).length, 2, '갈림길 2곳');
  assert.ok(NODES.some(n => n.kind === 'treasure') && NODES.some(n => n.kind === 'event') && NODES.some(n => n.kind === 'elite') && NODES.some(n => n.kind === 'rest'));
  let r = newRun();
  assert.deepEqual(nextNodes(D, r), [0], '처음엔 열 0(연습 전투)만');
  assert.ok(canEnter(D, r, 0) && !canEnter(D, r, 1) && !canEnter(D, r, 7));
  assert.equal(enterNode(D, r, 1).at, -1, '잠긴 칸은 그대로');
  r = enterNode(D, r, 0); assert.equal(r.at, 0); assert.deepEqual(nextNodes(D, r), [0], '아직 안 마쳤으면 그 칸만');
  let m = dungeonMapModel(D, DD, r); assert.equal(m.nodes[0].state, 'now'); assert.equal(m.nodes[1].state, 'locked');
  r = clearNode(r); assert.deepEqual(r.done, [0]); assert.deepEqual(nextNodes(D, r), [idx('b1')]);
  m = dungeonMapModel(D, DD, r); assert.equal(m.nodes[0].state, 'now'); assert.equal(m.nodes[1].state, 'next'); assert.equal(m.nodes[2].state, 'locked');
  assert.equal(m.edges.length, NODES.reduce((s, n) => s + n.next.length, 0)); assert.deepEqual(m.edges.filter(e => e.lit).map(e => [e.from, e.to]), [[0, 1]], '지금 → 다음 선만 밝음');
  assert.ok(m.nodes.every(n => n.x > 0 && n.x < 100 && n.y > 0 && n.y < 100)); assert.equal(m.now, DD.ui.map.now); assert.ok(m.stage.length > 0 && m.legend.length > 0);
  assert.equal(dungeonMapModel(D, DD, newRun()).now, DD.ui.map.nowFirst); assert.equal(dungeonMapModel(D, DD, enterNode(D, newRun(), 0)).now, DD.ui.map.nowAgain);
  r = clearNode(enterNode(D, r, idx('b1'))); assert.deepEqual(nextNodes(D, r).map(i => NODES[i].key), ['elite', 'event'], '갈림길: 둘 중 하나');
  r = clearNode(enterNode(D, r, idx('event'))); assert.deepEqual(nextNodes(D, r).map(i => NODES[i].key), ['rest']);
  assert.equal(dungeonMapModel(D, DD, r).nodes[idx('elite')].state, 'locked', '안 고른 갈래는 잠김');
  r = clearNode(enterNode(D, r, idx('rest'))); r = clearNode(enterNode(D, r, idx('treasure'))); r = clearNode(enterNode(D, r, idx('boss')));
  assert.deepEqual(nextNodes(D, r), []); assert.equal(dungeonMapModel(D, DD, r).now, DD.ui.map.nowEnd, '보스 뒤 = 스테이지 끝');
  // 흐름: 칸 종류별 다음 화면
  const f0 = { ...initialFlow('start'), phase: 'map' as const, mode: 'dungeon' as const };
  assert.equal(flowStep(D, f0, 'node', idx('rest')).phase, 'rest'); assert.equal(flowStep(D, f0, 'node', idx('event')).phase, 'event'); assert.equal(flowStep(D, f0, 'node', idx('treasure')).phase, 'relic'); assert.equal(flowStep(D, f0, 'node', idx('elite')).phase, 'encounter');
  const res = { ...f0, phase: 'result' as const, node: 1 };
  assert.equal(flowStep(D, res, 'loot').phase, 'loot'); assert.equal(flowStep(D, { ...res, mode: 'duel' }, 'loot').phase, 'result', '기사대전엔 전리품 없음');
  assert.equal(flowStep(D, { ...f0, phase: 'loot' }, 'equip').phase, 'equip'); assert.equal(flowStep(D, { ...f0, phase: 'equip' }, 'map').phase, 'map'); assert.equal(flowStep(D, { ...f0, phase: 'relic' }, 'take').phase, 'map'); assert.equal(flowStep(D, { ...f0, phase: 'rest' }, 'continue').phase, 'map'); assert.equal(flowStep(D, { ...f0, phase: 'event' }, 'continue').phase, 'map');
  assert.equal(flowStep(D, { ...f0, phase: 'loot' }, 'take').phase, 'loot', '안 맞는 행동은 그대로');
});

test('던전 6 — 전리품 → 장착 → 유물(표시만): 아이템 3부위 × 2 · 전투 칸마다 전리품 1~2(난수 없음 — 같은 칸 = 같은 것 · 휴식 0) · 받으면 칸 마침 · 고르고 기사를 누르면 그 부위 칸에 이름(이미 있던 것은 가방) · 안 입힌 것은 노드맵으로 갈 때 가방 · 유물 «얻는다» = 가방 + 칸 마침 · 휴식·이벤트 모델 · 참고작 이름 없음', () => {
  assert.equal(DD.parts.length, 3); for (const p of DD.parts) { assert.ok(DD.items.filter(i => i.part === p.key).length >= 2, `${p.key} 아이템 2`); assert.ok(ICONS[p.icon]); }
  for (const n of NODES) { const l = rollLoot(D, DD, idx(n.key)); assert.equal(l.length, DD.lootByKind[n.kind] ?? 0, `${n.key} 전리품 수`); assert.deepEqual(l, rollLoot(D, DD, idx(n.key)), '같은 칸 = 같은 전리품'); }
  assert.equal(rollLoot(D, DD, idx('rest')).length, 0); assert.ok(rollLoot(D, DD, idx('boss')).length >= 1 && rollLoot(D, DD, idx('elite')).length >= 2);
  let r = enterNode(D, newRun(), 0);
  r = gainLoot(D, DD, r); assert.deepEqual(r.done, [0]); assert.equal(r.loot.length, 1); assert.equal(r.sel, -1);
  const lm = lootModel(DD, r); assert.equal(lm.items.length, 1); assert.ok(lm.items[0].name.length > 0 && lm.items[0].effect.includes('표시만') && lm.now.includes('→'));
  const knights = [{ name: '검 기사', icon: 'sword' }, { name: '창 기사', icon: 'lance' }, { name: '마법 기사', icon: 'staff' }];
  let em = equipModel(DD, r, knights); assert.equal(em.knights.length, 3); assert.ok(em.knights.every(k => k.parts.length === 3 && k.parts.every(p => p.item === DD.ui.equip.empty))); assert.equal(em.picked, false);
  assert.equal(wearOn(DD, r, 0).equip[0], undefined, '고른 것이 없으면 안 입힘');
  r = pickLoot(r, 0); assert.equal(r.sel, 0); em = equipModel(DD, r, knights); assert.ok(em.picked && em.items[0].sel && em.hint.length > 0);
  assert.equal(pickLoot(r, 0).sel, -1, '같은 것 다시 = 풀림'); assert.equal(pickLoot(r, 9).sel, -1);
  const item0 = DD.items.find(i => i.key === r.loot[0])!;
  r = wearOn(DD, r, 1); assert.equal(r.equip[1][item0.part], item0.key); assert.equal(r.loot.length, 0); assert.equal(r.sel, -1);
  em = equipModel(DD, r, knights); assert.equal(em.knights[1].parts.find(p => p.key === item0.part)!.item, item0.name, '칸에 이름'); assert.equal(em.knights[0].parts.find(p => p.key === item0.part)!.item, DD.ui.equip.empty);
  // 같은 부위에 또 입히면 전 것은 가방으로
  const other = DD.items.find(i => i.part === item0.part && i.key !== item0.key)!;
  let r2 = { ...r, loot: [other.key], sel: 0 }; r2 = wearOn(DD, r2, 1); assert.equal(r2.equip[1][item0.part], other.key); assert.deepEqual(r2.bag, [item0.key]);
  // 안 입힌 전리품은 가방으로
  let r3 = { ...r, loot: ['ring1', 'armor1'], sel: 1 }; r3 = stashLoot(r3); assert.deepEqual(r3.loot, []); assert.deepEqual(r3.bag, ['ring1', 'armor1']); assert.equal(r3.sel, -1);
  assert.equal(dungeonMapModel(D, DD, r3).bag.items, 3, '가방 표시 = 가방 + 입힌 것');
  // 유물
  r = clearNode(enterNode(D, { ...r, done: [0, 1, 3, 4] , at: 4 }, idx('treasure'))); assert.equal(r.at, idx('treasure'));
  const rm = relicModel(DD, { ...r, done: r.done.filter(x => x !== r.at) }); assert.equal(rm.name, relicAt(DD, idx('treasure'))!.name); assert.ok(rm.effect.includes('포탈'));
  const r4 = takeRelic(DD, { ...r, done: r.done.filter(x => x !== r.at) }); assert.deepEqual(r4.relics, [relicAt(DD, idx('treasure'))!.key]); assert.ok(r4.done.includes(idx('treasure')));
  assert.equal(dungeonMapModel(D, DD, r4).bag.relics, 1);
  for (const k of ['rest', 'event'] as const) { const nm = noteModel(DD, k); assert.equal(nm.kind, k); assert.ok(nm.line.length > 0 && nm.go.length > 0 && ICONS[nm.icon]); }
  const raw = readFileSync(new URL('../src/data/arenaDungeon.json', import.meta.url), 'utf8');
  assert.doesNotMatch(raw, NAME_RE, '참고작 이름 금지(볼트 K6 · tests/leakWords.ts)');
  for (const k of ['전리품 받기', '기사에게 입히기', '노드맵으로', '얻는다', '계속']) assert.ok(raw.includes(k), `문구 «${k}»`);
});

test('던전 7 — 5분 한 바퀴(이정표 4c 2026-11-03 제제 «5분 한 바퀴»): 전투 칸 종류마다(연습·전투·정예·보스) 시드 1~3 한 판 ≤ 35초(2배속 없이) · 이김 · 전투 5판(연습 → 전투 → 정예 → 전투 → 보스) 시뮬 합 ≤ 300초', () => {
  const kinds = ['practice', 'battle', 'elite', 'battle', 'boss'] as const;
  let worst = 0, loop = 0;
  for (const kind of kinds) for (const seed of [1, 2, 3]) {
    const a = runArena(dungeonRules(kind === 'boss', seed), seed), sec = ticksToSec(a.summary.endTick);
    assert.ok(sec <= 35, `${kind} 시드 ${seed} = ${sec.toFixed(1)}초(> 35)`); assert.equal(a.summary.outcome, 'win', `${kind} 시드 ${seed} 이김`);
    worst = Math.max(worst, sec); if (seed === 1) loop += sec;
  }
  assert.ok(loop <= 300, `한 바퀴 전투 5판 합 ${loop.toFixed(1)}초`);
  console.log(`    던전 한 바퀴(시드 1) 전투 5판 시뮬 합 ${loop.toFixed(1)}초 · 가장 긴 판 ${worst.toFixed(1)}초`);
});

test('던전 8 — 구멍 3개(8단계 이정표 5 2026-11-03 저녁 · 제제 결정): 기억 값 거르기 parseRun(맞는 모양만 · 시작 전은 null · 칸 번호 밖은 null · 마친 칸 중복 제거) · 흐름 resume(첫 화면 → 노드맵 · 던전 모드) · 첫 화면 모델 resume 글(없으면 빈 글) · 저장 열쇠', () => {
  const ok = { at: 1, done: [0, 1, 1], loot: ['a'], bag: [], equip: { 0: { weapon: 'x' } }, relics: ['r'], sel: -1 };
  const r = parseRun(D, ok)!; assert.ok(r); assert.deepEqual(r.done, [0, 1]); assert.equal(r.at, 1); assert.deepEqual(r.equip, { 0: { weapon: 'x' } }); assert.deepEqual(r.relics, ['r']);
  assert.equal(parseRun(D, null), null); assert.equal(parseRun(D, 'x'), null); assert.equal(parseRun(D, { ...ok, at: 99 }), null); assert.equal(parseRun(D, { ...ok, done: [0, 'a'] }), null);
  assert.equal(parseRun(D, { ...ok, equip: [] }), null); assert.equal(parseRun(D, { ...ok, equip: { x: { a: 'b' } } }), null); assert.equal(parseRun(D, { ...ok, loot: 3 }), null);
  assert.equal(parseRun(D, { at: -1, done: [], loot: [], bag: [], equip: {}, relics: [], sel: -1 }), null, '시작 전 = 저장 없음');
  assert.ok(parseRun(D, { at: 0, done: [], loot: [], bag: [], equip: {}, relics: [], sel: -1 }), '첫 칸에 들어간 것은 저장');
  const f = flowStep(D, initialFlow('start'), 'resume'); assert.equal(f.phase, 'map'); assert.equal(f.mode, 'dungeon'); assert.equal(f.node, -1);
  assert.equal(flowStep(D, { phase: 'map', mode: 'dungeon', node: -1, back: 'start' }, 'resume').phase, 'map', '노드맵에선 아무 일 없음');
  assert.equal(startModel(D).resume, ''); assert.equal(startModel(D, '던전 이어하기').resume, '던전 이어하기'); assert.equal(T.ui.start.resume, '던전 이어하기');
  assert.match(DUNGEON_STORE_KEY, /^epos-arena-dungeon-v\d+$/);
});

test('던전 9 — 노드 일방통행(9단계 2026-11-06 · 제제 확정): 이긴 칸·지나온 칸은 다시 못 들어감(반복 금지) · 앞으로만 간다 · 못 마친 칸(들어갔다 나옴 · 졌음)은 그 칸만 다시 — 진 칸은 결과 화면 «다시하기»(같은 노드 재도전) / «물러나기»(던전 끝 → 첫 화면) · 문구 = 정확히 그 두 낱말', () => {
  const N = D.flow.map.nodes, at = (key: string) => N.findIndex(n => n.key === key);
  // ① 이긴 칸으로 못 돌아간다
  let r = enterNode(D, newRun(), at('practice')); r = clearNode(r);
  assert.deepEqual(nextNodes(D, r), [at('b1')]); assert.equal(canEnter(D, r, at('practice')), false, '이긴 칸은 잠김');
  assert.equal(enterNode(D, r, at('practice')), r, '잠긴 칸에 들어가려 해도 그대로'); assert.equal(canEnter(D, r, at('elite')), false, '아직 먼 칸도 못 들어감');
  // ② 못 마친 칸(졌거나 들어갔다 나옴) = 그 칸만 다시 들어갈 수 있다(다시하기) · 다른 칸으로는 못 감
  r = enterNode(D, r, at('b1')); assert.deepEqual(nextNodes(D, r), [at('b1')], '진 칸 = 같은 노드 재도전만'); assert.equal(dungeonMapModel(D, DD, r).now, DD.ui.map.nowAgain);
  // ③ 끝까지: 마친 칸은 한 번도 «갈 수 있는 칸»에 없고, 늘 앞 열로만 간다
  let g = clearNode(r), steps = 0;
  while (!runEnded(D, g) && steps++ < 20) {
    const nx = nextNodes(D, g); assert.ok(nx.length >= 1);
    for (const k of nx) { assert.ok(!g.done.includes(k), '마친 칸은 갈 수 없다'); assert.ok(N[k].col > N[g.at].col, '앞으로만 간다'); }
    for (const k of g.done) assert.equal(canEnter(D, g, k), false);
    g = clearNode(enterNode(D, g, nx[nx.length - 1]));
  }
  assert.equal(runEnded(D, g), true); assert.deepEqual(nextNodes(D, g), [], '보스를 이기면 더 갈 칸 없음');
  // ④ 결과 화면 흐름(순수 flowStep): 던전에서 «다시하기» = 같은 칸의 인카운트로 · «물러나기» = 첫 화면(던전 끝) · 기사대전에선 두 행동이 먹히지 않는다
  const res = { ...startFlow(D, new URLSearchParams('')), phase: 'result' as const, mode: 'dungeon' as const, node: at('b1') };
  const again = flowStep(D, res, 'retry'); assert.equal(again.phase, 'encounter'); assert.equal(again.node, at('b1')); assert.equal(again.mode, 'dungeon');
  const out = flowStep(D, res, 'retreat'); assert.equal(out.phase, 'start'); assert.equal(out.mode, 'none'); assert.equal(out.node, -1);
  const duel = { ...res, mode: 'duel' as const }; assert.equal(flowStep(D, duel, 'retry').phase, 'result'); assert.equal(flowStep(D, duel, 'retreat').phase, 'result');
  assert.equal(T.ui.result.retry, '다시하기'); assert.equal(T.ui.result.retreat, '물러나기');
});

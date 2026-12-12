// 팀 전술 껍데기 화면(5단계 2026-11-03 회의용 — 02_시스템설계/v0-구현보고-화면.md) 순수 계산 시험: 열별 임무 3~4개 · 행동반경 칸이 격자 안 · 임무 돌려 고르기 · 기본 자리 · 화면 모델.
// 시뮬 불변은 아레나 골든(tests/arena.test.ts)이 지킨다 — 이 모듈은 src/sim 을 가져오지 않는다.
import { NAME_RE } from './leakWords.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cycleMission, cyclePolicy, effectiveFocus, encounterCells, encounterModel, extraCells, flowStep, foeMarkCell, initialFlow, initialTactics, mapModel, missionsForColumn, placeKnights, radarModel, setFocus, startModel, startPhase, TACTICS_DATA, tacticsModel, zoneCells, type FlowState, type TacticsKnight } from '../src/game/arenaTactics.ts';

const D = TACTICS_DATA;
const COLS = D.columns.length, ROWS = D.rows;
const knights: TacticsKnight[] = [
  { name: '검 기사', type: 'knightSword', disp: 'breakthrough', dispLabel: '전방 돌파' },
  { name: '창 기사', type: 'knightLance', disp: 'protect', dispLabel: '보호 우선' },
  { name: '마법 기사', type: 'knightSorc', disp: 'rearguard', dispLabel: '후방 유지' },
  { name: '방패 기사', type: 'knightSword', disp: 'evasive', dispLabel: '위험 회피' },
];
const enemies = knights.map(k => ({ name: `적 ${k.name}`, type: k.type, dispLabel: k.dispLabel }));

test('팀 전술 1 — 데이터: 열 4(최후열·후열·전열·최전열) · 열마다 임무 3~4개(모두 정의됨 · 꼬리표 4종 안) · 임무마다 설명·✓ 2·– 1·범위 0~100 · 성향 ± 10종 · 참고작 이름 없음', () => {
  assert.deepEqual(D.columns.map(c => c.label), ['최후열', '후열', '전열', '최전열']);
  assert.equal(ROWS, 5);
  for (let col = 0; col < COLS; col++) {
    const list = missionsForColumn(D, col);
    assert.ok(list.length >= 3 && list.length <= 4, `${D.columns[col].label} 임무 ${list.length}개`);
    assert.equal(new Set(list).size, list.length, `${D.columns[col].label} 임무 중복`);
    assert.deepEqual(list, D.byColumn[D.columns[col].key], `${D.columns[col].label} 목록의 임무가 모두 정의돼 있어야 한다`);
  }
  for (const [k, m] of Object.entries(D.missions)) {
    assert.ok(m.label.length >= 2 && m.desc.length >= 6, `${k} 이름·설명`);
    assert.ok(k in D.missions && Object.keys(D.statusLabels).includes(m.status), `${k} 꼬리표 «${m.status}»`);
    assert.equal(m.ok.length, 2, `${k} ✓ 2줄`); assert.equal(m.no.length, 1, `${k} – 1줄`);
    assert.ok(m.range[0] >= 0 && m.range[0] < m.range[1] && m.range[1] <= 100, `${k} 범위 ${m.range}`);
    assert.ok(D.focusWhere.includes(m.focusWhere) && D.focusWho.includes(m.focusWho), `${k} 포커스`);
    assert.ok(m.zone.ally.length + m.zone.enemy.length >= 1, `${k} 행동반경 칸 없음`);
  }
  const used = new Set(Object.values(D.byColumn).flat());
  for (const k of Object.keys(D.missions)) assert.ok(used.has(k), `임무 ${k} 가 어느 열에도 없다`);
  assert.equal(Object.keys(D.dispBias).length, 10);
  for (const [k, b] of Object.entries(D.dispBias)) { assert.ok(Number.isInteger(b.bias) && Math.abs(b.bias) <= 20, `${k} ±`); assert.ok(b.tip.includes('{mission}'), `${k} 툴팁에 {mission}`); }
  const raw = readFileSync(new URL('../src/data/arenaTactics.json', import.meta.url), 'utf8');
  assert.doesNotMatch(raw, NAME_RE, '참고작 이름 금지(볼트 K6 · tests/leakWords.ts)');
});

test('팀 전술 2 — 행동반경: 모든 임무 × 모든 자리에서 칸이 격자 안 · 중복 없음 · 라인 가드 = 자기 칸 + 위아래 · 사수 = 자기 칸만 · 선봉장 = 자기 칸 ±1 + 적 최전열 맞은편 ±1 · 후위 요격 = 최후열 5칸 · 돌격대 = 적 전열·후열까지', () => {
  for (const k of Object.keys(D.missions)) for (let col = 0; col < COLS; col++) for (let row = 0; row < ROWS; row++) {
    const z = zoneCells(D, k, col, row);
    for (const [c, r] of [...z.ally, ...z.enemy]) assert.ok(c >= 0 && c < COLS && r >= 0 && r < ROWS, `${k} (${col},${row}) → 격자 밖 (${c},${r})`);
    const keys = [...z.ally.map(c => `a${c}`), ...z.enemy.map(c => `e${c}`)];
    assert.equal(new Set(keys).size, keys.length, `${k} (${col},${row}) 중복`);
  }
  assert.deepEqual(zoneCells(D, 'lineGuard', 2, 1), { ally: [[2, 0], [2, 1], [2, 2]], enemy: [] });
  assert.deepEqual(zoneCells(D, 'lineGuard', 2, 0).ally, [[2, 0], [2, 1]], '맨 위 칸이면 위쪽은 잘림');
  assert.deepEqual(zoneCells(D, 'marksman', 1, 2), { ally: [[1, 2]], enemy: [] });
  assert.deepEqual(zoneCells(D, 'vanguard', 3, 2), { ally: [[3, 1], [3, 2], [3, 3]], enemy: [[3, 1], [3, 2], [3, 3]] });
  assert.deepEqual(zoneCells(D, 'rearIntercept', 0, 2).ally, [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]]);
  const as = zoneCells(D, 'assault', 3, 2); assert.ok(as.enemy.some(([c]) => c === 2) && as.enemy.some(([c]) => c === 1), '돌격대는 적 전열(2)·후열(1)까지');
  assert.deepEqual(zoneCells(D, 'noSuchMission', 0, 0), { ally: [], enemy: [] });
});

test('팀 전술 3 — 돌려 고르기·기본 자리·모델: ▶ 로 목록 길이만큼 돌면 제자리 · ◀ 는 반대 · 검=전열 라인 가드 · 창=최전열 선봉장 · 마법=후열 사수 · 같은 열 둘은 다른 칸 · 모델 초록 칸 ≥ 1 · 판 글에 {자리표시} 없음 · 방침 · 적 칸 없음(인카운트로 옮김)', () => {
  for (let col = 0; col < COLS; col++) {
    const list = missionsForColumn(D, col);
    let m = list[0]; for (let i = 0; i < list.length; i++) m = cycleMission(D, col, m, 1);
    assert.equal(m, list[0], `${D.columns[col].label} ▶ 한 바퀴`);
    assert.equal(cycleMission(D, col, list[0], -1), list[list.length - 1], `${D.columns[col].label} ◀ 는 끝으로`);
    assert.equal(cycleMission(D, col, 'noSuchMission', 1), list[0], '모르는 임무면 첫 임무');
    for (const k of list) assert.ok(missionsForColumn(D, col).includes(cycleMission(D, col, k, 1)), '열 밖 임무로 나가지 않음');
  }
  const p = placeKnights(D, knights.map(k => k.type));
  assert.deepEqual(p.map(x => [x.col, x.mission]), [[2, 'lineGuard'], [3, 'vanguard'], [1, 'marksman'], [2, 'lineGuard']]);
  assert.equal(new Set(p.map(x => `${x.col}:${x.row}`)).size, 4, '네 기사가 서로 다른 칸');
  assert.deepEqual(placeKnights(D, knights.map(k => k.type)), p, '결정론 — 같은 입력 같은 자리');
  const st = initialTactics(D, knights.slice(0, 3).map(k => k.type));
  assert.equal(st.sel, 0); assert.equal(st.policy, D.defaultPolicy);
  const m = tacticsModel(D, st, knights.slice(0, 3));
  assert.equal(m.ally.length, COLS * ROWS); assert.ok(!('enemy' in m), '팀 전술 화면엔 적 칸이 없다(인카운트 화면으로)');
  assert.equal(m.ally.filter(c => c.filled).length, 3); assert.equal(m.ally.filter(c => c.sel).length, 1);
  assert.ok(m.ally.filter(c => c.zone).length >= 1, '초록 칸 ≥ 1');
  assert.ok(m.panel && m.panel.missionLabel === '라인 가드' && m.panel.list.length === 4 && m.panel.list.filter(x => x.on).length === 1);
  assert.ok(m.panel && !/\{\w+\}/.test(m.panel.biasTip) && m.panel.biasTip.includes('전방 돌파') && m.panel.biasTip.includes('라인 가드'), '툴팁에 성향·임무 이름이 들어감');
  assert.ok(m.panel && m.panel.biasText === '+10' && m.panel.point >= m.panel.range[0] && m.panel.point <= 100);
  assert.deepEqual(m.panel!.focusWhere.filter(x => x.on).map(x => x.label), ['기본']);
  assert.deepEqual(m.policies.filter(x => x.on).map(x => x.key), ['flex']);
  const st2 = { ...st, policy: 'attack', sel: 1, advOpen: true, placed: st.placed.map(x => (x.slot === 1 ? { ...x, mission: cycleMission(D, x.col, x.mission, 1) } : x)) };
  const m2 = tacticsModel(D, st2, knights.slice(0, 3));
  assert.ok(m2.panel && m2.panel.missionLabel === '척후' && m2.panel.advOpen && m2.panel.advLines.length === 3 && m2.panel.colLabel === '최전열');
  assert.deepEqual(m2.policies.filter(x => x.on).map(x => x.key), ['attack']);
  const none = tacticsModel(D, { ...st, sel: -1 }, knights.slice(0, 3));
  assert.equal(none.panel, null); assert.equal(none.ally.filter(c => c.zone).length, 0); assert.equal(none.ally.filter(c => c.extra).length, 0);
});

test('팀 전술 4 — 포커스(제제 4·5번): 고른 기사 칸에만 화살표(기본 · / 더 앞 → / 더 뒤 ←)·표적 마크(◎ · 뒷줄 · ♥)·성향 ± · «더 앞» = 적 쪽 한 칸이 옅은 칸으로 더해짐(임무 기준 칸은 그대로) · 최전열에서 더 앞 = 격자 밖이라 없음 · 기준 칸과 겹치면 없음 · 임무 기본과 같은 값 = 설정 지움 · 모르는 값 무시', () => {
  const st = initialTactics(D, knights.slice(0, 3).map(k => k.type));
  const m0 = tacticsModel(D, st, knights.slice(0, 3)), sel0 = m0.ally.find(c => c.sel)!;
  assert.equal(sel0.arrow, '·'); assert.equal(sel0.mark, '◎'); assert.equal(sel0.markSub, ''); assert.equal(sel0.bias, '+10');
  assert.ok(m0.ally.filter(c => !c.sel).every(c => c.arrow === '' && c.mark === '' && c.bias === ''), '다른 칸엔 표시 없음');
  assert.equal(m0.ally.filter(c => c.extra).length, 0, '라인 가드 기본 = 옅은 칸 없음');
  const base0 = m0.ally.filter(c => c.zone).map(c => c.key);
  setFocus(D, st, 'where', '더 앞');
  const m1 = tacticsModel(D, st, knights.slice(0, 3)), sel1 = m1.ally.find(c => c.sel)!;
  assert.equal(sel1.arrow, '→');
  assert.deepEqual(m1.ally.filter(c => c.zone).map(c => c.key), base0, '임무 기준 칸은 그대로(진한)');
  const ex = m1.ally.filter(c => c.extra); assert.equal(ex.length, 1, '옅은 칸 한 칸'); assert.equal(ex[0].col, sel1.col + 1); assert.equal(ex[0].row, sel1.row);
  assert.deepEqual(m1.panel!.focusWhere.filter(x => x.on).map(x => x.label), ['더 앞']);
  setFocus(D, st, 'where', '더 뒤');
  const m2 = tacticsModel(D, st, knights.slice(0, 3)), ex2 = m2.ally.filter(c => c.extra);
  assert.equal(m2.ally.find(c => c.sel)!.arrow, '←'); assert.equal(ex2.length, 1); assert.equal(ex2[0].col, sel1.col - 1);
  setFocus(D, st, 'who', '뒷줄'); let m3 = tacticsModel(D, st, knights.slice(0, 3)); assert.equal(m3.ally.find(c => c.sel)!.markSub, '뒷줄');
  setFocus(D, st, 'who', '다친 적'); m3 = tacticsModel(D, st, knights.slice(0, 3)); assert.equal(m3.ally.find(c => c.sel)!.markSub, '♥'); assert.equal(m3.ally.find(c => c.sel)!.mark, '◎');
  setFocus(D, st, 'who', '없는 값'); assert.equal(effectiveFocus(D, st.placed[0]).who, '다친 적', '모르는 값은 무시');
  setFocus(D, st, 'where', '기본'); assert.equal(st.placed[0].where, undefined, '임무 기본과 같은 값 = 설정 지움');
  assert.deepEqual(extraCells(D, 'vanguard', 3, 2, '더 앞'), [], '최전열에서 더 앞 = 격자 밖');
  assert.deepEqual(extraCells(D, 'guardians', 2, 2, '더 뒤'), [], '수호대 기준 칸(뒤 칸 포함)과 겹치면 없음');
  assert.deepEqual(extraCells(D, 'marksman', 1, 2, '더 앞'), [[2, 2]]);
  assert.deepEqual(extraCells(D, 'marksman', 1, 2, '기본'), []);
  const raw = readFileSync(new URL('../src/data/arenaTactics.json', import.meta.url), 'utf8');
  assert.ok(raw.includes('진한 칸 = 임무 기준') && raw.includes('옅은 칸 = 내 설정으로 더한 칸'), '범례 한 줄');
});

test('팀 전술 5 — 흐름(제제 2·3번, 순수 flowStep): start → 던전 → map → 칸 → encounter → 전술 변경 → tactics → 돌아가기 → encounter → 편성 → setup → 돌아가기 → encounter → 전투 시작 → battle → 끝 → result → 노드맵으로 → map · 기사대전: start → encounter(상대 보기) → battle → result → 처음으로 → start · 안 맞는 행동은 그대로 · 첫 단계는 주소로 · 모델(노드 6 · 적 카드)', () => {
  const N = D.flow.map.nodes.length; assert.ok(N >= 6 && N <= 8, `노드맵 칸 ${N}`);
  assert.equal(D.flow.map.nodes[0].kind, 'practice'); assert.equal(D.flow.map.nodes[N - 1].kind, 'boss'); assert.ok(D.flow.map.nodes.some(n => n.kind === 'rest'));
  let f: FlowState = initialFlow('start'); assert.equal(f.phase, 'start'); assert.equal(f.mode, 'none');
  assert.equal(flowStep(D, f, 'start').phase, 'start', '첫 화면에서 전투 시작은 없음');
  f = flowStep(D, f, 'dungeon'); assert.equal(f.phase, 'map'); assert.equal(f.mode, 'dungeon');
  assert.equal(flowStep(D, f, 'node', 99).phase, 'map', '없는 칸은 무시');
  f = flowStep(D, f, 'node', 1); assert.equal(f.phase, 'encounter'); assert.equal(f.node, 1);
  f = flowStep(D, f, 'tactics'); assert.equal(f.phase, 'tactics'); assert.equal(f.back, 'encounter');
  f = flowStep(D, f, 'back'); assert.equal(f.phase, 'encounter');
  f = flowStep(D, f, 'setup'); assert.equal(f.phase, 'setup');
  f = flowStep(D, f, 'back'); assert.equal(f.phase, 'encounter');
  f = flowStep(D, f, 'start'); assert.equal(f.phase, 'battle');
  f = flowStep(D, f, 'finish'); assert.equal(f.phase, 'result');
  assert.equal(flowStep(D, f, 'again').phase, 'battle');
  f = flowStep(D, f, 'home'); assert.equal(f.phase, 'map', '던전 결과 → 노드맵으로'); assert.equal(f.mode, 'dungeon');
  f = flowStep(D, f, 'back'); assert.equal(f.phase, 'start'); assert.equal(f.mode, 'none');
  let g: FlowState = flowStep(D, initialFlow('start'), 'duel'); assert.equal(g.phase, 'encounter'); assert.equal(g.mode, 'duel');
  g = flowStep(D, g, 'start'); g = flowStep(D, g, 'finish'); g = flowStep(D, g, 'home'); assert.equal(g.phase, 'start', '기사대전 결과 → 처음으로'); assert.equal(g.mode, 'none');
  assert.equal(flowStep(D, flowStep(D, initialFlow('start'), 'duel'), 'back').phase, 'start', '상대 보기에서 돌아가기 = 첫 화면');
  const legacy = initialFlow('tactics'); assert.equal(legacy.back, 'setup'); assert.equal(flowStep(D, legacy, 'back').phase, 'setup', 'arena-tactics 시험: 돌아가기 = 편성 창');
  const s0 = initialFlow('setup'); assert.equal(flowStep(D, s0, 'back').phase, 'setup', '옛 흐름 편성 창의 돌아가기는 없음');
  assert.equal(startPhase(new URLSearchParams('')), 'start'); assert.equal(startPhase(new URLSearchParams('seed=3')), 'start');
  assert.equal(startPhase(new URLSearchParams('skipTactics=1')), 'setup'); assert.equal(startPhase(new URLSearchParams('test=arena')), 'setup');
  assert.equal(startPhase(new URLSearchParams('test=arena-tactics')), 'tactics'); assert.equal(startPhase(new URLSearchParams('test=arena-flow')), 'start');
  const sm = startModel(D); assert.ok(sm.dungeon.length > 0 && sm.duel.length > 0 && sm.title.length > 0);
  const mm = mapModel(D, { phase: 'map', mode: 'dungeon', node: 2, back: 'start' }); assert.equal(mm.nodes.length, N); assert.deepEqual(mm.nodes.filter(n => n.on).map(n => n.i), [2]); assert.ok(mm.nodes[N - 1].last);
  const encBattle = encounterModel(D, { phase: 'encounter', mode: 'dungeon', node: 1, back: 'start' }, enemies.slice(0, 3));
  assert.equal(encBattle.cells.filter(c => c.filled).length, 4, '전투 칸 = 잡몹 4(보스 없음)'); assert.ok(!encBattle.cells.some(c => c.boss)); assert.ok(encBattle.head.includes(D.flow.map.nodes[1].label));
  const encBoss = encounterModel(D, { phase: 'encounter', mode: 'dungeon', node: N - 1, back: 'start' }, enemies.slice(0, 3));
  assert.equal(encBoss.cells.filter(c => c.filled).length, 5, '보스 칸 = 잡몹 4 + 보스 1'); assert.equal(encBoss.cells.filter(c => c.boss).length, 1);
  const encRest = encounterModel(D, { phase: 'encounter', mode: 'dungeon', node: D.flow.map.nodes.findIndex(n => n.kind === 'rest'), back: 'start' }, enemies.slice(0, 3));
  assert.equal(encRest.cells.filter(c => c.filled).length, 0, '휴식 칸 = 적 없음'); assert.equal(encRest.lead, D.flow.encounter.restLead);
  const encDuel = encounterModel(D, { phase: 'encounter', mode: 'duel', node: -1, back: 'start' }, enemies.slice(0, 3));
  assert.equal(encDuel.cells.filter(c => c.filled).length, 3, '기사대전 = 적 기사 3'); assert.ok(encDuel.duel && encDuel.title === D.flow.encounter.duelTitle); assert.ok(encDuel.cells.filter(c => c.filled).every(c => c.name.startsWith('적 ') && c.tag.length > 0));
  const raw = readFileSync(new URL('../src/data/arenaTactics.json', import.meta.url), 'utf8');
  for (const k of ['전술 변경', '전투 시작', '노드맵으로', '처음으로', '돌아가기', '기사대전', '던전']) assert.ok(raw.includes(k), `문구 «${k}»`);
});

test('팀 전술 6 — 적 격자·표적 마크(이정표 4b 2026-11-03 제제 «다시 적 배치도 표시해주세요»): 적 자리를 넘기면 foes 칸 20(인카운트와 같은 자리 · 던전 = 잡몹 4 / 보스 칸 + 보스 · 기사대전 = 적 기사 3) · 고른 기사의 «누구를 노리나» 마크 ◎ 가 적 칸 한 곳에만 · 기본 = 같은 줄 맨 앞 적(없으면 가장 가까운 칸) · 뒷줄 = 적 후열·최후열(보스) · 다친 적 = 가장 뒤쪽 잡몹 ♥ · 포커스를 바꾸면 옮겨 감 · 적 자리 없으면 foes 빈 목록(옛 모양 그대로)', () => {
  const st = initialTactics(D, knights.slice(0, 3).map(k => k.type)), ks = knights.slice(0, 3);
  assert.deepEqual(tacticsModel(D, st, ks).foes, [], '적 자리를 안 넘기면 없음');
  const N = D.flow.map.nodes.length, bossNode = N - 1;
  const foesBoss = encounterCells(D, { phase: 'tactics', mode: 'dungeon', node: bossNode, back: 'encounter' }, []);
  const foesBattle = encounterCells(D, { phase: 'tactics', mode: 'dungeon', node: 1, back: 'encounter' }, []);
  const foesDuel = encounterCells(D, { phase: 'tactics', mode: 'duel', node: -1, back: 'encounter' }, enemies.slice(0, 3));
  assert.equal(foesBoss.size, 5); assert.equal(foesBattle.size, 4); assert.equal(foesDuel.size, 3);
  const m = tacticsModel(D, st, ks, foesBoss);
  assert.equal(m.foes.length, COLS * ROWS); assert.equal(m.foes.filter(c => c.filled).length, 5); assert.equal(m.foes.filter(c => c.boss).length, 1);
  const marked = m.foes.filter(c => c.mark); assert.equal(marked.length, 1, '마크는 한 칸'); assert.equal(marked[0].mark, '◎'); assert.equal(marked[0].markSub, ''); assert.ok(marked[0].filled, '기본 = 적이 있는 칸');
  const p = st.placed.find(x => x.slot === st.sel)!;
  const base = foeMarkCell(D, p, D.focusWho[0], foesBoss)!; assert.equal(marked[0].key, base);
  const all = [...foesBoss.keys()].map(k => k.split(':').map(Number));
  const sameRow = all.filter(([, r]) => r === p.row); if (sameRow.length) assert.equal(base, `${Math.max(...sameRow.map(([c]) => c))}:${p.row}`, '같은 줄이면 맨 앞(최전열 쪽) 적');
  const pOff = { ...p, row: 0 }; const b0 = foeMarkCell(D, pOff, D.focusWho[0], foesBoss)!; assert.equal(b0, '3:0', '줄 0 기사 = 같은 줄 최전열 잡몹');
  const pNone = { ...p, row: 2 }; const bMobs = foeMarkCell(D, pNone, D.focusWho[0], foesBattle)!; assert.ok(['3:1', '3:3'].includes(bMobs), '같은 줄에 적이 없으면 가장 가까운 칸(열 거리 + 줄 거리)');
  setFocus(D, st, 'who', '뒷줄'); const m2 = tacticsModel(D, st, ks, foesBoss), mk2 = m2.foes.find(c => c.mark)!;
  assert.ok(mk2.boss && mk2.col <= 1, '뒷줄 = 적 후열의 보스'); assert.equal(mk2.markSub, '뒷줄');
  setFocus(D, st, 'who', '다친 적'); const m3 = tacticsModel(D, st, ks, foesBoss), mk3 = m3.foes.find(c => c.mark)!;
  assert.ok(!mk3.boss && mk3.filled, '다친 적 ♥ = 잡몹 하나'); assert.equal(mk3.markSub, '♥');
  assert.equal(foeMarkCell(D, p, '뒷줄', foesBattle), foeMarkCell(D, p, '기본', foesBattle), '뒷줄에 적이 없으면 기본과 같은 칸');
  assert.equal(foeMarkCell(D, p, '기본', new Map()), null);
  const md = tacticsModel(D, { ...st, sel: -1 }, ks, foesDuel); assert.equal(md.foes.filter(c => c.filled).length, 3); assert.equal(md.foes.filter(c => c.mark).length, 0, '고른 기사가 없으면 마크 없음');
  assert.ok(!('enemy' in m), '옛 enemy 칸 이름은 그대로 없음(6단계 시험)');
});

test('팀 전술 7 — FC26식(8단계 2026-11-03 저녁 · 제제 «반응형으로 누르면 확장·축소»): 방침 3종뿐(아이콘·한 줄·두 줄 팁 — 수치 없음 · 전선 높이 0~100) · 임무마다 한 줄 short(개발 메모 낱말 없음) · 방침 ◀▶ 순환 · 레이더 6축 0~100(공격형 > 방어형 공격 · 임무를 바꾸면 모양이 바뀜) · 모델 = 고른 칸·방침 카드·지금 방침·칸 4줄(포커스 한 단어·열 이름·그림) · 역할 판(그림·한 줄·포커스 이름+한 줄)', () => {
  assert.equal(D.policies.length, 3, '방침은 3종(프리셋을 더 만들지 않는다)'); assert.deepEqual(D.policies.map(p => p.key), ['attack', 'defend', 'flex']);
  for (const p of D.policies) {
    assert.ok(p.icon.length > 0 && p.desc.length >= 4 && p.tip.length === 2 && p.tip.every(t => t.length >= 4 && !/\d/.test(t)), `${p.key} 카드 글(두 줄 팁 · 수치 없음)`);
    assert.ok(p.line >= 0 && p.line <= 100 && Number.isFinite(p.radar.atk + p.radar.def + p.radar.front), `${p.key} 전선 높이·레이더`);
  }
  for (const [k, m] of Object.entries(D.missions)) assert.ok(m.short.length >= 4 && !/확정|보류|제안|클로드|월|\(\d/.test(m.short), `${k} 한 줄 «${m.short}» 에 개발 메모 없음`);
  assert.equal(cyclePolicy(D, 'flex', 1), 'attack'); assert.equal(cyclePolicy(D, 'attack', -1), 'flex'); assert.equal(cyclePolicy(D, 'defend', 1), 'flex'); assert.equal(cyclePolicy(D, 'nope', 1), 'attack');
  const st = initialTactics(D, knights.slice(0, 3).map(k => k.type));
  const r0 = radarModel(D, st); assert.equal(r0.length, 6); assert.ok(r0.every(v => Number.isInteger(v) && v >= 0 && v <= 100), `레이더 ${r0}`);
  st.policy = 'attack'; const rA = radarModel(D, st); st.policy = 'defend'; const rD = radarModel(D, st); st.policy = 'flex';
  assert.ok(rA[0] > rD[0] && rA[1] < rD[1] && rA[2] >= rD[2], `공격형 공격 ${rA[0]} > 방어형 ${rD[0]} · 방어 반대 · 앞`);
  const p0 = st.placed[0], m0 = p0.mission; p0.mission = cycleMission(D, p0.col, m0, 1); const r1 = radarModel(D, st); p0.mission = m0;
  assert.notDeepEqual(r1, r0, '임무를 바꾸면 레이더가 바뀐다');
  const m = tacticsModel(D, st, knights.slice(0, 3));
  assert.equal(m.sel, 0); assert.equal(m.policyCards.length, 3); assert.deepEqual(m.policyCards.filter(c => c.on).map(c => c.key), ['flex']); assert.equal(m.policyCur.key, 'flex'); assert.ok(m.policyCur.desc.length > 0 && m.policyCur.line === 50);
  assert.equal(m.formation, D.ui.formationValue); assert.equal(m.radar.length, 6); assert.deepEqual(m.radar.map(a => a.label), D.ui.radarAxes); assert.deepEqual(m.radar.map(a => a.v), r0);
  const filled = m.ally.filter(c => c.filled); assert.equal(filled.length, 3);
  for (const c of filled) { assert.ok(c.colLabel.length > 0 && D.columns.some(x => x.label === c.colLabel), `${c.name} 열 이름`); assert.ok([...D.focusWho, ...D.focusWhere].includes(c.focus), `${c.name} 포커스 한 단어 «${c.focus}»`); }
  assert.ok(m.ally.filter(c => !c.filled).every(c => c.focus === '' && c.colLabel === '' && c.icon === ''), '빈 칸엔 4줄 없음');
  const mk = tacticsModel(D, st, knights.slice(0, 3).map(k => ({ ...k, icon: 'sword' }))); assert.ok(mk.ally.filter(c => c.filled).every(c => c.icon === 'sword') && mk.panel!.icon === 'sword', '그림이 칸·역할 판에');
  assert.ok(m.panel && m.panel.short === D.missions[m.panel.missionKey].short && m.panel.focusName.length > 0 && m.panel.focusLine.includes(m.panel.focusWhere.find(x => x.on)!.label) && m.panel.focusLine.includes(m.panel.focusWho.find(x => x.on)!.label));
  setFocus(D, st, 'who', '뒷줄'); const m2 = tacticsModel(D, st, knights.slice(0, 3)); assert.equal(m2.ally.find(c => c.sel)!.focus, '뒷줄'); assert.equal(m2.panel!.focusName, '뒷줄');
  for (const k of ['팀 전술', '역할', '포메이션', '전선 높이', '고급 ▾', '공격', '방어', '앞', '뒤', '지속', '범위']) assert.ok(JSON.stringify(D.ui).includes(k), `틀 글 «${k}»`);
});

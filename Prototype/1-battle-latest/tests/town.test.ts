// 영지(내정) 추측판 2026-11-16 — src/game/town.ts 의 순수 계산: 맡기기 · 한 번에 맡기기 · 모두 쉬기 · 귀환 정산 · 영지 성장 · 기억 값 거르기.
// 지키는 선(낮은 피로): 자원·기사단 가치는 내려가지 않는다 · 피로는 상한을 넘지 않는다 · 정산은 한 번(두 번째는 없음).
import test from 'node:test';
import assert from 'node:assert/strict';
import { firstRun, previewSpots, owned, PARTY_SIZE, recruit, toggleParty, townPlay, visitors, addPending, assign, autoAssign, gradeOf, knightValue, newTown, parseTown, pickKnight, restAll, settle, toggleControl, TOWN_DATA as D, townLevel, townModel } from '../src/game/town.ts';

test('영지 ①: 처음 = 시설 4 비어 있음 · 기사 3 피로 0 · 숙련 E · 영지 1단계 · 조작 끔', () => {
  const st = newTown(D), m = townModel(D, st, false);
  assert.equal(m.buildings.length, 4); assert.ok(m.buildings.every(b => b.chief === ''));
  assert.deepEqual(m.knights.map(k => k.name), ['포치', '라디아', '노르테']);
  assert.ok(m.knights.every(k => k.fat === 0 && k.grade === 'E'));
  assert.equal(m.level, 1); assert.equal(m.control.on, false); assert.equal(m.canRest, false);
  assert.deepEqual(m.sorties.map(s => s.key), ['dungeon', 'field', 'duel']);
});
test('영지 ②: 기사를 누르고 시설을 누르면 주임 · 다른 시설로 옮기면 옛 자리는 빔 · 같은 곳을 다시 = 내려놓음 · 한 마디가 나온다', () => {
  let st = pickKnight(D, newTown(D), 'radia');
  assert.equal(st.sel, 'radia'); assert.ok(st.line && st.line.text.length > 0);
  assert.ok(townModel(D, st, false).buildings.find(b => b.key === 'training')!.want, '특기가 맞는 시설이 표시된다');
  st = assign(D, st, 'tavern'); assert.equal(st.posts.tavern, 'radia'); assert.equal(st.sel, '');
  st = assign(D, pickKnight(D, st, 'radia'), 'training'); assert.equal(st.posts.tavern, ''); assert.equal(st.posts.training, 'radia');
  assert.equal(townModel(D, st, false).buildings.find(b => b.key === 'training')!.match, true);
  st = assign(D, pickKnight(D, st, 'radia'), 'training'); assert.equal(st.posts.training, '');
  assert.equal(assign(D, newTown(D), 'tavern').posts.tavern, '', '고른 기사 없이 빈 시설 = 아무 일 없음');
});
test('영지 ③: 한 번에 맡기기 = 특기가 맞는 곳부터(포치 주점 · 라디아 훈련소 · 노르테 치안 지원) · 한 기사는 한 곳만', () => {
  const st = autoAssign(D, newTown(D));
  assert.equal(st.posts.tavern, 'pochi'); assert.equal(st.posts.training, 'radia'); assert.equal(st.posts.patrol, 'norte'); assert.equal(st.posts.refinery, '');
  const used = Object.values(st.posts).filter(Boolean); assert.equal(new Set(used).size, used.length);
});
test('영지 ④: 귀환 정산 — 던전 3승(보스 포함) = 자원 · 피로 +1 뒤 주점이 풂 · 시설이 한 일 · 가치 오름 · 정산은 한 번', () => {
  let st = autoAssign(D, newTown(D));
  st = addPending(st, 'dungeon', { win: true, items: 1, fought: true }); st = addPending(st, 'dungeon', { win: true, items: 1 }); st = addPending(st, 'dungeon', { win: true, boss: true, items: 2 });
  const R = D.reward, done = settle(D, st, 3)!; assert.ok(done);
  assert.equal(done.state.res, R.nodeWin * 3 + R.bossWin + R.patrol + R.patrolMatch, '정련소엔 주임이 없어 자원 없음');
  assert.equal(done.state.wins, 3); assert.equal(done.state.pending, null);
  const F = D.fatigue, left = Math.max(0, F.perSortie - (F.tavernBase + F.tavernChief + F.tavernMatch));
  assert.ok(done.state.party.every(k => done.state.knights[k].fat === left), '출격한 기사: 피로 + 출격 − 주점(기본 + 주임 + 맞음)');
  assert.equal(done.state.knights.radia.skill, D.skill.chief + D.skill.match);
  assert.ok(done.state.value > st.value); assert.ok(done.report.value && done.report.value.to === done.state.value);
  assert.equal(done.report.lines.length, 3); assert.ok(done.report.facility.length >= 3); assert.ok(done.report.speaker);
  assert.equal(settle(D, done.state, 3), null, '두 번째 정산은 없다');
});
test('영지 ⑤: 낮은 피로 — 져도 잃는 것이 없다(자원·가치 그대로 이상) · 피로는 상한까지만 · 모두 쉬기 = 바로 0', () => {
  let st = newTown(D); const v0 = st.value;
  for (let i = 0; i < 9; i++) { st = addPending(st, 'dungeon', { fought: true }); const d = settle(D, st, 0)!; assert.ok(d.state.res >= st.res); assert.ok(d.state.value >= v0); st = d.state; }
  assert.ok(Object.values(st.knights).every(k => k.fat >= 0 && k.fat <= D.fatigue.max));
  // 주점 회복이 없으면 상한까지 쌓인다
  const D2 = { ...D, fatigue: { ...D.fatigue, tavernBase: 0 } }; let s2 = newTown(D2);
  for (let i = 0; i < 9; i++) { s2 = settle(D2, addPending(s2, 'field', { fought: true }), 0)!.state; }
  assert.ok(s2.party.every(k => s2.knights[k].fat === D.fatigue.max)); assert.equal(townModel(D2, s2, false).canRest, true);
  const r = restAll(D2, s2); assert.ok(Object.values(r.knights).every(k => k.fat === 0)); assert.ok(r.line && r.line.text.length > 0);
  assert.equal(s2.res, 9 * D.reward.fieldTry, '전장은 져도 조금 얻는다');
});
test('영지 ⑥: 영지 단계 = 번 자원의 문턱 · 숙련 등급 E→S · 기사단 가치는 내려가지 않는다 · 영지가 자라면 정산에 한 줄', () => {
  assert.equal(townLevel(D, 0), 1); assert.equal(townLevel(D, D.level.cost[0]), 2); assert.equal(townLevel(D, 99999), D.level.max);
  assert.equal(gradeOf(D, 0), 'E'); assert.equal(gradeOf(D, 3), 'D'); assert.equal(gradeOf(D, 999), 'S');
  const st = { ...newTown(D), value: 500 }; assert.equal(knightValue(D, st, 0), 500);
  let s = { ...newTown(D), res: D.level.cost[0] - 1 }; s = addPending(s, 'field', { win: true, fought: true });
  const d = settle(D, s, 0)!; assert.ok(d.report.levelUp.length > 0); assert.equal(townModel(D, d.state, false).level, 2); assert.deepEqual(townModel(D, d.state, false).visitors.map(v => v.name), ['루디']);
});
test('영지 ⑦: 기억 값 거르기 — 엉뚱한 값·모르는 기사·겹친 주임은 버리고 처음 값 · 제대로 된 값은 그대로 · 조작 스위치 · 이어하기 단추 이름', () => {
  assert.deepEqual(parseTown(D, null), newTown(D)); assert.deepEqual(parseTown(D, 'x'), newTown(D));
  const bad = parseTown(D, { res: -5, value: 'a', knights: { pochi: { fat: 99, skill: -1 }, ghost: { fat: 1, skill: 1 } }, posts: { tavern: 'pochi', training: 'pochi', nowhere: 'radia' }, pending: { kind: 'x' } });
  assert.equal(bad.res, 0); assert.equal(bad.value, D.value.base); assert.equal(bad.knights.pochi.fat, 0); assert.equal(bad.posts.tavern, 'pochi'); assert.equal(bad.posts.training, ''); assert.equal(bad.pending, null);
  const st = toggleControl(addPending(autoAssign(D, { ...newTown(D), res: 30 }), 'duel', { win: true }));
  const back = parseTown(D, JSON.parse(JSON.stringify(st)));
  assert.equal(back.res, 30); assert.deepEqual(back.posts, st.posts); assert.deepEqual(back.pending, st.pending); assert.equal(back.control, true);
  assert.equal(townModel(D, st, true).sorties[0].name, D.ui.resume); assert.equal(townModel(D, st, false).sorties[0].name, '던전');
});

test('영지 ⑧(2단계): 영지가 자라면 기사가 찾아온다 → 맞이하기(값 없음) → 가진 기사 4 · 출격 명단은 늘 3 · 대기 기사를 누르면 가장 지친 기사가 쉰다 · 출격한 기사만 지친다', () => {
  let st = { ...newTown(D), res: D.level.cost[0] };
  assert.deepEqual(visitors(D, st).map(k => k.key), ['rudi']); assert.equal(townModel(D, st, false).canPick, false);
  assert.equal(recruit(D, newTown(D), 'rudi').roster.length, 3, '아직 안 찾아온 기사는 못 맞이한다');
  st = recruit(D, st, 'rudi'); assert.deepEqual(owned(D, st).map(k => k.key), ['pochi', 'radia', 'norte', 'rudi']); assert.equal(visitors(D, st).length, 0);
  assert.equal(st.party.length, PARTY_SIZE); assert.ok(!st.party.includes('rudi')); assert.equal(townModel(D, st, false).canPick, true);
  st = { ...st, knights: { ...st.knights, radia: { fat: 3, skill: 0 } } };
  const sw = toggleParty(D, st, 'rudi'); assert.deepEqual(sw.party, ['pochi', 'rudi', 'norte'], '가장 지친 라디아가 쉰다');
  assert.equal(toggleParty(D, sw, 'rudi'), sw, '명단의 기사를 누르면 그대로');
  const D0 = { ...D, fatigue: { ...D.fatigue, tavernBase: 0 } }, done = settle(D0, addPending(sw, 'dungeon', { fought: true }), 0)!;
  assert.equal(done.state.knights.rudi.fat, D.fatigue.perSortie); assert.equal(done.state.knights.radia.fat, 3, '대기한 기사는 안 지친다');
  const back = parseTown(D, JSON.parse(JSON.stringify(sw))); assert.deepEqual(back.roster, sw.roster); assert.deepEqual(back.party, sw.party);
  assert.deepEqual(parseTown(D, { roster: ['ghost', 'elina'], party: ['elina', 'ghost', 'pochi'] }).party, ['pochi', 'radia', 'norte'], '엉뚱한 명단 = 처음 값');
});
test('영지 ⑨(2단계): 전투 규칙 덮개 — 루디·엘리나의 전투 종류가 생기고(라디아·포치의 사본 + 바꾼 값) 연계 짝이 더해진다 · 원래 덮개는 안 바뀐다', () => {
  const spec = { unitTypes: { radia: { hp: 380, cls: 'swordShield' }, pochi: { hp: 300, cls: 'lance' } }, arena: { combo: { bonds: [{ a: 'radia', b: 'pochi', on: true }] } } };
  const o = townPlay(spec, D) as typeof spec & { unitTypes: Record<string, { hp: number; cls: string }> };
  assert.equal(o.unitTypes.rudi.cls, 'swordShield'); assert.equal(o.unitTypes.rudi.hp, 340); assert.equal(o.unitTypes.elina.cls, 'lance');
  assert.ok(o.arena.combo.bonds.some(b => b.a === 'rudi' && b.b === 'radia')); assert.equal(spec.arena.combo.bonds.length, 1); assert.equal((spec.unitTypes as Record<string, unknown>).rudi, undefined);
});

test('영지 ⑩(2단계): 귀환 한 마디 = 가장 빛난 기사가 자기 성향대로 한 일을 숫자와 함께 말한다 · 정산에 «가장 빛난 기사» 한 줄 · 기록이 없으면 평소 말', () => {
  let st = newTown(D);
  st = addPending(st, 'dungeon', { win: true, fought: true, notes: { pochi: { kills: 1, mvp: false }, radia: { kills: 2, mvp: true }, norte: { kills: 1, mvp: false } } });
  st = addPending(st, 'dungeon', { win: true, notes: { pochi: { kills: 0, mvp: false }, radia: { kills: 1, mvp: true }, norte: { kills: 3, mvp: false } } });
  assert.deepEqual(st.pending!.notes.radia, { fights: 2, kills: 3, mvp: 2 });
  const r = settle(D, st, 0)!.report;
  assert.equal(r.speaker!.name, '라디아'); assert.ok(r.speaker!.text.includes('2번 모두 제 자리를') && r.speaker!.text.includes('3번'));
  assert.ok(r.lines.some(l => l.text.includes('라디아') && l.text.includes('MVP 2번')));
  const plain = settle(D, addPending(newTown(D), 'field', { fought: true }), 0)!.report; assert.ok(plain.speaker && plain.speaker.text.length > 0 && !plain.lines.some(l => l.text.includes('MVP')));
});

// ── 영지 다듬기(2026-11-16 — 표 → 한 장면): 장면 속 자리 · 상태 표시 · 출격 미리보기 · 정산의 «떠오르는 숫자» · 첫 실행 스위치 ──
test('영지 ⑪: 장면 속 자리 — 맡은 기사는 그 건물 칸의 오른쪽(일하는 자리), 쉬는 기사 · 찾아온 기사는 앞마당에 가운데부터 · 서로 겹치지 않는다(기사 다섯 · 어떤 배치든)', () => {
  let st = newTown(D); const m0 = townModel(D, st, false);
  assert.equal(m0.spots.length, 3); assert.ok(m0.spots.every(s => !s.work && !s.visitor)); assert.deepEqual(m0.spots.map(s => s.x), [35, 50, 65]);
  st = assign(D, pickKnight(D, st, 'radia'), 'training'); const m1 = townModel(D, st, false), r = m1.spots.find(s => s.key === 'radia')!;
  assert.ok(r.work && r.x > 25 + 14 + 1 && r.x < 50, '훈련소(둘째 칸) 건물 도형(칸의 왼쪽 15%)의 오른쪽');
  assert.equal(m1.knights.find(k => k.key === 'radia')!.at, 'training');
  st = { ...st, res: 90 }; assert.equal(townModel(D, st, false).spots.filter(s => s.visitor).length, 2, '찾아온 기사 둘도 앞마당에');
  st = recruit(D, recruit(D, st, 'rudi'), 'elina');
  for (const posts of [autoAssign(D, st).posts, newTown(D).posts]) {
    const m = townModel(D, { ...st, posts }, false), yard = m.spots.filter(s => !s.work).map(s => s.x).sort((a, b) => a - b), work = m.spots.filter(s => s.work).map(s => s.x);
    assert.equal(m.spots.length, 5); assert.equal(new Set(m.spots.map(s => s.key)).size, 5);
    for (let i = 1; i < yard.length; i++) assert.ok(yard[i] - yard[i - 1] >= 9.5, '앞마당 간격 ≥ 기사 도형 넓이(장면의 9%)');
    assert.ok(yard.every(x => x >= 5 && x <= 95)); assert.equal(new Set(work).size, work.length);
    for (const x of work) { const inCol = x % 25; assert.ok(inCol - 4.5 >= 15 && inCol + 4.5 <= 25.5, '일하는 자리는 제 칸 안 · 건물 도형과 안 겹침'); }
  }
});
test('영지 ⑫: 건물 상태 표시(● 비었음 → ✓ 맡는 중 → ✓ 잘 맞는 일) · 팻말 글 · 성향마다 다른 박자 · 글줄을 늘리는 값이 없다(첫 화면 = 한 마디 없음)', () => {
  let st = newTown(D); let m = townModel(D, st, false);
  assert.ok(m.buildings.every(b => b.mark === 'todo' && b.sign.includes(b.name) && b.short.length > 0)); assert.equal(m.line, null);
  st = assign(D, pickKnight(D, st, 'radia'), 'tavern'); m = townModel(D, st, false); assert.equal(m.buildings.find(b => b.key === 'tavern')!.mark, 'ok');
  st = assign(D, pickKnight(D, st, 'radia'), 'training'); m = townModel(D, st, false); const tr = m.buildings.find(b => b.key === 'training')!; assert.equal(tr.mark, 'match'); assert.ok(tr.sign.includes('라디아'));
  assert.equal(new Set(D.knights.map(k => k.look.beat)).size, D.knights.length, '대기 몸짓의 박자는 기사마다 다르다');
  assert.equal(new Set(D.knights.map(k => k.disp)).size, D.knights.length, '지금 다섯 기사는 성향이 서로 달라 몸짓도 다르다');
  assert.ok(m.lineId > 0 && m.lineInfo.includes('병사 교관'));
});
test('영지 ⑬: 출격 미리보기 = 명단 셋 + 성향의 꼬리표 · 한 줄(전투 화면과 같은 문구 표) · 명단을 바꾸면 미리보기도 바뀐다', () => {
  let st = newTown(D); let m = townModel(D, st, false);
  assert.deepEqual(m.preview.who.map(k => k.key), st.party); assert.ok(m.preview.who.every(k => k.tag.length > 0 && k.desc.length > 3 && k.dispColor.startsWith('#')));
  assert.equal(m.preview.hint, '', '기사가 셋이면 바꿀 것이 없다'); assert.equal(m.canPick, false);
  st = recruit(D, { ...st, res: 90 }, 'elina'); st = toggleParty(D, st, 'elina'); m = townModel(D, st, false);
  assert.ok(m.preview.who.some(k => k.key === 'elina' && k.disp === 'breakthrough')); assert.ok(m.preview.hint.length > 0); assert.equal(m.preview.who.length, PARTY_SIZE);
});
test('영지 ⑭: 정산 보고 — 시설이 한 일마다 «어느 건물 위에 · 무엇이 떠오르나» · 자원 앞 → 뒤 · 영지 단계 앞 → 뒤 · 주임 없는 주점은 줄이 없다(−0 을 보여 주지 않는다)', () => {
  let st = autoAssign(D, newTown(D)); st = addPending(st, 'dungeon', { win: true, fought: true });
  const a = settle(D, st, 0)!.report; assert.ok(a.facility.length >= 3); assert.ok(a.facility.every(l => l.at && l.gain && D.buildings.some(b => b.key === l.at)));
  assert.equal(a.res.from, 0); assert.ok(a.res.to > 0); assert.deepEqual(a.level, { from: 1, to: 1 }); assert.ok(a.skip.length > 0);
  const b = settle(D, addPending(newTown(D), 'dungeon', { win: true, fought: true }), 0)!.report; assert.equal(b.facility.length, 0);
  const c = settle(D, addPending({ ...newTown(D), res: D.level.cost[0] - 1 }, 'dungeon', { win: true, fought: true }), 0)!.report; assert.deepEqual(c.level, { from: 1, to: 2 }); assert.ok(c.levelUp.length > 0);
});
test('영지 ⑮: 첫 실행 스위치(⚑) — 아무 기록이 없을 때만 · 주소 ?first=0 끔 · ?first=1 켬 · 자동 시험 중엔 주소로 켤 때만 · 한 번 나가면 다시는 아님', () => {
  const st = newTown(D);
  assert.equal(firstRun(D, st, null, false), D.firstRun.skipTown); assert.equal(firstRun(D, st, '0', false), false); assert.equal(firstRun(D, st, '1', true), true); assert.equal(firstRun(D, st, null, true), false);
  assert.equal(firstRun(D, { ...st, runs: 1 }, '1', false), false); assert.equal(firstRun(D, { ...st, wins: 1 }, '1', false), false); assert.equal(firstRun(D, { ...st, res: 3 }, '1', false), false);
  assert.equal(firstRun(D, addPending(st, 'duel', { fought: true }), '1', false), false);
});

// ── 검수 반영(2026-11-16 저녁): 출격 미리보기의 자리 · 작은 단추의 글 · 출격의 본 길 ──
test('영지 ⑯: 출격 미리보기 자리 — 셋이 겹치지 않는다(줄마다 한 명) · 뒤 줄은 앞 줄보다 왼쪽 · 적 쪽(62% 너머)에 서지 않는다 · 명단을 바꾸면 «가는 자리»가 눈에 띄게 달라진다', () => {
  const base = townModel(D, newTown(D), false).preview;
  assert.equal(base.who.length, 3); assert.equal(new Set(base.who.map(k => k.fy)).size, 3, '줄마다 한 명');
  for (const k of base.who) { assert.ok(k.fx < 62 && k.fx > 0 && k.fy >= 15 && k.fy <= 85); assert.equal(k.row === 'back', k.fx < 23, '뒤 줄 칸 = 왼쪽 23%'); }
  const po = base.who.find(k => k.key === 'pochi')!, no = base.who.find(k => k.key === 'norte')!, ra = base.who.find(k => k.key === 'radia')!;
  assert.ok(po.gx > no.fx && po.gx < no.fx + 15 && Math.abs(po.gy - no.fy) <= 10, '보호(포치) = 뒤 줄 동료(노르테)의 바로 앞으로'); assert.deepEqual([ra.gx, ra.gy], [ra.fx, ra.fy], '고수(라디아) = 제자리'); assert.deepEqual([no.gx, no.gy], [no.fx, no.fy], '후방(노르테) = 제자리(쏜다)');
  let st = recruit(D, recruit(D, { ...newTown(D), res: 90 }, 'rudi'), 'elina'); st = { ...st, party: ['elina', 'rudi', 'norte'] };
  const next = townModel(D, st, false).preview, el = next.who.find(k => k.key === 'elina')!, ru = next.who.find(k => k.key === 'rudi')!;
  assert.ok(el.gx > 80, '돌파(엘리나) = 적 뒤쪽까지'); assert.ok(ru.gx > ru.fx + 10 && ru.gx < 62, '거부(루디) = 앞으로 한 걸음 — 적 칸에는 안 들어간다');
  assert.notDeepEqual(base.who.map(k => [k.gx, k.gy]), next.who.map(k => [k.gx, k.gy]));
  assert.deepEqual(previewSpots([{ key: 'a', row: 'front', disp: 'protect' }]).map(s => [s.fx, s.fy, s.gx, s.gy]), [[32, 50, 32, 50]], '혼자면 지킬 동료가 없다 — 제자리');
});
test('영지 ⑰: 작은 단추의 짧은 글 · 기사단 가치는 처음 오른 뒤부터 보인다(첫 화면 글줄 8) · 출격의 본 길은 던전 하나 · 출격 글에 숫자로 센 «기사 3»이 없다', () => {
  const m = townModel(D, newTown(D), false);
  assert.ok(m.autoShort.length >= 2 && m.autoShort.length <= 4 && m.restShort.length >= 2 && m.restShort.length <= 4); assert.equal(m.valueShown, false); assert.equal(m.canRest, false);
  const after = settle(D, addPending(newTown(D), 'dungeon', { win: true, fought: true }), 0)!.state; assert.equal(townModel(D, after, false).valueShown, true); assert.equal(townModel(D, after, false).canRest, true);
  assert.deepEqual(m.sorties.filter(s => s.main).map(s => s.key), ['dungeon']); assert.ok(m.sorties.every(s => !/기사 3/.test(s.note) && s.note.length <= 22));
});

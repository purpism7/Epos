// v0 아레나 화면 2단계 «읽힘 층» 시험(브라우저 없이) — 02_시스템설계/v0-화면-설계.md 5절 «Node: 문구 표·색표 데이터 검사(성향 10 · 이유 12 전부) · 이유 3줄 함수» +
// 경험 대장 2-7(R-1 그림 체계 · J-1 손맛 순간 감지 · D-1 보기 스위치 기본값)의 순수 함수: 조사 고르기 · 전투 기록 줄 · 손맛 순간 · «이긴 이유» 3줄.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { SimEvent } from '../src/sim/types.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { arenaKnights, MODE_NAMES, REASONS, HOLD_REASONS } from '../src/sim/arena.ts';
import { secToTicks } from '../src/sim/time.ts';
import { arenaRulesFrom } from '../src/game/arenaRules.ts';
import { ARENA_TEXT, clockText, fillKo, josa, VIEW_KEYS } from '../src/game/arenaText.ts';
import { defaultFormation, formationRules, type Formation } from '../src/game/arenaFormation.ts';
import { ArenaStats, arenaHeadline } from '../src/game/arenaStats.ts';
import { MomentTracker, type Moment } from '../src/game/arenaMoments.ts';
import { ArenaLogBook } from '../src/game/arenaLog.ts';
import { arenaWhy, whyScenes } from '../src/game/arenaWhy.ts';
import { intentIcon, intentWord } from '../src/game/arenaRead.ts';
import { parseShow } from '../src/game/arenaApp.ts';
import { DEFAULT_VIEW } from '../src/game/present.ts';
import { ICONS } from '../src/ui/arenaIcons.ts';

const base = rulesJson as unknown as Rules;
const arena0 = arenaRulesFrom(base);
const T = ARENA_TEXT;
const formation = (patch: Partial<Formation> = {}): Formation => ({ ...defaultFormation(arena0), ...patch });
const M = DEFAULT_VIEW.arena.moments;
const cfg = { sweepMin: M.sweepMin, saveHp: M.saveHp, saveSurviveSec: M.saveSurviveSec, saveGapSec: M.saveGapSec };
function battle(rules: Rules, seed: number): { w: ReturnType<typeof createWorld>; ev: SimEvent[] } {
  const w = createWorld(rules, seed), ev: SimEvent[] = [];
  let g = 0; while (!w.result && g++ < 100000) { step(w, []); ev.push(...w.events); }
  return { w, ev };
}

test('읽힘 1 — 그림 체계 데이터(대장 2-7 R-1): 성향 10종·의도(이유 12 · 의도 4 · 아끼는 이유 2)·기록 줄·손맛 순간·보기 스위치의 그림 이름이 모두 있다 · 대장 예시 그대로(방패·두 칼·뒤로·깃발·과녁·번개·반격) · 성향과 의도가 같은 체계', () => {
  const disps = Object.keys(arena0.dispositions!);
  assert.equal(disps.length, 10);
  for (const k of disps) assert.ok(ICONS[T.dispositions[k].icon], `성향 ${k} 그림 «${T.dispositions[k].icon}»`);
  assert.equal(new Set(disps.map(k => T.dispositions[k].icon)).size, 10, '성향 그림은 서로 다르다');
  assert.equal(REASONS.length, 14);   // 명세 맞춤(2026-11-16): 상성 affinity 를 끝에 더함 · 진형 이웃 돕기 help(2026-11-28)
  assert.deepEqual(Object.keys(T.intent.icon.byReason).sort(), [...REASONS].sort(), '의도 이유 12개 전부 그림(모르는 코드 없음)');
  for (const r of REASONS) assert.ok(ICONS[T.intent.icon.byReason[r]], `이유 ${r} 그림`);
  for (const m of MODE_NAMES) if (m !== 'engage') { assert.ok(ICONS[T.intent.icon.byMode[m]], `의도 ${m} 그림`); assert.ok(T.intent.byMode[m], `의도 ${m} 글`); }
  for (const m of Object.keys(T.intent.icon.byMode)) assert.ok((MODE_NAMES as readonly string[]).includes(m), `모르는 의도 ${m}`);
  assert.deepEqual(Object.keys(T.intent.icon.ultHold).sort(), [...HOLD_REASONS].sort());
  for (const h of HOLD_REASONS) assert.ok(ICONS[T.intent.icon.ultHold[h]]);
  // 대장 2차 예시 그대로: 방패 = 막아섬·보호 · 맞댄 두 칼 = 결투 · 뒤로 = 물러섬 · 깃발 = 자리 지킴 · 과녁 = 마무리 · 번개 = 돌파·뒤를 침 · 되받아치기 = 반격
  const I = T.intent.icon;
  assert.deepEqual([I.byReason.protect, I.byMode.guard, I.byReason.duel, I.byMode.retreat, I.byMode.hold, I.byReason.weakest, I.byReason.backline, I.byReason.counter], ['shield', 'shield', 'swords', 'back', 'flag', 'target', 'bolt', 'counter']);
  // 같은 체계: 성향 그림이 그 성향의 대표 의도 그림과 같다
  assert.deepEqual([T.dispositions.protect.icon, T.dispositions.duel.icon, T.dispositions.breakthrough.icon, T.dispositions.evasive.icon, T.dispositions.holdLine.icon, T.dispositions.pursuit.icon], [I.byReason.protect, I.byReason.duel, I.byReason.backline, I.byMode.retreat, I.byMode.hold, I.byReason.fleeing]);
  for (const [k, v] of Object.entries(T.logIcon)) assert.ok(ICONS[v], `기록 줄 ${k} 그림`);
  for (const k of ['sweep', 'break', 'save'] as const) { const m = T.moments[k]; assert.ok(ICONS[m.icon] && m.title && m.log && m.sub, `손맛 순간 ${k}`); }
  assert.deepEqual(Object.keys(T.views), [...VIEW_KEYS], '보기 스위치 = 8개(차례 그대로 — 4단계 행동 보기 H 포함)');
  for (const k of VIEW_KEYS) assert.ok(ICONS[T.views[k].icon] && T.views[k].key.length === 1, `보기 ${k}`);
  assert.deepEqual(['T', 'L', 'J', 'H'], [T.views.tags.key, T.views.lines.key, T.views.judge.key, T.views.actions.key], '지시서 키(T 성향 꼬리표 · L 선 · J 판단 보기) · 4단계 H 행동 보기');
  assert.equal(new Set(VIEW_KEYS.map(k => T.views[k].key)).size, VIEW_KEYS.length, '보기 키는 서로 다르다');
  for (const k of VIEW_KEYS) assert.ok(!['M', '1', '2', '3', '`'].includes(T.views[k].key), `보기 키 ${T.views[k].key} 가 다른 키(M 소리 · 숫자 1 왼쪽 키 성능 표 · 1·2·3 전술)와 겹침`);
  for (const a of ['dist', 'hpLack', 'keep', 'cluster', 'depth', 'allyThreat', 'strength', 'fleeing', 'ranged']) assert.ok(T.judge.axes[a], `판단 보기 축 이름 ${a}`);
  for (const t of Object.values(T.types)) assert.ok(ICONS[t.icon]);
  for (const [k, t] of Object.entries(T.tactics)) assert.ok(ICONS[t.icon], `전술 ${k} 그림`);
  for (const k of ['slow', 'play', 'fast']) assert.ok(ICONS[k], `배속 그림 ${k}`);
  // 보기 스위치 기본값(대장 D-1 «돕지 않는 요소는 기본값이 핵심을 가리지 않는 쪽»): 말풍선·판단 보기 끔 · 성향 꼬리표·선·의도는 켬(지시서 3-2 «기본 켬»)
  const S = DEFAULT_VIEW.arena.show;
  assert.deepEqual(Object.keys(S).sort(), [...VIEW_KEYS].sort());
  assert.deepEqual([S.tags, S.lines, S.intent, S.words, S.speech, S.judge, S.actions, S.log], [true, true, true, false, false, false, true, true], '보조 글도 기본 끔(대장 2-7 «글은 보조 — 켜기 스위치» · 시험 방식 «글 안 읽고 하기») · 행동 보기는 기본 켬(4단계 — 클릭하면 뜸, 2026-11-03)');
  assert.match(DEFAULT_VIEW.arena.ultColor.ally, /^#[0-9a-f]{6}$/i); assert.match(DEFAULT_VIEW.arena.ultColor.enemy, /^#[0-9a-f]{6}$/i);
  assert.notEqual(DEFAULT_VIEW.arena.ultColor.ally, DEFAULT_VIEW.arena.ultColor.enemy, '필살기 예고 색 = 아군·적 다름(지시서 3-6)');
  // 기억된 보기 거르기: 참·거짓만 받고 나머지는 기본
  assert.deepEqual(parseShow(null, S), S);
  assert.deepEqual(parseShow({ tags: false, speech: true, lines: 'yes', judge: 1 }, S), { ...S, tags: false, speech: true });
});

test('읽힘 2 — 의도 → 그림·글(지시서 3-4): engage 가 아니면 의도 그림·글 · engage 면 이유 그림·글 · 모든 의도·이유 조합이 그림을 갖는다', () => {
  assert.equal(intentIcon(T, 'engage', 'backline'), 'bolt'); assert.equal(intentWord(T, 'engage', 'backline'), '뒤를 친다!');
  assert.equal(intentIcon(T, 'guard', 'guard'), 'shield'); assert.equal(intentWord(T, 'guard', 'guard'), '막아선다');
  assert.equal(intentIcon(T, 'retreat', 'retreat'), 'back'); assert.equal(intentWord(T, 'hold', 'hold'), '자리를 지킨다');
  assert.equal(intentWord(T, 'engage', 'counter'), '반격!'); assert.equal(intentWord(T, 'engage', 'fleeing'), '도망 못 간다!'); assert.equal(intentWord(T, 'engage', 'ranged'), '원거리부터!');
  for (const m of MODE_NAMES) for (const r of REASONS) { assert.ok(ICONS[intentIcon(T, m, r)], `${m}/${r} 그림`); assert.ok(intentWord(T, m, r).length > 0, `${m}/${r} 글`); }
});

test('읽힘 3 — 조사 고르기 · 시각 글: «검 기사(전방 돌파)가» · «적 마법 기사를» · 받침(«적 창 기사 2»·«3») · «(으)로» · 판단 못 하면 그대로 · 0:12', () => {
  assert.equal(fillKo('{k}({d})이(가) {v}을(를) 쓰러뜨림', { k: '검 기사', d: '전방 돌파', v: '적 마법 기사' }), '검 기사(전방 돌파)가 적 마법 기사를 쓰러뜨림', '지시서 3-9 예시 그대로');
  assert.equal(josa('방패(보호)이(가)'), '방패(보호)가');
  assert.equal(josa('검(공격)이(가)'), '검(공격)이', '받침 있는 말');
  assert.equal(josa('검 기사 2을(를)'), '검 기사 2를'); assert.equal(josa('기사 3을(를)'), '기사 3을'); assert.equal(josa('기사 1과(와)'), '기사 1과');
  assert.equal(josa('마을(으)로'), '마을로', 'ㄹ 받침 = 로'); assert.equal(josa('검(으)로'), '검으로'); assert.equal(josa('기사(으)로'), '기사로');
  assert.equal(josa('Knight이(가)'), 'Knight이(가)', '영문은 판단 못 함 → 그대로');
  assert.equal(josa('은(는) 혼자'), '은(는) 혼자', '앞말 없음 → 그대로');
  assert.equal(clockText(12.9), '0:12'); assert.equal(clockText(0), '0:00'); assert.equal(clockText(65), '1:05'); assert.equal(clockText(59.99), '0:59');
});

test('읽힘 4 — 전투 기록 줄(지시서 3-9): 처치 · 필살기 시전 · 물러섬 · 보호 시작(같은 대상·5초 안 다시 없음) · 팀 전술 · 손맛 순간(금색) — 성향 이름 괄호 · 시각 · 그림 · 팀', () => {
  const R = formationRules(base, formation(), T), w = createWorld(R, 1), L = new ArenaLogBook(T, DEFAULT_VIEW.arena.log.guardGapSec);
  L.begin(w);
  const [a1, a2, a3] = arenaKnights(w, 0).map(u => u.id), [e1, e2, e3] = arenaKnights(w, 1).map(u => u.id);
  const out = L.feed([
    { t: 0, type: 'guard', id: a2, ally: a3 },
    { t: 60, type: 'guard', id: a2, ally: a3 },
    { t: 120, type: 'guard', id: a2, ally: a1 },
    { t: 120 + secToTicks(5), type: 'guard', id: a2, ally: a1 },
    { t: 120 + secToTicks(5) + 1, type: 'guard', id: a2, ally: a3 },
    { t: 700, type: 'enemyUltEnd', id: a1, skill: 'smash', reason: 'cast' },
    { t: 701, type: 'enemyUltEnd', id: e2, skill: 'lanceCharge', reason: 'break' },
    { t: 720, type: 'death', id: e3, by: a1 },
    { t: 730, type: 'retreat', id: e3, phase: 'start' },
    { t: 740, type: 'retreat', id: a3, phase: 'start' },
    { t: 741, type: 'retreat', id: a3, phase: 'end' },
    { t: 760, type: 'teamTactic', team: 0, tactic: 'attack' },
  ]);
  assert.deepEqual(out.map(e => [e.time, e.kind, e.team, e.icon, e.text]), [
    ['0:00', 'guard', 0, 'shield', '창 기사(보호 우선)가 마법 기사를 지킴'],
    ['0:07', 'guard', 0, 'shield', '창 기사(보호 우선)가 검 기사를 지킴'],
    ['0:11', 'ult', 0, 'star', '검 기사(전방 돌파) 궁극기 «스매싱»'],
    ['0:12', 'kill', 0, 'down', '검 기사(전방 돌파)가 적 마법 기사를 쓰러뜨림'],
    ['0:12', 'retreat', 1, 'back', '적 마법 기사(위험 회피) 물러섬'],
    ['0:12', 'retreat', 0, 'back', '마법 기사(후방 유지) 물러섬'],
    ['0:12', 'tactic', 0, 'tactic', '팀 전술 → 공격형'],
  ], '보호 시작: 마지막으로 적은 줄과 같은 대상 = 안 적음 · 다른 대상이라도 5초 안 = 안 적음(2초 뒤 a1 빠짐 · 7초 뒤 a1 적음 · 그 1틱 뒤 a3 빠짐) · 차단된 필살기(break)는 시전 줄 없음');
  void e1;
  const m: Moment = { kind: 'sweep', t: 800, team: 1, by: e1, n: 2, foe: -1, ally: -1, ok: true };
  const hot = L.moment(m);
  assert.deepEqual([hot.hot, hot.icon, hot.team, hot.text], [true, 'sweep', 1, '적 검 기사(결투 선호)의 궁극기가 2명을 쓸어버림']);
  assert.equal(L.momentText({ kind: 'save', t: 900, team: 0, by: a2, n: 0, foe: e2, ally: a3, ok: true }), '창 기사(보호 우선)가 위기의 마법 기사를 구함');
  assert.equal(L.momentText({ kind: 'break', t: 900, team: 0, by: a1, n: 0, foe: e2, ally: -1, ok: true }), '검 기사(전방 돌파)가 적 창 기사의 궁극기를 차단');
  assert.equal(L.recent(3).length, 3); assert.equal(L.recent(3)[2], hot);
});

test('읽힘 5 — 손맛 순간 감지(대장 J-1 · 작은 이벤트 줄): ⓐ 쓸어버림 = 필살기 한 번 2명 이상(스매싱 착탄 · 관통 돌진 끝 · 끊긴 필살기는 없음) ⓑ 차단 ⓒ 구했다(20% 이하 아군을 노리던 적을 막음 — 5초 살아남으면 확인 · 그 안에 쓰러지면 확인 안 됨 · 체력이 넉넉하면 아님 · 그로기 → 그 타격의 주인)', () => {
  const R = formationRules(base, formation(), T), w = createWorld(R, 1);
  const [a1, a2, a3] = arenaKnights(w, 0).map(u => u.id), [e1, e2, e3] = arenaKnights(w, 1).map(u => u.id);
  const hit = (t: number, src: number, dst: number, dmg = 10, kind: 'basic' | 'deputy' = 'basic'): SimEvent => ({ t, type: 'hit', src, dst, dmg, posture: 5, kind });
  const tr = () => { const m = new MomentTracker(cfg); m.begin(w); return m; };
  // ⓐ 스매싱: 예고 → 두 명 맞힘 → 착탄 = 쓸어버림 2 · 한 명 = 없음
  let m = tr();
  let got = m.feed([{ t: 10, type: 'enemyUlt', id: a1, skill: 'smash', x: 0, z: 0, target: e1, ticks: 180, phase1: 60 }, hit(190, a1, e1, 30, 'deputy'), hit(190, a1, e2, 30, 'deputy'), { t: 190, type: 'ultLand', id: a1, skill: 'smash', x: 0, z: 0, hits: 2 }, { t: 190, type: 'enemyUltEnd', id: a1, skill: 'smash', reason: 'cast' }]);
  assert.deepEqual(got.map(x => [x.kind, x.by, x.n, x.team, x.t]), [['sweep', a1, 2, 0, 190]]);
  m = tr();
  got = m.feed([{ t: 10, type: 'enemyUlt', id: a1, skill: 'smash', x: 0, z: 0, target: e1, ticks: 180, phase1: 60 }, hit(190, a1, e1, 30, 'deputy'), { t: 190, type: 'ultLand', id: a1, skill: 'smash', x: 0, z: 0, hits: 1 }]);
  assert.equal(got.length, 0, '한 명만 = 쓸어버림 아님');
  // 관통 돌진: 예고 → 발동(cast) → 출발 → 경로 두 명(다른 틱) → 끝 = 쓸어버림 2 · 같은 적 두 번은 한 명
  m = tr();
  got = m.feed([{ t: 10, type: 'enemyUlt', id: a2, skill: 'lanceCharge', x: 0, z: 0, target: e1, ticks: 180, phase1: 60 }, { t: 190, type: 'enemyUltEnd', id: a2, skill: 'lanceCharge', reason: 'cast' }, hit(195, a2, e1, 20, 'deputy'), hit(197, a2, e1, 20, 'deputy'), hit(199, a2, e3, 20, 'deputy'), { t: 205, type: 'dashEnd', id: a2, d: -1, hits: 2, endHits: 0, x: 0, z: 0 }]);
  assert.deepEqual(got.map(x => [x.kind, x.by, x.n]), [['sweep', a2, 2]]);
  // 끊긴 필살기(예고 중 차단) = 쓸어버림 없음(그 뒤 필살기 타격이 와도) · 대신 차단 순간(끊은 쪽)
  m = tr();
  got = m.feed([{ t: 10, type: 'enemyUlt', id: e1, skill: 'smash', x: 0, z: 0, target: a1, ticks: 180, phase1: 60 }, hit(50, a2, e1, 14), { t: 50, type: 'groggy', id: e1 }, { t: 50, type: 'ultBreak', id: e1, by: a2, skill: 'smash', reason: 'heavy' }, { t: 50, type: 'enemyUltEnd', id: e1, skill: 'smash', reason: 'break' }, hit(60, e1, a1, 30, 'deputy'), hit(60, e1, a2, 30, 'deputy'), { t: 60, type: 'ultLand', id: e1, skill: 'smash', x: 0, z: 0, hits: 2 }]);
  assert.deepEqual(got.map(x => [x.kind, x.by, x.foe, x.team]), [['break', a2, e1, 0]]);
  // ⓒ 구했다: e1 이 a3(마법 기사 247) 를 노림 → a3 체력 20% 이하(198 이상 피해) → a1 이 e1 을 쓰러뜨림 = 구했다(확인 전) → 5초 지나 a3 살아 있음 = 확인
  m = tr();
  const lowA3 = [hit(100, e1, a3, 100), hit(110, e1, a3, 100)];
  got = m.feed([{ t: 90, type: 'intent', id: e1, mode: 'engage', target: a3, reason: 'weakest' }, ...lowA3, { t: 120, type: 'death', id: e1, by: a1 }]);
  assert.deepEqual(got.map(x => [x.kind, x.by, x.foe, x.ally, x.ok]), [['save', a1, e1, a3, false]]);
  m.feed([{ t: 120 + secToTicks(5), type: 'intent', id: e2, mode: 'engage', target: a1, reason: 'nearest' }]);
  assert.equal(m.list[0].ok, true, '5초 살아남음 = 확인');
  // 같은 장면인데 a3 가 5초 안에 쓰러짐 = 확인 안 됨
  m = tr();
  m.feed([{ t: 90, type: 'intent', id: e1, mode: 'engage', target: a3, reason: 'weakest' }, ...lowA3, { t: 120, type: 'death', id: e1, by: a1 }, { t: 200, type: 'death', id: a3, by: e2 }]);
  m.finish();
  assert.deepEqual(m.list.map(x => [x.kind, x.ok]), [['save', false]]);
  // 판이 5초 전에 끝났어도 끝까지 살아 있으면 확인(finish)
  m = tr();
  m.feed([{ t: 90, type: 'intent', id: e1, mode: 'engage', target: a3, reason: 'weakest' }, ...lowA3, { t: 120, type: 'death', id: e1, by: a1 }]);
  m.finish(); assert.equal(m.list[0].ok, true);
  // 체력이 넉넉하면(50%) 아님 · 노리던 표적이 다른 아군이면 아님
  m = tr();
  got = m.feed([{ t: 90, type: 'intent', id: e1, mode: 'engage', target: a3, reason: 'weakest' }, hit(100, e1, a3, 120), { t: 120, type: 'death', id: e1, by: a1 }]);
  assert.equal(got.length, 0, '체력 51% = 위기 아님');
  // 그로기 → 그 타격(체간 그로기): 막은 기사 = 그 타격의 주인 · 같은 아군을 3초 안에 또 구하면 한 번
  m = tr();
  got = m.feed([{ t: 90, type: 'intent', id: e1, mode: 'engage', target: a3, reason: 'weakest' }, ...lowA3, { t: 130, type: 'groggy', id: e1 }, hit(130, a2, e1, 14), hit(140, a1, e1, 30, 'deputy')]);
  assert.deepEqual(got.map(x => [x.kind, x.by]), [['save', a2]], '그로기를 만든 a2 · 10틱 뒤 a1 의 필살기 = 3초 안이라 한 번');
  // 첫 격파 · 처음 물러선 때
  assert.equal(m.firstKill, null);
  m.feed([{ t: 300, type: 'retreat', id: a3, phase: 'start' }, { t: 400, type: 'retreat', id: a3, phase: 'start' }, { t: 500, type: 'death', id: e2, by: a1 }]);
  assert.deepEqual(m.firstKill, { t: 500, id: e2, by: a1 }); assert.equal(m.retreatAt.get(a3), 300);
});

test('읽힘 6 — 손맛 순간 감지(실제 판 — 기본 편성·거울·4 대 4, 시드 1~12): 쓸어버림 = 같은 필살기의 서로 다른 대상 2명 이상(이벤트로 다시 셈) · 차단 = 상대 팀 ultBreak 수 · 구했다의 아군은 그때 20% 이하 · 순간은 시간 순', () => {
  let sweeps = 0, breaks = 0, saves = 0;
  for (const f of [formation(), formation({ enemy: 'mirror' }), formation({ size: 4 })]) for (let seed = 1; seed <= 12; seed++) {
    const R = formationRules(base, f, T), { w, ev } = battle(R, seed), m = new MomentTracker(cfg);
    m.begin(createWorld(R, seed)); m.feed(ev); m.finish();
    const team = (id: number) => w.units[id].team;
    const brk = ev.filter(e => e.type === 'ultBreak' && team(e.id) !== team(e.by)).length;
    assert.equal(m.list.filter(x => x.kind === 'break').length, brk, `seed ${seed} 차단 수`);
    // 쓸어버림 다시 세기: 필살기 한 번(예고 시작 → 착탄·돌진 끝) 동안 그 기사의 필살기 타격 대상
    const open = new Map<number, Set<number>>(); let want = 0;
    for (const e of ev) {
      if (e.type === 'enemyUlt') open.set(e.id, new Set());
      else if (e.type === 'hit' && e.kind === 'deputy') open.get(e.src)?.add(e.dst);
      else if (e.type === 'enemyUltEnd' && e.reason !== 'cast') open.delete(e.id);
      else if ((e.type === 'ultLand' || e.type === 'dashEnd' || e.type === 'dashCancel') && open.has(e.id)) { if (open.get(e.id)!.size >= cfg.sweepMin) want++; open.delete(e.id); }
    }
    assert.equal(m.list.filter(x => x.kind === 'sweep').length, want, `seed ${seed} 쓸어버림 수`);
    for (let i = 1; i < m.list.length; i++) assert.ok(m.list[i].t >= m.list[i - 1].t, '시간 순');
    for (const s of m.list.filter(x => x.kind === 'save')) {
      const taken = ev.filter(e => e.type === 'hit' && e.dst === s.ally && e.t <= s.t).reduce((a, e) => a + (e as { dmg: number }).dmg, 0);
      assert.ok(R.unitTypes[w.units[s.ally].type].hp - taken <= R.unitTypes[w.units[s.ally].type].hp * cfg.saveHp + 1e-9, '구한 아군은 그때 20% 이하');
    }
    sweeps += m.list.filter(x => x.kind === 'sweep').length; breaks += brk; saves += m.list.filter(x => x.kind === 'save').length;
  }
  assert.ok(sweeps > 0 && breaks > 0 && saves > 0, `실제 판에서 세 순간이 모두 나온다(빈 시험 아님): 쓸어버림 ${sweeps} · 차단 ${breaks} · 구했다 ${saves}`);
});

test('읽힘 7 — «이긴 이유» 3줄(지시서 4절): ① 첫 격파(시각·쓰러진 쪽 성향) ② 이긴 팀에서 가장 많이 준 기사 ③ 결정적 장면 = 이긴 팀 장면 중 점수 최대(같으면 먼저) · 지면 «진 이유»(상대 팀 기준) · 무승부 = 두 팀 · 장면·격파 없음 문구', () => {
  const R = formationRules(base, formation(), T), w = createWorld(R, 1), st = new ArenaStats(T);
  st.begin(w);
  const [a1, a2, a3] = arenaKnights(w, 0).map(u => u.id), [e1, e2, e3] = arenaKnights(w, 1).map(u => u.id);
  st.feed([{ t: 100, type: 'hit', src: a1, dst: e3, dmg: 50, posture: 1, kind: 'basic' }, { t: 100, type: 'hit', src: a2, dst: e3, dmg: 80, posture: 1, kind: 'basic' }, { t: 120, type: 'hit', src: e1, dst: a1, dmg: 200, posture: 1, kind: 'basic' }, { t: 735, type: 'death', id: e3, by: a1 }]);
  w.result = { outcome: 'win', tick: 3000, allyAlive: 3, enemyAlive: 2 };
  const rows = st.table(w);
  const mo = (kind: Moment['kind'], t: number, team: 0 | 1, by: number, extra: Partial<Moment> = {}): Moment => ({ kind, t, team, by, n: 0, foe: -1, ally: -1, ok: true, ...extra });
  const moments = [mo('break', 300, 0, a1, { foe: e2 }), mo('save', 900, 0, a2, { foe: e1, ally: a3 }), mo('sweep', 1200, 1, e1, { n: 3 }), mo('save', 1300, 0, a3, { foe: e1, ally: a2, ok: false })];
  const retreatAt = new Map([[a3, 400], [e2, 500]]);
  const why = arenaWhy({ outcome: 'win', rows, firstKill: { t: 735, id: e3, by: a1 }, moments, retreatAt }, T);
  assert.equal(why.title, '이긴 이유');
  assert.deepEqual(why.lines, [
    '첫 격파 — 0:12 검 기사(전방 돌파)가 적 마법 기사(위험 회피)를 쓰러뜨림',
    '가장 많이 준 기사 — 창 기사(보호 우선) · 준 피해 80',
    '결정적 장면 — 0:15 창 기사(보호 우선)가 마법 기사를 지켜 냄',
  ], '③ = 이긴 팀(아군) 장면: 차단 30 · 확인된 구했다 34 · 물러섰다 살아남음 16 → 구했다 · 확인 안 된 구했다·적 쓸어버림은 빠짐');
  assert.deepEqual(whyScenes({ outcome: 'win', rows, firstKill: null, moments, retreatAt }, T).map(s => [s.kind, s.score]).sort(), [['break', 30], ['protect', 34], ['retreatSurvive', 16]].sort());
  // 지면(검토 반영 2026-11-02 · loseView 'ours' 기본): ① 우리 쪽 첫 쓰러짐(없으면 «쓰러진 기사 없음») ② 우리 쪽 가장 많이 맞은 기사 ③ 상대(이긴 쪽)의 결정적 장면 — 적 쓸어버림 3명(36) > 적 물러섰다 살아남음(16)
  const lose = arenaWhy({ outcome: 'lose', rows, firstKill: { t: 735, id: e3, by: a1 }, moments, retreatAt }, T);
  assert.equal(lose.title, '진 이유');
  assert.deepEqual(lose.lines, ['우리 쪽 첫 쓰러짐 — 쓰러진 기사 없음(남은 체력 비율로 짐)', '가장 많이 맞은 기사 — 검 기사(전방 돌파) · 받은 피해 200', '결정적 장면 — 0:20 적 검 기사(결투 선호)의 궁극기가 3명을 맞힘']);
  const lose2 = arenaWhy({ outcome: 'lose', rows, firstKill: { t: 735, id: e3, by: a1 }, moments, retreatAt, deaths: [{ t: 735, id: e3, by: a1 }, { t: 900, id: a2, by: e1 }] }, T);
  assert.equal(lose2.lines[0], '우리 쪽 첫 쓰러짐 — 0:15 창 기사(보호 우선)가 적 검 기사(결투 선호)에게 쓰러짐');
  assert.deepEqual(lose2.lineTeams, [0, 0, 1]);
  // 옛 틀(loseView 'winner' — 문구 표 한 칸): 상대 팀(이긴 쪽) 기준 — 가장 많이 준 = 적 검 기사
  const Tw = { ...T, why: { ...T.why, loseView: 'winner' as const } };
  const loseW = arenaWhy({ outcome: 'lose', rows, firstKill: { t: 735, id: e3, by: a1 }, moments, retreatAt }, Tw);
  assert.deepEqual(loseW.lines.slice(1), ['가장 많이 준 기사 — 적 검 기사(결투 선호) · 준 피해 200', '결정적 장면 — 0:20 적 검 기사(결투 선호)의 궁극기가 3명을 맞힘']);
  // ③ 은 ① 과 같은 순간(① 의 기사가 1초(sameMomentSec) 안에 한 일)을 다시 쓰지 않는다 — 0:12 a1 의 첫 격파와 같은 틱 a1 의 차단(30)은 빼고 다음(확인된 구했다 34 가 없으면 물러섰다 살아남음 16)
  const dup = arenaWhy({ outcome: 'win', rows, firstKill: { t: 735, id: e3, by: a1 }, moments: [mo('break', 735, 0, a1, { foe: e2 })], retreatAt }, T);
  assert.equal(dup.lines[2], '결정적 장면 — 0:06 마법 기사(후방 유지)가 물러섰다가 살아남음');
  // 돌진 필살기: 쓰러뜨린 틱(735)과 돌진이 끝나 «쓸어버림»이 확정된 틱(0.5초 뒤)이 달라도 같은 장면 — 빼고 · 1초 넘게 떨어지면 다른 장면
  const dash = arenaWhy({ outcome: 'win', rows, firstKill: { t: 735, id: e3, by: a1 }, moments: [mo('sweep', 735 + secToTicks(0.5), 0, a1, { n: 3 })], retreatAt }, T);
  assert.equal(dash.lines[2], '결정적 장면 — 0:06 마법 기사(후방 유지)가 물러섰다가 살아남음');
  const later = arenaWhy({ outcome: 'win', rows, firstKill: { t: 735, id: e3, by: a1 }, moments: [mo('sweep', 735 + secToTicks(1.5), 0, a1, { n: 3 })], retreatAt }, T);
  assert.equal(later.lines[2], '결정적 장면 — 0:13 검 기사(전방 돌파)의 궁극기가 3명을 맞힘');
  // «지켜 냄»은 지킨 아군이 끝까지 또는 10초(protectSurviveSec) 넘게 살아 있을 때만 — 곧(2초 뒤) 쓰러진 아군의 «지켜 냄»은 후보에서 빠짐
  const dieSoon = rows.map(r => r.id === a3 ? { ...r, deaths: 1, diedAt: 900 + secToTicks(2) } : r);
  assert.ok(!whyScenes({ outcome: 'win', rows: dieSoon, firstKill: null, moments, retreatAt: new Map() }, T).some(x => x.kind === 'protect'), '2초 뒤 쓰러짐 = 지켜 냄 아님');
  const dieLate = rows.map(r => r.id === a3 ? { ...r, deaths: 1, diedAt: 900 + secToTicks(11) } : r);
  assert.ok(whyScenes({ outcome: 'win', rows: dieLate, firstKill: null, moments, retreatAt: new Map() }, T).some(x => x.kind === 'protect'), '11초 뒤 쓰러짐 = 지켜 냄');
  // 무승부: 두 팀 모두에서 · 같은 점수면 먼저 일어난 것
  const tie = arenaWhy({ outcome: 'draw', rows, firstKill: null, moments: [mo('break', 700, 1, e2, { foe: a1 }), mo('break', 300, 0, a1, { foe: e2 })], retreatAt: new Map() }, T);
  assert.deepEqual(tie.lines, ['첫 격파 — 끝까지 아무도 쓰러지지 않음', '가장 많이 준 기사 — 적 검 기사(결투 선호) · 준 피해 200', '결정적 장면 — 0:05 검 기사(전방 돌파)가 적 창 기사의 궁극기를 끊음']);
  assert.equal(tie.title, '승부를 가른 장면');
  const none = arenaWhy({ outcome: 'win', rows, firstKill: null, moments: [], retreatAt: new Map() }, T);
  // 뚜렷한 장면이 없던 판([전투] 다듬기 2차): 힘 빠지는 문구 대신 그 판에서 있었던 것 하나 — 판을 끝낸 마지막 쓰러짐 → 가장 많이 맞고도 서 있던 기사 → (아무도 안 맞았으면) 짧은 한 줄
  assert.ok(none.lines[2].startsWith('끝까지 버틴 기사 —') && !none.lines[2].includes('비슷하게'), none.lines[2]);
  const fin = arenaWhy({ outcome: 'win', rows, firstKill: { t: 300, id: e3, by: a1 }, deaths: [{ t: 300, id: e3, by: a1 }, { t: 900, id: e2, by: a1 }], moments: [], retreatAt: new Map() }, T);
  assert.ok(fin.lines[2].startsWith('판을 끝낸 한 방 — 0:15'), fin.lines[2]);
  const quiet = arenaWhy({ outcome: 'win', rows: rows.map(r => ({ ...r, dmgTaken: 0 })), firstKill: null, moments: [], retreatAt: new Map() }, T);
  assert.equal(quiet.lines[2], T.why.decisiveNone);
});

test('읽힘 8 — «이긴 이유»(실제 판 시드 1~8 · 기본·거울): 늘 3줄 · ① 첫 격파는 실제 첫 쓰러짐(없으면 «아무도») · ② 이긴 팀 준 피해 최대 · ③ «결정적 장면 —»', () => {
  for (const f of [formation(), formation({ enemy: 'mirror' })]) for (let seed = 1; seed <= 8; seed++) {
    const R = formationRules(base, f, T), { w, ev } = battle(R, seed), st = new ArenaStats(T), m = new MomentTracker(cfg);
    st.begin(createWorld(R, seed)); st.feed(ev); m.begin(createWorld(R, seed)); m.feed(ev); m.finish();
    const rows = st.table(w), head = arenaHeadline(w.result!, [3, 3], T);
    const why = arenaWhy({ outcome: head.outcome, rows, firstKill: m.firstKill, moments: m.list, retreatAt: m.retreatAt, deaths: m.deaths }, T);
    assert.equal(why.lines.length, 3);
    const d0 = ev.find(e => e.type === 'death');
    if (head.outcome !== 'lose') { if (d0) assert.ok(why.lines[0].includes(rows.find(r => r.id === (d0 as { id: number }).id)!.name), `seed ${seed} 첫 격파 = 실제 첫 쓰러짐`); else assert.equal(why.lines[0], T.why.firstKillNone); }
    assert.deepEqual(m.deaths.map(d => d.id), ev.filter(e => e.type === 'death').map(e => (e as { id: number }).id), '쓰러짐 전부 = 이벤트 순서');
    if (head.outcome === 'lose') {
      // 지면(loseView 'ours'): ① 우리 쪽 첫 쓰러짐 ② 우리 쪽 가장 많이 맞은 기사
      const own = m.deaths.find(d => w.units[d.id].team === 0);
      if (own) assert.ok(why.lines[0].startsWith('우리 쪽 첫 쓰러짐 — ') && why.lines[0].includes(rows.find(r => r.id === own.id)!.name), `seed ${seed} 우리 쪽 첫 쓰러짐`); else assert.equal(why.lines[0], T.why.ownFirstDownNone);
      const mine = rows.filter(r => r.team === 0), hurt = mine.reduce((a, r) => (r.dmgTaken > a.dmgTaken || (r.dmgTaken === a.dmgTaken && r.id < a.id) ? r : a));
      assert.ok(why.lines[1].startsWith('가장 많이 맞은 기사 — ') && why.lines[1].includes(`${hurt.name}(`), `seed ${seed} 가장 많이 맞은 기사 ${hurt.name}`);
    } else {
      const side = head.outcome === 'win' ? 0 : -1, pool = rows.filter(r => side < 0 || r.team === side);
      const top = pool.reduce((a, r) => (r.dmgDealt > a.dmgDealt || (r.dmgDealt === a.dmgDealt && r.id < a.id) ? r : a));
      assert.ok(why.lines[1].includes(`${top.name}(`), `seed ${seed} 가장 많이 준 기사 ${top.name}`);
    }
    assert.ok(['결정적 장면 —', '판을 끝낸 한 방 —', '끝까지 버틴 기사 —'].some(h => why.lines[2].startsWith(h)) || why.lines[2] === T.why.decisiveNone, why.lines[2]);
    for (const l of why.lines) assert.ok(!/이\(가\)|을\(를\)|\{/.test(l), `조사·자리표시가 남지 않음: ${l}`);
  }
});

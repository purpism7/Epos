// [전투] 다듬기 2026-11-16 — 결과 창 맨 위 이야기(src/game/arenaStory.ts — 순수): 장면은 늘 1~2줄 · «다음엔 이렇게»는 진 판에만, 플레이어가 바꿀 수 있는 것만.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARENA_TEXT } from '../src/game/arenaText.ts';
import type { KnightRow } from '../src/game/arenaStats.ts';
import { nextTip, storyScenes, tipLine, type StoryIn, type StoryLine } from '../src/game/arenaStory.ts';

const T = ARENA_TEXT.story;
const row = (id: number, team: 0 | 1, name: string, p: Partial<KnightRow> = {}): KnightRow => ({ id, team, slot: id % 3, name, type: 'knightSword', disp: 'holdLine', dispLabel: '라인 고수', kills: 0, deaths: 0, assists: 0, dmgDealt: 0, dmgTaken: 0, groggyCaused: 0, ultCasts: 0, ultHits: 0, ultBroken: 0, breaks: 0, diedAt: -1, aliveSec: 30, aliveFrac: 1, score: 0, mvp: false, ...p });
const line = (text: string): StoryLine => ({ time: '0:10', icon: 'link', team: 0, text });
const base = (p: Partial<StoryIn> = {}): StoryIn => ({ outcome: 'lose', combos: [], moments: [], decisive: null, fallback: line('첫 격파'), rows: [row(1, 0, '포치'), row(2, 0, '라디아'), row(3, 0, '노르테'), row(4, 1, '적 A'), row(5, 1, '적 B')], ranged: new Set([3, 5]), timeUp: false, tactic: 'flex', tacticLabel: { attack: '공격형', defend: '방어형', flex: '유연형' }, ...p });

test('이야기 ① 장면: 연계가 먼저 → 결정적 장면 → 그 밖 · 같은 글은 한 번 · 많아도 2줄 · 하나도 없으면 «이유» 첫 줄', () => {
  assert.deepEqual(storyScenes(base()).map(l => l.text), ['첫 격파']);
  assert.deepEqual(storyScenes(base({ combos: [line('연계 1'), line('연계 2'), line('연계 3')], decisive: line('결정') })).map(l => l.text), ['연계 1', '연계 2']);
  assert.deepEqual(storyScenes(base({ combos: [line('연계 1')], decisive: line('결정'), moments: [line('구했다')] })).map(l => l.text), ['연계 1', '결정']);
  assert.deepEqual(storyScenes(base({ decisive: line('구했다'), moments: [line('구했다'), line('끊었다')] })).map(l => l.text), ['구했다', '끊었다']);
  assert.equal(storyScenes(base({ fallback: line('') })).length, 0, '쓸 글이 없으면 비운다');
});

test('이야기 ② 왜 졌나: 진 판에만 · 하나만 · 그 판에서 있었던 일(뒷줄이 먼저 · 한 명에게 몰림 · 원거리 적 · 시간 끝 · 첫 쓰러짐 · 그 밖) · 까닭 글엔 처방이 없다', () => {
  assert.equal(nextTip(base({ outcome: 'win' }), T), null); assert.equal(nextTip(base({ outcome: 'draw' }), T), null);
  const rows = (p: Record<number, Partial<KnightRow>>) => base().rows.map(r => ({ ...r, ...(p[r.id] ?? {}) }));
  let tip = nextTip(base({ rows: rows({ 3: { diedAt: 300, deaths: 1 }, 1: { diedAt: 900, deaths: 1 } }) }), T)!;
  assert.equal(tip.kind, 'backFirst'); assert.ok(tip.text.includes('노르테'));
  tip = nextTip(base({ rows: rows({ 2: { dmgTaken: 300, diedAt: 500, deaths: 1 }, 1: { dmgTaken: 60 }, 3: { dmgTaken: 40 }, 4: { dmgDealt: 400 } }) }), T)!;
  assert.equal(tip.kind, 'focused'); assert.ok(tip.text.includes('라디아') && tip.text.includes('75%'));
  tip = nextTip(base({ rows: rows({ 1: { dmgTaken: 100 }, 2: { dmgTaken: 100 }, 3: { dmgTaken: 100 }, 5: { dmgDealt: 200 }, 4: { dmgDealt: 50 } }) }), T)!;
  assert.equal(tip.kind, 'rangedFoe'); assert.ok(tip.text.includes('적 B'));
  assert.equal(nextTip(base({ timeUp: true, rows: rows({ 4: { dmgDealt: 100 } }) }), T)!.kind, 'timeUp');
  tip = nextTip(base({ rows: rows({ 1: { dmgTaken: 100, diedAt: 400, deaths: 1 }, 2: { dmgTaken: 100 }, 3: { dmgTaken: 100 }, 4: { dmgDealt: 300 } }) }), T)!;
  assert.equal(tip.kind, 'firstDown'); assert.ok(tip.text.includes('포치'));
  assert.equal(nextTip(base({ rows: rows({ 4: { dmgDealt: 10 } }) }), T)!.kind, 'other');
  for (const k of Object.keys(T.tips) as (keyof typeof T.tips)[]) { assert.ok(T.tipIcon[k], `그림 ${k}`); assert.ok(!T.tips[k].includes('→'), `까닭 글에 처방 없음: ${k}`); }
});

test('이야기 ③ 처방 한 줄: 숫자로 고른 것만 붙는다(«왜 → 무엇을 (근거)») · 오른 것이 없으면 그렇게 말한다 · 돌려 보지 못했으면 까닭만 · 빈 자리표시 없음', () => {
  const cause = nextTip(base({ rows: base().rows.map(r => (r.id === 3 ? { ...r, diedAt: 1, deaths: 1 } : r)) }), T)!;
  const up = tipLine(cause, { kind: 'policy', label: '방어형', base: { wins: 1, n: 3 }, got: { wins: 3, n: 3 } }, 8, T);
  assert.ok(up.text.startsWith(cause.text) && up.text.includes('→') && up.text.includes('방어형') && up.text.includes('1번') && up.text.includes('3번'), up.text);
  const hp = tipLine(cause, { kind: 'back', label: '포치', base: { wins: 2, n: 3 }, got: { wins: 2, n: 3 } }, 8, T);
  assert.ok(hp.text.includes('포치') && hp.text.includes('뒤로') && !hp.text.includes('번 →'), hp.text);
  const fw = tipLine(cause, { kind: 'forward', label: '라디아', base: { wins: 0, n: 3 }, got: { wins: 2, n: 3 } }, 8, T); assert.ok(fw.text.includes('앞으로'));
  const none = tipLine(cause, null, 8, T); assert.ok(none.text.includes('→') && none.text.includes('비슷'), none.text);
  assert.equal(tipLine(cause, null, 0, T).text, cause.text, '돌려 보지 못한 판 = 까닭만');
  for (const t of [up, hp, fw, none]) assert.ok(!/[{}]/.test(t.text), t.text);
});

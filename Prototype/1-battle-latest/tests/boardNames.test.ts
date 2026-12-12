// 이름표에서 능력치 글 떼기(2026-12-07 · 🔵 제제 «능력치 글만 떼요»): 볼 판 기사의 name(머리 위 이름표 · 해설 · 기록)엔 능력치 글이 없고 · 능력치 글은 note 에.
import test from 'node:test';
import assert from 'node:assert/strict';
import mental from '../src/data/arenaMental.json' with { type: 'json' };

const STAT = /판단력|방어술|민첩|승부욕|활동력|지능|대담성|패시브|안 막음/;
test('볼 판 이름 ① — 모든 볼 판 기사의 name 에 능력치 글 없음 · 한 팀 안에서 이름이 겹치지 않음 · 능력치 글은 note', () => {
  const boards = (mental as unknown as { boards: Record<string, { enemy?: { name: string; note?: string }[] }> }).boards;
  let notes = 0;
  for (const [k, b] of Object.entries(boards)) {
    const en = b.enemy ?? [];
    for (const e of en) { assert.ok(!STAT.test(e.name), `판 ${k} «${e.name}»`); if (e.note) { notes++; assert.ok(STAT.test(e.note), `판 ${k} note «${e.note}»`); } }
    assert.equal(new Set(en.map(e => e.name)).size, en.length, `판 ${k} 이름 겹침`);
  }
  assert.ok(notes >= 30, `note ${notes}`);
});

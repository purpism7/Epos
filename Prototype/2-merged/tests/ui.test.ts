// UI·게임 층 순수 모델 시험(Round 26): NPC 멘트 카드 줄 세우기(SpeechModel) · 대사 데이터 고르기(Dialogue) · 기사급 사망 → 방송 판단(broadcastFor). DOM 없이.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import dialogueJson from '../src/data/dialogue.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { SpeechModel, SPEECH_TIMING } from '../src/ui/speechModel.ts';
import { Dialogue, type DialogueDb } from '../src/game/dialogue.ts';
import { broadcastFor } from '../src/game/broadcastRule.ts';

const rules = rulesJson as unknown as Rules;
const T = SPEECH_TIMING, HOLD = T.enterSec + T.holdSec;

test('A-03 NPC 카드 줄 세우기(제제 확정): 한 줄 최대 2장 · 시간순 위→아래 · 3장째 = 맨 위 퇴장 → 남은 카드 위로 + 재배치 뒤 1초 더 · 상한 · 진영 독립 · 같은 NPC 바꿔 쓰기 · 숨김 중 시계 멈춤 · 초기화', () => {
  const m = new SpeechModel();
  // 1장
  let r = m.say(0, 'A', 'knight', 'a', 1, 0); assert.equal(r.kind, 'new'); assert.equal(r.evict, null); assert.equal(m.column(0).length, 1);
  // 2장 연속 — 위 A, 아래 B
  r = m.say(0, 'B', 'knight', 'b', 2, 0.3); assert.equal(r.kind, 'new'); assert.equal(r.evict, null); assert.deepEqual(m.column(0).map(c => c.name), ['A', 'B']);
  // 3장째 — 가장 오래된 A 퇴장, C 가 아래
  r = m.say(0, 'C', 'knight', 'c', 3, 0.6); assert.equal(r.kind, 'new'); assert.equal(r.evict?.name, 'A'); assert.ok(r.evict?.dying);
  assert.deepEqual(m.column(0).map(c => c.name), ['B', 'C'], '살아 있는 카드 = B(위) · C(아래)');
  // A 가 실제로 빠짐(DOM 제거 시점 0.8) → B·C 가 위로 올라감 → 둘 다 재배치 뒤 1초 더(minUntil = 0.8 + 0.22 + 1.0)
  const shifted = m.removed(r.evict!, 0.8); assert.deepEqual(shifted.map(c => c.name), ['B', 'C']);
  const B = m.column(0)[0]; assert.ok(Math.abs(B.minUntil - (0.8 + T.relayoutSec + T.relayoutBonusSec)) < 1e-9, `B 추가 유지 ${B.minUntil}`);
  // 정상 퇴장: B 의 기본 표시(0.3 + 1.72 = 2.02)는 지났지만 minUntil(2.02) — 둘이 거의 같다. 1.9 엔 안 나가고 2.03 엔 나간다
  assert.deepEqual(m.expire(1.9), []); assert.deepEqual(m.expire(2.03).map(c => c.name), ['B'], 'B 는 기본 표시 끝 + 재배치 보너스 뒤에 퇴장');
  // 상한: 재배치가 여러 번이어도 born + 표시 + maxExtraSec 를 넘지 않는다
  const m2 = new SpeechModel(); m2.say(0, 'X', 'k', 'x', 1, 0); const X = m2.column(0)[0];
  for (let k = 0; k < 6; k++) { const d = m2.say(0, `Y${k}`, 'k', 'y', 10 + k, 0.1 * k); if (d.evict) m2.removed(d.evict, 0.1 * k + 0.2); }
  assert.ok(X.dying, 'X 는 3장째가 오며 밀려났다(가장 오래된 것부터)');
  const m3 = new SpeechModel(); m3.say(0, 'P', 'k', 'p', 1, 0); const P = m3.column(0)[0];
  for (let k = 0; k < 5; k++) { const q = m3.say(0, 'Q', 'k', 'q', 2, 1 + k * 0.01); void q; m3.removed({ ...P, id: -1, side: 0 } as never, 1 + k * 0.01); }   // P 보다 앞선 카드가 빠진 것처럼(id −1) 다섯 번 재배치
  assert.ok(P.minUntil <= P.born + HOLD + T.maxExtraSec + 1e-9, `상한 ${P.minUntil} ≤ ${P.born + HOLD + T.maxExtraSec}`);
  // 진영 독립: 오른쪽 줄은 왼쪽 줄 수와 무관하게 2장
  const m4 = new SpeechModel(); m4.say(0, 'a', 'k', '1', 1, 0); m4.say(0, 'b', 'k', '2', 2, 0); const e1 = m4.say(1, 'E1', 'k', 'e', 101, 0), e2 = m4.say(1, 'E2', 'k', 'e', 102, 0);
  assert.equal(e1.evict, null); assert.equal(e2.evict, null); assert.equal(m4.column(0).length, 2); assert.equal(m4.column(1).length, 2);
  const e3 = m4.say(1, 'E3', 'k', 'e', 103, 0.1); assert.equal(e3.evict?.name, 'E1', '오른쪽 3장째는 오른쪽 맨 위만 밀어낸다'); assert.equal(m4.column(0).length, 2, '왼쪽은 그대로');
  // 같은 NPC 새 대사 = 바꿔 쓰기(카드 수 그대로, 시각 갱신) · 더 중요한 대사가 막 떴으면 덜 중요한 새 대사는 넘김
  const m5 = new SpeechModel(); m5.say(0, 'D', 'k', 'first', 7, 0, 3); const rr = m5.say(0, 'D', 'k', 'second', 7, 0.2, 1);
  assert.equal(rr.kind, 'ignore'); assert.equal(m5.column(0)[0].text, 'first');
  const rr2 = m5.say(0, 'D', 'k', 'third', 7, 1.0, 1); assert.equal(rr2.kind, 'replace'); assert.equal(m5.column(0)[0].text, 'third'); assert.equal(m5.column(0).length, 1);
  // 숨김(시네마틱) 동안 시계 멈춤: 2초 밀면 퇴장도 2초 늦는다
  const m6 = new SpeechModel(); m6.say(0, 'H', 'k', 'h', 1, 0); m6.shift(2); assert.deepEqual(m6.expire(HOLD + 0.5), []); assert.equal(m6.expire(HOLD + 2.1).length, 1);
  // 초기화: 잔상 없음
  m6.clear(); assert.equal(m6.cards.length, 0);
});

test('A-01 대사 데이터: 캐릭터 전용 → 클래스(@enemy 우선) → *@enemy → 공통 순서 · {target} 자리표시 · 없으면 null(오류 없음) · 반복 제한(cooldownSec) · 사건마다 우선순위·표시 길이', () => {
  const db = JSON.parse(JSON.stringify(dialogueJson)) as DialogueDb;
  const d = new Dialogue(db);
  // 공통 4종(Round 25 문구 유지)
  for (const [ev, text] of [['order_replaced', '알겠습니다, 명령을 우선 수행하겠습니다.'], ['approach_blocked', '이봐, 막지 말라고!'], ['approach_timeout', '이런, 제시간에 도착하지 못했군.'], ['casting_interrupted', '칫, 방해하지 말라고.']]) {
    const l = d.lookup('deputy1', 'swordShield', ev)!; assert.equal(l.text, text); assert.equal(l.from, '*');
  }
  // 적 기사 교전 의사·쓰러짐은 class:…@enemy 표에서 — 아군 같은 클래스에는 없다(아군 부관은 도발 대사를 안 한다) · 발견은 *@enemy 공통 + {target} 자리표시(Round 27)
  assert.equal(d.lookup('enemyKnight1', 'swordShield', 'enemy_challenge', true)?.text, '내가 상대하겠다.');
  assert.equal(d.lookup('enemyKnight1', 'sorceress', 'enemy_challenge', true)?.text, '불꽃이 너를 삼킬 것이다.');
  assert.equal(d.lookup('deputy1', 'swordShield', 'enemy_challenge', false), null);
  assert.equal(d.lookup('enemyKnight1', 'swordShield', 'enemy_spotted', true, { target: '지휘관' })?.text, '적 지휘관 발견!'); assert.equal(d.lookup('enemyKnight1', 'swordShield', 'enemy_spotted', true)?.from, '*@enemy');
  assert.equal(d.lookup('deputy1', 'swordShield', 'enemy_spotted', false), null, '아군은 발견 대사 없음(*@enemy 는 적만)');
  assert.equal(d.lookup('enemyKnight1', 'swordShield', 'enemy_hit_reaction', true), null, '피격 반응은 예약(문구 없음) = null');
  assert.equal(d.lookup('enemyKnight1', 'swordShield', 'knight_down', true)?.holdSec, 1.0, '쓰러지는 한마디는 짧게(1초)');
  // 전용 대사가 있으면 그것이 먼저
  db.lines['char:deputy2'].order_replaced = '넵, 바로 바꾸겠습니다!'; db.lines['class:swordShield'].approach_blocked = '비켜라!';
  const d2 = new Dialogue(db);
  assert.equal(d2.lookup('deputy2', 'swordShield', 'order_replaced')?.from, 'char:deputy2'); assert.equal(d2.lookup('deputy1', 'swordShield', 'order_replaced')?.from, '*');
  assert.equal(d2.lookup('deputy1', 'swordShield', 'approach_blocked')?.from, 'class:swordShield'); assert.equal(d2.lookup('deputy1', 'sorceress', 'approach_blocked')?.from, '*');
  // 모르는 사건·없는 캐릭터 = null, 던지지 않음
  assert.equal(d2.lookup('nobody', undefined, 'no_such_event'), null); assert.equal(d2.lookup('nobody', undefined, 'enemy_defeated'), null, '예약 사건(문구 없음) = null');
  // 반복 제한: 같은 캐릭터·사건은 cooldownSec 안에 다시 안 말함 · 다른 캐릭터는 독립
  assert.ok(d2.pick('enemyKnight1', 'swordShield', 'enemy_challenge', 10, true)); assert.equal(d2.pick('enemyKnight1', 'swordShield', 'enemy_challenge', 12, true), null); assert.ok(d2.pick('enemyKnight2', 'swordShield', 'enemy_challenge', 12, true)); assert.ok(d2.pick('enemyKnight1', 'swordShield', 'enemy_challenge', 16.5, true));
  assert.ok(d2.lookup('deputy1', 'swordShield', 'order_replaced')!.priority < d2.lookup('enemyKnight1', 'swordShield', 'knight_down', true)!.priority, '쓰러짐 > 취소 멘트');
});

test('B-01 기사급 사망 → 방송 판단: 아군 부관·적 기사만 · 지휘관 사망 = 방송 없음(패배 절차) · 병사 없음 · 공격자 반대 진영이면 양측 · 모르면 한 장 · 원인은 실제 cause 만', () => {
  const w = createWorld(rules, 1); const who = (ww: typeof w, u: typeof w.units[number]) => ({ name: `${u.role}${u.id}`, shape: ww.rules.unitTypes[u.type].shape });
  const C = w.units[w.commanderId], D = w.units[w.deputyIds[0]], H = w.units.find(u => u.type === 'hero')!, S = w.units.find(u => u.team === 1 && u.role === 'soldier')!;
  assert.equal(broadcastFor(w, { id: C.id, by: H.id, cause: 'heavy' }, who), null, '지휘관 사망 = 방송 없음');
  assert.equal(broadcastFor(w, { id: S.id, by: C.id, cause: 'basic' }, who), null, '병사 사망 = 방송 없음');
  const a = broadcastFor(w, { id: H.id, by: D.id, cause: 'smash' }, who)!; assert.equal(a.loser, 'enemy'); assert.equal(a.ally?.name, `deputy${D.id}`); assert.equal(a.enemy?.name, `knight${H.id}`); assert.equal(a.cause, '스매싱'); assert.ok(!a.single);
  const b = broadcastFor(w, { id: D.id, by: H.id, cause: 'heavy' }, who)!; assert.equal(b.loser, 'ally'); assert.equal(b.cause, '강공격'); assert.equal(b.enemy?.name, `knight${H.id}`);
  const c = broadcastFor(w, { id: H.id, by: -1 }, who)!; assert.ok(c.single); assert.equal(c.ally, null); assert.equal(c.cause, undefined, '원인을 모르면 생략');
  const d = broadcastFor(w, { id: H.id, by: S.id, cause: 'basic' }, who)!; assert.ok(d.single, '같은 편(적 병사)이 마지막 타격자면 경합이 아니라 한 장');
  const e = broadcastFor(w, { id: H.id, by: D.id, cause: 'fireball' }, who)!; assert.equal(e.cause, '파이어볼');
  assert.equal(broadcastFor(w, { id: H.id, by: D.id, cause: 'mystery' }, who)!.cause, 'mystery', '모르는 원인은 글자 그대로(지어내지 않음)');
  void step;
});

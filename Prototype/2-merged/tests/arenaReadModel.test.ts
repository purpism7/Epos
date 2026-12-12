// 아레나 «읽힘 층» 판정 시험(브라우저 없이 — 검토 반영 2026-11-02): 화면에 잇는 판정(src/game/arenaReadModel.ts)을 Node 로 본다 —
// 검토 지적 «다섯 군데를 고장 내도 시험이 통과»(의도 글 2초 반복 막기 · 말풍선 6초 간격 · 손맛 순간 짧은 멈춤 · 감지기에 이벤트 넘기기)의 판정 부분 +
// 머리 위 의도 그림 규칙(distinct — «→ 간다»·성향 꼬리표와 같은 그림은 비움) · 적 팀 방향 그림 뒤집기 · «구했다» 같은 틱 쓰러짐 · ④ 필살기 명중 스위치 ·
// 판 겹침 · 싸움 따라 당기기 상자 · 판단 보기 «왜 1위가 아닌가» 한 줄 · 비교용 주소.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { SimEvent } from '../src/sim/types.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { arenaKnights, dispositionName } from '../src/sim/arena.ts';
import { secToTicks } from '../src/sim/time.ts';
import { arenaRulesFrom } from '../src/game/arenaRules.ts';
import { ARENA_TEXT } from '../src/game/arenaText.ts';
import { defaultFormation, formationRules, type Formation } from '../src/game/arenaFormation.ts';
import { MomentTracker } from '../src/game/arenaMoments.ts';
import { ArenaReadModel, dangerPair, intentIcon, momentStopSec, plateIcon, repeatOk, speakOk, unitIntent, type PairUnit } from '../src/game/arenaReadModel.ts';
import { boxesHit, judgeWhyNotTop, plateOverlaps } from '../src/game/arenaRead.ts';
import { applyViewParams } from '../src/game/arenaApp.ts';
import { DEFAULT_VIEW, followRect, type ArenaShow } from '../src/game/present.ts';
import { DIRECTIONAL, iconSvg } from '../src/ui/arenaIcons.ts';

const base = rulesJson as unknown as Rules;
const arena0 = arenaRulesFrom(base);
const T = ARENA_TEXT;
const formation = (patch: Partial<Formation> = {}): Formation => ({ ...defaultFormation(arena0), ...patch });
const look = () => JSON.parse(JSON.stringify(DEFAULT_VIEW.arena)) as typeof DEFAULT_VIEW.arena;
const ALL: ArenaShow = { tags: true, lines: true, intent: true, words: true, speech: true, judge: false, actions: true, log: true };
const M = DEFAULT_VIEW.arena.moments;
const cfg = { sweepMin: M.sweepMin, saveHp: M.saveHp, saveSurviveSec: M.saveSurviveSec, saveGapSec: M.saveGapSec, saveByUlt: M.saveByUlt };

test('읽힘 판정 1 — 실제 판(기본·거울·무작위 × 시드 1~8, 한 틱씩): 말풍선 = 기사당 6초에 한 번 · 의도 글 = 같은 기사 2초 안 반복 없음 · 필살기 아낌 ⏳ = 막힘 없이 매번 · 손맛 순간 = 감지기에 이벤트가 다 들어감(따로 센 것과 같음) · 짧은 멈춤 = 순간이 난 틱에만 · 의도 그림 규칙(distinct) · 말풍선 끄면 0', () => {
  const L = look(), gapT = secToTicks(L.speech.gapSec), repeatT = secToTicks(L.intent.repeatSec), popT = secToTicks(L.intent.popSec), flashT = secToTicks(L.intent.flashSec);
  let says = 0, holds = 0, words = 0, moments = 0, shown = 0, plates = 0, flashSame = 0;
  for (const f of [formation(), formation({ enemy: 'mirror' }), formation({ enemy: 'random' })]) for (let seed = 1; seed <= 8; seed++) {
    const R = formationRules(base, { ...f, seed }, T), w = createWorld(R, seed), model = new ArenaReadModel(T, L), ref = new MomentTracker(cfg);
    model.begin(w); ref.begin(createWorld(R, seed));
    const lastSay = new Map<number, number>(), lastWord = new Map<number, number>();
    let g = 0;
    while (!w.result && g++ < 100000) {
      step(w, []);
      const ev: SimEvent[] = [...w.events];
      const out = model.feed(w, ev, ALL); ref.feed(ev);
      for (const b of out.says) { const p = lastSay.get(b.id); assert.ok(p === undefined || w.tick - p >= gapT, `seed ${seed} 말풍선 간격 ${b.id} ${p}→${w.tick}`); lastSay.set(b.id, w.tick); says++; }
      assert.equal(out.hitStopSec > 0, out.found.length > 0, '짧은 멈춤 = 순간이 난 틱에만');
      if (out.found.length) assert.equal(out.hitStopSec, L.moments.hitStopMs / 1000);
      moments += out.found.length;
      for (const e of ev) if (e.type === 'ultHold') { const k = model.knight(e.id)!; assert.equal(k.holdAt, e.t, '필살기 아낌 ⏳ 은 의도 글 반복 막기와 따로 — 매번 뜬다'); holds++; }
      for (const k of model.ks) {
        if (k.wordAt !== lastWord.get(k.id)) { const p = lastWord.get(k.id); if (p !== undefined && p > -9999) assert.ok(k.wordAt - p >= repeatT, `seed ${seed} 의도 글 반복 ${k.id} ${p}→${k.wordAt}`); lastWord.set(k.id, k.wordAt); if (k.wordAt > -9999) words++; }
        const u = w.units[k.id]; if (u.state === 'dead' || w.tick % 3) continue;
        const p = model.plate(w, k, ALL), pOff = model.plate(w, k, { ...ALL, tags: false }), now = intentIcon(T, unitIntent(u).mode, unitIntent(u).reason);
        plates++; if (p.icon) shown++;
        // distinct: «→ 간다»는 늘 비움 · 성향 그림과 같은 그림은 막 바뀐 동안(깜박)만 · 꼬리표를 끄면 성향 그림은 안 띄움
        assert.notEqual(p.icon, 'go'); assert.notEqual(pOff.icon, 'go');
        const flashing = (w.tick - k.flashAt >= 0 && w.tick - k.flashAt < flashT && k.flashIcon === k.dispIcon) || (w.tick - k.holdAt >= 0 && w.tick - k.holdAt < popT && k.holdIcon === k.dispIcon);
        if (p.icon === k.dispIcon) { assert.ok(flashing, `seed ${seed} 성향 그림은 깜박일 때만`); flashSame++; }
        assert.notEqual(pOff.icon, k.dispIcon, '꼬리표를 끄면 성향 그림을 안 띄움(비교가 깨끗하게)');
        if (p.icon && p.icon !== k.dispIcon && !(w.tick - k.holdAt >= 0 && w.tick - k.holdAt < popT)) assert.ok(p.icon === now || (w.tick - k.flashAt < flashT && p.icon === k.flashIcon), '보이는 그림 = 지금 의도 또는 막 바뀐 의도');
        // 옛 방식('all') = 늘 지금 의도(또는 막 바뀐) 그림
        if (L.intent.icons === 'distinct') { L.intent.icons = 'all'; const pa = model.plate(w, k, ALL); L.intent.icons = 'distinct'; assert.ok(pa.icon.length > 0); }
      }
    }
    model.moments.finish(); ref.finish();
    assert.deepEqual(model.moments.list.map(x => [x.kind, x.t, x.by, x.ok]), ref.list.map(x => [x.kind, x.t, x.by, x.ok]), `seed ${seed} 손맛 순간 = 감지기에 이벤트가 다 들어감`);
    assert.ok(model.log.entries.length > 0);
  }
  assert.ok(says > 0 && holds > 0 && words > 0 && moments > 0 && flashSame > 0, `빈 시험 아님: 말풍선 ${says} · 아낌 ${holds} · 의도 글 ${words} · 순간 ${moments} · 성향 그림 깜박 ${flashSame}`);
  assert.ok(shown / plates < 0.5, `distinct 규칙이면 의도 그림은 «다를 때»만 — 보인 비율 ${(100 * shown / plates).toFixed(1)}%`);
  // 말풍선 스위치(B)가 꺼져 있으면 말풍선 0
  const R = formationRules(base, formation(), T), w = createWorld(R, 1), model = new ArenaReadModel(T, look()); model.begin(w);
  let n = 0; while (!w.result) { step(w, []); n += model.feed(w, [...w.events], { ...ALL, speech: false }).says.length; }
  assert.equal(n, 0);
});

test('읽힘 판정 2 — 판정 함수: 그림 규칙(plateIcon) · 반복 막기 · 말풍선 간격 · 짧은 멈춤 · 적 팀 방향 그림 뒤집기(iconSvg mirror)', () => {
  // distinct: → 비움 · 성향 그림과 같으면 비움(깜박이면 꼬리표 켬일 때만) · 다른 이유는 늘
  assert.equal(plateIcon({ now: 'go', disp: 'bolt', flash: '', rule: 'distinct', tags: true }), '');
  assert.equal(plateIcon({ now: 'bolt', disp: 'bolt', flash: '', rule: 'distinct', tags: true }), '');
  assert.equal(plateIcon({ now: 'bolt', disp: 'bolt', flash: 'bolt', rule: 'distinct', tags: true }), 'bolt');
  assert.equal(plateIcon({ now: 'bolt', disp: 'bolt', flash: 'bolt', rule: 'distinct', tags: false }), '', '꼬리표를 끄면 성향 그림 깜박도 없음');
  assert.equal(plateIcon({ now: 'bow', disp: 'rear', flash: '', rule: 'distinct', tags: false }), 'bow');
  assert.equal(plateIcon({ now: 'go', disp: 'shield', flash: 'counter', rule: 'distinct', tags: true }), 'counter');
  assert.equal(plateIcon({ now: 'go', disp: 'bolt', flash: 'go', rule: 'distinct', tags: true }), '', '→ 로 바뀐 것은 깜박도 없음');
  // all = 옛 방식(깜박 → 지금)
  assert.equal(plateIcon({ now: 'go', disp: 'bolt', flash: '', rule: 'all', tags: true }), 'go');
  assert.equal(plateIcon({ now: 'go', disp: 'hourglass', flash: 'hourglass', rule: 'all', tags: false }), 'hourglass');
  assert.equal(DEFAULT_VIEW.arena.intent.icons, 'distinct', '기본 = distinct(검토 반영)');
  // 반복 막기 · 말풍선 간격 · 짧은 멈춤
  assert.equal(repeatOk(100, 100 + secToTicks(2) - 1, secToTicks(2)), false); assert.equal(repeatOk(100, 100 + secToTicks(2), secToTicks(2)), true);
  assert.equal(speakOk(0, secToTicks(6) - 1, secToTicks(6)), false); assert.equal(speakOk(0, secToTicks(6), secToTicks(6)), true);
  assert.equal(momentStopSec([], 160), 0); assert.equal(momentStopSec([{ kind: 'break', t: 1, team: 0, by: 1, n: 0, foe: 2, ally: -1, ok: true }], 160), 0.16);
  // 적 팀 방향 그림 뒤집기 — 방향 있는 그림만
  for (const k of ['go', 'back', 'rear', 'chase', 'bow']) { assert.ok(DIRECTIONAL.has(k)); assert.match(iconSvg(k, true), /scaleX\(-1\)/); assert.doesNotMatch(iconSvg(k), /scaleX/); }
  for (const k of ['shield', 'swords', 'bolt', 'target', 'counter', 'flag']) assert.doesNotMatch(iconSvg(k, true), /scaleX/, `${k} 는 방향 없음`);
});

test('읽힘 판정 3 — «구했다»(대장 J-1 «막아 살림»): 같은 틱 동시 묶음에서 구한 아군도 쓰러지면 아님(쓰러짐 이벤트는 묶음 끝) · ④ 필살기 명중만으로는 기본 아님(스위치로 켬) · 실제 판에서 구한 아군이 그 틱에 쓰러지지 않음', () => {
  const R = formationRules(base, formation(), T), w = createWorld(R, 1);
  const [a1, a2, a3] = arenaKnights(w, 0).map(u => u.id), [e1] = arenaKnights(w, 1).map(u => u.id);
  const hit = (t: number, src: number, dst: number, dmg = 10, kind: 'basic' | 'deputy' = 'basic'): SimEvent => ({ t, type: 'hit', src, dst, dmg, posture: 5, kind });
  const low = [{ t: 90, type: 'intent', id: e1, mode: 'engage', target: a3, reason: 'weakest' } as SimEvent, hit(100, e1, a3, 100), hit(110, e1, a3, 100)];
  // 검토 재현(save-counter): 같은 틱 — a1 이 e1 을 치명타 · e1 이 a3 를 치명타 · 쓰러짐 e1 · 쓰러짐 a3 → 옛 판정은 «구했다»(a3 의 쓰러짐이 아직 처리 전)
  let m = new MomentTracker(cfg); m.begin(w);
  let got = m.feed([...low, hit(130, a1, e1, 999), hit(130, e1, a3, 999), { t: 130, type: 'death', id: e1, by: a1 }, { t: 130, type: 'death', id: a3, by: e1 }]);
  assert.deepEqual(got.filter(x => x.kind === 'save'), [], '같은 틱에 쓰러진 아군 = 구했다 아님');
  // 같은 장면인데 a3 가 살아 있으면 구했다
  m = new MomentTracker(cfg); m.begin(w);
  got = m.feed([...low, hit(130, a1, e1, 999), { t: 130, type: 'death', id: e1, by: a1 }]);
  assert.deepEqual(got.map(x => [x.kind, x.by, x.ally]), [['save', a1, a3]]);
  // ④ 필살기 명중(그로기 없음) = 기본 아님 · 스위치(saveByUlt)를 켜면 구했다
  m = new MomentTracker(cfg); m.begin(w);
  got = m.feed([...low, hit(130, a2, e1, 40, 'deputy')]);
  assert.deepEqual(got, [], '④ 기본 끔');
  m = new MomentTracker({ ...cfg, saveByUlt: true }); m.begin(w);
  got = m.feed([...low, hit(130, a2, e1, 40, 'deputy')]);
  assert.deepEqual(got.map(x => [x.kind, x.by]), [['save', a2]], '④ 켬');
  // 그로기로 멈춘 필살기는 ③ 으로 센다(스위치와 무관)
  m = new MomentTracker(cfg); m.begin(w);
  got = m.feed([...low, { t: 130, type: 'groggy', id: e1 }, hit(130, a2, e1, 40, 'deputy')]);
  assert.deepEqual(got.map(x => [x.kind, x.by]), [['save', a2]]);
  // 실제 판(기본·거울 × 시드 1~40): 구한 아군은 그 틱에 쓰러지지 않는다 · 그때 체력 > 0
  let saves = 0;
  for (const f of [formation(), formation({ enemy: 'mirror' })]) for (let seed = 1; seed <= 40; seed++) {
    const R2 = formationRules(base, { ...f, seed }, T), w2 = createWorld(R2, seed), ev: SimEvent[] = [];
    let g = 0; while (!w2.result && g++ < 100000) { step(w2, []); ev.push(...w2.events); }
    const t2 = new MomentTracker(cfg); t2.begin(createWorld(R2, seed)); t2.feed(ev); t2.finish();
    for (const s of t2.list.filter(x => x.kind === 'save')) {
      saves++;
      assert.ok(!ev.some(e => e.type === 'death' && e.id === s.ally && e.t === s.t), `seed ${seed} 구한 아군 ${s.ally} 이 같은 틱(${s.t})에 쓰러짐`);
      const taken = ev.filter(e => e.type === 'hit' && e.dst === s.ally && e.t < s.t).reduce((a, e) => a + (e as { dmg: number }).dmg, 0);
      assert.ok(R2.unitTypes[w2.units[s.ally].type].hp - taken > 0);
    }
  }
  assert.ok(saves > 0, `빈 시험 아님: 구했다 ${saves}`);
});

test('읽힘 판정 4 — 화면 자리 도우미: 판 겹침(꼬리표를 그림 알약만) · 사각형 겹침 · 싸움 따라 당기기 상자(기본 끔 · 기사 전부 + 여유 · 가장 작은 크기 · 경기장 밖으로 안 나감) · 판단 보기 «왜 1위가 아닌가» · 비교용 주소', () => {
  const o = plateOverlaps([{ x: 100, y: 100 }, { x: 130, y: 105 }, { x: 400, y: 100 }, null], 66, 20);
  assert.deepEqual([...o].sort(), [0, 1]);
  assert.equal(boxesHit({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 9, y0: 9, x1: 20, y1: 20 }), true);
  assert.equal(boxesHit({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 10, y0: 0, x1: 20, y1: 10 }), false);
  // 싸움 따라 당기기(view.arena.follow — 지시서 3-1 «고정»과 달라 기본 끔)
  const F = DEFAULT_VIEW.arena.follow, full = { minX: -8.7, maxX: 8.7, minZ: -5.3, maxZ: 6.4 };
  assert.equal(F.on, false);
  const pts = [{ x: 1, z: 0.5 }, { x: 2.2, z: 1.4 }, { x: 0.4, z: 0.9 }], r = followRect(pts, full, F, 1.2);
  for (const p of pts) assert.ok(p.x - F.pad >= r.minX - 1e-9 && p.x + F.pad <= r.maxX + 1e-9 && p.z - F.pad >= r.minZ - 1e-9 && p.z + F.pad <= r.maxZ + 1e-9, '기사 + 여유가 상자 안');
  assert.ok(r.maxX - r.minX >= F.minW - 1e-9 && r.maxZ - r.minZ >= F.minD - 1e-9, '가장 작은 크기');
  assert.ok(r.minX >= full.minX && r.maxX <= full.maxX && r.minZ >= full.minZ && r.maxZ <= full.maxZ, '경기장 밖으로 안 나감');
  const edge = followRect([{ x: 8.5, z: 6 }], full, F, 1.2);
  assert.ok(edge.maxX <= full.maxX && edge.maxZ <= full.maxZ && edge.maxX - edge.minX >= F.minW - 1e-9, '가장자리면 안쪽으로 밀림');
  assert.deepEqual(followRect([], full, F, 1.2), full);
  // 판단 보기: 1위 ≠ 지금 표적 → 까닭 한 줄(표적 바꾸기 여유 margin · 구역 · 다음 판단)
  const R = formationRules(base, formation(), T), w = createWorld(R, 1), [sw, lance] = arenaKnights(w, 0), [e1, e2] = arenaKnights(w, 1), A = R.arena!;
  const row = (id: number, score: number) => ({ id, score, reason: 'nearest' as const, x: { dist: 0, hpLack: 0, keep: 0, cluster: 0, depth: 0, allyThreat: 0, strength: 0, fleeing: 0, ranged: 0, affinity: 0 } });
  sw.target = e2.id;
  const keep = judgeWhyNotTop(w, sw, [row(e1.id, 0.347), row(e2.id, 0.332)], row(e1.id, 0.347), T);
  assert.match(keep, /\+0\.035/, `여유 margin ${A.margin} 안 — 바꾸려면 +0.035: ${keep}`);
  assert.equal(judgeWhyNotTop(w, sw, [row(e2.id, 0.4)], row(e2.id, 0.4), T), '', '1위 = 지금 표적');
  const soon = judgeWhyNotTop(w, sw, [row(e1.id, 0.6), row(e2.id, 0.3)], row(e1.id, 0.6), T);
  assert.ok(dispositionName(R, sw.disp) === 'breakthrough' && soon.includes(String(A.decisionSec)), `구역 없는 성향 = 다음 판단: ${soon}`);
  lance.target = e2.id;
  const zone = judgeWhyNotTop(w, lance, [row(e1.id, 0.6), row(e2.id, 0.3)], row(e1.id, 0.6), T);
  assert.ok(dispositionName(R, lance.disp) === 'protect' && zone.includes('구역'), `보호 우선 = 구역: ${zone}`);
  // 비교용 주소(화면 값만): ?icons=all · ?cam=follow · ?shake=0.4 · ?tags=outline · 틀린 값은 무시
  const v = JSON.parse(JSON.stringify(DEFAULT_VIEW)) as typeof DEFAULT_VIEW;
  assert.deepEqual(applyViewParams(v, new URLSearchParams('icons=all&cam=follow&shake=0.4&tags=outline')).sort(), ['cam', 'icons', 'shake', 'tags']);
  assert.deepEqual([v.arena.intent.icons, v.arena.follow.on, v.arena.shakeMul, v.arena.heads.tagStyle], ['all', true, 0.4, 'outline']);
  const v2 = JSON.parse(JSON.stringify(DEFAULT_VIEW)) as typeof DEFAULT_VIEW;
  assert.deepEqual(applyViewParams(v2, new URLSearchParams('icons=x&cam=zoom&shake=9&tags=red')), []);
  assert.deepEqual([v2.arena.intent.icons, v2.arena.follow.on, v2.arena.shakeMul, v2.arena.heads.tagStyle], ['distinct', false, 1, 'fill'], '기본값: 지시서 3-1 흔들림 무쌍 값 그대로 · 고정 카메라 · 성향 색 알약');
});

test('읽힘 판정 5 — «지금 위험한 한 쌍»(8단계 1초 층 2026-11-03 · 순수 dangerPair · 제제 결정): ① 체력 비율이 가장 낮은 내 기사를 노리는 적이 있으면 그 쌍(적이 여럿이면 가장 가까운 것) ② 아무도 그 기사를 안 노리면 null(다른 기사를 노려도) ③ 같은 체력 비율이면 id 작은 기사 ④ 쓰러짐·물러섬은 뺀다 · 실제 판에서 쌍은 늘 «가장 약한 아군 ↔ 그를 노리는 적»', () => {
  const U = (id: number, team: 0 | 1, hp: number, target: number, x: number, z = 0, extra: Partial<PairUnit> = {}): PairUnit => ({ id, team, hp, maxHp: 100, target, dead: false, retreat: false, x, z, ...extra });
  // ① 가장 약한 아군 0(체력 30)을 적 3·5 가 노림 → 가까운 3 · 적 4 는 아군 1 을 노리므로 후보 아님
  const a = [U(0, 0, 30, 3, 0), U(1, 0, 90, 4, 0, 2), U(3, 1, 100, 0, 1), U(4, 1, 100, 1, 1, 2), U(5, 1, 100, 0, 5)];
  assert.deepEqual(dangerPair(a), { from: 3, to: 0 });
  // ② 가장 약한 아군 1(체력 10)을 아무도 안 노림(적 3 은 아군 0 을 노림) → null — 대체 규칙 없음
  const b = [U(0, 0, 35, 3, 0), U(1, 0, 10, 3, 0, 2), U(3, 1, 100, 0, 1)];
  assert.equal(dangerPair(b), null);
  // ③ 같은 체력 비율 → id 작은 기사(0) · 그를 노리는 적 4(적 3 은 아군 1 을 노림) · 같은 거리의 적 둘이면 id 작은 쪽
  const c = [U(0, 0, 50, 3, 0), U(1, 0, 50, 4, 0, 5), U(3, 1, 100, 1, 2), U(4, 1, 100, 0, 0, 1), U(5, 1, 100, 0, 0, -1)];
  assert.deepEqual(dangerPair(c), { from: 4, to: 0 });
  // ④ 쓰러진 아군은 후보가 아님(다음으로 약한 아군) · 물러서는 적·쓰러진 적은 안 노리는 셈 · 아군이 없으면 null
  const d = [U(0, 0, 5, 3, 0, 0, { dead: true }), U(1, 0, 40, 3, 0, 2), U(3, 1, 100, 1, 1, 0, { retreat: true }), U(4, 1, 100, 1, 3, 0, { dead: true }), U(5, 1, 100, 1, 6)];
  assert.deepEqual(dangerPair(d), { from: 5, to: 1 });
  assert.equal(dangerPair([U(3, 1, 100, 0, 1)]), null);
  assert.equal(dangerPair([U(0, 0, 100, -1, 0), U(3, 1, 100, -1, 1)]), null);
  // 실제 판: 매 틱 한 쌍 또는 null — 쌍이면 to = 살아 있는 아군 중 체력 비율 최소(동점 id) · from = 살아 있는 적이고 그를 노림
  for (const seed of [1, 2, 3]) {
    const w = createWorld(formationRules(base, defaultFormation(arena0), ARENA_TEXT), seed); let g = 0, pairs = 0, none = 0;
    while (!w.result && g++ < 100000) {
      step(w, []);
      const pu: PairUnit[] = arenaKnights(w).map(u => ({ id: u.id, team: u.team, hp: u.hp, maxHp: w.rules.unitTypes[u.type].hp, target: u.target, dead: u.state === 'dead', retreat: unitIntent(u).mode === 'retreat', x: u.x, z: u.z }));
      const p = dangerPair(pu);
      if (!p) { none++; continue; }
      pairs++;
      const f = w.units[p.from], t = w.units[p.to], ratio = (u: PairUnit) => u.hp / u.maxHp;
      const weakest = pu.filter(u => u.team === 0 && !u.dead).reduce((x, y) => (ratio(y) < ratio(x) || (ratio(y) === ratio(x) && y.id < x.id) ? y : x));
      assert.ok(f.team === 1 && f.state !== 'dead' && f.target === p.to && t.team === 0 && t.state !== 'dead' && p.to === weakest.id, `시드 ${seed} 틱 ${w.tick}`);
    }
    assert.ok(pairs > 0 && none >= 0, `시드 ${seed} 한 쌍이 한 번은 있다(${pairs}) · 없는 틱 ${none}`);
  }
});

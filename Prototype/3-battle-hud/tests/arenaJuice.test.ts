// 10단계(2026-11-06) 게임 쥬스 시험 — 제제 «타격감을 위해서 필살기와 연계기에 대한 게임쥬스 7가지 · 각 효과의 강도나 On/Off 수치를 쉽게 조절».
// 지킬 것(볼트 확정 규약 «결정론·표현분리»): 쥬스는 화면만 — 켜든 끄든 세기를 바꾸든 같은 시드 = 같은 결과 해시. 시뮬 쪽으로 가는 것은 «틱 공급을 멈추는 시간»(히트 스톱)뿐이다.
// 이 파일은 옛 골든(golden-arena · golden-dungeon · golden-combo · golden)을 읽지도 고치지도 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { SimEvent } from '../src/sim/types.ts';
import { createWorld, stateHash } from '../src/sim/world.ts';
import { arenaKnights } from '../src/sim/arena.ts';
import { arenaPlayRules, runArena } from '../src/game/arenaRules.ts';
import { Session } from '../src/game/session.ts';
import { maxTicksFor } from '../src/game/arenaApp.ts';
import { SHAKE_DATA } from '../src/view/cameraShake.ts';
import { ARENA_TEXT } from '../src/game/arenaText.ts';
import {
  flashWhite, JUICE_DATA, JUICE_KEYS, JUICE_LEVELS, juiceAllOff, juiceDefault, JuiceModel, juicePitch, JuiceRng, juiceRow, juiceSlow, juiceStopSec, knockDir, knockOffset, parseJuice,
  type JuiceBlast, type JuiceState,
} from '../src/game/arenaJuice.ts';

import { Matrix4, Quaternion, Scene, Vector3 } from 'three';
import { Debris, Shockwaves } from '../src/view/juiceFx.ts';

const base = rulesJson as unknown as Rules;
const play = (): Rules => arenaPlayRules(base);
/** 대표 판 시드(9단계 연계 골든과 같은 판 — 필살기 적중·연계 적중·결정타가 다 나온다) */
const SEED = 7;
const D = JUICE_DATA;
const withLevel = (lv: 'weak' | 'mid' | 'strong'): JuiceState => { const s = juiceDefault(D); for (const k of JUICE_KEYS) s[k].level = lv; return s; };

/** 화면이 하는 것과 같은 순서로 한 판: 세션이 틱을 돌림 → 쥬스 판정이 이벤트를 읽음 → (쥬스가 켜져 있으면) 히트 스톱을 건다. juice = null 이면 쥬스 없이. */
function playOnce(seed: number, juice: JuiceState | null, hz = 60, speed = 1) {
  const s = new Session(play(), seed); s.speed = speed; s.loop.maxTicksPerFrame = maxTicksFor(speed);
  const m = new JuiceModel(); m.begin(s.world);
  const blasts: JuiceBlast[] = [], events: SimEvent[] = [];
  let frames = 0, stops = 0, stopSec = 0, hits = 0;
  while (!s.world.result && frames < 400000) {
    s.frame(1 / hz); frames++;
    for (const e of s.events) events.push(e);
    const out = m.feed(s.events, id => s.world.units[id]);
    for (const b of out.blasts) blasts.push(b);
    hits += out.hits.length;
    if (juice) { const sec = juiceStopSec(D, juice, out.blasts, speed); if (sec > 0) { s.hitStop(sec); stops++; stopSec += sec; } }
  }
  return { s, hash: stateHash(s.world), tick: s.world.tick, summary: s.summary(), frames, stops, stopSec, model: m, blasts, events, hits };
}

test('쥬스 ① 켬/끔·세기와 무관하게 같은 시드 = 같은 결과 해시(히트 스톱은 틱 공급만 멈춘다 · 판정은 읽기만 · 화면 없이 돈 판과도 같다)', () => {
  for (const seed of [1, 3, SEED]) {
    const plain = runArena(play(), seed);
    const off = playOnce(seed, null), allOff = playOnce(seed, juiceAllOff(D)), on = playOnce(seed, juiceDefault(D)), strong = playOnce(seed, withLevel('strong')), weak = playOnce(seed, withLevel('weak'));
    for (const [name, r] of [['쥬스 없음', off], ['전부 끔', allOff], ['켬(처음 값)', on], ['강', strong], ['약', weak]] as const) {
      assert.equal(r.hash, stateHash(plain.world), `시드 ${seed} ${name}: 끝 상태 해시`);
      assert.equal(r.tick, plain.world.tick, `시드 ${seed} ${name}: 끝난 틱`);
      assert.equal(r.summary.eventsHash, plain.summary.eventsHash, `시드 ${seed} ${name}: 이벤트 해시`);
      assert.equal(r.summary.outcome, plain.summary.outcome, `시드 ${seed} ${name}: 승패`);
    }
    // 쥬스가 실제로 걸렸다(끈 판보다 실제 프레임이 더 든다 = 멈춘 시간) — 그런데도 결과는 같다
    assert.ok(on.stops > 0, `시드 ${seed}: 히트 스톱이 한 번은 걸린다`);
    assert.ok(on.frames > off.frames, `시드 ${seed}: 멈춘 만큼 실제 프레임이 더 든다(${off.frames} → ${on.frames})`);
    assert.equal(allOff.stops, 0); assert.equal(allOff.frames, off.frames, '전부 끔 = 쥬스 없음과 같은 프레임 수');
    assert.ok(strong.stopSec > on.stopSec && on.stopSec > weak.stopSec, '세기 강 > 중 > 약 만큼 멈춘 시간');
  }
  // 주사율·배속이 달라도 같은 결과(멈춤이 실제 시간이라 프레임 수만 다르다)
  const a = playOnce(SEED, juiceDefault(D), 144, 1), b = playOnce(SEED, juiceDefault(D), 60, 8), ref = runArena(play(), SEED);
  assert.equal(a.hash, stateHash(ref.world)); assert.equal(b.hash, stateHash(ref.world)); assert.equal(b.summary.eventsHash, ref.summary.eventsHash);
});

test('쥬스 ② 적중 가르기: 필살기 타격(hit kind deputy)은 빠짐없이 한 번씩 필살기 적중·연계 적중으로 갈린다 · 연계 적중 = 그 틱에 호응(combo)이 있다 · 평타·일반기는 안 낀다', () => {
  const r = playOnce(SEED, juiceDefault(D));
  const deputy = r.events.filter(e => e.type === 'hit' && e.kind === 'deputy').length;
  assert.equal(r.hits, deputy, '필살기 타격 수 = 가른 수');
  const sum = r.blasts.filter(b => b.kind !== 'finisher').reduce((n, b) => n + b.list.length, 0);
  assert.equal(sum, deputy, '터진 자리마다 맞은 기사의 합 = 필살기 타격 수(겹쳐 세지 않는다)');
  const ult = r.blasts.filter(b => b.kind === 'ult'), combo = r.blasts.filter(b => b.kind === 'combo');
  assert.ok(ult.length > 0 && combo.length > 0, `필살기 적중 ${ult.length} · 연계 적중 ${combo.length} 둘 다 나온다(시드 ${SEED})`);
  const comboTicks = new Set(r.events.filter(e => e.type === 'combo').map(e => e.t));
  for (const b of combo) assert.ok(comboTicks.has(b.t), `연계 적중 틱 ${b.t} 에 호응 이벤트가 있다`);
  for (const b of r.blasts) if (b.kind !== 'finisher') { assert.ok(b.list.length > 0, '적중 = 맞은 기사가 있다(빗나간 필살기는 터진 자리가 아니다)'); for (const h of b.list) { assert.equal(h.kind, b.kind); assert.equal(h.t, b.t); } }
  // 넓힌 내려찍기(특화 짝) = 연계 적중으로 올라간다: 넓히기 호응이 있고 그 필살기가 맞았으면 그 틱에 필살기 기사의 연계 적중이 있다
  for (const e of r.events) if (e.type === 'combo' && e.kind === 'widen') {
    const land = r.events.find(x => x.type === 'ultLand' && x.t === e.t && x.id === e.id);
    if (land && land.type === 'ultLand' && land.hits > 0) assert.ok(combo.some(b => b.t === e.t && b.by === e.id), '넓힌 내려찍기 = 연계 적중');
  }
  assert.deepEqual(r.model.counts, { ult: ult.length, combo: combo.length, finisher: r.blasts.filter(b => b.kind === 'finisher').length });
});

test('쥬스 ③ 결정타 = 그 판의 마지막 적을 쓰러뜨리는 한 방 — 판당 1번(같은 틱에 여럿 쓰러지면 마지막 한 건 · 내 팀 전멸·쓰러짐 없음 = 0)', () => {
  // 실제 판: 이긴 판엔 딱 한 번, 끝난 틱에, 마지막으로 쓰러진 적에게
  const r = playOnce(SEED, juiceDefault(D));
  assert.equal(r.summary.outcome, 'win', `시드 ${SEED} = 이기는 판(9단계 시연 판)`);
  const fin = r.blasts.filter(b => b.kind === 'finisher');
  assert.equal(fin.length, 1);
  const foeDeaths = r.events.filter(e => e.type === 'death' && r.s.world.units[e.id].team === 1);
  const last = foeDeaths[foeDeaths.length - 1];
  assert.ok(last.type === 'death');
  assert.equal(fin[0].t, r.tick, '결정타 = 판이 끝난 틱'); assert.equal(fin[0].victim, last.id); assert.equal(r.model.finisherAt, r.tick); assert.equal(r.model.finisherVictim, last.id);
  assert.equal(fin[0].x, r.s.world.units[last.id].x, '터진 자리 = 쓰러진 적의 자리');
  // 진 판·시간 판정 판엔 없다
  let lose = 0;
  for (let seed = 1; seed <= 12 && lose < 2; seed++) { const x = playOnce(seed, null); if (x.summary.outcome !== 'win' || arenaKnights(x.s.world, 1, true).length > 0) { lose++; assert.equal(x.blasts.filter(b => b.kind === 'finisher').length, 0, `시드 ${seed}: 적이 남은 판엔 결정타 없음`); } }
  assert.ok(lose > 0, '적이 남은 채 끝난 판을 한 번은 봤다');
  // 꾸민 이벤트: 적 3명 — 한 명씩 → 마지막에만 · 같은 틱 둘 → 한 번 · 아군 쓰러짐은 세지 않음 · 그 뒤로는 다시 안 나옴
  const w = createWorld(play(), 1), foes = arenaKnights(w, 1).map(u => u.id), mine = arenaKnights(w, 0).map(u => u.id);
  const pos = (id: number) => w.units[id];
  const death = (t: number, id: number, by: number): SimEvent => ({ t, type: 'death', id, by });
  const m = new JuiceModel(); m.begin(w);
  assert.equal(m.feed([death(10, mine[0], foes[0]), death(10, foes[0], mine[1])], pos).blasts.length, 0, '적이 남아 있으면 없음');
  const two = m.feed([death(20, foes[1], mine[1]), death(20, foes[2], mine[2])], pos).blasts;
  assert.equal(two.length, 1); assert.equal(two[0].kind, 'finisher'); assert.equal(two[0].victim, foes[2]); assert.equal(two[0].by, mine[2]);
  assert.equal(m.feed([death(21, foes[2], mine[2])], pos).blasts.length, 0, '판당 1번');
  const m2 = new JuiceModel(); m2.begin(w);
  assert.equal(m2.feed(mine.map(id => death(30, id, foes[0])), pos).blasts.length, 0, '내 팀 전멸 = 결정타 없음');
  m2.begin(w); assert.equal(m2.finisherAt, -1, '새 판이면 다시 셈');
});

test('쥬스 ④ 세기 3단 값표: 7가지 × 약·중·강이 다 있다 · 처음 값(중) = 지시 값 · 약 ≤ 중 ≤ 강 · 흔들림 단계는 기존 곡선 흔들기 단계', () => {
  assert.deepEqual([...D.order].sort(), [...JUICE_KEYS].sort(), '설정 차례 = 7가지 전부');
  for (const k of JUICE_KEYS) { assert.equal(typeof D[k].on, 'boolean'); assert.ok((JUICE_LEVELS as readonly string[]).includes(D[k].level)); for (const lv of JUICE_LEVELS) assert.ok(D[k].levels[lv], `${k}.${lv}`); assert.ok(ARENA_TEXT.juice.rows[k]?.name, `조절 창 이름 ${k}`); }
  const def = juiceDefault(D);
  for (const k of JUICE_KEYS) assert.deepEqual(def[k], { on: true, level: 'mid' }, `${k} 처음 값 = 켬·중`);
  // 처음 값(지시 ⚑C): 히트 스톱 80/110ms([전투] 다듬기 2026-11-16 — 노하우 B절 출발값) · 번쩍 80ms · 넉백 0.25칸·0.2초 · 피치 ±6% · 흔들림 중/강 · 파편 10/16 · 숫자 1.6배 · 파동 0.35초 · 결정타 0.35배 × 0.6초
  assert.deepEqual(juiceRow(D, def, 'hitStop'), { ultMs: 80, comboMs: 110 });
  assert.equal(juiceRow(D, def, 'flash')!.ms, 80);
  assert.deepEqual(juiceRow(D, def, 'knockback'), { dist: 0.25, backSec: 0.2 });
  assert.equal(juiceRow(D, def, 'sound')!.pitch, 0.06);
  assert.deepEqual(juiceRow(D, def, 'shake'), { ult: 'medium', combo: 'strong', finisher: 'strong' });
  assert.deepEqual(juiceRow(D, def, 'debris'), { ult: 10, combo: 16, dmgScale: 1.6 });
  const sw = juiceRow(D, def, 'shockwave')!; assert.equal(sw.sec, 0.35); assert.deepEqual(juiceSlow(D, def), { scale: 0.35, sec: 0.6 });
  // 약 ≤ 중 ≤ 강(슬로 배율은 거꾸로 — 강할수록 더 느리게)
  const up = (a: number, b: number, c: number, what: string) => assert.ok(a <= b && b <= c && a < c, `${what}: ${a} ≤ ${b} ≤ ${c}`);
  const L = D.hitStop.levels; up(L.weak.ultMs, L.mid.ultMs, L.strong.ultMs, '히트 스톱 필살기'); up(L.weak.comboMs, L.mid.comboMs, L.strong.comboMs, '히트 스톱 연계');
  for (const lv of JUICE_LEVELS) { assert.ok(L[lv].comboMs > L[lv].ultMs, '연계가 필살기보다 길다'); assert.ok(L[lv].comboMs <= D.hitStop.maxMs, '상한 안'); }
  up(D.flash.levels.weak.ms, D.flash.levels.mid.ms, D.flash.levels.strong.ms, '번쩍');
  up(D.knockback.levels.weak.dist, D.knockback.levels.mid.dist, D.knockback.levels.strong.dist, '넉백');
  up(D.sound.levels.weak.pitch, D.sound.levels.mid.pitch, D.sound.levels.strong.pitch, '피치 폭');
  up(D.debris.levels.weak.ult, D.debris.levels.mid.ult, D.debris.levels.strong.ult, '파편'); up(D.debris.levels.weak.dmgScale, D.debris.levels.mid.dmgScale, D.debris.levels.strong.dmgScale, '숫자 배율');
  up(D.shockwave.levels.weak.radius, D.shockwave.levels.mid.radius, D.shockwave.levels.strong.radius, '파동 반지름'); up(D.shockwave.levels.strong.slow, D.shockwave.levels.mid.slow, D.shockwave.levels.weak.slow, '슬로 배율(거꾸로)');
  const rank = (n: string) => SHAKE_DATA.order.indexOf(n as never);
  for (const lv of JUICE_LEVELS) { const v = D.shake.levels[lv]; for (const n of [v.ult, v.combo, v.finisher]) assert.ok(rank(n) >= 0, `흔들림 단계 ${n} = 기존 단계`); assert.ok(rank(v.combo) > rank(v.ult), '연계가 필살기보다 세다'); }
  up(rank(D.shake.levels.weak.ult), rank(D.shake.levels.mid.ult), rank(D.shake.levels.strong.ult), '흔들림');
});

test('쥬스 ⑤ 조절 값: 기억된 값 거르기 · 전부 끔(?juice=0) · 히트 스톱 상한(실제 시간 — 배속 4·8배에서 길어지지 않고 줄어든다) · 슬로 상한', () => {
  assert.deepEqual(parseJuice(null, D), juiceDefault(D)); assert.deepEqual(parseJuice('x', D), juiceDefault(D)); assert.deepEqual(parseJuice({ hitStop: 3, flash: { on: 'y', level: 'huge' } }, D), juiceDefault(D));
  const p = parseJuice({ hitStop: { on: false, level: 'strong' }, shake: { level: 'weak' }, nope: 1 }, D);
  assert.deepEqual(p.hitStop, { on: false, level: 'strong' }); assert.deepEqual(p.shake, { on: true, level: 'weak' }); assert.deepEqual(p.flash, { on: true, level: 'mid' });
  const off = juiceAllOff(D);
  for (const k of JUICE_KEYS) { assert.equal(off[k].on, false); assert.equal(juiceRow(D, off, k), null); }
  const blast = (kind: JuiceBlast['kind']): JuiceBlast => ({ t: 1, kind, by: 0, x: 0, z: 0, list: [], victim: -1 });
  const def = juiceDefault(D);
  assert.equal(juiceStopSec(D, off, [blast('combo')]), 0); assert.equal(juiceSlow(D, off), null);
  assert.equal(juiceStopSec(D, def, []), 0);
  assert.equal(juiceStopSec(D, def, [blast('ult')]), 0.08); assert.equal(juiceStopSec(D, def, [blast('combo')]), 0.11);
  assert.equal(juiceStopSec(D, def, [blast('ult'), blast('combo'), blast('ult')]), 0.11, '쌓지 않는다(가장 긴 것 하나)');
  assert.equal(juiceStopSec(D, def, [blast('finisher')]), 0, '결정타 = 판이 끝난 뒤(멈출 틱이 없다 — 슬로가 대신)');
  for (const lv of JUICE_LEVELS) for (const sp of [0.5, 1, 2, 4, 8]) { const sec = juiceStopSec(D, withLevel(lv), [blast('combo')], sp); assert.ok(sec > 0 && sec <= D.hitStop.maxMs / 1000 + 1e-9, `세기 ${lv} · ${sp}배: ${sec}초 ≤ 상한`); }
  const at = (sp: number) => juiceStopSec(D, def, [blast('combo')], sp);
  assert.equal(at(0.5), at(1)); assert.equal(at(2), at(1)); assert.ok(Math.abs(at(4) - at(1) / 2) < 1e-12 && Math.abs(at(8) - at(1) / 4) < 1e-12, '4배 = 절반 · 8배 = 1/4');
  // 상한: 값표를 크게 잡아도 maxMs 로 자른다 · 슬로도 maxSlowSec 로
  const big = JSON.parse(JSON.stringify(D)) as typeof D; big.hitStop.levels.mid.comboMs = 900; big.shockwave.levels.mid.slowSec = 9;
  assert.equal(juiceStopSec(big, def, [blast('combo')]), big.hitStop.maxMs / 1000); assert.equal(juiceSlow(big, def)!.sec, big.shockwave.maxSlowSec);
});

test('쥬스 ⑥ 그림만 움직이는 값: 넉백은 0 → dist → 0(backSec 에 제자리) · 번쩍은 ms 뒤 0 · 밀리는 방향 = 단위 벡터 · 표현용 난수는 시뮬 난수와 따로(피치 ±폭 안)', () => {
  const K = D.knockback, v = K.levels.mid;
  assert.equal(knockOffset(0, v.dist, v.backSec, K.outFrac), 0); assert.equal(knockOffset(v.backSec, v.dist, v.backSec, K.outFrac), 0); assert.equal(knockOffset(-1, v.dist, v.backSec, K.outFrac), 0); assert.equal(knockOffset(9, v.dist, v.backSec, K.outFrac), 0);
  assert.ok(Math.abs(knockOffset(v.backSec * K.outFrac, v.dist, v.backSec, K.outFrac) - v.dist) < 1e-9, '가장 멀리 = dist');
  let peak = 0; for (let i = 0; i <= 200; i++) { const d = knockOffset(v.backSec * i / 200, v.dist, v.backSec, K.outFrac); assert.ok(d >= 0 && d <= v.dist + 1e-9); peak = Math.max(peak, d); }
  assert.ok(peak > v.dist * 0.95);
  assert.equal(flashWhite(0, 0.08, 1), 1); assert.equal(flashWhite(0.08, 0.08, 1), 0); assert.ok(flashWhite(0.06, 0.08, 1) > 0 && flashWhite(0.06, 0.08, 1) < 1); assert.equal(flashWhite(-1, 0.08, 1), 0);
  for (const [cx, cz, ax, az, vx, vz] of [[0, 0, -1, 0, 2, 0], [1, 1, -3, 1, 1, 1], [2, 2, 2, 2, 2, 2], [0, 0, 0, 0, 0.3, -0.4]]) { const d = knockDir(cx, cz, ax, az, vx, vz); assert.ok(Math.abs(d.x * d.x + d.z * d.z - 1) < 1e-9); }
  assert.deepEqual(knockDir(0, 0, -1, 0, 2, 0), { x: 1, z: 0 }, '터진 자리에서 멀어지는 쪽'); assert.deepEqual(knockDir(1, 1, -3, 1, 1, 1), { x: 1, z: 0 }, '한가운데서 맞으면 때린 기사에게서 멀어지는 쪽');
  // 표현용 난수: 같은 씨앗 = 같은 차례 · 피치는 1 ± 폭 안 · 시뮬 세계를 건드리지 않는다
  const a = new JuiceRng(5), b = new JuiceRng(5); for (let i = 0; i < 50; i++) assert.equal(a.next(), b.next());
  const w = createWorld(play(), SEED), h0 = stateHash(w), rng = new JuiceRng();
  let lo = 9, hi = 0; const seen = new Set<number>();
  for (let i = 0; i < 2000; i++) { const pch = juicePitch(rng, D.sound.levels.mid.pitch); lo = Math.min(lo, pch); hi = Math.max(hi, pch); seen.add(Math.round(pch * 1000)); }
  assert.ok(lo >= 0.94 && hi <= 1.06 && lo < 0.95 && hi > 1.05 && seen.size > 50, `피치 ${lo.toFixed(3)}~${hi.toFixed(3)} · 서로 다른 값 ${seen.size}`);
  assert.equal(stateHash(w), h0, '표현용 난수를 2000번 뽑아도 세계 해시는 그대로');
});

test('쥬스 ⑦ 그림(파편·쇼크웨이브): 파편 = 인스턴스 하나 · n 조각 → 수명 뒤 0 · 용량을 넘으면 오래된 것부터 · 화면 시계가 멈추면 그대로 · 파동 = 미리 만든 풀(다 차면 가장 오래된 것) · 진행 0 → 1 뒤 꺼짐 · 유니티 좌표 z 뒤집기', () => {
  const scene = new Scene(), rng = new JuiceRng(1), rnd = () => rng.next();
  const deb = new Debris(scene, 40), look = { lifeSec: D.debris.lifeSec, speed: D.debris.speed, up: D.debris.up, gravity: D.debris.gravity, size: D.debris.size, color: 0xffffff };
  assert.equal(scene.children.filter(c => c.name === 'juice-debris').length, 1, '파편 = 메시 하나(인스턴스)');
  deb.burst(2, 3, D.debris.height, 10, look, rnd, 0); deb.update(0.05, D.debris.gravity);
  assert.equal(deb.active, 10); assert.equal(deb.mesh.count, 10);
  const m = new Matrix4(), v = new Vector3(); let zNeg = 0, moved = 0;
  for (let i = 0; i < 10; i++) { deb.mesh.getMatrixAt(i, m); v.setFromMatrixPosition(m); if (v.z < 0) zNeg++; if (Math.abs(v.x - 2) > 0.01) moved++; assert.ok(Math.abs(v.x - 2) < 1 && Math.abs(v.z + 3) < 1 && v.y > 0, '터진 자리 둘레 · 땅 위'); }
  assert.equal(zNeg, 10, '시뮬 z = +3 → three z = −3 둘레'); assert.ok(moved > 5, '옆으로 튄다');
  deb.update(0.05, D.debris.gravity); assert.equal(deb.active, 10, '화면 시계가 그대로면 그대로');
  deb.update(D.debris.lifeSec * 1.3, D.debris.gravity); assert.equal(deb.active, 0, '수명 뒤 0'); assert.equal(deb.mesh.count, 0);
  deb.burst(0, 0, 0.5, 70, look, rnd, 1); assert.equal(deb.active, 40, '용량까지만(오래된 것부터 버림)');
  deb.clear(); assert.equal(deb.active, 0);
  const waves = new Shockwaves(scene, 3), q = new Quaternion();
  assert.equal(scene.children.filter(c => c.name === 'juice-shockwave').length, 3, '파동 = 미리 만든 풀');
  assert.equal(waves.active, 0);
  waves.spawn(1, 2, 0.7, 2.2, 0.35, 0xffffff, 0.2, 0); waves.update(0.175, q);
  assert.equal(waves.active, 1); assert.equal(waves.maxRadius, 2.2);
  const mesh = scene.children.find(c => c.name === 'juice-shockwave' && c.visible)!;
  assert.deepEqual([mesh.position.x, mesh.position.y, mesh.position.z], [1, 0.7, -2], 'z 뒤집기');
  assert.ok(Math.abs((mesh as unknown as { material: { uniforms: { uP: { value: number } } } }).material.uniforms.uP.value - 0.5) < 1e-9, '진행 = 지난 시간 ÷ 지속');
  waves.update(0.36, q); assert.equal(waves.active, 0, '지속 뒤 꺼짐');
  for (let i = 0; i < 5; i++) waves.spawn(i, 0, 0.7, 1, 1, 0xffffff, 0.2, i * 0.01);
  waves.update(0.05, q); assert.equal(waves.active, 3, '풀 크기까지만(가장 오래된 것을 다시 씀)'); assert.equal(waves.spawned, 6);
  // 큰 파동(결정타) = 반지름 bigMul 배
  const sw = D.shockwave.levels.mid; assert.ok(sw.radius * sw.bigMul > sw.radius * D.shockwave.comboMul && D.shockwave.comboMul > 1, '결정타 > 연계 > 필살기 반지름');
});

// ── [전투] 다듬기 2026-11-16: 맞는 순간의 크기 3단계 · «큼»은 한 판 1~3번 ──
test('쥬스 ⑧ 크기 3단계: 큼 몫(한 판 bigMax 번 · 결정타 몫은 남겨 둠 · 이어진 요청은 한 장면) · 같은 프레임엔 가장 센 하나 · 약의 소리 높낮이 · 짧은 당김', async () => {
  const { BigBudget, blastVal, leadBlast, weakPitch, zoomAmount } = await import('../src/game/arenaJuice.ts');
  const T = D.tiers;
  assert.ok(T.bigMax >= 1 && T.bigMax <= 3, '큼은 한 판 1~3번'); assert.ok(T.bigReserve >= 1 && T.bigReserve < T.bigMax, '결정타 몫을 남긴다');
  const b = new BigBudget(true, 3, 1, 42);
  assert.equal(b.take(100, 'combo'), true); assert.equal(b.take(120, 'sweep'), true, '0.7초 안 = 같은 장면'); assert.equal(b.used, 1);
  assert.equal(b.take(400, 'save'), true); assert.equal(b.used, 2);
  assert.equal(b.take(800, 'combo'), false, '결정타가 아닌 큼은 2번까지'); assert.equal(b.take(810, 'sweep'), false, '낮춘 장면에 이어진 요청도 낮춘다');
  assert.equal(b.take(1200, 'finisher', true), true, '결정타 몫은 남아 있다'); assert.equal(b.used, 3);
  assert.equal(b.take(1205, 'finisher', true), false, '상한을 넘지 않는다'); assert.equal(b.log.length, 3); assert.ok(b.denied >= 2);
  b.begin(); assert.equal(b.used, 0); assert.equal(b.take(5, 'combo'), true);
  const off = new BigBudget(false, 3, 1, 42); for (let i = 0; i < 9; i++) assert.equal(off.take(i * 100, 'combo'), true, '꺼지면 옛 방식(상한 없음)');
  const bl = (kind: JuiceBlast['kind'], tier?: 'strong' | 'big'): JuiceBlast => ({ t: 1, kind, by: 0, x: 0, z: 0, list: [], victim: -1, tier });
  assert.equal(blastVal(bl('combo')), 'combo'); assert.equal(blastVal(bl('combo', 'strong')), 'ult', '몫이 없어 낮춘 연계 = 강의 값');
  assert.equal(blastVal(bl('ult', 'big')), 'combo', '쓸어버린 궁극기 = 큼의 값'); assert.equal(blastVal(bl('finisher', 'strong')), 'finisher');
  const def = juiceDefault(D);
  assert.ok(juiceStopSec(D, def, [bl('combo', 'strong')]) < juiceStopSec(D, def, [bl('ult', 'big')]), '멈춤 길이도 단계를 따른다');
  const list = [bl('ult'), bl('combo'), bl('ult', 'big')]; assert.equal(leadBlast(list), list[1], '가장 센 하나(같으면 먼저 온 것)'); assert.equal(leadBlast([]), null);
  const rng = new JuiceRng(1); let lo = 0, hi = 0;
  for (let i = 0; i < 200; i++) { lo += weakPitch(T.weak, T.weak.dmgLow, rng); hi += weakPitch(T.weak, T.weak.dmgHigh, rng); }
  assert.ok(lo / 200 > hi / 200 + 0.1, '센 타격일수록 낮은 소리');
  const Z = T.zoom; assert.equal(zoomAmount(Z, -1), 0); assert.equal(zoomAmount(Z, Z.inSec + Z.holdSec / 2), 1); assert.equal(zoomAmount(Z, Z.inSec + Z.holdSec + Z.outSec + 0.01), 0);
  assert.ok(Z.k > 0.7 && Z.k < 1, '살짝만 당긴다'); assert.ok(Z.inSec + Z.holdSec + Z.outSec < 1, '1초 안에 돌아온다');
  const S = T.stagger; assert.ok(S.debrisMs > 0 && S.numberMs > S.debrisMs && S.numberMs <= 150, '소리·멈춤 → 파편 → 숫자 순서');
});

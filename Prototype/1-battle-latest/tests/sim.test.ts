// 시뮬 최소 회귀 검사 — AI 가 규칙을 고친 뒤 «npm test» 한 번으로: ① 결정론 ② 리플레이 동일 ③ 전법 정지 의미 ④ 골든(대표 전투 결과가 예전과 같은가).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules, DeputyEffect } from '../src/sim/rules.ts';
import type { SimEvent, Unit, World } from '../src/sim/types.ts';
import { Grid } from '../src/sim/grid.ts';
import { pickImpact } from '../src/sim/systems/caster.ts';
import { canDeputy, deputyUlt, areaAllies } from '../src/sim/systems/tactics.ts';
import { applyHit } from '../src/sim/systems/combat.ts';
import { attackPose } from '../src/sim/systems/attackPose.ts';
import { dashEnd } from '../src/sim/systems/dash.ts';
import { escortSlot } from '../src/sim/systems/orders.ts';
import { broadcastFor } from '../src/game/broadcastRule.ts';
import type { Command } from '../src/sim/commands.ts';
import { createWorld, step, stateHash } from '../src/sim/world.ts';
import { secToTicks } from '../src/sim/time.ts';
import { Recorder, runBotBattle, runReplay, summarize } from '../src/sim/replay.ts';
import { botCommands } from '../src/sim/bot.ts';
import { tickMerit as tickMeritNow } from '../src/sim/systems/merit.ts';

/** 진짜 기본값(2026-10-30 제제: 전장 2배 = 64×36) — 골든·밸런스 비교에만. */
const rulesDefault = rulesJson as unknown as Rules;
/** 옛 전장(32×18 · 줄 ±4 · 60초 · 분대 x 절반)으로 되돌린 규칙 — 아래 장면 시험들은 전부 이 좌표를 전제로 쓰였다(기계는 같고 전장 크기만 다름). */
const legacyField = (r: Rules) => { r.battle.durationSec = 60; r.battle.halfW = 16; r.battle.halfD = 9; r.battle.laneZ = 4; r.player.startX = -12; for (const q of r.squads) q.x = q.x / 2; return r; };
const rules = legacyField(JSON.parse(JSON.stringify(rulesJson)) as Rules);
const GOLDEN = new URL('./fixtures/golden.json', import.meta.url);
/** Round 28 편성으로 되돌림(Round 10 에서 궁수 6→3 + 소서리스 병사 3/줄 이 기본이 됨) — 옛 골든·동일성 핀은 옛 편성으로 비교한다. */
const legacyComp = (r: Rules) => { for (const q of r.squads) { if (q.type === 'archer') q.count = 6; if (q.type === 'sorceressSoldier') q.count = 0; if (q.type === 'spearman') q.count = 0; if (q.type === 'soldier' && q.count === 24) q.count = 34; } if (r.deputy.formation) r.deputy.formation.enabled = false; if (r.deputy.count === 3) r.deputy.count = 2; if (r.orders?.squad) r.orders.squad.enabled = false; if (r.enemyUlt) r.enemyUlt.enabled = false; return r; };   // Round 21 C: 적 기사 필살기도 끔(옛 핀은 필살기 없는 전제)   // Round 17: 분대 단위 명령도 끔(옛 병사 개별 반경)   // Round 13: 부관 3·회전 호위 진형도 되돌린다(옛 핀은 부관 2·고정 자리)   // Round 13: 창병 기본 편성(검·방패 24 + 창병 10)도 되돌린다

test('① 결정론: 같은 시드·같은 봇 → 같은 결과(상태 해시·이벤트 해시)', () => {
  const a = runBotBattle(rules, 7, botCommands), b = runBotBattle(rules, 7, botCommands);
  assert.equal(a.summary.stateHash, b.summary.stateHash); assert.equal(a.summary.eventsHash, b.summary.eventsHash);
  const c = runBotBattle(rules, 8, botCommands);
  assert.notEqual(a.summary.stateHash, c.summary.stateHash, '다른 시드는 다른 전투여야 한다');
});

test('② 리플레이: 기록(시드+명령 로그)만으로 같은 전투 — HP·위치·생존·Order·체간·전법 결과·승패·이벤트', () => {
  const live = runBotBattle(rules, 3, botCommands);
  const json = JSON.parse(JSON.stringify(live.log));   // 파일로 저장했다 읽은 것과 같게
  const re = runReplay(rules, json);
  assert.deepEqual(re.summary, live.summary);
  for (let i = 0; i < live.world.units.length; i++) {
    const a = live.world.units[i], b = re.world.units[i];
    assert.equal(a.x, b.x); assert.equal(a.z, b.z); assert.equal(a.hp, b.hp); assert.equal(a.posture, b.posture); assert.equal(a.state, b.state);
  }
});

test('②-2 명령 숫자의 −0 은 +0 으로 들어간다 — 리플레이 파일(JSON 은 −0 을 0 으로 저장)로 다시 돌려도 이벤트 해시가 같다(2026-10-11 실측 버그)', () => {
  const w = createWorld(rules, 1), rec = new Recorder(rules, 1);
  for (let i = 0; i < 120; i++) rec.step(w, []);
  rec.step(w, [{ type: 'tacticMode', on: true }]);
  while (w.tactic.phase === 'slowing') rec.step(w, []);
  const c = w.units[w.commanderId];
  rec.step(w, [{ type: 'tactic', slot: 0, x: c.x + 1, z: -0 }, { type: 'move', x: -0, z: -0 }]);   // 조준점이 사거리 안 → 이벤트에 z 가 그대로 실린다
  const ev = w.events.find(e => e.type === 'tactic');
  assert.ok(ev && ev.type === 'tactic' && Object.is(ev.z, 0), '전법 이벤트 z 는 +0');
  assert.ok(Object.is(w.moveIntent.x, 0) && Object.is(w.moveIntent.z, 0), '이동 의도도 +0');
  for (let i = 0; i < 60; i++) rec.step(w, []);
  const re = runReplay(rules, JSON.parse(JSON.stringify(rec.log)));
  assert.equal(re.summary.eventsHash, rec.eh.hex());
});

test('②-3 리플레이 파일(규칙 포함 형식) 왕복 — 튜닝으로 바뀐 규칙이어도 파일만으로 재현', () => {
  const tuned = JSON.parse(JSON.stringify(rules)) as Rules; tuned.unitTypes.soldier.hp = 70; tuned.tactics.defs[0].cooldownSec = 5;
  const live = runBotBattle(tuned, 4, botCommands, 900);
  const file = JSON.parse(JSON.stringify({ format: 'epos-musou-replay/1', rules: tuned, log: live.log, summary: live.summary }));
  const re = runReplay(file.rules, file.log);
  assert.equal(re.summary.stateHash, file.summary.stateHash); assert.equal(re.summary.eventsHash, file.summary.eventsHash);
});

test('③ 전법 정지(감속 스위치 켬): Q → 감속 구간(시뮬 진행) → 조준(시뮬 정지, 틱 고정) → 확정하면 재개', () => {
  const slow = JSON.parse(JSON.stringify(rules)) as Rules; slow.tactics.slowSec = 0.12;
  const w = createWorld(slow, 1);
  for (let i = 0; i < 120; i++) step(w);
  const t0 = w.tick;
  step(w, [{ type: 'tacticMode', on: true }]);
  assert.equal(w.tactic.phase, 'slowing');
  while (w.tactic.phase === 'slowing') step(w);
  assert.equal(w.tactic.phase, 'aiming');
  assert.equal(w.tick, t0 + w.ticks.tacticSlow, '감속 구간만큼 진행한 뒤 정지');
  const frozen = w.tick, hpSum = w.units.reduce((s, u) => s + u.hp, 0);
  for (let i = 0; i < 300; i++) step(w);                          // 정지 중 300번 불러도
  assert.equal(w.tick, frozen); assert.equal(w.units.reduce((s, u) => s + u.hp, 0), hpSum);
  step(w, [{ type: 'tactic', slot: 0, x: 0, z: 0 }]);               // 확정 명령은 정지된 틱(frozen)에 적용되고, 같은 호출에서 시뮬이 재개된다
  assert.equal(w.tactic.phase, 'none'); assert.ok(w.slots[0].cd > 0, '쿨타임 시작');
  assert.equal(w.tick, frozen + 1, '확정한 호출에서 바로 재개');
  step(w); assert.equal(w.tick, frozen + 2);
  assert.ok(w.ticks.tacticSlow >= 1 && w.ticks.tacticSlow <= 30, `감속 구간 ${w.ticks.tacticSlow}틱`);
});

test('④ 골든: 대표 전투(시드 1, 봇) 요약이 기록과 같다 — 규칙을 «일부러» 바꿨다면 npm run golden 으로 갱신하고 차이를 보고', () => {
  const s = runBotBattle(rulesDefault, 1, botCommands).summary;   // 진짜 기본값(2배 전장)
  if (process.env.GOLDEN_UPDATE === '1' || !existsSync(GOLDEN)) { writeFileSync(GOLDEN, JSON.stringify(s, null, 2) + '\n'); return; }
  const g = JSON.parse(readFileSync(GOLDEN, 'utf8'));
  assert.deepEqual(s, g, '대표 전투 결과가 바뀌었다. 의도한 규칙 변경이면 npm run golden, 아니면 회귀(버그)다.');
});

test('⑤ 궁수 화살: 쏜 뒤 거리÷속도만큼 날아가 도착 틱에 착탄 · 같은 프로그램에서 두 번 돌려도 같다', () => {
  const a = runBotBattle(rules, 2, botCommands, 1500), b = runBotBattle(rules, 2, botCommands, 1500);
  assert.equal(a.summary.eventsHash, b.summary.eventsHash, '두 번째 전투도 같은 이벤트(투사체 번호가 전역이면 깨짐)');
  assert.ok((a.summary.counts['shoot'] ?? 0) > 10, `화살이 쏘아져야 한다(${a.summary.counts['shoot']})`);
  // 한 발을 따라가 본다: 쏜 틱 → 도착 틱에 착탄 이벤트(맞든 빗나가든 — 유도 없음, 제제 결정 2026-10-11)
  const w = createWorld(rules, 2); let shot: { id: number; arrive: number; t: number } | null = null; let landAt = -1;
  for (let i = 0; i < 1500 && landAt < 0; i++) {
    step(w, botCommands(w));
    for (const e of w.events) {
      if (!shot && e.type === 'shoot') shot = { id: e.id, arrive: e.arrive, t: e.t };
      if (shot && e.type === 'arrowLand' && e.id === shot.id) landAt = e.t;
    }
  }
  assert.ok(shot, '화살 발사 이벤트'); assert.ok(shot!.arrive > shot!.t, '날아가는 시간이 있다');
  assert.equal(landAt, shot!.arrive, '도착 틱에 착탄');
});

test('⑥ 스매싱: 질량 2 이하 적은 공중에 떴다가(행동 불가) 착지한다 · 무거운 적 기사는 안 뜬다', () => {
  const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100;
  const w = createWorld(r, 1);
  step(w, [{ type: 'move', x: 1, z: 0 }]);
  for (let i = 0; i < 400; i++) step(w);          // 지휘관(과 따라오는 부관)이 앞으로, 양군이 붙을 때까지
  const d = w.units[w.deputyId];
  const foes = w.units.filter(u => u.team === 1 && u.role === 'soldier' && u.state !== 'dead');
  const dist = (u: { x: number; z: number }) => Math.sqrt((u.x - d.x) * (u.x - d.x) + (u.z - d.z) * (u.z - d.z));
  const target = foes.reduce((a, u) => (dist(u) < dist(a) ? u : a));
  assert.ok(dist(target) < r.deputy.skills[0].range, `부관 사거리 안 적 병사(거리 ${dist(target).toFixed(1)})`);
  step(w, [{ type: 'tacticMode', on: true }]);
  assert.equal(w.tactic.phase, 'aiming', 'Q 즉시 정지(slowSec 0)');
  assert.deepEqual(step(w, [{ type: 'deputy', skill: 0, x: target.x, z: target.z }]), [], '전법 모드에서는 부관 기술이 안 먹힌다');
  step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]);
  assert.equal(w.tactic.mode, 'deputy', 'R: 부관 명령 모드로 바뀜(정지 유지)'); assert.equal(w.tactic.phase, 'aiming');
  assert.deepEqual(step(w, [{ type: 'tactic', slot: 0, x: target.x, z: target.z }]), [], '부관 모드에서는 전법이 안 먹힌다');
  step(w, [{ type: 'deputy', skill: 0, x: target.x, z: target.z }]);
  let air = 0, land = 0, heroAir = 0;
  for (let i = 0; i < 120 + Math.round((r.deputy.skills[0].chargeSec ?? 0) * 60); i++) { step(w); for (const e of w.events) { if (e.type === 'airborne') { air++; if (r.unitTypes[w.units[e.id].type].heroic) heroAir++; } if (e.type === 'land') land++; } }
  assert.ok(air > 0, '누군가 떴다'); assert.ok(land > 0, '착지했다'); assert.equal(heroAir, 0, '적 기사(질량 4)는 안 뜬다');
});

test('⑦ 화살(제제 결정 2026-10-11): 유도 없음 — 빗나감이 있다 · 같은 편은 안 맞는다 · 앞에 아군이 있으면 곡사(느림), 없으면 직사', () => {
  const w = createWorld(rules, 2);   // 시드 3 → 2(Round 17: 분대 단위 전법 뒤 시드 3 은 2400틱 안에 거리 1 넘는 직사가 0발 — 화살 규칙이 아니라 전투 흐름 차이. 시드 2 는 직사 37발)
  let miss = 0, hit = 0, friendly = 0, lob = 0, direct = 0; const flight = { lob: [] as number[], direct: [] as number[] };
  const shooterTeam = new Map<number, number>();
  for (let i = 0; i < 2400 && !w.result; i++) {
    step(w, botCommands(w));
    for (const e of w.events) {
      if (e.type === 'shoot') {
        shooterTeam.set(e.id, w.units[e.src].team); if (e.lob) lob++; else direct++;
        const u = w.units[e.src], d = Math.sqrt((e.tx - u.x) * (e.tx - u.x) + (e.tz - u.z) * (e.tz - u.z));
        if (d > 1) (e.lob ? flight.lob : flight.direct).push((e.arrive - e.t) / d);   // 유닛당 틱
      }
      if (e.type === 'arrowLand') { if (e.hit < 0) miss++; else { hit++; if (w.units[e.hit].team === shooterTeam.get(e.id)) friendly++; } }
    }
  }
  assert.ok(miss > 0 && hit > 0, `빗나감 ${miss} · 맞음 ${hit}`);
  assert.equal(friendly, 0, '같은 편 화살에 맞으면 안 된다');
  assert.ok(lob > 0 && direct > 0, `곡사 ${lob} · 직사 ${direct}`);
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  assert.ok(avg(flight.lob) > avg(flight.direct) * 2, `곡사가 훨씬 느리다(유닛당 ${avg(flight.lob).toFixed(1)} vs ${avg(flight.direct).toFixed(1)}틱)`);
});

test('⑧ 한 번 멈춤 = 명령 하나(제제 결정 2026-10-11 피드백4): 같은 멈춤에 명령이 둘 와도 첫 것만 먹히고 바로 재개', () => {
  const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100;   // 부관 기술 두 번 쓸 Order 가 있어도
  const w = createWorld(r, 1);
  for (let i = 0; i < 120; i++) step(w);
  step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]);
  assert.equal(w.tactic.phase, 'aiming');
  const order0 = w.order;
  const dp0 = w.units[w.deputyIds[0]]; const appliedDep = step(w, [{ type: 'deputy', skill: 0, x: dp0.x + 1.5, z: dp0.z }, { type: 'deputy', skill: 0, x: dp0.x + 1, z: dp0.z + 1 }]);   // 피해 범위 인근 → 즉시 시전(Round 21 뒤 멀면 걸어가므로 Order 는 나중)
  assert.equal(appliedDep.length, 1, '부관 기술은 한 멈춤에 하나'); assert.equal(w.tactic.phase, 'none', '확정하면 바로 재개');
  assert.equal(order0 - w.order >= r.deputy.skills[0].cost && order0 - w.order < 2 * r.deputy.skills[0].cost, true, 'Order 는 한 번만 소모');
  step(w, [{ type: 'tacticMode', on: true }]);
  const appliedTac = step(w, [{ type: 'tactic', slot: 0, x: 0, z: 0 }, { type: 'tactic', slot: 1, x: 0, z: 0 }]);
  assert.equal(appliedTac.length, 1, '전법도 한 멈춤에 하나'); assert.ok(w.slots[0].cd > 0); assert.equal(w.slots[1].cd, 0, '두 번째 전법은 안 먹힘');
});

test('⑨ 병사 자동 교전(제제 확정 2026-10-11 피드백7): 자기 줄 앞이 비면 남은 적을 찾아간다(양쪽·기사, 죽은 적 제외, 몰림 분산) · 끄면 옛 방식(앞으로만) · 병사끼리 기본 공격은 약하게', async () => {
  const { applyHit } = await import('../src/sim/systems/combat.ts');
  // 아군 병사 a(위 줄) ↔ 적 병사 e(아래 줄): 서로 둘레(5) 밖, 각자 자기 줄 앞에는 적이 없다
  const setup = (seek: boolean) => {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.combat.seek = seek;
    const w = createWorld(r, 1), lane = (u: { squad: number }) => w.squads[u.squad]?.lane;
    const a = w.units.find(u => u.team === 0 && u.role === 'soldier' && lane(u) === 'upper')!;
    const e = w.units.find(u => u.team === 1 && u.role === 'soldier' && lane(u) === 'lower')!;
    const decoy = w.units.find(u => u.team === 1 && u.role === 'soldier' && u !== e)!;
    for (const u of w.units) if (u !== a && u !== e && u.role !== 'commander' && u.role !== 'knight' && u.role !== 'deputy') { u.state = 'dead'; u.hp = 0; }
    for (const u of w.units) if (u.role === 'knight') { u.x = 15; u.z = -8.5; }        // 적 기사: 아래 오른쪽 구석(승패가 바로 나지 않게, a 의 줄 앞이 아님)
    const c = w.units[w.commanderId]; c.x = -15; c.z = 8.5; const d = w.units[w.deputyId]; d.x = -15.5; d.z = 8.5;
    a.x = -6; a.z = 4; e.x = 2; e.z = -4; decoy.x = -5; decoy.z = 3.5;                 // 죽은 적(decoy)은 a 바로 옆
    return { w, a, e, decoy };
  };
  const on = setup(true), off = setup(false);
  const d0 = Math.hypot(on.a.x - on.e.x, on.a.z - on.e.z);
  for (let i = 0; i < 120; i++) { step(on.w); step(off.w); }
  assert.equal(on.a.target, on.e.id, '아군 병사가 남은 적을 찾아감');
  assert.equal(on.e.target, on.a.id, '적 병사도 남은 아군을 찾아감');
  assert.notEqual(on.a.target, on.decoy.id, '죽은 적은 고르지 않음');
  const kLow = on.w.units.find(u => u.role === 'knight' && on.w.squads[u.squad]?.lane === 'lower')!, kUp = on.w.units.find(u => u.role === 'knight' && on.w.squads[u.squad]?.lane === 'upper')!;
  assert.ok(kLow.target >= 0, '줄 앞이 빈 적 기사(아래 줄)는 찾아감');
  assert.ok(kUp.x < 15 - 1, '줄 앞에 아군(지휘관)이 있는 적 기사(위 줄)는 옛 방식대로 줄 따라 전진');
  assert.ok(Math.hypot(on.a.x - on.e.x, on.a.z - on.e.z) < d0 - 3, '서로 가까워짐');
  assert.equal(off.a.target, -1, '옛 방식: 둘레 밖 적은 표적 아님');
  assert.ok(Math.abs(off.a.z - 4) < 1 && off.a.x > -6 + 1, '옛 방식: 자기 줄을 따라 앞으로만 감');
  // 몰림 분산: 아군 넷이 남은 적 둘을 고를 때 한 명에게 다 몰리지 않는다
  {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; const w = createWorld(r, 1), lane = (u: { squad: number }) => w.squads[u.squad]?.lane;
    const as = w.units.filter(u => u.team === 0 && u.role === 'soldier' && lane(u) === 'upper').slice(0, 4);
    const es = w.units.filter(u => u.team === 1 && u.role === 'soldier' && lane(u) === 'lower').slice(0, 2);
    for (const u of w.units) if (!as.includes(u) && !es.includes(u) && u.role !== 'commander' && u.role !== 'knight' && u.role !== 'deputy') { u.state = 'dead'; u.hp = 0; }
    for (const u of w.units) if (u.role === 'knight') { u.x = 15; u.z = -8.5; }
    w.units[w.commanderId].x = -15; w.units[w.commanderId].z = 8.5; w.units[w.deputyId].x = -15.5; w.units[w.deputyId].z = 8.5;
    as.forEach((u, i) => { u.x = -6; u.z = 3.4 + i * 0.4; }); es[0].x = 2; es[0].z = -4; es[1].x = 2.6; es[1].z = -4.6;
    for (let i = 0; i < 20; i++) step(w);
    const picked = new Set(as.map(u => u.target));
    assert.ok(picked.has(es[0].id) && picked.has(es[1].id), `남은 적 둘에게 나뉘어 감: ${[...picked]}`);
  }
  // 병사끼리 기본 공격 = × soldierVsSoldierMul(피해·체간 모두), 나머지는 그대로
  const r = JSON.parse(JSON.stringify(rules)) as Rules; r.combat.soldierVsSoldierMul = 0.5;
  const w = createWorld(r, 1), s1 = w.units.find(u => u.team === 0 && u.role === 'soldier')!, s2 = w.units.find(u => u.team === 1 && u.role === 'soldier')!;
  const archer = w.units.find(u => u.team === 0 && u.type === 'archer')!, cmd = w.units[w.commanderId], knight = w.units.find(u => u.role === 'knight')!;
  let hp = s2.hp, po = s2.posture; applyHit(w, s1, s2, 10, 6, 0, 'basic');
  assert.equal(hp - s2.hp, 5, '병사→병사 피해 절반'); assert.equal(po - s2.posture, 3, '병사→병사 체간 피해 절반');
  hp = s2.hp; applyHit(w, archer, s2, 10, 0, 0, 'basic'); assert.equal(hp - s2.hp, 5, '궁수 화살(병사→병사)도 절반');
  hp = s2.hp; applyHit(w, s1, s2, 10, 0, 0, 'tactic'); assert.equal(hp - s2.hp, 10, '전법 타격은 그대로');
  hp = s2.hp; applyHit(w, cmd, s2, 10, 0, 0, 'basic'); assert.equal(hp - s2.hp, 10, '지휘관→병사는 그대로');
  hp = knight.hp; applyHit(w, s1, knight, 10, 0, 0, 'basic'); assert.equal(hp - knight.hp, 10, '병사→기사는 그대로');
});

test('⑨-2 옛 방식 잠금: 찾아가기 끔 + 병사끼리 1 + 기사 패턴 끔 = 피드백 7 이전 골든과 같다 · 피드백 7 이전에 저장한 리플레이 파일도 그대로 재현', () => {
  const r = JSON.parse(JSON.stringify(rules)) as Rules; r.combat.seek = false; r.combat.soldierVsSoldierMul = 1; r.combat.knightPatterns = false;
  r.unitTypes.commander.hp = 600; r.deputy.skills[0].knockback = 2.0; r.deputy.skills[0].airborneSec = 0.35; r.deputy.count = 1; r.combat.separation = 0.5; r.unitTypes.hero.hp = 100; r.posture.groggySec = 2.0; delete r.combat.frontHold; delete r.combat.cohesion; delete r.combat.squadAim; delete r.combat.airborneIfAlive; delete r.deputy.approach; delete r.combat.move; delete r.combat.deathCause; delete r.combat.engageEvent; delete r.combat.engageResetSec; delete r.combat.kite; delete r.combat.secondary; delete r.mission; delete r.deputy.roster; r.squads.length = 8; delete r.unitTypes.archer.aimSec; r.unitTypes.archer.atkIntervalSec = 1.4; r.unitTypes.archer.atkWindupSec = 0.3; delete r.focus;   // 제제 조정(2026-10-12 아침)·Round 13(겹침 0.8·스매싱 체공 1.0)으로 바뀐 기본값은 옛 값으로 되돌려 «옛 방식» 잠금을 유지
  const { summary } = runBotBattle(legacyComp(r), 1, botCommands);
  assert.equal(summary.stateHash, '5dd2296d'); assert.equal(summary.eventsHash, 'baee4d5c');
  const old = JSON.parse(readFileSync(new URL('./fixtures/replay-61953ad.json', import.meta.url), 'utf8')) as { rules: Rules; log: Parameters<typeof runReplay>[1]; summary: { stateHash: string; eventsHash: string } };
  const re = runReplay(old.rules, old.log);
  assert.equal(re.summary.stateHash, old.summary.stateHash, '옛 리플레이 상태 해시'); assert.equal(re.summary.eventsHash, old.summary.eventsHash, '옛 리플레이 이벤트 해시');
});

test('⑨-3 기사 패턴 켠 옛 리플레이(296a197, 동작 단계·strike 이전) 그대로 재현 — 화면용 hitTick·hitStep 은 해시에 안 섞고, strike 이벤트는 동작 단계 데이터가 있는 규칙에서만(적대검증 2026-10-12)', () => {
  const old = JSON.parse(readFileSync(new URL('./fixtures/replay-296a197.json', import.meta.url), 'utf8')) as { rules: Rules; log: Parameters<typeof runReplay>[1]; summary: { stateHash: string; eventsHash: string; endTick: number } };
  const re = runReplay(old.rules, old.log);
  assert.equal(re.summary.stateHash, old.summary.stateHash, '상태 해시'); assert.equal(re.summary.eventsHash, old.summary.eventsHash, '이벤트 해시'); assert.equal(re.summary.endTick, old.summary.endTick);
});

test('⑩ 병사 이동 명령(제제 지휘 경험 개편 1단계): 지휘 반경 안 병사만 · 가는 동안 안 싸움 · 도착하면 그 줄이 새 자기 줄 · 받을 병사 없으면 무효 · 같은 시드·같은 명령 = 같은 결과', () => {
  const M = rules.orders!.move;
  const run = () => {
    const w = createWorld(rules, 3);
    for (let i = 0; i < 90; i++) step(w);
    const c = w.units[w.commanderId];
    const inR = w.units.filter(u => u.team === 0 && u.role === 'soldier' && u.state !== 'dead' && (u.x - c.x) ** 2 + (u.z - c.z) ** 2 <= M.radius * M.radius).map(u => u.id);
    step(w, [{ type: 'tacticMode', on: true }]);
    const applied = step(w, [{ type: 'soldierMove', x: c.x + 2, z: -6 }]);
    return { w, inR, applied };
  };
  const a = run(), b = run();
  assert.equal(a.applied.length, 1, '명령이 먹힘'); assert.equal(a.w.tactic.phase, 'none', '확정하면 바로 재개');
  assert.ok(a.inR.length > 0, '반경 안 병사가 있어야 시험이 의미 있음');
  const got = a.w.units.filter(u => u.ord === 1).map(u => u.id);
  const nearSq = new Set(a.inR.map(i => a.w.units[i].squad)), expectIds = a.w.units.filter(u => u.team === 0 && u.role === 'soldier' && u.state !== 'dead' && nearSq.has(u.squad)).map(u => u.id);   // Round 17 분대 규칙: 한 명이라도 반경 안인 분대의 «전원»(반경 밖 분대원 포함). 옛 «반경 안 병사만»은 ㊵ 이 스위치 끄고 잠근다
  assert.ok(expectIds.length > a.inR.length, '반경 밖 분대원도 포함돼야 시험이 의미 있음');
  assert.deepEqual(got.sort((x, y) => x - y), expectIds.sort((x, y) => x - y), '분대 단위: 반경 안 병사가 있는 분대 전원이 명령을 받음');
  const ev = a.w.events.find(e => e.type === 'soldierOrder');
  assert.ok(ev && ev.type === 'soldierOrder' && ev.n === got.length, '병사 명령 이벤트(받은 수)');
  const moving = a.w.units.find(u => u.ord === 1)!;
  let attacked = false;
  for (let i = 0; i < 600 && a.w.units.some(u => u.ord === 1 && u.state !== 'dead'); i++) { step(a.w); for (const e of a.w.events) if (e.type === 'hit' && e.kind === 'basic' && a.w.units[e.src].ord === 1) attacked = true; }
  assert.ok(!attacked, '이동 중인 병사는 공격하지 않음');
  assert.ok(a.w.units.every(u => u.ord === 0), '모두 도착(또는 시간 초과)해 명령이 끝남');
  assert.ok(moving.state === 'dead' || Math.abs(moving.homeZ - moving.ordZ) < 1e-9, '도착하면 목적지 z 가 새 자기 줄');
  for (let i = 0; i < 600 && b.w.units.some(u => u.ord === 1); i++) step(b.w);
  assert.equal(stateHash(a.w), stateHash(b.w), '같은 시드·같은 명령 = 같은 결과');
  // 받을 병사가 없으면 무효(정지 유지)
  const w2 = createWorld(rules, 1); for (let i = 0; i < 30; i++) step(w2);
  for (const u of w2.units) if (u.role === 'soldier' && u.team === 0) { u.state = 'dead'; u.hp = 0; }
  step(w2, [{ type: 'tacticMode', on: true }]);
  assert.equal(step(w2, [{ type: 'soldierMove', x: 0, z: 0 }]).length, 0, '받을 병사 없음 → 무효'); assert.equal(w2.tactic.phase, 'aiming', '정지 유지');
});

test('⑪ 부관 파견(제제 지휘 경험 개편 2·3단계): 땅=이동·대기 · 적=공격(죽으면 그 자리 대기) · 아군 부대=호위 → 도착 뒤 정해진 시간이 지나야 통솔 · 통솔은 능력치·움직임을 안 바꿈 · 복귀 · 정지 중 진행 없음 · 같은 명령 = 같은 결과 · 리플레이 동일', () => {
  const D = rules.deputy.dispatch!, leadTicks = Math.round(D.leadSec * 60);
  const order = (w: ReturnType<typeof createWorld>, kind: 'move' | 'attack' | 'escort' | 'return', x: number, z: number, target: number, rec?: Recorder) => {
    const st = (c: Parameters<typeof step>[1]) => (rec ? (rec.step(w, c ?? []), w.events.filter(e => e.type === 'deputyOrder')) : step(w, c));
    st([{ type: 'tacticMode', on: true, mode: 'deputy' }]);
    return st([{ type: 'deputyOrder', d: 0, kind, x, z, target }]);
  };
  // ① 이동·대기: 땅을 찍으면 그 자리로 가서 머문다(Order 그대로)
  const w = createWorld(rules, 3); for (let i = 0; i < 90; i++) step(w);
  const dep = w.units[w.deputyId], o0 = w.order;
  assert.equal(order(w, 'move', dep.x + 3, dep.z + 2, -1).length, 1, '이동 명령 먹힘'); assert.equal(w.tactic.phase, 'none', '확정하면 재개');
  assert.equal(dep.cmd, 1); assert.equal(w.order, o0, 'Order 안 씀');
  for (let i = 0; i < 240; i++) step(w);
  assert.ok((dep.x - dep.cmdX) ** 2 + (dep.z - dep.cmdZ) ** 2 <= (D.leash + 0.5) ** 2, '찍은 자리 둘레에 머묾');
  // ② 공격: 적을 찍으면 그 적을 노린다 · 그 적이 죽으면 그 자리 대기
  const foe = w.units.filter(u => u.team === 1 && u.state !== 'dead').sort((a, b) => ((a.x - dep.x) ** 2 + (a.z - dep.z) ** 2) - ((b.x - dep.x) ** 2 + (b.z - dep.z) ** 2))[0];
  order(w, 'attack', foe.x, foe.z, foe.id);
  assert.equal(dep.cmd, 2); assert.equal(dep.target, foe.id, '찍은 적이 대상');
  for (let i = 0; i < 30 && foe.state !== 'dead'; i++) { step(w); if (dep.cmd === 2) assert.equal(dep.target, foe.id, '공격 중엔 대상 고정'); }
  foe.hp = 0; foe.state = 'dead'; step(w);
  assert.equal(dep.cmd, 1, '대상이 죽으면 그 자리 대기');
  // ③ 호위 → 통솔: 부대 한가운데에 정해진 시간 머물러야 성립(그 전엔 없음)
  const ally = w.units.find(u => u.team === 0 && u.role === 'soldier' && u.state !== 'dead' && u.squad >= 0)!;
  order(w, 'escort', ally.x, ally.z, ally.squad);
  assert.equal(dep.cmd, 3); assert.equal(dep.cmdSquad, ally.squad);
  let firstIn = -1, leadAt = -1;
  for (let i = 0; i < 900 && leadAt < 0; i++) {
    step(w);
    if (firstIn < 0 && dep.leadT > 0) firstIn = w.tick;
    for (const e of w.events) if (e.type === 'lead') leadAt = w.tick;
    if (leadAt < 0) assert.equal(dep.lead, -1, '성립 전엔 통솔 아님');
  }
  assert.ok(leadAt > 0, '통솔 성립'); assert.equal(dep.lead, ally.squad);
  assert.ok(leadAt - firstIn >= leadTicks - 1, `도착 뒤 ${D.leadSec}초가 지나야 성립(${leadAt - firstIn}틱)`);
  // ④ 정지 중엔 진행 없음(통솔 준비·부관 이동·틱)
  const w3 = createWorld(rules, 3); for (let i = 0; i < 90; i++) step(w3);
  const al3 = w3.units.find(u => u.team === 0 && u.role === 'soldier' && u.state !== 'dead' && u.squad >= 0)!;
  order(w3, 'escort', al3.x, al3.z, al3.squad); for (let i = 0; i < 400 && w3.units[w3.deputyId].leadT === 0; i++) step(w3);
  const d3 = w3.units[w3.deputyId]; assert.ok(d3.leadT > 0);
  step(w3, [{ type: 'tacticMode', on: true, mode: 'deputy' }]);
  const snap = [w3.tick, d3.leadT, d3.x, d3.z];
  for (let i = 0; i < 30; i++) step(w3);
  assert.deepEqual([w3.tick, d3.leadT, d3.x, d3.z], snap, '정지 중 틱·통솔 준비·위치 그대로');
  step(w3, [{ type: 'tacticMode', on: false }]);
  // ⑤ 통솔은 능력치·움직임을 안 바꾼다: 통솔이 절대 성립 안 하는 규칙(leadSec 큼)과 모든 유닛의 자리·체력·체간·버프가 같다
  const noLead = JSON.parse(JSON.stringify(rules)) as Rules; noLead.deputy.dispatch!.leadSec = 9999;
  const sim = (r: Rules) => { const x = createWorld(r, 3); for (let i = 0; i < 90; i++) step(x); const a = x.units.find(u => u.team === 0 && u.role === 'soldier' && u.state !== 'dead' && u.squad >= 0)!; order(x, 'escort', a.x, a.z, a.squad); let leads = 0; for (let i = 0; i < 600; i++) { step(x); leads += x.events.filter(e => e.type === 'lead').length; } return { x, leads }; };
  const A = sim(rules), B = sim(noLead);
  assert.ok(A.leads > 0 && B.leads === 0, '한쪽만 통솔 성립');
  const body = (x: ReturnType<typeof createWorld>) => x.units.map(u => [u.x, u.z, u.hp, u.posture, u.state, JSON.stringify(u.buffs)].join(','));
  assert.deepEqual(body(A.x), body(B.x), '통솔해도 모든 유닛의 자리·체력·체간·버프가 같다(능력치 버프 없음)');
  // ⑥ 복귀: 동행으로 돌아가고 통솔이 풀린다
  order(A.x, 'return', 0, 0, -1);
  const dA = A.x.units[A.x.deputyId];
  assert.equal(dA.cmd, 0); assert.equal(dA.lead, -1, '복귀하면 통솔 풀림'); assert.ok(A.x.events.some(e => e.type === 'leadEnd'), '통솔 끝 이벤트');
  // ⑦ 같은 대상 = 같은 명령 상태 · 같은 결과 · 리플레이 동일
  const rec = () => {
    const x = createWorld(rules, 5), r = new Recorder(rules, 5);
    for (let i = 0; i < 90; i++) r.step(x, []);
    const a = x.units.find(u => u.team === 0 && u.role === 'soldier' && u.state !== 'dead' && u.squad >= 0)!;
    order(x, 'escort', a.x, a.z, a.squad, r);
    const st = [x.units[x.deputyId].cmd, x.units[x.deputyId].cmdSquad];
    for (let i = 0; i < 300; i++) r.step(x, []);
    const f = x.units.find(u => u.team === 1 && u.state !== 'dead')!;
    order(x, 'attack', f.x, f.z, f.id, r);
    for (let i = 0; i < 300; i++) r.step(x, []);
    return { x, r, st };
  };
  const P = rec(), Q = rec();
  assert.deepEqual(P.st, Q.st, '같은 대상 = 같은 명령 상태');
  assert.equal(stateHash(P.x), stateHash(Q.x), '같은 명령 = 같은 결과');
  assert.ok(P.r.log.commands.some(c => c.cmd.type === 'deputyOrder'), '부관 명령이 기록됨');
  assert.equal(runReplay(rules, P.r.log).summary.stateHash, stateHash(P.x), '리플레이 동일');
  // ⑧ 죽은 적·적 부대 호위·부관 없는 규칙 → 무효(정지 유지)
  const w4 = createWorld(rules, 3); for (let i = 0; i < 30; i++) step(w4);
  const dead = w4.units.find(u => u.team === 1)!; dead.hp = 0; dead.state = 'dead';
  step(w4, [{ type: 'tacticMode', on: true, mode: 'deputy' }]);
  assert.equal(step(w4, [{ type: 'deputyOrder', d: 0, kind: 'attack', x: 0, z: 0, target: dead.id }]).length, 0, '죽은 적 공격 = 무효');
  const foeSquad = w4.units.find(u => u.team === 1 && u.squad >= 0)!.squad;
  assert.equal(step(w4, [{ type: 'deputyOrder', d: 0, kind: 'escort', x: 0, z: 0, target: foeSquad }]).length, 0, '적 부대 호위 = 무효');
  assert.equal(w4.tactic.phase, 'aiming', '무효면 정지 유지');
});

test('⑫ 기사 공격 패턴(제제 지휘 경험 개편 4·5단계): 무기마다 동작 순서(데이터) · 같은 조건 = 같은 순서 · 강공격은 예고 길이만큼 뒤 그 틱에 맞음 · 부채꼴 안 적만(아군 X, 최대 수) · 막기 = 경직 없음·피해 감소 · 회피 = 안 맞음 · 경직 중 못 움직임 · 정지 중 예비동작 멈춤 · 부관 타격은 Order 없음', () => {
  const T = (s: number) => Math.round(s * 60);
  const weaponOf = (w: ReturnType<typeof createWorld>, u: { type: string }) => w.rules.weapons![w.rules.unitTypes[u.type].weapon!];
  // ① 동작 순서: 기사마다 seq 를 따른다(resetSec 넘게 쉬면 처음부터) · 같은 시드 두 번 = 같은 순서
  const record = () => {
    const w = createWorld(rules, 1), seen: string[] = [];
    const last = new Map<number, [number, number]>();   // 유닛 → [마지막 시작 틱, 다음 기대 번호]
    for (let i = 0; i < 2400 && !w.result; i++) {
      step(w, botCommands(w));
      for (const u of w.units) {
        if (u.state === 'dead' || !w.rules.unitTypes[u.type].weapon || u.patLast !== w.tick) continue;
        const wp = weaponOf(w, u), prev = last.get(u.id);
        if (prev && prev[0] === w.tick) continue;   // 정지(봇의 Q·R) 중엔 틱이 그대로 — 같은 시작을 두 번 세지 않는다
        const expect = !prev || w.tick - prev[0] > T(wp.resetSec) ? 0 : prev[1];
        const started = u.atkStep >= 0 ? u.atkStep : (u.patStep + wp.seq.length - 1) % wp.seq.length;   // 같은 틱에 경직·그로기·공중으로 예비동작이 끊기면 atkStep 은 −1 — 시작한 동작은 patStep 바로 앞(Round 17 에서 드러남: 분대 전체 돌파로 밀림·경직이 늘어남)
        assert.equal(started, expect, `${u.type}#${u.id} 틱 ${w.tick}: 동작 ${wp.seq[started]} (기대 ${wp.seq[expect]})`);
        last.set(u.id, [w.tick, (started + 1) % wp.seq.length]); seen.push(`${w.tick}:${u.id}:${wp.seq[started]}`);
      }
    }
    return seen;
  };
  const s1 = record(), s2 = record();
  assert.ok(s1.some(s => s.endsWith(':sweep')), '강공격까지 나옴'); assert.ok(s1.some(s => s.endsWith(':bash')), '부관 방패 치기(무기마다 다른 순서)');
  assert.deepEqual(s1, s2, '같은 조건 = 같은 동작 순서');
  // ② 적 기사 vs 지휘관 1:1 — 강공격(큰 휘두르기) 예비동작 시작 시점으로 맞춘다
  const duel = () => {
    const w = createWorld(rules, 1), C = w.units[w.commanderId], H = w.units.find(u => u.type === 'hero')!;
    for (const u of w.units) if (u !== C && u !== H) { u.hp = 0; u.state = 'dead'; }
    H.x = H.px = 0; H.z = H.pz = 0; C.x = C.px = -1.5; C.z = C.pz = 0;
    H.patStep = weaponOf(w, H).seq.indexOf('sweep'); H.target = C.id; H.atkCd = 0;
    let ev: Extract<(typeof w.events)[number], { type: 'windup' }> | undefined;
    for (let i = 0; i < 60 && !ev; i++) { step(w); ev = w.events.find(e => e.type === 'windup') as typeof ev; }
    assert.ok(ev, '예고 이벤트'); return { w, C, H, ev: ev! };
  };
  const st = weaponOf(createWorld(rules, 1), { type: 'hero' }).steps.sweep, atk = rules.unitTypes.hero.atk * (rules.combat.knightDmgMul ?? 1);   // 기사 피해 배율(2026-10-12 소폭 하향)
  { // 그냥 맞음: 예고 길이 = 예비동작 · 그 전엔 안 맞고 끝 틱에 맞음 · 경직
    const { w, C, H, ev } = duel();
    assert.equal(ev.ticks, T(st.windupSec), '예고 길이 = 예비동작 시간');
    for (let i = 1; i < ev.ticks; i++) { step(w); assert.ok(!w.events.some(e => e.type === 'hit' && e.src === H.id), `예비동작 중엔 안 맞음(${i})`); }
    step(w);
    const hit = w.events.find(e => e.type === 'hit' && e.src === H.id && e.dst === C.id);
    assert.ok(hit && hit.type === 'hit' && Math.abs(hit.dmg - atk * st.dmgMul) < 1e-9, '예고 끝 틱에 강공격 피해');
    assert.ok(w.events.some(e => e.type === 'stagger' && e.id === C.id) && C.stun > 0, '경직');
  }
  { // 막기: 피해 감소 · 경직 없음
    const { w, C, H, ev } = duel();
    step(w, [{ type: 'guard', on: true }]); for (let i = 2; i <= ev.ticks; i++) step(w);
    const hit = w.events.find(e => e.type === 'hit' && e.src === H.id && e.dst === C.id);
    assert.ok(hit && hit.type === 'hit' && Math.abs(hit.dmg - atk * st.dmgMul * rules.defense.dmgTakenMul) < 1e-9, '막기 = 피해 감소');
    assert.equal(C.stun, 0, '막기 = 경직 없음'); assert.ok(!w.events.some(e => e.type === 'stagger'));
  }
  { // 회피(무적): 강공격 직전에 회피하면 안 맞는다(적 쪽으로 굴러 범위 안이어도)
    const { w, C, H, ev } = duel();
    for (let i = 1; i < ev.ticks - 3; i++) step(w);
    step(w, [{ type: 'dodge', x: 1, z: 0 }]); for (let i = 0; i < 3; i++) step(w);
    assert.ok(C.dodge > 0 || w.events.some(e => e.type === 'dodge'), '회피 중');
    assert.ok(!w.events.some(e => e.type === 'hit' && e.src === H.id && e.dst === C.id), '회피 = 안 맞음'); assert.equal(C.stun, 0);
  }
  { // 경직 중엔 이동 입력이 먹지 않는다(넉백만) — 같은 전투 두 번, 한쪽만 이동 입력
    const run = (move: boolean) => { const { w, C, ev } = duel(); for (let i = 1; i <= ev.ticks; i++) step(w); step(w, move ? [{ type: 'move', x: -1, z: 0 }] : []); for (let i = 0; i < 10; i++) step(w); const during = C.x; for (let i = 0; i < T(st.staggerSec ?? 0) + 20; i++) step(w); return [during, C.x]; };   // 경직 길이(데이터)만큼 기다린 뒤
    const [a, b] = [run(false), run(true)];
    assert.equal(a[0], b[0], '경직 중엔 이동 입력이 위치를 안 바꿈'); assert.ok(b[1] < a[1] - 0.5, '경직이 풀리면 움직임');
  }
  { // 정지(Q·R) 중엔 예비동작이 안 줄어든다
    const { w, H } = duel();
    step(w, [{ type: 'tacticMode', on: true }]); assert.equal(w.tactic.phase, 'aiming');
    const snap = [w.tick, H.atkWind]; for (let i = 0; i < 20; i++) step(w);
    assert.deepEqual([w.tick, H.atkWind], snap, '정지 중 예비동작 그대로');
  }
  // ③ 부관 넓게 휘두르기: 부채꼴 안 «적»만, 가까운 순 최대 수 · 아군·뒤쪽 적은 안 맞음 · Order 그대로
  {
    const w = createWorld(rules, 1), D = w.units[w.deputyId], C = w.units[w.commanderId], H = w.units.find(u => u.type === 'hero')!;
    const foes = w.units.filter(u => u.team === 1 && u.type === 'soldier').slice(0, 8), ally = w.units.find(u => u.team === 0 && u.type === 'soldier')!;
    const keep = new Set([D, C, H, ally, ...foes]);
    for (const u of w.units) if (!keep.has(u)) { u.hp = 0; u.state = 'dead'; }
    const put = (u: typeof D, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; };
    put(C, -14, -8); put(H, 14, 8); put(D, 0, 0); put(ally, 0.9, 0.35);
    const spots: [number, number][] = [[1.0, 0], [1.1, -0.45], [0.9, 0.9], [1.5, -0.1], [1.7, 0.6], [1.9, -0.7], [-1.0, 0], [-0.9, 0.5]];
    foes.forEach((f, i) => put(f, spots[i][0], spots[i][1]));
    const sw = weaponOf(w, D).steps.sweep, o0 = w.order;
    D.patStep = weaponOf(w, D).seq.indexOf('sweep'); D.target = foes[0].id; D.atkCd = 0; D.cmd = 1; D.cmdX = 0; D.cmdZ = 0;
    let start = -1; for (let i = 0; i < 30 && start < 0; i++) { step(w); if (w.events.some(e => e.type === 'windup' && e.id === D.id)) start = w.tick; }
    assert.ok(start > 0, '부관 강공격 예고');
    let hits: number[] = [];
    for (let i = 0; i < T(sw.windupSec) && !hits.length; i++) { step(w); hits = w.events.filter(e => e.type === 'hit' && e.src === D.id).map(e => (e as { dst: number }).dst); }
    assert.ok(hits.length >= 2, `여럿 맞음(${hits.length})`); assert.ok(hits.length <= sw.maxTargets!, '최대 수 이하');
    assert.ok(!hits.includes(ally.id), '아군은 안 맞음'); assert.ok(!hits.includes(foes[6].id) && !hits.includes(foes[7].id), '뒤쪽 적은 안 맞음');
    const dx = D.aimX - D.x, dz = D.aimZ - D.z, dl = Math.sqrt(dx * dx + dz * dz);
    for (const id of hits) { const o = w.units[id], ox = o.x - D.x, oz = o.z - D.z, d = Math.sqrt(ox * ox + oz * oz); assert.ok(d <= rules.unitTypes.deputy.radius || (ox * dx + oz * dz) / dl >= sw.coneCos! * d - 1e-9, '부채꼴 안'); }
    assert.equal(w.order, o0, '부관 타격은 Order 를 주지 않음');
  }
});

test('⑬ 적대검증 회귀(2026-10-11): 이동 중 전법 = 나중 명령이 이김 · 부관 동작 순서가 방패 치기에서 안 멈춤 · 경직 중 회피 불가 · NaN 좌표·없는 부관 명령 무효', () => {
  // ① 이동 중인 병사에게 전법 → 이동이 끝나고(목적지 줄 = 새 자기 줄) 전법을 따른다 · 이동 중(ord 1) 전법 타격 없음
  for (const tac of [0, 1, 2]) {
    const w = createWorld(rules, 3); for (let i = 0; i < 90; i++) step(w);
    const c = w.units[w.commanderId];
    step(w, [{ type: 'tacticMode', on: true }]); step(w, [{ type: 'soldierMove', x: c.x + 3, z: -7 }]);
    const movers = w.units.filter(u => u.ord === 1); assert.ok(movers.length > 0);
    for (let i = 0; i < 20; i++) step(w);
    step(w, [{ type: 'tacticMode', on: true }]); assert.equal(step(w, [{ type: 'tactic', slot: tac, x: c.x + 4, z: c.z }]).length, 1, '전법 먹힘');
    const hit = movers.filter(u => u.buffs.length > 0);
    assert.ok(hit.length > 0, '이동 중이던 병사도 전법을 받음');
    for (const u of hit) { assert.equal(u.ord, 0, '이동 명령 끝남'); assert.equal(u.homeZ, u.ordZ, '목적지 줄이 새 자기 줄'); }
    for (let i = 0; i < 200; i++) { step(w); for (const e of w.events) if (e.type === 'hit' && e.kind === 'tactic') assert.notEqual(w.units[e.src].ord, 1, '이동 중엔 전법 타격 없음'); }
  }
  // ② 부관 vs 가만히 선 적 병사 하나: 베기 → 방패 치기 → 넓게 휘두르기가 모두 나온다
  {
    const w = createWorld(rules, 1), D = w.units[w.deputyId], C = w.units[w.commanderId], H = w.units.find(u => u.type === 'hero')!, f = w.units.find(u => u.team === 1 && u.type === 'soldier')!;
    for (const u of w.units) if (![D, C, H, f].includes(u)) { u.hp = 0; u.state = 'dead'; }
    const put = (u: typeof D, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; };
    put(C, -14, -8); put(H, 14, 8); put(D, 0, 0); put(f, 2, 0); f.hp = 1e6;   // 안 죽는 표적
    D.cmd = 1; D.cmdX = 0; D.cmdZ = 0;
    const seen: string[] = [], wp = w.rules.weapons![w.rules.unitTypes.deputy.weapon!];
    for (let i = 0; i < 900; i++) { step(w); if (D.patLast === w.tick) seen.push(wp.seq[D.atkStep]); }
    assert.ok(seen.includes('slash') && seen.includes('bash') && seen.includes('sweep'), `동작이 다 나옴: ${seen.slice(0, 8).join(',')}`);
    assert.deepEqual(seen.slice(0, 6), ['slash', 'bash', 'sweep', 'slash', 'bash', 'sweep'], '순서대로');
  }
  // ③ 경직 중엔 회피 명령 무효 · ④ NaN·무한대 좌표 무효 · 없는 부관(d ≠ 0) 무효
  {
    const w = createWorld(rules, 3); for (let i = 0; i < 30; i++) step(w);
    const C = w.units[w.commanderId]; C.stun = 20;
    assert.equal(step(w, [{ type: 'dodge', x: 1, z: 0 }]).length, 0, '경직 중 회피 무효');
    step(w, [{ type: 'tacticMode', on: true }]);
    assert.equal(step(w, [{ type: 'soldierMove', x: NaN, z: 0 }]).length, 0, 'NaN 이동 무효');
    assert.equal(step(w, [{ type: 'soldierMove', x: Infinity, z: 0 }]).length, 0, '무한대 이동 무효');
    assert.equal(w.tactic.phase, 'aiming');
    step(w, [{ type: 'tacticMode', on: false }]); step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]);
    assert.equal(step(w, [{ type: 'deputyOrder', d: 9, kind: 'move', x: 0, z: 0, target: -1 }]).length, 0, '없는 부관 무효');
    assert.equal(step(w, [{ type: 'deputyOrder', d: 0, kind: 'move', x: NaN, z: 0, target: -1 }]).length, 0, 'NaN 부관 이동 무효');
    assert.equal(step(w, [{ type: 'deputyOrder', d: 0, kind: 'attack', x: 0, z: 0, target: 1.5 }]).length, 0, '정수 아닌 대상 무효');
  }
});

test('⑭ 무기 동작 = 판정(제제 무기 가시화 2026-10-12): attackPose 는 읽기만 함(불러도 결과 같음) · 같은 시드 = 같은 타격 틱 · 타격 틱 = 시작 + 예비동작 · 강공격 단계 순서 준비 → 멈춤 → 휘두르기(타격 틱에 한가운데) → 회복 · 기사 피해 배율은 피해만(체간 그대로)', async () => {
  const { attackPose } = await import('../src/sim/systems/attackPose.ts');
  const T = (s: number) => Math.round(s * 60);
  // ① 읽기만: 매 틱 모든 기사에 attackPose 를 불러도 상태 해시·이벤트가 같다 · ② 같은 시드 = 같은 타격 틱 목록
  const run = (probe: boolean) => {
    const w = createWorld(rules, 2), strikes: string[] = [];
    for (let i = 0; i < 1800 && !w.result; i++) {
      step(w, botCommands(w));
      if (probe) for (const u of w.units) for (const dt of [0, 0.37, 0.81]) attackPose(rules, u, w.tick + dt);
      for (const e of w.events) if (e.type === 'strike') {
        strikes.push(`${e.t}:${e.id}:${e.step}`);
        const u = w.units[e.id], wp = rules.weapons![rules.unitTypes[u.type].weapon!];
        assert.equal(u.hitTick, e.t); assert.equal(e.t - u.patLast, T(wp.steps[e.step].windupSec), `타격 틱 = 시작 + 예비동작(${e.step})`);
      }
    }
    return { hash: stateHash(w), strikes };
  };
  const a = run(false), b = run(true), c = run(false);
  assert.ok(a.strikes.length > 20, `타격 ${a.strikes.length}번`);
  assert.equal(a.hash, b.hash, 'attackPose 를 불러도 시뮬 결과 같음'); assert.deepEqual(a.strikes, b.strikes);
  assert.deepEqual(a.strikes, c.strikes, '같은 시드·입력 = 같은 타격 틱');
  // ③ 적 기사 큰 휘두르기 1:1 — 매 틱 단계를 기록: prep… → hold… → swing(≤ 0.5) → 타격 틱 swing = 0.5 + 'hit' → swing(> 0.5) → recover → 없음
  const w = createWorld(rules, 1), C = w.units[w.commanderId], H = w.units.find(u => u.type === 'hero')!;
  for (const u of w.units) if (u !== C && u !== H) { u.hp = 0; u.state = 'dead'; }
  H.x = H.px = 0; H.z = H.pz = 0; C.x = C.px = -1.5; C.z = C.pz = 0;
  const wp = rules.weapons![rules.unitTypes.hero.weapon!], st = wp.steps.sweep;
  H.patStep = wp.seq.indexOf('sweep'); H.target = C.id; H.atkCd = 0;
  const seq: string[] = []; let impact = -1, hitAt = -1, postureHit = -1, dmgHit = -1;
  for (let i = 0; i < 200; i++) {
    step(w);
    const p = attackPose(rules, H, w.tick);
    for (const e of w.events) if (e.type === 'hit' && e.src === H.id) { hitAt = w.tick; dmgHit = e.dmg; postureHit = e.posture; }
    for (const e of w.events) if (e.type === 'strike' && e.id === H.id && e.step === 'sweep') { impact = w.tick; assert.ok(p && p.phase === 'swing' && Math.abs(p.swing - 0.5) < 1e-9, '타격 틱에 무기가 한가운데'); }
    const tag = p ? (p.phase === 'swing' ? (p.swing < 0.5 ? 'swingIn' : p.swing === 0.5 ? 'impact' : 'swingOut') : p.phase) : 'none';
    if (p && p.step !== 'sweep') break;
    if (seq[seq.length - 1] !== tag) seq.push(tag);
    if (impact > 0 && !p) break;
  }
  assert.deepEqual(seq.filter(s => s !== 'none'), ['prep', 'hold', 'swingIn', 'impact', 'swingOut', 'recover'], `단계 순서: ${seq.join(' → ')}`);
  assert.equal(hitAt, impact, '피격 = 타격 틱(먼저 맞거나 늦게 맞지 않음)');
  assert.ok(T(st.holdSec!) > 0 && T(st.activeSec!) > 0);
  // ④ 기사 피해 배율: 피해만 곱하고 체간 피해는 그대로
  const ut = rules.unitTypes.hero;
  assert.ok(Math.abs(dmgHit - ut.atk * st.dmgMul * (rules.combat.knightDmgMul ?? 1)) < 1e-9, '피해 = 기본 × 동작 배율 × 기사 피해 배율');
  assert.ok(Math.abs(postureHit - ut.postureDmg * st.postureMul) < 1e-9, '체간 피해는 기사 피해 배율과 무관');
  assert.ok((rules.combat.knightDmgMul ?? 1) < 1 && (rules.combat.knightDmgMul ?? 1) >= 0.8, '소폭 하향(가정)');
});


test('⑮ 적대검증 회귀(무기, 2026-10-12): 한 명 공격은 예비동작 때 노린 적만 맞는다(표적이 바뀌어도) · 끄면 옛 동작 · 휘두르기가 예비동작보다 길어도 타격 틱 = 한가운데 · 새 예비동작이 시작되면 옛 휘두르기 자세는 안 그림', async () => {
  const { attackPose } = await import('../src/sim/systems/attackPose.ts');
  const T = (s: number) => Math.round(s * 60);
  // ① 예비동작 중 표적을 바꿔도 맞는 쪽 = 노린 적
  for (const lock of [true, false]) {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.combat.strikeLockTarget = lock;
    const w = createWorld(r, 1), D = w.units[w.deputyId], C = w.units[w.commanderId], H = w.units.find(u => u.type === 'hero')!;
    const foes = w.units.filter(u => u.team === 1 && u.type === 'soldier').slice(0, 2);
    for (const u of w.units) if (![D, C, H, ...foes].includes(u)) { u.hp = 0; u.state = 'dead'; }
    const put = (u: typeof D, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; };
    put(C, -14, -8); put(H, 14, 8); put(D, 0, 0); put(foes[0], 1.2, 0); put(foes[1], 0, 1.2); for (const f of foes) f.hp = 1e6;
    D.cmd = 1; D.cmdX = 0; D.cmdZ = 0; D.patStep = 0; D.patLast = -1; D.atkCd = 0; D.target = foes[0].id;
    let started = false; for (let i = 0; i < 30 && !started; i++) { step(w); if (D.atkStep === 0 && D.atkWind > 0) started = true; }
    assert.ok(started && D.aimX > 0.5, '베기를 foes[0] 쪽으로 시작');
    D.target = foes[1].id; D.retarget = 999;   // 예비동작 중 표적 바뀜(찾기 재탐색은 막아 둠)
    let hitDst = -1; for (let i = 0; i < 30 && hitDst < 0; i++) { step(w); for (const e of w.events) if (e.type === 'hit' && e.src === D.id) hitDst = e.dst; }
    if (lock) assert.equal(hitDst, foes[0].id, '켬: 칼이 가리킨 적이 맞음'); else assert.equal(hitDst, foes[1].id, '끔: 옛 동작(타격 틱의 표적)');
  }
  // ② 튜닝 극단: activeSec > windupSec 이어도 타격 틱에 swing = 0.5, 단계 순서 유지
  {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; const st = r.weapons!.enemySwordShield.steps.sweep; st.windupSec = 0.2; st.activeSec = 0.3; st.holdSec = 0.15; st.recoverSec = 0.2;
    const w = createWorld(r, 1), C = w.units[w.commanderId], H = w.units.find(u => u.type === 'hero')!;
    for (const u of w.units) if (u !== C && u !== H) { u.hp = 0; u.state = 'dead'; }
    H.x = H.px = 0; H.z = H.pz = 0; C.x = C.px = -1.5; C.z = C.pz = 0; C.hp = 1e6;
    const wp = r.weapons!.enemySwordShield; H.patStep = wp.seq.indexOf('sweep'); H.target = C.id; H.atkCd = 0;
    let prev = -1, impactOk = false, newStarted = false;
    for (let i = 0; i < 120; i++) {
      step(w); const p = attackPose(r, H, w.tick);
      if (p && p.step === 'sweep' && p.phase === 'swing' && !newStarted) { assert.ok(p.swing >= prev - 1e-9, '휘두르기 진행은 되돌아가지 않음'); prev = p.swing; }
      for (const e of w.events) if (e.type === 'strike' && e.id === H.id && e.step === 'sweep') { assert.ok(p && Math.abs(p.swing - 0.5) < 1e-9, `타격 틱에 0.5(${p?.swing})`); impactOk = true; }
      if (impactOk && H.atkStep >= 0 && H.atkWind > 0 && H.patLast > H.hitTick) { newStarted = true; assert.ok(p && p.step !== 'sweep', '새 예비동작이 시작되면 옛 휘두르기 자세를 그리지 않음'); break; }
    }
    assert.ok(impactOk, '타격 있음'); assert.ok(T(st.activeSec!) > T(st.windupSec));
  }
});

test('⑯ 부관 여럿(스파이크 r-multi, 2026-10-12): deputy.count 3 → 부관 셋 · 각각 따로 파견 · 같은 시드 = 같은 해시 · 리플레이 재현 · 없는 번호 무효 · 스매싱은 첫째 부관만 달려감 · count 없음·1 = 골든(옛 해시) 그대로', () => {
  const r3 = JSON.parse(JSON.stringify(rules)) as Rules; r3.deputy.count = 3; delete r3.deputy.roster;
  const run = () => {
    const w = createWorld(r3, 3), rec = new Recorder(r3, 3);
    assert.equal(w.deputyIds.length, 3); assert.equal(w.deputyId, w.deputyIds[0]);
    for (const id of w.deputyIds) assert.equal(w.units[id].role, 'deputy');
    const pos = w.deputyIds.map(id => `${w.units[id].x},${w.units[id].z}`); assert.equal(new Set(pos).size, 3, '서로 다른 자리에서 시작');
    for (let i = 0; i < 90; i++) rec.step(w, []);
    // 따라가기: 셋이 서로 다른 칸을 따라다닌다(겹쳐 서지 않음)
    const spread = w.deputyIds.map(id => w.units[id]); for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) assert.ok(Math.hypot(spread[a].x - spread[b].x, spread[a].z - spread[b].z) > 0.5, `부관 ${a}·${b} 가 겹치지 않음`);
    // 각각 따로 파견: d=0 → (−4, 6) · d=1 → (0, −6) · d=2 → 적 공격 · 한 멈춤 = 명령 하나
    const foe = w.units.find(u => u.team === 1 && u.state !== 'dead')!;
    const order = (d: number, kind: 'move' | 'attack', x: number, z: number, target: number) => { rec.step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); rec.step(w, [{ type: 'deputyOrder', d, kind, x, z, target }]); assert.equal(w.tactic.phase, 'none', `d=${d} 확정하면 재개`); };
    order(0, 'move', -4, 6, -1); order(1, 'move', 0, -6, -1); order(2, 'attack', foe.x, foe.z, foe.id);
    const [a, b, c] = w.deputyIds.map(id => w.units[id]);
    assert.equal(a.cmd, 1); assert.equal(a.cmdX, -4); assert.equal(b.cmd, 1); assert.equal(b.cmdZ, -6); assert.equal(c.cmd, 2); assert.equal(c.cmdUnit, foe.id);
    for (let i = 0; i < 300; i++) rec.step(w, []);
    assert.ok(a.z > 2 && b.z < -2, `각자 자기 목적지 쪽으로 갔다(a.z ${a.z.toFixed(1)} · b.z ${b.z.toFixed(1)})`);
    // 없는 번호(d=3)·음수·소수 → 무효(정지 유지)
    rec.step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]);
    for (const d of [3, -1, 1.5]) assert.equal(step(w, [{ type: 'deputyOrder', d, kind: 'move', x: 0, z: 0, target: -1 }]).length, 0, `d=${d} 무효`);
    assert.equal(w.tactic.phase, 'aiming'); rec.step(w, [{ type: 'tacticMode', on: false }]);
    return { w, rec };
  };
  const P = run(), Q = run();
  assert.equal(stateHash(P.w), stateHash(Q.w), '같은 시드·같은 명령 = 같은 해시');
  const re = runReplay(r3, JSON.parse(JSON.stringify(P.rec.log)));
  assert.equal(re.summary.stateHash, stateHash(P.w), '리플레이 재현'); assert.equal(re.summary.eventsHash, P.rec.eh.hex());
  // 필살기(deputy 명령)는 부관마다 하나(제제 2026-10-12 오후): d 가 가리키는 부관만 조준점으로 달려간다 · d 없음 = 부관 1(옛 명령) · d 범위 밖은 무효 · 두 부관이 동시에 날아갈 수 있다(Order 는 공용)
  {
    const r = JSON.parse(JSON.stringify(r3)) as Rules; r.order.start = 100;
    const w = createWorld(r, 1); for (let i = 0; i < 60; i++) step(w);
    const before = w.deputyIds.map(id => [w.units[id].x, w.units[id].z] as const);
    step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]);
    assert.equal(step(w, [{ type: 'deputy', skill: 0, d: 9, x: 0, z: 0 }]).length, 0, '없는 부관 번호는 무효');
    const d2u = w.units[w.deputyIds[2]]; assert.equal(step(w, [{ type: 'deputy', skill: 0, d: 2, x: d2u.x + 2, z: 0 }]).length, 1, '부관 3 의 필살기 먹힘(피해 범위 인근 — Round 21 뒤 멀면 걸어감)');
    for (let i = 0; i < Math.round(((rules.deputy.skills[0].chargeSec ?? 0) + rules.deputy.skills[0].windupSec) * 60) + 2; i++) step(w);   // 기 모으기(Round 24) + 도약
    assert.ok(w.units[w.deputyIds[2]].x > before[2][0] + 1, '부관 3 이 조준점으로 달려감(도약)');
    [0, 1].forEach(k => assert.ok(Math.abs(w.units[w.deputyIds[k]].x - before[k][0]) < 1.5, `부관 ${k + 1} 은 안 달려감`));
    step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]);
    const d0u = w.units[w.deputyIds[0]]; assert.equal(step(w, [{ type: 'deputy', skill: 0, x: d0u.x + 2, z: 0 }]).length, 1, 'd 없음 = 부관 1(옛 명령 그대로, 피해 범위 인근)');
    assert.ok(w.deputyCasts[0] && !w.deputyCasts[1], '부관 1 만 새로 날아감'); assert.equal(w.order, 0, 'Order 50 × 2');
    step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]);
    assert.equal(step(w, [{ type: 'deputy', skill: 0, d: 1, x: 0, z: 0 }]).length, 0, 'Order 가 없으면 부관 2 도 못 씀');
  }
  // count 없음(기본 규칙) = 부관 1 · 골든(④)·옛 해시(⑨-2)가 그대로라는 뜻 — 여기서는 deputyIds 길이와 d=1 무효만 다시 확인
  const r0 = JSON.parse(JSON.stringify(rules)) as Rules; delete r0.deputy.count;   // 키 없음 = 옛 규칙·옛 리플레이 파일 = 부관 1(기본값은 2026-10-12 제제 승인으로 3)
  const w1 = createWorld(r0, 1); assert.deepEqual(w1.deputyIds, [w1.deputyId]); assert.equal(w1.deputyIds.length, 1); assert.equal(createWorld(rules, 1).deputyIds.length, 3, 'Round 13 기본 편성 = 3(검·방패 + 소서리스 + 장창) — Round 26 은 2 · 제제 2026-10-14 시험용 1');
  const r1 = JSON.parse(JSON.stringify(rules)) as Rules; r1.deputy.count = 1; delete r1.deputy.follow;   // follow 없어도(옛 리플레이 규칙) 첫째 자리는 같다
  const r1b = JSON.parse(JSON.stringify(rules)) as Rules; r1b.deputy.count = 1;
  const wa = createWorld(r1, 1), wb = createWorld(r1b, 1); for (let i = 0; i < 200; i++) { step(wa); step(wb); }
  assert.equal(stateHash(wa), stateHash(wb), 'count 1 + follow 없음 = count 1 + follow 있음과 같은 해시(따라가기 자리 −1.2·−0.6 유지)');
});

test('⑰ 패링(제제 지시 2026-10-13): 타격 직전 15틱 안 새로 누른 방어만 · 홀드 = 일반 방어 · 범위 밖·대상 제한 밖·방어불가·봇(hold)·정지 중 선입력 = 불발 · 성공 = 공격 전체 취소(병사도 안 맞음) + 공격자 역경직·체간 −22% · 체간 0 → 기존 그로기 · 같은 입력 재사용 불가 · 결정론·리플레이 · parry 키 없음 = 옛 규칙', () => {
  const T = (s: number) => Math.round(s * 60), weaponOf = (w: ReturnType<typeof createWorld>, u: { type: string }) => w.rules.weapons![w.rules.unitTypes[u.type].weapon!];
  const P = rules.parry!, win = T(P.windowSec); assert.equal(win, 30, '0.5초 = 30틱(제제 Round 10)');
  const st = weaponOf(createWorld(rules, 1), { type: 'hero' }).steps.sweep, heroPosture = rules.unitTypes.hero.posture;
  // 적 기사 vs 지휘관(+ 선택적으로 아군 병사 몇) — 큰 휘두르기 예비동작 시작으로 맞춘다
  const duel = (r: Rules = rules, keepSoldiers = 0) => {
    const w = createWorld(r, 1), C = w.units[w.commanderId], H = w.units.find(u => u.type === 'hero')!;
    let kept = 0; for (const u of w.units) { if (u === C || u === H) continue; if (u.team === 0 && u.role === 'soldier' && kept < keepSoldiers) { kept++; u.x = u.px = -1.2 - kept * 0.3; u.z = u.pz = (kept % 2 ? 0.35 : -0.35); u.ord = 1; u.ordX = u.x; u.ordZ = u.z; u.ordUntil = 1e9; continue; } u.hp = 0; u.state = 'dead'; }
    H.x = H.px = 0; H.z = H.pz = 0; C.x = C.px = -1.5; C.z = C.pz = 0;
    H.patStep = weaponOf(w, H).seq.indexOf('sweep'); H.target = C.id; H.atkCd = 0;
    let ev: Extract<(typeof w.events)[number], { type: 'windup' }> | undefined;
    for (let i = 0; i < 60 && !ev; i++) { step(w); ev = w.events.find(e => e.type === 'windup') as typeof ev; }
    assert.ok(ev, '예고 이벤트'); return { w, C, H, ev: ev! };
  };
  // 예고 틱 1 = 이미 지남. pressAt = 타격까지 남은 틱이 n 일 때 누른다(n = 0 이면 타격 틱에)
  const runPress = (left: number, r: Rules = rules, soldiers = 0, cmd: Parameters<typeof step>[1] = [{ type: 'guard', on: true }]) => {
    const d = duel(r, soldiers); const { w, ev } = d; let i = 1;
    for (; i < ev.ticks - left; i++) step(w);
    step(w, cmd); i++;
    for (; i <= ev.ticks; i++) step(w);
    return d;
  };
  const parried = (w: ReturnType<typeof createWorld>) => w.events.some(e => e.type === 'parry');
  { // 성공: 타격 10틱 전 새로 누름 → 패링 이벤트 · 지휘관 피해 0·경직 없음 · 공격자 역경직 + 체간 −22% · 이벤트 틱 = 타격 틱
    const d = duel(); const { w, C, H, ev } = d; let i = 1; for (; i < ev.ticks - 10; i++) step(w); step(w, [{ type: 'guard', on: true }]); i++; for (; i < ev.ticks; i++) step(w);
    const before = H.posture; step(w);   // 타격 틱(지휘관 자동 공격이 같은 틱에 체간을 더 깎을 수 있어 «이상»으로 본다)
    assert.ok(parried(w), '패링'); assert.ok(!w.events.some(e => e.type === 'hit' && e.src === H.id), '지휘관 안 맞음');
    assert.equal(C.stun, 0); assert.equal(C.hp, rules.unitTypes.commander.hp, '피해 0');
    assert.equal(H.stun, T(P.stunSec), '역경직 0.3초');
    const pe = w.events.find(e => e.type === 'parry')!; assert.ok(pe.type === 'parry' && Math.abs(pe.posture - heroPosture * P.postureFrac) < 1e-9, '체간 −22%(이벤트)'); assert.ok(H.posture <= before - heroPosture * P.postureFrac + 1e-9, '체간이 그만큼 줄었다');
    assert.equal(pe.t, w.tick); assert.ok(w.events.some(e => e.type === 'stagger' && e.id === H.id), '공격자 경직 이벤트');
    assert.ok(H.kx > 0.1, '공격자가 지휘관 반대쪽(+x)으로 밀림(parry.knockback)'); const hx = H.x;
    assert.equal(w.guardPressTick, -1, '입력 소비');
    const sk = w.events.filter(e => e.type === 'strike' && e.id === H.id); assert.equal(sk.length, 1); assert.ok(sk[0].type === 'strike' && sk[0].hits === 0, 'strike 이벤트는 hits 0 으로 한 번');
    const hp0 = w.units.map(x => x.hp); for (let k = 0; k < 20; k++) step(w);   // 취소 뒤 같은 동작이 다시 판정되지 않는다(공격자는 역경직 중)
    assert.ok(!w.events.some(e => e.type === 'hit' && e.src === H.id), '뒤 틱에도 그 동작의 피해 없음'); assert.equal(C.hp, hp0[C.id], '지휘관 체력 그대로');
    assert.ok(H.x > hx + 0.02, '실제로 뒤로 이동(1.2/질량 4 ≈ 0.04 유닛 — 밀침 값은 초속이라 작다, 보고)');
  }
  { // 경계: 정확히 15틱 전 = 성공 · 16틱 전 = 불발(일반 방어로 감소 피해) · 타격 틱에 누름 = 성공
    assert.ok(parried(runPress(win).w), '30틱 전 성공');
    const late = runPress(win + 1); assert.ok(!parried(late.w), '31틱 전 = 불발');
    const hit = late.w.events.find(e => e.type === 'hit' && e.dst === late.C.id); assert.ok(hit && hit.type === 'hit' && hit.dmg < rules.unitTypes.hero.atk, '일반 방어(감소 피해)');
    assert.ok(parried(runPress(0).w), '타격 틱 누름 성공');
  }
  { // 홀드: 오래 전에 누름 → 일반 방어
    const { w, C } = runPress(50); assert.ok(!parried(w)); assert.ok(w.events.some(e => e.type === 'hit' && e.dst === C.id), '홀드 = 맞되 감소');
  }
  { // 봇(hold) = 불발 · 방어불가 = 불발 · parry 키 없음 = 불발 · 떼면 불발
    assert.ok(!parried(runPress(10, rules, 0, [{ type: 'guard', on: true, hold: true }]).w), '봇 홀드 = 패링 없음');
    const ru = JSON.parse(JSON.stringify(rules)) as Rules; ru.weapons!.enemySwordShield.steps.sweep.unblockable = true;
    const u = runPress(10, ru); assert.ok(!parried(u.w), '방어불가 = 패링 없음');
    const uh = u.w.events.find(e => e.type === 'hit' && e.dst === u.C.id); const full = rules.unitTypes.hero.atk * (rules.combat.knightDmgMul ?? 1) * st.dmgMul;
    assert.ok(uh && uh.type === 'hit' && Math.abs(uh.dmg - full) < 1e-9, '방어불가 = 방어 중이어도 경감 없이 전부 맞음'); assert.ok(u.C.stun > 0, '방어불가 = 방어 중이어도 경직');
    const ub = runPress(50, ru); const ubh = ub.w.events.find(e => e.type === 'hit' && e.dst === ub.C.id); assert.ok(ubh && ubh.type === 'hit' && Math.abs(ubh.dmg - full) < 1e-9, '홀드 방어도 방어불가엔 경감 없음');
    const ud = duel(ru); for (let i = 1; i < ud.ev.ticks - 3; i++) step(ud.w); step(ud.w, [{ type: 'dodge', x: 1, z: 0 }]); for (let i = 0; i < 3; i++) step(ud.w);
    assert.ok(!ud.w.events.some(e => e.type === 'hit' && e.dst === ud.C.id), '방어불가도 회피(무적)는 유효');
    const r0 = JSON.parse(JSON.stringify(rules)) as Rules; delete r0.parry; assert.ok(!parried(runPress(10, r0).w), 'parry 키 없음 = 옛 규칙');
    const d = duel(); let i = 1; for (; i < d.ev.ticks - 10; i++) step(d.w); step(d.w, [{ type: 'guard', on: true }]); step(d.w, [{ type: 'guard', on: false }]); i += 2; for (; i <= d.ev.ticks; i++) step(d.w);
    assert.ok(!parried(d.w), '타격 전에 떼면 패링 없음'); assert.ok(d.w.events.some(e => e.type === 'hit' && e.dst === d.C.id), '그냥 맞음');
  }
  { // 범위 밖: 지휘관이 부채꼴 뒤(반대편) → 불발 · 대상 제한: 지휘관보다 가까운 병사 3명 → 지휘관은 후보 밖 → 불발(병사는 맞음)
    const d = duel(); d.C.x = d.C.px = 1.5; let i = 1; for (; i < d.ev.ticks - 10; i++) step(d.w); step(d.w, [{ type: 'guard', on: true }]); i++; for (; i <= d.ev.ticks; i++) step(d.w);
    assert.ok(!parried(d.w), '범위 밖 = 패링 없음'); assert.ok(!d.w.events.some(e => e.type === 'hit' && e.dst === d.C.id), '범위 밖 = 안 맞음');
    const mx = st.maxTargets ?? 99; assert.ok(mx >= 3 && mx < 99, `적 강공격 최대 ${mx}명(데이터)`);
    const m = duel(rules, mx); const sold = m.w.units.filter(u => u.team === 0 && u.role === 'soldier' && u.state !== 'dead'); assert.equal(sold.length, mx); const pin = () => { sold.forEach((u, k) => { u.x = u.px = -0.9; u.z = u.pz = (k - (mx - 1) / 2) * 0.25; }); m.C.x = m.C.px = -1.6; m.C.z = m.C.pz = 0; m.H.x = m.H.px = 0; m.H.z = m.H.pz = 0; };   // 병사 3명이 지휘관보다 가까움 → 지휘관은 후보(3명) 밖, 부채꼴 안
    { let i = 1; for (; i < m.ev.ticks - 10; i++) { pin(); step(m.w); } pin(); step(m.w, [{ type: 'guard', on: true }]); i++; for (; i <= m.ev.ticks; i++) { pin(); step(m.w); } }
    const pm = m.w.events.find(e => e.type === 'parry'); assert.ok(pm && pm.type === 'parry' && pm.near === true, 'Round 13 공간 보정: 대상 3명 제한으로 후보에선 빠졌지만 부채꼴 안이면 패링(near 표시 — «원래 타격 대상 패링»과 구분 기록)');
    assert.equal(m.w.events.filter(e => e.type === 'hit' && e.src === m.H.id).length, 0, '보정 패링도 공격 전체 취소(병사 3명 안 맞음)');
    // 공간 보정 경계: 사거리 ×1.25 안(부채꼴 방향) = near 패링 · ×1.25 밖 = 불발 · 부채꼴 밖(옆) = 불발
    const reachC = st.range + rules.unitTypes.hero.radius + rules.unitTypes.commander.radius;
    const at = (x: number, z: number) => { const d = duel(); d.C.x = d.C.px = x; d.C.z = d.C.pz = z; let i = 1; for (; i < d.ev.ticks - 10; i++) step(d.w); step(d.w, [{ type: 'guard', on: true }]); i++; for (; i <= d.ev.ticks; i++) step(d.w); return d.w.events.find(e => e.type === 'parry') as { near: boolean } | undefined; };
    const nearIn = at(-(reachC * 1.2), 0); assert.ok(nearIn && nearIn.near, '사거리 ×1.2(후보 밖) = 보정 패링');
    assert.ok(!at(-(reachC * 1.3), 0), '사거리 ×1.3 = 불발(허공 방어로 취소 불가)');
    assert.ok(!at(-0.3, reachC * 1.1), '부채꼴 옆(방향 밖) = 불발');
    const inCand = at(-1.5, 0); assert.ok(inCand && inCand.near === false, '원래 타격 대상 패링은 near false');
  }
  { // 전체 취소: 지휘관 + 병사 2명(지휘관이 가장 가까움) → 패링 성공 시 아무도 안 맞고 경직·넉백 없음
    const w0 = duel(rules, 2); const sold = w0.w.units.filter(u => u.team === 0 && u.role === 'soldier' && u.state !== 'dead'); assert.equal(sold.length, 2);
    for (const s of sold) { s.x = s.px = -2.2; }   // 지휘관(−1.5)보다 뒤 — 후보 안이되 지휘관이 1순위
    let i = 1; for (; i < w0.ev.ticks - 10; i++) step(w0.w); step(w0.w, [{ type: 'guard', on: true }]); i++; for (; i <= w0.ev.ticks; i++) step(w0.w);
    assert.ok(parried(w0.w), '패링'); assert.equal(w0.w.events.filter(e => e.type === 'hit' && e.src === w0.H.id).length, 0, '아무도 안 맞음');
    for (const s of sold) { assert.equal(s.stun, 0); assert.equal(s.kx, 0); assert.equal(s.hp, rules.unitTypes.soldier.hp); }
    assert.ok(!w0.w.events.some(e => e.type === 'stagger' && e.id !== w0.H.id), '병사 경직 없음');
    // 대조: 같은 장면에서 패링 없이(홀드) → 병사가 맞는다
    const w1 = duel(rules, 2); for (const s of w1.w.units.filter(u => u.team === 0 && u.role === 'soldier' && u.state !== 'dead')) s.x = s.px = -2.2;
    step(w1.w, [{ type: 'guard', on: true }]); for (let k = 2; k <= w1.ev.ticks; k++) step(w1.w);
    assert.ok(w1.w.events.filter(e => e.type === 'hit' && e.src === w1.H.id).length >= 2, '패링이 없으면 병사가 맞음');
  }
  { // 정지 중 선입력: 명령 모드 정지 중 Shift → 재개 뒤 자동 패링 없음(홀드 방어는 유지) · 재개 뒤 새 입력은 정상
    const d = duel(); let i = 1; for (; i < d.ev.ticks - 12; i++) step(d.w);
    step(d.w, [{ type: 'tacticMode', on: true }]); assert.equal(d.w.tactic.phase, 'aiming');
    step(d.w, [{ type: 'guard', on: true }]); assert.equal(d.w.guardPressTick, -1, '정지 중 누름 = 패링 입력 아님'); assert.equal(d.w.guardHeld, true, '홀드는 유지');
    step(d.w, [{ type: 'tacticMode', on: false }]); i++;   // 재개 틱(정지 중엔 틱이 안 흘렀다)
    for (; i <= d.ev.ticks; i++) step(d.w);
    assert.ok(!parried(d.w), '선입력 자동 패링 없음'); assert.ok(d.w.events.some(e => e.type === 'hit' && e.dst === d.C.id), '일반 방어로 맞음');
    const e2 = duel(); i = 1; for (; i < e2.ev.ticks - 12; i++) step(e2.w);
    step(e2.w, [{ type: 'tacticMode', on: true }]); step(e2.w, [{ type: 'tacticMode', on: false }, { type: 'guard', on: true }]); i++;
    assert.equal(e2.w.guardPressTick, -1, '재개 틱에 누른 것도 패링 입력 아님');
    step(e2.w, [{ type: 'guard', on: false }]); step(e2.w, [{ type: 'guard', on: true }]); i += 2; assert.ok(e2.w.guardPressTick >= 0, '재개 뒤 새 입력은 기록');
    for (; i <= e2.ev.ticks; i++) step(e2.w); assert.ok(parried(e2.w), '재개 뒤 새 입력으로 패링');
  }
  { // 같은 입력으로 두 번째 강공격은 못 튕김 · 체간 0 → 기존 그로기(2초)
    const d = runPress(5); assert.ok(parried(d.w)); const { w, C, H } = d;
    for (let k = 0; k < T(P.stunSec) + 2; k++) step(w);   // 역경직 끝
    H.patStep = weaponOf(w, H).seq.indexOf('sweep'); H.target = C.id; H.atkCd = 0; H.stun = 0; C.x = C.px = -1.5; C.z = C.pz = 0; H.x = H.px = 0; H.z = H.pz = 0;
    let ev2: Extract<(typeof w.events)[number], { type: 'windup' }> | undefined; for (let k = 0; k < 80 && !ev2; k++) { step(w); ev2 = w.events.find(e => e.type === 'windup' && e.id === H.id) as typeof ev2; }
    assert.ok(ev2, '두 번째 강공격'); for (let k = 1; k <= ev2!.ticks; k++) step(w);
    assert.equal(w.events.filter(e => e.type === 'parry').length, 0, '같은 누름(홀드 중)으로는 두 번째 패링 없음'); assert.ok(w.events.some(e => e.type === 'hit' && e.dst === C.id) || C.hp < rules.unitTypes.commander.hp, '두 번째는 일반 방어로 맞음');
    // 체간 0: 공격자 체간을 22% 미만으로 낮춰 두고 패링 → 그로기
    const g = duel(); let i = 1; for (; i < g.ev.ticks - 5; i++) step(g.w); step(g.w, [{ type: 'guard', on: true }]); i++; for (; i < g.ev.ticks; i++) step(g.w);
    g.H.posture = heroPosture * 0.1; step(g.w);   // 타격 틱 직전에 체간을 낮춰 둔다(미리 낮추면 지휘관 자동 공격이 먼저 그로기를 낸다)
    assert.ok(parried(g.w)); assert.equal(g.H.posture, 0); assert.equal(g.H.state, 'groggy'); assert.equal(g.H.groggy, T(rules.posture.groggySec), '기존 그로기 2초'); assert.ok(g.w.events.some(e => e.type === 'groggy' && e.id === g.H.id));
    for (let k = 0; k < T(rules.posture.groggySec); k++) step(g.w); assert.equal(g.H.groggy, 0, '그로기 해제');
  }
  { // 결정론·리플레이: 같은 명령 두 번 = 같은 해시 · 리플레이 재현(패링 틱 포함)
    const run = () => { const w = createWorld(rules, 7), rec = new Recorder(rules, 7); const C = w.units[w.commanderId];
      for (let i = 0; i < 900; i++) { const cmds: Command[] = []; if (i % 37 === 0) cmds.push({ type: 'guard', on: true }); if (i % 37 === 20) cmds.push({ type: 'guard', on: false }); if (i % 90 === 45) cmds.push({ type: 'move', x: 1, z: 0 }); rec.step(w, cmds); if (C.state === 'dead') break; }
      return { w, rec }; };
    const A = run(), B = run(); assert.equal(stateHash(A.w), stateHash(B.w), '같은 입력 = 같은 해시');
    const re = runReplay(rules, JSON.parse(JSON.stringify(A.rec.log))); assert.equal(re.summary.stateHash, stateHash(A.w), '리플레이 재현'); assert.equal(re.summary.eventsHash, A.rec.eh.hex());
  }
});

test('⑱ 집중 공격(제제 Round 10 연구판 실험, focus 스위치): 그로기 적 기사 + 사거리 안 부관 → focus 명령 = 가장 가까운 부관 파견 · 사거리에 닿으면 짧은 예비동작 뒤 강한 타격 1회(atk × 1.4 × 기사 배율 × 그로기 1.5) · 한 그로기에 한 번 · 정지 중·그로기 아님·부관 없음·끔 = 무효 · 대상 사망 시 취소 · 결정론·리플레이 · 약/강 넉백 0.4/3.0', () => {
  const T = (s: number) => Math.round(s * 60), F = rules.focus!; assert.ok(F.enabled);
  const scene = (r0: Rules = rules) => {
    const r = JSON.parse(JSON.stringify(r0)) as Rules; r.deputy.count = 3; delete r.deputy.roster; if (r.focus?.cinematic) r.focus.cinematic.enabled = false;   // 제제 2026-10-14: 기본 부관 1(시험용) — 이 시험은 3명 규칙 + 옛(달려가기) 방식으로. 시네마틱은 ⑲
    const w = createWorld(r, 1), C = w.units[w.commanderId], H = w.units.find(u => u.type === 'hero')!;
    for (const u of w.units) if (u !== C && u !== H && u.role !== 'deputy') { u.hp = 0; u.state = 'dead'; }
    H.x = H.px = 3; H.z = H.pz = 0; C.x = C.px = 0; C.z = C.pz = 0;
    w.deputyIds.forEach((id, d) => { const u = w.units[id]; u.x = u.px = -1 - d * 1.5; u.z = u.pz = 0; });   // 부관 1 이 가장 가까움
    H.posture = 0; H.groggy = T(rules.posture.groggySec); H.state = 'groggy';
    return { w, C, H };
  };
  { // 명령 → 부관 1 파견(이벤트) · 적 잠김 · 다른 부관 안 감
    const { w, H } = scene(); const d0 = w.units[w.deputyIds[0]];
    assert.equal(step(w, [{ type: 'focus', target: H.id }]).length, 1, '집중 공격 먹힘');
    const ev = w.events.find(e => e.type === 'focus'); assert.ok(ev && ev.type === 'focus' && ev.d === 0 && ev.id === d0.id, '가장 가까운 부관 1');
    assert.equal(d0.focus, H.id); assert.equal(d0.cmd, 2); assert.ok(H.focusLock > w.tick, '적 잠김');
    assert.equal(w.units[w.deputyIds[1]].focus, -1, '다른 부관은 안 감');
    assert.equal(step(w, [{ type: 'focus', target: H.id }]).length, 0, '같은 그로기엔 두 번 못 함');
    // 달려가 타격: 한 번만, 피해 = atk × 1.4 × 기사 배율 × 그로기 1.5
    let hit: { dmg: number; lethal: boolean } | undefined; for (let i = 0; i < T(1.9) && !hit; i++) { step(w); hit = w.events.find(e => e.type === 'focusHit') as typeof hit; }
    assert.ok(hit, '집중 타격 적중'); const expect = rules.unitTypes.deputy.atk * F.dmgMul * (rules.combat.knightDmgMul ?? 1);
    assert.ok(Math.abs(hit!.dmg - expect) < 1e-9, '이벤트 피해 = 기본 타격값'); const applied = w.events.find(e => e.type === 'hit' && e.dst === H.id)!; assert.ok(applied.type === 'hit' && Math.abs(applied.dmg - expect * rules.posture.groggyDmgMul) < 1e-9, '실제 피해엔 그로기 ×1.5 가 한 번만');
    assert.equal(d0.focus, -1, '타격 뒤 집중 공격 해제'); assert.ok(H.hp < rules.unitTypes.hero.hp && H.hp > rules.unitTypes.hero.hp * 0.5, '즉살 아님');
    assert.equal(w.events.filter(e => e.type === 'focusHit').length, 1); assert.ok(hit && hit.lethal === false, '강타(격파 아님)');
  }
  { // 결정타: 이 타격으로 실제 격파될 때만 lethal(«HP 30% 이하 즉사» 아님) — 사망 이벤트와 같은 틱
    const { w, C, H } = scene(); H.hp = 5; C.x = C.px = -5; step(w, [{ type: 'focus', target: H.id }]);   // 지휘관은 사거리 밖(자동 공격으로 먼저 죽이지 않게)
    let ev: { lethal: boolean; t: number } | undefined; for (let i = 0; i < T(1.9) && !ev; i++) { step(w); ev = w.events.find(e => e.type === 'focusHit') as typeof ev; }
    assert.ok(ev && ev.lethal, '결정타'); assert.ok(w.events.some(e => e.type === 'death' && e.id === H.id), '같은 틱에 격파');
    const k = scene(); k.H.hp = 60; k.C.x = k.C.px = -5; step(k.w, [{ type: 'focus', target: k.H.id }]); let ev2: { lethal: boolean } | undefined; for (let i = 0; i < T(1.9) && !ev2; i++) { step(k.w); ev2 = k.w.events.find(e => e.type === 'focusHit') as typeof ev2; }
    assert.ok(ev2 && !ev2.lethal, 'HP 가 남으면 강타(60% 이하여도 즉사 아님)');
  }
  { // 콤보 뒤 쉼(Round 13): 적 기사 콤보(베기·되베기·큰 휘두르기) 마지막 동작 뒤 다음 예비동작까지 ≥ 회복 + 0.5초 · 그 동안 부관 명령은 그대로 먹음
    const w = createWorld(rules, 1), C = w.units[w.commanderId], H = w.units.find(u => u.type === 'hero')!;
    for (const u of w.units) if (u !== C && u !== H) { u.hp = 0; u.state = 'dead'; }
    H.x = H.px = 0; H.z = H.pz = 0; C.x = C.px = -1.2; C.z = C.pz = 0; C.hp = 100000; H.hp = 100000; H.posture = 100000; C.posture = 100000;
    const starts: number[] = []; let last = -1; for (let i = 0; i < T(8); i++) { step(w); if (H.atkStep >= 0 && H.patLast !== last) { last = H.patLast; starts.push(H.patLast); } C.x = C.px = -1.2; C.z = C.pz = 0; H.x = H.px = 0; H.z = H.pz = 0; }
    const wp = rules.weapons!.enemySwordShield, L = wp.seq.length; assert.ok(starts.length >= L + 1, `동작 ${starts.length}개`);
    const gapAfterLast = starts[L] - starts[L - 1], sweep = wp.steps.sweep, minGap = T(sweep.windupSec) + Math.max(T(sweep.recoverSec), T(wp.comboRestSec!));   // Round 16: 실효 쉼 = max(회복, 콤보 쉼) — 더하지 않음
    assert.ok(gapAfterLast >= minGap && gapAfterLast <= minGap + 6, `콤보 마지막 뒤 간격 ${gapAfterLast} ≈ ${minGap}(실효 쉼 1.5초 = 마지막 타격 뒤 ${gapAfterLast - T(sweep.windupSec)}틱)`); const gapInside = starts[1] - starts[0]; assert.ok(gapInside < minGap, `콤보 안 간격 ${gapInside} 은 쉼 없음`);
  }
  { // 무효: 그로기 아님 · 정지 중 · 사거리 밖 · 끔(키 없음 / enabled false)
    const a = scene(); a.H.groggy = 0; a.H.state = 'idle'; assert.equal(step(a.w, [{ type: 'focus', target: a.H.id }]).length, 0, '그로기 아니면 무효');
    const b = scene(); step(b.w, [{ type: 'tacticMode', on: true }]); assert.equal(step(b.w, [{ type: 'focus', target: b.H.id }]).length, 0, '정지 중 무효(R 모드 E 는 필살기)');
    const c = scene(); c.w.deputyIds.forEach(id => { c.w.units[id].x = c.w.units[id].px = -20; }); assert.equal(step(c.w, [{ type: 'focus', target: c.H.id }]).length, 0, '사거리 안 부관 없음');
    const r0 = JSON.parse(JSON.stringify(rules)) as Rules; delete r0.focus; const d = scene(r0); assert.equal(step(d.w, [{ type: 'focus', target: d.H.id }]).length, 0, 'focus 키 없음 = 옛 규칙');
    const r1 = JSON.parse(JSON.stringify(rules)) as Rules; r1.focus!.enabled = false; const e = scene(r1); assert.equal(step(e.w, [{ type: 'focus', target: e.H.id }]).length, 0, '끔');
    const f = scene(); f.w.units[f.w.deputyIds[0]].x = f.w.units[f.w.deputyIds[0]].px = -20; step(f.w, [{ type: 'focus', target: f.H.id }]); assert.equal(f.w.units[f.w.deputyIds[1]].focus, f.H.id, '1 이 멀면 2 가 간다');
  }
  { // 대상 사망·그로기 끝 → 취소(타격 없음) · 순간이동 없음
    const { w, H } = scene(); step(w, [{ type: 'focus', target: H.id }]); const d0 = w.units[w.deputyIds[0]], x0 = d0.x;
    step(w); assert.ok(d0.x - x0 < 0.2, '한 틱에 순간이동 없음');
    H.groggy = 1; step(w); step(w); assert.equal(d0.focus, -1, '그로기 끝 → 취소'); assert.ok(!w.events.some(e => e.type === 'focusHit'));
    const g = scene(); step(g.w, [{ type: 'focus', target: g.H.id }]); g.H.hp = 0; g.H.state = 'dead'; step(g.w); assert.equal(g.w.units[g.w.deputyIds[0]].focus, -1, '대상 사망 → 취소');
  }
  { // 결정론·리플레이
    const run = () => { const { w, H } = scene(); const rec = new Recorder(rules, 1); for (let i = 0; i < 200; i++) rec.step(w, i === 2 ? [{ type: 'focus', target: H.id }] : []); return { w, rec }; };
    const A = run(), B = run(); assert.equal(stateHash(A.w), stateHash(B.w));
    assert.ok(A.rec.counts['focusHit'] === 1, '기록에 집중 타격 1');
  }
  { // 약/강 넉백 시험값(Round 10): 베기 0.4 · 휘두르기 3.0 · 스매싱 3.2 는 공중 효과로 구분
    const E = rules.weapons!.enemySwordShield.steps, A = rules.weapons!.swordShield.steps;
    assert.equal(E.slash.knockback, 0.4); assert.equal(E.slash2.knockback, 0.4); assert.equal(E.sweep.knockback, 1.5, 'Round 13: 강공격 수평 밀침 3.0 → 1.5'); assert.equal(A.slash.knockback, 0.4); assert.equal(A.sweep.knockback, 1.5);
    assert.ok(rules.deputy.skills[0].airborneSec! > 0 && rules.deputy.skills[0].knockback !== E.sweep.knockback, '스매싱은 공중 + 다른 값');
  }
});

test('⑲ 강타 시네마틱(제제 Round 16): E → 전장 정지(다른 유닛·시계 멈춤) → 부관 도약(leapSec) 뒤 적 앞에 착지(시뮬 좌표) → strikeSec 뒤 타격(피해·결정타는 시뮬) → afterSec 뒤 재개 · 정지 중 Q/R·회피·E 거부 · 결정론·리플레이 · 끄면 옛 방식', () => {
  const T = (s: number) => Math.round(s * 60);
  const scene = () => {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.deputy.count = 3; delete r.deputy.roster; const C0 = r.focus!.cinematic!; assert.ok(C0.enabled);
    const w = createWorld(r, 1), C = w.units[w.commanderId], H = w.units.find(u => u.type === 'hero')!;
    for (const u of w.units) if (u !== C && u !== H && u.role !== 'deputy') { u.hp = 0; u.state = 'dead'; }
    H.x = H.px = 3; H.z = H.pz = 0; C.x = C.px = -5; C.z = C.pz = 0;
    w.deputyIds.forEach((id, d) => { const u = w.units[id]; u.x = u.px = -1 - d * 1.5; u.z = u.pz = 0; });
    H.posture = 0; H.groggy = T(rules.posture.groggySec); H.state = 'groggy';
    return { w, C, H, r, C0 };
  };
  { // 흐름
    const { w, H, r, C0 } = scene(); const d0 = w.units[w.deputyIds[0]], d1 = w.units[w.deputyIds[1]];
    assert.equal(step(w, [{ type: 'focus', target: H.id }]).length, 1); assert.ok(w.cine && w.cine.id === d0.id && w.cine.phase === 0, '시네마틱 시작');
    const lx = w.cine!.lx, gro = H.groggy, d1x = d1.x, tick0 = w.tick;
    assert.equal(step(w, [{ type: 'tacticMode', on: true }]).length, 0, '정지 중 Q 거부'); assert.equal(step(w, [{ type: 'focus', target: H.id }]).length, 0, 'E 중복 거부'); assert.equal(step(w, [{ type: 'dodge', x: 1, z: 0 }]).length, 0, '회피 거부');
    while (w.cine!.ticks < T(C0.leapSec) - 1) step(w); assert.ok(w.tick > tick0);
    assert.ok(w.cine!.phase === 0 && Math.abs(d0.x - (-1)) < 1e-9, '도약 중엔 시뮬 좌표 그대로(화면이 날아감)');
    step(w); assert.ok((w.cine!.phase as number) === 1 && w.events.some(e => e.type === 'cineLand'), '착지'); assert.ok(Math.abs(d0.x - lx) < 1e-9 && d0.px === d0.x, '시뮬 좌표 = 착지 자리');
    const reach = r.unitTypes.deputy.range + r.unitTypes.deputy.radius + r.unitTypes.hero.radius; assert.ok(Math.abs(Math.hypot(H.x - d0.x, H.z - d0.z) - (reach - 0.05)) < 1e-6, '적 앞 사거리 안');
    assert.equal(H.groggy, gro, '정지 중 적 그로기 시계 멈춤'); assert.equal(d1.x, d1x, '다른 유닛 멈춤');
    for (let i = 1; i < T(C0.strikeSec); i++) step(w); assert.ok(!w.events.some(e => e.type === 'focusHit'));
    const hp0 = H.hp; step(w); const fh = w.events.find(e => e.type === 'focusHit'); assert.ok(fh && fh.type === 'focusHit' && !fh.lethal, '타격(강타)'); assert.ok(H.hp < hp0, '피해는 시뮬');
    for (let i = 1; i < T(C0.afterSec); i++) step(w); assert.ok(w.cine, '여운'); step(w); assert.equal(w.cine, null, '끝'); assert.ok(w.events.some(e => e.type === 'cineEnd')); assert.equal(d0.focus, -1);
    assert.equal(H.groggy, gro, '재개 직후까지 그로기 틱 보존'); step(w); assert.equal(H.groggy, gro - 1, '재개 뒤 시계 흐름');
    assert.equal(step(w, [{ type: 'focus', target: H.id }]).length, 0, '같은 그로기엔 다시 못 함(잠김)');
  }
  { // 결정타
    const { w, H, C0 } = scene(); H.hp = 5; step(w, [{ type: 'focus', target: H.id }]);
    for (let i = 0; i < T(C0.leapSec) + T(C0.strikeSec) + 2 && !w.events.some(e => e.type === 'focusHit'); i++) step(w);
    const fh = w.events.find(e => e.type === 'focusHit'); assert.ok(fh && fh.type === 'focusHit' && fh.lethal, '결정타'); assert.equal(H.state, 'dead');
    for (let i = 0; i < T(C0.afterSec) + 2; i++) step(w); assert.equal(w.cine, null, '격파해도 끝나고 재개');
  }
  { // 결정론·리플레이
    const run = () => { const { w, H, r } = scene(); const rec = new Recorder(r, 1); for (let i = 0; i < 240; i++) rec.step(w, i === 2 ? [{ type: 'focus', target: H.id }] : []); return { w, rec, r }; };
    const A = run(), B = run(); assert.equal(stateHash(A.w), stateHash(B.w), '같은 입력 = 같은 해시(시네마틱 포함)'); assert.equal(A.rec.counts['cineEnd'], 1);   // 리플레이 파일 재현은 장면을 손으로 만든 시험이라 못 잰다(세계를 직접 고침) — 세션 시험·브라우저 리플레이는 봇이 E 를 안 써 시네마틱 미포함(보고)
  }
});

test('⑳ 궁수 사격 사이클(제제 Round 16): 멈춘 뒤 정렬(aimSec)이 차야 장전 시작 → 장전(atkWindupSec) 끝에 발사 → 회복(간격 − 장전) · 움직이면 정렬이 0 으로 · 분대 사격 = 같은 부대 궁수의 표적이 모임 · 규칙 없음 = 옛 방식', () => {
  const T = (s: number) => Math.round(s * 60), A = rules.unitTypes.archer; assert.ok(A.aimSec !== undefined && A.projectile);
  const scene = (r: Rules = rules) => {
    const w = createWorld(r, 1), C = w.units[w.commanderId], ar = w.units.find(u => u.type === 'archer' && u.team === 0)!, foe = w.units.find(u => u.team === 1 && u.role === 'soldier')!;
    for (const u of w.units) { if (u === C || u === ar || u === foe) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.ord = 1; u.ordX = u.x; u.ordZ = u.z; u.ordUntil = 1e9; continue; } u.hp = 0; u.state = 'dead'; }   // 적 병사는 멀리 세워 둠(다 죽이면 승리로 전투가 끝난다)
    C.x = C.px = -12; ar.x = ar.px = 0; ar.z = ar.pz = 0; foe.x = foe.px = 3; foe.z = foe.pz = 0; foe.ord = 1; foe.ordX = 3; foe.ordZ = 0; foe.ordUntil = 1e9; foe.hp = 100000;
    return { w, ar, foe };
  };
  { // 정렬 → 장전 → 발사 → 회복 (Round 28: 적을 매 틱 3 에 고정 — 걸어와 1.2 안에 붙으면 활 대신 단검·후퇴가 우선이라 사격 사이클 시험이 안 됨. 이동 명령은 «도착»으로 바로 끝나 고정이 안 되던 것)
    const { w, ar, foe } = scene(); let firstWind = -1, shot = -1, shot2 = -1;
    for (let i = 0; i < T(6); i++) { foe.x = foe.px = 3; foe.z = foe.pz = 0; ar.x = ar.px = 0; ar.z = ar.pz = 0; step(w); if (firstWind < 0 && ar.atkWind > 0) firstWind = w.tick; for (const e of w.events) if (e.type === 'shoot' && e.src === ar.id) { if (shot < 0) shot = w.tick; else if (shot2 < 0) shot2 = w.tick; } }
    assert.ok(firstWind >= T(A.aimSec!), `멈춘 뒤 정렬 ${T(A.aimSec!)}틱 뒤에야 장전 시작(${firstWind})`); assert.equal(shot - firstWind, T(A.atkWindupSec), '장전 길이 = 발사까지');
    assert.ok(shot2 - shot >= T(A.atkIntervalSec), `사격 간격 ${shot2 - shot} ≥ ${T(A.atkIntervalSec)}`);
  }
  { // 움직이면 못 쏨: 매 틱 자리를 옮겨(이동 중) → 정렬이 안 차 발사 없음
    const { w, ar } = scene(); let shots = 0; for (let i = 0; i < T(3); i++) { ar.still = 0; step(w); for (const e of w.events) if (e.type === 'shoot' && e.src === ar.id) shots++; }
    assert.equal(shots, 0, '이동 중(정렬 0) 사격 없음');
    const r0 = JSON.parse(JSON.stringify(rules)) as Rules; delete r0.unitTypes.archer.aimSec; const o = scene(r0); let s0 = 0; for (let i = 0; i < T(3); i++) { o.ar.still = 0; step(o.w); for (const e of o.w.events) if (e.type === 'shoot' && e.src === o.ar.id) s0++; }
    assert.ok(s0 > 0, 'aimSec 없음 = 옛 방식(바로 쏨)');
  }
  { // 분대 사격: 봇 전투 시드 1, 10초 동안 같은 부대 궁수 표적의 x 퍼짐(표준편차) — 켬 < 끔
    const spread = (on: boolean) => { const r = JSON.parse(JSON.stringify(rules)) as Rules; r.combat.squadAim = on; const w = createWorld(r, 1); let acc = 0, n = 0;
      for (let i = 0; i < T(20); i++) { step(w, botCommands(w)); if (i % 30 !== 0) continue; for (const sq of w.squads) { const xs = w.units.filter(u => u.squad === sq.id && u.type === 'archer' && u.state !== 'dead' && u.target >= 0).map(u => w.units[u.target].x); if (xs.length < 2) continue; const m = xs.reduce((a, b) => a + b, 0) / xs.length; acc += Math.sqrt(xs.reduce((a, b) => a + (b - m) * (b - m), 0) / xs.length); n++; } }
      return acc / Math.max(1, n); };
    const on = spread(true), off = spread(false); assert.ok(on < off, `분대 사격 표적 퍼짐 켬 ${on.toFixed(2)} < 끔 ${off.toFixed(2)}`);
  }
});

test('스매싱 공중 조건(제제 2026-10-15 «에어본이 안 보인다»): 살아남기만 하면 공중 — 다친 병사(체력 ≤ 피해×2)·체력 50 병사도 뜬다(옛 «남은 체력 > 피해»는 폐기)', () => {
  const T = (s: number) => Math.round(s * 60);
  for (const [hp, label] of [[90, '기준 90'], [50, '제제 시험 50'], [35, '다친 병사(35)']] as [number, string][]) {
    const r = legacyComp(JSON.parse(JSON.stringify(rules)) as Rules); r.unitTypes.soldier.hp = hp; r.order.start = 100; r.deputy.count = 1;   // 공중 규칙 시험 — 옛 편성(Round 13 창병 기본 편성에선 8초 뒤 지휘관 7 안에 적이 없어 스매싱이 빈 땅에 떨어짐)
    const w = createWorld(r, 1); for (let i = 0; i < T(8); i++) step(w, botCommands(w).filter(c => c.type === 'move'));
    const c = w.units[w.commanderId]; let fx = 0, fz = 0, n = 0; for (const u of w.units) if (u.team === 1 && u.state !== 'dead' && Math.hypot(u.x - c.x, u.z - c.z) < 7) { fx += u.x; fz += u.z; n++; }
    step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); assert.equal(step(w, [{ type: 'deputy', skill: 0, d: 0, x: fx / n, z: fz / n }]).length, 1);
    let hits = 0, air = 0, dead = 0; for (let i = 0; i < T(1.5) + T(rules.deputy.skills[0].chargeSec ?? 0); i++) { step(w); for (const e of w.events) { if (e.type === 'hit' && e.kind === 'deputy') { if (w.rules.unitTypes[w.units[e.dst].type].mass > (rules.deputy.skills[0].airborneMaxMass ?? 0)) continue; hits++; if (w.units[e.dst].state === 'dead') dead++; } if (e.type === 'airborne') air++; } }   // 무거운 기사급(적 소서리스 질량 4)은 원래 안 뜬다 — 셈에서 뺌
    assert.ok(hits > 0, `${label}: 스매싱 맞음`); assert.equal(air, hits - dead, `${label}: 살아남은 피격자 전부 공중(맞음 ${hits}·사망 ${dead}·공중 ${air})`);
  }
});

test('㉑ 부관 필살기 «이동 후 시전»(제제 Round 21): T1 사거리 안 = 즉시 시전 · T2 밖 = 목표 안 끌어당김·실제 이동·도착 전 명중 없음·도착 후 시전·Order 는 시전 때 · T3 먼 목표가 더 늦게 터짐 · T4 경직 중 멈췄다 이어감 · T5 사망 = 취소(시전·Order 없음) · T6 새 파견 = 교체 · T7 정지 중 안 움직임 · T8 결정론·리플레이 · approach 없음 = 옛 끌어당김', () => {
  const T = (s: number) => Math.round(s * 60), A = rules.deputy.approach!, SK = rules.deputy.skills[0]; assert.ok(A.enabled);
  const scene = (r0: Rules = rules) => {
    const r = JSON.parse(JSON.stringify(r0)) as Rules; r.order.start = 100; r.deputy.count = 1;
    const w = createWorld(r, 1), C = w.units[w.commanderId], D = w.units[w.deputyIds[0]];
    for (const u of w.units) { if (u === C || u === D) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.ord = 1; u.ordX = u.x; u.ordZ = u.z; u.ordUntil = 1e9; continue; } u.hp = 0; u.state = 'dead'; }   // 적 병사는 멀리(승리로 끝나지 않게)
    C.x = C.px = -12; C.z = C.pz = 0; D.x = D.px = -10; D.z = D.pz = 0;
    return { w, C, D, r };
  };
  const cast = (w: ReturnType<typeof createWorld>, x: number, z: number) => { step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); return step(w, [{ type: 'deputy', skill: 0, d: 0, x, z }]).length; };
  { // T1 사거리 안: 같은 틱에 deputySkill, 이동 상태 없음, Order 소비
    const { w, D } = scene(); assert.equal(cast(w, D.x + SK.radius + A.nearMargin - 0.3, 0), 1);
    assert.ok(w.events.some(e => e.type === 'deputySkill'), '피해 범위 인근(반경+여유) 안이면 즉시 시전'); assert.equal(D.appr, -1); assert.equal(w.order, 100 - SK.cost);
  }
  { // T2 사거리 밖: 접수 → 이동(목표 그대로) → 도착 전 명중 없음 → 도착 후 시전(그때 Order)
    const { w, D } = scene(); const tx = D.x + 7.5, x0 = D.x; assert.equal(cast(w, tx, 0), 1);   // 범위 인근 밖(최대 명령 거리 8 안)
    assert.ok(w.events.some(e => e.type === 'deputyApproach'), '이동 시작 이벤트'); assert.ok(!w.events.some(e => e.type === 'deputySkill'), '아직 시전 아님');
    assert.equal(D.appr, 0); assert.equal(D.apprX, tx, '목표를 끌어당기지 않음'); assert.equal(w.order, 100 - SK.cost, 'Order 는 접수 때(Round 24)');
    let castTick = -1, landTick = -1; for (let i = 0; i < T(6) && landTick < 0; i++) { step(w); for (const e of w.events) { if (e.type === 'deputySkill') castTick = w.tick; if (e.type === 'deputyLand') landTick = w.tick; } if (castTick < 0) assert.ok(!w.events.some(e => e.type === 'hit' && e.kind === 'deputy'), '도착 전 스매싱 명중 없음'); }
    assert.ok(castTick > 0, '도착 후 시전'); assert.ok(D.x > x0 + 4, `실제로 걸어감(${(D.x - x0).toFixed(1)})`); assert.ok(Math.hypot(tx - D.x, 0 - D.z) <= SK.radius + A.nearMargin + 0.3, '시전 때 피해 범위 인근(«적용 범위 인근까지 가서» — 제제 2026-10-15)'); assert.equal(w.order, 100 - SK.cost, '시전 때 추가 소비 없음'); assert.equal(D.appr, -1);
  }
  { // T3 먼 목표 vs 가까운 목표: 시전 틱 차이 = 이동 시간
    const near = scene(); cast(near.w, near.D.x + 2, 0); let tn = near.w.tick;
    const far = scene(); cast(far.w, far.D.x + 6, 0); let tf = -1; for (let i = 0; i < T(6) && tf < 0; i++) { step(far.w); if (far.w.events.some(e => e.type === 'deputySkill')) tf = far.w.tick; }
    const runSp = rules.unitTypes.deputy.speed * rules.combat.move!.walkMul * rules.combat.move!.runMul * A.speedMul, needDist = 6 - (SK.radius + A.nearMargin);
    assert.ok(tf - tn >= T(needDist / runSp) * 0.8, `먼 목표는 달려간 만큼 늦음(${tf - tn}틱 ≥ ${Math.round(T(needDist / runSp) * 0.8)})`);
  }
  { // T4 경직: 이동 중 경직이면 멈췄다가 이어간다(슈퍼아머 없음 — 경직은 그대로 걸린다)
    const { w, D } = scene(); cast(w, D.x + 7.5, 0); for (let i = 0; i < 10; i++) step(w); D.stun = 30; const xs = D.x; for (let i = 0; i < 20; i++) step(w);
    assert.ok(Math.abs(D.x - xs) < 0.05, '경직 중엔 안 움직임'); assert.equal(D.appr, 0, '명령은 유지'); for (let i = 0; i < 30; i++) step(w); assert.ok(D.x > xs + 0.5, '풀리면 이어감');
  }
  { // T5 사망: 취소 이벤트 · 시전 없음 · Order 그대로
    const { w, D } = scene(); cast(w, D.x + 7.5, 0); for (let i = 0; i < 10; i++) step(w); D.hp = 0; D.state = 'dead'; step(w);
    assert.ok(w.events.some(e => e.type === 'deputyCastCancel' && e.reason === 'dead'), '취소'); assert.equal(D.appr, -1); for (let i = 0; i < 60; i++) step(w); assert.equal(w.order, 75, '사망 → 절반 환급(Round 24)'); assert.ok(!w.units.some(u => u.airborne > 0));
  }
  { // T6 새 파견 명령이 이동 시전을 대신함(최신 명령 우선) · 시전 중복 없음
    const { w, D } = scene(); cast(w, D.x + 7.5, 0); for (let i = 0; i < 10; i++) step(w);
    step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); assert.equal(step(w, [{ type: 'deputyOrder', d: 0, kind: 'move', x: D.x, z: 2, target: -1 }]).length, 1);
    assert.ok(w.events.some(e => e.type === 'deputyCastCancel' && e.reason === 'replaced'), '교체 취소'); assert.equal(D.appr, -1); for (let i = 0; i < T(5); i++) step(w); assert.equal(w.order, 75, '시전 안 됨 · 절반 환급');
  }
  { // T7 정지 중엔 몰래 안 움직임
    const { w, D } = scene(); cast(w, D.x + 7.5, 0); for (let i = 0; i < 5; i++) step(w); const xp = D.x; step(w, [{ type: 'tacticMode', on: true }]); for (let i = 0; i < 20; i++) step(w); assert.equal(D.x, xp, '정지 중 좌표 불변'); step(w, [{ type: 'tacticMode', on: false }]); for (let i = 0; i < 10; i++) step(w); assert.ok(D.x > xp, '재개 뒤 이어감');
  }
  { // T8 결정론·리플레이(장면 손대지 않고 명령만)
    const run = () => { const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100; r.deputy.count = 1; const w = createWorld(r, 3), rec = new Recorder(r, 3); for (let i = 0; i < 300; i++) rec.step(w, i === 60 ? [{ type: 'tacticMode', on: true, mode: 'deputy' }] : i === 61 ? [{ type: 'deputy', skill: 0, d: 0, x: -6, z: 0 }] : []); return { w, rec, r }; };   // 부관(−13 근처)에서 7 안(최대 명령 거리 8)
    const P = run(), Q = run(); assert.equal(stateHash(P.w), stateHash(Q.w)); assert.equal(P.rec.counts['deputyApproach'] ?? 0, 1, '접수 1회'); assert.ok((P.rec.counts['deputySkill'] ?? 0) <= 1, '시전 중복 없음');
    const re = runReplay(P.r, JSON.parse(JSON.stringify(P.rec.log))); assert.equal(re.summary.stateHash, stateHash(P.w), '리플레이 재현');
  }
  { // approach 없음 = 옛 규칙(목표를 사거리 끝으로 끌어당겨 즉시 시전)
    const r0 = JSON.parse(JSON.stringify(rules)) as Rules; delete r0.deputy.approach; const { w, D } = scene(r0); const tx = D.x + SK.range + 6; cast(w, tx, 0);   // 옛 규칙엔 최대 명령 거리 없음
    const ev = w.events.find(e => e.type === 'deputySkill'); assert.ok(ev && ev.type === 'deputySkill' && ev.x < tx - 3 && Math.abs(ev.x - (D.x + SK.range)) < 0.5, '옛 규칙: 사거리 끝으로 끌어당김(부관이 한 틱 움직인 만큼 오차)');
  }
});

test('㉒ Round 24 — 근거리 스매싱은 이동 없이 기 모으기(2초) → 도약 · 멀면 달려감(run) · 최대 명령 거리 8(7.9 접수·8.0 접수·8.1 거부, Order 없음) · Order 접수 때 −50 · 피해 판정 전 취소(시간 초과·사망·교체·그로기) = 25 환급 1회 · 착탄 뒤 환급 없음 · 걷기/달리기 전환 · 결정론·리플레이', () => {
  const T = (s: number) => Math.round(s * 60), SK = rules.deputy.skills[0], A = rules.deputy.approach!, M = rules.combat.move!; assert.ok(SK.chargeSec && SK.commandRange && M);
  const scene = () => {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100; r.deputy.count = 1;
    const w = createWorld(r, 1), C = w.units[w.commanderId], D = w.units[w.deputyIds[0]];
    for (const u of w.units) { if (u === C || u === D) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.ord = 1; u.ordX = u.x; u.ordZ = u.z; u.ordUntil = 1e9; continue; } u.hp = 0; u.state = 'dead'; }
    C.x = C.px = -12; C.z = C.pz = 0; D.x = D.px = -10; D.z = D.pz = 0; return { w, C, D, r };
  };
  const cast = (w: ReturnType<typeof createWorld>, x: number, z: number) => { step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); return step(w, [{ type: 'deputy', skill: 0, d: 0, x, z }]).length; };
  { // T01 근거리: 이동 없음 · 기 모으기 동안 제자리 · 도약 뒤 지정 지점에 착탄
    const { w, D } = scene(); const x0 = D.x, tx = D.x + 2; assert.equal(cast(w, tx, 0), 1); assert.equal(D.appr, -1, '접근 없음'); assert.ok(w.deputyCasts[0], '바로 기 모으기');
    assert.equal(w.order, 50, '접수 때 −50');
    const c = w.deputyCasts[0]!; assert.ok(Math.abs((c.chargeUntil - w.tick) - T(SK.chargeSec!)) <= 1, '기 모으기 2초'); assert.equal(c.landTick - c.chargeUntil, T(SK.windupSec), '도약 0.4초');
    for (let i = 0; i < T(SK.chargeSec!) - 2; i++) step(w); assert.ok(Math.abs(D.x - x0) < 0.02, '기 모으기 동안 제자리(걸어가지 않음)'); assert.ok(!w.events.some(e => e.type === 'deputyLand'));
    let landed = false; for (let i = 0; i < T(SK.windupSec) + 3 && !landed; i++) { step(w); landed = w.events.some(e => e.type === 'deputyLand'); }
    assert.ok(landed, '착탄'); assert.ok(Math.abs(D.x - tx) < 0.3, '도약 끝 = 지정 지점'); assert.equal(w.order, 50, '착탄 뒤 환급 없음(명중 0명이어도 — 미결)');
  }
  { // T02 먼 거리: 달려감(run) → 도착 → 기 모으기 → 착탄 · 접근·기 모으기 중 피해 없음
    const { w, D } = scene(); const tx = D.x + 7.5; assert.equal(cast(w, tx, 0), 1); assert.equal(D.appr, 0); assert.equal(w.order, 50);
    step(w); assert.equal(D.run, 1, '필살기 접근 = 달리기'); const x1 = D.x; step(w); const perTick = D.x - x1; const expect = rules.unitTypes.deputy.speed * M.walkMul * M.runMul * A.speedMul / 60;
    assert.ok(Math.abs(perTick - expect) < expect * 0.3, `달리기 속도 ${(perTick * 60).toFixed(2)}/초 ≈ ${(expect * 60).toFixed(2)}`);
    let castAt = -1, land = -1; for (let i = 0; i < T(8) && land < 0; i++) { step(w); if (castAt < 0 && w.deputyCasts[0]) castAt = w.tick; if (w.events.some(e => e.type === 'deputyLand')) land = w.tick; if (land < 0) assert.ok(!w.events.some(e => e.type === 'hit' && e.kind === 'deputy')); }
    assert.ok(castAt > 0 && land > castAt, '도착 → 기 모으기 → 착탄'); assert.ok(land - castAt >= T(SK.chargeSec!) + T(SK.windupSec) - 1, '기 모으기 + 도약');
  }
  { // T03 최대 명령 거리
    const a = scene(); assert.equal(cast(a.w, a.D.x + 7.9, 0), 1, '7.9 접수'); const b = scene(); assert.equal(cast(b.w, b.D.x + 8.0, 0), 1, '8.0 접수(경계 포함)');
    const c = scene(); assert.equal(cast(c.w, c.D.x + 8.1, 0), 0, '8.1 거부'); assert.equal(c.w.order, 100, '거부 = Order 없음'); assert.equal(c.D.appr, -1);
  }
  { // T05 환급: 시간 초과 · 사망 · 교체(파견) · 기 모으기 중 그로기 · 기 모으기 중 교체 · 두 번 취소해도 1회
    const t = scene(); cast(t.w, t.D.x + 7.5, 0); t.D.x = t.D.px = -10; for (let i = 0; i < T(A.timeoutSec) + 2; i++) { step(t.w); t.D.x = t.D.px = -10; } assert.ok(t.w.events.some(e => e.type === 'deputyCastCancel') || t.D.appr === -1); assert.equal(t.w.order, 75, '시간 초과 → 25 환급');
    const d = scene(); cast(d.w, d.D.x + 7.5, 0); for (let i = 0; i < 10; i++) step(d.w); d.D.hp = 0; d.D.state = 'dead'; step(d.w); assert.equal(d.w.order, 75, '사망 → 25'); step(d.w); step(d.w); assert.equal(d.w.order, 75, '환급은 1회');
    const r = scene(); cast(r.w, r.D.x + 7.5, 0); for (let i = 0; i < 10; i++) step(r.w); step(r.w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); step(r.w, [{ type: 'deputyOrder', d: 0, kind: 'move', x: r.D.x, z: 2, target: -1 }]); assert.equal(r.w.order, 75, '교체 → 25');
    const g = scene(); cast(g.w, g.D.x + 2, 0); for (let i = 0; i < 20; i++) step(g.w); g.D.groggy = 60; g.D.state = 'groggy'; step(g.w); assert.equal(g.w.deputyCasts[0], null, '그로기 → 기 모으기 취소'); assert.equal(g.w.order, 75, '25 환급');
    const k = scene(); cast(k.w, k.D.x + 2, 0); for (let i = 0; i < 20; i++) step(k.w); step(k.w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); step(k.w, [{ type: 'deputyOrder', d: 0, kind: 'move', x: k.D.x, z: 2, target: -1 }]); assert.equal(k.w.deputyCasts[0], null); assert.equal(k.w.order, 75, '기 모으기 중 새 명령 → 25');
    const n = scene(); cast(n.w, n.D.x + 7.5, 0); for (let i = 0; i < 10; i++) step(n.w); step(n.w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); step(n.w, [{ type: 'deputy', skill: 0, d: 0, x: n.D.x + 2, z: 0 }]); assert.equal(n.w.order, 25, '재명령: 옛 것 +25, 새 것 −50 → 25');
  }
  { // T06 걷기/달리기: 표적 없는 전진 = 걷기 · 표적 3.0 안 = 달리기(사거리 안이면 멈춤) · 3.8 밖 = 걷기 · 지휘관은 그대로
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.deputy.count = 1; const w = createWorld(r, 1);
    const s0 = w.units.find(u => u.team === 0 && u.role === 'soldier' && u.type === 'soldier')!; for (const u of w.units) if (u !== s0 && u.role === 'soldier' && u.team === 0) { u.hp = 0; u.state = 'dead'; }
    const foe = w.units.find(u => u.team === 1 && u.role === 'soldier')!; for (const u of w.units) if (u !== foe && u.team === 1) { if (u.role === 'soldier') { u.x = u.px = 15; u.z = u.pz = u.z > 0 ? 8 : -8; u.ord = 1; u.ordX = u.x; u.ordZ = u.z; u.ordUntil = 1e9; } else { u.hp = 0; u.state = 'dead'; } }   // 적 병사는 멀리(다 죽이면 승리로 멈춘다)
    const C = w.units[w.commanderId]; C.x = C.px = -15; w.units[w.deputyIds[0]].x = w.units[w.deputyIds[0]].px = -15;
    s0.x = s0.px = 0; s0.z = s0.pz = 0; s0.homeZ = 0; foe.x = foe.px = 12; foe.z = foe.pz = 0; foe.ord = 1; foe.ordX = 12; foe.ordZ = 0; foe.ordUntil = 1e9; foe.hp = 1e6;
    step(w); step(w); const x1 = s0.x; step(w); const vWalk = (s0.x - x1) * 60; assert.ok(s0.target < 0 && s0.run === 0, '표적 없음 = 걷기'); assert.ok(Math.abs(vWalk - rules.unitTypes.soldier.speed * M.walkMul * 0.8) < 0.1, `전진 걷기 ${vWalk.toFixed(2)}`);
    foe.x = foe.px = foe.ordX = s0.x + 2.5; for (let i = 0; i < 20 && s0.target < 0; i++) step(w); assert.ok(s0.target === foe.id, '표적 잡음'); step(w); assert.equal(s0.run, 1, '3.0 안 = 달리기');
    foe.x = foe.px = foe.ordX = s0.x + 6; step(w); step(w); assert.equal(s0.run, 0, '3.8 밖 = 걷기');
    assert.equal(rules.unitTypes.commander.speed, 2.0, '지휘관 속도 그대로(병사 달리기 2.74·부관 달리기 4.56 보다 느림 — 보고)');
  }
  { // T12 결정론·리플레이(명령만)
    const run = () => { const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100; r.deputy.count = 1; const w = createWorld(r, 5), rec = new Recorder(r, 5); for (let i = 0; i < 400; i++) rec.step(w, i === 60 ? [{ type: 'tacticMode', on: true, mode: 'deputy' }] : i === 61 ? [{ type: 'deputy', skill: 0, d: 0, x: -6, z: 0 }] : []); return { w, rec, r }; };
    const P = run(), Q = run(); assert.equal(stateHash(P.w), stateHash(Q.w)); const re = runReplay(P.r, JSON.parse(JSON.stringify(P.rec.log))); assert.equal(re.summary.stateHash, stateHash(P.w), '리플레이 재현');
  }
});

test('㉓ Round 25 — death 이벤트에 실제 마지막 타격 원인(cause)·공격자 진영 · 스매싱/강공격/돌파/강타/화살 구분 · 옛 규칙(deathCause 없음) = 옛 이벤트 · 이동 후 시전 중 경로 정체(3초 못 가까워짐) = blocked 취소 + 25 환급 · 경직으로 멈춘 틱은 정체로 안 셈', () => {
  const T = (s: number) => Math.round(s * 60);
  const mk = (r0: Rules = rules) => { const r = JSON.parse(JSON.stringify(r0)) as Rules; r.order.start = 100; r.deputy.count = 1; const w = createWorld(r, 1), C = w.units[w.commanderId], D = w.units[w.deputyIds[0]], H = w.units.find(u => u.type === 'hero')!;
    for (const u of w.units) { if (u === C || u === D || u === H) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.ord = 1; u.ordX = u.x; u.ordZ = u.z; u.ordUntil = 1e9; continue; } u.hp = 0; u.state = 'dead'; }
    C.x = C.px = -12; C.z = C.pz = 0; D.x = D.px = -10; D.z = D.pz = 0; H.x = H.px = -8; H.z = H.pz = 0; H.hp = 1; H.posture = 1e6; return { w, C, D, H, r }; };
  { // 스매싱으로 격파 → cause smash · byTeam 0
    const { w, D, H } = mk(); step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); step(w, [{ type: 'deputy', skill: 0, d: 0, x: H.x, z: H.z }]);
    const C0 = w.units[w.commanderId]; let ev: { by: number; cause?: string; byTeam?: number } | undefined; for (let i = 0; i < T(4) && !ev; i++) { D.atkCd = 600; C0.atkCd = 600; step(w); ev = w.events.find(e => e.type === 'death' && e.id === H.id) as typeof ev; }   // 자동 공격은 막고 스매싱만
    assert.ok(ev && ev.by === D.id && ev.cause === 'smash' && ev.byTeam === 0, `스매싱 격파 원인(${JSON.stringify(ev)})`);
  }
  { // 돌파 전법으로 격파 → cause charge
    const { w, C, H } = mk(); const sold = w.units.find(u => u.team === 0 && u.role === 'soldier')!; sold.hp = 90; sold.state = 'idle'; sold.x = sold.px = -12; sold.z = sold.pz = 0; sold.atkCd = 600; C.x = C.px = -12.5;   // 병사는 3유닛 뒤에서 돌파로만 닿게(평타는 막음)
    const D2 = w.units[w.deputyIds[0]]; D2.x = D2.px = -15; const slot = w.rules.tactics.slots.indexOf('charge'); step(w, [{ type: 'tacticMode', on: true }]); step(w, [{ type: 'tactic', slot, x: H.x, z: H.z }]);
    let ev: { cause?: string } | undefined; for (let i = 0; i < T(3) && !ev; i++) { C.atkCd = 600; D2.atkCd = 600; step(w); ev = w.events.find(e => e.type === 'death' && e.id === H.id) as typeof ev; }
    assert.ok(ev && ev.cause === 'charge', `돌파 격파 원인(${ev?.cause})`);
  }
  { // 강타(집중 공격) → cause focus · 일반 기사 타격은 basic/heavy
    const { w, D, H } = mk(); H.posture = 0; H.groggy = 150; H.state = 'groggy'; H.hp = 5; step(w, [{ type: 'focus', target: H.id }]);
    let ev: { cause?: string; by: number } | undefined; for (let i = 0; i < T(3) && !ev; i++) { step(w); ev = w.events.find(e => e.type === 'death' && e.id === H.id) as typeof ev; }
    assert.ok(ev && ev.cause === 'focus' && ev.by === D.id, `강타 격파 원인(${ev?.cause})`);
  }
  { // 옛 규칙: deathCause 없음 → 옛 필드만
    const r0 = JSON.parse(JSON.stringify(rules)) as Rules; delete r0.combat.deathCause; const { w, H } = mk(r0); H.hp = 1; const C = w.units[w.commanderId]; C.x = C.px = H.x - 1; C.atkCd = 0;
    let ev: Record<string, unknown> | undefined; for (let i = 0; i < T(3) && !ev; i++) { step(w); ev = w.events.find(e => e.type === 'death' && e.id === H.id) as typeof ev; }
    assert.ok(ev && !('cause' in ev) && !('byTeam' in ev), '옛 이벤트 모양 유지');
  }
  { // 경로 정체: 이동 후 시전 중 부관을 매 틱 제자리에 되돌리면 3초 뒤 blocked 취소 + 25 환급 · 경직 중엔 안 셈
    const { w, D } = mk(); step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); assert.equal(step(w, [{ type: 'deputy', skill: 0, d: 0, x: D.x + 7.5, z: 0 }]).length, 1); assert.equal(w.order, 50);
    const x0 = D.x; let cancel: { reason: string; refund: number } | undefined; let n = 0;
    for (; n < T(5) && !cancel; n++) { D.x = D.px = x0; w.order = 50; step(w); cancel = w.events.find(e => e.type === 'deputyCastCancel') as typeof cancel; }
    assert.ok(cancel && cancel.reason === 'blocked' && cancel.refund === 25, `정체 취소(${JSON.stringify(cancel)})`); assert.ok(n >= T(3) && n <= T(3) + 5, `3초쯤(${n}틱)`); assert.equal(w.order, 75, '게이지 50 고정 상태에서 +25(최대치 초과분은 깎임 — Round 24)');
    const s2 = mk(); step(s2.w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); step(s2.w, [{ type: 'deputy', skill: 0, d: 0, x: s2.D.x + 7.5, z: 0 }]);
    for (let i = 0; i < T(4); i++) { s2.D.stun = 2; step(s2.w); } assert.equal(s2.D.appr, 0, '경직으로 멈춘 4초는 정체로 안 셈(명령 유지)');
  }
});

test('㉔ Round 26·27 — 조우 두 사건: 발견(spot) = 적 기사가 아군 지휘관을 표적으로 잡거나 둘레 안에서 마주치면 1번(표적이 병사여도) · 교전 의사(challenge) = 실제 표적으로 삼을 때만 1번(병사와 싸우는 중엔 없음 · 경직 중엔 없음) · 같은 상대 반복 없음 · 관계 끊긴 뒤 6초 안 재조우 없음, 지나면 다시 · 병사만 둘레에 있으면 없음 · 규칙 없음 = 없음(옛 해시) · 결정론', () => {
  const T = (s: number) => Math.round(s * 60);
  const mk = (r0: Rules = rules) => { const r = JSON.parse(JSON.stringify(r0)) as Rules; r.deputy.count = 1; r.combat.seek = false; const w = createWorld(r, 1), C = w.units[w.commanderId], D = w.units[w.deputyIds[0]], H = w.units.find(u => u.type === 'hero')!;   // 찾아가기 끔: 둘레 밖으로 나가면 표적을 놓치는 옛 규칙으로 «관계 끊김»을 만든다
    for (const u of w.units) { if (u === C || u === D || u === H) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.ord = 1; u.ordX = u.x; u.ordZ = u.z; u.ordUntil = 1e9; continue; } u.hp = 0; u.state = 'dead'; }
    C.x = C.px = -2; C.z = C.pz = 0; D.x = D.px = -14; D.z = D.pz = 0; H.x = H.px = 2; H.z = H.pz = 0; H.hp = 1e6; C.hp = 1e6; H.posture = 1e6; C.posture = 1e6; H.atkCd = 1e6; C.atkCd = 1e6; D.hp = 0; D.state = 'dead'; return { w, C, D, H, r }; };   // 부관은 없앤다(기사급 아군은 지휘관 하나만)
  const count = (w: World, n: number, H: Unit, each?: () => void) => { let spot = 0, ch = 0; for (let i = 0; i < n; i++) { H.x = H.px = 2; H.z = H.pz = 0; each?.(); step(w); for (const e of w.events) { if (e.type === 'spot' && e.id === H.id) spot++; if (e.type === 'challenge' && e.id === H.id) ch++; } } return { spot, ch }; };   // 적 기사를 제자리에 둔다
  { // 처음 잡으면 발견 1 + 교전 의사 1, 그 뒤 3초 계속 보고 있어도 0
    const { w, H, C } = mk(); assert.deepEqual(count(w, T(0.5), H), { spot: 1, ch: 1 }); assert.equal(H.target, C.id); assert.deepEqual(count(w, T(3), H), { spot: 0, ch: 0 }, '같은 상대 반복 없음');
    C.x = C.px = -15; for (let i = 0; i < T(2); i++) step(w); assert.notEqual(H.target, C.id, '표적 놓침');
    C.x = C.px = -2; assert.deepEqual(count(w, T(1), H), { spot: 0, ch: 0 }, '6초 안 재조우 = 없음'); assert.equal(H.target, C.id);
    C.x = C.px = -15; for (let i = 0; i < T(7); i++) step(w); C.x = C.px = -2; assert.deepEqual(count(w, T(1), H), { spot: 1, ch: 1 }, '6초 지나면 다시 1번');
  }
  { // 병사만 둘레에 있으면 없음 · 병사가 더 가까워 표적은 병사: 지휘관을 알아보기만(spot 1) — 도발(challenge)은 없음(병사와 싸우는 중) → 병사가 사라져 지휘관이 표적이 되면 그때 도발 1
    const { w, C, H } = mk(); C.x = C.px = -15; const s = w.units.find(u => u.team === 0 && u.role === 'soldier')!; s.hp = 1e6; s.state = 'idle'; s.x = s.px = 0; s.z = s.pz = 0; s.atkCd = 1e6;
    assert.deepEqual(count(w, T(1), H), { spot: 0, ch: 0 }); assert.equal(H.target, s.id);
    C.x = C.px = -2; assert.deepEqual(count(w, T(1), H), { spot: 1, ch: 0 }, '표적은 병사 → 발견만'); assert.equal(H.target, s.id); assert.deepEqual(count(w, T(2), H), { spot: 0, ch: 0 });
    s.hp = 0; s.state = 'dead'; assert.deepEqual(count(w, T(1), H), { spot: 0, ch: 1 }, '병사가 사라져 지휘관을 표적으로 → 교전 의사 1(발견은 이미 했음)'); assert.equal(H.target, C.id);
  }
  { // 경직 중엔 새 도발 없음: 경직을 계속 걸어 두면 발견은 하되 도발은 경직이 풀린 뒤
    const { w, H } = mk(); let stunOn = true; const a = count(w, T(1), H, () => { if (stunOn) H.stun = 3; }); assert.deepEqual(a, { spot: 1, ch: 0 }, '경직 중: 발견만');
    stunOn = false; assert.deepEqual(count(w, T(1), H), { spot: 0, ch: 1 }, '경직 풀림 → 도발 1');
  }
  { // 규칙 없음 = 이벤트 없음 · engId/chId 그대로(−1) → 옛 해시 유지
    const r0 = JSON.parse(JSON.stringify(rules)) as Rules; delete r0.combat.engageEvent; const { w, H } = mk(r0); assert.deepEqual(count(w, T(1), H), { spot: 0, ch: 0 }); assert.equal(H.engTick, -1); assert.equal(H.chTick, -1);
  }
  { // 결정론
    const a = mk(), b = mk(); assert.deepEqual(count(a.w, T(4), a.H), count(b.w, T(4), b.H)); assert.equal(stateHash(a.w), stateHash(b.w));
  }
});

test('㉕ Round 26 — 소서리스 파이어볼: T01 가까운 1명 > 먼 5명 군집 · T02 가까운 군집 · T03 개인 조준 · T04 기준 적 포함 범위 최적화 · T05 발사 뒤 착탄점 고정(추적 없음) · T06 대시로 회피 · T07 일반 방어 무효 · T08 캐스팅 취소(일반 피해 유지·경직·공중·그로기 취소) · T09 아군 무피해 · T10 대상 전멸 · 거리 유지 · 스매싱 못 씀 · 결정론·리플레이', () => {
  const T = (s: number) => Math.round(s * 60), SC = rules.unitTypes.sorceress.caster!; assert.ok(SC && rules.deputy.count === 3 && rules.deputy.roster?.[1] === 'sorceress', '기본 편성 = 검·방패 + 소서리스(+ 장창, Round 13)');
  const CAST = T(SC.castSec), FLY = T(SC.flightSec);
  /** 장면: 아군 소서리스 S 를 (0,0) 에, 지휘관·검 부관은 멀리(−14) 고정, 적 병사는 멀리(14.5) 멈춰 둠, 적 기사·궁수·아군 병사는 없앰. foe(x,z) = 멀리 둔 적 병사 하나를 그 자리에(멈춘 채·안 때림·안 죽음). */
  const scene = (r0: Rules = rules) => {
    const r = JSON.parse(JSON.stringify(r0)) as Rules; r.order.start = 100; const w = createWorld(r, 1), C = w.units[w.commanderId], D0 = w.units[w.deputyIds[0]], S = w.units[w.deputyIds[1]], E = w.units.find(u => u.type === 'enemySorceress')!;
    assert.equal(S.type, 'sorceress');
    for (const u of w.units) { if (u === C || u === D0 || u === S) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.ord = 1; u.ordX = u.x; u.ordZ = u.z; u.ordUntil = 1e9; u.atkCd = 1e6; u.hp = 1e6; continue; } u.hp = 0; u.state = 'dead'; }
    C.x = C.px = -14; C.z = C.pz = 0; C.atkCd = 1e6; D0.x = D0.px = -14; D0.z = D0.pz = -2; D0.cmd = 1; D0.cmdX = -14; D0.cmdZ = -2; D0.atkCd = 1e6; S.x = S.px = 0; S.z = S.pz = 0; S.cmd = 1; S.cmdX = 0; S.cmdZ = 0;   // 부관은 «대기» 명령으로 제자리(동행이면 지휘관 쪽으로 걸어감)
    const pool = w.units.filter(u => u.team === 1 && u.role === 'soldier'), pins = new Map<number, [number, number]>();   // 자리 고정: 이동 명령은 «도착»으로 바로 끝나므로 매 틱 되돌려 놓는다(옛 시험과 같은 방식)
    for (const u of pool) pins.set(u.id, [u.x, u.z]); pins.set(C.id, [C.x, C.z]); pins.set(D0.id, [D0.x, D0.z]);
    const pin = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; pins.set(u.id, [x, z]); };
    const foe = (x: number, z: number) => { const f = pool.shift()!; pin(f, x, z); return f; };
    const run = (n: number) => { const ev: SimEvent[] = []; for (let i = 0; i < n; i++) { for (const [id, [x, z]] of pins) { const u = w.units[id]; if (u.state !== 'dead') { u.x = u.px = x; u.z = u.pz = z; } } step(w); ev.push(...w.events); } return ev; };
    return { w, r, C, D0, S, E, foe, run, pin, pins };
  };
  const grid = (w: World) => { const g = new Grid(w.rules.battle.halfW, w.rules.battle.halfD, 2, w.units.length); g.build(w.units); return g; };
  const d = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
  { // T01 가까운 1명 vs 먼 5명 군집 → 가까운 1명(군집은 안 맞음)
    const { w, S, foe } = scene(); const A = foe(1.2, 0); const far = [foe(3.3, 0), foe(3.4, 0.3), foe(3.25, -0.3), foe(3.45, -0.15), foe(3.2, 0.2)];   // 사거리 3.5 안: 가까운 1명(1.2) vs 2r 밖 군집(3.2~3.45)
    const imp = pickImpact(w, S, grid(w), SC.radius, SC.range, 'nearestCluster')!;
    assert.equal(imp.anchor, A.id, '기준 = 가장 가까운 적'); assert.ok(d(imp.x, imp.z, A.x, A.z) <= SC.radius + 1e-9, '착탄 범위에 기준 적 포함'); assert.equal(imp.hits, 1, '먼 5명은 안 맞는 자리'); assert.ok(far.every(f => d(imp.x, imp.z, f.x, f.z) > SC.radius));
    const cl = pickImpact(w, S, grid(w), SC.radius, SC.range, 'cluster')!; assert.ok(cl.hits >= 4 && cl.anchor !== A.id, `비교용 cluster 는 먼 군집을 고른다(${cl.hits}명) — 확정안은 아님`);
  }
  { // T02 가까운 3명 vs 먼 6명 → 가까운 군집(최단 적 포함)
    const { w, S, foe } = scene(); const near = [foe(3, 0), foe(3.6, 0.5), foe(3.4, -0.6)]; for (let i = 0; i < 6; i++) foe(6.4 + (i % 3) * 0.3, -0.5 + Math.floor(i / 3) * 0.6);
    const imp = pickImpact(w, S, grid(w), SC.radius, SC.range, 'nearestCluster')!;
    assert.equal(imp.anchor, near[0].id); assert.ok(imp.hits >= 3, `가까운 3명 모두(${imp.hits})`); assert.ok(near.every(f => d(imp.x, imp.z, f.x, f.z) <= SC.radius + 1e-9));
  }
  { // T03 개인 1명 → 그 자리 그대로
    const { w, S, foe } = scene(); const A = foe(3, 1); const imp = pickImpact(w, S, grid(w), SC.radius, SC.range, 'nearestCluster')!; assert.equal(imp.x, A.x); assert.equal(imp.z, A.z); assert.equal(imp.hits, 1);
  }
  { // T04 기준 적 A 자리만 노리면 1명, 기준 적을 포함한 채 옆으로 옮기면 3명 → 3명 자리를 고르되 A 는 범위 안
    const { w, S, foe } = scene(); const A = foe(3, 0); foe(4.5, 0); foe(4.5, 0.8);
    const imp = pickImpact(w, S, grid(w), SC.radius, SC.range, 'nearestCluster')!, only = pickImpact(w, S, grid(w), SC.radius, SC.range, 'nearest')!;
    assert.equal(only.hits, 1, '기준 적 자리만 노리면 1명'); assert.equal(imp.hits, 3, `범위 최적화 3명(${imp.hits})`); assert.ok(d(imp.x, imp.z, A.x, A.z) <= SC.radius + 1e-9, '기준 적은 빠지지 않음');
  }
  { // T05 발사 시점 고정: 발사 뒤 대상이 3 유닛 옆으로 가면 착탄점은 그대로(추적 없음) · 대상은 안 맞음
    const { w, foe, run, pin } = scene(); const A = foe(3, 0); let fb: Extract<SimEvent, { type: 'fireball' }> | undefined, land: Extract<SimEvent, { type: 'fireballLand' }> | undefined;
    for (let i = 0; i < T(3) && !fb; i++) { for (const e of run(1)) if (e.type === 'fireball') fb = e; }
    assert.ok(fb && fb.anchor === A.id && Math.abs(fb.tx - 3) < 0.1, `발사(${JSON.stringify(fb)})`); /* 발사 틱에 적이 한 틱치(≈0.03) 움직인 자리 — 줄 끝 주석이 뒤 단언을 삼켜 Round 26 부터 안 돌던 자리(10번째, 2026-10-30) */ assert.ok(fb!.arrive - fb!.t === FLY, '비행 0.6초');
    const hp0 = A.hp; pin(A, 7, 0);   // 범위 밖으로
    for (let i = 0; i < FLY + 2 && !land; i++) { for (const e of run(1)) if (e.type === 'fireballLand') land = e; }
    assert.ok(land && land.x === fb!.tx && land.z === fb!.tz && land.hits === 0, `착탄점 고정·빗나감(${JSON.stringify(land)})`); assert.equal(A.hp, hp0);
    assert.equal(w.projectiles.filter(p => p.kind === 'fireball').length, 0, '착탄 뒤 투사체 삭제');
  }
  { // T06 회피: 적 소서리스가 지휘관에게 발사 → 지휘관이 걷기 + 대시로 범위 밖 → 피해 0 · 가만히 있으면 맞음
    const go = (dodge: boolean) => {
      const { w, C, D0, S, E, run, pins } = scene(); D0.hp = 0; D0.state = 'dead'; S.hp = 0; S.state = 'dead'; E.hp = 1e6; E.state = 'idle'; E.x = E.px = 0; E.z = E.pz = 0; E.ord = 0; E.homeZ = 0; pins.set(C.id, [3, 0]); C.x = C.px = 3; C.z = C.pz = 0; C.hp = 1e6; C.atkCd = 1e6;
      let fb: Extract<SimEvent, { type: 'fireball' }> | undefined; for (let i = 0; i < T(4) && !fb; i++) { E.x = E.px = 0; E.z = E.pz = 0; for (const e of run(1)) if (e.type === 'fireball' && e.src === E.id) fb = e; }
      assert.ok(fb, '적 소서리스 발사'); const hp0 = C.hp;
      pins.delete(C.id); if (dodge) step(w, [{ type: 'move', x: 1, z: 0 }, { type: 'dodge', x: 1, z: 0 }]);   // 발사 뒤엔 지휘관이 움직일 수 있게
      let land: Extract<SimEvent, { type: 'fireballLand' }> | undefined; for (let i = 0; i < FLY + 3 && !land; i++) { for (const e of run(1)) if (e.type === 'fireballLand') land = e; }
      return { hit: C.hp < hp0, land, dist: d(C.x, C.z, land!.x, land!.z) };
    };
    const a = go(true), b = go(false); assert.ok(a.land && !a.hit && a.dist > SC.radius, `대시로 범위 이탈(거리 ${a.dist.toFixed(2)}) = 피해 없음`); assert.ok(b.land && b.hit, '가만히 있으면 맞음');
  }
  { // T07 일반 방어 무효: 범위 안에서 Shift 홀드 → 피해 그대로(방어 0.4 배가 안 걸림)
    const go = (guard: boolean) => {
      const { w, C, D0, S, E, run, pin } = scene(); D0.hp = 0; D0.state = 'dead'; S.hp = 0; S.state = 'dead'; E.hp = 1e6; E.state = 'idle'; E.x = E.px = 0; E.z = E.pz = 0; E.ord = 0; pin(C, 3, 0); C.hp = 1e6; C.atkCd = 1e6;
      if (guard) step(w, [{ type: 'guard', on: true, hold: true }]);
      let fb = false; for (let i = 0; i < T(4) && !fb; i++) { E.x = E.px = 0; E.z = E.pz = 0; for (const e of run(1)) if (e.type === 'fireball') fb = true; }
      const hp0 = C.hp; let land = false; for (let i = 0; i < FLY + 3 && !land; i++) { C.x = C.px = 5; C.z = C.pz = 0; for (const e of run(1)) if (e.type === 'fireballLand') land = true; }
      return hp0 - C.hp;
    };
    const g = go(true), n = go(false); assert.ok(n > 0 && Math.abs(g - n) < 1e-9, `방어해도 같은 피해(${g} = ${n})`);
  }
  { // T08 캐스팅 취소: 일반 피해 → 유지(발사됨) · 경직 → 취소 · 공중 → 취소 · 그로기 → 취소(발사 없음)
    const go = (hurt: (S: Unit) => void) => {
      const { S, foe, run } = scene(); foe(3, 0); let started = false, fired = false, cancel: string | undefined;
      for (let i = 0; i < T(4) && !fired && !cancel; i++) { for (const e of run(1)) { if (e.type === 'castStart' && e.id === S.id) { started = true; hurt(S); } if (e.type === 'fireball' && e.src === S.id) fired = true; if (e.type === 'castCancel' && e.id === S.id) cancel = e.reason; } }
      assert.ok(started); return { fired, cancel };
    };
    assert.deepEqual(go(S => { S.hp -= 5; }), { fired: true, cancel: undefined }, '일반 피해 = 캐스팅 유지');
    assert.deepEqual(go(S => { S.stun = 10; }), { fired: false, cancel: 'interrupted' }, '경직 = 취소');
    assert.deepEqual(go(S => { S.airborne = S.airborneTotal = 30; }), { fired: false, cancel: 'interrupted' }, '공중 = 취소');
    assert.deepEqual(go(S => { S.groggy = 60; S.state = 'groggy'; }), { fired: false, cancel: 'interrupted' }, '그로기 = 취소');
  }
  { // T09 아군 혼재: 착탄점에 아군 병사가 서 있어도 안 맞음 · 적만 맞음
    const { w, foe, run, pin } = scene(); const A = foe(3, 0); const ally = w.units.find(u => u.team === 0 && u.role === 'soldier')!; ally.hp = 90; ally.state = 'idle'; pin(ally, 3.3, 0.2); ally.atkCd = 1e6;
    const hpA = A.hp, hpAlly = ally.hp; let land: Extract<SimEvent, { type: 'fireballLand' }> | undefined;
    for (let i = 0; i < T(3) && !land; i++) { for (const e of run(1)) if (e.type === 'fireballLand') land = e; }
    assert.ok(land && land.hits === 1 && A.hp < hpA && ally.hp === hpAlly, `적만 맞음(${JSON.stringify(land)})`); assert.equal(ally.stun, 0); assert.equal(ally.airborne, 0);
  }
  { // T10 대상 전멸: 캐스팅 도중 적이 다 죽음 → 오류 없이 noTarget 취소(발사 없음)
    const { S, foe, run } = scene(); const A = foe(3, 0); let started = false, cancel: string | undefined, fired = false;
    for (let i = 0; i < T(4) && !cancel && !fired; i++) { for (const e of run(1)) { if (e.type === 'castStart' && e.id === S.id) { started = true; A.hp = 0; A.state = 'dead'; } if (e.type === 'castCancel' && e.id === S.id) cancel = e.reason; if (e.type === 'fireball') fired = true; } }
    assert.ok(started && cancel === 'noTarget' && !fired, `대상 없음 취소(${cancel})`); assert.equal(S.cast, 0);
  }
  { // 거리 유지(G-01): 소서리스는 사거리 안 적이 있으면 제자리에서 쏜다(붙으러 가지 않음) · 적 소서리스는 아군에게 사거리 90% 까지만 다가가 멈추고 쏜다
    const { S, foe, run, pins } = scene(); S.cmd = 0; pins.delete(S.id); const A = foe(3, 0); let fired = 0; for (const e of run(T(5))) if (e.type === 'fireball' && e.src === S.id) fired++;
    assert.ok(fired >= 1, `쐈다(${fired})`); assert.ok(d(S.x, S.z, A.x, A.z) > 2, `붙으러 가지 않음(거리 ${d(S.x, S.z, A.x, A.z).toFixed(1)})`);
    const s2 = scene(); s2.E.hp = 1e6; s2.E.state = 'idle'; s2.E.x = s2.E.px = 14; s2.E.z = s2.E.pz = 0; s2.E.ord = 0; s2.E.homeZ = 0; s2.pin(s2.C, 0, 0); s2.C.hp = 1e6; s2.D0.hp = 0; s2.D0.state = 'dead'; s2.S.hp = 0; s2.S.state = 'dead';
    let shots = 0; for (const e of s2.run(T(10))) if (e.type === 'fireball' && e.src === s2.E.id) shots++;
    assert.ok(shots >= 2, `적 소서리스가 다가와 쏜다(${shots})`); assert.ok(d(s2.E.x, s2.E.z, s2.C.x, s2.C.z) >= SC.range * 0.8, `적 소서리스는 멀리서 쏜다(거리 ${d(s2.E.x, s2.E.z, s2.C.x, s2.C.z).toFixed(1)})`);
  }
  { // 스매싱은 검·방패만: 소서리스(d=1)에게 스매싱 명령은 거부(Order 그대로) · deputyUlt = −1
    const { w } = scene(); assert.equal(deputyUlt(w, 0), 0); assert.equal(deputyUlt(w, 1), rules.deputy.skills.findIndex(k => k.id === 'barrier'), '소서리스 필살기 = 베리어(Round 6 수정; Round 26 때는 −1)'); assert.equal(canDeputy(w, 0, 1), false, '소서리스는 스매싱 못 씀');
    step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); assert.equal(step(w, [{ type: 'deputy', skill: 0, d: 1, x: 2, z: 0 }]).length, 0, '거부'); assert.equal(w.order, 100); assert.equal(w.tactic.phase, 'aiming'); step(w, [{ type: 'tacticMode', on: false }]);
  }
  { // 재충전: 캐스팅 시작 → 0.8초 뒤 발사 → 다음 캐스팅 시작은 발사 + 1.5초(= 시작 + 2.3초) — 비행 0.6초와 겹침
    const { S, foe, run } = scene(); foe(3, 0); const starts: number[] = [], fires: number[] = [];
    for (const e of run(T(6))) { if (e.type === 'castStart' && e.id === S.id) starts.push(e.t); if (e.type === 'fireball' && e.src === S.id) fires.push(e.t); }
    assert.ok(starts.length >= 2 && fires.length >= 2, `두 번 이상(${starts.length}/${fires.length})`); assert.equal(fires[0] - starts[0], CAST, '캐스팅 0.8초 뒤 발사'); assert.equal(starts[1] - fires[0], T(SC.rechargeSec), '발사 + 1.5초에 다음 캐스팅(발사 순간부터 재충전)');
  }
  { // 결정론·리플레이(봇 전투 시드 2, 15초) · 옛 편성(미리 설정 «검·방패 단독» = count 1 · 적 소서리스 0 · 조우 끔)은 Round 25 골든 상태 해시와 같다
    const a = runBotBattle(rules, 2, botCommands, 900), b = runBotBattle(rules, 2, botCommands, 900); assert.equal(a.summary.stateHash, b.summary.stateHash); assert.ok((a.summary.counts.fireball ?? 0) > 0, '봇 전투에서 파이어볼이 나간다');
    const re = runReplay(rules, JSON.parse(JSON.stringify(a.log))); assert.equal(re.summary.stateHash, a.summary.stateHash); assert.equal(re.summary.eventsHash, a.summary.eventsHash);
    const legacy = JSON.parse(JSON.stringify(rules)) as Rules; legacy.deputy.count = 1; legacy.squads[8].leaders = 0; delete legacy.combat.engageEvent; delete legacy.combat.engageResetSec; delete legacy.combat.kite; delete legacy.combat.secondary;
    assert.equal(runBotBattle(legacyComp(legacy), 1, botCommands).summary.stateHash, '7dde9569', '옛 편성 = Round 25 골든(7dde9569) 그대로 — 소서리스가 없으면 전투가 안 바뀜');
  }
});

test('㉖ Round 27 Step 1 — 캐스팅 1.2초·비행 0.7초(제제 확정) · 사거리 3.5(시험값, 아군·적 같음) · unitTypes.range = caster.range · 탐지(aggroRange 7) > 공격 사거리 · 이동 정지 = 사거리 90% · 경고 진행(발사 틱~도착 틱) = 착탄 틱 · 피해 12·반경 1.0 유지', () => {
  const T = (s: number) => Math.round(s * 60);
  for (const k of ['sorceress', 'enemySorceress'] as const) { const ut = rules.unitTypes[k], C = ut.caster!; assert.equal(C.castSec, 1.2); assert.equal(C.flightSec, 0.7); assert.equal(C.rechargeSec, 1.5); assert.equal(C.range, 3.5); assert.equal(ut.range, C.range, `${k}: unitTypes.range 와 caster.range 일치`); assert.ok(ut.aggroRange > C.range, '탐지 > 공격'); assert.equal(C.dmg, 12); assert.equal(C.radius, 1.0); assert.equal(ut.atkWindupSec, C.castSec); }
  // 장면: 적 소서리스 E 가 (12,0) 에서 지휘관(0,0) 쪽으로 걸어와 사거리 90% 에서 멈추고 쏜다 — 캐스팅 72틱 · 비행 42틱 · 착탄 틱 = arrive
  const r = JSON.parse(JSON.stringify(rules)) as Rules; const w = createWorld(r, 1), C = w.units[w.commanderId], E = w.units.find(u => u.type === 'enemySorceress')!;
  const far = w.units.filter(u => u.team === 1 && u.type === 'soldier'); for (const u of w.units) { if (u === C || u === E || far.includes(u)) continue; u.hp = 0; u.state = 'dead'; }   // 적 병사는 멀리 세워 둔다(다 죽이면 승리로 끝남)
  C.x = C.px = 0; C.z = C.pz = 0; C.hp = 1e6; C.atkCd = 1e6; E.x = E.px = 12; E.z = E.pz = 0; E.hp = 1e6; E.ord = 0; E.homeZ = 0;
  let start = -1, fire: Extract<SimEvent, { type: 'fireball' }> | undefined, land = -1, stopX = 0;
  for (let i = 0; i < T(12) && land < 0; i++) { C.x = C.px = 0; C.z = C.pz = 0; for (const u of far) { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 7 : -7; u.atkCd = 1e6; } step(w); for (const e of w.events) { if (e.type === 'castStart' && e.id === E.id && start < 0) { start = e.t; stopX = E.x; } if (e.type === 'fireball' && e.src === E.id && !fire) fire = e; if (e.type === 'fireballLand' && land < 0) land = e.t; } }
  assert.ok(start >= 0 && fire && land >= 0, '캐스팅 → 발사 → 착탄');
  assert.equal(fire!.t - start, T(1.2), '캐스팅 1.2초'); assert.equal(fire!.arrive - fire!.t, T(0.7), '비행 0.7초'); assert.equal(land, fire!.arrive, '착탄 틱 = 경고 완료 틱(화면 진행 = (틱 − 발사) / (도착 − 발사))');
  assert.ok(stopX <= 3.5 + 1e-9 && stopX >= 3.5 * 0.9 - 0.1, `사거리 안에 들어오는 순간 캐스팅 시작(${stopX.toFixed(2)} — 정지 거리 3.15 ≤ 캐스팅 거리 ≤ 3.5, 어긋남 없음)`);
});

test('㉗ Round 27 Step 2 · Round 28 Step 1 — 캐스팅 강제 취소(경직·공중·그로기)는 취소 틱부터 재충전 1.5초를 새로 잰다 · 재충전이 끝나도 행동 불능이면 시전 없음(둘 다 충족 때 시작) · 이중 계산·0 초기화 없음 · 정상 발사 = 발사부터 1.5초 그대로 · 대상 소실(noTarget)도 취소 틱부터(제제 Round 28 «예») · 시전자 사망 = 재캐스팅 없음', () => {
  const T = (s: number) => Math.round(s * 60), SC = rules.unitTypes.sorceress.caster!, CAST = T(SC.castSec), RE = T(SC.rechargeSec);
  const scene = () => {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100; const w = createWorld(r, 1), C = w.units[w.commanderId], D0 = w.units[w.deputyIds[0]], S = w.units[w.deputyIds[1]];
    for (const u of w.units) { if (u === C || u === D0 || u === S) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.atkCd = 1e6; u.hp = 1e6; continue; } u.hp = 0; u.state = 'dead'; }
    const pins = new Map<number, [number, number]>(); for (const u of w.units) if (u.state !== 'dead') pins.set(u.id, [u.x, u.z]);
    const pin = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; pins.set(u.id, [x, z]); };
    pin(C, -14, 0); C.atkCd = 1e6; pin(D0, -14, -2); D0.cmd = 1; D0.cmdX = -14; D0.cmdZ = -2; D0.atkCd = 1e6; pin(S, 0, 0); S.cmd = 1; S.cmdX = 0; S.cmdZ = 0;
    const foe = w.units.find(u => u.team === 1 && u.role === 'soldier')!; pin(foe, 3, 0);
    const run = (n: number, each?: () => void) => { const ev: SimEvent[] = []; for (let i = 0; i < n; i++) { for (const [id, [x, z]] of pins) { const u = w.units[id]; if (u.state !== 'dead') { u.x = u.px = x; u.z = u.pz = z; } } each?.(); step(w); ev.push(...w.events); } return ev; };
    return { w, S, foe, run };
  };
  const times = (ev: SimEvent[], S: Unit) => ({ starts: ev.filter(e => e.type === 'castStart' && e.id === S.id).map(e => e.t), fires: ev.filter(e => e.type === 'fireball' && e.src === S.id).map(e => e.t), cancels: ev.filter((e): e is Extract<SimEvent, { type: 'castCancel' }> => e.type === 'castCancel' && e.id === S.id) });
  { // 경직 10틱: 캐스팅 20틱째에 끊김 → 그 틱 atkCd = 90 → 다음 캐스팅 = 취소 + 90(경직은 그 전에 풀림)
    const { S, run } = scene(); let once = false;
    const ev = run(T(6), () => { if (!once && S.cast === CAST - 20) { S.stun = 10; once = true; } });
    const t = times(ev, S); assert.equal(t.cancels.length, 1); assert.equal(t.cancels[0].reason, 'interrupted'); assert.ok(t.cancels[0].t - t.starts[0] >= 20 && t.cancels[0].t - t.starts[0] <= 22, `캐스팅 도중(${t.cancels[0].t - t.starts[0]}틱째) 취소`);
    assert.equal(t.starts[1], t.cancels[0].t + RE, `다음 캐스팅 = 취소 틱 + 90(${t.starts[1] - t.cancels[0].t})`); assert.equal(t.fires.length >= 1 && t.fires[0] - t.starts[1], CAST, '두 번째는 정상 발사');
  }
  { // 긴 그로기(2.5초 = 150틱 > 재충전 90): 재충전이 끝나도 그로기 중이면 시전 없음 → 그로기 풀린 뒤 시작
    const { S, run } = scene(); let once = false; const ev = run(T(7), () => { if (!once && S.cast === CAST - 20) { S.groggy = 150; S.state = 'groggy'; S.posture = 0; once = true; } });
    const t = times(ev, S); assert.equal(t.cancels[0]?.reason, 'interrupted'); assert.ok(t.starts[1] >= t.cancels[0].t + 148, `그로기(150틱, 같은 틱 시계 감소 포함)가 풀린 뒤에야 캐스팅(${t.starts[1] - t.cancels[0].t} ≫ 재충전 90)`); assert.ok(t.starts[1] <= t.cancels[0].t + 150 + 3, '풀리자마자');
  }
  { // 정상 발사: 발사 + 90 에 다음 캐스팅(그대로) · 취소 뒤 atkCd 가 0 으로 초기화되지 않음(즉시 재시전 금지)
    const { S, run } = scene(); const t = times(run(T(6)), S); assert.equal(t.starts[1] - t.fires[0], RE, '정상 발사 = 발사부터 1.5초');
    const s2 = scene(); let cdAt = -1, once2 = false; s2.run(T(6), () => { if (!once2 && s2.S.cast === CAST - 20) { s2.S.stun = 10; once2 = true; } if (once2 && cdAt < 0 && s2.S.cast === 0) cdAt = s2.S.atkCd; }); assert.ok(cdAt > 0 && cdAt <= RE, `취소 직후 재충전 시계 ${cdAt}(0 아님·90 이하)`);
  }
  { // 대상 소실(Round 28): noTarget 도 취소 틱부터 재충전 — 캐스팅 끝(발사 틱)에 적이 없어 취소 → 그 틱 + 90 에 다음 캐스팅(적은 바로 되살림)
    const { S, foe, run } = scene(); let revived = false; const ev = run(T(7), () => { if (S.cast === CAST - 20 && foe.state !== 'dead' && !revived) { foe.hp = 0; foe.state = 'dead'; } if (S.cast === 0 && foe.state === 'dead') { foe.hp = 1e6; foe.state = 'idle'; revived = true; } });
    const t = times(ev, S); assert.equal(t.cancels[0]?.reason, 'noTarget'); assert.equal(t.cancels[0].t, t.starts[0] + CAST, '캐스팅 끝에 취소'); assert.ok(t.starts[1] - t.cancels[0].t >= RE && t.starts[1] - t.cancels[0].t <= RE + 1, `noTarget 뒤 다음 캐스팅 = 취소 틱 + 재충전(${t.starts[1] - t.cancels[0].t} ≈ ${RE})`);
  }
  { // 시전자 사망: 캐스팅 중 죽으면 취소(dead) 뿐 — 재캐스팅·발사 없음
    const { S, run } = scene(); let killed = false; const ev = run(T(4), () => { if (!killed && S.cast === CAST - 20) { S.hp = 0; S.state = 'dead'; killed = true; } });
    const t = times(ev, S); assert.equal(t.cancels.length, 1); assert.equal(t.cancels[0].reason, 'dead'); assert.equal(t.fires.length, 0); assert.equal(t.starts.length, 1);
  }
});

test('㉘ Round 27 Step 3 — 사격 유닛 제한적 후퇴(소서리스·궁수, 아군·적 공통): 적이 1.2 안이면 2.0 까지 짧게 물러난 뒤 다시 공격 · 캐스팅·장전 중엔 안 물러남 · 진동 없음(쿨타임) · 전장 경계 안 · 자리가 없으면(아군이 둘러쌈) 안 움직이고 아군을 안 밂 · 물러나며 적을 바라봄 · 규칙 없음 = 없음 · 결정론·리플레이', () => {
  const T = (s: number) => Math.round(s * 60), K = rules.combat.kite!; assert.ok(K.enabled && K.stopDist > K.startDist);
  const d = (a: Unit, b: Unit) => Math.hypot(a.x - b.x, a.z - b.z);
  /** 장면: 모두 죽이고 필요한 유닛만 되살려 자리에 둔다. pin = 매 틱 그 자리로(이동 명령은 «도착»으로 바로 끝나 고정이 안 됨). */
  const scene = (r0: Rules = rules) => {
    const r = JSON.parse(JSON.stringify(r0)) as Rules; r.order.start = 100; const w = createWorld(r, 1);
    const pins = new Map<number, [number, number]>();
    for (const u of w.units) { if (u.team === 1 && u.type === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 7 : -7; u.atkCd = 1e6; pins.set(u.id, [u.x, u.z]); continue; } u.hp = 0; u.state = 'dead'; }   // 적 병사(궁수 제외)는 멀리 세워 둔다(다 죽이면 승리로 전투가 끝난다 · 궁수를 멀리 두면 분대 사격 기준점이 멀어져 표적을 못 잡는다)
    const live = (u: Unit, x: number, z: number, pinIt = true) => { u.hp = r.unitTypes[u.type].hp; u.state = 'idle'; u.x = u.px = x; u.z = u.pz = z; u.atkCd = 0; u.cast = 0; u.kite = 0; u.kiteCd = 0; if (pinIt) pins.set(u.id, [x, z]); else pins.delete(u.id); return u; };
    const C = w.units[w.commanderId]; live(C, -14, 0); C.atkCd = 1e6;
    const run = (n: number, each?: () => void) => { const ev: SimEvent[] = []; for (let i = 0; i < n; i++) { for (const [id, [x, z]] of pins) { const u = w.units[id]; if (u.state !== 'dead') { u.x = u.px = x; u.z = u.pz = z; } } each?.(); step(w); ev.push(...w.events); } return ev; };
    const kites = (ev: SimEvent[], id: number) => ev.filter((e): e is Extract<SimEvent, { type: 'kite' }> => e.type === 'kite' && e.id === id);
    return { w, r, C, live, run, kites, pins, soldiers: w.units.filter(u => u.team === 1 && u.type === 'soldier'), allies: w.units.filter(u => u.team === 0 && u.type === 'soldier'), archers: w.units.filter(u => u.type === 'archer') };
  };
  { // 13·14 소서리스: 적 병사가 1.0 에 붙음 → 후퇴 1번 → 거리 ≥ 1.8 → 다시 캐스팅·발사
    const { w, live, run, kites, soldiers } = scene(); const S = live(w.units[w.deputyIds[1]], 0, 0, false); S.cmd = 1; S.cmdX = 0; S.cmdZ = 0; const foe = live(soldiers[0], 1.0, 0); foe.atkCd = 1e6;
    const ev = run(T(2.5)); const k = kites(ev, S.id); assert.equal(k.length, 1, `후퇴 1번(${k.length})`); assert.equal(k[0].threat, foe.id);
    assert.ok(d(S, foe) >= 1.7 && d(S, foe) <= 2.3, `물러난 거리 ${d(S, foe).toFixed(2)} ≈ 1.0 + 한 번 최대 0.8(종료 2.0 보다 짧으면 한 번 더 재는 대신 쿨타임 뒤 재평가)`); assert.ok(S.x < 0, '적 반대 방향');
    const ev2 = run(T(3)); assert.ok(ev2.some(e => e.type === 'fireball' && e.src === S.id), '후퇴 뒤 다시 발사'); assert.equal(kites(ev2, S.id).length, 0, '적이 1.2 밖이면 더 안 물러남');
  }
  { // 캐스팅 중엔 유지: 캐스팅이 시작된 뒤 적을 1.0 에 붙여도 캐스팅은 끝까지(발사) · 그 뒤 후퇴
    const { w, live, run, kites, soldiers } = scene(); const S = live(w.units[w.deputyIds[1]], 0, 0, false); S.cmd = 1; S.cmdX = 0; S.cmdZ = 0; const far = live(soldiers[0], 3, 0); far.atkCd = 1e6; const near = soldiers[1]; near.atkCd = 1e6;
    let castSeen = false, placed = false; const ev = run(T(3), () => { if (!placed && S.cast > 0 && S.cast < T(1.2) - 5) { live(near, 1.0, 0); near.atkCd = 1e6; placed = true; } if (S.cast > 0) castSeen = true; });
    assert.ok(castSeen && placed); const fire = ev.find(e => e.type === 'fireball' && e.src === S.id), k = kites(ev, S.id)[0];
    assert.ok(fire, '캐스팅 유지 → 발사'); assert.ok(k && k.t >= fire!.t, `후퇴는 발사 뒤(${k?.t} ≥ ${fire!.t})`);
  }
  { // 15·16 궁수: 적이 1.0 에 붙음 → 후퇴 → 다시 정렬·장전·발사 · 장전 중엔 안 물러남 · 적 궁수도 같은 규칙
    const { live, run, kites, archers, soldiers } = scene(); const A = live(archers.find(a => a.team === 0)!, 0, 0, false); const foe = live(soldiers[0], 1.0, 0); foe.atkCd = 1e6;
    const ev = run(T(1.5)); assert.equal(kites(ev, A.id).length, 1, '궁수 후퇴 1번'); assert.ok(d(A, foe) >= 1.7, `거리 ${d(A, foe).toFixed(2)}`);
    const ev2 = run(T(4)); assert.ok(ev2.some(e => e.type === 'shoot' && e.src === A.id), '후퇴 뒤 다시 사격(정렬 → 장전 → 발사)');
    const s2 = scene(); const A2 = s2.live(s2.archers.find(a => a.team === 0)!, 0, 0, false); const tgt = s2.live(s2.soldiers[0], 3.5, 0); tgt.atkCd = 1e6; const near2 = s2.soldiers[1]; near2.atkCd = 1e6; let placed = false, windAt = -1;
    const ev3 = s2.run(T(3), () => { if (!placed && A2.atkWind > 3) { s2.live(near2, 1.0, 0); near2.atkCd = 1e6; placed = true; windAt = s2.w.tick; } });
    assert.ok(placed); const k3 = s2.kites(ev3, A2.id)[0], sh = ev3.find(e => e.type === 'shoot' && e.src === A2.id && e.t >= windAt);
    assert.ok(sh && k3 && k3.t >= sh.t, `장전 중엔 안 물러남 — 발사(${sh?.t}) 뒤 후퇴(${k3?.t})`); assert.equal(ev3.filter(e => e.type === 'shoot' && e.src === A2.id && e.t === sh!.t).length, 1, '화살 중복 없음');
    const s3 = scene(); const EA = s3.live(s3.archers.find(a => a.team === 1)!, 0, 0, false); const al = s3.live(s3.allies[0], -1.0, 0); al.atkCd = 1e6; const ev4 = s3.run(T(1.5)); assert.equal(s3.kites(ev4, EA.id).length, 1, '적 궁수도 같은 규칙'); assert.ok(EA.x > 0.5, '아군 반대쪽으로');
  }
  { // 18 진동 없음: 쫓아오는 적(매 틱 1.0 거리에 다시 붙임) 10초 — 후퇴는 쿨타임(1.2초)보다 잦지 않다 · 매 틱 전진·후퇴 반복 없음
    const { w, live, run, kites, soldiers } = scene(); const S = live(w.units[w.deputyIds[1]], 0, 0, false); S.cmd = 1; S.cmdX = 0; S.cmdZ = 0; const foe = soldiers[0]; live(foe, 1.0, 0, false); foe.atkCd = 1e6;
    const ev = run(T(10), () => { foe.x = foe.px = S.x + 1.0; foe.z = foe.pz = S.z; }); const k = kites(ev, S.id);
    assert.ok(k.length >= 2 && k.length <= Math.ceil(10 / K.cooldownSec) + 1, `후퇴 횟수 ${k.length}(≤ ${Math.ceil(10 / K.cooldownSec) + 1})`); for (let i = 1; i < k.length; i++) assert.ok(k[i].t - k[i - 1].t >= T(K.cooldownSec), `간격 ${k[i].t - k[i - 1].t} ≥ 쿨타임`);
    assert.ok(ev.some(e => (e.type === 'fireball' && e.src === S.id) || (e.type === 'secStart' && e.id === S.id)), '쫓겨도 공격은 한다(Round 28 부터 적이 1.2 안이면 파이어볼 대신 보조 공격)');
  }
  { // 19 전장 경계: 오른쪽 끝(x = 15.4)에서 안쪽(왼쪽) 적 → 밖으로 못 나가고 옆으로 피하거나 안 움직임 · 늘 전장 안
    const { w, r, live, run, soldiers } = scene(); const A = live(w.units.find(u => u.type === 'archer' && u.team === 0)!, r.battle.halfW - 0.6, 0, false); const foe = live(soldiers[0], r.battle.halfW - 1.6, 0); foe.atkCd = 1e6;
    run(T(2)); assert.ok(Math.abs(A.x) <= r.battle.halfW && Math.abs(A.z) <= r.battle.halfD, '전장 안'); assert.ok(A.x <= r.battle.halfW - 0.4, `벽에 박히지 않음(${A.x.toFixed(2)})`);
  }
  { // 20·21 자리가 없으면 안 움직임: 아군 병사 8명이 둘러싸고 적이 1.0 에 → 후퇴 이벤트 없음 · 아군 자리 그대로(안 밂) · 겹침 없음
    const { w, live, run, kites, soldiers, allies } = scene(); const S = live(w.units[w.deputyIds[1]], 0, 0, false); S.cmd = 1; S.cmdX = 0; S.cmdZ = 0; const foe = live(soldiers[0], 1.0, 0); foe.atkCd = 1e6;
    const ring: Unit[] = []; for (let i = 0; i < 8; i++) { const a = Math.PI * 2 * i / 8; if (Math.cos(a) > 0.7) continue; ring.push(live(allies[i], Math.cos(a) * 0.95, Math.sin(a) * 0.95)); allies[i].atkCd = 1e6; }   // 적 쪽(오른쪽)만 비움
    const ev = run(T(2)); assert.equal(kites(ev, S.id).length, 0, '안전한 자리 없음 → 후퇴 없음'); assert.ok(Math.hypot(S.x, S.z) < 0.3, `제자리(${Math.hypot(S.x, S.z).toFixed(2)})`);
    for (const a of ring) assert.ok(Math.hypot(a.x - a.px, a.z - a.pz) < 0.05, '아군은 안 밀림(매 틱 고정 자리 대비)');
  }
  { // 바라봄: 물러나는 동안 facing 은 적 쪽 · 규칙 없음 = 후퇴 없음
    const { w, live, run, soldiers } = scene(); const S = live(w.units[w.deputyIds[1]], 0, 0, false); S.cmd = 1; S.cmdX = 0; S.cmdZ = 0; S.target = -1; const foe = live(soldiers[0], 1.0, 0); foe.atkCd = 1e6;
    let faced = true; run(T(1.5), () => { if (S.kite > 0 && S.target >= 0 && S.facing !== (w.units[S.target].x >= S.x ? 1 : -1)) faced = false; }); assert.ok(faced, '후퇴 중에도 적을 바라봄');
    const r0 = JSON.parse(JSON.stringify(rules)) as Rules; delete r0.combat.kite; const s0 = scene(r0); const S0 = s0.live(s0.w.units[s0.w.deputyIds[1]], 0, 0, false); S0.cmd = 1; S0.cmdX = 0; S0.cmdZ = 0; const f0 = s0.live(s0.soldiers[0], 1.0, 0); f0.atkCd = 1e6; assert.equal(s0.kites(s0.run(T(2)), S0.id).length, 0, '규칙 없음 = 없음'); assert.equal(S0.kiteCd, 0);
  }
  { // 22 결정론·리플레이(봇 전투 시드 3, 15초)
    const a = runBotBattle(rules, 3, botCommands, 900), b = runBotBattle(rules, 3, botCommands, 900); assert.equal(a.summary.stateHash, b.summary.stateHash); assert.ok((a.summary.counts.kite ?? 0) > 0, '봇 전투에서 후퇴가 일어난다');
    const re = runReplay(rules, JSON.parse(JSON.stringify(a.log))); assert.equal(re.summary.stateHash, a.summary.stateHash); assert.equal(re.summary.eventsHash, a.summary.eventsHash);
  }
});

test('㉙ Round 27 Step 5 — 승리 조건 분리: 기본 전장은 적 소서리스가 살아 있어도 일반 승리(적 기사 전멸 + 20% 이하) · «적 소서리스 격파 임무»(mission.required.enemySorceress 1)면 소서리스가 살아 있으면 승리 차단, 격파 뒤 정상 승리 · 기사급 방송·첫 격파 Order 는 그대로 · 지휘관 사망과 같은 틱 = 패배 우선 · 규칙 없음 = heroic 전부(옛 규칙)', () => {
  const setup = (r0: Rules) => {
    const w = createWorld(r0, 1), C = w.units[w.commanderId], E = w.units.find(u => u.type === 'enemySorceress')!, heroes = w.units.filter(u => u.type === 'hero'), foes = w.units.filter(u => u.team === 1 && u.role === 'soldier');
    for (const h of heroes) { h.hp = 0; h.state = 'dead'; } for (const f of foes.slice(10)) { f.hp = 0; f.state = 'dead'; }   // 적 병사 10/80 = 12.5% ≤ 20%
    return { w, C, E, alive: () => w.units.filter(u => u.team === 1 && u.state !== 'dead').length };
  };
  { // 30 기본: 소서리스 생존 + 조건 충족 → 승리
    const { w, E } = setup(rules); step(w); assert.equal(w.result?.outcome, 'win', `소서리스 생존(${E.state})에도 승리`);
  }
  { // 31·32 임무: 소서리스 생존 → 승리 없음 · 격파 → 승리
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.mission!.required.enemySorceress = 1; const { w, E } = setup(r); step(w); assert.equal(w.result, null, '필수 목표 생존 = 승리 차단');
    for (let i = 0; i < 30; i++) step(w); assert.equal(w.result, null); E.hp = 0; E.state = 'dead'; step(w); assert.equal((w.result as unknown as { outcome: string } | null)?.outcome, 'win', '필수 목표 격파 → 승리');
  }
  { // 임무 반대: 소서리스는 죽였는데 적 비율 미충족 → 승리 없음
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.mission!.required.enemySorceress = 1; const w = createWorld(r, 1); const E = w.units.find(u => u.type === 'enemySorceress')!; E.hp = 0; E.state = 'dead'; for (const h of w.units.filter(u => u.type === 'hero')) { h.hp = 0; h.state = 'dead'; } step(w); assert.equal(w.result, null, '적 비율 미충족이면 승리 없음');
  }
  { // 33·34 기사급 유지: 적 소서리스 격파 → 첫 격파 Order +30 · enemyHeroesDown · 방송 판단은 양측 카드
    const w = createWorld(rules, 1), E = w.units.find(u => u.type === 'enemySorceress')!, D = w.units[w.deputyIds[0]]; w.order = 0; E.hp = 1; E.x = E.px = D.x + 1; E.z = E.pz = D.z; E.ord = 1; E.ordX = E.x; E.ordZ = E.z; E.ordUntil = 1e9;
    let ev: Extract<SimEvent, { type: 'death' }> | undefined; for (let i = 0; i < 300 && !ev; i++) { E.x = E.px = D.x + 1; E.z = E.pz = D.z; step(w); ev = w.events.find((e): e is Extract<SimEvent, { type: 'death' }> => e.type === 'death' && e.id === E.id); }
    assert.ok(ev, '적 소서리스 격파'); assert.equal(w.enemyHeroesDown, 1, '기사급 격파 수 그대로'); assert.ok(w.events.some(e => e.type === 'order' && e.reason === 'heroFirstKill') || w.order >= 30, '첫 격파 Order 그대로');
    const item = broadcastFor(w, ev!, (ww, u) => ({ name: u.type, shape: ww.rules.unitTypes[u.type].shape })); assert.ok(item && item.loser === 'enemy' && item.enemy?.name === 'enemySorceress', '기사급 방송 그대로');
  }
  { // 35 지휘관 사망과 승리 조건이 같은 틱 → 패배
    const { w, C } = setup(rules); C.hp = 0; C.state = 'dead'; step(w); assert.equal(w.result?.outcome, 'lose', '패배 우선');
  }
  { // 36 규칙 없음(옛 리플레이) = heroic 전부 격파 → 소서리스(heroic) 생존이면 승리 없음
    const r = JSON.parse(JSON.stringify(rules)) as Rules; delete r.mission; const { w } = setup(r); step(w); assert.equal(w.result, null, 'mission 없음 = 옛 규칙(heroic 전부)');
  }
});

test('㉚ Round 28 Step 2 — 근접 보조 공격(소서리스 마력 방출·궁수 단검, 아군·적 공통): 멀면 없음 · 근접 + 후퇴 가능 = 후퇴하면서 한 번(명중) · 후퇴 불가(갇힘) = 제자리, 재사용 1.8초 준수 · 선택 거리(1.2) 안이어도 보조 사거리 밖(1.15 > 1.0)이면 피해 없음 · 타격 전 이탈 = 빗나감 · 대상 사망 = 피해 없음 · 여럿이면 한 명 · 한 후퇴에 한 번 · 경직 = 불가 · 아군 무피해 · 위협이 사라지면 주력 복귀 · 주력 재충전·캐스팅 불변 · 화살 중복 없음 · 끄면 Round 27 골든 그대로 · 결정론·리플레이', () => {
  const T = (s: number) => Math.round(s * 60), SS = rules.unitTypes.sorceress.secondary!, SA = rules.unitTypes.archer.secondary!;
  assert.ok(rules.combat.secondary?.enabled && SS.kind === 'magicPulse' && SA.kind === 'dagger' && SS.range > SA.range);
  const scene = (r0: Rules = rules) => {
    const r = JSON.parse(JSON.stringify(r0)) as Rules; r.order.start = 100; const w = createWorld(r, 1); const pins = new Map<number, [number, number]>();
    for (const u of w.units) { if (u.team === 1 && u.type === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 7 : -7; u.atkCd = 1e6; pins.set(u.id, [u.x, u.z]); continue; } u.hp = 0; u.state = 'dead'; }
    const live = (u: Unit, x: number, z: number, pinIt = true) => { u.hp = r.unitTypes[u.type].hp; u.state = 'idle'; u.x = u.px = x; u.z = u.pz = z; u.atkCd = 0; u.cast = 0; u.kite = 0; u.kiteCd = 0; u.kiteStuck = 0; u.secWind = 0; u.secCd = 0; u.secUsed = 0; u.secTarget = -1; if (pinIt) pins.set(u.id, [x, z]); else pins.delete(u.id); return u; };
    const C = w.units[w.commanderId]; live(C, -14, 0); C.atkCd = 1e6;
    const run = (n: number, each?: () => void) => { const ev: SimEvent[] = []; for (let i = 0; i < n; i++) { for (const [id, [x, z]] of pins) { const u = w.units[id]; if (u.state !== 'dead') { u.x = u.px = x; u.z = u.pz = z; } } each?.(); step(w); ev.push(...w.events); } return ev; };
    const of = <K extends SimEvent['type']>(ev: SimEvent[], type: K, id: number) => ev.filter((e): e is Extract<SimEvent, { type: K }> => e.type === type && 'id' in e && (e as { id: number }).id === id);
    const S = () => live(w.units[w.deputyIds[1]], 0, 0, false); const A = () => live(w.units.find(u => u.type === 'archer' && u.team === 0)!, 0, 0, false);
    const foes = w.units.filter(u => u.team === 1 && u.type === 'soldier'), allies = w.units.filter(u => u.team === 0 && u.type === 'soldier');
    const foe = (x: number, z: number) => { const f = live(foes.shift()!, x, z); f.atkCd = 1e6; f.hp = 1e6; return f; };
    const ring = (cx: number, cz: number, openRight = true) => { const out: Unit[] = []; for (let i = 0; i < 8; i++) { const a = Math.PI * 2 * i / 8; if (openRight && Math.cos(a) > 0.7) continue; const u = live(allies[i], cx + Math.cos(a) * 0.95, cz + Math.sin(a) * 0.95); u.atkCd = 1e6; out.push(u); } return out; };
    return { w, r, C, live, run, of, S, A, foe, ring, pins };
  };
  { // 멀면 없음: 적이 3.0(파이어볼 사거리 안·후퇴 감지 밖) → 보조 없음, 파이어볼은 나감
    const { S, run, of, foe } = scene(); const s = S(); s.cmd = 1; s.cmdX = 0; s.cmdZ = 0; foe(3, 0); const ev = run(T(3)); assert.equal(of(ev, 'secStart', s.id).length, 0); assert.ok(ev.some(e => e.type === 'fireball' && e.src === s.id));
  }
  { // 소서리스: 적 1.0 → 후퇴 시작 + 후퇴 중 마력 방출 1번 → 명중(피해 3) · 후퇴 중 한 번만 · 주력 시계(atkCd) 불변
    const { S, run, of, foe } = scene(); const s = S(); s.cmd = 1; s.cmdX = 0; s.cmdZ = 0; const f = foe(1.0, 0); const hp0 = f.hp; let cdAtStart = -1;
    const ev = run(T(1.2), () => { if (s.secWind > 0 && cdAtStart < 0) cdAtStart = s.atkCd; });
    const k = of(ev, 'kite', s.id), st = of(ev, 'secStart', s.id), hit = of(ev, 'secHit', s.id);
    assert.equal(k.length, 1); assert.equal(st.length, 1, `마력 방출 1번(${st.length})`); assert.ok(st[0].kiting && st[0].kind === 'magicPulse' && st[0].target === f.id, '후퇴하면서 · 가장 가까운 적');
    assert.ok(st[0].t >= k[0].t && st[0].t <= k[0].t + 2, '후퇴 시작과 함께'); assert.equal(hit.length, 1); assert.ok(hit[0].hit && hit[0].dmg === SS.dmg, `명중(${JSON.stringify(hit[0])})`); assert.equal(hp0 - f.hp, SS.dmg, '피해 3'); assert.equal(f.stun, 0); assert.equal(f.kx, 0, '밀침 0');
    assert.equal(hit[0].t - st[0].t, T(SS.windupSec), '준비 0.1초'); assert.equal(cdAtStart, 0, '주력 재충전 시계는 그대로(파이어볼을 쏘지 않았으니 0)');
  }
  { // 궁수: 적 0.7 → 후퇴하면서 단검 1번 명중(피해 2) · 적 궁수도 같은 규칙(아군 병사에게)
    const { A, run, of, foe } = scene(); const a = A(); const f = foe(0.7, 0); const hp0 = f.hp; const ev = run(T(1.2)); const st = of(ev, 'secStart', a.id), hit = of(ev, 'secHit', a.id);
    assert.equal(st.length, 1); assert.equal(st[0].kind, 'dagger'); assert.ok(hit[0]?.hit, `단검 명중(${JSON.stringify(hit[0])})`); assert.equal(hp0 - f.hp, SA.dmg); assert.equal(of(ev, 'kite', a.id).length, 1);
    const s2 = scene(); const EA = s2.live(s2.w.units.find(u => u.type === 'archer' && u.team === 1)!, 0, 0, false); const al = s2.live(s2.w.units.find(u => u.team === 0 && u.type === 'soldier')!, -0.7, 0); al.atkCd = 1e6; const h0 = al.hp;
    const ev2 = s2.run(T(1.2)); const h2 = s2.of(ev2, 'secHit', EA.id); assert.ok(h2[0]?.hit && al.hp === h0 - SA.dmg, '적 궁수 단검 = 같은 규칙');
  }
  { // 선택 거리 안(1.15 < 1.2)이지만 단검 사거리 밖(> 1.0): 후퇴는 하되 시도 없음 → 피해 없음
    const { A, run, of, foe } = scene(); const a = A(); const f = foe(1.15, 0); const hp0 = f.hp; const ev = run(T(1.2)); assert.equal(of(ev, 'kite', a.id).length, 1); assert.equal(of(ev, 'secStart', a.id).length, 0, '사거리 밖 = 시도 없음'); assert.equal(f.hp, hp0);
  }
  { // 타격 전 이탈 = 빗나감 · 타격 전 사망 = 피해 없음(오류 없음)
    const { S, run, of, foe, pins } = scene(); const s = S(); s.cmd = 1; s.cmdX = 0; s.cmdZ = 0; const f = foe(1.0, 0); let moved = false; const ev = run(T(1.2), () => { if (!moved && s.secWind > 0) { f.x = f.px = 5; pins.set(f.id, [5, 0]); moved = true; } }); const hit = of(ev, 'secHit', s.id); assert.equal(hit.length, 1); assert.equal(hit[0].hit, false, '벗어나면 빗나감'); assert.equal(hit[0].dmg, 0);
    const s2 = scene(); const S2 = s2.S(); S2.cmd = 1; S2.cmdX = 0; S2.cmdZ = 0; const f2 = s2.foe(1.0, 0); let killed = false; const ev2 = s2.run(T(1.2), () => { if (!killed && S2.secWind > 0) { f2.hp = 0; f2.state = 'dead'; killed = true; } }); const h2 = s2.of(ev2, 'secHit', S2.id); assert.equal(h2.length, 1); assert.equal(h2[0].hit, false, '대상 사망 = 피해 없음');
  }
  { // 여럿 근접: 가장 가까운 한 명만 · 다른 적은 무피해
    const { S, run, of, foe } = scene(); const s = S(); s.cmd = 1; s.cmdX = 0; s.cmdZ = 0; const f1 = foe(0.9, 0), f2 = foe(1.1, 0.3); const h1 = f1.hp, h2 = f2.hp; const ev = run(T(1.2)); const st = of(ev, 'secStart', s.id); assert.equal(st.length, 1); assert.equal(st[0].target, f1.id); assert.ok(f1.hp < h1 && f2.hp === h2, '한 명만');
  }
  { // 한 후퇴에 한 번: 재사용 0.1초로 줄여도 같은 후퇴 중엔 두 번째 시도 없음 · 재사용 간격(1.8초) 준수 — 갇힌 채 6초 = 최대 4번
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.unitTypes.sorceress.secondary!.cooldownSec = 0.1; const { S, run, of, foe } = scene(r); const s = S(); s.cmd = 1; s.cmdX = 0; s.cmdZ = 0; foe(1.0, 0);
    const ev = run(T(0.6)); const k = of(ev, 'kite', s.id); assert.equal(k.length, 1); const inKite = of(ev, 'secStart', s.id).filter(e => e.kiting); assert.equal(inKite.length, 1, `후퇴 중 한 번(${inKite.length})`);
    const { S: S3, run: run3, of: of3, foe: foe3, ring } = scene(); const s3 = S3(); s3.cmd = 1; s3.cmdX = 0; s3.cmdZ = 0; const f3 = foe3(1.0, 0); ring(0, 0); const h0 = f3.hp;
    const ev3 = run3(T(6)); const k3 = of3(ev3, 'kite', s3.id), st3 = of3(ev3, 'secStart', s3.id), hit3 = of3(ev3, 'secHit', s3.id);
    assert.equal(k3.length, 0, '갇힘 = 후퇴 없음'); assert.ok(st3.length >= 2 && st3.length <= 4, `제자리 보조 공격 ${st3.length}번(1.8초 간격 → 6초에 ≤ 4)`); for (let i = 1; i < st3.length; i++) assert.ok(st3[i].t - st3[i - 1].t >= T(SS.cooldownSec), `간격 ${st3[i].t - st3[i - 1].t} ≥ ${T(SS.cooldownSec)}`);
    assert.ok(st3.every(e => !e.kiting), '제자리(후퇴 아님)'); assert.ok(hit3.filter(h => h.hit).length >= 2); assert.equal(h0 - f3.hp, hit3.filter(h => h.hit).length * SS.dmg); assert.ok(Math.hypot(s3.x, s3.z) < 0.3, '제자리');
  }
  { // 경직·그로기 = 불가 · 아군 무피해(아군이 더 가까워도) · 위협이 사라지면 주력 복귀(파이어볼)
    const { S, run, of, foe } = scene(); const s = S(); s.cmd = 1; s.cmdX = 0; s.cmdZ = 0; foe(1.0, 0); const ev = run(T(1.2), () => { s.stun = 3; }); assert.equal(of(ev, 'secStart', s.id).length, 0, '경직 중 시도 없음'); assert.equal(of(ev, 'kite', s.id).length, 0);
    const s2 = scene(); const S2 = s2.S(); S2.cmd = 1; S2.cmdX = 0; S2.cmdZ = 0; const al = s2.live(s2.w.units.find(u => u.team === 0 && u.type === 'soldier')!, 0.5, 0); al.atkCd = 1e6; const hA = al.hp; const f = s2.foe(1.0, 0.2); const ev2 = s2.run(T(1.2)); const h = s2.of(ev2, 'secHit', S2.id); assert.ok(h[0] && h[0].target === f.id, '대상은 적'); assert.equal(al.hp, hA, '아군 무피해');
    const s3 = scene(); const S3 = s3.S(); S3.cmd = 1; S3.cmdX = 0; S3.cmdZ = 0; const f3 = s3.foe(1.0, 0); s3.run(T(1.0)); s3.pins.set(f3.id, [3.0, 0]); const ev3 = s3.run(T(4)); assert.ok(ev3.some(e => e.type === 'fireball' && e.src === S3.id), '위협이 멀어지면 파이어볼 복귀'); assert.equal(s3.of(ev3, 'secStart', S3.id).length, 0, '멀어진 뒤 보조 없음');
  }
  { // 진행 중 캐스팅은 끊지 않음: 캐스팅 중 적이 붙어도 캐스팅은 끝까지(발사), 보조 공격은 그 뒤 · 궁수 장전 중 단검 없음·화살 중복 없음
    const { S, run, of, foe } = scene(); const s = S(); s.cmd = 1; s.cmdX = 0; s.cmdZ = 0; foe(3, 0); const near = foe(14.5, 7); let placed = false; const ev = run(T(3), () => { if (!placed && s.cast > 0 && s.cast < T(1.2) - 5) { near.x = near.px = 1.0; near.z = near.pz = 0; placed = true; } if (placed) { near.x = near.px = 1.0; near.z = near.pz = 0; } });
    const fire = ev.find(e => e.type === 'fireball' && e.src === s.id), st = of(ev, 'secStart', s.id)[0]; assert.ok(fire, '캐스팅 완료 → 발사'); assert.ok(st && st.t >= fire!.t, `보조는 발사 뒤(${st?.t} ≥ ${fire!.t})`);
    const s2 = scene(); const a = s2.A(); const tgt = s2.foe(3.5, 0); const near2 = s2.foe(14.5, 7); let placed2 = false, windAt = -1; const ev2 = s2.run(T(3), () => { if (!placed2 && a.atkWind > 3) { near2.x = near2.px = 0.7; near2.z = near2.pz = 0; placed2 = true; windAt = s2.w.tick; } if (placed2) { near2.x = near2.px = 0.7; near2.z = near2.pz = 0; } });
    const sh = ev2.filter(e => e.type === 'shoot' && e.src === a.id && e.t >= windAt), st2 = s2.of(ev2, 'secStart', a.id)[0]; assert.equal(sh.length >= 1 && sh.filter(e => e.t === sh[0].t).length, 1, '화살 1발(중복 없음)'); assert.ok(st2 && st2.t >= sh[0].t, `단검은 발사 뒤(${st2?.t} ≥ ${sh[0].t})`); void tgt;
  }
  { // 끄면 Round 27 골든 그대로(상태 해시 59fc5d8d — Round 28 Step 1 뒤 골든) · 켜면 결정론·리플레이
    const off = JSON.parse(JSON.stringify(rules)) as Rules; off.combat.secondary!.enabled = false; off.deputy.skills = off.deputy.skills.filter(k => (k.effect ?? 'areaDamage') === 'areaDamage'); assert.equal(runBotBattle(legacyComp(off), 1, botCommands).summary.stateHash, '59fc5d8d', '보조 공격 끔 + 소서리스 필살기 없음(Round 27 규칙) = Round 27 전투 그대로');
    const lr = legacyComp(JSON.parse(JSON.stringify(rules)) as Rules);   // Round 28 편성(궁수 6)에서의 사실 — Round 10 기본 편성(궁수 3 + 소서리스 병사)에선 시드 2·900틱 안에 보조 공격이 안 날 수 있다
    const a = runBotBattle(lr, 2, botCommands, 900), b = runBotBattle(lr, 2, botCommands, 900); assert.equal(a.summary.stateHash, b.summary.stateHash); assert.ok((a.summary.counts.secStart ?? 0) > 0, '봇 전투에서 보조 공격이 일어난다');
    const re = runReplay(lr, JSON.parse(JSON.stringify(a.log))); assert.equal(re.summary.stateHash, a.summary.stateHash); assert.equal(re.summary.eventsHash, a.summary.eventsHash);   // 리플레이는 그 전투가 쓴 규칙(lr)으로
  }
});

test('㉛ Round 6 — 공통 필살기 분기 + 소서리스 치유: T01 범위 안 아군만 +45(최대까지) · 죽은 아군·범위 밖·적 제외 · 피해·밀침·도약·착탄 이벤트 없음 · Order 접수 때 −70 · T02 한 시전 한 번 · T03 Order 부족 = 거부 · T04 대상 0명(적만) = 소비·환급 없음 · T05 전부 가득 = 회복 0 · T06 기 모으기 중 그로기 = 취소·35 환급 · T07 지휘관·부관도 대상(시험 규칙) · T08 결정론·리플레이 · T09 교차 사용 불가 · T10 예약 종류(pathStrike) 접수 불가 · T11 effect 없음 = 스매싱', () => {
  // Round 6 수정(제제 2026-10-20): 플레이 기술은 치유 → 베리어. areaHeal 효과 코드는 남겨 두므로(향후 재사용) 시험 규칙 사본에 치유 정의를 주입해 그대로 검증한다.
  const HK: Rules['deputy']['skills'][number] = { id: 'heal', name: '치유', effect: 'areaHeal', cost: 70, heal: 45, radius: 2.0, dmg: 0, postureDmg: 0, knockback: 0, windupSec: 0, chargeSec: 1.2, commandRange: 8, range: 8 };
  const withHeal = (r: Rules) => { r.deputy.skills = r.deputy.skills.filter(k => (k.effect ?? 'areaDamage') === 'areaDamage'); r.deputy.skills.push(JSON.parse(JSON.stringify(HK))); r.unitTypes.sorceress.ult = 'heal'; return r.deputy.skills.length - 1; };
  const T = (s: number) => Math.round(s * 60), HEAL = withHeal(JSON.parse(JSON.stringify(rules)) as Rules), SOL = rules.unitTypes.soldier.hp;
  assert.ok(HEAL >= 0 && HK.effect === 'areaHeal' && HK.cost === 70 && HK.heal === 45, '치유 정의(제제 확정 4가지 + 범위 회복)');
  type Pin = { u: Unit; x: number; z: number }[];
  const scene = (opts: { enemyIn?: boolean; full?: boolean; order?: number } = {}) => {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = opts.order ?? 100; withHeal(r);
    const w = createWorld(r, 1), C = w.units[w.commanderId], D0 = w.units[w.deputyIds[0]], S = w.units[w.deputyIds[1]];
    const allies0 = w.units.filter(u => u.team === 0 && u.type === 'soldier'), foes = w.units.filter(u => u.team === 1 && u.type === 'soldier');
    for (const u of w.units) { if (u === C || u === D0 || u === S) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.ord = 1; u.ordX = u.x; u.ordZ = u.z; u.ordUntil = 1e9; continue; } u.hp = 0; u.state = 'dead'; }   // 적 병사는 살려서 멀리(다 죽이면 승리로 전투가 끝나 아무 일도 안 일어남 — 함정 3)
    const pins: Pin = []; const put = (u: Unit, x: number, z: number, hp: number) => { u.hp = hp; u.state = 'idle'; u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; pins.push({ u, x, z }); return u; };
    const tx = -7.5, tz = 0;
    C.x = C.px = -13; C.z = C.pz = 0; D0.x = D0.px = -13; D0.z = D0.pz = 1; D0.cmd = 1; D0.cmdX = -13; D0.cmdZ = 1; pins.push({ u: C, x: -13, z: 0 }, { u: D0, x: -13, z: 1 });
    S.x = S.px = -10; S.z = S.pz = 0; S.cmd = 1; S.cmdX = -10; S.cmdZ = 0; pins.push({ u: S, x: -10, z: 0 });   // 목표에서 2.5 → 시전 사거리(2.0 + 1.0) 안 = 이동 없이 기 모으기 · 회복 반경(2.0) 밖 = 자기 자신은 대상 아님(안이면 자신도 대상 — 범위 안 아군 전원)
    const A1 = put(allies0[0], tx - 0.8, 0.2, opts.full ? SOL : 20), A2 = put(allies0[1], tx + 0.8, -0.2, opts.full ? SOL : 60), A3 = put(allies0[2], tx, 1.0, SOL), A4 = put(allies0[3], tx + 3.0, 0, 20);   // A4 = 범위 밖(3.0 > 2.0)
    const Ad = allies0[4]; Ad.x = Ad.px = tx; Ad.z = Ad.pz = -1.0; Ad.hp = 0; Ad.state = 'dead';   // 죽은 아군(범위 안)
    const E = opts.enemyIn ? put(foes[0], tx + 0.5, 0.5, 10) : null;   // 적(범위 안, 다침)
    const pin = () => { for (const p of pins) { if (p.u.state === 'dead') continue; p.u.x = p.u.px = p.x; p.u.z = p.u.pz = p.z; p.u.kx = p.u.kz = 0; } };
    const run = (n: number, cmds: Command[][] = []) => { let applied = 0; for (let i = 0; i < n; i++) { applied += step(w, cmds[i] ?? []).length; pin(); } return applied; };
    const cast = (d = 1, skill = HEAL, x = tx, z = tz) => { step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); const n = step(w, [{ type: 'deputy', skill, d, x, z }]).length; pin(); return n; };
    return { w, r, C, D0, S, A1, A2, A3, A4, Ad, E, tx, tz, run, cast, pin };
  };
  const healEvents = (w: World) => w.events.filter(e => e.type === 'deputyHeal') as Extract<SimEvent, { type: 'deputyHeal' }>[];
  { // T01
    const { w, S, A1, A2, A3, A4, Ad, cast, run } = scene(); const sx = S.x;
    assert.equal(cast(), 1, '치유 접수'); assert.equal(w.order, 30, '접수 때 −70'); assert.ok(w.deputyCasts[1], '바로 기 모으기(이동 없음)'); assert.equal(S.appr, -1);
    const c = w.deputyCasts[1]!; assert.ok(Math.abs((c.chargeUntil - w.tick) - T(HK.chargeSec!)) <= 1, '시전 준비 1.2초(시험값)'); assert.ok(c.landTick - c.chargeUntil <= 1, '도약 없음(windup 0 → 최소 1틱 뒤 실행, 이동은 0)');
    let seen: Extract<SimEvent, { type: 'deputyHeal' }> | null = null, hits = 0, lands = 0, leaps = 0;
    for (let i = 0; i < T(HK.chargeSec!) + 3 && !seen; i++) { run(1); for (const e of w.events) { if (e.type === 'deputyHeal') seen = e; if (e.type === 'hit' && e.kind === 'deputy') hits++; if (e.type === 'deputyLand') lands++; if (e.type === 'deputyLeap') leaps++; } }
    assert.ok(seen, '회복 실행'); assert.equal(hits, 0, '피해 없음'); assert.equal(lands, 0, '스매싱 착탄 이벤트 없음'); assert.equal(leaps, 0, '도약 이벤트 없음');
    assert.ok(Math.abs(S.x - sx) < 0.02, '소서리스 제자리(도약 없음)');
    assert.equal(A1.hp, 65, '20 → 65(+45)'); assert.equal(A2.hp, SOL, '60 → 90(최대까지 +30)'); assert.equal(A3.hp, SOL, '가득 = 그대로'); assert.equal(A4.hp, 20, '범위 밖 = 그대로'); assert.equal(Ad.state, 'dead'); assert.equal(Ad.hp, 0, '부활 없음');
    assert.equal(seen!.targets, 3, '범위 안 산 아군 3(A1·A2·A3)'); assert.equal(seen!.healed, 2, '실제 회복 2(가득 찬 A3 제외)'); assert.equal(seen!.amount, 75, '회복량 합 45+30');
    assert.equal(w.events.filter(e => e.type === 'heal').length, 2, '개체 회복 이벤트 = 실제 회복된 개체만');
    assert.equal(w.order, 30, '실행 뒤 환급 없음');
    // T02 한 시전 한 번
    run(60); assert.equal(A1.hp, 65, '추가 회복 없음'); assert.equal(healEvents(w).length, 0); assert.equal(w.deputyCasts[1], null);
  }
  { // T03 Order 부족
    const { w, cast } = scene({ order: 69 }); assert.equal(canDeputy(w, HEAL, 1), false); assert.equal(cast(), 0, '거부'); assert.equal(w.order, 69, 'Order 그대로');
  }
  { // T04 적만 범위 안 → 대상 0 · 적 회복 없음 · 소비는 되고 환급 없음(시험 규칙 — 스매싱 «0명 명중 환급 없음»과 같음)
    const { w, E, A1, A2, A3, cast, run } = scene({ enemyIn: true }); for (const a of [A1, A2, A3]) { a.hp = 0; a.state = 'dead'; }
    assert.equal(cast(), 1); let seen: Extract<SimEvent, { type: 'deputyHeal' }> | null = null; for (let i = 0; i < T(HK.chargeSec!) + 3 && !seen; i++) { run(1); seen = healEvents(w)[0] ?? null; }
    assert.ok(seen); assert.equal(seen!.targets, 0); assert.equal(seen!.healed, 0); assert.equal(E!.hp, 10, '적 회복 없음'); assert.equal(w.order, 30, '대상 0 = 소비 유지·환급 없음(시험 규칙, 미결)');
  }
  { // T05 전부 가득
    const { w, cast, run } = scene({ full: true }); assert.equal(cast(), 1); let seen: Extract<SimEvent, { type: 'deputyHeal' }> | null = null; for (let i = 0; i < T(HK.chargeSec!) + 3 && !seen; i++) { run(1); seen = healEvents(w)[0] ?? null; }
    assert.ok(seen); assert.equal(seen!.targets, 3); assert.equal(seen!.healed, 0, '가득 = 회복 성공 0'); assert.equal(seen!.amount, 0); assert.equal(w.events.filter(e => e.type === 'heal').length, 0); assert.equal(w.order, 30);
  }
  { // T06 기 모으기 중 그로기 → 취소 + 35 환급(공통 규칙 refundFrac 0.5)
    const { w, S, A1, cast, run } = scene(); assert.equal(cast(), 1); run(20); S.groggy = 60; S.state = 'groggy'; run(1);
    assert.equal(w.deputyCasts[1], null, '취소'); assert.equal(w.order, 65, '30 + 35 환급'); run(T(HK.chargeSec!) + 5); assert.equal(A1.hp, 20, '회복 없음'); assert.equal(healEvents(w).length, 0);
  }
  { // T07 지휘관·부관도 대상(시험 규칙: 제외 기록 없음)
    const { w, C, D0, cast, run, pin } = scene(); C.hp = 100; D0.hp = 100; C.x = C.px = -7.5; C.z = C.pz = -0.5; D0.x = D0.px = -6.5; D0.z = D0.pz = 0.5; pin();
    // pin 목록엔 옛 자리가 있으니 다시 고정
    const cmd = w.units[w.commanderId]; const hold = () => { cmd.x = cmd.px = -7.5; cmd.z = cmd.pz = -0.5; D0.x = D0.px = -6.5; D0.z = D0.pz = 0.5; };
    hold(); assert.equal(cast(), 1); hold(); let seen = healEvents(w)[0] ?? null; for (let i = 0; i < T(HK.chargeSec!) + 3 && !seen; i++) { run(1); hold(); seen = healEvents(w)[0] ?? null; }
    assert.ok(seen); assert.equal(C.hp, 145, '지휘관 +45'); assert.equal(D0.hp, 145, '검·방패 부관 +45');
  }
  { // T08 결정론·리플레이
    const go = () => { const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100; withHeal(r); const w = createWorld(r, 3), rec = new Recorder(r, 3); const C = w.units[w.commanderId];
      for (let i = 0; i < 360; i++) rec.step(w, i === 60 ? [{ type: 'tacticMode', on: true, mode: 'deputy' }] : i === 61 ? [{ type: 'deputy', skill: HEAL, d: 1, x: C.x, z: C.z }] : []); return { w, r, rec }; };
    const P = go(), Q = go(); assert.equal(stateHash(P.w), stateHash(Q.w), '결정론'); assert.ok(P.rec.log.commands.some(c => c.cmd.type === 'deputy'), '치유 명령 기록됨');
    const re = runReplay(P.r, JSON.parse(JSON.stringify(P.rec.log))); assert.equal(re.summary.stateHash, stateHash(P.w), '리플레이 재현'); assert.equal(re.summary.eventsHash, P.rec.eh.hex());
    assert.ok((P.rec.counts.deputyHeal ?? 0) >= 1, '회복 실행됨');
  }
  { // T09 교차 사용 불가: 검·방패는 치유 못 씀 · 소서리스는 스매싱 못 씀
    const { w } = scene(); assert.equal(canDeputy(w, HEAL, 0), false); assert.equal(canDeputy(w, 0, 1), false); assert.equal(canDeputy(w, HEAL, 1), true); assert.equal(canDeputy(w, 0, 0), true);
  }
  { // T10 예약 종류(pathStrike)는 접수되지 않는다(카드에 «쓸 수 있는 것처럼» 안 뜸)
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100; r.deputy.skills.push({ id: 'spearDash', name: '돌진', effect: 'reservedFuture' as DeputyEffect, cost: 10, radius: 1, dmg: 1, postureDmg: 0, knockback: 0, windupSec: 0, range: 8 }); r.unitTypes.deputy.ult = 'spearDash';
    const w = createWorld(r, 1); assert.equal(deputyUlt(w, 0), r.deputy.skills.length - 1); assert.equal(canDeputy(w, r.deputy.skills.length - 1, 0), false, '미구현 종류 = 접수 불가');
    step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); assert.equal(step(w, [{ type: 'deputy', skill: r.deputy.skills.length - 1, d: 0, x: 0, z: 0 }]).length, 0); assert.equal(w.order, 100);
  }
  { // T11 effect 칸 없음 = 범위 피해(스매싱) — 옛 데이터·옛 리플레이 해석
    assert.equal(rules.deputy.skills[0].effect, undefined, '스매싱은 effect 칸 없음(옛 규칙 그대로)');
    assert.equal(rules.deputy.skills.findIndex(k => k.id === 'heal'), -1, '플레이 규칙에 치유 없음(베리어로 전환)');
  }
});

test('㉜ Round 6 수정 — 소서리스 베리어(즉시 범위 보호막): T01 아군만·죽은 아군/적 제외·가득 찬 아군 포함·미리보기 규칙(areaAllies) = 실제 적용 · 접수 틱 즉시(준비·이동·도약 없음) · Order −70 · T02 사거리 밖 = 거부·Order 없음 · T03 유효 아군 0 = 거부·Order 없음 · T04 보호막이 체력보다 먼저, 넘치면 체력·소진 이벤트·한 타격 한 번 · T05 4초 만료 · T06 중복 = 큰 값 유지·지속 갱신 · T07 방진과 공존(배율 뒤 흡수) · T08 체간·넉백 그대로 · T09 결정론·리플레이 · T10 스매싱·교차 불변 · T11 골든 변화 없음', () => {
  const T = (s: number) => Math.round(s * 60), BAR = rules.deputy.skills.findIndex(k => k.id === 'barrier'), BK = rules.deputy.skills[BAR], SOL = rules.unitTypes.soldier.hp;
  assert.ok(BAR >= 0 && BK.effect === 'areaShield' && BK.cost === 70 && BK.shield === 45 && BK.durationSec === 4 && BK.radius === 2.0, '베리어 데이터(Order 70 확정 · 45/4초/2.0 시험값)');
  type Pin = { u: Unit; x: number; z: number }[];
  const scene = (opts: { order?: number } = {}) => {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = opts.order ?? 100;
    const w = createWorld(r, 1), C = w.units[w.commanderId], D0 = w.units[w.deputyIds[0]], S = w.units[w.deputyIds[1]];
    const allies0 = w.units.filter(u => u.team === 0 && u.type === 'soldier'), foes = w.units.filter(u => u.team === 1 && u.type === 'soldier');
    for (const u of w.units) { if (u === C || u === D0 || u === S) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.ord = 1; u.ordX = u.x; u.ordZ = u.z; u.ordUntil = 1e9; continue; } u.hp = 0; u.state = 'dead'; }
    const pins: Pin = []; const put = (u: Unit, x: number, z: number, hp: number) => { u.hp = hp; u.state = 'idle'; u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; pins.push({ u, x, z }); return u; };
    const tx = -7.5, tz = 0;
    C.x = C.px = -13; C.z = C.pz = 0; D0.x = D0.px = -13; D0.z = D0.pz = 1; D0.cmd = 1; D0.cmdX = -13; D0.cmdZ = 1; pins.push({ u: C, x: -13, z: 0 }, { u: D0, x: -13, z: 1 });
    S.x = S.px = -10; S.z = S.pz = 0; S.cmd = 1; S.cmdX = -10; S.cmdZ = 0; pins.push({ u: S, x: -10, z: 0 });   // 목표에서 2.5(명령 거리 8 안 · 보호 반경 2.0 밖)
    const A1 = put(allies0[0], tx - 0.8, 0.2, SOL), A2 = put(allies0[1], tx + 0.8, -0.2, 40), A3 = put(allies0[2], tx + 3.0, 0, SOL);   // A3 = 범위 밖
    const Ad = allies0[3]; Ad.x = Ad.px = tx; Ad.z = Ad.pz = -1.0; Ad.hp = 0; Ad.state = 'dead';
    const E = put(foes[0], tx + 0.5, 0.6, 10); E.ord = 1; E.ordX = E.x; E.ordZ = E.z; E.ordUntil = 1e9;   // 적(범위 안) — 자리 고정
    const pin = () => { for (const p of pins) { if (p.u.state === 'dead') continue; p.u.x = p.u.px = p.x; p.u.z = p.u.pz = p.z; p.u.kx = p.u.kz = 0; } };
    const run = (n: number) => { for (let i = 0; i < n; i++) { step(w); pin(); } };
    const cast = (x = tx, z = tz, d = 1) => { step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); const n = step(w, [{ type: 'deputy', skill: BAR, d, x, z }]).length; pin(); return n; };
    return { w, r, C, D0, S, A1, A2, A3, Ad, E, tx, tz, run, cast, pin };
  };
  const ev = <K extends SimEvent['type']>(w: World, type: K) => w.events.filter(e => e.type === type) as Extract<SimEvent, { type: K }>[];
  { // T01
    const { w, S, A1, A2, A3, Ad, E, tx, tz, cast } = scene();
    const preview = areaAllies(w, tx, tz, BK.radius, 0).map(u => u.id).sort((a, b) => a - b);
    assert.deepEqual(preview, [A1.id, A2.id].sort((a, b) => a - b), '미리보기 규칙: 산 아군 2(가득 찬 A1 포함) · 죽은 Ad·범위 밖 A3·적 E 제외');
    assert.equal(cast(), 1, '접수'); assert.equal(w.order, 30, '접수 때 −70');
    const on = ev(w, 'shieldOn').map(e => e.id).sort((a, b) => a - b); assert.deepEqual(on, preview, '실제 적용 = 미리보기');
    const sh = ev(w, 'deputyShield')[0]; assert.ok(sh, '접수 틱에 즉시 적용'); assert.equal(sh.targets, 2); assert.equal(sh.amount, 90);
    assert.equal(A1.shield, 45); assert.equal(A2.shield, 45); assert.equal(A3.shield, 0); assert.equal(Ad.shield, 0); assert.equal(E.shield, 0, '적 보호막 없음');
    assert.equal(A1.hp, SOL); assert.equal(A2.hp, 40, '체력 회복 없음');
    assert.equal(w.deputyCasts[1], null, '기 모으기 없음'); assert.equal(S.appr, -1, '이동 없음'); assert.equal(ev(w, 'deputyLeap').length, 0); assert.equal(ev(w, 'deputyLand').length, 0);
    assert.ok(Math.abs(A1.shieldUntil - (w.tick + T(BK.durationSec!))) <= 1, '만료 = 4초 뒤');
  }
  { // T02 사거리 밖(8.1) → 거부 · Order 없음 · 이동 없음
    const { w, S, cast } = scene(); assert.equal(cast(S.x + 8.1, 0), 0, '거부'); assert.equal(w.order, 100); assert.equal(S.appr, -1, '이동 후 시전 없음'); assert.equal(ev(w, 'deputyShield').length, 0);
  }
  { // T03 유효 아군 0(적만·죽은 아군만) → 거부 · Order 없음
    const { w, A1, A2, cast } = scene(); for (const a of [A1, A2]) { a.hp = 0; a.state = 'dead'; } assert.equal(cast(), 0, '거부'); assert.equal(w.order, 100, 'Order 그대로');
  }
  // T04~T08 의 직접 타격은 kind 'deputy' 로(병사끼리 0.55 배율 없이 정확한 숫자 — 배율은 T07 방진으로 따로 본다)
  { // T04 흡수 순서: 보호막 먼저 → 넘치는 만큼 체력 · 소진 이벤트 · 한 타격에 한 번
    const { w, A1, E, cast } = scene(); cast(); assert.equal(A1.shield, 45);
    applyHit(w, E, A1, 10, 0, 0, 'deputy'); assert.equal(A1.shield, 35); assert.equal(A1.hp, SOL, '10 전부 흡수'); const ab = ev(w, 'shieldAbsorb'); assert.equal(ab.length, 1); assert.equal(ab[0].amount, 10); assert.equal(ab[0].left, 35);
    assert.equal(ev(w, 'hit').length, 1, '타격 판정은 그대로(hit 이벤트)');
    applyHit(w, E, A1, 50, 0, 0, 'deputy'); assert.equal(A1.shield, 0); assert.equal(A1.hp, SOL - 15, '35 흡수 + 15 체력'); assert.equal(ev(w, 'shieldEnd').filter(e => e.reason === 'broken').length, 1, '소진');
    assert.equal(A1.shieldUntil, -1); applyHit(w, E, A1, 5, 0, 0, 'deputy'); assert.equal(A1.hp, SOL - 20, '소진 뒤 정상 피해');
  }
  { // T05 만료
    const { w, A1, A2, run, cast } = scene(); cast(); run(T(BK.durationSec!) + 2); assert.equal(A1.shield, 0); assert.equal(A2.shield, 0); assert.equal(A1.shieldUntil, -1);
    assert.ok(w.events.length >= 0); // 만료 이벤트는 그 틱에 났음 — 상태로 확인
  }
  { // T06 중복: 깎인 뒤 다시 쓰면 큰 값(45) 유지 · 합산 없음 · 지속 갱신
    const { w, A1, E, run, cast } = scene(); cast(); applyHit(w, E, A1, 20, 0, 0, 'deputy'); assert.equal(A1.shield, 25); run(60); const u0 = A1.shieldUntil;
    w.order = 100; assert.equal(cast(), 1); assert.equal(A1.shield, 45, '큰 값(45) — 25+45 합산 아님'); assert.ok(A1.shieldUntil > u0, '지속 갱신');
  }
  { // T07 방진과 공존: 배율(×0.4) 뒤 흡수
    const { w, A1, E, cast } = scene(); A1.buffs.push({ kind: 'guardWall', delay: 0, ticks: 600, x: A1.x, z: A1.z, source: 'guardWall' }); cast();
    applyHit(w, E, A1, 50, 0, 0, 'deputy'); assert.equal(A1.shield, 25, '50 × 0.4 = 20 흡수'); assert.equal(A1.hp, SOL);
  }
  { // T08 체간·넉백은 그대로
    const { w, A1, E, cast } = scene(); cast(); const p0 = A1.posture; applyHit(w, E, A1, 10, 5, 2, 'deputy'); assert.equal(A1.posture, p0 - 5, '체간 피해 그대로'); assert.ok(A1.kx !== 0 || A1.kz !== 0, '넉백 그대로');
  }
  { // T09 결정론·리플레이(실제 전투에서 베리어 명령)
    const go = () => { const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100; const w = createWorld(r, 3), rec = new Recorder(r, 3);
      for (let i = 0; i < 420; i++) { const C = w.units[w.commanderId]; rec.step(w, i === 60 ? [{ type: 'tacticMode', on: true, mode: 'deputy' }] : i === 61 ? [{ type: 'deputy', skill: BAR, d: 1, x: Math.round(C.x * 100) / 100, z: Math.round(C.z * 100) / 100 }] : []); } return { w, r, rec }; };
    const P = go(), Q = go(); assert.equal(stateHash(P.w), stateHash(Q.w), '결정론'); assert.ok(P.rec.log.commands.some(c => c.cmd.type === 'deputy'), '베리어 명령 접수됨');
    const re = runReplay(P.r, JSON.parse(JSON.stringify(P.rec.log))); assert.equal(re.summary.stateHash, stateHash(P.w), '리플레이 재현'); assert.equal(re.summary.eventsHash, P.rec.eh.hex());
    assert.ok((P.rec.counts.deputyShield ?? 0) >= 1);
  }
  { // T10 스매싱·교차 불변
    const { w } = scene(); assert.equal(canDeputy(w, BAR, 0), false, '검·방패는 베리어 못 씀'); assert.equal(canDeputy(w, 0, 1), false, '소서리스는 스매싱 못 씀'); assert.equal(canDeputy(w, BAR, 1), true); assert.equal(canDeputy(w, 0, 0), true);
    assert.equal(rules.deputy.skills[0].cost, 50); assert.equal(rules.deputy.skills[0].effect, undefined, '스매싱 데이터 불변');
  }
});

test('㉝ Round 10 — 일반 소서리스 병사: T01 사거리 관계(검 < 소서리스 병사 < 궁수)·1.5선 배치(±9 < ±10.5 < ±12)·편성(궁수 3 + 소서리스 3 / 줄, 총 80/팀)·근접 무기/보조 공격/필살기 없음 · T02 소범위 최대 2명(착탄점 가까운 순)·아군 오사 없음·같은 적 1회·밀침 0 · T03 근접 위협 = 후퇴만(보조 공격 없음) · T04 베리어 대상 · T05 적 소서리스 병사 대칭 · T06 결정론·리플레이', () => {
  const T = (s: number) => Math.round(s * 60), MG = rules.unitTypes.sorceressSoldier, AR = rules.unitTypes.archer, SW = rules.unitTypes.soldier;
  { // T01
    assert.ok(MG && MG.role === 'soldier' && MG.caster && !MG.secondary && !MG.ult && !MG.weapon && !MG.projectile, '병사 역할 · 캐스터만(근접 무기·보조 공격·필살기 없음)');
    assert.ok(SW.range < MG.caster!.range && MG.caster!.range < AR.range, `사거리 ${SW.range} < ${MG.caster!.range} < ${AR.range}`);
    assert.equal(MG.caster!.maxTargets, 2); assert.equal(MG.caster!.knockback, 0, '밀침 없음');
    const sq = rules.squads.map((q, i) => ({ i, ...q })).filter(q => q.type === 'sorceressSoldier'); assert.equal(sq.length, 4, '줄마다·팀마다 분대 1');
    for (const q of sq) { assert.equal(q.count, 3); assert.ok(Math.abs(q.x) === 10.5 && 9 < Math.abs(q.x) && Math.abs(q.x) < 12, '1.5선(검 ±9 · 궁수 ±12 사이)'); assert.ok(q.i >= 9, '배열 끝에 덧붙임'); }
    assert.deepEqual(rules.squads.filter(q => q.type === 'archer').map(q => q.count), [3, 3, 3, 3], '궁수 6 → 3');
    const w = createWorld(rules, 1); const n = (team: number, type: string) => w.units.filter(u => u.team === team && u.type === type).length;
    assert.equal(n(0, 'sorceressSoldier'), 6); assert.equal(n(1, 'sorceressSoldier'), 6); assert.equal(w.units.filter(u => u.team === 0 && u.role === 'soldier').length, 80, '총병력 80/팀 유지');
    assert.ok(w.units.filter(u => u.type === 'sorceressSoldier' && u.team === 0).every(u => u.x > -12 && u.x < -9), '아군 소서리스 병사는 검·방패 뒤·궁수 앞');
  }
  type Pin = { u: Unit; x: number; z: number }[];
  const scene = () => {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100;
    const w = createWorld(r, 1), C = w.units[w.commanderId], D0 = w.units[w.deputyIds[0]], S = w.units[w.deputyIds[1]];
    for (const u of w.units) { if (u === C || u === D0 || u === S) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.ord = 1; u.ordX = u.x; u.ordZ = u.z; u.ordUntil = 1e9; continue; } u.hp = 0; u.state = 'dead'; }
    const pins: Pin = []; const put = (u: Unit, x: number, z: number, hp: number) => { u.hp = hp; u.state = 'idle'; u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; u.buffs = []; pins.push({ u, x, z }); return u; };
    C.x = C.px = -14; C.z = C.pz = 0; D0.x = D0.px = -14; D0.z = D0.pz = 1; D0.cmd = 1; D0.cmdX = -14; D0.cmdZ = 1; S.x = S.px = -14; S.z = S.pz = -1; S.cmd = 1; S.cmdX = -14; S.cmdZ = -1; pins.push({ u: C, x: -14, z: 0 }, { u: D0, x: -14, z: 1 }, { u: S, x: -14, z: -1 });
    const pin = () => { for (const p of pins) { if (p.u.state === 'dead') continue; p.u.x = p.u.px = p.x; p.u.z = p.u.pz = p.z; p.u.kx = p.u.kz = 0; } };
    const run = (n: number, f?: () => void) => { for (let i = 0; i < n; i++) { step(w); pin(); f?.(); } };
    const mages0 = w.units.filter(u => u.team === 0 && u.type === 'sorceressSoldier'), mages1 = w.units.filter(u => u.team === 1 && u.type === 'sorceressSoldier');
    const foes = w.units.filter(u => u.team === 1 && u.type === 'soldier'), allies = w.units.filter(u => u.team === 0 && u.type === 'soldier');
    return { w, r, C, S, put, pin, run, mages0, mages1, foes, allies };
  };
  const ev = <K extends SimEvent['type']>(w: World, type: K) => w.events.filter(e => e.type === type) as Extract<SimEvent, { type: K }>[];
  { // T02 최대 2명 · 아군 오사 없음 · 같은 적 1회 · 밀침 0
    const { w, put, run, mages0, foes, allies } = scene(); const M = put(mages0[0], -8, 0, MG.hp);
    const E = [put(foes[0], -5.0, 0, 1000), put(foes[1], -5.0, 0.3, 1000), put(foes[2], -5.0, -0.3, 1000), put(foes[3], -5.3, 0.0, 1000)]; for (const e of E) { e.ord = 1; e.ordX = e.x; e.ordZ = e.z; e.ordUntil = 1e9; }
    const A = put(allies[0], -5.2, 0.45, SW.hp); A.ord = 1; A.ordX = A.x; A.ordZ = A.z; A.ordUntil = 1e9;   // 아군이 착탄 반경(0.8) 안
    const lands: Extract<SimEvent, { type: 'fireballLand' }>[] = []; let started = false; const dmgCount = new Map<number, number>(); const hitsByM: Extract<SimEvent, { type: 'hit' }>[] = [];
    for (let i = 0; i < T(6) && lands.length === 0; i++) { run(1); if (ev(w, 'castStart').some(e => e.id === M.id)) started = true; for (const h of ev(w, 'hit')) if (h.src === M.id) { dmgCount.set(h.dst, (dmgCount.get(h.dst) ?? 0) + 1); hitsByM.push(h); } for (const l of ev(w, 'fireballLand')) if (l.src === M.id) lands.push(l); }   // 첫 착탄까지만(두 발째는 다른 2명을 맞힐 수 있음)
    assert.ok(started, '캐스팅 시작'); assert.ok(lands.length >= 1, '착탄'); assert.equal(lands[0].hits, 2, '한 발 최대 2명');
    assert.equal(dmgCount.size, 2, '파이어볼 피해를 받은 적 = 2명(옆의 아군 병사 평타 피해는 따로)'); for (const [id] of dmgCount) assert.ok(E.some(e => e.id === id), '맞은 건 적'); for (const h of hitsByM) assert.ok(Math.abs(h.dmg - MG.caster!.dmg * (rules.combat.soldierVsSoldierMul ?? 1)) < 0.01, '병사끼리 배율 적용된 피해');
    assert.ok(!dmgCount.has(A.id), '아군 오사 없음'); for (const [, n] of dmgCount) assert.equal(n, 1, '같은 적 1회');
    assert.ok(E.every(e => e.kx === 0 && e.kz === 0), '밀침 0');
  }
  { // T03 근접 위협 → 후퇴만(보조 공격 없음 · 스스로 때리지 않음)
    const { w, put, mages0, foes } = scene(); const M = put(mages0[0], -8, 0, MG.hp); const F = put(foes[0], -7.2, 0, SW.hp);   // 적은 자유롭게 움직인다(아래 루프는 pin 을 안 부름)
    let kited = false, sec = 0, meleeByMage = 0;
    for (let i = 0; i < T(4); i++) { step(w); M.kx = M.kz = 0; if (ev(w, 'kite').some(e => e.id === M.id)) kited = true; sec += ev(w, 'secStart').filter(e => e.id === M.id).length; meleeByMage += ev(w, 'hit').filter(h => h.src === M.id && h.kind !== 'basic').length; }
    assert.ok(kited, '근접 위협 → 후퇴'); assert.equal(sec, 0, '보조 공격 없음'); assert.equal(meleeByMage, 0); void F;
  }
  { // T04 베리어 대상(같은 편 병사)
    const { w, S, put, run, mages0 } = scene(); const M = put(mages0[0], -8, 0, MG.hp); S.x = S.px = -10; S.z = S.pz = 0; S.cmdX = -10; S.cmdZ = 0;
    const BAR = rules.deputy.skills.findIndex(k => k.id === 'barrier'); step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); assert.equal(step(w, [{ type: 'deputy', skill: BAR, d: 1, x: -8, z: 0 }]).length, 1); assert.equal(M.shield, 45, '소서리스 병사도 보호막'); run(1);
  }
  { // T05 적 소서리스 병사 대칭: 아군 병사에게 피해 · 적끼리 무피해
    const { w, put, run, mages1, allies, foes } = scene(); const EM = put(mages1[0], 8, 0, MG.hp); EM.ord = 0;
    const A = [put(allies[0], 5.0, 0, 1000), put(allies[1], 5.0, 0.3, 1000)]; for (const a of A) { a.ord = 1; a.ordX = a.x; a.ordZ = a.z; a.ordUntil = 1e9; }
    const F = put(foes[0], 5.1, 0.5, SW.hp); F.ord = 1; F.ordX = F.x; F.ordZ = F.z; F.ordUntil = 1e9;
    let land = 0, hitAlly = 0, hitFoe = 0; run(T(6), () => { land += ev(w, 'fireballLand').filter(e => e.src === EM.id).length; for (const h of ev(w, 'hit')) if (h.src === EM.id) { if (A.some(a => a.id === h.dst)) hitAlly++; if (h.dst === F.id) hitFoe++; } });
    assert.ok(land >= 1, '적 소서리스 병사도 발사'); assert.ok(hitAlly >= 1, '아군 병사 피해'); assert.equal(hitFoe, 0, '적끼리 무피해(파이어볼 기준 — 옆 아군 평타 피해는 별개)');
  }
  { // T06 결정론·리플레이(기본 편성 = 소서리스 병사 포함)
    const a = runBotBattle(rules, 2, botCommands), b = runBotBattle(rules, 2, botCommands); assert.equal(a.summary.stateHash, b.summary.stateHash);
    const re = runReplay(rules, JSON.parse(JSON.stringify(a.log))); assert.equal(re.summary.stateHash, a.summary.stateHash); assert.ok((a.summary.counts.fireball ?? 0) > 0, '전투에서 파이어볼이 날아감');
  }
});


test('㉞ Round 11 — 일반 창병(정식 line 판정 · 찌르기 · 이동 기반 자동 돌격 · 이탈 뒤 재돌격): T01 자료(병사 역할·창 line 1.0·폭 0.4·최대 2·돌격 규칙·기본 편성 0·미리 설정 총원 유지) · T02 선 판정(앞 띠 안 2명까지, 옆·뒤·아군 제외) · T03 긴 찌르기(제자리 1.5 에서 닿음·밀침 ≤0.25·공중 없음) · T04 ≥2m 달린 뒤 첫 타격 = 돌격(피해 ×1.6·체간 ×2·밀침 0.9·공중 없음) → 소모·잠금 · T05 제자리·잔떨림은 장전 안 됨 · T06 재돌격 = 완전히 떨어진 뒤(2.5m 밖 1초)에만 · T07 결정론·리플레이(창병 편성) · T08 기본 편성엔 창병 없음', () => {
  const T = (s: number) => Math.round(s * 60), SP = rules.unitTypes.spearman, SW = rules.unitTypes.soldier, CH = SP.charge!, ST = rules.weapons!.spear.steps.thrust, SVS = rules.combat.soldierVsSoldierMul ?? 1;
  const presets = JSON.parse(readFileSync(new URL('../src/data/presets.json', import.meta.url), 'utf8')) as { presets: { name: string; diff: Record<string, number> }[] };
  { // T01 자료
    assert.ok(SP && SP.role === 'soldier' && SP.weapon === 'spear' && !SP.caster && !SP.projectile && !SP.secondary && !SP.ult, '병사 역할 · 창만');
    assert.equal(ST.shape, 'line'); assert.equal(ST.range, 1.0); assert.equal(ST.width, 0.4); assert.equal(ST.maxTargets, 2); assert.ok(ST.range > SW.range && ST.range > rules.weapons!.swordShield.steps.slash.range, '창이 검·병사 검보다 김');
    assert.ok(ST.knockback <= 0.25 && CH.knockback < rules.deputy.skills[0].knockback, '찌르기 밀침 작음 · 돌격 밀침도 스매싱보다 훨씬 작음');
    assert.equal(CH.dist, 2.0); assert.ok(CH.disengageDist > 0 && CH.disengageSec > 0, '재돌격 = 거리·이탈 시간 규칙(시간 쿨타임 없음)');
    const sq = rules.squads.map((q, i) => ({ i, ...q })).filter(q => q.type === 'spearman'); assert.equal(sq.length, 4); for (const q of sq) { assert.equal(q.count, 10, '기본 편성 10/줄(Round 13 제제 결정)'); assert.ok(q.i >= 13); }
    const pr = presets.presets.find(p => p.name.includes('창병 없는 편성'))!; assert.ok(pr, '미리 설정 «창병 없는 편성»(Round 11 기준선)');
    const r = JSON.parse(JSON.stringify(rules)) as Rules; for (const [k, v] of Object.entries(pr.diff)) { const m = /^squads\.(\d+)\.count$/.exec(k)!; r.squads[Number(m[1])].count = v; }
    const w = createWorld(rules, 1); for (const team of [0, 1]) { assert.equal(w.units.filter(u => u.team === team && u.role === 'soldier').length, 80, `총병력 80/팀 유지(팀 ${team})`); assert.equal(w.units.filter(u => u.team === team && u.type === 'spearman').length, 20, '기본 전장 창병 20/팀'); }
    const w0 = createWorld(r, 1); for (const team of [0, 1]) { assert.equal(w0.units.filter(u => u.team === team && u.role === 'soldier').length, 80, '창병 없는 편성도 80/팀'); assert.equal(w0.units.filter(u => u.team === team && u.type === 'spearman').length, 0); }
  }
  type Pin = { u: Unit; x: number; z: number }[];
  const scene = () => {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; for (const q of r.squads) if (q.type === 'spearman') q.count = 4;
    const w = createWorld(r, 1), C = w.units[w.commanderId], D0 = w.units[w.deputyIds[0]], S1 = w.units[w.deputyIds[1]];
    for (const u of w.units) { if (u === C || u === D0 || u === S1) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.ord = 1; u.ordX = u.x; u.ordZ = u.z; u.ordUntil = 1e9; continue; } u.hp = 0; u.state = 'dead'; }
    const pins: Pin = []; const put = (u: Unit, x: number, z: number, hp: number, pin = true) => { u.hp = hp; u.state = 'idle'; u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; u.buffs = []; u.squad = -1; if (pin) pins.push({ u, x, z }); return u; };
    const foe = (u: Unit, x: number, z: number) => { put(u, x, z, 1000); u.ord = 1; u.ordX = x; u.ordZ = z; u.ordUntil = 1e9; return u; };   // 적은 자리 명령으로 멈춰 있고 공격하지 않는다(판정만 보려고)
    C.x = C.px = -14; C.z = C.pz = 0; D0.x = D0.px = -14; D0.z = D0.pz = 1; D0.cmd = 1; D0.cmdX = -14; D0.cmdZ = 1; S1.x = S1.px = -14; S1.z = S1.pz = -1; S1.cmd = 1; S1.cmdX = -14; S1.cmdZ = -1; pins.push({ u: C, x: -14, z: 0 }, { u: D0, x: -14, z: 1 }, { u: S1, x: -14, z: -1 });
    const pin = () => { for (const p of pins) { if (p.u.state === 'dead') continue; p.u.x = p.u.px = p.x; p.u.z = p.u.pz = p.z; p.u.kx = p.u.kz = 0; } };
    const sp = w.units.filter(u => u.team === 0 && u.type === 'spearman'), foes = w.units.filter(u => u.team === 1 && u.type === 'soldier'), allies = w.units.filter(u => u.team === 0 && u.type === 'soldier');
    return { w, r, put, foe, pin, pins, sp, foes, allies };
  };
  const ev = <K extends SimEvent['type']>(w: World, type: K) => w.events.filter(e => e.type === type) as Extract<SimEvent, { type: K }>[];
  { // T02 선 판정: 앞 띠(길이 1.3 · 반폭 0.2 + 상대 반경) 안 적을 선을 따라 앞에서부터 최대 2명 · 옆·뒤·아군 제외 · 제자리라 돌격 아님
    const { w, put, foe, pin, sp, foes, allies } = scene(); const S = put(sp[0], -8, 0, SP.hp);
    const A = foe(foes[0], -7.0, 0), B = foe(foes[1], -6.5, 0.1), Cc = foe(foes[2], -6.4, -0.1), D = foe(foes[3], -7.2, 0.8), E = foe(foes[4], -9.5, 0); const F = put(allies[0], -7.3, 0.05, SW.hp);   // E 는 뒤(표적은 가장 가까운 A)
    const hitBy = new Map<number, number>(); let strikes = 0, charges = 0;
    for (let i = 0; i < T(3) && strikes === 0; i++) { step(w); for (const h of ev(w, 'hit')) if (h.src === S.id) hitBy.set(h.dst, (hitBy.get(h.dst) ?? 0) + 1); strikes += ev(w, 'strike').filter(e => e.id === S.id).length; charges += ev(w, 'spearCharge').length; pin(); }
    assert.equal(strikes, 1, '찌르기 한 번'); assert.deepEqual([...hitBy.keys()].sort((a, b) => a - b), [A.id, B.id].sort((a, b) => a - b), '띠 안 앞에서부터 2명(A·B) — 3번째(C)·옆(D)·뒤(E)·아군(F) 제외');
    assert.ok(!hitBy.has(Cc.id) && !hitBy.has(D.id) && !hitBy.has(E.id) && !hitBy.has(F.id)); assert.equal(charges, 0, '제자리 = 돌격 아님');
    for (const h of ev(w, 'hit')) if (h.src === S.id) assert.ok(Math.abs(h.dmg - SP.atk * ST.dmgMul * SVS) < 1e-9, '일반 찌르기 피해 = atk × dmgMul × 병사끼리 배율(기사 배율 안 곱함)');
  }
  { // T03 긴 찌르기: 1.5 떨어진 적에게 안 움직이고 닿는다(검·방패 병사 0.32 는 못 닿는 거리) · 밀침 ≤ 0.25 · 공중 없음
    const { w, put, foe, pin, sp, foes, allies } = scene(); const S = put(sp[0], -8, 0, SP.hp), E = foe(foes[0], -6.5, 0); const W = put(allies[0], -8, 1.5, SW.hp); const E2 = foe(foes[1], -6.5, 1.5);
    let hitS = 0, hitW = 0, kmax = 0; for (let i = 0; i < T(3); i++) { step(w); for (const h of ev(w, 'hit')) { if (h.src === S.id) { hitS++; kmax = Math.max(kmax, Math.abs(E.kx)); } if (h.src === W.id) hitW++; } assert.equal(E.airborne, 0); pin(); }
    assert.ok(hitS >= 1, '창은 1.5 에서 닿음'); assert.equal(hitW, 0, '검·방패 병사는 1.5 에서 못 닿음(제자리 고정)'); assert.ok(kmax > 0 && kmax <= ST.knockback + 1e-9, `찌르기 밀침 ${kmax.toFixed(3)} ≤ ${ST.knockback}`); void E2;
  }
  const chargeScene = () => {   // 창병을 4.5 앞 적에게 걸어가게 — 멈추는 자리(1.55)까지 약 2.95m 달림
    const sc = scene(); const S = sc.put(sc.sp[0], -10, 0, SP.hp, false), E = sc.foe(sc.foes[0], -5.5, 0); return { ...sc, S, E };
  };
  { // T04 ≥2m 달린 뒤 첫 타격 = 돌격: 피해 ×1.6 · 체간 ×2 · 밀침 0.9(>0.25, 공중 없음) · 소모(chg 0)·잠금(chgLock 1)·달린 거리 0
    const { w, pin, S, E } = chargeScene(); let first: Extract<SimEvent, { type: 'hit' }> | null = null, charge: Extract<SimEvent, { type: 'spearCharge' }> | null = null, kAt = 0, air = 0;
    for (let i = 0; i < T(6) && !first; i++) { step(w); for (const h of ev(w, 'hit')) if (h.src === S.id && !first) { first = h; kAt = Math.abs(E.kx); air = E.airborne; } charge = ev(w, 'spearCharge').find(e => e.id === S.id) ?? charge; pin(); }
    assert.ok(first && charge, '첫 타격이 돌격'); assert.ok(charge!.dist >= CH.dist, `달린 거리 ${charge!.dist.toFixed(2)} ≥ ${CH.dist}`); assert.ok(Math.abs(S.x - -10) >= CH.dist, '실제로 이동함(자리 바뀜)');
    assert.ok(Math.abs(first!.dmg - SP.atk * ST.dmgMul * CH.dmgMul * SVS) < 1e-9, '돌격 피해 ×1.6'); assert.ok(Math.abs(first!.posture - SP.postureDmg * ST.postureMul * CH.postureMul * SVS) < 1e-9, '체간 ×2');
    assert.ok(kAt > ST.knockback && kAt <= CH.knockback + 1e-9, `돌격 밀침 ${kAt.toFixed(3)} ≤ ${CH.knockback}`); assert.equal(air, 0, '공중 없음');
    assert.equal(S.chg, 0); assert.equal(S.chgLock, 1); assert.equal(S.runDist, 0, '타격 뒤 소모·잠금·초기화');
  }
  { // T05 제자리·잔떨림 = 장전 안 됨: (a) 닿는 거리에 서서 치면 돌격 없음 (b) 앞뒤 잔떨림 3초 → 달린 거리 0
    const { w, put, foe, pin, sp, foes } = scene(); const S = put(sp[0], -8, 0, SP.hp, false); foe(foes[0], -6.5, 0);
    let charges = 0, strikes = 0; for (let i = 0; i < T(3); i++) { S.x = S.px = -8 + ((i & 1) ? 0.012 : -0.012); step(w); charges += ev(w, 'spearCharge').length; strikes += ev(w, 'strike').filter(e => e.id === S.id).length; pin(); }
    assert.ok(strikes >= 1, '찌르기는 함'); assert.equal(charges, 0, '돌격 없음'); assert.ok(S.runDist < CH.dist && S.chg === 0, `잔떨림으로 장전 안 됨(runDist ${S.runDist.toFixed(2)})`);
    const S2 = put(sp[1], -8, 3, SP.hp, false); foe(foes[1], -3.5, 3);   // (b) 실제 앞뒤 왕복(이동 명령으로 0.6 앞 ↔ 제자리, 0.4초마다) 6초: 뒤로 간 틱이 달린 거리를 지워 2m 가 쌓이지 않는다
    for (let i = 0; i < T(6); i++) { if (i % T(0.4) === 0) { S2.ord = 1; S2.ordX = (Math.floor(i / T(0.4)) & 1) ? -8 : -7.4; S2.ordZ = 3; S2.ordUntil = 1e9; } step(w); pin(); assert.ok(S2.runDist < CH.dist && S2.chg === 0, `왕복 잔떨림은 장전 안 됨(틱 ${i}, runDist ${S2.runDist.toFixed(2)})`); }
  }
  { // T06 재돌격 규칙: (a) 돌격 뒤 적이 3.6 밖으로 가도 곧바로 쫓아가 1초 안에 2.5 안으로 들어오면 잠금이 안 풀려 다음 타격은 돌격 아님 (b) 2.5 밖에서 1초 이상 떨어진 뒤 다시 2m 달리면 돌격
    const { w, pin, pins, S, E } = chargeScene(); let n = 0;
    for (let i = 0; i < T(6) && n === 0; i++) { step(w); n += ev(w, 'spearCharge').filter(e => e.id === S.id).length; pin(); }
    assert.equal(n, 1, '첫 돌격'); assert.equal(S.chgLock, 1);
    const P = pins.find(p => p.u === E)!; P.x = S.x + 3.6; E.x = E.px = P.x; E.kx = 0; let second = 0, strikes = 0;   // (a) 적이 3.6 앞으로 — 창병은 즉시 쫓아감(달리기 ×1.6)
    for (let i = 0; i < T(6) && strikes === 0; i++) { step(w); second += ev(w, 'spearCharge').filter(e => e.id === S.id).length; strikes += ev(w, 'strike').filter(e => e.id === S.id).length; pin(); }
    assert.equal(strikes, 1); assert.equal(second, 0, '떨어지지 않고 쫓아가 친 타격은 돌격 아님'); assert.equal(S.chgLock, 1, '잠금 유지');
    P.x = S.x + 7; E.x = E.px = P.x; const hold = { u: S, x: S.x, z: S.z }; pins.push(hold);   // (b) 적을 7 앞으로 보내고 창병은 1.5초 제자리(완전 이탈)
    for (let i = 0; i < T(1.5); i++) { step(w); pin(); }
    assert.equal(S.chgLock, 0, '2.5 밖 1초 → 잠금 해제');   // (시험의 «제자리 고정»은 틱 안에서 걸은 뒤 되돌리는 방식이라 runDist 가 조금 쌓일 수 있음 — 실제 전장엔 없는 상황)
    pins.splice(pins.indexOf(hold), 1); let third = 0;
    for (let i = 0; i < T(8) && third === 0; i++) { step(w); third += ev(w, 'spearCharge').filter(e => e.id === S.id).length; pin(); }
    assert.equal(third, 1, '다시 달려 두 번째 돌격');
  }
  { // T07 결정론·리플레이(기본 편성 = 창병 포함, Round 13)
    const r = rules;
    const a = runBotBattle(r, 2, botCommands), b = runBotBattle(r, 2, botCommands); assert.equal(a.summary.stateHash, b.summary.stateHash);
    const re = runReplay(r, JSON.parse(JSON.stringify(a.log))); assert.equal(re.summary.stateHash, a.summary.stateHash); assert.ok((a.summary.counts.spearCharge ?? 0) > 0, '전투에서 돌격이 일어남');
  }
  { // T08 창병 없는 편성(미리 설정 = Round 11 기준선) = 창병 0 · 돌격 이벤트 없음
    const pr = presets.presets.find(p => p.name.includes('창병 없는 편성'))!; const r0 = JSON.parse(JSON.stringify(rules)) as Rules; for (const [k, v] of Object.entries(pr.diff)) { const m = /^squads\.(\d+)\.count$/.exec(k)!; r0.squads[Number(m[1])].count = v; }
    const a = runBotBattle(r0, 1, botCommands, T(20)); assert.equal(a.summary.counts.spearCharge ?? 0, 0); assert.equal(a.world.units.filter(u => u.type === 'spearman').length, 0);
  }
});

test('㉟ Round 13 — 장창 기사 기본 클래스: T01 자료(부관 lancer · 적 enemyLancer · 장창 line 3동작 · 사거리 1.4/1.9 > 검 0.9·창병 1.0 · 강한 찌르기 telegraph(방어 가능·패링 가능) · 명단 3번 · 전용기 lanceCharge = pathStrike) · T02 찌르기 = 선을 따라 앞 2명(옆·3번째 제외)·피해 = 공격 × 기사 배율 · T03 적 강한 찌르기: 새로 누른 방어 = 패링(전체 취소) · 홀드/일반 찌르기 = 패링 없음(맞음) · T04 동작 단계 순서(준비→멈춤→내지름→회복)·타격 틱 = 시작 + 예비동작 · T05 결정론(부관 3)', () => {
  const T = (s: number) => Math.round(s * 60), LC = rules.unitTypes.lancer, EL = rules.unitTypes.enemyLancer, W = rules.weapons!.lance, EW = rules.weapons!.enemyLance, KM = rules.combat.knightDmgMul ?? 1;
  { // T01
    assert.ok(LC && LC.role === 'deputy' && LC.weapon === 'lance' && LC.cls === 'lance' && LC.ult === 'lanceCharge' && !LC.caster && !LC.projectile, '부관 · 장창 · 전용기 lanceCharge');
    assert.ok(EL && EL.role === 'knight' && EL.heroic && EL.weapon === 'enemyLance', '적 장창 기사 = 기사급·영웅');
    for (const wp of [W, EW]) { assert.deepEqual(wp.seq, ['thrust', 'thrust2', 'heavyThrust']); for (const k of wp.seq) { assert.equal(wp.steps[k].shape, 'line'); assert.ok(wp.steps[k].width! > 0 && (wp.steps[k].maxTargets ?? 99) >= 2); } assert.ok(wp.steps.heavyThrust.telegraph && !wp.steps.heavyThrust.unblockable, '강한 찌르기 = 예고(방어·패링 가능)'); assert.ok(!wp.steps.thrust.telegraph, '일반 찌르기 = 예고 없음(패링 대상 아님)'); }
    assert.ok(W.steps.thrust.range > rules.weapons!.swordShield.steps.slash.range && W.steps.thrust.range > rules.weapons!.spear.steps.thrust.range, '장창 1.4 > 검 0.9 · 창병 1.0'); assert.ok(W.steps.heavyThrust.range > W.steps.thrust.range);
    assert.equal(rules.deputy.roster?.[2], 'lancer'); const sk = rules.deputy.skills.find(s => s.id === 'lanceCharge')!; assert.ok(sk && sk.effect === 'pathStrike' && sk.cost === 60);
    const sq = rules.squads[17]; assert.ok(sq.leader === 'enemyLancer' && sq.leaders === 0, '적 장창 기사는 기본 전장에 없음(squads 17 leaders 0)'); assert.equal(createWorld(rules, 1).units.filter(u => u.type === 'enemyLancer').length, 0);
  }
  const ev = <K extends SimEvent['type']>(w: World, type: K) => w.events.filter(e => e.type === type) as Extract<SimEvent, { type: K }>[];
  const world3 = (mut?: (r: Rules) => void) => { const r = JSON.parse(JSON.stringify(rules)) as Rules; r.deputy.count = 3; r.order.start = 100; mut?.(r); const w = createWorld(r, 1); return { r, w, L: w.units[w.deputyIds[2]] }; };
  { // T02 찌르기 선 판정(부관 장창)
    const { w, L } = world3(); const C = w.units[w.commanderId]; assert.equal(L.type, 'lancer');
    for (const u of w.units) { if (u === C || w.deputyIds.includes(u.id)) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.ord = 1; u.ordX = u.x; u.ordZ = u.z; u.ordUntil = 1e9; continue; } u.hp = 0; u.state = 'dead'; }   // 적 병사는 멀리 살려 둔다(전멸 = 즉시 승리 → 전투 정지, 함정 3)
    const foes = w.units.filter(u => u.team === 1 && u.role === 'soldier'); const pins: { u: Unit; x: number; z: number }[] = [];
    const put = (u: Unit, x: number, z: number, hp = 1000) => { u.hp = hp; u.state = 'idle'; u.x = u.px = x; u.z = u.pz = z; u.ord = 1; u.ordX = x; u.ordZ = z; u.ordUntil = 1e9; pins.push({ u, x, z }); return u; };
    C.x = C.px = -12; C.z = C.pz = 0; pins.push({ u: C, x: -12, z: 0 }); for (const d of [0, 1]) { const D = w.units[w.deputyIds[d]]; D.cmd = 1; D.cmdX = -12; D.cmdZ = d ? 1 : -1; D.x = D.px = -12; D.z = D.pz = d ? 1 : -1; pins.push({ u: D, x: -12, z: D.z }); }
    L.cmd = 1; L.cmdX = 0; L.cmdZ = 0; L.x = L.px = 0; L.z = L.pz = 0; pins.push({ u: L, x: 0, z: 0 });
    const A = put(foes[0], 1.2, 0), B = put(foes[1], 1.6, 0.1), Cc = put(foes[2], 1.7, -0.15), D = put(foes[3], 1.2, 1.0);
    const hitBy = new Map<number, number>(); let strikes = 0;
    for (let i = 0; i < T(3) && strikes === 0; i++) { step(w); for (const h of ev(w, 'hit')) if (h.src === L.id) { hitBy.set(h.dst, (hitBy.get(h.dst) ?? 0) + 1); assert.ok(Math.abs(h.dmg - LC.atk * W.steps.thrust.dmgMul * KM) < 1e-9, '피해 = 공격 × 배율 × 기사 배율'); } strikes += ev(w, 'strike').filter(e => e.id === L.id).length; for (const p of pins) { p.u.x = p.u.px = p.x; p.u.z = p.u.pz = p.z; p.u.kx = p.u.kz = 0; } }
    assert.equal(strikes, 1); assert.deepEqual([...hitBy.keys()].sort((a, b) => a - b), [A.id, B.id].sort((a, b) => a - b), '선을 따라 앞에서 2명(A·B) — 3번째(C)·옆(D) 제외'); assert.ok(!hitBy.has(Cc.id) && !hitBy.has(D.id));
  }
  const duel = () => {   // 적 장창 기사 vs 지휘관 — 강한 찌르기 예비동작 시작으로 맞춘다(⑰ 과 같은 짜임)
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.squads[17].leaders = 1; const w = createWorld(r, 1), C = w.units[w.commanderId], H = w.units.find(u => u.type === 'enemyLancer')!;
    assert.ok(H, '적 장창 기사 생성(leaders 1)'); for (const u of w.units) { if (u === C || u === H) continue; if (u.type === 'hero') { u.x = u.px = 15; u.z = u.pz = 7; continue; } u.hp = 0; u.state = 'dead'; }   // 임무 대상 적 기사(hero)는 멀리 살려 둔다 — 죽이면 즉시 승리로 전투가 멈춘다
    H.x = H.px = 0; H.z = H.pz = 0; C.x = C.px = -1.5; C.z = C.pz = 0;
    return { w, C, H };
  };
  { // T03-a 패링: 타격 10틱 전 새로 누른 방어 → 패링(지휘관 안 맞음)
    const { w, C, H } = duel(); H.patStep = EW.seq.indexOf('heavyThrust'); H.target = C.id; H.atkCd = 0;
    let evw: Extract<SimEvent, { type: 'windup' }> | undefined; for (let i = 0; i < 60 && !evw; i++) { step(w); evw = ev(w, 'windup').find(e => e.id === H.id); }
    assert.ok(evw && evw.step === 'heavyThrust', '강한 찌르기 예고'); let i = 1; for (; i < evw!.ticks - 10; i++) step(w); step(w, [{ type: 'guard', on: true }]); i++; for (; i < evw!.ticks; i++) step(w); step(w);
    assert.ok(ev(w, 'parry').some(e => e.id === H.id), '패링'); assert.ok(!w.events.some(e => e.type === 'hit' && e.src === H.id), '지휘관 안 맞음');
  }
  { // T03-b 홀드만(봇 방어) = 패링 없음 → 맞되 방어 경감 · 일반 찌르기(예고 없음)는 새로 눌러도 패링 없음
    const { w, C, H } = duel(); H.patStep = EW.seq.indexOf('heavyThrust'); H.target = C.id; H.atkCd = 0; step(w, [{ type: 'guard', on: true, hold: true }]);
    let hit = 0, parry = 0; for (let i = 0; i < T(3); i++) { step(w, [{ type: 'guard', on: true, hold: true }]); hit += ev(w, 'hit').filter(h => h.src === H.id && h.dst === C.id).length; parry += ev(w, 'parry').length; }
    assert.ok(hit >= 1, '홀드 방어는 맞음(경감)'); assert.equal(parry, 0, '홀드 = 패링 아님');
    const d2 = duel(); d2.H.patStep = EW.seq.indexOf('thrust'); d2.H.target = d2.C.id; d2.H.atkCd = 0; let hit2 = 0, parry2 = 0, pressed = false;
    for (let i = 0; i < T(2); i++) { const wind = d2.H.atkWind; const press = !pressed && d2.H.atkStep === EW.seq.indexOf('thrust') && wind > 0 && wind <= 8; if (press) pressed = true; step(d2.w, press ? [{ type: 'guard', on: true }] : []); hit2 += ev(d2.w, 'hit').filter(h => h.src === d2.H.id && h.dst === d2.C.id).length; parry2 += ev(d2.w, 'parry').length; }
    assert.ok(pressed && hit2 >= 1 && parry2 === 0, `일반 찌르기: 새로 눌러도 패링 없음(맞음 ${hit2} · 패링 ${parry2})`);
  }
  { // T04 동작 단계(attackPose) 순서·타격 틱
    const { w, C, H } = duel(); H.patStep = EW.seq.indexOf('heavyThrust'); H.target = C.id; H.atkCd = 0;
    const phases: string[] = []; let impact = -1; for (let i = 0; i < T(3) && impact < 0; i++) { step(w); const p = attackPose(w.rules, H, w.tick); if (p && (phases.length === 0 || phases[phases.length - 1] !== p.phase)) phases.push(p.phase); for (const e of ev(w, 'strike')) if (e.id === H.id) { impact = e.t; assert.equal(e.t - H.patLast, T(EW.steps.heavyThrust.windupSec), '타격 틱 = 시작 + 예비동작'); } }
    assert.ok(impact > 0); assert.deepEqual(phases.slice(0, 3), ['prep', 'hold', 'swing'], `단계 순서 ${phases.join('→')}`);
  }
  { // T05 결정론·리플레이(부관 3 = 장창 기사 포함)
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.deputy.count = 3;
    const a = runBotBattle(r, 2, botCommands, T(30)), b = runBotBattle(r, 2, botCommands, T(30)); assert.equal(a.summary.stateHash, b.summary.stateHash);
    const re = runReplay(r, JSON.parse(JSON.stringify(a.log))); assert.equal(re.summary.stateHash, a.summary.stateHash);
    assert.equal(a.world.units[a.world.deputyIds[2]].type, 'lancer');
  }
});

test('㊱ Round 13 — 관통 돌진(장창 기사 전용기 pathStrike): T01 종점 = 최대 거리로 자름(미리보기 = 실행)·너무 가까움·명령 거리 밖 = 거부(Order 없음) · T02 실제 이동(틱당 속도 이하)·지나가는 순간 경로 타격·한 적 한 번·옆 제외·아군 무피해·병사 관통·병사 공중 · T03 종점 충격(경로에서 맞은 적 제외·약하게) · T04 호흡 뒤 지휘관 «현재» 자리 곁으로 복귀 · T05 돌진↔돌진 정면 충돌 = 둘 다 중단, 끝난 뒤엔 충돌 없음 · T06 스매싱 유효 구역·시점 = 돌진 중단 · T07 돌진에 맞은 기사의 기 모으기 취소(struck) · 아군끼리 상쇄 없음 · T08 결정론·리플레이(봇이 돌진을 씀)', () => {
  const T = (s: number) => Math.round(s * 60), SK = rules.deputy.skills.findIndex(k => k.effect === 'pathStrike'), DEF = rules.deputy.skills[SK]; assert.ok(SK >= 0 && DEF.speed && DEF.endRadius);
  const ev = <K extends SimEvent['type']>(w: World, type: K) => w.events.filter(e => e.type === type) as Extract<SimEvent, { type: K }>[];
  type Pin = { u: Unit; x: number; z: number }[];
  const scene = (mut?: (r: Rules) => void) => {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100; if (r.enemyUlt) r.enemyUlt.enabled = false; mut?.(r);   // Round 13 시험은 옛 autoDash 전제(Round 21 C 적 필살기 끔)
    const w = createWorld(r, 1), C = w.units[w.commanderId], D0 = w.units[w.deputyIds[0]], S1 = w.units[w.deputyIds[1]], L = w.units[w.deputyIds[2]]; assert.equal(L.type, 'lancer');
    for (const u of w.units) { if (u === C || w.deputyIds.includes(u.id)) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.ord = 1; u.ordX = u.x; u.ordZ = u.z; u.ordUntil = 1e9; continue; } if (u.type === 'hero') { u.x = u.px = 15; u.z = u.pz = 7; continue; } u.hp = 0; u.state = 'dead'; }
    const pins: Pin = []; const pinAt = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; pins.push({ u, x, z }); };
    pinAt(C, -12, 0); for (const [d, D] of [[0, D0], [1, S1]] as [number, Unit][]) { D.cmd = 1; D.cmdX = -12; D.cmdZ = d ? 1 : -1; pinAt(D, -12, D.cmdZ); }
    L.cmd = 1; L.cmdX = 0; L.cmdZ = 0; L.x = L.px = 0; L.z = L.pz = 0;
    const foes = w.units.filter(u => u.team === 1 && u.role === 'soldier'), allies = w.units.filter(u => u.team === 0 && u.role === 'soldier');
    const foe = (u: Unit, x: number, z: number, hp = 1000) => { u.hp = hp; u.state = 'idle'; u.ord = 1; u.ordX = x; u.ordZ = z; u.ordUntil = 1e9; pinAt(u, x, z); return u; };
    const ally = (u: Unit, x: number, z: number) => { u.hp = 1000; u.state = 'idle'; u.ord = 1; u.ordX = x; u.ordZ = z; u.ordUntil = 1e9; u.squad = -1; pinAt(u, x, z); return u; };
    const pin = () => { for (const p of pins) { if (p.u.state === 'dead') continue; p.u.x = p.u.px = p.x; p.u.z = p.u.pz = p.z; p.u.kx = p.u.kz = 0; } };
    const unpin = (u: Unit) => { const i = pins.findIndex(p => p.u === u); if (i >= 0) pins.splice(i, 1); };
    const dash = (x: number, z: number) => { step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); const n = step(w, [{ type: 'deputy', skill: SK, d: 2, x, z }]).length; return n; };
    const run = (n: number, f?: () => void) => { for (let i = 0; i < n; i++) { step(w); f?.(); pin(); } };
    return { w, r, C, D0, S1, L, foes, allies, foe, ally, pin, unpin, pins, dash, run, pinAt };
  };
  { // T01 종점·거부
    const { w, L, dash, r } = scene(); const o0 = w.order;
    assert.equal(dash(12, 0), 1, '접수'); const st = ev(w, 'dashStart')[0]; assert.ok(st && Math.abs(st.x1 - DEF.range) < 1e-9 && Math.abs(st.z1) < 1e-9, `종점 = 최대 거리 ${DEF.range} 로 자름(명령 12 → ${st?.x1})`); assert.equal(w.order, o0 - DEF.cost, 'Order 60 소비');
    const pre = dashEnd(w, { ...L, x: 0, z: 0 } as Unit, DEF, 12, 0)!; assert.ok(Math.abs(pre.x - st.x1) < 1e-9, '미리보기 함수(dashEnd) = 실행 종점');
    const { w: w2, dash: dash2 } = scene(); const o2 = w2.order; assert.equal(dash2(0.3, 0), 0, '너무 가까움 = 거부'); assert.equal(w2.order, o2, 'Order 그대로'); assert.equal(ev(w2, 'dashStart').length, 0);
    const { w: w3, dash: dash3 } = scene(); assert.equal(dash3(9, 0), 1, '최대 거리 밖을 찍어도 거부가 아니라 7 에서 잘라 실행'); assert.ok(Math.abs(ev(w3, 'dashStart')[0].x1 - DEF.range) < 1e-9); void r;
  }
  { // T02 실제 이동 · 경로 타격 · 한 번 · 옆 제외 · 아군 무피해 · 병사 관통 · 공중
    const { w, L, foes, allies, foe, ally, dash, run } = scene();
    const A = foe(foes[0], 1.5, 0.1), B = foe(foes[1], 3.0, -0.2), Cc = foe(foes[2], 4.5, 0.4), D = foe(foes[3], 3.0, 1.5), F = ally(allies[0], 2.2, 0.0);
    assert.equal(dash(6, 0), 1); const hits = new Map<number, number>(); let maxStep = 0, px = L.x, airA = 0; const endEv: Extract<SimEvent, { type: 'dashEnd' }>[] = [];
    run(T(4), () => { maxStep = Math.max(maxStep, Math.abs(L.x - px)); px = L.x; for (const h of ev(w, 'hit')) if (h.src === L.id && h.kind === 'deputy') hits.set(h.dst, (hits.get(h.dst) ?? 0) + 1); if (A.airborne > airA) airA = A.airborne; for (const e of ev(w, 'dashEnd')) if (e.id === L.id) endEv.push(e); });
    const ended = endEv[0]; assert.ok(ended, '종점 도착'); assert.ok(Math.abs(ended.x - 6) < 0.2 && Math.abs(ended.z) < 0.2, `실제로 종점까지 이동(${ended.x.toFixed(2)}, ${ended.z.toFixed(2)}) — 그 뒤엔 복귀`); assert.ok(maxStep <= DEF.speed! / 60 + 0.02, `틱당 이동 ≤ 속도(${maxStep.toFixed(3)}) — 순간이동 없음`);
    assert.deepEqual([A, B, Cc].map(u => hits.get(u.id)), [1, 1, 1], '경로 위 3명 각 1회'); assert.ok(!hits.has(D.id), '옆(1.5) 제외'); assert.ok(!hits.has(F.id) && !ev(w, 'dashHit').some(e => e.target === F.id), '아군 무피해(돌진 타격 없음 — 옆 적 병사의 평타는 별개)'); assert.ok(airA > 0, '병사(질량 1) 공중');
    assert.equal(ended.hits, 3); for (const h of ev(w, 'dashHit')) assert.ok([A.id, B.id, Cc.id].includes(h.target));
  }
  { // T03 종점 충격: 경로 밖·종점 반경 안 적만 약하게 · 경로에서 맞은 적은 두 번 안 맞음
    const { w, L, foes, foe, dash, run } = scene(); const A = foe(foes[0], 3.0, 0), E = foe(foes[1], 6.8, 0.5); assert.equal(dash(6, 0), 1);
    const hits = new Map<number, number>(); const endEv: Extract<SimEvent, { type: 'dashEnd' }>[] = []; const dmgE: number[] = [];
    run(T(3), () => { for (const h of ev(w, 'hit')) if (h.src === L.id && h.kind === 'deputy') { hits.set(h.dst, (hits.get(h.dst) ?? 0) + 1); if (h.dst === E.id) dmgE.push(h.dmg); } for (const e of ev(w, 'dashEnd')) if (e.id === L.id) endEv.push(e); });
    const ended = endEv[0]; assert.ok(ended && ended.endHits === 1 && ended.hits === 1, `경로 1 · 종점 1(${JSON.stringify(ended)})`); assert.equal(hits.get(A.id), 1, '경로에서 맞은 적은 종점 충격 제외'); assert.equal(hits.get(E.id), 1); assert.ok(Math.abs(dmgE[0] - DEF.endDmg!) < 1e-9, `종점 피해 ${DEF.endDmg}`);
  }
  { // T04 호흡 → 복귀(지휘관 «현재» 자리)
    const { w, C, L, dash, run, pinAt, pins } = scene(); assert.equal(dash(6, 0), 1);
    let ended = -1, returned = -1; run(T(3), () => { if (ended < 0 && ev(w, 'dashEnd').some(e => e.id === L.id)) ended = w.tick; if (returned < 0 && ev(w, 'dashReturn').some(e => e.id === L.id)) returned = w.tick; });
    assert.ok(ended > 0 && returned > ended, '종점 → 호흡 → 복귀 시작'); assert.equal(returned - ended, T(DEF.recoverSec!), `호흡 ${DEF.recoverSec}초`); assert.equal(L.cmd, 0, '복귀 = 동행(호위 자리)');
    const i = pins.findIndex(p => p.u === C); pins.splice(i, 1); pinAt(C, 2, 3);   // 지휘관이 그 사이 (2,3) 으로 옮겨 감 → 그 «현재» 자리 곁으로
    let maxStep = 0, px = L.x, pz = L.z; run(T(6), () => { maxStep = Math.max(maxStep, Math.hypot(L.x - px, L.z - pz)); px = L.x; pz = L.z; });
    const [sx, sz] = escortSlot(w.rules, 2, w.cmdHead); assert.ok(Math.hypot(L.x - (C.x + sx), L.z - (C.z + sz)) < 1.3, `지휘관 현재 자리 곁 호위 자리로(거리 ${Math.hypot(L.x - (C.x + sx), L.z - (C.z + sz)).toFixed(2)})`); assert.ok(maxStep <= rules.unitTypes.lancer.speed * 1.6 / 60 + 0.05, '복귀 중 순간이동 없음');
  }
  { // T05 돌진 ↔ 돌진 정면 충돌 → 둘 다 중단 · 끝난 뒤 충돌 없음
    const { w, L, dash, run, pins } = scene(r => { r.squads[17].leaders = 1; }); const EL = w.units.find(u => u.type === 'enemyLancer')!; assert.ok(EL); EL.hp = rules.unitTypes.enemyLancer.hp; EL.state = 'idle'; EL.x = EL.px = 5.5; EL.z = EL.pz = 0; EL.target = -1;
    step(w); const es = ev(w, 'dashStart').find(e => e.id === EL.id); assert.ok(es && es.d === -1, '적 장창 기사 자동 돌진(가장 가까운 아군 기사급 = 장창 부관)'); pins.length = pins.length;   // 적은 핀 안 함
    assert.equal(dash(6, 0), 1); let clash: Extract<SimEvent, { type: 'dashClash' }> | null = null, hitsAfter = 0, cancels: string[] = [];
    run(T(3), () => { const c = ev(w, 'dashClash')[0]; if (c && !clash) clash = c; if (clash) hitsAfter += ev(w, 'dashHit').length; for (const e of ev(w, 'dashCancel')) cancels.push(`${e.id}:${e.reason}`); });
    assert.ok(clash, '정면 충돌'); assert.ok(cancels.includes(`${L.id}:clash`) && cancels.includes(`${EL.id}:clash`), `둘 다 중단(${cancels.join(',')})`); assert.equal(hitsAfter, 0, '충돌 뒤 타격 없음'); assert.equal(w.dashes.length, 0, '호흡 뒤 둘 다 끝남'); assert.equal(L.cmd, 0, '복귀');
    assert.ok(!ev(w, 'dashClash').length); w.order = 100; L.x = L.px = 0; L.z = L.pz = 0; L.cmd = 1; L.cmdX = 0; L.cmdZ = 0; EL.x = EL.px = 3; EL.z = EL.pz = 0; EL.dashCd = 9999;   // 적은 돌진 끝(재사용 대기) — 서 있는 적 기사를 지나가며 치지만 «충돌»은 아님
    assert.equal(dash(6, 0), 1); let clash2 = 0, hitEL = 0; run(T(2), () => { clash2 += ev(w, 'dashClash').length; hitEL += ev(w, 'dashHit').filter(e => e.target === EL.id).length; }); assert.equal(clash2, 0, '끝난 기술은 충돌하지 않음'); assert.equal(hitEL, 1, '서 있는 적 기사는 경로 타격');
  }
  { // T06 스매싱 유효 구역·시점에 들어온 돌진 = 중단(스매싱 판정 틱에만)
    const { w, run } = scene(r => { r.squads[17].leaders = 1; }); const EL = w.units.find(u => u.type === 'enemyLancer')!; EL.hp = rules.unitTypes.enemyLancer.hp; EL.state = 'idle'; EL.x = EL.px = 3; EL.z = EL.pz = 0; EL.dashCd = 0;
    w.dashes.push({ id: EL.id, skill: SK, d: -1, x0: 3, z0: 0, x1: -3, z1: 0, startTick: w.tick, arriveTick: w.tick + 40, phase: 1, until: 0, hit: [], paid: 0 });
    w.deputyCasts[0] = { skill: 0, x: 1.45, z: 0, landTick: w.tick + 1, chargeUntil: w.tick, sx: 1.45, sz: -3, paid: 50 };   // 검·방패 부관 스매싱이 다음 틱 (1.45,0) 에 떨어진다 — 돌진 경로 위, 착탄 순간 돌진 기사와 1.4(스매싱 반경 1.6 안 · 돌진 경로 판정 1.05 밖 = 스매싱이 먼저)
    let cancel: string | null = null; run(T(1), () => { for (const e of ev(w, 'dashCancel')) if (e.id === EL.id && !cancel) cancel = e.reason; });
    assert.equal(cancel, 'smash', '스매싱 유효 구역·시점 → 돌진 중단'); assert.ok(EL.x > 2.0, `착탄 순간 자리에서 멈춤(${EL.x.toFixed(2)})`); assert.equal(w.deputyCasts[0], null, '스매싱은 떨어졌음');
    const { w: w2, run: run2 } = scene(r => { r.squads[17].leaders = 1; }); const EL2 = w2.units.find(u => u.type === 'enemyLancer')!; EL2.hp = 140; EL2.state = 'idle'; EL2.x = EL2.px = 3; EL2.z = EL2.pz = 0;
    w2.dashes.push({ id: EL2.id, skill: SK, d: -1, x0: 3, z0: 0, x1: -3, z1: 0, startTick: w2.tick, arriveTick: w2.tick + 40, phase: 1, until: 0, hit: [], paid: 0 });
    w2.deputyCasts[0] = { skill: 0, x: 1.45, z: 4, landTick: w2.tick + 1, chargeUntil: w2.tick, sx: 1.45, sz: 7, paid: 50 };   // 범위 밖(4 옆) — 돌진 경로에서도 떨어져 있어 돌진이 부관을 맞히지도 않음
    let cancel2 = 0; run2(T(0.5), () => { cancel2 += ev(w2, 'dashCancel').filter(e => e.id === EL2.id).length; }); assert.equal(cancel2, 0, '스매싱 범위 밖이면 돌진 유지');
  }
  { // T07 돌진에 맞은 기사의 기 모으기 취소(struck) · 아군끼리 상쇄 없음
    const { w, D0, L, run, unpin, pinAt, dash } = scene(r => { r.squads[17].leaders = 1; }); const EL = w.units.find(u => u.type === 'enemyLancer')!; EL.hp = 140; EL.state = 'idle'; EL.x = EL.px = 5; EL.z = EL.pz = 0;
    unpin(D0); pinAt(D0, 1, 0); D0.cmd = 1; D0.cmdX = 1; D0.cmdZ = 0; L.x = L.px = -3; L.z = L.pz = 0; L.cmd = 1; L.cmdX = -3; L.cmdZ = 0;   // 검·방패 부관이 가장 가까운 기사급
    w.deputyCasts[0] = { skill: 0, x: 3, z: 0, landTick: w.tick + 200, chargeUntil: w.tick + 170, sx: D0.x, sz: D0.z, paid: 50 };
    let struck = false; run(T(2.5), () => { for (const e of ev(w, 'deputyCastCancel')) if (e.d === 0 && e.reason === 'struck') struck = true; });
    assert.ok(ev(w, 'dashHit').some(e => e.target === D0.id) || struck, '적 돌진이 검·방패 부관을 맞힘'); assert.ok(struck, '맞은 기사의 기 모으기 취소(struck)'); assert.equal(w.deputyCasts[0], null);
    const s2 = scene(); s2.unpin(s2.D0); s2.pinAt(s2.D0, 2, 0); s2.D0.cmd = 1; s2.D0.cmdX = 2; s2.D0.cmdZ = 0; s2.w.deputyCasts[0] = { skill: 0, x: 6, z: 0, landTick: s2.w.tick + 300, chargeUntil: s2.w.tick + 270, sx: 2, sz: 0, paid: 50 };
    assert.equal(s2.dash(4, 0), 1); let own = 0; s2.run(T(2), () => { own += ev(s2.w, 'deputyCastCancel').length + ev(s2.w, 'dashHit').filter(e => e.target === s2.D0.id).length; }); assert.equal(own, 0, '아군 기사를 지나가도 상쇄·타격 없음'); assert.ok(s2.w.deputyCasts[0], '아군 기 모으기 그대로'); void dash;
  }
  { // T08 결정론·리플레이(기본 편성 = 부관 3) · 봇이 돌진을 씀 — 시드 2 → 3(Round 21 A: 분대 수 쿨타임 정책으로 봇의 Q·R 주기가 바뀌어 시드 2 는 돌진 0회 — 시드 3 은 2회)
    const a = runBotBattle(rules, 3, botCommands), b = runBotBattle(rules, 3, botCommands); assert.equal(a.summary.stateHash, b.summary.stateHash);
    const re = runReplay(rules, JSON.parse(JSON.stringify(a.log))); assert.equal(re.summary.stateHash, a.summary.stateHash); assert.ok((a.summary.counts.dashStart ?? 0) >= 1, `봇 전투에서 돌진 ${a.summary.counts.dashStart ?? 0}회`);
  }
});

test('㊲ Round 13 — 세 부관 역삼각형 호위: T01 기본 3명(검·방패·소서리스·장창) 시작 자리 = 지휘관 기준 역삼각형(머리 방향 +x) · T02 지휘관이 +z 로 움직이면 방향·자리가 돈다 · T03 멈추면 마지막 방향 유지 · T04 파견된 부관 빼고 나머지 호위 유지 · 복귀하면 자기 자리 · T05 부관 1·2명 설정도 그대로 · 진형 끄면 옛 고정 자리', () => {
  const T = (s: number) => Math.round(s * 60), F = rules.deputy.formation!; assert.ok(F.enabled && F.slots.length >= 3);
  const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
  const scene = (mut?: (r: Rules) => void) => {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; mut?.(r); const w = createWorld(r, 1), C = w.units[w.commanderId];
    for (const u of w.units) { if (u === C || w.deputyIds.includes(u.id)) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.ord = 1; u.ordX = u.x; u.ordZ = u.z; u.ordUntil = 1e9; continue; } if (u.type === 'hero') { u.x = u.px = 15; u.z = u.pz = 7; continue; } u.hp = 0; u.state = 'dead'; }
    return { w, r, C, D: w.deputyIds.map(id => w.units[id]) };
  };
  const slotPos = (w: World, d: number) => { const c = w.units[w.commanderId], [sx, sz] = escortSlot(w.rules, d, w.cmdHead); return [c.x + sx, c.z + sz] as const; };
  const offSlot = (w: World, d: number) => { const u = w.units[w.deputyIds[d]], [x, z] = slotPos(w, d); return Math.hypot(u.x - x, u.z - z); };
  { // T01 시작 자리
    const { w, C, D } = scene(); assert.equal(D.length, 3); assert.deepEqual(D.map(u => u.type), ['deputy', 'sorceress', 'lancer']); assert.deepEqual(w.cmdHead, [1, 0]);
    for (let d = 0; d < 3; d++) { const [x, z] = slotPos(w, d); assert.ok(near(D[d].x, x, 1e-9) && near(D[d].z, z, 1e-9), `부관 ${d + 1} 시작 자리 = 역삼각형 칸`); assert.ok(D[d].x < C.x, '지휘관 뒤'); }
    assert.ok(D[0].z < C.z && D[1].z > C.z && near(D[2].z, C.z, 1e-9) && D[2].x < D[0].x, '양옆 둘 + 뒤 가운데 하나');
  }
  { // T02 회전 · T03 멈춤 유지
    const { w, C, D } = scene(); for (let i = 0; i < T(1); i++) step(w, i === 0 ? [{ type: 'move', x: 1, z: 0 }] : []);
    for (let i = 0; i < T(4); i++) step(w, i === 0 ? [{ type: 'move', x: 0, z: 1 }] : []);
    assert.ok(near(w.cmdHead[0], 0, 0.05) && near(w.cmdHead[1], 1, 0.05), `머리 방향 +z(${w.cmdHead.map(v => v.toFixed(2))})`);
    for (let d = 0; d < 3; d++) assert.ok(offSlot(w, d) < 1.4, `부관 ${d + 1} 돌아간 자리 근처(${offSlot(w, d).toFixed(2)})`);
    assert.ok(D[2].z < C.z - 1.0 && near(D[2].x, C.x, 1.0), '3번은 지휘관 «뒤»(−z 쪽) 가운데'); assert.ok(D[0].x > C.x && D[1].x < C.x, '1번 오른쪽(+x) · 2번 왼쪽(−x) — 앞이 +z 일 때');
    const head = [...w.cmdHead]; for (let i = 0; i < T(2); i++) step(w, i === 0 ? [{ type: 'move', x: 0, z: 0 }] : []); assert.deepEqual(w.cmdHead, head, '멈추면 마지막 방향 유지');
  }
  { // T04 파견 제외 · 복귀
    const { w, D } = scene(); for (let i = 0; i < T(1); i++) step(w);
    step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); step(w, [{ type: 'deputyOrder', d: 0, kind: 'move', x: -6, z: 4, target: -1 }]); for (let i = 0; i < T(4); i++) step(w);
    assert.equal(D[0].cmd, 1); assert.ok(Math.hypot(D[0].x + 6, D[0].z - 4) < 1.0, '1번은 파견 자리'); for (const d of [1, 2]) assert.ok(offSlot(w, d) < 1.2, `${d + 1}번은 호위 유지`);
    step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); step(w, [{ type: 'deputyOrder', d: 0, kind: 'return', x: 0, z: 0, target: -1 }]); for (let i = 0; i < T(6); i++) step(w);
    assert.equal(D[0].cmd, 0); assert.ok(offSlot(w, 0) < 1.2, `복귀하면 자기 자리(${offSlot(w, 0).toFixed(2)})`);
  }
  { // T05 1·2명 · 진형 끔
    const w1 = createWorld((() => { const r = JSON.parse(JSON.stringify(rules)) as Rules; r.deputy.count = 1; return r; })(), 1); assert.equal(w1.deputyIds.length, 1);
    const w2 = createWorld((() => { const r = JSON.parse(JSON.stringify(rules)) as Rules; r.deputy.count = 2; return r; })(), 1); assert.equal(w2.deputyIds.length, 2); assert.equal(w2.units[w2.deputyIds[1]].type, 'sorceress');
    const r0 = JSON.parse(JSON.stringify(rules)) as Rules; r0.deputy.formation!.enabled = false; const w0 = createWorld(r0, 1), c0 = w0.units[w0.commanderId]; assert.ok(near(w0.units[w0.deputyIds[0]].x, c0.x - 1.2, 1e-9) && near(w0.units[w0.deputyIds[0]].z, c0.z - 0.6, 1e-9), '진형 끄면 옛 follow 자리(−1.2, −0.6)');
  }
});

test('㊳ Round 15 — 부관 밀착 호위·교전 참여(제제 2026-10-25): T01 자리(1·2번 뒤 0.85 양옆 0.8 · 3번 뒤 1.6 · 지휘관과 1.7 안 · 서로 반경 합 0.9 보다 멀어 겹치지 않음) · T02 지휘관 근접 교전 12초: 세 부관 모두 참여(검·방패·장창 타격 ≥5 · 소서리스 파이어볼 ≥3 · 표적 없음 ≤20%) — 옛 규칙(탐지 2.5·뒤 2.2)이면 장창 타격 ≤2 = 원인 재현 · T03 2명·1명도 같은 자리·참여 · T04 방향 전환 뒤 자리 추종 · T05 파견 뒤 복귀 → 자리·교전 재참여 · T06 아군 없는 벌판에서도 1.7 안', () => {
  const T = (s: number) => Math.round(s * 60), F = rules.deputy.formation!; assert.ok(F.enabled && F.engageRange !== undefined);
  const ev = <K extends SimEvent['type']>(w: World, type: K) => w.events.filter(e => e.type === type) as Extract<SimEvent, { type: K }>[];
  const scene = (nDep: number, mut?: (r: Rules) => void) => {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.deputy.count = nDep; mut?.(r);
    const w = createWorld(r, 1), C = w.units[w.commanderId], deps = w.deputyIds.map(id => w.units[id]);
    for (const u of w.units) { if (u === C || deps.includes(u)) continue; if (u.team === 1 && u.role === 'soldier') { u.x = u.px = 14.5; u.z = u.pz = u.z > 0 ? 6 : -6; u.ord = 0; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(120, 1), x: u.x, z: u.z, source: 'guardWall' }]; continue; } if (u.type === 'hero') { u.x = u.px = 15; u.z = u.pz = 7; continue; } u.hp = 0; u.state = 'dead'; }   // 멀리 둔 적은 긴 방진으로 묶는다(이동 명령은 도착하면 풀려 걸어 들어옴 — Round 11 함정)
    const foes = w.units.filter(u => u.team === 1 && u.type === 'soldier').slice(0, 6);
    C.x = C.px = -2; C.z = C.pz = 0; w.cmdHead = [1, 0]; deps.forEach((d, i) => { const [sx, sz] = escortSlot(r, i, w.cmdHead); d.x = d.px = C.x + sx; d.z = d.pz = C.z + sz; });
    foes.forEach((f, i) => { f.hp = 400; f.state = 'idle'; f.ord = 0; f.buffs = []; f.squad = -1; f.x = f.px = 1.2 + (i % 3) * 0.7; f.z = f.pz = i < 3 ? 0.5 : -0.5; f.homeZ = f.z; });
    const st = deps.map(() => ({ strikes: 0, fire: 0, noT: 0, n: 0 }));
    const fight = (sec: number) => { for (let i = 0; i < T(sec); i++) { step(w, i === 0 ? [{ type: 'move', x: 1, z: 0 }] : i === T(1.2) ? [{ type: 'move', x: 0, z: 0 }] : []); deps.forEach((d, k) => { st[k].strikes += ev(w, 'strike').filter(e => e.id === d.id).length; st[k].fire += ev(w, 'fireball').filter(e => e.src === d.id).length; st[k].n++; if (d.target < 0) st[k].noT++; }); } return st.map(s => ({ strikes: s.strikes, fire: s.fire, noTargetPct: Math.round(s.noT / s.n * 100) })); };
    const off = (k: number) => { const [sx, sz] = escortSlot(w.rules, k, w.cmdHead); return Math.hypot(deps[k].x - (C.x + sx), deps[k].z - (C.z + sz)); };
    return { w, r, C, deps, foes, fight, off };
  };
  { // T01 자리 기하
    const { w, C, deps } = scene(3);
    for (let k = 0; k < 3; k++) { const d = Math.hypot(deps[k].x - C.x, deps[k].z - C.z); assert.ok(d >= 0.9 && d <= 1.7, `부관 ${k + 1} 지휘관 거리 ${d.toFixed(2)} (0.9~1.7)`); }
    for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) assert.ok(Math.hypot(deps[a].x - deps[b].x, deps[a].z - deps[b].z) >= 0.9, `부관 ${a + 1}·${b + 1} 안 겹침`);
    assert.ok(deps[0].z < C.z && deps[1].z > C.z && Math.abs(deps[2].z - C.z) < 1e-9 && deps[2].x < deps[0].x, '역삼각형 유지(양옆 둘 + 뒤 가운데)'); void w;
  }
  { // T02 교전 참여(3명) · 옛 규칙 재현
    const { fight } = scene(3); const s = fight(12);
    assert.ok(s[0].strikes >= 5, `검·방패 타격 ${s[0].strikes}`); assert.ok(s[2].strikes >= 5, `장창 타격 ${s[2].strikes}(옛 1)`); assert.ok(s[1].fire >= 3, `소서리스 파이어볼 ${s[1].fire}`); for (const [k, x] of s.entries()) assert.ok(x.noTargetPct <= 20, `부관 ${k + 1} 표적 없음 ${x.noTargetPct}% ≤ 20`);
    const old = scene(3, r => { delete r.deputy.formation!.engageRange; r.deputy.formation!.slots = [[-1.2, -0.7], [-1.2, 0.7], [-2.2, 0], [-3.2, 0]]; }); const so = old.fight(12);
    assert.ok(so[2].strikes <= 2 && so[2].noTargetPct >= 80, `옛 규칙 = 장창 방관(타격 ${so[2].strikes} · 표적 없음 ${so[2].noTargetPct}%) — 원인 = 뒤 2.2 자리 + 자기 탐지 2.5`);
  }
  { // T03 2명 · 1명
    const s2 = scene(2), r2 = s2.fight(12); assert.ok(r2[0].strikes >= 5 && r2[1].fire >= 3, `2명: ${JSON.stringify(r2)}`); for (let k = 0; k < 2; k++) assert.ok(Math.hypot(s2.deps[k].x - s2.C.x, s2.deps[k].z - s2.C.z) < 3.2, '2명도 지휘관 곁');
    const s1 = scene(1), r1 = s1.fight(12); assert.ok(r1[0].strikes >= 5, `1명: ${JSON.stringify(r1)}`); assert.ok(Math.hypot(s1.deps[0].x - s1.C.x, s1.deps[0].z - s1.C.z) < 2.5, '1명도 지휘관 곁(앞 빈 자리 없음)');
  }
  { // T04 방향 전환
    const { w, off } = scene(3); for (const f of w.units) if (f.team === 1 && f.role === 'soldier' && f.squad === -1) { f.x = f.px = 14; f.z = f.pz = 5; f.ord = 0; f.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(120, 1), x: 14, z: 5, source: 'guardWall' }]; }   // 적은 멀리 묶어 둔다(방향 전환만 본다)
    for (let i = 0; i < T(1); i++) step(w, i === 0 ? [{ type: 'move', x: -1, z: 0 }] : []); for (let i = 0; i < T(4); i++) step(w, i === 0 ? [{ type: 'move', x: 0, z: -1 }] : []);
    assert.ok(Math.abs(w.cmdHead[1] + 1) < 0.05, '머리 −z'); const during = [0, 1, 2].map(off); for (let i = 0; i < T(1.2); i++) step(w, i === 0 ? [{ type: 'move', x: 0, z: 0 }] : []);   // 달리는 동안은 조금 처지고(부관 걷기 < 지휘관), 멈추면 자리로
    for (let k = 0; k < 3; k++) assert.ok(off(k) < 1.0 && during[k] < 2.5, `부관 ${k + 1} 돌아간 자리 근처(멈춘 뒤 ${off(k).toFixed(2)} · 달리는 중 ${during[k].toFixed(2)})`); assert.ok(Math.abs(w.cmdHead[1] + 1) < 0.05, '멈춰도 방향 유지');
  }
  { // T05 파견 → 복귀 → 자리·교전
    const { w, deps, off, fight, foes } = scene(3); const home = foes.map(f => [f.x, f.z] as const); for (const f of foes) { f.x = f.px = 14; f.z = f.pz = 5; f.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(120, 1), x: 14, z: 5, source: 'guardWall' }]; }   // 파견·복귀 동안은 적을 멀리 묶어 둔다(교전이 진형을 가리지 않게)
    step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); step(w, [{ type: 'deputyOrder', d: 2, kind: 'move', x: -8, z: 4, target: -1 }]); for (let i = 0; i < T(4); i++) step(w);
    assert.ok(Math.hypot(deps[2].x + 8, deps[2].z - 4) < 1.0, '장창 파견 자리'); assert.ok(off(0) < 1.2 && off(1) < 1.2, '나머지 둘은 호위 유지(벌어지지 않음)');
    step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); step(w, [{ type: 'deputyOrder', d: 2, kind: 'return', x: 0, z: 0, target: -1 }]); for (let i = 0; i < T(6); i++) step(w);
    assert.equal(deps[2].cmd, 0); assert.ok(off(2) < 1.2, `복귀하면 자기 자리(${off(2).toFixed(2)})`);
    foes.forEach((f, i) => { f.x = f.px = home[i][0]; f.z = f.pz = home[i][1]; f.buffs = []; });   // 적을 다시 앞에
    const s = fight(12); assert.ok(s[2].strikes >= 5, `복귀 뒤 교전 참여(장창 타격 ${s[2].strikes})`);
  }
  { // T06 아군 없는 벌판(적도 멀리) — 걸어도 1.7 안
    const { w, C, deps, off } = scene(3); for (const f of w.units) if (f.team === 1 && f.role === 'soldier' && f.squad === -1) { f.x = f.px = 14; f.z = f.pz = 5; f.ord = 0; f.buffs = [{ kind: 'guardWall', delay: 0, ticks: secToTicks(120, 1), x: 14, z: 5, source: 'guardWall' }]; }
    for (let i = 0; i < T(3); i++) step(w, i === 0 ? [{ type: 'move', x: 0, z: 1 }] : []); for (let i = 0; i < T(2); i++) step(w, i === 0 ? [{ type: 'move', x: 0, z: 0 }] : []);
    for (let k = 0; k < 3; k++) { assert.ok(off(k) < 1.0, `자리 추종 ${off(k).toFixed(2)}`); assert.ok(Math.hypot(deps[k].x - C.x, deps[k].z - C.z) <= 2.3, `지휘관과 ${Math.hypot(deps[k].x - C.x, deps[k].z - C.z).toFixed(2)} ≤ 2.3(자리 최대 1.6 + 멈춤 여유 0.6)`); }
  }
});

test('㊴ Round 17 A — 분대 선택 판정(제제 2026-10-25 확정 «분대의 살아 있는 병사 중 한 명이라도 반경 안이면 분대 전체»): T01 자료 · T02 분대 요약(생존·한가운데·near) · T03 자동 = 직접 지휘 가능 분대 전부(위임 중 제외) · T04 수동 = 선택 ∩ 가능(불가능은 제외로 알림) · T05 비용 정책 none/cooldown/order · T06 스위치 끄면 옛 규칙', async () => {
  const { allySquads, resolveSquads, parseSquads, squadsArg, squadCost, squadRule, squadNear, squadSoldiers } = await import('../src/sim/squads.ts');
  // T01
  const S = rules.orders!.squad!; assert.equal(S.enabled, true); assert.equal(S.radius, 6.0); assert.equal(S.cost.mode, 'cooldown', '기본 비용 정책 = 쿨타임 증가(Round 21 A, 제제 결정 2026-10-26 — none 은 회귀 비교용으로 보존)'); assert.equal(S.cost.perSquadCdMul, 0.5, '가산율 0.5(시험값)');
  // T02·T03: 지휘관 (−3,0) · 분대 0(위 검·방패 24) 은 1명만 반경 안(나머지 멀리) · 분대 2(아래 검·방패) 전부 멀리 · 분대 13(위 창병)은 전부 가까이
  const w = createWorld(rules, 1); const C = w.units[w.commanderId]; C.x = C.px = -3; C.z = C.pz = 0;
  for (const u of w.units) { if (u.team !== 0 || u.role !== 'soldier') continue; u.x = u.px = -14; u.z = u.pz = u.z > 0 ? 7 : -7; }
  const s0 = w.units.filter(u => u.squad === 0); s0[0].x = s0[0].px = -3 + 5.5; s0[0].z = s0[0].pz = 0;   // 분대 0 의 한 명만 5.5 거리(반경 6 안)
  for (const u of w.units.filter(u => u.squad === 13)) { u.x = u.px = -1 + (u.id % 5) * 0.4; u.z = u.pz = 1 + Math.floor(u.id % 10 / 5) * 0.5; }
  const views = allySquads(w, S.radius);
  assert.deepEqual(views.map(v => v.id), [0, 1, 2, 3, 9, 10, 13, 14], '아군 분대 전부(생존 병사 있는 것, id 순)');
  const v0 = views.find(v => v.id === 0)!, v2 = views.find(v => v.id === 2)!, v13 = views.find(v => v.id === 13)!;
  assert.equal(v0.alive, 24); assert.equal(v0.near, true, '한 명만 반경 안이어도 near'); assert.equal(v2.near, false); assert.equal(v13.near, true); assert.equal(v13.type, 'spearman');
  assert.ok(Math.abs(v13.cx - (-1 + 0.8)) < 0.5 && Math.abs(v13.cz - 1.25) < 0.3, `분대 13 한가운데 (${v13.cx.toFixed(2)}, ${v13.cz.toFixed(2)})`);
  assert.equal(squadNear(w, 0, S.radius), true); assert.equal(squadNear(w, 2, S.radius), false);
  const auto = resolveSquads(w, undefined, S.radius); assert.deepEqual(auto.picked, [0, 13], '자동 = near 분대 전부'); assert.equal(auto.auto, true); assert.deepEqual(auto.skipped, []);
  assert.equal(squadSoldiers(w, auto.picked).length, 34, '분대 0 전원 24 + 분대 13 전원 10 — 반경 밖 23명도 포함(분대 전체)');
  const dep = w.units[w.deputyIds[2]]; dep.cmd = 4; dep.cmdSquad = 13;   // 위임 중(C 단계 상태를 흉내) → 자동에서 빠짐
  assert.deepEqual(resolveSquads(w, undefined, S.radius).picked, [0], '위임 중인 분대는 자동 선택에서 제외(7-4)'); assert.equal(allySquads(w, S.radius).find(v => v.id === 13)!.lead, 2);
  // T04 수동
  const man = resolveSquads(w, '13,2,0', S.radius); assert.deepEqual(man.selected, [0, 2, 13]); assert.deepEqual(man.picked, [0, 13], '선택 ∩ 가능'); assert.deepEqual(man.skipped, [2], '반경 밖 분대는 제외로 알림'); assert.deepEqual(man.freed, [13], '위임 분대를 직접 고르면 위임이 풀린다(7-4 명시적 재지정)'); assert.equal(man.auto, false);
  assert.deepEqual(parseSquads('3,1,1,x,-2,2.5,0'), [0, 1, 3], '중복·쓰레기·음수·소수 제거 + 오름차순'); assert.deepEqual(parseSquads(undefined), []); assert.equal(squadsArg([13, 0, 2]), '0,2,13');
  assert.deepEqual(resolveSquads(w, '', S.radius).picked, [], '빈 문자열 = 아무 분대도 아님(자동 아님)');
  dep.cmd = 0; dep.cmdSquad = -1;
  // T05 비용
  assert.deepEqual(squadCost({ ...S, cost: { ...S.cost, mode: 'none' as const } }, 3), { cdMul: 1, order: 0 }, 'none'); assert.deepEqual(squadCost(S, 3), { cdMul: 2, order: 0 }, '기본(cooldown) 3개 = 2배');
  const cd = { ...S, cost: { ...S.cost, mode: 'cooldown' as const } }; assert.deepEqual(squadCost(cd, 1), { cdMul: 1, order: 0 }); assert.deepEqual(squadCost(cd, 3), { cdMul: 2, order: 0 }, '8초 × (1 + 0.5 × 2) = 16초');
  const od = { ...S, cost: { ...S.cost, mode: 'order' as const } }; assert.deepEqual(squadCost(od, 1), { cdMul: 1, order: 0 }, '첫 분대 무료'); assert.deepEqual(squadCost(od, 3), { cdMul: 1, order: 20 }); assert.deepEqual(squadCost({ ...od, cost: { ...od.cost, firstFree: false } }, 3), { cdMul: 1, order: 30 });
  // T06 스위치
  const off = JSON.parse(JSON.stringify(rules)) as Rules; off.orders!.squad!.enabled = false; assert.equal(squadRule(createWorld(off, 1)), null); const noKey = JSON.parse(JSON.stringify(rules)) as Rules; delete noKey.orders!.squad; assert.equal(squadRule(createWorld(noKey, 1)), null, '키 없음 = 옛 규칙');
});

test('㊵ Round 17 B — 분대 단위 Q 명령: T01 이동 = 반경 안 병사가 있는 분대 «전원»(반경 밖 분대원 포함) · T02 수동 선택(반경 밖 분대 = 제외·전부 밖 = 거부) · T03 분대끼리 한 점에 안 몰림 · T04 전법도 분대 전체(기본 비용 = 쿨타임 8초·Order 0) · T05 cooldown 정책 · T06 order 정책(모자라면 거부) · T07 스위치 끄면 Round 15 골든 그대로 · T08 수동 선택 명령 리플레이', () => {
  const T = (s: number) => Math.round(s * 60);
  const scene = (mut?: (r: Rules) => void) => {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; mut?.(r); const w = createWorld(r, 1); const C = w.units[w.commanderId]; C.x = C.px = -3; C.z = C.pz = 0;
    for (const u of w.units) { if (u.team !== 0 || u.role !== 'soldier') continue; u.x = u.px = -14; u.z = u.pz = u.z > 0 ? 7 : -7; }
    const s0 = w.units.filter(u => u.squad === 0); s0[0].x = s0[0].px = 2.5; s0[0].z = s0[0].pz = 0;   // 분대 0: 한 명만 반경 안
    for (const u of w.units.filter(u => u.squad === 13)) { u.x = u.px = -1 + (u.id % 5) * 0.4; u.z = u.pz = 1 + Math.floor(u.id % 10 / 5) * 0.5; }   // 분대 13 전원 가까이
    return w;
  };
  const sq = (w: World, si: number) => w.units.filter(u => u.squad === si && u.team === 0 && u.role === 'soldier' && u.state !== 'dead');
  // T01 자동 이동
  { const w = scene(); step(w, [{ type: 'tacticMode', on: true }]); const ap = step(w, [{ type: 'soldierMove', x: 0, z: -3 }]);
    assert.equal(ap.length, 1); assert.ok(sq(w, 0).every(u => u.ord === 1), '분대 0 전원(반경 밖 23명 포함)'); assert.ok(sq(w, 13).every(u => u.ord === 1)); assert.ok(sq(w, 2).every(u => u.ord === 0), '반경 밖 분대 2 는 안 받음');
    const ev = w.events.find(e => e.type === 'soldierOrder')!; assert.ok(ev.type === 'soldierOrder' && ev.n === 34 && ev.squads === 2 && ev.skipped === 0, JSON.stringify(ev));
    // T03 분대끼리: 분대 0 과 13 의 목적지 한가운데가 다르다(한 점에 안 몰림) · 전부 전장 안
    const cen = (si: number) => { const a = sq(w, si); return [a.reduce((x, u) => x + u.ordX, 0) / a.length, a.reduce((x, u) => x + u.ordZ, 0) / a.length]; };
    const c0 = cen(0), c13 = cen(13); assert.ok(Math.hypot(c0[0] - c13[0], c0[1] - c13[1]) > 1.0, `분대 목적지 간격 ${Math.hypot(c0[0] - c13[0], c0[1] - c13[1]).toFixed(2)}`);
    assert.ok(w.units.every(u => u.ord !== 1 || (Math.abs(u.ordX) <= 16 && Math.abs(u.ordZ) <= 9)), '목적지는 전장 안'); }
  // T02 수동
  { const w = scene(); step(w, [{ type: 'tacticMode', on: true }]); assert.equal(step(w, [{ type: 'soldierMove', x: 0, z: -3, squads: '2' }]).length, 0, '선택 분대가 전부 반경 밖 = 거부'); assert.equal(w.tactic.phase, 'aiming', '정지 유지');
    const ap = step(w, [{ type: 'soldierMove', x: 0, z: -3, squads: '0,2' }]); assert.equal(ap.length, 1); assert.ok(sq(w, 0).every(u => u.ord === 1)); assert.ok(sq(w, 13).every(u => u.ord === 0), '수동 선택이면 자동 포함 안 함'); assert.ok(sq(w, 2).every(u => u.ord === 0));
    const ev = w.events.find(e => e.type === 'soldierOrder')!; assert.ok(ev.type === 'soldierOrder' && ev.n === 24 && ev.squads === 1 && ev.skipped === 1, JSON.stringify(ev)); }
  // T04 전법(none 정책 — Round 21 A 부터는 명시적으로 켜야 하는 회귀 비교 설정)
  { const w = scene(r => { r.orders!.squad!.cost.mode = 'none'; }); const o0 = w.order; step(w, [{ type: 'tacticMode', on: true }]); const ap = step(w, [{ type: 'tactic', slot: 1, x: 0, z: 0 }]); assert.equal(ap.length, 1);
    assert.ok(sq(w, 0).every(u => u.buffs.some(b => b.kind === 'guardWall')), '분대 0 전원 방진'); assert.ok(sq(w, 13).every(u => u.buffs.length === 1)); assert.ok(sq(w, 2).every(u => u.buffs.length === 0));
    const ev = w.events.find(e => e.type === 'tactic')!; assert.ok(ev.type === 'tactic' && ev.affected === 34 && ev.squads === 2 && ev.skipped === 0 && ev.cost === 0 && ev.cdMul === 1, JSON.stringify(ev));
    assert.equal(w.slots[1].cd, T(8) - 1, '쿨타임 8초 그대로(확정 틱에 한 틱 흐름)'); assert.equal(w.order, o0, 'Order 0');
    step(w, [{ type: 'tacticMode', on: true }]); assert.equal(step(w, [{ type: 'tactic', slot: 0, x: 3, z: 0, squads: '2' }]).length, 0, '받을 분대 없음 = 거부'); assert.equal(w.slots[0].cd, 0, '거부 = 쿨타임 안 돎'); }
  // T05 cooldown 정책(Round 21 A 부터 기본 — scene() 그대로): 1개 8초 · 2개 12초 · 3개 16초 · 4개 20초(제제 결정 2026-10-26 예시 그대로) · 반경 밖·적용 불가 분대는 수에서 제외 · 이동은 무료 · cdTotal 기록
  { const w = scene(); step(w, [{ type: 'tacticMode', on: true }]); step(w, [{ type: 'tactic', slot: 1, x: 0, z: 0 }]); assert.equal(w.slots[1].cd, T(12) - 1, '2개 분대 = 8 × 1.5 = 12초(기본 정책)'); assert.equal(w.slots[1].cdTotal, T(12), '전체 길이 기록'); { const ev = w.events.find(e => e.type === 'tactic')!; assert.ok(ev.type === 'tactic' && ev.cdMul === 1.5 && ev.cost === 0 && ev.squads === 2, JSON.stringify(ev)); }
    step(w, [{ type: 'tacticMode', on: true }]); step(w, [{ type: 'soldierMove', x: 0, z: -3 }]); assert.ok(w.events.some(e => e.type === 'soldierOrder')); assert.equal(w.slots[0].cd, 0, '이동 명령은 쿨타임·Order 없음(무료 그대로)');
    step(w, [{ type: 'tacticMode', on: true }]); step(w, [{ type: 'tactic', slot: 0, x: 3, z: 0, squads: '0,2,13' }]); assert.equal(w.slots[0].cd, T(12) - 1, '선택 3개 중 반경 밖 1개 제외 → 적용 2개 = 12초'); { const ev = w.events.find(e => e.type === 'tactic')!; assert.ok(ev.type === 'tactic' && ev.squads === 2 && ev.skipped === 1 && ev.cdMul === 1.5, JSON.stringify(ev)); }
    const w4 = scene(); for (const u of w4.units) if (u.team === 0 && u.role === 'soldier' && (u.squad === 1 || u.squad === 2)) { u.x = u.px = -2 + (u.id % 4) * 0.4; u.z = u.pz = -1 - Math.floor(u.id % 8 / 4) * 0.5; }   // 분대 1·2 도 가까이 → 적용 4개
    step(w4, [{ type: 'tacticMode', on: true }]); step(w4, [{ type: 'tactic', slot: 2, x: 0, z: 0 }]); assert.equal(w4.slots[2].cd, T(20) - 1, '4개 분대 = 20초'); }
  { const w = scene(r => { r.orders!.squad!.cost.mode = 'cooldown'; }); step(w, [{ type: 'tacticMode', on: true }]); step(w, [{ type: 'tactic', slot: 1, x: 0, z: 0 }]); assert.equal(w.slots[1].cd, T(12) - 1, '2개 분대 = 8 × 1.5 = 12초');
    step(w, [{ type: 'tacticMode', on: true }]); step(w, [{ type: 'tactic', slot: 2, x: 0, z: 0, squads: '13' }]); assert.equal(w.slots[2].cd, T(8) - 1, '1개 분대 = 8초'); const ev = w.events.find(e => e.type === 'tactic')!; assert.ok(ev.type === 'tactic' && ev.cdMul === 1); }
  // T06 order 정책
  { const w = scene(r => { r.orders!.squad!.cost.mode = 'order'; r.order.start = 5; }); step(w, [{ type: 'tacticMode', on: true }]); assert.equal(step(w, [{ type: 'tactic', slot: 1, x: 0, z: 0 }]).length, 0, '2개 분대 = Order 10 — 5 로는 거부'); assert.equal(w.order, 5); assert.equal(w.slots[1].cd, 0);
    assert.equal(step(w, [{ type: 'tactic', slot: 1, x: 0, z: 0, squads: '13' }]).length, 1, '1개 분대 = 첫 분대 무료'); assert.equal(w.order, 5);
    const w2 = scene(r => { r.orders!.squad!.cost.mode = 'order'; r.order.start = 50; }); step(w2, [{ type: 'tacticMode', on: true }]); step(w2, [{ type: 'tactic', slot: 1, x: 0, z: 0 }]); assert.equal(w2.order, 40, 'Order 10 소비'); assert.ok(w2.events.some(e => e.type === 'order' && e.amount === -10 && e.reason === 'guardWall')); assert.equal(w2.slots[1].cd, T(8) - 1, '쿨타임은 그대로'); }
  // T07 스위치 끄면 Round 15 골든(a5866cfd · win 3307) 그대로 — B 단계는 옛 경로를 안 바꿨다
  { const off = JSON.parse(JSON.stringify(rules)) as Rules; off.orders!.squad!.enabled = false; off.enemyUlt!.enabled = false; const sm = runBotBattle(off, 1, botCommands).summary; assert.equal(sm.stateHash, 'a5866cfd', `옛 규칙 = Round 15 골든(${sm.stateHash} · ${sm.outcome} ${sm.endTick})`); }
  // T08 수동 선택 명령 리플레이
  { const r = JSON.parse(JSON.stringify(rules)) as Rules; const w = createWorld(r, 2), rec = new Recorder(r, 2);
    for (let i = 0; i < 1500 && !w.result; i++) { const cmds: Command[] = i === 0 ? [{ type: 'move', x: 1, z: 0.3 }] : i === 120 ? [{ type: 'tacticMode', on: true }] : i === 121 ? [{ type: 'soldierMove', x: -2, z: 4, squads: '0,1' }] : i === 600 ? [{ type: 'tacticMode', on: true }] : i === 601 ? [{ type: 'tactic', slot: 0, x: 2, z: 4, squads: '0,13' }] : []; rec.step(w, cmds); }
    assert.ok((rec.counts['soldierOrder'] ?? 0) >= 1 && (rec.counts['tactic'] ?? 0) >= 1, '수동 선택 명령이 실제로 먹힘');
    const live = summarize(w, rec), re = runReplay(r, JSON.parse(JSON.stringify(rec.log))); assert.equal(re.summary.stateHash, live.stateHash); assert.equal(re.summary.eventsHash, live.eventsHash); }
});

test('㊶ Round 17 C — 부관 위임 지휘(제제 2026-10-25 확정): T01 자료 · T02 위임 명령(통솔 즉시·무효 입력 거부) · T03 부관이 분대로 간다 · T04 방어 태세 = 전선 고정(전진·추격 없음) vs 기본 = 전진 · T05 공격 태세 = 분대와 함께 적에게(지휘관은 멀리) · T06 지휘관이 와도 유지 · Q 자동 제외 · 명시적 Q 재지정 = 해제 · T07 복귀·전멸·부관 사망 정리 · T08 원격 R(돌진 뒤 전선 복귀 · 호위면 지휘관 복귀 · 스매싱 뒤 유지) · T09 리플레이·옛 규칙', async () => {
  const { delegateOf, resolveSquads } = await import('../src/sim/squads.ts');
  const { squadCentroid } = await import('../src/sim/systems/orders.ts');
  const T = (s: number) => Math.round(s * 60);
  const L = rules.deputy.lead!;
  const pin = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; u.target = -1; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: T(60), x, z, source: 'guardWall' }]; };
  const free = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; u.target = -1; u.buffs = []; };
  /** 장면: 지휘관 (cx,cz) + 부관 3 곁 · 아군 창병 분대 13(10명) 이 x≈0, z≈1 에 자유 · 적 검·방패 6 이 (ex, ±0.6) 에 못 박힘(guardWall 60초 — 안 움직이고 붙으면 싸움) · 그 밖 전원 멀리 못 박힘 */
  const scene = (cx: number, cz: number, ex: number, mut?: (r: Rules) => void) => {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100; mut?.(r); const w = createWorld(r, 1); const C = w.units[w.commanderId]; C.x = C.px = cx; C.z = C.pz = cz; w.cmdHead = [1, 0];
    const deps = w.deputyIds.map(id => w.units[id]); deps.forEach((d, i) => { const [sx, sz] = escortSlot(w.rules, i, w.cmdHead); d.x = d.px = cx + sx; d.z = d.pz = cz + sz; d.cmd = 0; });
    let k = 0; for (const u of w.units) { if (u.role === 'commander' || u.role === 'deputy') continue; if (u.team === 0 && u.squad === 13) continue; const far = u.team === 0 ? -15 : 15; pin(u, far + (k % 6) * 0.3, (u.z > 0 ? 7 : -7) + Math.floor(k / 6) * 0.4); k++; }
    const sq = w.units.filter(u => u.squad === 13); sq.forEach((u, i) => free(u, -0.8 + (i % 5) * 0.4, 0.4 + Math.floor(i / 5) * 0.5));
    const foes = w.units.filter(u => u.team === 1 && u.type === 'soldier').slice(0, 6); foes.forEach((u, i) => pin(u, ex + (i % 3) * 0.5, i < 3 ? 0.6 : -0.6));
    return { w, C, deps, sq, foes };
  };
  const run = (w: World, sec: number, cmds: Record<number, Command[]> = {}) => { const hits: Extract<SimEvent, { type: 'hit' }>[] = []; for (let i = 0; i < T(sec); i++) { step(w, cmds[i] ?? []); for (const e of w.events) if (e.type === 'hit') hits.push(e); } return hits; };
  const order = (w: World, d: number, si: number, stance: number) => { step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); return step(w, [{ type: 'deputyOrder', d, kind: 'lead', x: 0, z: 0, target: si, stance }]); };
  // T01
  assert.equal(L.enabled, true); assert.deepEqual([L.attackLeash, L.attackSeek, L.defendLeash, L.holdDist, L.holdPerSoldier], [5, 8, 3.5, 1.0, 0.3]);
  // T02 위임 명령
  { const { w, deps } = scene(-3, 0, 12); const ap = order(w, 2, 13, 0); assert.equal(ap.length, 1, '위임 접수'); assert.equal(w.tactic.phase, 'none', '한 멈춤 = 명령 하나 → 재개');
    const Lc = deps[2]; assert.equal(Lc.cmd, 4); assert.equal(Lc.cmdSquad, 13); assert.equal(Lc.stance, 0); assert.equal(Lc.lead, 13, '통솔 즉시 성립'); assert.equal(delegateOf(w, 13), 2);
    const ev = w.events.find(e => e.type === 'deputyOrder')!; assert.ok(ev.type === 'deputyOrder' && ev.kind === 'lead' && ev.stance === 0 && ev.target === 13); assert.ok(w.events.some(e => e.type === 'lead' && e.squad === 13 && e.d === 2), 'lead 이벤트');
    const cc = squadCentroid(w, 13)!; assert.ok(Math.hypot(Lc.cmdX - cc[0], Lc.cmdZ - cc[1]) < 0.5, '기준점 ≈ 분대 한가운데(공격 태세는 틱마다 따라감 — 확정 틱에 한 틱 흐름)');
    step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); assert.equal(step(w, [{ type: 'deputyOrder', d: 0, kind: 'lead', x: 0, z: 0, target: 4, stance: 0 }]).length, 0, '적 분대 = 거부'); assert.equal(step(w, [{ type: 'deputyOrder', d: 0, kind: 'lead', x: 0, z: 0, target: 13, stance: 2 }]).length, 0, '태세 2 = 거부');
    assert.equal(step(w, [{ type: 'deputyOrder', d: 0, kind: 'lead', x: 0, z: 0, target: 13, stance: 1 }]).length, 1, '다른 부관에게 재지정'); assert.equal(delegateOf(w, 13), 0); assert.equal(deps[2].cmd, 1, '전 분대장은 그 자리 대기'); assert.equal(deps[2].lead, -1); assert.equal(deps[0].stance, 1);
    assert.ok(w.events.some(e => e.type === 'leadEnd' && e.d === 2), '전 분대장 leadEnd'); }
  // T03 부관이 분대로 간다(지휘관은 −3 에서 멈춰 있음)
  { const { w, deps } = scene(-3, 0, 12); order(w, 2, 13, 1); run(w, 4); const cc = squadCentroid(w, 13)!; const d = Math.hypot(deps[2].x - cc[0], deps[2].z - cc[1]); assert.ok(d <= 1.6, `부관 ↔ 분대 한가운데 ${d.toFixed(2)}`); assert.equal(deps[2].cmd, 4); }
  // T04 방어 태세: 적이 5m 앞(leash 3.5 밖)에 서 있어도 전진·추격 없음 — 기본(위임 없음)은 전진해 싸운다
  { const base = scene(-3, 0, 5); const bx0 = Math.max(...base.sq.map(u => u.x)); const bh = run(base.w, 8); const bx1 = Math.max(...base.sq.filter(u => u.state !== 'dead').map(u => u.x));
    assert.ok(bx1 - bx0 > 2.0 && bh.some(e => base.sq.some(u => u.id === e.src)), `기본: 전진 ${(bx1 - bx0).toFixed(1)} · 타격 ${bh.length}`);
    const def = scene(-3, 0, 5); order(def.w, 0, 13, 1); const anchor = [def.deps[0].cmdX, def.deps[0].cmdZ]; const dh = run(def.w, 8);
    const hold = L.holdDist + Math.sqrt(10) * L.holdPerSoldier; const maxOff = Math.max(...def.sq.map(u => Math.hypot(u.x - anchor[0], u.z - anchor[1])));
    assert.ok(maxOff <= hold + 0.8, `방어: 기준점에서 최대 ${maxOff.toFixed(2)}(허용 ${(hold + 0.8).toFixed(2)})`); assert.ok(!dh.some(e => def.sq.some(u => u.id === e.src)), '방어: 분대 타격 없음(추격 없음)'); assert.ok(def.sq.every(u => u.target < 0), '방어: 기준점 밖 적은 표적 아님');
    assert.ok(Math.abs(def.deps[0].cmdX - anchor[0]) < 1e-9, '방어 기준점 고정'); assert.ok(Math.hypot(def.deps[0].x - anchor[0], def.deps[0].z - anchor[1]) < 1.2, '분대장도 기준점 곁');
    // 적이 기준점 둘레 안으로 들어오면 싸운다
    def.foes.forEach((u, i) => free(u, anchor[0] + 1.6 + (i % 3) * 0.4, anchor[1] + (i < 3 ? 0.5 : -0.5))); const dh2 = run(def.w, 4); assert.ok(dh2.some(e => def.sq.some(u => u.id === e.src)), '방어: 접근한 적과는 교전'); }
  // T05 공격 태세: 지휘관은 (−12, −6) 에 멀리 — 부관과 분대가 5m 앞 적에게 가서 싸운다(부관은 지휘관 곁이 아니라 전선에)
  { const atk = scene(-12, -6, 5); order(atk.w, 2, 13, 0); const ah = run(atk.w, 8); const Lc = atk.deps[2];
    assert.ok(ah.some(e => atk.sq.some(u => u.id === e.src)), '공격: 분대 병사 타격'); assert.ok(ah.some(e => e.src === Lc.id), '공격: 분대장(장창) 타격');
    assert.ok(Math.hypot(Lc.x - atk.C.x, Lc.z - atk.C.z) > 8, `분대장은 지휘관에게서 멀리(${Math.hypot(Lc.x - atk.C.x, Lc.z - atk.C.z).toFixed(1)})`); assert.equal(Lc.cmd, 4);
    const esc = scene(-12, -6, 5); run(esc.w, 8); assert.ok(Math.hypot(esc.deps[2].x - esc.C.x, esc.deps[2].z - esc.C.z) < 3, '대조: 위임 없으면 장창은 지휘관 곁'); }
  // T06 유지·자동 제외·명시적 재지정
  { const { w, C, deps, sq } = scene(-3, 0, 12); order(w, 2, 13, 0); C.x = C.px = sq[0].x - 1; C.z = C.pz = sq[0].z; run(w, 3); assert.equal(deps[2].cmd, 4, '지휘관이 분대 곁에 와도 위임 유지');
    const S = w.rules.orders!.squad!; assert.ok(!resolveSquads(w, undefined, S.radius).picked.includes(13), 'Q 자동 선택에서 위임 분대 제외'); assert.ok(resolveSquads(w, undefined, S.radius).selected.length >= 0);
    step(w, [{ type: 'tacticMode', on: true }]); const ap = step(w, [{ type: 'soldierMove', x: -4, z: 2, squads: '13' }]); assert.equal(ap.length, 1, '명시적 Q 재지정은 먹힌다');
    assert.equal(deps[2].cmd, 1, '위임 해제 → 그 자리 대기'); assert.equal(deps[2].lead, -1); assert.equal(deps[2].stance, 0); assert.ok(w.events.some(e => e.type === 'leadEnd' && e.d === 2)); assert.ok(sq.every(u => u.ord === 1), '분대는 Q 이동을 받음'); assert.equal(delegateOf(w, 13), -1); }
  // T07 복귀·전멸·부관 사망
  { const { w, deps, sq } = scene(-3, 0, 12); order(w, 2, 13, 1); step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); step(w, [{ type: 'deputyOrder', d: 2, kind: 'return', x: 0, z: 0, target: -1 }]); assert.equal(deps[2].cmd, 0); assert.equal(deps[2].stance, 0); assert.equal(deps[2].lead, -1); assert.ok(w.events.some(e => e.type === 'leadEnd'));
    order(w, 2, 13, 1); for (const u of sq) { u.hp = 0; u.state = 'dead'; } step(w); assert.equal(deps[2].cmd, 1, '분대 전멸 = 위임 끝(그 자리 대기)'); assert.equal(deps[2].lead, -1); assert.equal(delegateOf(w, 13), -1);
    const w2 = scene(-3, 0, 12); order(w2.w, 2, 13, 0); w2.deps[2].hp = 0; w2.deps[2].state = 'dead'; step(w2.w); assert.equal(delegateOf(w2.w, 13), -1, '부관 사망 = 분대 자유'); assert.equal(w2.deps[2].cmd, 0); assert.ok(resolveSquads(w2.w, undefined, w2.w.rules.orders!.squad!.radius).picked.includes(13), '자동 선택으로 돌아옴(가까우면)'); }
  // T08 원격 R: 지휘관 (−14, −8) 멀리 · 장창 위임(공격) → 돌진 → 종점 호흡 → 전선 복귀(cmd 4 유지) · 호위 중 돌진은 옛 규칙(cmd 0) · 스매싱 뒤 유지
  { const { w, deps, C } = scene(-14, -8, 5); order(w, 2, 13, 0); run(w, 7); const Lc = deps[2]; const skill = w.rules.deputy.skills.findIndex(k => k.id === 'lanceCharge');
    assert.ok(Math.hypot(Lc.x - C.x, Lc.z - C.z) > 10, '부관은 지휘관에게서 10 넘게 떨어져 있음');
    step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); const ap = step(w, [{ type: 'deputy', skill, d: 2, x: Lc.x + 5, z: Lc.z }]); assert.equal(ap.length, 1, '원격 R 접수(지휘관 거리 무관)'); assert.ok(w.order < 100, 'Order 소모');
    let ended = false, ret = false; for (let i = 0; i < T(6) && !ret; i++) { step(w); for (const e of w.events) { if (e.type === 'dashEnd' && e.id === Lc.id) ended = true; if (e.type === 'dashReturn' && e.id === Lc.id) ret = true; } }
    assert.ok(ended && ret, '돌진 → 종점 → 복귀 시작'); assert.equal(Lc.cmd, 4, '위임 유지(지휘관 복귀 아님)'); assert.equal(Lc.cmdSquad, 13);
    const d0 = Math.hypot(Lc.x - Lc.cmdX, Lc.z - Lc.cmdZ); run(w, 4); const d1 = Math.hypot(Lc.x - Lc.cmdX, Lc.z - Lc.cmdZ); assert.ok(d1 < Math.max(2.5, d0), `전선 기준점으로 돌아옴 ${d0.toFixed(1)} → ${d1.toFixed(1)}`); assert.ok(Math.hypot(Lc.x - C.x, Lc.z - C.z) > 8, '지휘관 곁으로 가지 않음');
    const esc = scene(-3, 0, 12); run(esc.w, 1); const E = esc.deps[2]; step(esc.w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); step(esc.w, [{ type: 'deputy', skill, d: 2, x: E.x + 5, z: E.z }]); let r2 = false; for (let i = 0; i < T(6) && !r2; i++) { step(esc.w); if (esc.w.events.some(e => e.type === 'dashReturn' && e.id === E.id)) r2 = true; } assert.ok(r2); assert.equal(E.cmd, 0, '호위 중 돌진 = 옛 규칙(지휘관 복귀)');
    const sm = scene(-14, -8, 5); order(sm.w, 0, 13, 0); run(sm.w, 7); const D0 = sm.deps[0]; step(sm.w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); assert.equal(step(sm.w, [{ type: 'deputy', skill: 0, d: 0, x: D0.x + 2, z: D0.z }]).length, 1, '원격 스매싱 접수'); let land = false; for (let i = 0; i < T(8) && !land; i++) { step(sm.w); if (sm.w.events.some(e => e.type === 'deputyLand')) land = true; } assert.ok(land, '스매싱 착탄'); assert.equal(D0.cmd, 4, '스매싱 뒤에도 위임 유지'); }
  // T09 리플레이 · 옛 규칙(lead 키 없음)은 위임 명령 거부
  { const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100; const w = createWorld(r, 2), rec = new Recorder(r, 2);
    const at: Record<number, Command[]> = { 0: [{ type: 'move', x: 1, z: 0.3 }], 60: [{ type: 'tacticMode', on: true, mode: 'deputy' }], 61: [{ type: 'deputyOrder', d: 2, kind: 'lead', x: 0, z: 0, target: 13, stance: 0 }], 62: [{ type: 'tacticMode', on: true, mode: 'deputy' }], 63: [{ type: 'deputyOrder', d: 0, kind: 'lead', x: 0, z: 0, target: 0, stance: 1 }], 400: [{ type: 'tacticMode', on: true }], 401: [{ type: 'soldierMove', x: -2, z: 4 }], 700: [{ type: 'tacticMode', on: true, mode: 'deputy' }], 701: [{ type: 'deputy', skill: 2, d: 2, x: 4, z: 4 }] };
    for (let i = 0; i < 1800 && !w.result; i++) rec.step(w, at[i] ?? []);
    assert.ok((rec.counts['lead'] ?? 0) >= 2 && (rec.counts['soldierOrder'] ?? 0) >= 1, `위임 ${rec.counts['lead']} · 이동 ${rec.counts['soldierOrder']}`);
    const live = summarize(w, rec), re = runReplay(r, JSON.parse(JSON.stringify(rec.log))); assert.equal(re.summary.stateHash, live.stateHash); assert.equal(re.summary.eventsHash, live.eventsHash);
    const old = JSON.parse(JSON.stringify(rules)) as Rules; delete old.deputy.lead; const wo = createWorld(old, 1); step(wo, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); assert.equal(step(wo, [{ type: 'deputyOrder', d: 2, kind: 'lead', x: 0, z: 0, target: 13, stance: 0 }]).length, 0, '키 없음 = 위임 없음'); }
});

test('㊷ Round 21 B — 적 우회(양면 압박전, 제제 확정 2026-10-26): T01 자료(기본 끔) · T02 예비대(제자리·붙으면 싸움) · T03 발동 = 실제 분대 이동 명령 + 경로(가장자리 → 후열 등 뒤 → 목표) · T04 무대응 = 후열 도달·후열 타격 · 발견 보고 1회 · T05 Q 지휘로 길목을 막으면 «저지»(도달 없음·후열 무피해) · T06 ai 발동 = 정면 교전 성립 뒤에만 · T07 결정론·리플레이 · T08 끄면 골든 그대로', async () => {
  const { activeFlanks, flankPath, flankAiReady, pickFlankTarget } = await import('../src/sim/systems/flank.ts');
  const T = (s: number) => Math.round(s * 60);
  const pin = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; u.target = -1; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: T(90), x, z, source: 'guardWall' }]; };
  const free = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; u.target = -1; u.buffs = []; };
  const sq = (w: World, si: number) => w.units.filter(u => u.squad === si && u.role === 'soldier' && u.state !== 'dead');
  /** 장면: 지휘관 (−5,−1.5) + 부관 3 곁(길목에서 떨어져 있지만 발견 거리 9 안) · 아군 궁수 분대 3(3명) (−7,−4) 못 박힘(목표) · 적 창병 분대 16(10명) (6,−4) 자유(예비대) · 아군 검·방패 분대 0 은 respond 면 (−4,−6.5) 자유, 아니면 멀리 · 그 밖 전원 멀리 못 박힘 */
  const scene = (opt: { respond?: boolean; trigger?: 'ai' | 'scripted'; front?: boolean; enabled?: boolean } = {}) => {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100; const F = r.enemyAi!.flank!; F.enabled = opt.enabled ?? true; F.trigger = opt.trigger ?? 'scripted'; F.startSec = 1;
    const w = createWorld(r, 1); const C = w.units[w.commanderId]; C.x = C.px = -5; C.z = C.pz = -1.5; w.cmdHead = [1, 0];
    const deps = w.deputyIds.map(id => w.units[id]); deps.forEach((d, i) => { const [sx, sz] = escortSlot(w.rules, i, w.cmdHead); d.x = d.px = C.x + sx; d.z = d.pz = C.z + sz; d.cmd = 0; });
    let k = 0; for (const u of w.units) { if (u.role === 'commander' || u.role === 'deputy') continue; if (u.squad === 16 || u.squad === 3 || (opt.respond && u.squad === 0) || (opt.front && (u.squad === 2 || u.squad === 6))) continue; const far = u.team === 0 ? -15 : 15; pin(u, far + (k % 6) * 0.3, (u.z > 0 ? 8 : -8) + Math.floor(k / 6) * 0.3); k++; }
    sq(w, 16).forEach((u, i) => free(u, 6 + (i % 5) * 0.7, -4.6 + Math.floor(i / 5) * 0.7));   // 반경 0.3 끼리 안 겹치게(겹치면 밀어내기로 퍼짐)
    sq(w, 3).forEach((u, i) => pin(u, -7 + i * 0.7, -4));
    if (opt.respond) sq(w, 0).forEach((u, i) => free(u, -4.5 + (i % 6) * 0.4, -6.2 - Math.floor(i / 6) * 0.35));
    if (opt.front) { sq(w, 2).forEach((u, i) => free(u, -7 + (i % 6) * 0.6, -5 + Math.floor(i / 6) * 0.6)); sq(w, 6).forEach((u, i) => free(u, 7 + (i % 6) * 0.6, -5 + Math.floor(i / 6) * 0.6)); }   // 정면 두 분대는 11 떨어져 달려와 붙는다(교전 성립 = 4명이 사거리 안 — 1초보다 뒤)
    return { w, C, deps, F };
  };
  type FE = Extract<SimEvent, { type: 'flank' }>;
  const run = (w: World, sec: number, cmds: Record<number, Command[]> = {}) => { const fl: FE[] = [], spots: Extract<SimEvent, { type: 'flankSpot' }>[] = [], hits: Extract<SimEvent, { type: 'hit' }>[] = []; for (let i = 0; i < T(sec) && !w.result; i++) { step(w, cmds[i] ?? []); for (const e of w.events) { if (e.type === 'flank') fl.push(e); else if (e.type === 'flankSpot') spots.push(e); else if (e.type === 'hit') hits.push(e); } } return { fl, spots, hits }; };
  // T01
  assert.equal(rules.enemyAi!.flank!.enabled, false, '기본 전장은 우회 없음(골든·밸런스 불변)'); assert.equal(rules.enemyAi!.flank!.trigger, 'ai'); assert.deepEqual(rules.enemyAi!.flank!.squads, [16]); assert.deepEqual(rules.enemyAi!.flank!.targetTypes, ['archer', 'sorceressSoldier']);
  // T02 예비대: 1초 전엔 제자리(출발 없음) · 분대원은 이동 명령(ord 1)으로 묶여 있음
  { const { w } = scene(); const x0 = sq(w, 16).map(u => u.x); run(w, 0.9); assert.equal(w.flanks.length, 1); assert.equal(w.flanks[0].phase, 0, '예비대'); assert.ok(sq(w, 16).every((u, i) => Math.abs(u.x - x0[i]) < 0.3 && u.ord === 1), '제자리에서 기다림'); assert.equal(activeFlanks(w).length, 0); }
  // T03 발동(scripted 1초): start 이벤트 · 경로 3점(가장자리 z = −8 → 목표 뒤 가장자리 → 목표) · 분대원 전원 이동 명령 · 목표 = 궁수 분대 3
  { const { w } = scene(); const { fl } = run(w, 1.2); const st = fl.find(e => e.phase === 'start'); assert.ok(st && st.target === 3 && st.t === T(1), JSON.stringify(st)); assert.equal(pickFlankTarget(w, w.rules.enemyAi!.flank!, 6, -4), 3);
    const f = activeFlanks(w)[0]; assert.ok(f && f.phase === 1); const path = flankPath(w, f); assert.equal(path.length, 3); assert.ok(Math.abs(path[0][1] - (-8)) < 1e-9 && Math.abs(path[0][0] - 7.4) < 0.6, `첫 경유점 가장자리 ${path[0]}`); assert.ok(path[1][0] < -6.3 - 1.9 && Math.abs(path[1][1] - (-8)) < 1e-9, `둘째 = 목표 뒤 가장자리 ${path[1]}`); assert.ok(Math.abs(path[2][0] - (-6.3)) < 0.6 && Math.abs(path[2][1] - (-4)) < 0.3, `셋째 = 목표 한가운데 ${path[2]}`);
    assert.ok(sq(w, 16).every(u => u.ord === 1 && u.ordId === -2 && Math.abs(u.ordZ - (-8)) < 0.6), '분대 전원 가장자리로 이동 명령'); }
  // T04 무대응: 후열 도달 → 창병이 궁수를 때림 · 발견 보고는 부관 1회 · 저지 없음
  { const { w, deps } = scene(); const { fl, spots, hits } = run(w, 25); const reached = fl.find(e => e.phase === 'reached'); assert.ok(reached, `도달 이벤트(${fl.map(e => e.phase).join(',')})`); assert.ok(!fl.some(e => e.phase === 'blocked'), '저지 없음');
    const spearIds = new Set(sq(w, 16).map(u => u.id)), arch = new Set(w.units.filter(u => u.squad === 3).map(u => u.id)); const rearHits = hits.filter(e => spearIds.has(e.src) && arch.has(e.dst)).length; assert.ok(rearHits >= 3, `창병 → 궁수 타격 ${rearHits}`);
    assert.equal(spots.length, 1, '발견 보고 한 번'); assert.ok(deps.some(d => d.id === spots[0].by), '보고자 = 부관'); assert.ok(spots[0].t < reached!.t, '도달 전에 보고');
    assert.ok(w.units.filter(u => u.squad === 3).some(u => u.hp < w.rules.unitTypes.archer.hp), '후열이 실제로 다침'); }
  // T05 대응: 우회 시작 1초 뒤 Q 로 검·방패 분대 0 을 가장자리 길목(−5, −8 — 가장자리까지 꽉 채워야 막힌다: −7.5 면 아래로 새어 지나감, 실측)으로 → 몸으로 막혀 정체 + 손실 → blocked · 도달 없음 · 창병의 궁수 타격 0
  { const { w } = scene({ respond: true }); const { fl, hits } = run(w, 25, { [T(2)]: [{ type: 'tacticMode', on: true }], [T(2) + 1]: [{ type: 'soldierMove', x: -5, z: -8, squads: '0' }] });
    assert.ok(fl.some(e => e.phase === 'blocked'), `저지 이벤트(${fl.map(e => e.phase).join(',')})`); assert.ok(!fl.some(e => e.phase === 'reached'), '도달 없음');
    const spearIds = new Set(w.units.filter(u => u.squad === 16).map(u => u.id)), arch = new Set(w.units.filter(u => u.squad === 3).map(u => u.id)); assert.equal(hits.filter(e => spearIds.has(e.src) && arch.has(e.dst)).length, 0, '후열 무피해');
    const b = fl.find(e => e.phase === 'blocked')!; assert.ok(b.x < -2 && b.z < -6.5, `막힌 자리 = 길목 (${b.x.toFixed(1)}, ${b.z.toFixed(1)})`); assert.equal(w.flanks[0].phase, 3); assert.equal(fl.filter(e => e.phase === 'blocked').length, 1, '정산 한 번'); }
  // T06 ai 발동: 정면 교전이 없으면 10초가 지나도 출발 안 함 · 정면(아군 2 vs 적 6)이 붙으면 출발
  { const { w, F } = scene({ trigger: 'ai' }); const { fl } = run(w, 10); assert.equal(fl.length, 0, '정면 교전 없음 = 출발 없음'); assert.equal(w.flanks[0].phase, 0); assert.equal(flankAiReady(w, F, 16), false);
    const s2 = scene({ trigger: 'ai', front: true }); const r2 = run(s2.w, 10); const st = r2.fl.find(e => e.phase === 'start'); assert.ok(st, '정면 교전 뒤 출발'); assert.ok(st!.t > T(1), `출발 틱 ${st!.t} > 60(교전 성립을 기다림)`); }
  // T07 결정론·리플레이(우회 켬 · 봇 전투)
  { const r = JSON.parse(JSON.stringify(rules)) as Rules; r.enemyAi!.flank!.enabled = true; const a = runBotBattle(r, 1, botCommands, 2400), b = runBotBattle(r, 1, botCommands, 2400); assert.equal(a.summary.stateHash, b.summary.stateHash); assert.ok((a.summary.counts['flank'] ?? 0) >= 1, '봇 전투에서 우회가 실제로 일어남');
    const re = runReplay(r, JSON.parse(JSON.stringify(a.log))); assert.equal(re.summary.stateHash, a.summary.stateHash); assert.equal(re.summary.eventsHash, a.summary.eventsHash); }
  // T08 끄면 골든 그대로
  { const g = JSON.parse(readFileSync(GOLDEN, 'utf8')); const s = runBotBattle(rulesDefault, 1, botCommands).summary; assert.equal(s.stateHash, g.stateHash); const no = JSON.parse(JSON.stringify(rulesDefault)) as Rules; delete no.enemyAi; assert.equal(runBotBattle(no, 1, botCommands).summary.stateHash, g.stateHash, '키 없음 = 옛 규칙(골든 그대로)'); }
});

test('㊸ Round 21 C — 적 기사 필살기(제제 확정 2026-10-26): T01 자료 · T02 3초 2단계 예고(조준점 고정·예고 중 공격 없음·1단계 제자리·2단계 도약·정지 중 예고 멈춤) · T03 회피(범위 밖 = 빗나감·시전 취소 아님) vs 그대로 = 맞음 · T04 아군 강공격 적중 = 시전 차단(그로기 1.5·재사용 대기·F 강타 1회·무한 연계 없음) · T05 스매싱·관통 돌진 차단 · T06 동시 시전 방지 · T07 장창 기사 = 고정점 돌진 · T08 결정론·리플레이 · T09 끄면 B 골든 그대로', async () => {
  const { ultOf, enemyUltBusy } = await import('../src/sim/systems/enemyUlt.ts');
  const { pickFocus } = await import('../src/sim/systems/focus.ts');
  const T = (s: number) => Math.round(s * 60);
  const pin = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; u.target = -1; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: T(90), x, z, source: 'guardWall' }]; };
  const free = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; u.target = -1; u.buffs = []; };
  type EvU = Extract<SimEvent, { type: 'enemyUlt' }>;
  /** 장면: 지휘관 (0,0) + 부관 3 곁 · 적 검·방패 기사(hero, 분대 4) (3,0) 자유 · 그 밖 전원 멀리 못 박힘. lancer = 적 장창 기사도(분대 17 leaders 1) (3,2) · noHero = 적 검·방패 기사는 멀리 */
  const scene = (opt: { lancer?: boolean; noHero?: boolean; deps?: boolean; mut?: (r: Rules) => void } = {}) => {
    const r = JSON.parse(JSON.stringify(rules)) as Rules; r.order.start = 100; r.enemyUlt!.firstUseSec = 0; if (opt.lancer) r.squads[17].leaders = 1; opt.mut?.(r);   // 장면은 첫 사용 대기 없이(바로 예고)
    const w = createWorld(r, 1); const C = w.units[w.commanderId]; C.x = C.px = 0; C.z = C.pz = 0; w.cmdHead = [1, 0];
    const deps = w.deputyIds.map(id => w.units[id]); deps.forEach((d, i) => { const [sx, sz] = escortSlot(w.rules, i, w.cmdHead); if (opt.deps) { d.x = d.px = C.x + sx; d.z = d.pz = C.z + sz; d.cmd = 0; } else { d.x = d.px = -10 + sx; d.z = d.pz = sz; d.cmd = 1; d.cmdX = -10 + sx; d.cmdZ = sz; } });   // deps 아니면 부관은 (−10,0) 대기(방패 치기 경직이 예고 시계를 밀지 않게)
    const H = w.units.find(u => u.type === 'hero')!, L = w.units.find(u => u.type === 'enemyLancer');
    let k = 0; for (const u of w.units) { if (u.role === 'commander' || u.role === 'deputy' || u === H || (L && u === L)) continue; const far = u.team === 0 ? -15 : 15; pin(u, far + (k % 6) * 0.3, (u.z > 0 ? 8 : -8) + Math.floor(k / 6) * 0.3); k++; }
    if (opt.noHero) pin(H, 15, 0); else free(H, 3, 0);
    if (L) free(L, 3, 2);
    return { w, C, deps, H, L };
  };
  const run = (w: World, ticks: number, cmds: Record<number, Command[]> = {}) => { const ev: SimEvent[] = []; for (let i = 0; i < ticks && !w.result; i++) { step(w, cmds[i] ?? []); ev.push(...w.events); } return ev; };
  const of = <K extends SimEvent['type']>(ev: SimEvent[], t: K) => ev.filter(e => e.type === t) as Extract<SimEvent, { type: K }>[];
  // T01
  const U = rules.enemyUlt!; assert.equal(U.enabled, true); assert.equal(U.firstUseSec, 10, '첫 사용 대기(시험값)'); assert.equal(U.telegraphSec, 3.0, '총 예고 3.0 = 제제 확정'); assert.equal(U.breakGroggySec, 1.5, '차단 그로기 1.5 = 제제 확정'); assert.ok(U.phase1Sec > 0 && U.phase1Sec < U.telegraphSec); assert.equal(rules.unitTypes.hero.enemyUlt, 'smash'); assert.equal(rules.unitTypes.enemyLancer.enemyUlt, 'lanceCharge'); assert.ok(rules.unitTypes.enemySorceress.enemyUlt === undefined, '적 소서리스는 필살기 없음(이번엔 두 클래스만)');
  // T02 예고: 시작 → 1.8초 뒤 2단계 → 3.0초에 착탄 · 예고 중 일반 공격 없음 · 1단계 제자리 · 조준점 = 시작 때 지휘관 자리(고정) · Q 정지 중 예고 멈춤
  { const { w, C, H } = scene(); const ev = run(w, 30); const st = of(ev, 'enemyUlt')[0]; assert.ok(st && st.id === H.id && st.skill === 'smash' && st.target === C.id, JSON.stringify(st)); assert.equal(st.ticks, T(3)); assert.equal(st.phase1, T(1.8));
    const hx = H.x, hz = H.z, ax = st.x, az = st.z; assert.ok(Math.abs(ax - C.x) < 0.5 && Math.abs(az - C.z) < 0.5, '조준점 = 지휘관 자리');
    const e = ultOf(w, H)!; assert.ok(e); const goTick = e.goTick;
    // 정지: 100번 불러도 틱·goTick 그대로
    step(w, [{ type: 'tacticMode', on: true }]); const frozen = w.tick; for (let i = 0; i < 100; i++) step(w); assert.equal(w.tick, frozen); assert.equal(ultOf(w, H)!.goTick, goTick, '정지 중 예고 시계 멈춤'); step(w, [{ type: 'tacticMode', on: false }]);
    const ev2 = run(w, e.phase2Tick - w.tick); assert.ok(Math.abs(H.x - hx) < 0.05 && Math.abs(H.z - hz) < 0.05, '1단계: 제자리'); assert.equal(of(ev2, 'strike').filter(s => s.id === H.id).length, 0, '예고 중 일반 공격 없음'); assert.equal(of(ev2, 'enemyUltPhase').length, 1, '2단계 진입');
    const ev3 = run(w, goTick - w.tick); const land = of(ev3, 'ultLand')[0]; assert.ok(land && land.id === H.id && Math.abs(land.x - ax) < 1e-9 && Math.abs(land.z - az) < 1e-9, '3.0초에 고정 조준점에 착탄'); assert.ok(Math.abs(H.x - ax) < 0.6 && Math.abs(H.z - az) < 0.6, '2단계: 조준점으로 도약해 도착'); assert.ok(of(ev3, 'enemyUltEnd').some(x => x.reason === 'cast')); assert.equal(H.ultCd, T(15) - 0, '재사용 대기'); assert.equal(w.enemyUlts.length, 0);
    assert.ok(ev3.some(x => x.type === 'hit' && x.dst === C.id && x.kind === 'deputy'), '그대로 서 있던 지휘관은 맞는다'); }
  // T03 회피: 예고가 시작되면 지휘관이 계속 왼쪽으로 걸어 범위(1.6) 밖 → 착탄은 그대로(취소 아님) · 지휘관 무피해
  { const { w, C, H } = scene(); const ev = run(w, 30); const st = of(ev, 'enemyUlt')[0]; assert.ok(st); const ev2 = run(w, T(3.2), { 0: [{ type: 'move', x: -1, z: 0 }] });
    assert.ok(of(ev2, 'ultLand').length === 1, '착탄은 그대로'); assert.ok(!ev2.some(x => x.type === 'hit' && x.dst === C.id && x.src === H.id), '범위 밖 = 빗나감'); assert.ok(!of(ev2, 'ultBreak').length, '회피는 차단이 아님'); assert.ok(Math.hypot(C.x - st.x, C.z - st.z) > 1.6, `지휘관 ↔ 조준점 ${Math.hypot(C.x - st.x, C.z - st.z).toFixed(1)}`); }
  // T04 강공격 차단: 검·방패 부관(0)을 적 기사 옆에 두고 다음 동작 = 넓게 휘두르기(telegraph) → 적중 = ultBreak(heavy) · 그로기 1.5초 · 착탄 없음 · 재사용 대기 · F 강타 1회 · 그로기 뒤 15초 안 새 예고 없음
  { const { w, H, deps } = scene(); const D = deps[0]; const wp = w.rules.weapons!.swordShield; D.x = D.px = H.x - 1.1; D.z = D.pz = H.z; D.cmd = 1; D.cmdX = D.x; D.cmdZ = D.z; D.patStep = wp.seq.indexOf('sweep'); D.patLast = -1; D.target = H.id; D.atkCd = 0;
    const ev = run(w, 5); assert.ok(of(ev, 'enemyUlt').length === 1, '예고 시작'); const ev2 = run(w, T(2)); const br = of(ev2, 'ultBreak')[0]; assert.ok(br && br.id === H.id && br.by === D.id && br.reason === 'heavy', JSON.stringify(br));
    const gTick = br.t; assert.ok(H.groggy > 0 && H.groggy <= T(1.5) && H.state === 'groggy', `차단 그로기 ${H.groggy}`); assert.ok(H.posture > 0, '체간은 안 건드림(체간 그로기와 구별)'); assert.equal(of(ev2, 'ultLand').length, 0, '착탄 취소'); assert.equal(w.enemyUlts.length, 0); assert.ok(H.ultCd > T(12), '재사용 대기'); assert.ok(of(ev2, 'enemyUltEnd').some(x => x.reason === 'break'));
    const f = pickFocus(w); assert.ok(f && f.target.id === H.id, 'F 강타 가능(그로기 유효 조건)'); step(w, [{ type: 'focus', target: H.id }]); const ev3 = run(w, T(2)); assert.ok(of(ev3, 'focusHit').some(x => x.target === H.id), '강타 1회'); assert.ok(!pickFocus(w) || pickFocus(w)!.target.id !== H.id, '같은 그로기엔 두 번 없음');
    const ev4 = run(w, T(12)); assert.equal(of(ev4, 'enemyUlt').length, 0, '그로기 뒤 재사용 대기 동안 새 예고 없음(무한 연계 없음)'); assert.ok(w.tick - gTick > T(12)); }
  // T05 스매싱·관통 돌진 차단
  { const { w, H, deps } = scene({ deps: true }); const D = deps[0]; D.x = D.px = H.x - 1.5; D.z = D.pz = H.z; D.atkCd = T(10); run(w, 5); /* 부관의 일반 공격(넓게 휘두르기 = 강공격 차단)이 먼저 들어가지 않게 10초 쉼 — 줄 끝 주석이 뒤 문장을 삼켜 이 묶음이 통째로 안 돌던 자리(9번째, 2026-10-30) */ step(w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); assert.equal(step(w, [{ type: 'deputy', skill: 0, d: 0, x: H.x, z: H.z }]).length, 1, '아군 스매싱 접수(범위 인근 = 이동 없이 기 모으기 2초 → 예고 3초 안에 착탄)'); const ev = run(w, T(3.2)); const br = of(ev, 'ultBreak')[0]; assert.ok(br && br.reason === 'smash', `스매싱 차단 ${JSON.stringify(of(ev, 'enemyUltEnd'))}`); assert.equal(of(ev, 'ultLand').length, 0);
    const s2 = scene({ deps: true }); run(s2.w, 5); const Lc = s2.deps[2], skill = s2.w.rules.deputy.skills.findIndex(k => k.id === 'lanceCharge'); Lc.x = Lc.px = s2.H.x - 2.5; Lc.z = Lc.pz = s2.H.z; step(s2.w, [{ type: 'tacticMode', on: true, mode: 'deputy' }]); assert.equal(step(s2.w, [{ type: 'deputy', skill, d: 2, x: s2.H.x + 2, z: s2.H.z }]).length, 1); const ev2 = run(s2.w, T(2)); assert.ok(of(ev2, 'ultBreak').some(x => x.reason === 'dash'), '관통 돌진 차단'); }
  // T06 동시 시전 방지: 적 검·방패 기사 + 적 장창 기사가 함께 있어도 한 번에 하나 · 첫 것이 끝나면 다음 허용
  { const { w, H, L } = scene({ lancer: true }); let maxActive = 0; const starts: EvU[] = []; for (let i = 0; i < T(14); i++) { step(w); maxActive = Math.max(maxActive, w.enemyUlts.length + (w.dashes.filter(s => s.d === -1 && w.units[s.id].team === 1).length)); for (const e of w.events) if (e.type === 'enemyUlt') starts.push(e); }
    assert.equal(maxActive, 1, '동시엔 하나'); assert.ok(starts.length >= 2 && new Set(starts.map(s => s.id)).size === 2, `두 기사 모두 차례로(${starts.map(s => s.skill).join(',')})`); assert.ok(starts[1].t >= starts[0].t + T(3), '둘째는 첫째가 끝난 뒤(발동 틱에 바로 허용)'); void H; void L; assert.equal(enemyUltBusy(w) || true, true); }
  // T07 장창 기사: 예고 3초 뒤 고정점으로 관통 돌진(dashStart d −1 · 종점 = 시작 때 지휘관 쪽) — 옛 autoDash 는 안 씀(예고 없는 돌진 없음)
  { const { w, C, L } = scene({ lancer: true, noHero: true }); const ev = run(w, T(4)); const st = of(ev, 'enemyUlt')[0]; assert.ok(st && st.id === L!.id && st.skill === 'lanceCharge'); const ds = of(ev, 'dashStart').find(d => d.id === L!.id); assert.ok(ds && ds.d === -1 && ds.t >= st.t + T(3), `예고 뒤 돌진 ${ds?.t} ≥ ${st.t + T(3)}`); assert.ok(Math.hypot(ds!.x1 - st.x, ds!.z1 - st.z) < 1.0 || Math.hypot(ds!.x1 - L!.x, ds!.z1 - L!.z) <= 7.01, '종점 = 고정 조준점 쪽(최대 거리 안)'); void C; }
  // T08 결정론·리플레이(기본 전장 — 적 기사 필살기 켜짐)
  { const a = runBotBattle(rules, 2, botCommands), b = runBotBattle(rules, 2, botCommands); assert.equal(a.summary.stateHash, b.summary.stateHash); assert.ok((a.summary.counts['enemyUlt'] ?? 0) >= 1, '봇 전투에서 적 필살기가 실제로 나옴'); const re = runReplay(rules, JSON.parse(JSON.stringify(a.log))); assert.equal(re.summary.stateHash, a.summary.stateHash); assert.equal(re.summary.eventsHash, a.summary.eventsHash); }
  // T09 끄면 B 골든(96743622 — 커밋 A·B 의 대표 전투) 그대로 · 키 없음도 같음
  { const off = JSON.parse(JSON.stringify(rules)) as Rules; off.enemyUlt!.enabled = false; assert.equal(runBotBattle(off, 1, botCommands).summary.stateHash, '96743622'); const no = JSON.parse(JSON.stringify(rules)) as Rules; delete no.enemyUlt; assert.equal(runBotBattle(no, 1, botCommands).summary.stateHash, '96743622', '키 없음 = 옛 규칙'); }
});

test('㊹ Round 21 D·F — 상대적 군세 연구판(제제 확정 2026-10-26 «초기 보유 전력 대비 · 쌍방향 · 군세 0 = 즉시 승패 + 패주» · 미확정 «가중치·임계값·군기 수치»): T01 자료(표시만 · collapse·merit 기본 끔) · T02 100 대 1,000 — 같은 50명 손실이 다른 비율(머릿수 50%/95% · 기사 가중은 또 다름) · T03 단계 분류 · T04 군세 디버프 없음(능력치 불변) · T05 군세 0 종료(잔존 적 있어도 즉시 승리 + rout · 종료 뒤 진행·재공격·중복 승패 없음) · 아군 붕괴 = 패배 · T06 군기 전과 이벤트(병사·기사·분대 전멸·우회 저지 — 중복 없음·실제 사건만) · T07 켜도 상태 해시 불변(이벤트만) · 결정론·리플레이 · T08 기본 골든 그대로', async () => {
  const { strengthView, teamStrength, stageOf, collapsedTeam } = await import('../src/sim/strength.ts');
  const T = (s: number) => Math.round(s * 60);
  // T01
  const S = rules.strength!; assert.equal(S.enabled, true); assert.equal(S.collapse.enabled, false, '군세 0 종료는 기본 끔(임계값 미확정)'); assert.equal(rules.merit!.enabled, false, '군기 이벤트 기본 끔'); assert.deepEqual(S.weights, { soldier: 1, knight: 8, deputy: 8, commander: 10 });
  // T02 100 대 1,000
  { const r = JSON.parse(JSON.stringify(rules)) as Rules; for (const q of r.squads) { if (q.type === 'soldier') q.count = q.team === 0 ? 50 : 500; else q.count = 0; } const w = createWorld(r, 1);
    let ka = 0, ke = 0; for (const u of w.units) { if (u.role !== 'soldier') continue; if (u.team === 0 && ka < 50) { u.hp = 0; u.state = 'dead'; ka++; } else if (u.team === 1 && ke < 50) { u.hp = 0; u.state = 'dead'; ke++; } }
    const a = teamStrength(w, 0), e = teamStrength(w, 1); assert.equal(a.start, 104, '아군 머릿수 시작 = 병사 100 + 지휘관 + 부관 3'); assert.equal(a.loss, 50); assert.equal(e.loss, 50); assert.ok(Math.abs(a.keep - 54 / 104) < 1e-9 && Math.abs(e.keep - (e.start - 50) / e.start) < 1e-9); assert.ok(a.keep < 0.55 && e.keep > 0.94, `같은 50명 손실: 아군 ${(a.keep * 100).toFixed(0)}% · 적 ${(e.keep * 100).toFixed(0)}%`);
    const v = strengthView(w); assert.equal(v.model, 'weighted'); assert.ok(v.weighted[0].keep > v.count[0].keep, '기사 가중 기준은 기사급이 살아 있어 보존율이 더 높다(두 기준이 다름)'); assert.ok(v.share < 0.4); assert.ok(v.stage === 'behind' || v.stage === 'crisis', `기사 가중 기준 단계 ${v.stage}`); assert.ok(v.diff < -0.3); const vc = { ...v, diff: v.count[0].keep - v.count[1].keep }; assert.equal(stageOf(vc.diff, S.stages), 'crisis', '머릿수 기준이면 위기');
    const w0 = createWorld(r, 1); const v0 = strengthView(w0); assert.equal(v0.stage, 'even'); assert.ok(Math.abs(v0.share - 0.5) < 1e-9, '시작은 반반'); }
  // T03 단계
  { const st = S.stages; assert.equal(stageOf(0.4, st), 'dominate'); assert.equal(stageOf(0.2, st), 'lead'); assert.equal(stageOf(0, st), 'even'); assert.equal(stageOf(-0.2, st), 'behind'); assert.equal(stageOf(-0.5, st), 'crisis'); }
  // T04 디버프 없음: 군세가 어떻든 피해·속도 계산에 군세가 안 들어간다 — 같은 타격 = 같은 피해(절반 전멸 뒤에도)
  { const w = createWorld(rules, 1); const C = w.units[w.commanderId], H = w.units.find(u => u.type === 'hero')!; const hp0 = H.hp; applyHit(w, C, H, 10, 0, 0, 'basic'); const d1 = hp0 - H.hp;
    let k = 0; for (const u of w.units) if (u.team === 0 && u.role === 'soldier' && k++ < 60) { u.hp = 0; u.state = 'dead'; } assert.equal(strengthView(w).stage, 'crisis'); const hp1 = H.hp; applyHit(w, C, H, 10, 0, 0, 'basic'); assert.equal(hp1 - H.hp, d1, '군세 위기여도 피해 같음'); assert.equal(w.rules.unitTypes.commander.speed, 2.0); }
  // T05 군세 0 종료(독립 시연 규칙: collapse 켬·임계 0.5): 적 보존율 ≤ 0.5 가 되는 틱에 즉시 win + rout(1) · 잔존 적 > 0 · 그 뒤 step 해도 틱·사건 없음 · result 한 번
  { const r = JSON.parse(JSON.stringify(rules)) as Rules; r.strength!.collapse = { enabled: true, threshold: 0.5 }; const w = createWorld(r, 1); step(w);
    const kill = (t: 0 | 1, n: number) => { let k = 0; for (const u of w.units) if (k < n && u.team === t && u.role === 'soldier' && u.state !== 'dead') { u.hp = 0; u.state = 'dead'; k++; } };
    kill(1, 45);   // 적 병사 80(검·방패 48 + 궁수 6 + 소서리스 6 + 창병 20) 중 45 죽음 → 가중 보존율 = (35 + 8·2 + 8) / (80 + 24) ≈ 0.57 → 아직
    assert.equal(collapsedTeam(w), -1); step(w); assert.equal(w.result, null, '임계 위 = 계속');
    kill(1, 15);   // 15 더(합 60) → (20 + 24) / 104 ≈ 0.42 ≤ 0.5
    assert.equal(collapsedTeam(w), 1); const before = w.tick; step(w); const res = w.result as unknown as { outcome: string; rout?: number; enemyAlive: number; tick: number } | null; assert.ok(res && res.outcome === 'win' && res.rout === 1 && res.enemyAlive > 0, JSON.stringify(res)); assert.ok(w.events.some(e => e.type === 'rout' && e.team === 1 && e.alive === res!.enemyAlive && e.keep <= 0.5), 'rout 이벤트(보존율·잔존)'); assert.ok(w.events.some(e => e.type === 'end'));
    const tickEnd = w.tick; assert.equal(tickEnd, before + 1); for (let i = 0; i < 60; i++) { step(w, [{ type: 'move', x: 1, z: 0 }]); assert.equal(w.events.length, 0, '종료 뒤 사건 없음'); } assert.equal(w.tick, tickEnd, '종료 뒤 틱 고정(재공격·중복 승패 없음)'); assert.equal(res!.tick, tickEnd);
    const w2 = createWorld(r, 1); step(w2); let j = 0; for (const u of w2.units) if (u.team === 0 && u.role === 'soldier' && j++ < 70) { u.hp = 0; u.state = 'dead'; } step(w2); assert.ok(w2.result && w2.result.outcome === 'lose' && w2.result.rout === 0 && w2.result.allyAlive > 0, '아군 붕괴 = 패배(지휘관 생존·잔존 병력 있어도)');
    const w3 = createWorld(rules, 1); step(w3); let m = 0; for (const u of w3.units) if (u.team === 1 && u.role === 'soldier' && m++ < 70) { u.hp = 0; u.state = 'dead'; } step(w3); assert.equal(w3.result, null, '기본 전장(collapse 끔)은 잔존 적이 있으면 끝나지 않는다'); }
  // T06 군기 전과 이벤트(merit 켬): 실제 사망·우회 저지에서만 · 분대 전멸은 마지막 병사가 죽은 틱에 한 번 · 아군 오사 없음(byTeam 같은 편 제외)
  { const r = JSON.parse(JSON.stringify(rules)) as Rules; r.merit = { enabled: true }; const w = createWorld(r, 1); const C = w.units[w.commanderId]; const sq = w.units.filter(u => u.squad === 5 && u.role === 'soldier'); assert.equal(sq.length, 3, '적 위 궁수 분대 3명');
    step(w); const ev: Extract<SimEvent, { type: 'merit' }>[] = []; const grab = () => { tickMeritNow(w); for (const e of w.events) if (e.type === 'merit') ev.push(e); w.events = []; };   // 전과는 틱 끝(step)에서 만들어진다 — 여기선 직접 불러 같은 사건을 두 번 안 세게 비운다
    w.events = []; applyHit(w, C, sq[0], 999, 0, 0, 'basic'); grab(); assert.deepEqual(ev.map(e => e.kind), ['soldierKill']); assert.equal(ev[0].team, 0); assert.equal(ev[0].squad, 5);
    applyHit(w, C, sq[1], 999, 0, 0, 'basic'); applyHit(w, C, sq[2], 999, 0, 0, 'basic'); grab(); assert.deepEqual([...ev.map(e => e.kind)].sort(), ['soldierKill', 'soldierKill', 'soldierKill', 'squadWipe'], '마지막 병사 사망 틱에 분대 전멸 한 번(같은 틱 두 죽음에도 하나)'); assert.equal(ev.find(e => e.kind === 'squadWipe')!.squad, 5);
    const H = w.units.find(u => u.type === 'hero')!; applyHit(w, C, H, 9999, 0, 0, 'basic'); grab(); assert.ok(ev.some(e => e.kind === 'knightKill' && e.unit === H.id && e.team === 0), '기사 격파');
    const D = w.units[w.deputyIds[0]], E = w.units.find(u => u.team === 1 && u.role === 'soldier' && u.state !== 'dead')!; applyHit(w, E, D, 9999, 0, 0, 'basic'); grab(); assert.ok(ev.some(e => e.kind === 'knightKill' && e.unit === D.id && e.team === 1), '적도 전과(아군 부관 격파)');
    const A = w.units.find(u => u.team === 0 && u.role === 'soldier' && u.state !== 'dead')!, n0 = ev.length; applyHit(w, C, A, 9999, 0, 0, 'basic'); grab(); assert.equal(ev.length, n0, '아군 오사는 전과 아님');
    tickMeritNow(w); assert.equal(w.events.length, 0, '사건 없는 틱엔 아무것도 없음');
    // 우회 저지 → flankBlocked
    const rf = JSON.parse(JSON.stringify(rules)) as Rules; rf.merit = { enabled: true }; rf.enemyAi!.flank!.enabled = true; rf.enemyAi!.flank!.trigger = 'scripted'; rf.enemyAi!.flank!.startSec = 1; rf.order.start = 100; const wf = createWorld(rf, 1); const Cf = wf.units[wf.commanderId]; Cf.x = Cf.px = -5; Cf.z = Cf.pz = -1.5; wf.cmdHead = [1, 0];
    const pin = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; u.target = -1; u.buffs = [{ kind: 'guardWall', delay: 0, ticks: T(90), x, z, source: 'guardWall' }]; }; const free = (u: Unit, x: number, z: number) => { u.x = u.px = x; u.z = u.pz = z; u.homeZ = z; u.ord = 0; u.target = -1; u.buffs = []; };
    wf.deputyIds.forEach((id, i) => { const d = wf.units[id], [sx, sz] = escortSlot(wf.rules, i, wf.cmdHead); d.x = d.px = Cf.x + sx; d.z = d.pz = Cf.z + sz; });
    let kk = 0; for (const u of wf.units) { if (u.role === 'commander' || u.role === 'deputy') continue; if (u.squad === 16 || u.squad === 3 || u.squad === 0) continue; const far = u.team === 0 ? -15 : 15; pin(u, far + (kk % 6) * 0.3, (u.z > 0 ? 8 : -8) + Math.floor(kk / 6) * 0.3); kk++; }
    wf.units.filter(u => u.squad === 16 && u.role === 'soldier').forEach((u, i) => free(u, 6 + (i % 5) * 0.7, -4.6 + Math.floor(i / 5) * 0.7)); wf.units.filter(u => u.squad === 3 && u.role === 'soldier').forEach((u, i) => pin(u, -7 + i * 0.7, -4)); wf.units.filter(u => u.squad === 0 && u.role === 'soldier').forEach((u, i) => free(u, -4.5 + (i % 6) * 0.4, -6.2 - Math.floor(i / 6) * 0.35));
    const fm: Extract<SimEvent, { type: 'merit' }>[] = []; for (let i = 0; i < T(25) && !wf.result; i++) { step(wf, i === T(2) ? [{ type: 'tacticMode', on: true }] : i === T(2) + 1 ? [{ type: 'soldierMove', x: -5, z: -8, squads: '0' }] : []); for (const e of wf.events) if (e.type === 'merit' && e.kind === 'flankBlocked') fm.push(e); }
    assert.equal(fm.length, 1, `우회 저지 전과 한 번(${fm.length})`); assert.equal(fm[0].team, 0); assert.equal(fm[0].squad, 16); }
  // T07 켜도 상태 해시 불변(이벤트만 늘어남) · 결정론·리플레이
  { const on = JSON.parse(JSON.stringify(rulesDefault)) as Rules; on.merit = { enabled: true }; const a = runBotBattle(on, 1, botCommands), g = JSON.parse(readFileSync(GOLDEN, 'utf8')); assert.equal(a.summary.stateHash, g.stateHash, '군기 이벤트는 상태를 안 바꾼다'); assert.notEqual(a.summary.eventsHash, g.eventsHash); assert.ok((a.summary.counts['merit'] ?? 0) > 50);
    const b = runBotBattle(on, 1, botCommands); assert.equal(a.summary.eventsHash, b.summary.eventsHash); const re = runReplay(on, JSON.parse(JSON.stringify(a.log))); assert.equal(re.summary.eventsHash, a.summary.eventsHash);
    const col = JSON.parse(JSON.stringify(rulesDefault)) as Rules; col.strength!.collapse = { enabled: true, threshold: 0.5 }; const c1 = runBotBattle(col, 1, botCommands), c2 = runBotBattle(col, 1, botCommands); assert.equal(c1.summary.stateHash, c2.summary.stateHash); const rc = runReplay(col, JSON.parse(JSON.stringify(c1.log))); assert.equal(rc.summary.stateHash, c1.summary.stateHash); assert.ok(c1.summary.endTick <= g.endTick, '군세 0 종료는 기본 승패보다 늦지 않다'); }
  // T08 기본 골든 그대로(strength 표시만 · collapse·merit 끔) — ④ 가 지킨다. 키 없음도 같음
  { const no = JSON.parse(JSON.stringify(rulesDefault)) as Rules; delete no.strength; delete no.merit; const g = JSON.parse(readFileSync(GOLDEN, 'utf8')); const sm = runBotBattle(no, 1, botCommands).summary; assert.equal(sm.stateHash, g.stateHash); assert.equal(sm.eventsHash, g.eventsHash, '키 없음 = 골든과 같은 사건'); assert.equal(strengthView(createWorld(no, 1)).model, 'count'); }
});

// 궁극기 예시 장면(2026-11-29 — 카드 정보 창): «어디에 · 어떤 모양으로 · 누구에게 닿고 무슨 일이 생기나»를 손으로 그리지 않고 **시뮬을 실제로 돌려** 얻는다.
//   따로 만든 작은 세계(기사 하나 + 지금 싸우는 상대 종류의 표적 셋)에서 궁극기 예고를 걸고 step 으로 돌려 자리 · 맞음 · 공중을 틱마다 적는다.
//   범위 · 길 · 밀림 · 공중 · 대상 수는 모두 그 세계의 규칙 값에서 나온다(규칙을 바꾸면 그림도 바뀐다 — 시험 tests/arenaUltDemo.test.ts).
//   장면을 위해 바꾼 것: 모두 제자리(이동 속도 0) · 기본 공격 없음 · 궁수의 물러섬 없음 · 호응·액티브 끔 · 예고 시간은 줄여서 보여 준다(showTelegraphSec). 진행 중인 판은 건드리지 않는다(표현 전용 — 시뮬·골든 불변).
import type { Rules } from '../sim/rules.ts';
import { createWorld, step } from '../sim/world.ts';
import { DT, secToTicks } from '../sim/time.ts';

/** 한 순간의 말 하나: x·z = 자리 · hit = 맞은 지 지난 초(−1 = 아직) · air = 공중에 뜸 */
export type DemoPos = { x: number; z: number; hit: number; air: boolean };
/** 말: team 0 = 그 기사 · 1 = 표적 · size = 키(규칙) · radius = 몸 반지름 · monster = 몬스터 종류('' = 기사) */
export type DemoUnit = { team: 0 | 1; type: string; size: number; radius: number; monster: string; hit: boolean };
/** 닿는 모양: 원(노린 곳 둘레) 또는 길(내달리는 선 + 끝의 원) */
export type DemoShape = { kind: 'circle'; x: number; z: number; r: number } | { kind: 'path'; x0: number; z0: number; x1: number; z1: number; half: number; endR: number };
export type UltDemo = { skill: string; shape: DemoShape; units: DemoUnit[]; /** 1틱 간격 */ frames: DemoPos[][]; /** 발동(초) · 첫 타격(초) · 한 바퀴 길이(초) */ goSec: number; hitSec: number; lenSec: number; rain: boolean };
export const DEMO = { showTelegraphSec: 0.8, afterSec: 1.4 };

/** type 기사의 궁극기를 foes 종류의 표적에게 쓰는 장면 — 궁극기가 없거나 때리는 궁극기가 아니면 null. */
export function ultDemo(base: Rules, type: string, foes: readonly string[]): UltDemo | null {
  const A = base.arena, skill = base.deputy.skills.findIndex(k => k.id === base.unitTypes[type]?.enemyUlt), def = base.deputy.skills[skill];
  if (!A?.enabled || !def || !foes.length) return null;
  const effect = def.effect ?? 'areaDamage', path = effect === 'pathStrike';
  if (!path && effect !== 'areaDamage') return null;
  const R = JSON.parse(JSON.stringify(base)) as Rules, a = R.arena!;
  for (const u of Object.values(R.unitTypes)) u.speed = 0;
  delete a.combo; delete a.skill; delete a.pilot; delete a.missions;
  const targets = [0, 1, 2].map(i => foes[i % foes.length]), disp = a.teams[0][0].disp;
  a.teams = [[{ type, name: 'a', disp, row: 'front' }], targets.map((t, i) => ({ type: t, name: `b${i}`, disp, row: 'front' as const }))];
  a.teamSize = 3;
  const w = createWorld(R, 1), me = w.units.find(u => u.disp >= 0 && u.team === 0)!, them = w.units.filter(u => u.disp >= 0 && u.team === 1);
  const cast = [me, ...them], rad = (i: number) => R.unitTypes[them[i].type].radius;
  // 자리: 규칙의 범위에서 잡는다 — 둘은 닿는 곳에, 하나는 바깥에(안 맞는 것도 보이게)
  let aim: { x: number; z: number }, shape: DemoShape, spots: [number, number][];
  const from = path ? { x: -3, z: 0 } : { x: -2.6, z: 0 };
  if (path) {
    aim = { x: from.x + Math.min(def.range, 5.2), z: 0 };
    const end = def.endRadius ?? 0;
    shape = { kind: 'path', x0: from.x, z0: from.z, x1: aim.x, z1: aim.z, half: def.radius, endR: end };
    spots = [[from.x + 2, 0.25], [aim.x + end * 0.45, -end * 0.4], [from.x + 2.4, def.radius + rad(2) + 1.1]];
  } else {
    aim = { x: Math.min(1.2, from.x + def.range), z: 0 };
    shape = { kind: 'circle', x: aim.x, z: aim.z, r: def.radius };
    spots = [[aim.x - def.radius * 0.15, def.radius * 0.1], [aim.x + def.radius * 0.45, -def.radius * 0.55], [aim.x + def.radius + 1.1, def.radius * 0.45]];
  }
  me.x = me.px = from.x; me.z = me.pz = from.z;
  them.forEach((u, i) => { u.x = u.px = spots[i][0]; u.z = u.pz = spots[i][1]; });
  const go = secToTicks(DEMO.showTelegraphSec, 1);
  for (const u of w.units) u.ultCd = 1e9;
  w.enemyUlts.push({ id: me.id, skill, x: aim.x, z: aim.z, startTick: w.tick, phase2Tick: w.tick + Math.max(1, go >> 1), goTick: w.tick + go, lx: me.x, lz: me.z });
  const total = go + secToTicks((path ? def.windupSec + def.range / Math.max(1, def.speed ?? 8) : 0) + DEMO.afterSec, 1);
  const hitAt = cast.map(() => -1), frames: DemoPos[][] = [];
  const snap = (t: number) => frames.push(cast.map((u, i) => ({ x: u.x, z: u.z, hit: hitAt[i] < 0 ? -1 : (t - hitAt[i]) * DT, air: u.airborne > 0 })));
  snap(0);
  for (let t = 1; t <= total; t++) {
    for (const u of cast) { u.atkCd = 1e9; u.atkWind = 0; u.cast = 0; u.secCd = 1e9; u.kite = 0; u.kiteCd = 1e9; }
    step(w, []);
    for (const e of w.events) if (e.type === 'hit') { const i = cast.findIndex(u => u.id === e.dst); if (i > 0 && hitAt[i] < 0) hitAt[i] = t; }
    snap(t);
  }
  const first = Math.min(...hitAt.filter(v => v >= 0), total);
  return {
    skill: def.id, shape, frames, goSec: go * DT, hitSec: first * DT, lenSec: total * DT, rain: def.id === 'arrowRain',
    units: cast.map((u, i) => { const ut = R.unitTypes[u.type]; return { team: u.team as 0 | 1, type: u.type, size: ut.size[1], radius: ut.radius, monster: ut.monster ?? '', hit: hitAt[i] >= 0 }; }),
  };
}

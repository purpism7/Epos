// 지휘 정책 비교 — 같은 시드·전장·규칙·적 AI 에서 «지휘 명령만 다른» 세 정책을 돌려 결과를 표로 비교한다.
// 48시간 통합 경험 검증(재점검표 v0.4 F-03·F-04, 제제 2026-10-17 조건부 승인). 규칙·밸런스·승패 조건은 손대지 않는다 —
// 정책은 사람과 같은 명령 경로(Command)만 쓰고, 세계 상태와 틱만 보고 정하므로 결정론적이다(리플레이로 재현 가능).
//   A 명령 없음        : Q/R 없음. 지휘관은 봇과 같은 «줄 번갈아 전열 따라가기» 이동 + 생존 반사(체력 35% 아래 홀드 방어 · 5초마다 뒤로 회피).
//   B 전선 안정 우선   : 병사 수 차이가 가장 나쁜 줄(위험한 전선)로 가서 방진 → 집결, 검·방패 부관은 그 줄 부대 호위, 소서리스는 그 전열 뒤, 스매싱은 그 줄의 밀집점.
//   C 화력 집중 우선   : 살아 있는 적 기사(없으면 전장 최대 밀집점)가 있는 줄로 가서 돌파, 검·방패 부관은 적 기사 공격 파견, 스매싱은 그 표적.
//   D(명령 시점 변경)은 A~C 비교가 유의미할 때만 더한다(제제 2026-10-17).
// 이동은 정책의 일부(전법은 지휘관 둘레 반경 안 병사에게만 걸림)라 기본은 정책이 자리도 고른다. 명령 효과만 떼어 보려면 --move=shared(세 정책 모두 A 와 같은 이동).
// 쓰임: npm run compare                                    (기본 전장 · 시드 1~5 · --move=policy)
//       node tools/policyCompare.ts --preset=비대칭 --seeds=1-5 --move=shared --save
//   --preset=이름일부   presets.json 미리 설정의 diff 적용(숫자·불리언 경로만) · 생략 = 기본 전장
//   --move=policy|shared · --save = 리플레이를 test-results/compare/ 에 저장(npm run replay -- 파일 로 재현)
import { mkdirSync, writeFileSync } from 'node:fs';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import presetsJson from '../src/data/presets.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { World, Unit } from '../src/sim/types.ts';
import type { Command } from '../src/sim/commands.ts';
import { createWorld } from '../src/sim/world.ts';
import { Recorder, summarize } from '../src/sim/replay.ts';
import { canDeputy, deputyUlt } from '../src/sim/systems/tactics.ts';
import { ticksToSec } from '../src/sim/time.ts';

type MoveMode = 'policy' | 'shared';
type Policy = (w: World, M: MoveMode) => Command[];
const q = (v: number) => Math.round(v * 100) / 100;

// ── 인자 ──
const argv = process.argv.slice(2);
const arg = (k: string) => { const a = argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : undefined; };
const presetQ = arg('preset'); const moveMode = (arg('move') ?? 'policy') as MoveMode; const save = argv.includes('--save');
const seedsArg = arg('seeds') ?? '1-5'; const [s0, s1] = seedsArg.includes('-') ? seedsArg.split('-').map(Number) : [Number(seedsArg), Number(seedsArg)];
const seeds: number[] = []; for (let s = s0; s <= s1; s++) seeds.push(s);

// ── 규칙(+미리 설정) ──
function setPath(o: unknown, path: string, v: unknown): void { const ks = path.split('.'); const last = ks.pop()!; const t = ks.reduce((a: any, k) => a[k], o as any); t[last] = v; }
const rules = JSON.parse(JSON.stringify(rulesJson)) as Rules;
let presetName = '기본 전장';
if (presetQ) {
  const p = (presetsJson as unknown as { presets: { name: string; diff: Record<string, unknown> }[] }).presets.find(p => p.name.includes(presetQ));
  if (!p) { console.log(`미리 설정 «${presetQ}» 없음`); process.exit(2); }
  for (const [k, v] of Object.entries(p.diff)) if (!k.startsWith('view.') && (typeof v === 'number' || typeof v === 'boolean')) setPath(rules, k, v);
  presetName = p.name;
}

// ── 전장 읽기(정책 공통) ──
type LaneStat = { lane: 1 | -1; z: number; ally: number; enemy: number; allyFront: number; enemyFront: number; dense: [number, number, number] };
function densest(foes: Unit[], r: number, fallback: [number, number]): [number, number, number] {
  let best: [number, number, number] = [fallback[0], fallback[1], 0];
  for (const a of foes) { let n = 0; for (const b of foes) { const dx = a.x - b.x, dz = a.z - b.z; if (dx * dx + dz * dz <= r * r) n++; } if (n > best[2]) best = [a.x, a.z, n]; }
  return best;
}
function laneStats(w: World): LaneStat[] {
  const out: LaneStat[] = [];
  for (const lane of [1, -1] as const) {
    const z = lane * w.rules.battle.laneZ; let ally = 0, enemy = 0, af = -Infinity, ef = Infinity; const foes: Unit[] = [];
    for (const u of w.units) {
      if (u.state === 'dead' || u.role === 'commander' || u.role === 'deputy') continue; if ((u.z >= 0 ? 1 : -1) !== lane) continue;
      if (u.team === 0) { ally++; if (u.role === 'soldier' && u.x > af) af = u.x; } else { enemy++; foes.push(u); if (u.x < ef) ef = u.x; }
    }
    const allyFront = af === -Infinity ? -6 : af;
    out.push({ lane, z, ally, enemy, allyFront, enemyFront: ef === Infinity ? 6 : ef, dense: densest(foes, 1.6, [allyFront + 2, z]) });
  }
  return out;
}
/** 위험한 전선 = (아군 − 적) 수가 가장 작은 줄 · 같으면 전열이 더 밀린 줄 */
const dangerLane = (L: LaneStat[]) => L.slice().sort((a, b) => (a.ally - a.enemy) - (b.ally - b.enemy) || a.allyFront - b.allyFront)[0];
function enemyHero(w: World): Unit | null {
  const c = w.units[w.commanderId]; let best: Unit | null = null, bd = Infinity;
  for (const u of w.units) { if (u.team !== 1 || u.role !== 'knight' || u.state === 'dead' || !w.rules.unitTypes[u.type].heroic) continue; const dx = u.x - c.x, dz = u.z - c.z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = u; } }
  return best;
}
/** C 의 표적: 살아 있는 적 기사(가장 가까운) → 없으면 전장 최대 밀집점. 돌아오는 값 = [x, z, 줄] */
function focusTarget(w: World, L: LaneStat[]): [number, number, LaneStat] {
  const h = enemyHero(w); if (h) return [h.x, h.z, L[h.z >= 0 ? 0 : 1]];
  const l = L.slice().sort((a, b) => b.dense[2] - a.dense[2])[0]; return [l.dense[0], l.dense[1], l];
}
const slotReady = (w: World, id: string) => w.slots.findIndex(s => s.id === id && s.cd === 0);
const soldierSquad = (w: World, lane: 1 | -1) => w.rules.squads.findIndex(s => s.team === 0 && s.type === 'soldier' && s.lane === (lane === 1 ? 'upper' : 'lower'));

// ── 공통 입력(세 정책 동일): 이동 · 생존 반사 ──
function moveTo(w: World, c: Unit, tx: number, tz: number, out: Command[]): void {
  const dx = tx - c.x, dz = tz - c.z, d = Math.sqrt(dx * dx + dz * dz);
  const mx = d > 0.6 ? q(dx / d) : 0, mz = d > 0.6 ? q(dz / d) : 0;
  if (mx !== w.moveIntent.x || mz !== w.moveIntent.z) out.push({ type: 'move', x: mx, z: mz });
}
function botLaneMove(w: World, c: Unit, L: LaneStat[], out: Command[]): void {   // 봇(src/sim/bot.ts)과 같은 규칙: 7초마다 줄을 바꿔 그 줄 전열 1.0 뒤
  const lane = Math.floor(w.tick / 420) % 2 === 0 ? 1 : -1; const l = L[lane === 1 ? 0 : 1];
  moveTo(w, c, l.allyFront - 1.0, l.z, out);
}
function reflex(w: World, c: Unit, out: Command[]): void {
  const low = c.hp < w.rules.unitTypes[c.type].hp * 0.35;
  if (w.rules.defense.enabled && low !== w.guardHeld) out.push({ type: 'guard', on: low, hold: true });
  if (w.rules.dodge.enabled && w.tick % 300 === 150 && c.dodgeCd === 0) out.push({ type: 'dodge', x: -1, z: 0 });
}
/** 스매싱 명령(봇과 같은 거리 자르기: 부관에서 표적 쪽으로 commandRange − 0.5 까지) */
function smashCmd(w: World, d: number, tx: number, tz: number): Command {
  const u = w.units[w.deputyIds[d]], sk = deputyUlt(w, d), def = w.rules.deputy.skills[sk], lim = def.commandRange !== undefined ? def.commandRange - 0.5 : Infinity;
  const dx = tx - u.x, dz = tz - u.z, dl = Math.sqrt(dx * dx + dz * dz); if (dl > lim) { tx = u.x + dx / dl * lim; tz = u.z + dz / dl * lim; }
  return { type: 'deputy', skill: sk, d, x: q(tx), z: q(tz) };
}
const canSmash = (w: World, d: number) => { const sk = deputyUlt(w, d); return sk >= 0 && canDeputy(w, sk, d); };
const near = (ax: number, az: number, bx: number, bz: number, r: number) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz) <= r * r;

// ── 정책 A: 명령 없음 ──
const policyA: Policy = (w) => {
  const out: Command[] = []; const c = w.units[w.commanderId]; if (c.state === 'dead' || w.result) return out;
  if (w.tactic.phase === 'aiming') { out.push({ type: 'tacticMode', on: false }); return out; }
  if (w.tactic.phase === 'slowing') return out;
  botLaneMove(w, c, laneStats(w), out); reflex(w, c, out); return out;
};

// ── 정책 B: 전선 안정 우선 ──
function wantsDeputyB(w: World, dl: LaneStat): boolean {
  if (w.deputyIds.length === 0) return false;
  if (canSmash(w, 0) && dl.dense[2] >= 2) return true;
  const u0 = w.units[w.deputyIds[0]], sq = soldierSquad(w, dl.lane);
  if (u0.state !== 'dead' && sq >= 0 && !(u0.cmd === 3 && u0.cmdSquad === sq)) return true;
  if (w.deputyIds.length > 1) { const u1 = w.units[w.deputyIds[1]]; if (u1.state !== 'dead' && !(u1.cmd === 1 && near(u1.cmdX, u1.cmdZ, dl.allyFront - 2.5, dl.z, 1.0))) return true; }
  return false;
}
const policyB: Policy = (w, M) => {
  const out: Command[] = []; const c = w.units[w.commanderId]; if (c.state === 'dead' || w.result) return out;
  const L = laneStats(w), dl = dangerLane(L);
  if (w.tactic.phase === 'aiming') {
    if (w.tactic.mode === 'deputy') {
      if (canSmash(w, 0) && dl.dense[2] >= 2) { out.push(smashCmd(w, 0, dl.dense[0], dl.dense[1])); return out; }
      const u0 = w.units[w.deputyIds[0]], sq = soldierSquad(w, dl.lane);
      if (u0.state !== 'dead' && sq >= 0 && !(u0.cmd === 3 && u0.cmdSquad === sq)) { out.push({ type: 'deputyOrder', d: 0, kind: 'escort', x: q(dl.allyFront), z: q(dl.z), target: sq }); return out; }
      if (w.deputyIds.length > 1) { const u1 = w.units[w.deputyIds[1]], tx = dl.allyFront - 2.5, tz = dl.z; if (u1.state !== 'dead' && !(u1.cmd === 1 && near(u1.cmdX, u1.cmdZ, tx, tz, 1.0))) { out.push({ type: 'deputyOrder', d: 1, kind: 'move', x: q(tx), z: q(tz), target: -1 }); return out; } }
      out.push({ type: 'tacticMode', on: false }); return out;
    }
    const gw = slotReady(w, 'guardWall'), ra = slotReady(w, 'rally');
    if (gw >= 0) out.push({ type: 'tactic', slot: gw, x: q(dl.allyFront), z: q(dl.z) });
    else if (ra >= 0) out.push({ type: 'tactic', slot: ra, x: q(dl.allyFront - 0.5), z: q(dl.z) });
    else out.push({ type: 'tacticMode', on: false });
    return out;
  }
  if (w.tactic.phase === 'slowing') return out;
  if (M === 'shared') botLaneMove(w, c, L, out); else moveTo(w, c, dl.allyFront - 1.0, dl.z, out);
  reflex(w, c, out);
  if (w.tick % 180 === 90 && w.tick > 240) {
    if (wantsDeputyB(w, dl)) out.push({ type: 'tacticMode', on: true, mode: 'deputy' });
    else if (slotReady(w, 'guardWall') >= 0 || slotReady(w, 'rally') >= 0) out.push({ type: 'tacticMode', on: true });
  }
  return out;
};

// ── 정책 C: 화력 집중 우선 ──
function wantsDeputyC(w: World, tx: number, tz: number, tl: LaneStat): boolean {
  if (w.deputyIds.length === 0) return false;
  if (canSmash(w, 0)) return true;
  const h = enemyHero(w), u0 = w.units[w.deputyIds[0]];
  if (h && u0.state !== 'dead' && !(u0.cmd === 2 && u0.cmdUnit === h.id)) return true;
  if (w.deputyIds.length > 1) { const u1 = w.units[w.deputyIds[1]]; if (u1.state !== 'dead' && !(u1.cmd === 1 && near(u1.cmdX, u1.cmdZ, tl.allyFront - 2.5, tl.z, 1.0))) return true; }
  return false;
}
const policyC: Policy = (w, M) => {
  const out: Command[] = []; const c = w.units[w.commanderId]; if (c.state === 'dead' || w.result) return out;
  const L = laneStats(w), [tx, tz, tl] = focusTarget(w, L);
  if (w.tactic.phase === 'aiming') {
    if (w.tactic.mode === 'deputy') {
      if (canSmash(w, 0)) { out.push(smashCmd(w, 0, tx, tz)); return out; }
      const h = enemyHero(w), u0 = w.units[w.deputyIds[0]];
      if (h && u0.state !== 'dead' && !(u0.cmd === 2 && u0.cmdUnit === h.id)) { out.push({ type: 'deputyOrder', d: 0, kind: 'attack', x: q(h.x), z: q(h.z), target: h.id }); return out; }
      if (w.deputyIds.length > 1) { const u1 = w.units[w.deputyIds[1]], mx = tl.allyFront - 2.5, mz = tl.z; if (u1.state !== 'dead' && !(u1.cmd === 1 && near(u1.cmdX, u1.cmdZ, mx, mz, 1.0))) { out.push({ type: 'deputyOrder', d: 1, kind: 'move', x: q(mx), z: q(mz), target: -1 }); return out; } }
      out.push({ type: 'tacticMode', on: false }); return out;
    }
    const ch = slotReady(w, 'charge');
    if (ch >= 0) out.push({ type: 'tactic', slot: ch, x: q(tx), z: q(tz) }); else out.push({ type: 'tacticMode', on: false });
    return out;
  }
  if (w.tactic.phase === 'slowing') return out;
  if (M === 'shared') botLaneMove(w, c, L, out); else moveTo(w, c, tl.allyFront - 1.0, tl.z, out);
  reflex(w, c, out);
  if (w.tick % 180 === 90 && w.tick > 240) {
    if (wantsDeputyC(w, tx, tz, tl)) out.push({ type: 'tacticMode', on: true, mode: 'deputy' });
    else if (slotReady(w, 'charge') >= 0) out.push({ type: 'tacticMode', on: true });
  }
  return out;
};

// ── 한 판 돌리기 + 관찰 항목(F-04) ──
type Row = {
  policy: string; seed: number; outcome: string; sec: number; allySoldierDead: number; enemySoldierDead: number; allyAlive: number; enemyAlive: number;
  cmdrAlive: boolean; cmdrHp: number; heroesDown: number; sorceressAlive: boolean; tactics: Record<string, number>; smashCast: number; smashHits: number; smashDmg: number;
  orderGain: number; orderSpent: number; refund: number; frontEndUpper: number; frontEndLower: number; frontMinUpper: number; frontMinLower: number;
  pathMeanX: number; upperSec: number; lowerSec: number; dist: number; cmds: Record<string, number>; stateHash: string;
};
function runOne(policy: Policy, name: string, seed: number): Row {
  const w = createWorld(rules, seed), rec = new Recorder(rules, seed), c = w.units[w.commanderId];
  const r: Row = { policy: name, seed, outcome: '', sec: 0, allySoldierDead: 0, enemySoldierDead: 0, allyAlive: 0, enemyAlive: 0, cmdrAlive: true, cmdrHp: 0, heroesDown: 0, sorceressAlive: true, tactics: {}, smashCast: 0, smashHits: 0, smashDmg: 0, orderGain: 0, orderSpent: 0, refund: 0, frontEndUpper: 0, frontEndLower: 0, frontMinUpper: Infinity, frontMinLower: Infinity, pathMeanX: 0, upperSec: 0, lowerSec: 0, dist: 0, cmds: {}, stateHash: '' };
  let px = c.x, pz = c.z, stuck = 0, sx = 0;
  while (!w.result) {
    const before = w.tick; rec.step(w, policy(w, moveMode));
    if (w.tick === before) { if (++stuck > 5) throw new Error(`${name} 시드 ${seed} 틱 ${w.tick}: 명령 모드 정지에서 못 나옴(정책 명령이 모두 무효)`); continue; } stuck = 0;
    for (const e of w.events) {
      if (e.type === 'deputySkill') r.smashCast++; else if (e.type === 'deputyLand') r.smashHits += e.hits; else if (e.type === 'hit' && e.kind === 'deputy') r.smashDmg += e.dmg;
      else if (e.type === 'tactic') r.tactics[e.tactic] = (r.tactics[e.tactic] ?? 0) + 1;
      else if (e.type === 'order') { if (e.amount > 0) r.orderGain += e.amount; else r.orderSpent -= e.amount; }
      else if (e.type === 'deputyCastCancel') r.refund += e.refund;
      else if (e.type === 'death') { const u = w.units[e.id]; if (u.role === 'soldier') { if (u.team === 0) r.allySoldierDead++; else r.enemySoldierDead++; } }
    }
    sx += c.x; if (c.z >= 0) r.upperSec++; else r.lowerSec++; r.dist += Math.sqrt((c.x - px) * (c.x - px) + (c.z - pz) * (c.z - pz)); px = c.x; pz = c.z;
    if (w.tick % 30 === 0) { const L = laneStats(w); r.frontMinUpper = Math.min(r.frontMinUpper, L[0].allyFront); r.frontMinLower = Math.min(r.frontMinLower, L[1].allyFront); }
  }
  const s = summarize(w, rec), L = laneStats(w);
  r.outcome = s.outcome; r.sec = Math.round(ticksToSec(s.endTick)); r.allyAlive = s.allyAlive; r.enemyAlive = s.enemyAlive; r.cmdrAlive = s.commander.alive; r.cmdrHp = Math.round(s.commander.hp); r.heroesDown = s.enemyHeroesDown;
  r.sorceressAlive = w.units.some(u => u.type === 'enemySorceress' && u.state !== 'dead');
  r.frontEndUpper = L[0].allyFront; r.frontEndLower = L[1].allyFront; r.pathMeanX = sx / Math.max(1, w.tick); r.upperSec = ticksToSec(r.upperSec); r.lowerSec = ticksToSec(r.lowerSec); r.stateHash = s.stateHash;
  for (const { cmd } of rec.log.commands) r.cmds[cmd.type] = (r.cmds[cmd.type] ?? 0) + 1;
  if (save) { mkdirSync('test-results/compare', { recursive: true }); const f = `test-results/compare/${presetQ ? 'preset-' + presetQ : 'base'}-${name[0]}-${moveMode}-s${seed}.json`; writeFileSync(f, JSON.stringify({ format: 'epos-musou-replay/1', note: `정책 비교 ${name} · ${presetName} · 이동=${moveMode}`, rules, log: rec.log, summary: s })); }
  return r;
}

// ── 실행·표 ──
const policies: [string, Policy][] = [['A 명령 없음', policyA], ['B 전선 안정', policyB], ['C 화력 집중', policyC]];
const rows: Row[] = [];
for (const [name, p] of policies) for (const seed of seeds) rows.push(runOne(p, name, seed));
const f1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1);
const tac = (t: Record<string, number>) => Object.entries(t).map(([k, v]) => `${k}×${v}`).join(' ') || '—';
console.log(`# 지휘 정책 비교 — ${presetName} · 시드 ${seedsArg} · 이동 = ${moveMode === 'policy' ? '정책이 자리도 고름' : '세 정책 같은 이동(명령만 다름)'} · 규칙 HEAD 그대로`);
console.log(`\n| 정책 | 시드 | 결과 | 시간 | 아군 병사 손실 | 적 병사 손실 | 지휘관 | 적 기사 격파 | 적 소서리스 | 전법 | 스매싱 시전/명중/피해 | Order 획득/소비/환급 | 아군 전열 끝(위/아래) | 전열 최저(위/아래) | 지휘관 평균 x · 위/아래 줄 초 · 이동 거리 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|`);
for (const r of rows) console.log(`| ${r.policy} | ${r.seed} | ${r.outcome} | ${r.sec}초 | ${r.allySoldierDead} | ${r.enemySoldierDead} | ${r.cmdrAlive ? `생존 ${r.cmdrHp}` : '쓰러짐'} | ${r.heroesDown} | ${r.sorceressAlive ? '생존' : '격파'} | ${tac(r.tactics)} | ${r.smashCast}/${r.smashHits}/${Math.round(r.smashDmg)} | ${r.orderGain}/${r.orderSpent}/${r.refund} | ${f1(r.frontEndUpper)} / ${f1(r.frontEndLower)} | ${f1(r.frontMinUpper)} / ${f1(r.frontMinLower)} | ${f1(r.pathMeanX)} · ${f1(r.upperSec)}/${f1(r.lowerSec)} · ${f1(r.dist)} |`);
console.log(`\n## 정책별 평균(시드 ${seeds.length}판)\n\n| 정책 | 승/패/시간초과 | 아군 병사 손실 | 적 병사 손실 | 지휘관 생존 | 적 기사 격파 | 스매싱 시전·명중 | Order 획득 | 전법 횟수 | 이동 거리 | 명령 수(이동 / Q·R 진입 / 전법 / 부관 파견 / 필살기 / 방어·회피) |\n|---|---|---|---|---|---|---|---|---|---|---|`);
for (const [name] of policies) {
  const R = rows.filter(r => r.policy === name), n = R.length, mean = (f: (r: Row) => number) => R.reduce((a, r) => a + f(r), 0) / n;
  const tally = { win: 0, lose: 0, timeout: 0 } as Record<string, number>; for (const r of R) tally[r.outcome] = (tally[r.outcome] ?? 0) + 1;
  const cmd = (k: string) => Math.round(mean(r => r.cmds[k] ?? 0));
  console.log(`| ${name} | ${tally.win}/${tally.lose}/${tally.timeout} | ${f1(mean(r => r.allySoldierDead))} | ${f1(mean(r => r.enemySoldierDead))} | ${R.filter(r => r.cmdrAlive).length}/${n} | ${f1(mean(r => r.heroesDown))} | ${f1(mean(r => r.smashCast))}·${f1(mean(r => r.smashHits))} | ${f1(mean(r => r.orderGain))} | ${f1(mean(r => Object.values(r.tactics).reduce((a, b) => a + b, 0)))} | ${f1(mean(r => r.dist))} | ${cmd('move')} / ${cmd('tacticMode')} / ${cmd('tactic')} / ${cmd('deputyOrder')} / ${cmd('deputy')} / ${cmd('guard') + cmd('dodge')} |`);
}
console.log(`\n주의: 승패만 보지 말 것(Round 28 봇 10판 시간 초과 8). 정책은 사전에 정한 행동만 하며 적 AI·규칙·시드는 세 정책이 같다. 지휘관 이동 차이는 «지휘관 평균 x · 줄 초 · 이동 거리» 칸으로 분리해 적었다.`);

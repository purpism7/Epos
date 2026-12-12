// 정신 능력치 둘째 판 셈(2026-11-28): 화면과 같은 명세 맞춤 판(specPlacedRules)을 8 조건(tools/mentalDist.ts CONDS) × 시드 1~N 으로 돌려
//   ① 궁수(우리 노르테 · 적 궁수)의 곧게 / 높이 쏜 비율 · 맞은 비율 · 한 판의 자리 옮김 횟수 · «사거리 안에 적이 있는데 움직인 시간» — 사격 자리 규칙 끔(옛 판) / 켬(능력치 없음 = 20) / 켬(궁수 둘 다 대담성 18 · 활동력 18) / 켬(대담성 18 · 활동력 3)
//   ② 근접 기사(라디아 · 적 기사 A)의 한 판 물러섬 횟수 · 물러선 순간 체력 — 승부욕 없음(10 = 옛 판) / 18 / 3
//   ③ 판마다 시간 끝 판정 비율 · 아군 승률.
// 셋째 판 차례 ②(2026-11-28): --refresh = 궁수 둘(노르테 · 적 궁수)을 차례 ① / ① + ② × 활동력 18 · 10 · 3 으로(한 판 자리 옮김 · 한 번이라도 옮긴 비율 · 급해서 옮긴 횟수 …) · --refresh --form = 같은 표를 진형 칸 · 돕기 · 곁 / 앞줄을 켠 판에서.
// 쓰임: node tools/mentalCompare.ts [N=20]   — 결정론이라 몇 번 돌려도 같은 숫자다. 볼 판 A · B 의 셈 = --boards(같은 판을 두 기사의 값만 바꿔 한 번 더 — 자리 탓인지 값 탓인지 가름).
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { MentalStats, Rules } from '../src/sim/rules.ts';
import type { World } from '../src/sim/types.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { boardOverlay, FORMATION_GUARD_RULE, FORMATION_HELP_RULE, FORMATION_RULE, SPOT3_EYE, SPOT3_REFRESH, SPOT3_RULE, SPOT_RULE } from '../src/game/arenaRules.ts';
import { MODE_RETREAT } from '../src/sim/arena.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { ticksToSec } from '../src/sim/time.ts';
import { CONDS } from './mentalDist.ts';

const args = process.argv.slice(2), N = Number(args.find(a => /^\d+$/.test(a)) ?? 20);
const base = rulesJson as unknown as Rules;
type Edit = (R: Rules) => void;
const setStats = (types: string[], st: MentalStats): Edit => R => { for (const t of R.arena!.teams) for (const k of t) if (types.includes(k.type)) k.stats = { ...(k.stats ?? {}), ...st }; };
const spotOn: Edit = R => { R.spot = SPOT_RULE; };
const spot3On: Edit = R => { R.spot = SPOT_RULE; R.spot3 = SPOT3_RULE; };
const refreshOn: Edit = R => { R.spot = SPOT_RULE; R.spot3 = { ...SPOT3_RULE, ...SPOT3_REFRESH }; };
const eyeOn: Edit = R => { R.spot = SPOT_RULE; R.spot3 = { ...SPOT3_RULE, ...SPOT3_REFRESH, ...SPOT3_EYE }; };
const formOn: Edit = R => { R.arena!.formation = { ...FORMATION_RULE, ...FORMATION_HELP_RULE, ...FORMATION_GUARD_RULE }; };
const ARCHERS = ['norte', 'foeArcher'], MELEE = ['radia', 'foeFighter'];

type Acc = { games: number; judged: number; win: number; sec: number; dir: number; lob: number; dirHit: number; lobHit: number; moves: number; archAlive: number; archMoveInRange: number; archGames: number; ahead: number; aheadN: number; near2: number; nearN: number; idle: number; ret: number; retHp: number; meleeGames: number; retGames: number; urgent: number; urgentMoves: number; movedGames: number; held: number; holds: number; rechoose: number; again: number };
const acc = (): Acc => ({ games: 0, judged: 0, win: 0, sec: 0, dir: 0, lob: 0, dirHit: 0, lobHit: 0, moves: 0, archAlive: 0, archMoveInRange: 0, archGames: 0, ahead: 0, aheadN: 0, near2: 0, nearN: 0, idle: 0, ret: 0, retHp: 0, meleeGames: 0, retGames: 0, urgent: 0, urgentMoves: 0, movedGames: 0, held: 0, holds: 0, rechoose: 0, again: 0 });

/** 한 판을 끝까지: watch = 재는 기사 종류(궁수 · 근접) — 같은 종류는 팀에 하나씩이라 «종류 = 기사». names = 이 이름의 기사만(볼 판). */
function run(R: Rules, seed: number, a: Acc, names?: string[]): void {
  const w: World = createWorld(R, seed), dt = ticksToSec(1);
  const roster = R.arena!.teams, nameOf = new Map<number, string>();
  for (const t of [0, 1] as const) w.units.filter(u => u.disp >= 0 && u.team === t).forEach((u, i) => nameOf.set(u.id, roster[t][i].note ?? roster[t][i].name));
  const pick = (id: number, kinds: string[]) => names ? names.includes(nameOf.get(id) ?? '') : kinds.includes(w.units[id].type);
  const arch = w.units.filter(u => u.disp >= 0 && R.unitTypes[u.type].projectile && pick(u.id, ARCHERS)), mel = w.units.filter(u => u.disp >= 0 && !R.unitTypes[u.type].projectile && pick(u.id, MELEE));
  const shots = new Map<number, number>(), last = new Map<number, string>(); const retBy = new Map<number, number>(), urgAt = new Map<number, number>(), movedBy = new Set<number>(), holdAt = new Map<number, number>(), nextAt = new Map<number, number>(), lastMoved = new Map<number, boolean>();
  const endHold = (id: number) => { const t0 = holdAt.get(id); if (t0 !== undefined) { a.held += ticksToSec(w.tick - t0); a.holds++; holdAt.delete(id); } };
  while (!w.result) {
    step(w, []);
    for (const u of arch) {
      if (u.state === 'dead') { endHold(u.id); continue; } a.archAlive += dt;
      const key = u.spotOn ? `${u.spotX},${u.spotZ}` : '', moved = !!key && key !== last.get(u.id); if (moved) { a.moves++; movedBy.add(u.id); } if (moved) { endHold(u.id); holdAt.set(u.id, w.tick); } last.set(u.id, key);   // 자리 수명 = 한 자리를 고른 때부터 다음에 옮길 때(또는 쓰러짐 · 판 끝)까지 — 다시 고르다 더 나은 자리가 없어 자리를 내려놓아도 그 자리에 서 있으므로 이어 셈
      if (u.spotNext !== (nextAt.get(u.id) ?? 0)) { a.rechoose++; if (moved && lastMoved.get(u.id)) a.again++; lastMoved.set(u.id, moved); nextAt.set(u.id, u.spotNext); }   // 셋째 판 ②③: 다시 고름 · «옮긴 뒤 다음 다시 고름에서 또 옮김»
      if (u.spotUrgAt !== (urgAt.get(u.id) ?? 0)) { a.urgent++; if (moved) a.urgentMoves++; urgAt.set(u.id, u.spotUrgAt); }   // 셋째 판 ②: 급한 다시 고름(그 틱에 옮겼으면 «급해서 옮김»)
      const mv = (u.x - u.px) * (u.x - u.px) + (u.z - u.pz) * (u.z - u.pz) > 0.005 * 0.005 && u.kx * u.kx + u.kz * u.kz <= 0.0001;
      const rg = R.unitTypes[u.type].range;
      if (mv && w.units.some(o => o.team !== u.team && o.disp >= 0 && o.state !== 'dead' && (o.x - u.x) * (o.x - u.x) + (o.z - u.z) * (o.z - u.z) <= rg * rg)) a.archMoveInRange += dt;
      // 셋째 판 셈(명세 0″ ⓖ · ⓗ · ⓔ 와 같은 기준): 진형 앞 = 우리 근접(살아 있음 · 물러섬 뺌) 가운데보다 적 쪽(팀 0 = +x) · 붙잡힘 = 가장 가까운 적 근접 2.0 안 · 기다림 = 서 있고(0.005) 닿는 적 없음
      const foes = w.units.filter(o => o.team !== u.team && o.disp >= 0 && o.state !== 'dead'); if (!foes.length) continue;
      const own = w.units.filter(o => o.team === u.team && o.disp >= 0 && o.state !== 'dead' && !R.unitTypes[o.type].projectile && o.mode !== MODE_RETREAT);
      if (own.length) { const cx = own.reduce((s, o) => s + o.x, 0) / own.length; a.aheadN += dt; if ((cx - u.x) * (u.team === 0 ? 1 : -1) < 0) a.ahead += dt; }
      const fm = foes.filter(o => !R.unitTypes[o.type].projectile);
      if (fm.length) { a.nearN += dt; if (fm.some(o => (o.x - u.x) * (o.x - u.x) + (o.z - u.z) * (o.z - u.z) <= 4)) a.near2 += dt; }
      const still = (u.x - u.px) * (u.x - u.px) + (u.z - u.pz) * (u.z - u.pz) <= 0.005 * 0.005, ut = R.unitTypes[u.type];
      if (still && !foes.some(o => { const r = ut.range + ut.radius + R.unitTypes[o.type].radius + (R.combat.engageSlack ?? -0.05) + 0.1; return (o.x - u.x) * (o.x - u.x) + (o.z - u.z) * (o.z - u.z) <= r * r; })) a.idle += dt;
    }
    for (const e of w.events) {
      if (e.type === 'shoot' && arch.some(u => u.id === e.src)) { if (e.lob) a.lob++; else a.dir++; shots.set(e.id, e.lob ? 1 : 0); }
      else if (e.type === 'arrowLand' && shots.has(e.id) && e.hit >= 0) { if (shots.get(e.id)) a.lobHit++; else a.dirHit++; }
      else if (e.type === 'retreat' && e.phase === 'start' && mel.some(u => u.id === e.id)) { const u = w.units[e.id]; a.ret++; a.retHp += u.hp / R.unitTypes[u.type].hp; retBy.set(u.id, (retBy.get(u.id) ?? 0) + 1); }
    }
  }
  for (const u of arch) endHold(u.id);
  a.games++; a.sec += ticksToSec(w.result!.tick); if (w.result!.judged) a.judged++; if (w.result!.outcome === 'win') a.win++;
  a.archGames += arch.length; a.movedGames += movedBy.size; a.meleeGames += mel.length; a.retGames += [...retBy.values()].filter(v => v > 0).length;
}
const pct = (x: number, y: number) => (y ? `${Math.round(100 * x / y)}%` : '—'), f = (x: number, k = 1) => x.toFixed(k);
function row(label: string, a: Acc, kind: 'arch' | 'ret'): string {
  const common = `${pct(a.judged, a.games)} | ${pct(a.win, a.games)} | ${f(a.sec / a.games)}`;
  if (kind === 'arch') return `| ${label} | ${a.dir + a.lob} | ${pct(a.lob, a.dir + a.lob)} | ${pct(a.dirHit, a.dir)} | ${pct(a.lobHit, a.lob)} | ${f((a.dirHit + a.lobHit) / Math.max(1, a.archGames))} | ${f(a.moves / Math.max(1, a.archGames))} | ${pct(a.archMoveInRange, a.archAlive)} | ${pct(a.ahead, a.aheadN)} | ${pct(a.near2, a.nearN)} | ${f(a.idle / Math.max(1, a.archGames))} | ${common} |`;
  return `| ${label} | ${f(a.ret / Math.max(1, a.meleeGames), 2)} | ${pct(a.retGames, a.meleeGames)} | ${a.ret ? pct(a.retHp, a.ret) : '—'} | ${common} |`;
}
const all = (edit: Edit, names?: string[]) => { const a = acc(); for (const c of CONDS) for (let s = 1; s <= N; s++) run(specPlacedRules(base, R => { c.edit(R); edit(R); }), s, a, names); return a; };

if (args.includes('--eye')) {
  const g = (x: number, a: Acc, k = 2) => f(x / Math.max(1, a.archGames), k);
  console.log(`셋째 판 차례 ③ 셈 — 명세 맞춤 판 · 조건 ${CONDS.length} × 시드 1~${N} = ${CONDS.length * N}판 · 궁수 둘(노르테 · 적 궁수) 합 · 둘 다 대담성 18 · 진형 칸 끔 · ③ = ${JSON.stringify(SPOT3_EYE)}\n`);
  console.log('| 판 | 한 판 자리 옮김 | 자리 수명(잡은 자리에 머문 초) | 다시 고름 · 옮긴 뒤 또 옮김(한 명 한 판) | 급한 다시 고름 · 그때 옮김 | 높이 쏜 비율 | 한 판 맞힌 화살 | 진형 앞에 선 시간 | 붙잡힌 시간 | 시간 끝 | 아군 승률 | 끝난 초 |\n|---|---|---|---|---|---|---|---|---|---|---|---|');
  const rows: [string, Edit, MentalStats][] = [
    ['② 만(③ 끔) · 활동력 18', refreshOn, { activity: 18 }],
    ['③ · 활동력 18 · 지능 20 · 판단력 20', eyeOn, { activity: 18, intellect: 20, judgment: 20 }],
    ['③ · 활동력 18 · 지능 4 · 판단력 20', eyeOn, { activity: 18, intellect: 4, judgment: 20 }],
    ['③ · 활동력 18 · 지능 20 · 판단력 4', eyeOn, { activity: 18, intellect: 20, judgment: 4 }],
    ['③ · 활동력 18 · 지능 4 · 판단력 4', eyeOn, { activity: 18, intellect: 4, judgment: 4 }],
    ['③ · 활동력 3 · 지능 18 · 판단력 18', eyeOn, { activity: 3, intellect: 18, judgment: 18 }],
    ['② 만(③ 끔) · 활동력 3', refreshOn, { activity: 3 }],
  ];
  for (const [lab, e, st] of rows) {
    const a = all(R => { e(R); setStats(ARCHERS, { boldness: 18, ...st })(R); }), r = row('', a, 'arch').split(' | ');
    console.log(`| ${lab} | ${r[6]} | ${f(a.held / Math.max(1, a.holds))} | ${g(a.rechoose, a, 1)} · ${g(a.again, a)} | ${g(a.urgent, a)} · ${g(a.urgentMoves, a)} | ${r[2]} | ${r[5]} | ${r[8]} | ${r[9]} | ${r[11]} | ${r[12]} | ${r[13]}`);
  }
} else if (args.includes('--refresh')) {
  const F = args.includes('--form'), on = (e: Edit): Edit => R => { if (F) formOn(R); e(R); };
  const g = (a: Acc, k: number) => f(a[k as never] as unknown as number / Math.max(1, a.archGames), 2);
  console.log(`셋째 판 차례 ② 셈 — 명세 맞춤 판 · 조건 ${CONDS.length} × 시드 1~${N} = ${CONDS.length * N}판 · 궁수 둘(노르테 · 적 궁수) 합 · 둘 다 대담성 18 · ② = ${JSON.stringify(SPOT3_REFRESH)}${F ? ' · 진형 칸 + 돕기 + 곁 / 앞줄 켬' : ' · 진형 칸 끔'}\n`);
  console.log('| 판 | 한 판 자리 옮김(궁수 한 명) | 한 번이라도 옮긴 판 | 급한 다시 고름 · 그때 옮김(한 명 한 판) | 쏜 화살 | 높이 쏜 비율 | 한 판 맞힌 화살 | 사거리 안 움직인 시간 | 진형 앞에 선 시간 | 붙잡힌 시간(적 근접 2.0 안) | 기다림 초 | 시간 끝 | 아군 승률 | 끝난 초 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [lab, e] of [['차례 ①', spot3On], ['① + ②', refreshOn]] as const) for (const act of [18, 10, 3]) {
    const a = all(on(R => { e(R); setStats(ARCHERS, { boldness: 18, activity: act })(R); }));
    const r = row('', a, 'arch').split(' | ');   // | label | 쏜 | 높이 | 곧게맞음 | 높이맞음 | 맞힌 | 옮김 | 사거리 | 앞 | 붙잡힘 | 기다림 | 끝 | 승률 | 초 |
    console.log(`| ${lab} · 활동력 ${act} | ${r[6]} | ${pct(a.movedGames, a.archGames)} | ${g(a, 'urgent' as never)} · ${g(a, 'urgentMoves' as never)} | ${r[1]} | ${r[2]} | ${r[5]} | ${r[7]} | ${r[8]} | ${r[9]} | ${r[10]} | ${r[11]} | ${r[12]} | ${r[13]}`);
  }
  if (args.includes('--extra')) {   // 덤: 둘째 판 / 차례 ① · 능력치 없음(20) — 차례 ①에서 시간 끝이 늘었던 것이 지금도 그런가
    console.log('\n| 덤(능력치 없음 = 20) | 시간 끝 | 아군 승률 | 끝난 초 |\n|---|---|---|---|');
    for (const [lab, e] of [['둘째 판(사격 자리만)', spotOn], ['차례 ①', spot3On], ['① + ②', refreshOn]] as const) { const r = row('', all(on(e)), 'arch').split(' | '); console.log(`| ${lab} | ${r[11]} | ${r[12]} | ${r[13]}`); }
  }
} else if (args.includes('--boards')) {
  // 볼 판(src/data/arenaMental.json): 시드 1~N · 같은 판을 «두 기사의 값만 서로 바꿔» 한 번 더(자리 탓인지 값 탓인지 가름)
  const board = (key: string, swap: boolean, names: string[]) => { const a = acc(); for (let s = 1; s <= N; s++) run(specPlacedRules(base, R => { const o = boardOverlay(key) as { spot?: Rules['spot']; arena: { teams: Rules['arena'] extends infer A ? A extends { teams: infer T } ? T : never : never } }; if (o.spot) R.spot = o.spot; if ((o as { spot3?: Rules['spot3'] }).spot3) R.spot3 = (o as { spot3?: Rules['spot3'] }).spot3; R.arena!.teams[1] = JSON.parse(JSON.stringify(o.arena.teams[1])); if (swap && names[1]) { const t = R.arena!.teams[1], i = t.findIndex(k => k.name === names[0]), j = t.findIndex(k => k.name === names[1]); [t[i].stats, t[j].stats] = [t[j].stats, t[i].stats]; [t[i].name, t[j].name] = [t[j].name, t[i].name]; } }), s, a, [names[0]]); return a; };
  console.log(`볼 판 셈 — 시드 1~${N} · «자리 바꿈» = 두 기사의 값 · 이름만 서로 바꾼 판(같은 자리에 다른 값)\n`);
  console.log('| 판 A 궁수 | 쏜 화살 | 높이 쏜 비율 | 곧게 맞음 | 높이 맞음 | 한 판 맞힌 화살 | 한 판 자리 옮김 | 사거리 안 움직인 시간 | 진형 앞에 선 시간 | 붙잡힌 시간(적 근접 2.0 안) | 기다림 초(한 명 한 판) | 시간 끝 | 아군 승률 | 끝난 초 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [nm, sw, where] of [['활동력 18', false, '아래쪽 z −2.2'], ['활동력 3', false, '위쪽 z +2.2'], ['활동력 18', true, '위쪽(자리 바꿈)'], ['활동력 3', true, '아래쪽(자리 바꿈)']] as const) console.log(row(`${nm} · ${where}`, board('A', sw, [nm, nm === '활동력 18' ? '활동력 3' : '활동력 18']), 'arch'));
  console.log('\n| 판 C 궁수(«진형 궁수» · 대담성 · 활동력 18 · 앞에 우리 근접 둘) | 쏜 화살 | 높이 쏜 비율 | 곧게 맞음 | 높이 맞음 | 한 판 맞힌 화살 | 한 판 자리 옮김 | 사거리 안 움직인 시간 | 진형 앞에 선 시간 | 붙잡힌 시간 | 기다림 초 | 시간 끝 | 아군 승률 | 끝난 초 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  console.log(row('C0 = 둘째 판', board('C0', false, ['진형 궁수']), 'arch'));
  console.log(row('C = 셋째 판 ①', board('C', false, ['진형 궁수']), 'arch'));
  console.log('\n| 판 D0 / D 궁수(판 A 의 적 명단 · 셋째 판 ① / ① + ②) | 한 판 자리 옮김 | 한 번이라도 옮긴 판 | 급한 다시 고름 · 그때 옮김 | 쏜 화살 | 높이 쏜 비율 | 한 판 맞힌 화살 | 진형 앞에 선 시간 | 붙잡힌 시간 | 시간 끝 | 아군 승률 | 끝난 초 |\n|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const key of ['D0', 'D']) for (const nm of ['활동력 18', '활동력 3']) { const a = board(key, false, [nm]), r = row('', a, 'arch').split(' | '); console.log(`| ${key} · ${nm} | ${r[6]} | ${pct(a.movedGames, a.archGames)} | ${f(a.urgent / Math.max(1, a.archGames), 2)} · ${f(a.urgentMoves / Math.max(1, a.archGames), 2)} | ${r[1]} | ${r[2]} | ${r[5]} | ${r[8]} | ${r[9]} | ${r[11]} | ${r[12]} | ${r[13]}`); }
  console.log('\n| 판 E0 / E 궁수(활동력 18 둘 · 지능 18 / 4 · ① + ② / + ③ — «자리 바꿈» = 두 궁수의 값 · 이름만 서로 바꾼 판) | 한 판 자리 옮김 | 자리 수명 | 다시 고름 · 옮긴 뒤 또 옮김 | 높이 쏜 비율 | 한 판 맞힌 화살 | 진형 앞에 선 시간 | 붙잡힌 시간 | 시간 끝 | 아군 승률 |\n|---|---|---|---|---|---|---|---|---|---|');
  for (const key of ['E0', 'E']) for (const [nm, sw] of [['지능 18', false], ['지능 4', false], ['지능 18', true], ['지능 4', true]] as const) { if (key === 'E0' && sw) continue; const a = board(key, sw, [nm, nm === '지능 18' ? '지능 4' : '지능 18']), r = row('', a, 'arch').split(' | '), n = Math.max(1, a.archGames); console.log(`| ${key} · ${nm}${sw ? '(자리 바꿈)' : ''} | ${r[6]} | ${f(a.held / Math.max(1, a.holds))} | ${f(a.rechoose / n)} · ${f(a.again / n, 2)} | ${r[2]} | ${r[5]} | ${r[8]} | ${r[9]} | ${r[11]} | ${r[12]}`); }
  console.log('\n| 판 B 근접 | 한 판 물러섬 | 한 번이라도 물러선 판 | 물러선 순간 체력 | 시간 끝 | 아군 승률 | 끝난 초 |\n|---|---|---|---|---|---|---|');
  for (const [nm, sw, where] of [['승부욕 18', false, 'z −1.1'], ['승부욕 3', false, 'z +1.1'], ['승부욕 18', true, 'z +1.1(자리 바꿈)'], ['승부욕 3', true, 'z −1.1(자리 바꿈)']] as const) console.log(row(`${nm} · ${where}`, board('B', sw, [nm, nm === '승부욕 18' ? '승부욕 3' : '승부욕 18']), 'ret'));
} else {
  console.log(`정신 능력치 둘째 판 셈 — 명세 맞춤 판 · 조건 ${CONDS.length} × 시드 1~${N} = ${CONDS.length * N}판 · 사격 자리 ${JSON.stringify(SPOT_RULE)}\n`);
  console.log('① 궁수(우리 노르테 · 적 궁수 — 두 기사 합)\n\n| 판 | 쏜 화살 | 높이 쏜 비율 | 곧게 맞음 | 높이 맞음 | 한 판 맞힌 화살(궁수 한 명) | 한 판 자리 옮김(궁수 한 명) | 사거리 안 움직인 시간 | 진형 앞에 선 시간 | 붙잡힌 시간(적 근접 2.0 안) | 기다림 초(한 명 한 판) | 시간 끝 | 아군 승률 | 끝난 초 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  console.log(row('옛 판(사격 자리 끔)', all(() => {}), 'arch'));
  console.log(row('켬 · 능력치 없음(20)', all(spotOn), 'arch'));
  console.log(row('켬 · 궁수 대담성 18 · 활동력 18', all(R => { spotOn(R); setStats(ARCHERS, { boldness: 18, activity: 18 })(R); }), 'arch'));
  console.log(row('켬 · 궁수 대담성 18 · 활동력 3', all(R => { spotOn(R); setStats(ARCHERS, { boldness: 18, activity: 3 })(R); }), 'arch'));
  console.log(row('셋째 판 ① 켬 · 능력치 없음(20)', all(spot3On), 'arch'));
  console.log(row('셋째 판 ① 켬 · 궁수 대담성 18 · 활동력 18', all(R => { spot3On(R); setStats(ARCHERS, { boldness: 18, activity: 18 })(R); }), 'arch'));
  console.log('\n② 근접(라디아 · 적 기사 A — 두 기사 합 · 사격 자리 끔)\n\n| 판 | 한 판 물러섬(기사 한 명) | 한 번이라도 물러선 판 | 물러선 순간 체력 | 시간 끝 | 아군 승률 | 끝난 초 |\n|---|---|---|---|---|---|---|');
  console.log(row('승부욕 없음(10 = 옛 판)', all(() => {}), 'ret'));
  console.log(row('승부욕 18', all(setStats(MELEE, { tenacity: 18 })), 'ret'));
  console.log(row('승부욕 3', all(setStats(MELEE, { tenacity: 3 })), 'ret'));
}

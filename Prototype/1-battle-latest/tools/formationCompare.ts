// 진형 안의 내 칸(판단 명세 2-10 ② ③ — 2026-11-28 · arena.formation) 셈: 끔 / 켬 × 조건 8(tools/mentalDist.ts CONDS) × 시드 1~N.
// 재는 것(셈 도구 form1 — 세션 메모 폴더 «전투AI-자리지킴-진형-셈도구-2026-11-28» — 과 같은 정의로): 닿는 적 없이 서 있음(틱 사이 0.005 안 · 내 사거리 + 두 반경 + engageSlack + 0.1 안에 적 없음 · 물러섬 아님)
//   — 그 가운데 자리 지킴(hold) · 곁 지킴(guard) · 칸까지 평균 거리(라인 고수 · leash 임무 — form1 의 칸 = 처음 자리 + 진형 이동량) · 우리 근접 가운데보다 앞선 거리 · 이김 · 시간 끝 · 한 판 길이.
// 쓰임: node tools/formationCompare.ts [N=20] [--only=조건] [--disp1=성향(라디아)] [--help(칸만 / 칸 + 돕기)] [--front(칸 + 돕기 / + 보호 우선 곁·앞줄 — 2-11)] [--nomis1(라디아 임무 뺌 — 명세 2-10 ⑤ 라인 고수다움 견줌)]
// --front 의 더 재는 것(form1 과 같은 정의): 보호 우선이 지킬 아군 2.5 안에 있던 시간 · 곁↔앞줄 바뀜(guardFront) · 1.2초 안에 또 바뀜 · 원거리가 근접에게 맞은 횟수(hit 이벤트).
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { Unit, World } from '../src/sim/types.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { FORMATION_GUARD_RULE, FORMATION_HELP_RULE, FORMATION_RULE } from '../src/game/arenaRules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { ticksToSec } from '../src/sim/time.ts';
import { dispositionKeys, isRanged, MODE_GUARD, MODE_HOLD, MODE_RETREAT } from '../src/sim/arena.ts';
import { formationShift, weakAlly } from '../src/sim/systems/disposition.ts';
import { CONDS } from './mentalDist.ts';

const args = process.argv.slice(2), N = Number(args.find(a => /^\d+$/.test(a)) ?? 20), ONLY = args.find(a => a.startsWith('--only='))?.slice(7), DISP1 = args.find(a => a.startsWith('--disp1='))?.slice(8), NOMIS1 = args.includes('--nomis1'), HELP = args.includes('--help'), FRONT = args.includes('--front');
type K = { games: number; wait: number; hold: number; guard: number; slotD: number; slotN: number; ahead: number; aheadN: number; helps: number; farMax: number; nearWard: number; wardOn: boolean; flips: number; quick: number; meleeHits: number; ranged: boolean };
const k0 = (): K => ({ games: 0, wait: 0, hold: 0, guard: 0, slotD: 0, slotN: 0, ahead: 0, aheadN: 0, helps: 0, farMax: 0, nearWard: 0, wardOn: false, flips: 0, quick: 0, meleeHits: 0, ranged: false });

function run(on: boolean, help = false, front = false) {
  const S: Record<string, K> = {}; let games = 0, sec = 0, win = 0, tout = 0;
  for (const c of CONDS.filter(c => !ONLY || c.key === ONLY)) for (let seed = 1; seed <= N; seed++) {
    const R = specPlacedRules(rulesJson as unknown as Rules, r => c.edit(r)); if (DISP1) R.arena!.teams[0][1].disp = DISP1; if (NOMIS1) delete R.arena!.teams[0][1].mission; if (on) R.arena!.formation = { ...FORMATION_RULE, ...(help ? FORMATION_HELP_RULE : {}), ...(front ? FORMATION_GUARD_RULE : {}) };
    const w: World = createWorld(R, seed), dt = ticksToSec(1), DK = dispositionKeys(R), MK = Object.keys(R.arena!.missions ?? {});
    const ks = w.units.filter(u => u.disp >= 0), name = new Map<number, string>();
    for (const t of [0, 1]) ks.filter(u => u.team === t).forEach((u, i) => name.set(u.id, R.arena!.teams[t][i].name ?? u.type));
    for (const u of ks) (S[name.get(u.id)!] ??= k0()).games++;
    const slack = R.combat.engageSlack ?? -0.05, reach = (u: Unit, o: Unit) => { const a = R.unitTypes[u.type], b = R.unitTypes[o.type]; return a.range + a.radius + b.radius + slack + 0.1; };
    const inReach = (u: Unit, o: Unit) => (o.x - u.x) * (o.x - u.x) + (o.z - u.z) * (o.z - u.z) <= reach(u, o) * reach(u, o);
    const holder = (u: Unit) => { const M = u.mission >= 0 ? R.arena!.missions![MK[u.mission]] : null; return DK[u.disp] === 'holdLine' || (!!M && typeof M.leash === 'number' && M.chase === false); };
    const ranged = (u: Unit) => isRanged(R.unitTypes[u.type]);
    const far = new Map<number, number>(), lastFlip = new Map<number, number>(), prevFront = new Map<number, number>();
    for (const u of ks) S[name.get(u.id)!].ranged = ranged(u);
    while (!w.result) {
      step(w, []);
      for (const e of w.events) if (e.type === 'intent' && e.reason === 'help') S[name.get(e.id)!].helps++;
      for (const e of w.events) if (e.type === 'hit') { const d = w.units[e.dst], sr = w.units[e.src], nd = name.get(e.dst); if (nd && ranged(d) && sr && sr.disp >= 0 && !ranged(sr)) S[nd].meleeHits++; }
      const sh = [formationShift(w, 0), formationShift(w, 1)];
      for (const u of ks) {
        if (u.state === 'dead') continue;
        const foes = ks.filter(o => o.team !== u.team && o.state !== 'dead'); if (!foes.length) continue;
        const s = S[name.get(u.id)!], mv = (u.x - u.px) * (u.x - u.px) + (u.z - u.pz) * (u.z - u.pz) > 0.005 * 0.005;
        if (!mv && !foes.some(o => inReach(u, o)) && u.mode !== MODE_RETREAT) { s.wait += dt; if (u.mode === MODE_HOLD) s.hold += dt; if (u.mode === MODE_GUARD) s.guard += dt; }
        if (holder(u)) { const x = u.anchorX + sh[u.team][0], z = u.anchorZ + sh[u.team][1]; s.slotD += Math.sqrt((u.x - x) * (u.x - x) + (u.z - z) * (u.z - z)); s.slotN++; const hx = on ? u.slotX : u.anchorX, hz = on ? u.slotZ : u.anchorZ, dh = Math.sqrt((u.x - hx) * (u.x - hx) + (u.z - hz) * (u.z - hz)); if (dh > (far.get(u.id) ?? 0)) far.set(u.id, dh); }
        if (DK[u.disp] === 'protect') {
          s.wardOn = true; const W = weakAlly(w, u); if (W && (u.x - W.x) * (u.x - W.x) + (u.z - W.z) * (u.z - W.z) <= 2.5 * 2.5) s.nearWard += dt;
          const pf = prevFront.get(u.id); if (pf !== undefined && pf !== u.guardFront) { s.flips++; const lt = lastFlip.get(u.id); if (lt !== undefined && (w.tick - lt) * dt < 1.2) s.quick++; lastFlip.set(u.id, w.tick); } prevFront.set(u.id, u.guardFront);
        }
        if (!ranged(u)) { const mel = ks.filter(o => o.team === u.team && o.state !== 'dead' && !ranged(o)); if (mel.length > 1) { let cx = 0; for (const o of mel) cx += o.x; cx /= mel.length; s.ahead += (u.team === 0 ? 1 : -1) * (u.x - cx); s.aheadN++; } }
      }
    }
    for (const [id, d] of far) S[name.get(id)!].farMax += d;
    games++; sec += ticksToSec(w.result.tick); if (w.result.outcome === 'win') win++; if (w.result.judged) tout++;
  }
  return { S, games, sec, win, tout };
}
const f = (x: number, k = 1) => x.toFixed(k);
for (const [on, help, front] of (FRONT ? [[true, true, false], [true, true, true]] : HELP ? [[true, false, false], [true, true, false]] : [[false, false, false], [true, false, false]]) as [boolean, boolean, boolean][]) {
  const { S, games, sec, win, tout } = run(on, help, front);
  console.log(`\n${front ? '칸 + 돕기 + 보호 우선 곁 / 앞줄(guardHyst 1.0)' : help ? '칸 + 이웃 돕기(helpRadius 4.0)' : on ? '진형 칸 켬(② 이동량 + ③ 나아감 0.5)' : '끔(옛 처음 자리)'} · 조건 ${ONLY ?? CONDS.length} × 시드 1~${N} = ${games}판 · 한 판 ${f(sec / games)}초 · 우리 팀 이김 ${f(100 * win / games)}% · 시간 끝(판정) ${f(100 * tout / games)}%(${tout}판)`);
  console.log('| 기사 | 닿는 적 없이 서 있음(초) | 그 가운데 자리 지킴 | 곁 지킴 | 칸까지 평균 거리 | 우리 근접 가운데보다 앞섬 | help 고름(한 판) | 칸(쓰는 곳)에서 가장 멀리(한 판 최대의 평균) |\n|---|---|---|---|---|---|---|---|');
  for (const [nm, s] of Object.entries(S)) { const g = s.games; console.log(`| ${nm} | ${f(s.wait / g)} | ${f(s.hold / g)} | ${f(s.guard / g)} | ${s.slotN ? f(s.slotD / s.slotN, 2) : '—'} | ${s.aheadN ? f(s.ahead / s.aheadN, 2) : '—'} | ${f(s.helps / g)} | ${s.slotN ? f(s.farMax / g, 2) : '—'} |`); }
  if (FRONT) {
    console.log('| 기사 | 지킬 아군 2.5 안(초) | 곁↔앞줄 바뀜(한 판) | 1.2초 안에 또 바뀜 | 근접에게 맞음(원거리 · 한 판) |\n|---|---|---|---|---|');
    for (const [nm, s] of Object.entries(S)) { if (!s.wardOn && !s.ranged) continue; const g = s.games; console.log(`| ${nm} | ${s.wardOn ? f(s.nearWard / g) : '—'} | ${s.wardOn ? (front ? f(s.flips / g) : '—') : '—'} | ${s.wardOn ? (front ? f(s.quick / g, 2) : '—') : '—'} | ${s.ranged ? f(s.meleeHits / g) : '—'} |`); }
  }
}

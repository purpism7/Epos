// 패링(2단계)을 만들기 전에 먼저 셈(2026-11-30 셋째 · 항목 정의 3-34 ④ ⑤ · 시뮬 불변 — 도구만): 명세 맞춤 판 × CONDS 8 × 시드 1~N · 418e3b4 한 고름(막기 + 대시 + choose · 종류 값).
//   ① 예고 강공격의 예고 길이(windup 이벤트 ~ 그 동작의 strike 틱 · 동작마다) ② AI 가 «셈에 넣고» 막기를 든 순간 ~ 타격까지 남은 시간(판단력 무리마다 — 블록 start 의 blkUntil − 틱)
//   ③ 난수 없는 패링(㉯)의 어림: 기사는 판단 차례(0.4초 · 기사마다 엇갈림)에만 «건다» → 그 강공격의 타격 틱 바로 앞 창(W초) 안에 표적의 판단 차례가 하나라도 있으면 성공.
//      W = perfectSec(조작 기사의 딱 맞춘 막기 0.25초) × (방어술 − 8) / 12 → 방어술 20 / 17 / 14 / 11 / 8. 성공률 = 창 안에 판단 차례가 든 강공격 / 표적이 살아서 맞은(또는 막은) 강공격.
//   ④ 강공격 한 번에 받는 피해(막지 않았을 때 · 맞은 강공격의 피해 평균) — 기대값 셈의 바탕.
// 쓰임: node tools/parryCount.ts [N=20]
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import pilotJson from '../src/data/arenaPilot.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { BLOCK_RULE, EVADE_RULE } from '../src/game/arenaRules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { CONDS } from './mentalDist.ts';

const N = Number(process.argv.slice(2).find(a => /^\d+$/.test(a)) ?? 20), base = rulesJson as unknown as Rules;
const PERFECT = (pilotJson as unknown as { guard: { perfectSec: number } }).guard.perfectSec, ARTS = [20, 17, 14, 11, 8];
const winTicks = (g: number) => Math.round(PERFECT * Math.max(0, g - 8) / 12 * 60);
const tele: Record<string, number[]> = {}, left: Record<string, number[]> = {}, inWin = ARTS.map(() => 0);
let heavies = 0, heavyHits = 0, heavyDmg = 0, unblockedHits = 0, unblockedDmg = 0;
for (const c of CONDS) for (let seed = 1; seed <= N; seed++) {
  const R = specPlacedRules(base, r => { c.edit(r); r.block = { ...BLOCK_RULE }; r.evade = { ...EVADE_RULE, choose: true }; });
  const w = createWorld(R, seed), decided = new Map<number, number[]>(), pend = new Map<number, { s: number; tid: number; step: string }>();
  for (const u of w.units) if (u.disp >= 0) decided.set(u.id, []);
  while (!w.result) {
    const before = w.units.map(u => u.decideAt);
    step(w, []);
    for (const u of w.units) if (u.disp >= 0 && u.decideAt !== before[u.id] && u.decideAt > w.tick) decided.get(u.id)!.push(w.tick);
    for (const e of w.events) {
      if (e.type === 'windup') {
        const a = w.units[e.id], wp = w.rules.weapons?.[w.rules.unitTypes[a.type].weapon ?? '']; if (a.disp < 0 || !wp || a.atkStep < 0) continue;
        const nm = wp.seq[a.atkStep], st = wp.steps[nm], tid = a.atkTarget >= 0 ? a.atkTarget : a.target;
        if (st?.telegraph && tid >= 0 && w.units[tid].disp >= 0 && w.units[tid].team !== a.team) pend.set(a.id, { s: w.tick, tid, step: st.name ?? nm });
      } else if (e.type === 'block' && e.phase === 'start') {
        const u = w.units[e.id], k = u.judg >= 15 ? '판단력 15~20' : u.judg >= 10 ? '판단력 10~14' : '판단력 1~9'; (left[k] ??= []).push((u.blkUntil - w.tick) / 60);
      } else if (e.type === 'strike' && pend.has(e.id)) {
        const p = pend.get(e.id)!; pend.delete(e.id); (tele[p.step] ??= []).push((w.tick - p.s) / 60);
        const t = w.units[p.tid]; if (t.state === 'dead') continue;
        heavies++;
        const ds = decided.get(p.tid)!; ARTS.forEach((g, i) => { const W = winTicks(g); if (W > 0 && ds.some(d => d >= p.s && w.tick - d <= W && d <= w.tick)) inWin[i]++; });
        const h = w.events.find(x => x.type === 'hit' && x.src === e.id && x.dst === p.tid) as { dmg: number } | undefined;
        if (h) { heavyHits++; heavyDmg += h.dmg; if (!w.events.some(x => x.type === 'block' && x.phase === 'held' && x.id === p.tid)) { unblockedHits++; unblockedDmg += h.dmg; } }
      }
    }
    for (const [id] of pend) { const a = w.units[id]; if (a.atkWind <= 0 || a.atkStep < 0 || a.state === 'dead') pend.delete(id); }
  }
}
const q = (a: number[]) => { const s = [...a].sort((x, y) => x - y), at = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2); return `${s.length}번 · 가장 짧음 ${s[0].toFixed(2)} · 10% ${at(0.1)} · 가운데 ${at(0.5)} · 90% ${at(0.9)} · 가장 김 ${s[s.length - 1].toFixed(2)}초`; };
console.log(`판 = 조건 ${CONDS.length} × 시드 1~${N}(${CONDS.length * N}판) · 418e3b4 한 고름 · 종류 값 · 판단 차례 0.4초\n`);
console.log('## ① 예고 길이(windup ~ 타격)'); for (const [k, a] of Object.entries(tele)) console.log(`- ${k}: ${q(a)}`);
console.log('\n## ② 막기를 든 순간 ~ 타격까지 남은 시간'); for (const [k, a] of Object.entries(left).sort()) console.log(`- ${k}: ${q(a)}`);
console.log(`\n## ③ 난수 없는 패링(㉯) 어림 — 창 = ${PERFECT} × (방어술 − 8) / 12 초 · 표적이 판단 차례에만 건다 · 바탕 = 표적이 살아 있을 때 타격 틱에 이른 강공격 ${heavies}번`);
console.log('| 방어술 | 창(틱) | 창 안에 판단 차례 | 팀장 출발 식 60% × (방어술 − 8) / 12 |\n|---|---|---|---|');
ARTS.forEach((g, i) => console.log(`| ${g} | ${winTicks(g)} | ${(100 * inWin[i] / heavies).toFixed(1)}% | ${(60 * Math.max(0, g - 8) / 12).toFixed(0)}% |`));
console.log(`\n## ④ 강공격 한 번의 피해: 맞은 것 ${heavyHits}번 평균 ${(heavyDmg / heavyHits).toFixed(1)} · 막지 않고 맞은 것 ${unblockedHits}번 평균 ${(unblockedDmg / unblockedHits).toFixed(1)}`);

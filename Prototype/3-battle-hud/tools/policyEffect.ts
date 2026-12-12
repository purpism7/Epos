// 방침 셋의 효과 재기([통] 2026-11-28): ① 기사 대 기사(명세 맞춤 판 — 화면 기본) ② 던전 무리 — 방침마다 승률·남은 체력 + 움직임(앞으로 나간 정도 · 아군끼리 벌어짐 · 물러선 횟수).
//   쓰임: node tools/policyEffect.ts [--seeds=40] [--defs=JSON(값 시험)]
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { addFoeTypes, FOES_DATA } from '../src/game/dungeonGen.ts';

const N = Number(process.argv.find(a => a.startsWith('--seeds='))?.slice(8) ?? 40);
/** 시험 값 갈아 끼우기: --defs='{"attack":{…},"defend":{…}}' */
const DEFS = (a => a ? JSON.parse(a.slice(7)) : null)(process.argv.find(a => a.startsWith('--defs=')));
const base = rulesJson as unknown as Rules, P = [['flex', '유연형'], ['attack', '공격형'], ['defend', '방어형']] as const;
type Sum = { w: number; d: number; hp: number; sec: number; fwd: number; spread: number; ret: number };
function measure(rulesOf: (seed: number) => Rules, policy: string): Sum {
  const s: Sum = { w: 0, d: 0, hp: 0, sec: 0, fwd: 0, spread: 0, ret: 0 };
  for (let seed = 11; seed < 11 + N; seed++) {
    const R = rulesOf(seed); R.arena!.tactics!.start = policy;
    if (DEFS) for (const k of Object.keys(DEFS)) Object.assign(R.arena!.tactics!.defs[k], { w: {}, leashAdd: 0, retreatHpAdd: 0 }, DEFS[k]);
    const w = createWorld(R, seed), mine = w.units.filter(u => u.disp >= 0 && u.team === 0);
    let f = 0, sp = 0, n = 0;
    while (!w.result) {
      step(w, []); s.ret += w.events.filter(e => e.type === 'retreat' && e.phase === 'start' && w.units[e.id].team === 0).length;
      const a = mine.filter(u => u.state !== 'dead'); if (!a.length || w.tick % 15) continue;
      const cx = a.reduce((t, u) => t + u.x, 0) / a.length, cz = a.reduce((t, u) => t + u.z, 0) / a.length;
      f += cx; sp += a.reduce((t, u) => t + Math.sqrt((u.x - cx) * (u.x - cx) + (u.z - cz) * (u.z - cz)), 0) / a.length; n++;
    }
    if (w.result.outcome === 'win') s.w++; else if (w.result.outcome === 'timeout') s.d++;
    s.hp += mine.reduce((t, u) => t + Math.max(0, u.hp) / w.rules.unitTypes[u.type].hp, 0) / mine.length; s.sec += w.tick / 60; s.fwd += f / Math.max(1, n); s.spread += sp / Math.max(1, n);
  }
  return s;
}
const rows: [string, (seed: number) => Rules][] = [['기사 대 기사', () => specPlacedRules(base)]];
for (const list of Object.values(FOES_DATA.templates)) for (const t of list ?? []) rows.push([t.name, seed => {
  const R = addFoeTypes(specPlacedRules(base), FOES_DATA), A = R.arena!;
  A.teams[1] = t.foes.map(([type, name, disp, r, z], i) => ({ type, name: `${name}${i}`, disp: disp.startsWith('@') ? FOES_DATA.eliteDisps[(seed + i) % FOES_DATA.eliteDisps.length] : disp, row: r, z }));
  A.teamSize = Math.max(3, A.teams[1].length); return R;
}]);
console.log(`시드 ${N}판 · 칸 = 승률% / 남은 체력% / 길이초 | 앞으로(칸) · 벌어짐(칸) · 물러선 횟수(판당)`);
console.log('| 상대 | ' + P.map(p => p[1]).join(' | ') + ' | 으뜸 |');
console.log('|---|---|---|---|---|');
for (const [name, f] of rows) {
  const r = P.map(([k]) => measure(f, k)), score = r.map(s => (s.w + s.d / 2) / N * 100 + s.hp / N * 10), best = Math.max(...score), tops = P.filter((_, i) => score[i] >= best - 3).map(p => p[1]);
  console.log(`| ${name} | ${r.map(s => `${Math.round(s.w / N * 100)}% / ${Math.round(s.hp / N * 100)}% / ${Math.round(s.sec / N)} (${(s.fwd / N).toFixed(1)} · ${(s.spread / N).toFixed(1)} · ${(s.ret / N).toFixed(1)})`).join(' | ')} | ${tops.length > 1 ? '비슷:' + tops.join('·') : tops[0]} |`);
}

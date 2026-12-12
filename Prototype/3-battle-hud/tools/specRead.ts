// «성향이 읽히나»를 숫자로(2차 2026-11-16 — 판정 기준 4절 1번): 같은 판(명세 판 + 팀 전술 기본 칸)에서 성향 하나만 바꿔 움직임을 잰다. 시드 1..N · 틱마다(둘 다 살아 있는 동안).
// ㉠ 포치–노르테 평균 거리(보호 우선 ↔ 전방 돌파) ㉡ 라디아가 배치 자리에서 벗어난 거리 평균·최대(라인 고수 ↔ 결투 선호) ㉢ 노르테의 줄 위치 = 아군 평균 x 에서 뒤로 떨어진 거리 · 가장 뒤에 선 틱 비율(후방 유지 ↔ 위험 회피).
// 쓰임: node tools/specRead.ts [N=30]
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { Unit } from '../src/sim/types.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { arenaKnights } from '../src/sim/arena.ts';

const N = Number(process.argv.find(a => /^\d+$/.test(a)) ?? 30), base = rulesJson as unknown as Rules;
const d = (a: Unit, b: Unit) => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z));
const alive = (u: Unit) => u.state !== 'dead';
type M = { a: number; n: number; max: number; b: number; nb: number };
/** slot 칸 기사의 성향을 disp 로 바꾼 판들에서 f(세계 아군 3) 를 틱마다 모은다. */
export function measure(slot: number, disp: string, f: (k: Unit[]) => { v: number; flag?: boolean } | null, noMission = false): { avg: number; max: number; frac: number; ticks: number } {
  const m: M = { a: 0, n: 0, max: 0, b: 0, nb: 0 };
  for (let s = 1; s <= N; s++) {
    const R = specPlacedRules(base, r => { r.arena!.teams[0][slot].disp = disp; }); if (noMission) delete R.arena!.teams[0][slot].mission;
    const w = createWorld(R, s), ks = arenaKnights(w, 0);
    while (!w.result) { step(w, []); const r = f(ks); if (!r) continue; m.a += r.v; m.n++; if (r.v > m.max) m.max = r.v; if (r.flag !== undefined) { m.nb++; if (r.flag) m.b++; } }
  }
  return { avg: m.a / Math.max(1, m.n), max: m.max, frac: m.nb ? m.b / m.nb : NaN, ticks: m.n };
}
// ㉠ 포치(0)–노르테(2)
const pairDist = (k: Unit[]) => (alive(k[0]) && alive(k[2]) ? { v: d(k[0], k[2]) } : null);
// ㉡ 라디아(1) 배치 자리에서
const leave = (k: Unit[]) => (alive(k[1]) ? { v: Math.sqrt((k[1].x - k[1].anchorX) * (k[1].x - k[1].anchorX) + (k[1].z - k[1].anchorZ) * (k[1].z - k[1].anchorZ)) } : null);
// ㉢ 노르테(2) 줄 위치: 다른 살아 있는 아군 평균 x − 노르테 x(팀 0 은 왼쪽 = 뒤) · flag = 가장 뒤
const back = (k: Unit[]) => { const o = k.filter((u, i) => i !== 2 && alive(u)); if (!alive(k[2]) || !o.length) return null; const mx = o.reduce((t, u) => t + u.x, 0) / o.length; return { v: mx - k[2].x, flag: o.every(u => k[2].x <= u.x) }; };

if (import.meta.url === `file://${process.argv[1]}`) {
  const rows: [string, string, string, ReturnType<typeof measure>, ReturnType<typeof measure>][] = [
    ['㉠ 포치–노르테 평균 거리(칸)', '보호 우선', '전방 돌파', measure(0, 'protect', pairDist), measure(0, 'breakthrough', pairDist)],
    ['㉡ 라디아가 배치 자리에서 벗어난 거리(칸)', '라인 고수', '결투 선호', measure(1, 'holdLine', leave), measure(1, 'duel', leave)],
    ['㉡-2 (참고) 같은 비교 · 라디아 임무 없음(구역 없음)', '라인 고수', '결투 선호', measure(1, 'holdLine', leave, true), measure(1, 'duel', leave, true)],
    ['㉢ 노르테가 아군 평균보다 뒤에 선 거리(칸)', '후방 유지', '위험 회피', measure(2, 'rearguard', back), measure(2, 'evasive', back)],
  ];
  console.log(`시드 1~${N} · 틱마다(해당 기사가 살아 있는 동안)\n| 잰 것 | 성향 A | A 평균 | A 최대 | 성향 B | B 평균 | B 최대 | 차이(B − A) | 가장 뒤 비율 A → B |\n|---|---|---|---|---|---|---|---|---|`);
  for (const [k, a, b, x, y] of rows) console.log(`| ${k} | ${a} | ${x.avg.toFixed(2)} | ${x.max.toFixed(2)} | ${b} | ${y.avg.toFixed(2)} | ${y.max.toFixed(2)} | ${(y.avg - x.avg).toFixed(2)} | ${Number.isNaN(x.frac) ? '-' : `${Math.round(x.frac * 100)}% → ${Math.round(y.frac * 100)}%`} |`);
}

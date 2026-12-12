// 명세 맞춤 판 밸런스 표(2026-11-16 밤샘 시험판): 조건마다 시드 1..N 을 돌려 승률·길이·호응·물러섬·상성 선택을 표로.
// 쓰임: node tools/specBalance.ts [N=100] [--md]   (--md = 보고서용 마크다운 표만)
// 조건 = 기본 편성 / 성향만 바꿈(3) / 배치만 바꿈(2) / 상성 끔 / 적 성향 바꿈 — 전부 같은 시드 1..N · 같은 규칙(arenaSpecRules) 위에서 한 칸씩만 바꾼다.
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { runArena } from '../src/game/arenaRules.ts';
import { moveSlot, specPlacedRules } from '../src/game/arenaFormation.ts';
import type { TacticsState } from '../src/game/arenaTactics.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { ticksToSec } from '../src/sim/time.ts';
import { engagedWith } from '../src/sim/systems/disposition.ts';

const args = process.argv.slice(2), N = Number(args.find(a => /^\d+$/.test(a)) ?? 100);
const base = rulesJson as unknown as Rules;
type Cond = { key: string; label: string; edit: (R: Rules) => void; place?: (st: TacticsState) => void };
const team = (R: Rules, t: 0 | 1) => R.arena!.teams[t];
const setDisp = (t: 0 | 1, i: number, d: string) => (R: Rules) => { team(R, t)[i].disp = d; };
/** 화면에서 포치(칸 0)와 노르테(칸 2)의 자리를 맞바꾸는 차례(빈 칸을 거쳐) — 시험 tests/arenaSpec.test.ts ⑨ 가 화면 길과 같은 열쇠인지 본다. */
export const SWAP = (st: TacticsState) => { moveSlot(st, 0, 'rear', 3); moveSlot(st, 2, 'front', 2); moveSlot(st, 0, 'rear', 2); };
export const CONDS: Cond[] = [
  { key: 'base', label: '기본 편성(포치 보호 · 라디아 라인 · 노르테 후방 / 적 결투 · 돌파 · 회피)', edit: () => {} },
  { key: 'dispPochi', label: '성향만: 포치 보호 우선 → 전방 돌파', edit: setDisp(0, 0, 'breakthrough') },
  { key: 'dispRadia', label: '성향만: 라디아 라인 고수 → 결투 선호', edit: setDisp(0, 1, 'duel') },
  { key: 'dispNorte', label: '성향만: 노르테 후방 유지 → 위험 회피', edit: setDisp(0, 2, 'evasive') },
  { key: 'placeSwap', label: '배치만: 팀 전술 판에서 포치 ↔ 노르테 칸 바꿈(포치 후열·사수 · 노르테 전열·라인 가드)', edit: () => {}, place: SWAP },
  { key: 'placeFront', label: '배치만: 팀 전술 판에서 포치를 최전열로(선봉장)', edit: () => {}, place: st => { moveSlot(st, 0, 'frontmost', 2); } },
  { key: 'affOff', label: '상성 끔(같은 편성)', edit: R => { R.arena!.affinity!.enabled = false; } },
  { key: 'foeDisp', label: '적 성향만: 결투·돌파·회피 → 라인·보호·후방(아군과 같은 성향)', edit: R => { const t = team(R, 1); t[0].disp = 'holdLine'; t[1].disp = 'protect'; t[2].disp = 'rearguard'; } },
];

export type Row = { key: string; label: string; n: number; win: number; lose: number; draw: number; judged: number; avg: number; min: number; max: number; in3060: number; comboGames: number; combos: number; firstCombo: number; retreats: number; sample: string };
export function runCond(c: Cond, n: number): Row {
  const R = specPlacedRules(base, c.edit, c.place);
  const r: Row = { key: c.key, label: c.label, n, win: 0, lose: 0, draw: 0, judged: 0, avg: 0, min: Infinity, max: 0, in3060: 0, comboGames: 0, combos: 0, firstCombo: 0, retreats: 0, sample: '' };
  let fc = 0, fcn = 0; const keys: string[] = [];
  for (let s = 1; s <= n; s++) {
    const a = runArena(R, s), sec = ticksToSec(a.summary.endTick), cb = a.summary.counts.combo ?? 0;
    if (a.summary.outcome === 'win') r.win++; else if (a.summary.outcome === 'lose') r.lose++; else r.draw++;
    if (a.world.result?.judged) r.judged++;
    r.avg += sec; r.min = Math.min(r.min, sec); r.max = Math.max(r.max, sec); if (sec >= 30 && sec <= 60) r.in3060++;
    r.combos += cb; if (cb > 0) r.comboGames++;
    r.retreats += a.knights.reduce((t, k) => t + k.retreats, 0);
    if (s <= 3) keys.push(a.key);
    // 첫 호응 시각: 기록에 이벤트가 없어 다시 돌림(앞 20판만 — 비용)
    if (s <= 20) { const w = createWorld(R, s); let t = -1; while (!w.result && t < 0) { step(w, []); for (const e of w.events) if (e.type === 'combo') { t = e.t; break; } } if (t >= 0) { fc += ticksToSec(t); fcn++; } }
  }
  r.avg /= n; r.firstCombo = fcn ? fc / fcn : NaN; r.sample = keys.join(' / ');
  return r;
}

/** 상성 방향 확인: 기본 편성 N판에서 «교전권 안 후보가 둘 이상이고 병종이 다를 때» 고른 표적이 유리한 병종인 비율(병종 쌍별). 상성 = 표적 고르기 가중(피해 배율 아님). */
export function affinityPicks(n: number, on = true, edit: (R: Rules) => void = () => {}): Record<string, { pick: number; total: number }> {
  const R = specPlacedRules(base, edit); R.arena!.affinity!.enabled = on;
  const F = specPlacedRules(base).arena!.affinity!, out: Record<string, { pick: number; total: number }> = {};
  for (let s = 1; s <= n; s++) {
    const w = createWorld(R, s);
    while (!w.result) {
      step(w, []);
      for (const e of w.events) {
        if (e.type !== 'intent' || e.target < 0) continue;
        const u = w.units[e.id], ub = R.unitTypes[u.type].branch; if (!ub) continue;
        const near = w.units.filter(o => o.disp >= 0 && o.team !== u.team && o.state !== 'dead' && engagedWith(w, u, o, R.arena!.counter?.slack ?? 0));
        const good = near.filter(o => F.beats[ub] === R.unitTypes[o.type].branch);
        if (near.length < 2 || !good.length || good.length === near.length) continue;
        const k = `${ub}→${F.beats[ub]}`; out[k] ??= { pick: 0, total: 0 }; out[k].total++;
        if (good.some(o => o.id === e.target)) out[k].pick++;
      }
    }
  }
  return out;
}

const pct = (a: number, n: number) => `${Math.round(a / n * 100)}%`;
if (import.meta.url === `file://${process.argv[1]}`) {
  const rows = CONDS.map(c => runCond(c, N));
  console.log(`| 조건 | 판 | 아군 승 | 패 | 무 | 시간 끝 판정 | 평균 초 | 최소~최대 | 30~60초 | 호응 본 판 | 호응/판 | 첫 호응(앞 20판 평균) | 물러섬/판 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|`);
  for (const r of rows) console.log(`| ${r.label} | ${r.n} | ${r.win} (${pct(r.win, r.n)}) | ${r.lose} | ${r.draw} | ${r.judged} | ${r.avg.toFixed(1)} | ${r.min.toFixed(1)}~${r.max.toFixed(1)} | ${pct(r.in3060, r.n)} | ${pct(r.comboGames, r.n)} | ${(r.combos / r.n).toFixed(1)} | ${r.firstCombo.toFixed(1)}초 | ${(r.retreats / r.n).toFixed(2)} |`);
  if (!args.includes('--md')) for (const r of rows) console.log(`  ${r.key}: 시드 1~3 결과 열쇠 ${r.sample}`);
  const on = affinityPicks(Math.min(N, 30), true), off = affinityPicks(Math.min(N, 30), false);
  console.log(`\n상성 방향(기본 편성 시드 1~${Math.min(N, 30)} · 교전권 안 후보가 둘 이상이고 병종이 섞였을 때 유리한 병종을 고른 비율):\n| 병종 → 이기는 병종 | 상성 켬 | 상성 끔 |\n|---|---|---|`);
  for (const k of [...new Set([...Object.keys(on), ...Object.keys(off)])].sort()) console.log(`| ${k} | ${on[k] ? `${on[k].pick}/${on[k].total} (${pct(on[k].pick, on[k].total)})` : '-'} | ${off[k] ? `${off[k].pick}/${off[k].total} (${pct(off[k].pick, off[k].total)})` : '-'} |`);
}

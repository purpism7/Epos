// 막기의 방어술 문턱 셈(2026-11-30 · 항목 정의 3-47 «방어술 12 이상인 유닛은 막는다» — 범위를 제제에게 묻는 중이라 기본 동작은 안 바꿈 · 셈만):
//   명세 맞춤 판 «기본» × CONDS 8 × 시드 1~N · 한 고름 + 패시브 + 패링(지금 데이터 값) 위에서 block.minArt 만 바꾼다.
//   (가) 지금 = 모두 막음 · (나1) 문턱 12 · 패링 기사는 문턱 안 받음 · (나2) 문턱 12 · 패링 기사도 받음 · (다) 막기를 아예 끔(문턱 99 — 대시 고름은 그대로).
//   능력치 꼴: 종류 값(모두 방어술 10) · 흩어짐(팀마다 명단 차례로 방어술 16 / 12 / 8).
// 볼 숫자: 한 판 길이(초) · 한 판 막기(막기를 든 횟수 · 그 가운데 패링) · 한 판 대시 · 기사가 상대 기사에게 받은 피해 한 판 합(양 팀) · 아군 승 · 시간 끝.
// (3-49 · 같은 날 여섯째) 문턱이 켜지면 대시 쪽 기사도 대시가 쿨일 때 방어술 ≥ 문턱이면 막는다 — (나) · (다) 줄에 들어 있음.
//   끝에 볼 판(기본 편성 P · 한 고름 + 패시브 · 패링 없음) 시드 1~8N 의 문턱 0 / 12 를 나란히.
// 쓰임: node tools/blockGateCount.ts [N=20]
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { arenaSpecRules, BLOCK_RULE, boardOverlay, EVADE_RULE, overlayRules, PARRY_RULE, PASSIVE_RULE } from '../src/game/arenaRules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { CONDS } from './mentalDist.ts';

const N = Number(process.argv.slice(2).find(a => /^\d+$/.test(a)) ?? 20), base = rulesJson as unknown as Rules;
const GATES = [
  { name: '(가) 지금 — 모두 막음', minArt: 0, free: false },
  { name: '(나1) 문턱 12 · 패링 기사는 문턱 없음', minArt: 12, free: true },
  { name: '(나2) 문턱 12 · 패링 기사도 문턱', minArt: 12, free: false },
  { name: '(다) 막기 끔(문턱 99)', minArt: 99, free: false },
];
const STATS: { name: string; arts?: number[] }[] = [{ name: '종류 값(방어술 모두 10)' }, { name: '흩어짐(팀마다 16 / 12 / 8)', arts: [16, 12, 8] }];
type Acc = { games: number; win: number; timeout: number; sec: number; block: number; parry: number; dash: number; got: number; down: number; blockers: Set<string> };
function run(g: typeof GATES[number], st: typeof STATS[number]): Acc {
  const a: Acc = { games: 0, win: 0, timeout: 0, sec: 0, block: 0, parry: 0, dash: 0, got: 0, down: 0, blockers: new Set() };
  for (const c of CONDS) for (let seed = 1; seed <= N; seed++) {
    const R = specPlacedRules(base, r => { c.edit(r); r.block = { ...BLOCK_RULE, minArt: g.minArt, minArtParryFree: g.free }; r.evade = { ...EVADE_RULE, choose: true, passive: { ...PASSIVE_RULE, parry: PARRY_RULE } }; });
    const w = createWorld(R, seed);
    if (st.arts) for (const t of [0, 1]) w.units.filter(u => u.disp >= 0 && u.team === t).forEach((u, i) => { u.gArt = st.arts![i % st.arts!.length]; });
    while (!w.result) {
      step(w, []);
      for (const e of w.events) {
        if (e.type === 'block' && e.phase === 'start') { a.block++; if (e.parry) a.parry++; const u = w.units[e.id]; a.blockers.add(`${u.type}:${u.gArt}`); }
        else if (e.type === 'evade' && e.phase === 'start') a.dash++;
        else if (e.type === 'hit') { const s = w.units[e.src], d = w.units[e.dst]; if (d.disp >= 0 && s.disp >= 0 && s.team !== d.team) a.got += e.dmg; }
        else if (e.type === 'death' && w.units[e.id].disp >= 0) a.down++;
      }
    }
    a.games++; a.sec += w.tick / 60; if (w.result!.outcome === 'win') a.win++; if (w.result!.judged || w.result!.outcome === 'timeout') a.timeout++;
  }
  return a;
}
const f2 = (x: number, n: number) => (x / n).toFixed(2), pct = (x: number, n: number) => `${Math.round(100 * x / n)}%`;
const rel = (x: number, y: number) => (y ? ` (${x >= y ? '+' : ''}${(100 * (x - y) / y).toFixed(1)}%)` : '');
console.log(`판 = 조건 ${CONDS.length} × 시드 1~${N}(꼴마다 ${CONDS.length * N}판) · 명세 맞춤 판 «기본» · 한 고름 + 패시브 + 패링(빈틈 ${PARRY_RULE.openStunSec}초 · 판정 ${PARRY_RULE.roll}) · 패링 기사 = 검 · 방패 · 대시 패시브 = 창 · 궁수\n`);
for (const st of STATS) {
  console.log(`### ${st.name}\n\n| 꼴 | 한 판 초((가) 대비) | 한 판 막기(패링) | 한 판 대시 | 받은 피해 한 판 합((가) 대비) | 쓰러짐 한 판 | 아군 승 | 시간 끝 | 막은 기사(종류:방어술) |\n|---|---|---|---|---|---|---|---|---|`);
  let ref: Acc | null = null;
  for (const g of GATES) {
    const a = run(g, st), n = a.games; ref ??= a;
    console.log(`| ${g.name} | ${f2(a.sec, n)}${a === ref ? '' : rel(a.sec, ref.sec)} | ${f2(a.block, n)} (${f2(a.parry, n)}) | ${f2(a.dash, n)} | ${f2(a.got, n)}${a === ref ? '' : rel(a.got, ref.got)} | ${f2(a.down, n)} | ${a.win} (${pct(a.win, n)}) | ${a.timeout} (${pct(a.timeout, n)}) | ${[...a.blockers].sort().join(' ') || '없음'} |`);
  }
  console.log('');
}

const BASE_RULES = arenaSpecRules(base);
console.log(`### 볼 판 P(기본 편성 · 한 고름 + 패시브) · 시드 1~${8 * N}\n\n| 꼴 | 한 판 초 | 한 판 막기 | 한 판 대시 | 받은 피해 한 판 합 | 쓰러짐 한 판 | 아군 승 | 시간 끝 | 막은 기사 |\n|---|---|---|---|---|---|---|---|---|`);
let pref: Acc | null = null;
for (const m of [0, 12]) {
  const a: Acc = { games: 0, win: 0, timeout: 0, sec: 0, block: 0, parry: 0, dash: 0, got: 0, down: 0, blockers: new Set() };
  for (let seed = 1; seed <= 8 * N; seed++) {
    const R = overlayRules(BASE_RULES, boardOverlay('P')); R.block = { ...R.block!, minArt: m };
    const w = createWorld(R, seed);
    while (!w.result) {
      step(w, []);
      for (const e of w.events) {
        if (e.type === 'block' && e.phase === 'start') { a.block++; const u = w.units[e.id]; a.blockers.add(`${u.type}:${u.gArt}`); }
        else if (e.type === 'evade' && e.phase === 'start') a.dash++;
        else if (e.type === 'hit') { const s = w.units[e.src], d = w.units[e.dst]; if (d.disp >= 0 && s.disp >= 0 && s.team !== d.team) a.got += e.dmg; }
        else if (e.type === 'death' && w.units[e.id].disp >= 0) a.down++;
      }
    }
    a.games++; a.sec += w.tick / 60; if (w.result!.outcome === 'win') a.win++; if (w.result!.judged || w.result!.outcome === 'timeout') a.timeout++;
  }
  const n = a.games; pref ??= a;
  console.log(`| 문턱 ${m}${m ? ' (켬)' : ' (켜기 전)'} | ${f2(a.sec, n)}${a === pref ? '' : rel(a.sec, pref.sec)} | ${f2(a.block, n)} | ${f2(a.dash, n)} | ${f2(a.got, n)}${a === pref ? '' : rel(a.got, pref.got)} | ${f2(a.down, n)} | ${a.win} (${pct(a.win, n)}) | ${a.timeout} (${pct(a.timeout, n)}) | ${[...a.blockers].sort().join(' ') || '없음'} |`);
}

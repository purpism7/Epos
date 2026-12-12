// 패링(2단계 · 2026-11-30 · rules.evade.passive.parry · 항목 정의 3-40 · 3-41) 셈: 명세 맞춤 판 × CONDS 8 × 시드 1~N · 한 고름 + 패시브(1단계 e3be622) 위에 패링.
//   꼴 = 1단계(패링 끔 · 종류 값) · 패링 · 종류 값(방어술 10 · 민첩 10 ≈ 6.7%) · 패링 기사(검 · 방패 — 라디아 · 적 A)만 방어술 · 민첩을 바꾼 꼴(20/20 · 20/10 · 20/3 · 14/20 · 8/20)
//   · 같은 방어술 · 민첩의 1단계(패링 끔 — 받은 피해의 비교 바탕).
// 셈의 정의: 시도 = 패링을 걸고(block start parry 1) 그 타격을 받은 것(held 에 parry 0/1) · 성공 비율 = 받아침 / 시도 · 식 = 민첩 몫 × 방어술 몫.
//   받은 피해 = 패링 기사 둘이 상대 기사에게 받은 피해 한 판 합 · 강공격 = 그 가운데 예고 강공격 · 쓰러짐 = 패링 기사가 쓰러진 횟수 한 판.
// 쓰임: node tools/parryCompare.ts [N=20] [--roll=beat|tally](판정 — 없으면 데이터 값)
//   빈틈 비교(3-46 · 2026-11-30): --opens=0,0.15,0.1,0.05 → 능력치 꼴(종류 값 · 20/20 · 20/10 · 20/3)마다 패링 빈틈 openStunSec 값을 바꿔 셈(첫 값 = 비교 바탕)
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { BLOCK_RULE, EVADE_RULE, PARRY_RULE, PASSIVE_RULE } from '../src/game/arenaRules.ts';
import { parryRate } from '../src/sim/mental.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { CONDS } from './mentalDist.ts';

const ROLL = process.argv.find(a => a.startsWith('--roll='))?.slice(7) as 'beat' | 'tally' | undefined;
const N = Number(process.argv.slice(2).find(a => /^\d+$/.test(a)) ?? 20), base = rulesJson as unknown as Rules;
type Form = { name: string; parry: boolean; gArt?: number; nimble?: number; open?: number; base?: boolean };
const OPENS = process.argv.find(a => a.startsWith('--opens='))?.slice(8).split(',').map(Number);
const FORMS: Form[] = [];
if (OPENS) for (const [g, n] of [[10, 10], [20, 20], [20, 10], [20, 3]]) OPENS.forEach((o, i) => FORMS.push({ name: `패링 · 방어술 ${g} · 민첩 ${n} · 빈틈 ${o}초`, parry: true, gArt: g, nimble: n, open: o, base: i === 0 }));
else {
  FORMS.push({ name: '1단계 · 종류 값', parry: false }, { name: '패링 · 종류 값(10 / 10)', parry: true });
  for (const [g, n] of [[20, 20], [20, 10], [20, 3], [14, 20], [8, 20]]) { FORMS.push({ name: `1단계 · 방어술 ${g} · 민첩 ${n}`, parry: false, gArt: g, nimble: n }); FORMS.push({ name: `패링 · 방어술 ${g} · 민첩 ${n}`, parry: true, gArt: g, nimble: n }); }
}
type Acc = { games: number; win: number; timeout: number; sec: number; tries: number; ok: number; got: number; heavy: number; down: number };
function run(f: Form): Acc {
  const a: Acc = { games: 0, win: 0, timeout: 0, sec: 0, tries: 0, ok: 0, got: 0, heavy: 0, down: 0 };
  for (const c of CONDS) for (let seed = 1; seed <= N; seed++) {
    const R = specPlacedRules(base, r => { c.edit(r); r.block = { ...BLOCK_RULE }; r.evade = { ...EVADE_RULE, choose: true, passive: f.parry ? { ...PASSIVE_RULE, parry: { ...PARRY_RULE, ...(ROLL ? { roll: ROLL } : {}), ...(f.open !== undefined ? { openStunSec: f.open } : {}) } } : PASSIVE_RULE }; });
    const w = createWorld(R, seed), pk = w.units.filter(u => u.disp >= 0 && u.pas === 1);
    for (const u of pk) { if (f.gArt !== undefined) u.gArt = f.gArt; if (f.nimble !== undefined) u.nimble = f.nimble; }
    while (!w.result) {
      step(w, []);
      for (const e of w.events) {
        if (e.type === 'block' && e.phase === 'held' && e.parry !== undefined) { a.tries++; a.ok += e.parry; }
        else if (e.type === 'hit') {
          const s = w.units[e.src], d = w.units[e.dst]; if (d.pas !== 1 || d.disp < 0 || s.disp < 0 || s.team === d.team) continue;
          const wp = w.rules.weapons?.[w.rules.unitTypes[s.type].weapon ?? '']; a.got += e.dmg;
          if (e.kind === 'basic' && wp && s.hitTick === w.tick && s.hitStep >= 0 && wp.steps[wp.seq[s.hitStep]]?.telegraph) a.heavy += e.dmg;
        } else if (e.type === 'death' && w.units[e.id].pas === 1 && w.units[e.id].disp >= 0) a.down++;
      }
    }
    a.games++; a.sec += w.tick / 60; if (w.result!.outcome === 'win') a.win++; if (w.result!.judged || w.result!.outcome === 'timeout') a.timeout++;
  }
  return a;
}
const g = (x: number, n: number) => (x / n).toFixed(2), pct = (x: number, n: number) => (n ? `${Math.round(100 * x / n)}%` : '—');
console.log(`판 = 조건 ${CONDS.length} × 시드 1~${N}(꼴마다 ${CONDS.length * N}판) · 명세 맞춤 판 «기본» · 한 고름 + 패시브(1단계) · 패링 기사 = 검 · 방패(라디아 · 적 A) · 성공 = 피해 × ${PARRY_RULE.perfectMul} · 실패 = 보통 막기 · 빈틈 ${OPENS ? '꼴마다' : `${PARRY_RULE.openStunSec}초`} · 판정 ${ROLL ?? PARRY_RULE.roll ?? 'beat'}\n`);
console.log('| 꼴 | 식의 성공률 | 패링 시도 한 판 | 받아침 한 판 | 성공 비율 | 패링 기사 받은 피해 한 판(같은 능력치 1단계 대비) | 그 가운데 강공격(대비) | 패링 기사 쓰러짐 한 판 | 아군 승 | 시간 끝 | 한 판 초 |\n|---|---|---|---|---|---|---|---|---|---|---|');
let ref: Acc | null = null;
for (const f of FORMS) {
  const a = run(f), n = a.games; if (!f.parry || f.base) { ref = a; }
  const rel = (x: number, y: number) => (f.parry && !f.base && ref && y ? ` (${x >= y ? '+' : ''}${(100 * (x - y) / y).toFixed(1)}%)` : '');
  const rate = parryRate(f.gArt ?? 10, f.nimble ?? 10, PARRY_RULE);
  console.log(`| ${f.name} | ${f.parry ? pct(rate * 100, 100) : '—'} | ${g(a.tries, n)} | ${g(a.ok, n)} | ${pct(a.ok, a.tries)} (${a.ok} / ${a.tries}) | ${g(a.got, n)}${rel(a.got, ref!.got)} | ${g(a.heavy, n)}${rel(a.heavy, ref!.heavy)} | ${g(a.down, n)} | ${a.win} (${pct(a.win, n)}) | ${a.timeout} (${pct(a.timeout, n)}) | ${(a.sec / n).toFixed(1)} |`);
}

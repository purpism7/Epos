// 패시브 기술의 1단계 셈(2026-11-30 셋째 · 항목 정의 3-34 ~ 3-37 · rules.evade.passive): 명세 맞춤 판 × CONDS 8 × 시드 1~N.
//   꼴 = 418e3b4 한 고름(종류 값 — 모두 10 / 10 → 모두 막기) · 418e3b4 모두 대시(민첩 20 · 방어술 10) · 패시브(종류 값) · 패시브 + 판단력 18 / 10 / 4(기사 여섯 모두) · 패시브 없음만(byCls 비움 — 대시 0 이어야 함).
//   능력치는 세계를 만든 뒤 기사의 judg · nimble · gArt 만 바꾼다(패시브는 클래스 → byCls — 검 · 방패 = 패링(1단계 = 막기) · 창 · 궁수 = 대시).
// 셈의 정의: 대시 · 막기 = evade · block start 이벤트(자기를 노린 예고 강공격을 셈에 넣고 고른 것) · «낮은 HP로 바꿈» = 대시 start 가운데 그 순간 방어술 ≥ 민첩(위에서는 막았을 기사) ·
//   그 순간의 HP 비율 평균 · 받은 피해 = 기사 여섯이 상대 기사에게 받은 피해 한 판 합(418e3b4 한 고름 대비) · 시간 끝 = 판정으로 끝난 판.
// 쓰임: node tools/passiveCount.ts [N=20] [--only=키,키]
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { PassiveRule, Rules } from '../src/sim/rules.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { BLOCK_RULE, EVADE_RULE, PASSIVE_RULE } from '../src/game/arenaRules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { CONDS } from './mentalDist.ts';

const args = process.argv.slice(2), N = Number(args.find(a => /^\d+$/.test(a)) ?? 20), ONLY = args.find(a => a.startsWith('--only='))?.slice(7).split(',');
const base = rulesJson as unknown as Rules;
type Form = { key: string; name: string; passive?: PassiveRule; judg?: number; nimble?: number; gArt?: number };
const NONE: PassiveRule = { ...PASSIVE_RULE, byCls: {} };
const FORMS: Form[] = [
  { key: 'c418', name: '418e3b4 한 고름 · 종류 값(모두 막기)' },
  { key: 'all', name: '418e3b4 모두 대시(민첩 20 · 방어술 10)', nimble: 20, gArt: 10 },
  { key: 'pas', name: '패시브 · 종류 값(판단력 = 종류)', passive: PASSIVE_RULE },
  { key: 'p18', name: '패시브 · 판단력 18', passive: PASSIVE_RULE, judg: 18 },
  { key: 'p10', name: '패시브 · 판단력 10', passive: PASSIVE_RULE, judg: 10 },
  { key: 'p4', name: '패시브 · 판단력 4', passive: PASSIVE_RULE, judg: 4 },
  { key: 'none', name: '패시브 규칙 · 아무도 패시브 없음', passive: NONE },
];
const ORDER = ['pochi', 'radia', 'norte', 'foeFighter', 'foeLancer', 'foeArcher'];
const NAME: Record<string, string> = { pochi: '포치', radia: '라디아', norte: '노르테', foeFighter: '적 A', foeLancer: '적 B', foeArcher: '적 C' };
type Acc = { games: number; win: number; timeout: number; sec: number; blk: Record<string, number>; dash: Record<string, number>; low: number; lowHp: number; under30: number; clear: number; caught: number; got: number; gotHeavy: number };

function run(f: Form): Acc {
  const a: Acc = { games: 0, win: 0, timeout: 0, sec: 0, blk: {}, dash: {}, low: 0, lowHp: 0, under30: 0, clear: 0, caught: 0, got: 0, gotHeavy: 0 };
  for (const c of CONDS) for (let seed = 1; seed <= N; seed++) {
    const R = specPlacedRules(base, r => { c.edit(r); r.block = { ...BLOCK_RULE }; r.evade = { ...EVADE_RULE, choose: true, ...(f.passive ? { passive: f.passive } : {}) }; });
    const w = createWorld(R, seed);
    for (const u of w.units) if (u.disp >= 0) { if (f.judg !== undefined) u.judg = f.judg; if (f.nimble !== undefined) u.nimble = f.nimble; if (f.gArt !== undefined) u.gArt = f.gArt; }
    while (!w.result) {
      step(w, []);
      for (const e of w.events) {
        if (e.type === 'block' && e.phase === 'start') { const t = w.units[e.id].type; a.blk[t] = (a.blk[t] ?? 0) + 1; }
        else if (e.type === 'evade') {
          if (e.phase === 'start') {
            const u = w.units[e.id], hp = u.hp / w.rules.unitTypes[u.type].hp; a.dash[u.type] = (a.dash[u.type] ?? 0) + 1;
            if (hp < 0.3) a.under30++;
            if (u.gArt >= u.nimble) { a.low++; a.lowHp += hp; }
          } else if (e.phase === 'clear') a.clear++; else a.caught++;
        } else if (e.type === 'hit') {
          const s = w.units[e.src], d = w.units[e.dst]; if (d.disp < 0 || s.disp < 0 || s.team === d.team) continue;
          const wp = w.rules.weapons?.[w.rules.unitTypes[s.type].weapon ?? ''], heavy = e.kind === 'basic' && !!wp && s.hitTick === w.tick && s.hitStep >= 0 && !!wp.steps[wp.seq[s.hitStep]]?.telegraph;
          a.got += e.dmg; if (heavy) a.gotHeavy += e.dmg;
        }
      }
    }
    a.games++; a.sec += w.tick / 60; if (w.result!.outcome === 'win') a.win++; if (w.result!.judged || w.result!.outcome === 'timeout') a.timeout++;
  }
  return a;
}

const g = (x: number, n: number) => (x / n).toFixed(2), pct = (x: number, n: number) => (n ? `${Math.round(100 * x / n)}%` : '—');
const sum = (m: Record<string, number>) => Object.values(m).reduce((s, x) => s + x, 0);
console.log(`판 = 조건 ${CONDS.length} × 시드 1~${N}(꼴마다 ${CONDS.length * N}판) · 명세 맞춤 판 «기본» 바탕 · 막기 + 대시 + 한 고름(418e3b4) 위에 패시브 · lowHp ${PASSIVE_RULE.lowHp} · judgFull ${PASSIVE_RULE.judgFull} · byCls ${JSON.stringify(PASSIVE_RULE.byCls)}\n`);
console.log(`| 꼴 | 대시 한 판 합 | 대시 한 판(${ORDER.map(t => NAME[t]).join(' · ')}) | 막기 한 판 합 | 막기 한 판(같은 차례) | 낮은 HP로 바꾼 대시 한 판 · 그때 HP 평균 | HP 30% 아래 대시 한 판 | 빠져나감 | 받은 피해 한 판(418 대비) | 그 가운데 강공격(418 대비) | 아군 승 | 시간 끝 | 한 판 초 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|`);
let ref: Acc | null = null;
for (const f of FORMS) {
  if (ONLY && !ONLY.includes(f.key) && f.key !== 'c418') continue;
  const a = run(f), n = a.games; if (f.key === 'c418') ref = a;
  const rel = (x: number, y: number) => (ref && f.key !== 'c418' && y ? ` (${x >= y ? '+' : ''}${(100 * (x - y) / y).toFixed(1)}%)` : '');
  const per = (m: Record<string, number>) => ORDER.map(t => g(m[t] ?? 0, n)).join(' · ');
  console.log(`| ${f.name} | ${g(sum(a.dash), n)} | ${per(a.dash)} | ${g(sum(a.blk), n)} | ${per(a.blk)} | ${g(a.low, n)} · ${a.low ? Math.round(100 * a.lowHp / a.low) + '%' : '—'} | ${g(a.under30, n)} | ${pct(a.clear, a.clear + a.caught)} | ${g(a.got, n)}${rel(a.got, ref!.got)} | ${g(a.gotHeavy, n)}${rel(a.gotHeavy, ref!.gotHeavy)} | ${a.win} (${pct(a.win, n)}) | ${a.timeout} (${pct(a.timeout, n)}) | ${(a.sec / n).toFixed(1)} |`);
}

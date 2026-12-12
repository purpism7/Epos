// 대시로 피하기(rules.evade · 2026-11-30) · 막기와 대시를 한 고름으로(rules.evade.choose · 2026-11-30 둘째) 셈: 명세 맞춤 판 × CONDS 8 × 시드 1~N.
//   --mode=evade(첫 판 — 방패 없는 기사만 대시 · 꼴 = 끔 / 켬 × 민첩 18 · 10 · 3 · 20)
//   --mode=choose(기본 — 막기 + 대시 + 한 고름 · 모든 성향 기사 · 꼴 = 끔 / 첫 판(따로) / 한 고름 × 기사 능력치)
// 능력치는 세계를 만든 뒤 기사의 nimble · gArt 만 바꾼다(종류 값 그대로 — 판단력은 종류 값). 첫 판 꼴의 «방패 없는 기사» = 포치 · 노르테 · 적 B · 적 C.
// 셈의 정의: 노린 강공격 = 상대 기사의 예고 강공격(windup) 가운데 그 순간의 표적이 (첫 판: 방패 없는 · 한 고름: 모든) 기사인 것 → 타격 틱에 그 표적이 맞았나(끊긴 것은 뺌).
//   빠져나감 = evade clear / (clear + caught) · 모자람 = caught 가운데 대시 거리 < 그때 범위 밖까지 거리.
//   받은 피해 = 그 무리 기사가 받은 모든 피해(한 판 합 — 판이 길어지면 늘어남) · 강공격 = 그 틱에 친 동작이 예고 강공격 · 준 피해(검 기사) = 라디아 · 적 A 가 준 피해.
// 쓰임: node tools/dodgeCompare.ts [N=20] [--mode=choose|evade] [--cd=6] [--bcd=5] [--only=키]
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { Unit } from '../src/sim/types.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { BLOCK_RULE, EVADE_RULE } from '../src/game/arenaRules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { CONDS } from './mentalDist.ts';

const args = process.argv.slice(2), N = Number(args.find(a => /^\d+$/.test(a)) ?? 20), ONLY = args.find(a => a.startsWith('--only='))?.slice(7);
const MODE = args.find(a => a.startsWith('--mode='))?.slice(7) ?? 'choose';
const CD = Number(args.find(a => a.startsWith('--cd='))?.slice(5) ?? EVADE_RULE.cooldownSec), BCD = Number(args.find(a => a.startsWith('--bcd='))?.slice(6) ?? BLOCK_RULE.cooldownSec);
const base = rulesJson as unknown as Rules, SHIELD = 'enemySwordShield';
type Form = { key: string; name: string; block: boolean; evade: boolean; choose: boolean; nimble?: number; gArt?: number };
const FORMS: Form[] = MODE === 'evade' ? [
  { key: 'off', name: '끔', block: false, evade: false, choose: false },
  { key: 'on18', name: '대시 · 민첩 18', block: false, evade: true, choose: false, nimble: 18 },
  { key: 'on10', name: '대시 · 민첩 10', block: false, evade: true, choose: false, nimble: 10 },
  { key: 'on3', name: '대시 · 민첩 3', block: false, evade: true, choose: false, nimble: 3 },
  { key: 'on20', name: '대시 · 민첩 20', block: false, evade: true, choose: false, nimble: 20 },
] : [
  { key: 'off', name: '끔(b40fa9a)', block: false, evade: false, choose: false },
  { key: 'apart', name: '따로(막기 = 검 · 방패 · 대시 = 나머지 · 종류 값)', block: true, evade: true, choose: false },
  { key: 'base', name: '한 고름 · 종류 값(모두 10 / 10 → 막기)', block: true, evade: true, choose: true },
  { key: 'g20', name: '한 고름 · 방어술 20 · 민첩 10(모두 막기)', block: true, evade: true, choose: true, gArt: 20, nimble: 10 },
  { key: 'n20', name: '한 고름 · 민첩 20 · 방어술 10(모두 대시)', block: true, evade: true, choose: true, gArt: 10, nimble: 20 },
  { key: 'g3', name: '한 고름 · 방어술 3 · 민첩 3(모두 서툰 막기)', block: true, evade: true, choose: true, gArt: 3, nimble: 3 },
  { key: 'n3', name: '한 고름 · 민첩 3 · 방어술 2(모두 짧은 대시)', block: true, evade: true, choose: true, gArt: 2, nimble: 3 },
];
const ORDER = ['pochi', 'radia', 'norte', 'foeFighter', 'foeLancer', 'foeArcher'];
const NAME: Record<string, string> = { pochi: '포치', radia: '라디아', norte: '노르테', foeFighter: '적 A', foeLancer: '적 B', foeArcher: '적 C' };

type Acc = { games: number; win: number; timeout: number; sec: number; blk: Record<string, number>; dash: Record<string, number>; clear: number; caught: number; short: number; aimed: number; aimedHit: number; got: number; gotHeavy: number; gotByType: Record<string, number>; sword: number; heavyDealt: number };
function runForm(f: Form): Acc {
  const a: Acc = { games: 0, win: 0, timeout: 0, sec: 0, blk: {}, dash: {}, clear: 0, caught: 0, short: 0, aimed: 0, aimedHit: 0, got: 0, gotHeavy: 0, gotByType: {}, sword: 0, heavyDealt: 0 };
  for (const c of CONDS) for (let seed = 1; seed <= N; seed++) {
    const R = specPlacedRules(base, r => { c.edit(r); if (f.block) r.block = { ...BLOCK_RULE, cooldownSec: BCD }; if (f.evade) r.evade = { ...EVADE_RULE, cooldownSec: CD, ...(f.choose ? { choose: true } : {}) }; });
    const w = createWorld(R, seed); const K = w.units.filter(u => u.disp >= 0);
    const inGroup = (u: Unit) => u.disp >= 0 && (MODE !== 'evade' || w.rules.unitTypes[u.type].weapon !== SHIELD);
    for (const u of K) if (inGroup(u)) { if (f.nimble !== undefined) u.nimble = f.nimble; if (f.gArt !== undefined) u.gArt = f.gArt; }
    const pend = new Map<number, number>(), lastStart = new Map<number, { dist: number; need: number }>();
    while (!w.result) {
      step(w, []);
      for (const e of w.events) {
        if (e.type === 'windup') { const at = w.units[e.id]; const tid = at.atkTarget >= 0 ? at.atkTarget : at.target; if (at.disp >= 0 && tid >= 0 && inGroup(w.units[tid]) && w.units[tid].team !== at.team) pend.set(e.id, tid); }
        else if (e.type === 'strike' && pend.has(e.id)) { const tid = pend.get(e.id)!; pend.delete(e.id); a.aimed++; if (w.events.some(h => h.type === 'hit' && h.src === e.id && h.dst === tid)) a.aimedHit++; }
        else if (e.type === 'block' && e.phase === 'start') { const t = w.units[e.id].type; a.blk[t] = (a.blk[t] ?? 0) + 1; }
        else if (e.type === 'evade') {
          if (e.phase === 'start') { const t = w.units[e.id].type; a.dash[t] = (a.dash[t] ?? 0) + 1; lastStart.set(e.id, { dist: e.dist!, need: e.need! }); }
          else if (e.phase === 'clear') a.clear++;
          else { a.caught++; const s = lastStart.get(e.id); if (s && s.dist < s.need) a.short++; }
        }
        else if (e.type === 'hit') {
          const s = w.units[e.src], d = w.units[e.dst]; if (d.disp < 0 || s.disp < 0 || s.team === d.team) continue;
          const wp = w.rules.weapons?.[w.rules.unitTypes[s.type].weapon ?? ''], heavy = e.kind === 'basic' && !!wp && s.hitTick === w.tick && s.hitStep >= 0 && !!wp.steps[wp.seq[s.hitStep]]?.telegraph;
          if (inGroup(d)) { a.got += e.dmg; if (heavy) a.gotHeavy += e.dmg; a.gotByType[d.type] = (a.gotByType[d.type] ?? 0) + e.dmg; }
          if (w.rules.unitTypes[s.type].weapon === SHIELD) { a.sword += e.dmg; if (heavy) a.heavyDealt += e.dmg; }
        }
      }
      for (const [id] of pend) { const at = w.units[id]; if (at.atkWind <= 0 || at.atkStep < 0 || at.state === 'dead') pend.delete(id); }
    }
    a.games++; a.sec += w.tick / 60; if (w.result!.outcome === 'win') a.win++; if (w.result!.judged || w.result!.outcome === 'timeout') a.timeout++;
  }
  return a;
}

const g = (x: number, n: number) => (x / n).toFixed(2);
const pct = (x: number, n: number) => (n ? `${Math.round(100 * x / n)}%` : '—');
const types = MODE === 'evade' ? ['pochi', 'norte', 'foeLancer', 'foeArcher'] : ORDER;
console.log(`판 = 조건 ${CONDS.length} × 시드 1~${N} (꼴마다 ${CONDS.length * N}판) · 명세 맞춤 판 «기본» 바탕(사격 자리 · 진형 칸 · 비켜섬 끔) · 모드 ${MODE} · 대시 쿨 ${CD}초 · 막기 쿨 ${BCD}초 · 대시 거리 = ${EVADE_RULE.dashSec} × ${EVADE_RULE.distMul} 초 × 달리기 × ${EVADE_RULE.speedMul} × mul(민첩, ${EVADE_RULE.nimbleK}) · 받은 피해의 무리 = ${MODE === 'evade' ? '방패 없는 기사 넷' : '기사 여섯'}\n`);
console.log(`| 꼴 | 막기 한 판(${types.map(t => NAME[t]).join(' · ')}) | 대시 한 판(같은 차례) | 빠져나감 | 못 빠져나감 가운데 거리 모자람 | 노린 강공격 맞음 | 받은 피해 한 판(끔 대비) | 그 가운데 강공격(끔 대비) | 기사별 받은 피해 | 검 기사가 준 피해(끔 대비) · 그 가운데 강공격 | 아군 승 | 시간 끝 | 한 판 초 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|`);
let off: Acc | null = null;
for (const f of FORMS) {
  if (ONLY && f.key !== ONLY && f.key !== 'off') continue;
  const a = runForm(f), n = a.games; if (f.key === 'off') off = a;
  const rel = (x: number, y: number) => (off && f.key !== 'off' && y ? ` (${x >= y ? '+' : ''}${(100 * (x - y) / y).toFixed(1)}%)` : '');
  const per = (m: Record<string, number>) => types.map(t => g(m[t] ?? 0, n)).join(' · ');
  console.log(`| ${f.name} | ${per(a.blk)} | ${per(a.dash)} | ${pct(a.clear, a.clear + a.caught)} (${a.clear} / ${a.clear + a.caught}) | ${pct(a.short, a.caught)} | ${pct(a.aimedHit, a.aimed)} (${g(a.aimed, n)}/판) | ${g(a.got, n)}${rel(a.got, off!.got)} | ${g(a.gotHeavy, n)}${rel(a.gotHeavy, off!.gotHeavy)} | ${types.map(t => `${NAME[t]} ${(a.gotByType[t] ?? 0) / n | 0}`).join(' · ')} | ${g(a.sword, n)}${rel(a.sword, off!.sword)} · ${g(a.heavyDealt, n)}${rel(a.heavyDealt, off!.heavyDealt)} | ${a.win} | ${a.timeout} | ${(a.sec / n).toFixed(1)} |`);
}

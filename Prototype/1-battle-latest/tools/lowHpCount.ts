// «낮은 HP면 대시 · 대담하면 패링»을 만들기 전에 먼저 셈(2026-11-30 · 항목 정의 3-33 · 시뮬 불변 — 도구만):
//   418e3b4 의 한 고름(막기 + 대시 + choose) 그대로 · 명세 맞춤 판 × CONDS 8 × 시드 1~N. 꼴마다 세계를 만든 뒤 기사 여섯의 bold(대담성) · nimble · gArt 만 바꾼다.
//   «셈에 넣는 순간» = 그 기사가 자기를 노린 예고 강공격에 막기 또는 대시를 시작한 틱(block · evade start 이벤트 — 문턱을 넘은 것만 고름이 생기므로).
//   그 순간 HP 비율 = hp / 종류 최대 hp. 결과: 막기 → 그 강공격의 타격 틱에 막아 냄(held) · 그 틱 뒤 살았나 / 쓰러졌나 · 타격이 안 옴(끊김 · 빗나감)
//                                       대시 → clear / caught · caught 뒤 쓰러졌나.
//   «막기 대신 대시했다면» 어림 = 막기를 고른 그 순간의 자리 · 그 공격자의 범위로 evade.ts 의 셈을 다시 씀: 범위 밖(대시할 까닭 없음) · 대시 거리 ≥ 범위 밖까지 거리(빠져나감) · 모자람.
// 쓰임: node tools/lowHpCount.ts [N=20] [--only=base,j18,j10,j4]
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { Unit, World } from '../src/sim/types.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { BLOCK_RULE, EVADE_RULE } from '../src/game/arenaRules.ts';
import { evadeDist, strikeZone } from '../src/sim/systems/evade.ts';
import { escapeSpot, inZone } from '../src/sim/systems/threat.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { CONDS } from './mentalDist.ts';

const N = Number(process.argv.slice(2).find(a => /^\d+$/.test(a)) ?? 20), ONLY = process.argv.find(a => a.startsWith('--only='))?.slice(7).split(','), base = rulesJson as unknown as Rules;
type Form = { key: string; name: string; judg?: number; bold?: number; nimble?: number; gArt?: number };
const FORMS: Form[] = [
  { key: 'base', name: '418e3b4 그대로(종류 값 — 모두 10 / 10 → 막기)' },
  { key: 'b18', name: '대담성 18', bold: 18 }, { key: 'b10', name: '대담성 10', bold: 10 }, { key: 'b4', name: '대담성 4', bold: 4 },
  { key: 'j18', name: '판단력 18', judg: 18 }, { key: 'j10', name: '판단력 10', judg: 10 }, { key: 'j4', name: '판단력 4', judg: 4 },
  { key: 'n20', name: '참고: 민첩 20 · 방어술 10(모두 대시)', nimble: 20, gArt: 10 },
];
const BANDS = [0.15, 0.3, 0.5];
type Pend = { kind: 'block' | 'evade'; hp: number; hitTick: number };
type Acc = { games: number; all: number; band: number[]; blk: number[][]; dsh: number[][]; hypo: number[][] };
// blk[밴드] = [고름 수, 막아 냄 · 살았음, 막아 냄 · 쓰러짐, 타격 안 옴, 막기를 들었는데 맞음 · 쓰러짐] · dsh[밴드] = [고름 수, clear, caught · 살았음, caught · 쓰러짐] · hypo[밴드] = [막기 순간 수, 범위 밖, 빠져나감, 모자람]
function run(f: Form): Acc {
  const a: Acc = { games: 0, all: 0, band: [0, 0, 0], blk: BANDS.map(() => [0, 0, 0, 0, 0]), dsh: BANDS.map(() => [0, 0, 0, 0]), hypo: BANDS.map(() => [0, 0, 0, 0]) };
  const bands = (hp: number) => BANDS.map((b, i) => (hp < b ? i : -1)).filter(i => i >= 0);
  for (const c of CONDS) for (let seed = 1; seed <= N; seed++) {
    const R = specPlacedRules(base, r => { c.edit(r); r.block = { ...BLOCK_RULE }; r.evade = { ...EVADE_RULE, choose: true }; });
    const w: World = createWorld(R, seed), E = R.evade!, B = R.battle, edge = R.arena?.move.edgeMargin ?? 0.5;
    for (const u of w.units) if (u.disp >= 0) { if (f.bold !== undefined) u.bold = f.bold; if (f.judg !== undefined) u.judg = f.judg; if (f.nimble !== undefined) u.nimble = f.nimble; if (f.gArt !== undefined) u.gArt = f.gArt; }
    const maxHp = (u: Unit) => w.rules.unitTypes[u.type].hp, pend = new Map<number, Pend>();
    while (!w.result) {
      step(w, []);
      for (const e of w.events) {
        if ((e.type === 'block' || e.type === 'evade') && e.phase === 'start') {
          const u = w.units[e.id], hp = u.hp / maxHp(u); a.all++; for (const i of bands(hp)) a.band[i]++;
          if (e.type === 'block') {
            pend.set(u.id, { kind: 'block', hp, hitTick: u.blkUntil });
            for (const i of bands(hp)) {
              a.blk[i][0]++; a.hypo[i][0]++;
              const at = w.units[e.src], z = strikeZone(w, at, u);
              if (!z || !inZone(z, u.x, u.z, E.margin)) { a.hypo[i][1]++; continue; }
              const sp = escapeSpot(z, u.x, u.z, u.team, E.margin, B.halfW - edge, B.halfD - edge);
              if (sp && evadeDist(w, u, E) >= sp.dist) a.hypo[i][2]++; else a.hypo[i][3]++;
            }
          } else { pend.set(u.id, { kind: 'evade', hp, hitTick: u.evdHit }); for (const i of bands(hp)) a.dsh[i][0]++; }
        }
      }
      for (const [id, p] of pend) {
        if (w.tick < p.hitTick) continue;
        const u = w.units[id], dead = u.state === 'dead', bs = bands(p.hp);
        if (p.kind === 'block') {
          const held = w.events.some(e => e.type === 'block' && e.phase === 'held' && e.id === id), hit = w.events.some(e => e.type === 'hit' && e.dst === id);
          const k = held ? (dead ? 2 : 1) : hit && dead ? 4 : 3; for (const i of bs) a.blk[i][k]++;
        } else {
          const clear = w.events.some(e => e.type === 'evade' && e.phase === 'clear' && e.id === id);
          const k = clear ? 1 : dead ? 3 : 2; for (const i of bs) a.dsh[i][k]++;
        }
        pend.delete(id);
      }
    }
    a.games++;
  }
  return a;
}
const g = (x: number, n: number) => (x / n).toFixed(2), pct = (x: number, n: number) => (n ? `${Math.round(100 * x / n)}%` : '—');
console.log(`판 = 조건 ${CONDS.length} × 시드 1~${N}(꼴마다 ${CONDS.length * N}판) · 418e3b4 한 고름(막기 + 대시 + choose) · 기사 여섯 합\n`);
for (const f of FORMS) {
  if (ONLY && !ONLY.includes(f.key)) continue;
  const a = run(f), n = a.games;
  console.log(`## ${f.name}\n고른 순간(막기 + 대시) ${g(a.all, n)}/판 · HP 15% 아래 ${g(a.band[0], n)}/판(${pct(a.band[0], a.all)}) · 30% 아래 ${g(a.band[1], n)}/판(${pct(a.band[1], a.all)}) · 50% 아래 ${g(a.band[2], n)}/판(${pct(a.band[2], a.all)})`);
  console.log(`| HP | 막기 고름/판 | 막아 냄 · 살았음 | 막아 냄 · 쓰러짐 | 타격 안 옴 | 맞고 쓰러짐 | 대시 고름/판 | clear | caught · 살았음 | caught · 쓰러짐 | «막기 대신 대시» 어림: 범위 밖 · 빠져나감 · 모자람 |\n|---|---|---|---|---|---|---|---|---|---|---|`);
  BANDS.forEach((b, i) => { const k = a.blk[i], d = a.dsh[i], h = a.hypo[i];
    console.log(`| < ${b * 100}% | ${g(k[0], n)} (${k[0]}) | ${k[1]} | ${k[2]} | ${k[3]} | ${k[4]} | ${g(d[0], n)} (${d[0]}) | ${d[1]} | ${d[2]} | ${d[3]} | ${h[1]} · ${h[2]} (${pct(h[2], h[2] + h[3])} — 범위 안 가운데) · ${h[3]} |`); });
  console.log('');
}

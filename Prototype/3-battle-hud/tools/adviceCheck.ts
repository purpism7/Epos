// 처방 검증([전투] 다듬기 2차 2026-11-16 — 검수 «처방대로 하면 그 무리에서 승 수가 실제로 오르는가»): 던전 무리마다 기본 세팅 · 공격형 · 방어형으로 싸워
//   진 판이 나오면(시드 여럿) 처방을 고르고(arenaAdvice.adviseBySim — 다른 시드 5판), **처방을 고를 때 쓰지 않은 시드들**에서 그 처방의 승 수를 다시 잰다.
//   쓰임: node tools/adviceCheck.ts [스테이지=1] [--seeds=6] [--hold=12] [--json]
//   표: 무리 × 싸운 방침 — 진 판 수 · 처방(가장 많이 나온 것) · 처방 전/후 승 수(따로 둔 시드 hold 판) · 끝에 처방 종류별 합계와 옛 처방(«뒷줄이 먼저 → 방어형» 등)의 같은 숫자.
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { moveSlot, specPlacedRules } from '../src/game/arenaFormation.ts';
import { runArena } from '../src/game/arenaRules.ts';
import { addFoeTypes, FOES_DATA } from '../src/game/dungeonGen.ts';
import { TACTICS_DATA, initialTactics, type TacticsState } from '../src/game/arenaTactics.ts';
import { adviseBySim, policyCands, scoreRules, type AdviceCand } from '../src/game/arenaAdvice.ts';

const opt = (k: string, d: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const base = rulesJson as unknown as Rules, stage = Number(process.argv.slice(2).find(a => !a.startsWith('--')) ?? 1);
const SEEDS = Array.from({ length: Number(opt('seeds', '6')) }, (_, i) => 11 + i), HOLD = Array.from({ length: Number(opt('hold', '12')) }, (_, i) => 5001 + i * 7);
const LABEL: Record<string, string> = { attack: '공격형', defend: '방어형', flex: '유연형' }, COLS = TACTICS_DATA.columns.map(c => c.key);

/** 무리 틀 + 방침 + 자리 → 규칙(dungeonTune 과 같은 짓기). */
export function rulesOf(t: { foes: [string, string, string, 'front' | 'back', number][] }, policy: string, seed: number, place: (st: TacticsState) => void = () => {}): Rules {
  const R = addFoeTypes(specPlacedRules(base, () => {}, place)), A = R.arena!;
  const foes = t.foes.map(([type, name, disp, r, z], i) => ({ type, name: `${name}${i}`, disp: disp.startsWith('@') ? FOES_DATA.eliteDisps[(seed + i) % FOES_DATA.eliteDisps.length] : disp, row: r, z }));
  for (let i = 0; i < Math.min(FOES_DATA.stageExtra.max, stage - 1); i++) foes.push({ ...FOES_DATA.stageExtra.foe, name: `더${i}`, z: (i % 2 ? 1 : -1) * (4 + i * 0.6) });
  A.teams[1] = foes; A.teamSize = Math.max(3, foes.length); A.tactics!.start = policy;
  return R;
}
/** 화면(arenaApp.finish)과 같은 후보: 다른 방침 둘 + 기사 셋을 한 줄 뒤/앞으로. */
export function candsOf(t: Parameters<typeof rulesOf>[0], policy: string, seed: number): AdviceCand[] {
  const out = policyCands(rulesOf(t, policy, seed), LABEL), names = rulesOf(t, policy, seed).arena!.teams[0].map(k => k.name);
  const st0 = initialTactics(TACTICS_DATA, specPlacedRules(base).arena!.teams[0].map(k => k.type));
  for (const pl of st0.placed) for (const dir of [-1, 1]) {
    const col = COLS[pl.col + dir]; if (!col) continue;
    let ok = false; const r = rulesOf(t, policy, seed, st => { ok = moveSlot(st, pl.slot, col, pl.row); }); if (!ok) continue;
    out.push({ key: `${dir < 0 ? 'back' : 'forward'}:${pl.slot}`, kind: dir < 0 ? 'back' : 'forward', label: names[pl.slot] ?? '', rules: r });
  }
  return out;
}

type Row = { kind: string; key: string; name: string; policy: string; lost: number; advised: number; none: number; top: string; before: number; after: number; n: number };
const rows: Row[] = [], byKind: Record<string, { n: number; before: number; after: number; up: number; down: number }> = {};
for (const [kind, list] of Object.entries(FOES_DATA.templates)) for (const t of list ?? []) {
  if (kind === 'practice') continue;
  for (const policy of ['flex', 'attack', 'defend']) {
    const row: Row = { kind, key: t.key, name: t.name, policy: LABEL[policy], lost: 0, advised: 0, none: 0, top: '', before: 0, after: 0, n: 0 }, seen = new Map<string, number>();
    for (const seed of SEEDS) {
      const R = rulesOf(t, policy, seed);
      if (runArena(R, seed).summary.outcome === 'win') continue;
      row.lost++;
      const { advice } = adviseBySim(R, candsOf(t, policy, seed), seed);
      if (!advice) { row.none++; continue; }
      row.advised++;
      const what = advice.kind === 'policy' ? advice.label : `${advice.label} ${advice.kind === 'back' ? '뒤로' : '앞으로'}`; seen.set(what, (seen.get(what) ?? 0) + 1);
      const cand = candsOf(t, policy, seed).find(c => c.key === advice.key)!;
      const b = scoreRules(R, HOLD).wins, a = scoreRules(cand.rules, HOLD).wins;
      row.before += b; row.after += a; row.n += HOLD.length;
      const k = byKind[advice.kind] ??= { n: 0, before: 0, after: 0, up: 0, down: 0 }; k.n++; k.before += b; k.after += a; if (a > b) k.up++; else if (a < b) k.down++;
    }
    row.top = [...seen].sort((x, y) => y[1] - x[1])[0]?.[0] ?? '';
    rows.push(row);
  }
}
// 옛 처방(1차 — 말로 짐작): 진 판마다 «방어형으로»(뒷줄이 먼저 쓰러졌다고 치고) · «공격형으로»를 그대로 했을 때의 같은 숫자(비교용)
const old: Record<string, { n: number; before: number; after: number }> = { '옛: 방어형으로': { n: 0, before: 0, after: 0 }, '옛: 공격형으로': { n: 0, before: 0, after: 0 } };
for (const [kind, list] of Object.entries(FOES_DATA.templates)) for (const t of list ?? []) {
  if (kind === 'practice') continue;
  for (const seed of SEEDS) {
    const R = rulesOf(t, 'flex', seed); if (runArena(R, seed).summary.outcome === 'win') continue;
    const b = scoreRules(R, HOLD).wins;
    for (const [name, pol] of [['옛: 방어형으로', 'defend'], ['옛: 공격형으로', 'attack']] as const) { const o = old[name]; o.n++; o.before += b; o.after += scoreRules(rulesOf(t, pol, seed), HOLD).wins; }
  }
}
const total = Object.values(byKind).reduce((s, k) => ({ n: s.n + k.n, before: s.before + k.before, after: s.after + k.after, up: s.up + k.up, down: s.down + k.down }), { n: 0, before: 0, after: 0, up: 0, down: 0 });
if (process.argv.includes('--json')) console.log(JSON.stringify({ stage, rows, byKind, total, old, hold: HOLD.length }));
else {
  const H = HOLD.length, pct = (a: number, n: number) => (n ? `${(a / (n * H) * 100).toFixed(0)}%` : '—');
  console.log(`스테이지 ${stage} · 싸운 시드 ${SEEDS.length}판 · 처방을 다시 잰 시드 ${H}판(처방을 고를 때 안 쓴 것)`);
  console.log('| 무리 | 싸운 방침 | 진 판 | 처방 나옴 | «비슷했다» | 가장 많이 나온 처방 | 처방 전 승률 | 처방 후 승률 |\n|---|---|---|---|---|---|---|---|');
  for (const r of rows) if (r.lost) console.log(`| [${r.kind}] ${r.name} | ${r.policy} | ${r.lost} | ${r.advised} | ${r.none} | ${r.top || '—'} | ${r.n ? (r.before / r.n * 100).toFixed(0) + '%' : '—'} | ${r.n ? (r.after / r.n * 100).toFixed(0) + '%' : '—'} |`);
  console.log('\n| 처방 종류 | 나온 수 | 처방 전 승률 | 처방 후 승률 | 오른 판 | 내린 판 |\n|---|---|---|---|---|---|');
  const nm: Record<string, string> = { policy: '방침 바꾸기', back: '한 줄 뒤로', forward: '한 줄 앞으로' };
  for (const [k, v] of Object.entries(byKind)) console.log(`| ${nm[k] ?? k} | ${v.n} | ${pct(v.before, v.n)} | ${pct(v.after, v.n)} | ${v.up} | ${v.down} |`);
  console.log(`| **모두** | ${total.n} | ${pct(total.before, total.n)} | ${pct(total.after, total.n)} | ${total.up} | ${total.down} |`);
  for (const [k, v] of Object.entries(old)) console.log(`| ${k}(기본 세팅으로 진 판마다) | ${v.n} | ${pct(v.before, v.n)} | ${pct(v.after, v.n)} | | |`);
}

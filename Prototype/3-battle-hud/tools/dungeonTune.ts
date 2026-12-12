// 던전 무리 재기(추측판 2단계 2026-11-16): 무리 틀마다 · 스테이지마다 «세팅을 바꾸면 결과가 달라지나»를 화면 없이 잰다.
// 세팅: 기본(유연형 · 기본 칸) · 공격형 · 방어형 · 노르테를 최후열로 · 포치를 노르테 옆(후열)으로 · 라디아를 최전열로. 시드 6판씩 — 승 수 / 아군 남은 체력 평균.
// 쓰임: node tools/dungeonTune.ts [스테이지=1]
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { moveSlot, specPlacedRules } from '../src/game/arenaFormation.ts';
import { runArena } from '../src/game/arenaRules.ts';
import { addFoeTypes, FOES_DATA } from '../src/game/dungeonGen.ts';
import type { TacticsState } from '../src/game/arenaTactics.ts';

const base = rulesJson as unknown as Rules, stage = Number(process.argv[2] ?? 1), SEEDS = [11, 12, 13, 14, 15, 16];
const settings: [string, string, (st: TacticsState) => void][] = [
  ['기본', 'flex', () => {}], ['공격형', 'attack', () => {}], ['방어형', 'defend', () => {}],
  ['노르테 최후열', 'flex', st => { moveSlot(st, 2, 'rearmost', 2); }],
  ['포치 후열(노르테 곁)', 'flex', st => { moveSlot(st, 0, 'rear', 1); }],
  ['라디아 최전열', 'flex', st => { moveSlot(st, 1, 'frontmost', 2); }],
];
for (const [kind, list] of Object.entries(FOES_DATA.templates)) for (const t of list ?? []) {
  const row: string[] = [];
  for (const [label, policy, place] of settings) {
    let wins = 0, hp = 0, sec = 0;
    for (const seed of SEEDS) {
      const R = addFoeTypes(specPlacedRules(base, () => {}, place)), A = R.arena!;
      const foes = t.foes.map(([type, name, disp, r, z], i) => ({ type, name: `${name}${i}`, disp: disp.startsWith('@') ? FOES_DATA.eliteDisps[(seed + i) % FOES_DATA.eliteDisps.length] : disp, row: r, z }));
      for (let i = 0; i < Math.min(FOES_DATA.stageExtra.max, stage - 1); i++) foes.push({ ...FOES_DATA.stageExtra.foe, name: `더${i}`, z: (i % 2 ? 1 : -1) * (4 + i * 0.6) });
      A.teams[1] = foes; A.teamSize = Math.max(3, foes.length); A.tactics!.start = policy;
      const r = runArena(R, seed); if (r.summary.outcome === 'win') wins++;
      const mine = r.knights.filter(k => k.team === 0); hp += mine.reduce((s, k) => s + k.hp / k.hpMax, 0) / mine.length; sec += r.summary.endTick / 60;
    }
    row.push(`${label} ${wins}/${SEEDS.length} 체력 ${(hp / SEEDS.length * 100).toFixed(0)}% ${(sec / SEEDS.length).toFixed(0)}초`);
  }
  console.log(`[${kind}] ${t.name}(스테이지 ${stage})\n   ` + row.join('\n   '));
}

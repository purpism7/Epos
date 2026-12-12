// 골든 결과가 왜 바뀌었나(Round 28 H-05) — 봇 전투 시드 1..N 에서 «지휘관이 언제·누구의 어떤 공격으로 쓰러졌나»와 받은 피해 출처를 변형(variant)별로 표로 적는다.
//   밸런스 수치를 맞추려고 데이터를 바꾸는 도구가 아니다 — 변화의 원인을 설명하기 위한 읽기 전용 측정. 변형은 기본 규칙에서 스위치 하나씩 끈 것.
// 쓰임: node tools/goldenWhy.ts 6
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { createWorld } from '../src/sim/world.ts';
import { Recorder } from '../src/sim/replay.ts';
import { botCommands } from '../src/sim/bot.ts';
import { ticksToSec } from '../src/sim/time.ts';

const N = Number(process.argv[2] ?? 6);
const CAUSE: Record<string, string> = { basic: '일반공격', heavy: '강공격', smash: '스매싱', charge: '돌파', focus: '강타', arrow: '화살', fireball: '파이어볼', dagger: '단검', magicPulse: '마력 방출' };
const variants: [string, (r: Rules) => void][] = [
  ['기본(Round 28 전부 켬)', () => {}],
  ['보조 공격 끔(= Round 27)', r => { r.combat.secondary!.enabled = false; }],
  ['보조 공격·후퇴 끔', r => { r.combat.secondary!.enabled = false; r.combat.kite!.enabled = false; }],
  ['사거리 7·캐스팅 0.8·비행 0.6(= Round 26 소서리스)', r => { for (const k of ['sorceress', 'enemySorceress'] as const) { const c = r.unitTypes[k].caster!; c.range = 7; r.unitTypes[k].range = 7; c.castSec = 0.8; c.flightSec = 0.6; } }],
  ['적 소서리스 없음', r => { r.squads[8].leaders = 0; }],
];
for (const [label, mut] of variants) {
  const r = JSON.parse(JSON.stringify(rulesJson)) as Rules; mut(r); const rows: string[] = []; const tally: Record<string, number> = {};
  for (let seed = 1; seed <= N; seed++) {
    const w = createWorld(r, seed), rec = new Recorder(r, seed), C = w.units[w.commanderId]; const dmgBy: Record<string, number> = {}; let death: string | null = null;
    while (!w.result) { rec.step(w, botCommands(w)); for (const e of w.events) { if (e.type === 'hit' && e.dst === C.id) { const k = w.units[e.src].type; dmgBy[k] = (dmgBy[k] ?? 0) + e.dmg; } if (e.type === 'death' && e.id === C.id) death = `${ticksToSec(e.t).toFixed(0)}초 ${w.units[e.by]?.type ?? '?'}(${CAUSE[e.cause ?? ''] ?? e.cause ?? '?'})`; } }
    tally[w.result!.outcome] = (tally[w.result!.outcome] ?? 0) + 1;
    const top = Object.entries(dmgBy).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(' · ');
    rows.push(`| ${seed} | ${w.result!.outcome} | ${death ?? '—'} | ${top} |`);
  }
  console.log(`\n### ${label} — 승 ${tally.win ?? 0} · 패 ${tally.lose ?? 0} · 시간 초과 ${tally.timeout ?? 0}\n| 시드 | 결과 | 지휘관 사망(시각 · 마지막 타격) | 지휘관이 받은 피해 상위 3 |\n|---|---|---|---|\n${rows.join('\n')}`);
}

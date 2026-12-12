// 소서리스 착탄 고르기 비교(Round 26 L-01) — 봇 전투 시드 1..N 을 세 방식(nearest / cluster / nearestCluster)으로 돌려 표로.
//   지표: 파이어볼 수 · 평균 타격 수 · 명중률(1명 이상) · 기준 적(가장 가까운 적) 실제 적중 비율 · 발사 때 예상 대비 실제(이동 회피) · 고르기 처리 시간(µs/회) · 아군 소서리스 생존 시간 · 참여도(분당 발사).
//   실제 게임 = nearestCluster(제제 확정). nearest/cluster 는 비교 전용. 데이터를 손대지 않고 결과만 적는다.
// 쓰임: node tools/fireball.ts 6
import { performance } from 'node:perf_hooks';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { Recorder } from '../src/sim/replay.ts';
import { botCommands } from '../src/sim/bot.ts';
import { Grid } from '../src/sim/grid.ts';
import { pickImpact, type ImpactMode } from '../src/sim/systems/caster.ts';
import { ticksToSec } from '../src/sim/time.ts';

const N = Number(process.argv[2] ?? 6);
const base = rulesJson as unknown as Rules;
const modes: ImpactMode[] = ['nearest', 'cluster', 'nearestCluster'];
const rows: string[] = [];
for (const mode of modes) {
  let casts = 0, hitsSum = 0, hitAny = 0, anchorHit = 0, expectedSum = 0, surviveSum = 0, battleSum = 0, allyCasts = 0;
  for (let seed = 1; seed <= N; seed++) {
    const r = JSON.parse(JSON.stringify(base)) as Rules; r.unitTypes.sorceress.caster!.targetMode = mode; r.unitTypes.enemySorceress.caster!.targetMode = mode;
    const w = createWorld(r, seed), rec = new Recorder(r, seed);
    const pend = new Map<number, { anchor: number; expected: number; src: number }>();
    const sorc = w.units.find(u => u.type === 'sorceress')!; let died = -1;
    while (!w.result) {
      rec.step(w, botCommands(w));
      const landHits = new Map<number, Set<number>>();   // 이 틱 hit 이벤트: src → dst 집합(착탄 틱에 기준 적이 맞았나)
      for (const e of w.events) if (e.type === 'hit') { let s = landHits.get(e.src); if (!s) { s = new Set(); landHits.set(e.src, s); } s.add(e.dst); }
      for (const e of w.events) {
        if (e.type === 'fireball') { pend.set(e.id, { anchor: e.anchor, expected: e.expected, src: e.src }); casts++; expectedSum += e.expected; if (e.src === sorc.id) allyCasts++; }
        else if (e.type === 'fireballLand') { const p = pend.get(e.id); pend.delete(e.id); hitsSum += e.hits; if (e.hits > 0) hitAny++; if (p && landHits.get(p.src)?.has(p.anchor)) anchorHit++; }
        else if (e.type === 'death' && e.id === sorc.id) died = w.tick;
      }
    }
    surviveSum += died >= 0 ? died : w.tick; battleSum += w.tick;
  }
  // 고르기 처리 시간: 시드 1 전투 10초 지점 세계에서 아군 소서리스 자리로 2000번
  const r = JSON.parse(JSON.stringify(base)) as Rules; const w = createWorld(r, 1); for (let i = 0; i < 600; i++) step(w, botCommands(w));
  const grid = new Grid(r.battle.halfW, r.battle.halfD, 2, w.units.length); grid.build(w.units); const sorc = w.units.find(u => u.type === 'sorceress')!; const C = r.unitTypes.sorceress.caster!;
  const t0 = performance.now(); for (let i = 0; i < 2000; i++) pickImpact(w, { ...sorc, x: 0 + (i % 7) * 0.5, z: (i % 5) * 0.4 - 1 }, grid, C.radius, C.range, mode); const us = (performance.now() - t0) / 2000 * 1000;
  rows.push(`| ${mode}${mode === 'nearestCluster' ? '(확정안)' : ''} | ${casts} | ${(hitsSum / Math.max(1, casts)).toFixed(2)} | ${(hitAny / Math.max(1, casts) * 100).toFixed(0)}% | ${(anchorHit / Math.max(1, casts) * 100).toFixed(0)}% | ${(expectedSum / Math.max(1, casts)).toFixed(2)} | ${us.toFixed(1)}µs | ${ticksToSec(surviveSum / N).toFixed(0)}초/${ticksToSec(battleSum / N).toFixed(0)}초 | ${(allyCasts / N / Math.max(0.01, ticksToSec(battleSum / N) / 60)).toFixed(1)}/분 |`);
}
console.log(`| 방식 | 파이어볼 수(${N}판) | 평균 타격 | 명중률(≥1) | 기준 적 적중 | 발사 때 예상 | 고르기 시간 | 아군 소서리스 생존/전투 | 아군 발사 |\n|---|---|---|---|---|---|---|---|---|\n${rows.join('\n')}`);

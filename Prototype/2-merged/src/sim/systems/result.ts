// 승패 — 지휘관 쓰러짐 = 패배(같은 틱이면 패배가 우선) · «필수 격파 목표» 전멸 + 적 생존 비율 ≤ winEnemyRatio = 승리 · 시간 끝 = 시간 초과.
// 필수 격파 목표(Round 27 H): rules.mission.required[종류] = 1 인 종류 — 없으면(옛 리플레이) heroic 전부(옛 규칙). 적 소서리스는 기본 전장에선 일반 기사(살아 있어도 승리 가능), «적 소서리스 격파 임무» 미리 설정에서만 필수.
import type { World } from '../types.ts';
import { collapsedTeam, strengthRule, teamStrength, DEFAULT_WEIGHTS } from '../strength.ts';
import { checkArenaResult } from '../arena.ts';

export function checkResult(w: World): void {
  if (w.result) return;
  // 아레나(v0): 기사 전멸·시간 끝 판정(남은 체력 비율) — 지휘관 «빈 자리»는 세지 않는다(sim/arena.ts)
  if (w.rules.arena?.enabled) { checkArenaResult(w); return; }
  const M = w.rules.mission; let ally = 0, enemy = 0, enemyHeroes = 0;
  for (const u of w.units) { if (u.state === 'dead') continue; if (u.team === 0) ally++; else { enemy++; if (M ? (M.required[u.type] ?? 0) > 0 : w.rules.unitTypes[u.type].heroic) enemyHeroes++; } }   // enemyHeroes = 살아 있는 «필수 격파 목표» 수
  const cmdrDead = w.units[w.commanderId].state === 'dead';
  const won = enemy === 0 || (enemyHeroes === 0 && enemy <= w.startCounts[1] * w.rules.battle.winEnemyRatio);
  let outcome: 'win' | 'lose' | 'timeout' | null = cmdrDead ? 'lose' : won ? 'win' : w.tick >= w.ticks.battle ? 'timeout' : null;
  let rout: 0 | 1 | undefined;
  if (!outcome) {   // 군세 0 붕괴(Round 21 D — collapse 켰을 때만, 기본 전장은 꺼짐): 보존율 ≤ 임계값인 진영이 즉시 패배 · 잔존 병력은 패주(연출은 화면)
    const c = collapsedTeam(w); if (c === 0 || c === 1) { const S = strengthRule(w)!, ts = teamStrength(w, c, S.model === 'weighted' ? S.weights : DEFAULT_WEIGHTS); rout = c; outcome = c === 1 ? 'win' : 'lose'; w.events.push({ t: w.tick, type: 'rout', team: c, keep: ts.keep, alive: c === 0 ? ally : enemy }); }
  }
  if (!outcome) return;
  w.result = rout === undefined ? { outcome, tick: w.tick, allyAlive: ally, enemyAlive: enemy } : { outcome, tick: w.tick, allyAlive: ally, enemyAlive: enemy, rout };
  w.events.push({ t: w.tick, type: 'end', result: w.result });
}

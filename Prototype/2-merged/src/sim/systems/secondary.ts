// 원거리 병종의 근접 보조 공격(Round 28, 제제 확정): 소서리스 = 순간 마력 방출(magicPulse) · 궁수 = 단검 찌르기(dagger). 아군·적 같은 규칙.
//   «로켓포병의 권총»: 적이 너무 가까우면(후퇴 감지 거리 kite.startDist 안) 주력 공격(파이어볼·활) 대신 — 후퇴할 수 있으면 **후퇴하면서** 한 번, 후퇴할 자리가 없으면(kiteStuck) **제자리에서** 재사용 간격(cooldownSec)마다 한 번.
//   한 번의 후퇴에서 최대 한 번(secUsed) · 빗나가도 그 후퇴 중 다시 안 함 · 대상은 사거리(중심 거리 ≤ range) 안 가장 가까운 적 한 명으로 고정 · 타격 틱에 다시 검사(생존·적대·거리·행동 가능·회피) → 벗어났으면 빗나감(다른 적에게 옮기지 않음).
//   체간 0·밀침 0·경직 없음·Order 없음(첫 시험값) · 주력 공격을 끊지 않는다(캐스팅 중·장전 중엔 시작 안 함) · 재사용 시계는 주력(atkCd)과 분리.
//   순수·결정론. 규칙: combat.secondary.enabled(없음 = 없음 → 옛 리플레이 그대로) + unitTypes.*.secondary.
import type { Unit, World } from '../types.ts';
import type { Grid } from '../grid.ts';
import { secToTicks } from '../time.ts';
import { applyHit } from './combat.ts';
import { dist2 } from './targeting.ts';

/** 둘레 dist 안 가장 가까운 살아 있는 적(중심 거리, 동점 id). 없으면 −1. */
export function nearestEnemy(w: World, u: Unit, grid: Grid, dist: number): number {
  let best = -1, bd = dist * dist;
  grid.query(u.x, u.z, dist, id => { const o = w.units[id]; if (o.team === u.team || o.state === 'dead') return; const d = dist2(u.x, u.z, o.x, o.z); if (d < bd || (d === bd && id < best)) { bd = d; best = id; } });
  return best;
}

/** 이 유닛이 지금 «주력 공격 대신 보조 공격을 골라야 하는» 상황인가 — 적이 후퇴 감지 거리 안. combat/caster 가 주력 공격 시작 전에 묻는다. */
export function threatClose(w: World, u: Unit, grid: Grid): boolean {
  const K = w.rules.combat.kite, G = w.rules.combat.secondary; if (!K?.enabled || !G?.enabled || !w.rules.unitTypes[u.type].secondary) return false;
  return nearestEnemy(w, u, grid, K.startDist) >= 0;
}

/** 보조 공격 한 틱(combat 이 secondary 가 있는 유닛마다 부른다). */
export function tickSecondary(w: World, u: Unit, grid: Grid): void {
  const ut = w.rules.unitTypes[u.type], S = ut.secondary, G = w.rules.combat.secondary, K = w.rules.combat.kite;
  if (!S || !G?.enabled) return;
  if (u.secCd > 0) u.secCd--;
  if (u.state === 'dead') { u.secWind = 0; u.secTarget = -1; return; }
  if (u.secWind > 0) {   // 준비 중 → 타격 틱
    u.secWind--; if (u.secWind > 0) return;
    const t = u.secTarget >= 0 ? w.units[u.secTarget] : null; u.secTarget = -1;
    const able = u.groggy === 0 && u.stun === 0 && u.airborne === 0;
    const ok = !!t && able && t.state !== 'dead' && t.team !== u.team && t.dodge === 0 && dist2(u.x, u.z, t.x, t.z) <= S.range * S.range;   // 실제 거리 재검사(중심 거리) — 선택 거리(후퇴 감지)와 별개
    if (ok) applyHit(w, u, t!, S.dmg, S.postureDmg, S.knockback, 'secondary', 0, 0, false, S.kind);   // kind secondary: 병사끼리 0.55 배율을 안 탄다(데이터 값 2·3 그대로)
    w.events.push({ t: w.tick, type: 'secHit', id: u.id, target: t ? t.id : -1, kind: S.kind, hit: ok, dmg: ok ? S.dmg : 0 });
    return;
  }
  if (u.secCd > 0 || u.groggy > 0 || u.stun > 0 || u.airborne > 0 || u.dodge > 0) return;
  if (ut.caster && u.cast > 0) return;            // 진행 중인 주력 공격은 끊지 않는다
  if (ut.projectile && u.atkWind > 0) return;
  if (!K?.enabled || nearestEnemy(w, u, grid, K.startDist) < 0) return;   // 근접 위협이 있을 때만
  const kiting = u.kite > 0;
  if (kiting && u.secUsed) return;                 // 한 번의 후퇴에 최대 한 번
  if (!kiting && !u.kiteStuck) return;             // 후퇴할 수 있으면 후퇴가 먼저(후퇴가 시작되면 그때) · 제자리 공격은 갇혔을 때만
  const tid = nearestEnemy(w, u, grid, S.range); if (tid < 0) return;   // 보조 사거리 안에 적이 없으면 시도 없음(1.15 에 있는 적을 1.0 단검으로 치지 않는다)
  const t = w.units[tid];
  u.secWind = secToTicks(S.windupSec, 1); u.secTarget = tid; u.secCd = secToTicks(S.cooldownSec, 1); if (kiting) u.secUsed = 1;
  u.aimX = t.x; u.aimZ = t.z;
  w.events.push({ t: w.tick, type: 'secStart', id: u.id, target: tid, kind: S.kind, kiting });
}

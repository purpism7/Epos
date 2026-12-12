// 틱마다 줄어드는 시계들(공격 대기·그로기·회피·효과·전법 쿨타임) + 체간 회복.
import type { World } from '../types.ts';
import { DT } from '../time.ts';

export function tickTimers(w: World): void {
  for (const s of w.slots) if (s.cd > 0) s.cd--;
  const p = w.rules.posture;
  for (const u of w.units) {
    if (u.state === 'dead') continue;
    if (u.atkCd > 0) u.atkCd--;
    if (u.dodge > 0) u.dodge--;
    if (u.dodgeCd > 0) u.dodgeCd--;
    if (u.retarget > 0) u.retarget--;
    if (u.stun > 0) u.stun--;
    if (u.dashCd > 0) u.dashCd--;
    if (u.ultCd > 0) u.ultCd--;
    if (u.airborne > 0) { u.airborne--; if (u.airborne === 0) w.events.push({ t: w.tick, type: 'land', id: u.id }); }
    u.postureIdle++;
    if (u.groggy > 0) { u.groggy--; if (u.groggy === 0) { u.posture = w.rules.unitTypes[u.type].posture; u.state = 'idle'; } }
    else if (u.postureIdle > w.ticks.postureRegenDelay) u.posture = Math.min(w.rules.unitTypes[u.type].posture, u.posture + p.regenPerSec * DT);
    if (u.shieldUntil >= 0 && w.tick >= u.shieldUntil) { u.shield = 0; u.shieldUntil = -1; w.events.push({ t: w.tick, type: 'shieldEnd', id: u.id, reason: 'expired' }); }   // 보호막 만료(Round 6 베리어)
    for (const b of u.buffs) { b.ticks--; if (b.delay > 0) b.delay--; }
    if (u.buffs.length) u.buffs = u.buffs.filter(b => b.ticks > 0);
  }
}

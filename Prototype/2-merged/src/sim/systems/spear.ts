// 일반 창병 자동 돌격(Round 11, 제제 지시 2026-10-20). 규칙 = unitTypes.*.charge (키 없음 = 돌격 없음 — 옛 전투·리플레이 불변).
// ① 장전: «실제로» 달린 거리를 더한다 — 넉백으로 밀린 틱·걷기 속도의 minMoveFrac 미만인 잔떨림·표적(없으면 적 진영) 반대쪽 이동은 안 셈. dist 를 채우면 장전(chg=1).
//    holdSec 넘게 멈춰 있으면 달린 거리·장전이 사라진다(제자리에서 쌓이지 않음).
// ② 소모·잠금: 타격(combat.strike)에서 장전을 쓰고 잠근다(chgLock=1). 잠금은 «완전히 떨어졌을 때»만 풀린다 — disengageDist 안에 적이 없는 상태가 disengageSec 이어져야(시간 쿨타임 아님 — 제제 결정).
//    풀린 뒤 다시 dist 만큼 달려야 다음 돌격.
import type { Unit, World } from '../types.ts';
import type { Grid } from '../grid.ts';
import { DT, secToTicks } from '../time.ts';

/** moveUnits 가 자리·넉백 감쇠를 끝낸 뒤 틱마다 부른다(px·pz = 이 틱 시작 자리). grid 는 이 틱 이동 전 자리 기준(이탈 판정엔 충분). */
export function tickSpear(w: World, u: Unit, grid: Grid): void {
  const ut = w.rules.unitTypes[u.type], CH = ut.charge; if (!CH || u.state === 'dead') return;
  if (u.chgLock) {
    let near = false;
    grid.query(u.x, u.z, CH.disengageDist + 0.5, id => { if (near) return; const o = w.units[id]; if (o.team === u.team || o.state === 'dead') return; const dx = o.x - u.x, dz = o.z - u.z; if (dx * dx + dz * dz <= CH.disengageDist * CH.disengageDist) near = true; });
    if (near) { u.disT = 0; return; }
    u.disT++; if (u.disT >= secToTicks(CH.disengageSec, 1)) { u.chgLock = 0; u.disT = 0; }
    return;
  }
  const dx = u.x - u.px, dz = u.z - u.pz, d2 = dx * dx + dz * dz;
  const M = w.rules.combat.move, minMove = ut.speed * (M ? M.walkMul : 1) * DT * CH.minMoveFrac;
  const t = u.target >= 0 ? w.units[u.target] : null, live = !!t && t.state !== 'dead';
  const tx = live ? t!.x - u.x : (u.team === 0 ? 1 : -1), tz = live ? t!.z - u.z : 0;
  if (u.kx !== 0 || u.kz !== 0) return;   // 밀려나는 중: 세지도 지우지도 않음
  const fwd = dx * tx + dz * tz;
  if (d2 >= minMove * minMove && fwd > 0) { u.runDist += Math.sqrt(d2); if (u.chg === 0 && u.runDist >= CH.dist) u.chg = 1; }   // 앞으로 실제 달림
  else if ((d2 >= minMove * minMove && fwd < 0) || (u.still >= secToTicks(CH.holdSec, 1) && (u.runDist || u.chg))) { u.runDist = 0; u.chg = 0; }   // 뒤로 실제 이동(앞뒤 잔떨림) 또는 holdSec 넘게 멈춤 → 처음부터
}

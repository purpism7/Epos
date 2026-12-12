// 대본 플레이어(봇) — 시험·성능 측정에서 «사람 대신» 명령을 낸다. 세계 상태와 틱만 보고 정하므로 결정론적.
// 실제 플레이와 같은 경로(명령)를 쓴다: 이동 · 방어 · 회피 · Q 전법 모드 · 전법 3슬롯 · 부관 전용기.
import type { World } from './types.ts';
import type { Command } from './commands.ts';
import { canDeputy, deputyUlt, skillEffect, areaAllies } from './systems/tactics.ts';
import { dashEnd } from './systems/dash.ts';
import { resolveSquads, squadRule } from './squads.ts';

export function botCommands(w: World): Command[] {
  const out: Command[] = [];
  const c = w.units[w.commanderId]; if (c.state === 'dead' || w.result) return out;
  // 명령 모드 정지 중: 그 모드에서 쓸 수 있는 것 하나 확정(없으면 나감)
  if (w.tactic.phase === 'aiming') {
    const foe = enemyCentroidNear(w, c.x, c.z);
    if (w.tactic.mode === 'deputy') {
      const d = firstUlt(w);   // 쓸 수 있는 첫 부관의 필살기(부관마다 하나 — 제제 2026-10-12)
      if (d >= 0) {   // 최대 명령 거리(Round 24) 안으로: 부관에서 적 무리 쪽으로 commandRange − 0.5 까지만(봇의 선택 — 게임 규칙 아님)
        const u = w.units[w.deputyIds[d]], sk = w.rules.deputy.skills[deputyUlt(w, d)], lim = sk.commandRange !== undefined ? sk.commandRange - 0.5 : Infinity;
        const eff = skillEffect(sk), aim = eff === 'areaDamage' || eff === 'pathStrike' ? foe : allyCentroidNear(w, c.x, c.z);   // 관통 돌진(Round 13)도 적 무리 쪽으로(봇의 선택)   // 회복·보호(Round 6)는 지휘관 둘레 아군 한가운데로(봇의 선택 — 게임 규칙 아님), 피해는 적 무리로
        let tx = aim[0], tz = aim[1]; const dx = tx - u.x, dz = tz - u.z, dl = Math.sqrt(dx * dx + dz * dz); if (dl > lim) { tx = u.x + dx / dl * lim; tz = u.z + dz / dl * lim; }
        if (eff === 'areaShield' && areaAllies(w, q(tx), q(tz), sk.radius, u.team).length === 0) { out.push({ type: 'tacticMode', on: false }); return out; }
        if (eff === 'pathStrike' && !dashEnd(w, u, sk, q(tx), q(tz))) { out.push({ type: 'tacticMode', on: false }); return out; }   // 관통 돌진(Round 13): 종점이 너무 가까우면 접수되지 않으므로 그냥 나간다(정지 고착 방지)   // 베리어는 유효 아군 0 이면 접수되지 않으므로(정지에서 못 나오는 봇 버그 방지) 그냥 나간다
        out.push({ type: 'deputy', skill: deputyUlt(w, d), d, x: q(tx), z: q(tz) });
      } else out.push({ type: 'tacticMode', on: false });
      return out;
    }
    // 슬롯을 돌아가며 쓴다(첫 빈 슬롯만 쓰면 새로 넣은 전법이 골든·성능 측정에 안 나온다 — AI 수정성 시험 T6 지적)
    // 시작 슬롯 = Q 주기(180틱) 번호 — 틱 번호로 돌리면 Q 를 누르는 틱이 늘 같은 나머지가 되어 한 슬롯만 쓴다(감속 제거 뒤 실측: 돌파만 → 10전 10승)
    const n = w.slots.length, start = Math.floor(w.tick / 180) % n;
    let slot = -1; for (let k = 0; k < n; k++) { const i = (start + k) % n; if (w.slots[i].cd === 0) { slot = i; break; } }
    const S = squadRule(w); if (slot >= 0 && S && resolveSquads(w, undefined, S.radius).picked.length === 0) slot = -1;   // 분대 규칙(Round 17): 직접 지휘 가능한 분대가 없으면 전법이 거부되므로 그냥 나간다(정지 고착 방지 — 봇의 선택)
    out.push(slot >= 0 ? { type: 'tactic', slot, x: q(foe[0]), z: q(foe[1]) } : { type: 'tacticMode', on: false });
    return out;
  }
  if (w.tactic.phase === 'slowing') return out;
  // 이동: 아군 앞줄 근처(적과 아군 사이)를 따라간다 — 위/아래 줄을 7초마다 바꿔 오간다
  const lane = Math.floor(w.tick / 420) % 2 === 0 ? 1 : -1;
  const front = allyFront(w, lane);
  const dx = front[0] - 1.0 - c.x, dz = front[1] - c.z, d = Math.sqrt(dx * dx + dz * dz);
  const mx = d > 0.6 ? q(dx / d) : 0, mz = d > 0.6 ? q(dz / d) : 0;
  if (mx !== w.moveIntent.x || mz !== w.moveIntent.z) out.push({ type: 'move', x: mx, z: mz });
  // 방어: 체력 35% 아래면 잠깐(검증 대상 기능을 실제로 지나가게)
  const low = c.hp < w.rules.unitTypes[c.type].hp * 0.35;
  if (w.rules.defense.enabled && low !== w.guardHeld) out.push({ type: 'guard', on: low, hold: true });   // 봇은 홀드 방어만 — 패링은 사람 전용(제제 지시 2026-10-13)
  // 회피: 5초마다 한 번 뒤로
  if (w.rules.dodge.enabled && w.tick % 300 === 150 && c.dodgeCd === 0) out.push({ type: 'dodge', x: -1, z: 0 });
  // 전법 모드: 쓸 것이 있으면 3초마다 Q
  // 3초마다: 부관 기술을 쓸 수 있으면 R(부관 명령 모드), 아니면 쓸 전법이 있을 때 Q(전법 모드)
  if (w.tick % 180 === 90 && w.tick > 240) {
    if (firstUlt(w) >= 0) out.push({ type: 'tacticMode', on: true, mode: 'deputy' });
    else if (w.slots.some(s => s.cd === 0)) out.push({ type: 'tacticMode', on: true });
  }
  return out;
}

const q = (v: number) => Math.round(v * 100) / 100;

function enemyCentroidNear(w: World, x: number, z: number): [number, number] {
  let sx = 0, sz = 0, n = 0;
  for (const u of w.units) { if (u.team !== 1 || u.state === 'dead') continue; const dx = u.x - x, dz = u.z - z; if (dx * dx + dz * dz > 64) continue; sx += u.x; sz += u.z; n++; }
  if (n === 0) for (const u of w.units) { if (u.team !== 1 || u.state === 'dead') continue; sx += u.x; sz += u.z; n++; }
  return n ? [sx / n, sz / n] : [x + 3, z];
}

/** 지휘관 둘레 8 안 살아 있는 아군(지휘관 제외) 한가운데 — 없으면 지휘관 자리(회복 조준용, Round 6). */
function allyCentroidNear(w: World, x: number, z: number): [number, number] {
  let sx = 0, sz = 0, n = 0;
  for (const u of w.units) { if (u.team !== 0 || u.state === 'dead' || u.id === w.commanderId) continue; const dx = u.x - x, dz = u.z - z; if (dx * dx + dz * dz > 64) continue; sx += u.x; sz += u.z; n++; }
  return n ? [sx / n, sz / n] : [x, z];
}

function allyFront(w: World, lane: number): [number, number] {
  let best = -Infinity, bz = lane * w.rules.battle.laneZ;
  for (const u of w.units) { if (u.team !== 0 || u.role !== 'soldier' || u.state === 'dead') continue; if (Math.sign(u.z) !== lane) continue; if (u.x > best) { best = u.x; bz = u.z; } }
  return [best === -Infinity ? -6 : best, bz];
}

/** 필살기를 지금 쓸 수 있는 첫 부관 번호(없으면 −1). */
function firstUlt(w: World): number { const n = w.deputyIds.length, start = n ? Math.floor(w.tick / 180) % n : 0; for (let k = 0; k < n; k++) { const d = (start + k) % n; const i = deputyUlt(w, d); if (i >= 0 && canDeputy(w, i, d)) return d; } return -1; }   // 시작 부관 = R 주기 번호(Round 13: 부관 3 — 한 부관만 쓰지 않게, 전법 슬롯과 같은 방식)

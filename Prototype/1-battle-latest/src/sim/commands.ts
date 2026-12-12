// 플레이어 명령 — 시뮬이 바깥에서 받는 «유일한» 입력. 입력 층이 틱 번호를 붙여 넣고, 같은 것을 리플레이 기록에 남긴다.
// 명령은 받은 그 틱에 바로 적용된다(step 맨 앞). 전법 모드 정지 중에도 명령은 적용되고, 확정·취소 명령이 정지를 푼다.
import type { World } from './types.ts';
import { castTactic, startDeputyCast, canDeputy } from './systems/tactics.ts';
import { issueFocus } from './systems/focus.ts';
import { issueSoldierMove, issueDeputyOrder } from './systems/orders.ts';
import { setTeamTactic } from './systems/disposition.ts';
import { pilotPress, pilotSwap } from './systems/pilot.ts';

export type Command =
  | { type: 'move'; x: number; z: number }                    // 지휘관 이동 의도(−1..1)
  | { type: 'guard'; on: boolean; hold?: boolean }            // 방어(검증 대상 — rules.defense.enabled). hold = 홀드만(봇) — 패링 입력으로 안 센다
  | { type: 'dodge'; x: number; z: number }                   // 회피(검증 대상 — rules.dodge.enabled)
  | { type: 'tacticMode'; on: boolean; mode?: 'tactic' | 'deputy' }   // Q: 전법 모드 · R: 부관 명령 모드 들어가기/나가기(모드가 다르면 바꾸기). mode 없으면 전법
  | { type: 'tactic'; slot: number; x: number; z: number; squads?: string }    // 전법 확정(조준점) — 전법 모드 정지 중에만. squads(Round 17) = 수동 선택 분대 «0,2,13»(없음 = 자동 — 직접 지휘 가능 분대 전부 · 분대 규칙 없으면 옛 병사 개별 반경)
  | { type: 'deputy'; skill: number; x: number; z: number; d?: number }   // 부관 필살기(예: 스매싱) 확정 — 부관 모드 정지 중에만, Order 소모. d = 부관 번호(없으면 0 = 옛 기록)
  | { type: 'soldierMove'; x: number; z: number; squads?: string }             // Q 병사 명령 «이동»: 지휘 반경 안 병사(분대 규칙이면 직접 지휘 가능한 분대 전체)를 목적지로(무료) — 병사 명령 모드 정지 중에만. squads = 수동 선택 분대(없음 = 자동)
  | { type: 'focus'; target: number }                         // 집중 공격(연구판 실험): 그로기 적 기사(target)에게 가장 가까운 아군 부관을 보낸다 — 전투 중(정지 아님)에만
  // lead(Round 17 C) = 분대(target) 통솔권 위임 · stance 0 공격 · 1 방어(없으면 0)
  // R 부관 파견(무료): 땅=이동·대기 · 적=공격(target=유닛) · 아군=호위(target=부대) · 복귀
  | { type: 'deputyOrder'; d: number; kind: 'move' | 'attack' | 'escort' | 'return' | 'lead'; x: number; z: number; target: number; stance?: number }
  /** 아레나(v0) 팀 전술 전환(볼트 D-전술시스템 공격형 attack · 방어형 defend · 유연형 flex — 키는 rules.arena.tactics.defs): 팀 0 만 · 쿨(cooldownSec) 안 두 번째는 거절 · 지금과 같은 전술도 거절 */
  | { type: 'teamTactic'; tactic: string }
  /** 조작 기사(추측판 2026-11-16 — rules.arena.pilot 스위치가 켜졌을 때만 먹는다): 이동 의도(−1..1 · 0 = 손을 뗌 → 성향대로) · 대시(이동 의도 방향, 없으면 보는 쪽) · 방어(잠깐 피해 줄임). 기본 공격·스킬은 자동 */
  | { type: 'pilotMove'; x: number; z: number }
  | { type: 'pilotDash' }
  | { type: 'pilotGuard' }
  /** 조작 다듬기(2026-11-16 — 각 스위치 뒤): 액티브를 손으로(skillByHand) · 전투 중 기사 바꾸기(swap — slot = 아군 기사 차례) */
  | { type: 'pilotSkill' }
  | { type: 'pilotSwap'; slot: number };

export type StampedCommand = { tick: number; cmd: Command };

/** 명령 숫자의 −0 을 +0 으로 바꾼 사본. 리플레이 파일(JSON)은 −0 을 0 으로 저장하므로, 그대로 두면 다시 돌릴 때
 *  같은 전투인데 이벤트 해시(비트 비교)가 어긋난다(2026-10-11 실측: 조준점 z=−0 인 돌파 이벤트). step 이 받자마자 부른다. */
export function canonicalCommand(c: Command): Command {
  const o = { ...c } as Record<string, unknown>;
  for (const k of Object.keys(o)) if (o[k] === 0) o[k] = 0;   // −0 === 0 이 참 → +0 리터럴로 덮어쓴다
  return o as Command;
}

/** 명령 하나 적용. 무효면 false(기록하지 않는다 — 리플레이 로그엔 «먹힌» 명령만 남는다). */
export function applyCommand(w: World, c: Command): boolean {
  const cmdr = w.units[w.commanderId];
  if ('x' in c && (!Number.isFinite(c.x) || !Number.isFinite(c.z))) return false;   // NaN·무한대 좌표는 무효(JSON 기록이 null 로 바뀌어 리플레이가 달라짐 — 적대검증)
  // 아레나(v0 — 캐릭터 조작 보류): 전투 중 입력은 팀 전술 전환뿐 — 다른 명령은 먹지 않는다(기록에도 안 남음)
  if (w.rules.arena?.enabled && c.type !== 'teamTactic' && !(w.pilot && (c.type === 'pilotMove' || c.type === 'pilotDash' || c.type === 'pilotGuard' || c.type === 'pilotSkill' || c.type === 'pilotSwap'))) return false;
  switch (c.type) {
    case 'teamTactic': return typeof c.tactic === 'string' && setTeamTactic(w, 0, c.tactic);
    case 'pilotMove': {
      const P = w.pilot; if (!P || w.result) return false;
      const len = Math.sqrt(c.x * c.x + c.z * c.z), k = len > 1 ? 1 / len : 1, x = c.x * k, z = c.z * k;
      if (x === P.x && z === P.z) return false; P.x = x; P.z = z; return true;
    }
    case 'pilotDash': return pilotPress(w, 'dash');
    case 'pilotGuard': return pilotPress(w, 'guard');
    case 'pilotSkill': return pilotPress(w, 'skill');
    case 'pilotSwap': return pilotSwap(w, c.slot);
    case 'move': w.moveIntent = { x: c.x, z: c.z }; return true;
    case 'guard': {
      if (!w.rules.defense.enabled) return false; w.guardHeld = c.on;
      // 패링 입력 틱(제제 지시 2026-10-13 6절): 사람이 새로 눌렀고(hold 아님) · 명령 모드 정지 중이 아니고 · 이 틱에 재개된 것도 아닐 때만. 떼면 −1.
      const resumed = w.events.some(e => e.type === 'tacticMode' && e.phase === 'none');
      w.guardPressTick = c.on && !c.hold && w.tactic.phase === 'none' && !resumed ? w.tick + 1 : -1;   // 명령은 다음에 돌 틱(w.tick+1)에 효력 — 그 틱을 «누른 틱»으로(타격 틱 − 누른 틱 ≤ 15)
      return true;
    }
    case 'dodge': if (w.cine) return false;   // 시네마틱 중 회피 없음(정지)
    {
      if (!w.rules.dodge.enabled || cmdr.state === 'dead' || cmdr.groggy > 0 || cmdr.stun > 0 || cmdr.dodgeCd > 0 || w.tactic.phase === 'aiming') return false;   // 경직 중엔 회피 불가
      const len = Math.sqrt(c.x * c.x + c.z * c.z); if (len < 1e-6) return false;
      cmdr.dodge = w.ticks.dodge; cmdr.dodgeCd = w.ticks.dodgeCd; cmdr.dodgeX = c.x / len; cmdr.dodgeZ = c.z / len; cmdr.atkWind = 0;
      w.events.push({ t: w.tick, type: 'dodge', id: cmdr.id });
      return true;
    }
    case 'tacticMode': { if (w.cine) return false;   // 강타 시네마틱 중엔 Q/R 정지 중첩 없음
      const mode = c.mode ?? 'tactic';
      if (c.on && w.tactic.phase === 'none' && cmdr.state !== 'dead' && !w.result) {
        w.tactic = { phase: w.ticks.tacticSlow > 0 ? 'slowing' : 'aiming', mode, untilTick: w.tick + w.ticks.tacticSlow, enteredTick: w.tick };
        w.events.push({ t: w.tick, type: 'tacticMode', phase: w.tactic.phase, mode });
        return true;
      }
      if (c.on && w.tactic.phase !== 'none' && w.tactic.mode !== mode) {   // 전법 ↔ 부관 명령 모드 바꾸기(멈춘 채로)
        w.tactic = { ...w.tactic, mode }; w.events.push({ t: w.tick, type: 'tacticMode', phase: w.tactic.phase, mode });
        return true;
      }
      if (!c.on && w.tactic.phase !== 'none') {
        const m = w.tactic.mode; w.tactic = { phase: 'none', mode: m, untilTick: 0, enteredTick: 0 }; w.events.push({ t: w.tick, type: 'tacticMode', phase: 'none', mode: m });
        return true;
      }
      return false;
    }
    case 'tactic': {
      if (w.tactic.phase !== 'aiming' || w.tactic.mode !== 'tactic') return false;
      if (!castTactic(w, c.slot, c.x, c.z, c.squads)) return false;
      w.tactic = { phase: 'none', mode: 'tactic', untilTick: 0, enteredTick: 0 }; w.events.push({ t: w.tick, type: 'tacticMode', phase: 'none', mode: 'tactic' });
      return true;
    }
    case 'soldierMove': {
      if (w.tactic.phase !== 'aiming' || w.tactic.mode !== 'tactic' || !w.rules.orders) return false;
      if (!issueSoldierMove(w, c.x, c.z, c.squads)) return false;
      w.tactic = { phase: 'none', mode: 'tactic', untilTick: 0, enteredTick: 0 }; w.events.push({ t: w.tick, type: 'tacticMode', phase: 'none', mode: 'tactic' });
      return true;
    }
    case 'deputyOrder': {
      if (!Number.isInteger(c.d) || c.d < 0 || c.d >= w.deputyIds.length || !Number.isInteger(c.target)) return false;   // 부관 번호는 목록 안(count 1 이면 d=0 만 — 스파이크 r-multi)
      if (w.tactic.phase !== 'aiming' || w.tactic.mode !== 'deputy' || !w.rules.deputy.dispatch) return false;
      if (c.stance !== undefined && c.stance !== 0 && c.stance !== 1) return false;
      if (!issueDeputyOrder(w, c.d, c.kind, c.x, c.z, c.target, c.stance ?? 0)) return false;
      w.tactic = { phase: 'none', mode: 'deputy', untilTick: 0, enteredTick: 0 }; w.events.push({ t: w.tick, type: 'tacticMode', phase: 'none', mode: 'deputy' });
      return true;
    }
    case 'focus': {
      if (!Number.isInteger(c.target) || w.tactic.phase !== 'none') return false;
      return issueFocus(w, c.target);
    }
    case 'deputy': {
      const d = c.d ?? 0; if (!Number.isInteger(d) || d < 0 || d >= w.deputyIds.length) return false;
      if (w.tactic.phase !== 'aiming' || w.tactic.mode !== 'deputy' || !canDeputy(w, c.skill, d)) return false;
      if (!startDeputyCast(w, c.skill, c.x, c.z, d)) return false;   // 최대 명령 거리 밖 = 거부(Order 없음) · 범위 인근 = 기 모으기 · 멀면 달려가서(Round 21·24)
      w.tactic = { phase: 'none', mode: 'deputy', untilTick: 0, enteredTick: 0 }; w.events.push({ t: w.tick, type: 'tacticMode', phase: 'none', mode: 'deputy' });
      return true;
    }
  }
}

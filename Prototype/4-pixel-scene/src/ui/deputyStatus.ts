// 부관 상태 글자(스파이크 r-multi) — 카드·필드 표·바퀴·가장자리 표시가 모두 이 한 함수의 글자를 쓴다(«상태가 어디서나 같은 말로 읽힌다»).
// 시뮬 상태를 읽기만 한다(타입만 가져옴). 상태 종류: 동행 · 이동 · 대기 · 공격 · 호위(준비 %) · 통솔 · 스매싱 · 쓰러짐.
import type { Unit, World } from '../sim/types.ts';
import { secToTicks } from '../sim/time.ts';

export type DepStatusKey = 'down' | 'smash' | 'cast' | 'kite' | 'follow' | 'move' | 'wait' | 'attack' | 'lead' | 'escort';
export type DepStatus = { key: DepStatusKey; text: string; frac: number };   // frac = 통솔 준비 진행(0~1, 호위 때만 · 통솔이면 1)

export function deputyStatus(w: World, u: Unit): DepStatus {
  if (u.state === 'dead') return { key: 'down', text: '쓰러짐', frac: 0 };
  const cast = w.deputyCasts[w.deputyIds.indexOf(u.id)]; if (cast) return { key: 'smash', text: w.rules.deputy.skills[cast.skill]?.name ?? '궁극기', frac: 0 };   // 부관마다 자기 필살기
  const ds = w.dashes.find(s => s.id === u.id); if (ds) return ds.phase === 1 ? { key: 'smash', text: w.rules.deputy.skills[ds.skill]?.name ?? '돌진', frac: 0 } : { key: 'cast', text: '호흡', frac: 0 };   // 관통 돌진(Round 13): 달리는 중 · 종점 호흡
  if (u.cast > 0) return { key: 'cast', text: '시전', frac: 0 };   // 소서리스 캐스팅(Round 26)
  if (u.kite > 0) return { key: 'kite', text: u.secWind > 0 ? '후퇴·견제' : '후퇴', frac: 0 };   // 제한적 후퇴(Round 27) · 견제 = 근접 보조 공격 중(Round 28)
  if (u.cmd === 0) { const c = w.units[w.commanderId], dx = u.x - c.x, dz = u.z - c.z; return dx * dx + dz * dz > 3.2 * 3.2 ? { key: 'move', text: '복귀', frac: 0 } : { key: 'follow', text: '동행', frac: 0 }; }   // 동행인데 멀리 있으면 «복귀»(돌진 뒤 돌아오는 중, Round 13)
  if (u.cmd === 1) { const dx = u.x - u.cmdX, dz = u.z - u.cmdZ; return dx * dx + dz * dz > 0.36 ? { key: 'move', text: '이동', frac: 0 } : { key: 'wait', text: '대기', frac: 0 }; }   // 0.6 안이면 도착(화면 깃발과 같은 기준)
  if (u.cmd === 2) return { key: 'attack', text: '공격', frac: 0 };
  if (u.cmd === 4) return { key: 'lead', text: u.stance === 1 ? '위임·방어' : '위임·공격', frac: 1 };   // 위임 통솔(Round 17 C)
  if (u.lead >= 0) return { key: 'lead', text: '통솔', frac: 1 };
  const full = secToTicks(w.rules.deputy.dispatch?.leadSec ?? 1, 1), frac = Math.min(1, u.leadT / full);
  return { key: 'escort', text: frac > 0 ? `호위 ${Math.round(frac * 100)}%` : '호위', frac };
}

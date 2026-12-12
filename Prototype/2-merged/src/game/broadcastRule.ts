// 기사급 사망 → 무엇을 어디에 알리나(Round 25·26 B-01) — 순수 함수(Node 시험): 표현 층(present.ts)이 death 이벤트마다 부른다.
//   · 플레이어 지휘관이 쓰러지면 = 패배 절차(결과 화면)이므로 경합 브로드캐스트 없음(제제 B-01).
//   · 아군 부관·적 기사(role deputy·knight)만 대상. 공격자(death.by)가 반대 진영이면 양측 카드, 모르면 피해자 한 장(single).
//   · 원인 글자는 실제 death.cause 에서만(없으면 생략 — 지어내지 않음).
import type { Unit, World } from '../sim/types.ts';
import type { VsItem } from '../ui/broadcast.ts';

export type Who = (w: World, u: Unit) => { name: string; shape: string };
export const CAUSE_TEXT: Record<string, string> = { basic: '일반공격', heavy: '강공격', smash: '스매싱', charge: '돌파 전법', focus: '강타', arrow: '화살', fireball: '파이어볼', guardWall: '방진', rally: '집결' };

export function broadcastFor(w: World, e: { id: number; by: number; cause?: string }, who: Who): VsItem | null {
  const d = w.units[e.id]; if (!d || (d.role !== 'knight' && d.role !== 'deputy')) return null;   // 지휘관(role commander) 사망 = 패배 절차 → 방송 없음 · 병사 = 없음(A-11)
  const victim = who(w, d), by = e.by >= 0 && e.by !== d.id && w.units[e.by] ? w.units[e.by] : null, atk = by ? who(w, by) : null;
  const cause = e.cause !== undefined ? CAUSE_TEXT[e.cause] ?? e.cause : undefined;
  if (atk && by && by.team !== d.team) return d.team === 1 ? { ally: atk, enemy: victim, loser: 'enemy', cause } : { ally: victim, enemy: atk, loser: 'ally', cause };
  return d.team === 1 ? { ally: null, enemy: victim, loser: 'enemy', cause, single: true } : { ally: victim, enemy: null, loser: 'ally', cause, single: true };
}

// 결과 창 맨 위 «이번 판의 장면 1~2개» + (졌을 때) «다음에 바꿔 볼 한 가지»([전투] 다듬기 2026-11-16 ⚑ — 노하우 E절 «결과 화면은 이야기를 해 준다» · 점검표 9 · 추측판 보고 9절 2 «왜 졌나 → 무엇을 바꿔 보라»).
//   끝난 판의 집계(arenaStats 표) · 장면(연계 · 손맛 순간) · «이긴 이유»(arenaWhy)만 읽어 문장을 고른다. 순수(DOM·three 없음 — Node 시험).
//   장면: 연계 장면이 먼저 → «이유»의 결정적 장면 → 그 밖의 확인된 장면 · 하나도 없으면 «이유» 첫 줄(첫 격파 / 우리 쪽 첫 쓰러짐) — 늘 1~2줄.
//   바꿔 볼 한 가지(진 판에만 · 하나만 · 벌이 아니라 제안) = «왜 졌나(그 판에서 있었던 일 하나) → 무엇을 바꿔 보자(근거 숫자)».
//     까닭: ① 뒷줄(원거리) 기사가 우리 쪽에서 가장 먼저 쓰러짐 ② 한 기사가 받은 피해가 팀의 절반을 넘음 ③ 우리를 가장 아프게 한 적이 원거리 ④ 시간 끝 판정 ⑤ 가장 먼저 쓰러진 기사 ⑥ 그 밖.
//     처방: 2차(검수 반영)부터 말로 짐작하지 않는다 — 다른 방침 · 기사 한 명을 한 줄 뒤/앞으로 옮긴 세팅을 실제로 돌려 보고 승 수가 오르는 것만 권한다(arenaAdvice.ts · tipLine 이 글로).
//     (옛 처방 «뒷줄이 먼저 쓰러짐 → 방어형»은 재 보니 승 수를 올리지 못하는 무리가 많았다.)
import type { KnightRow } from './arenaStats.ts';
import { fillKo } from './arenaText.ts';

export type StoryLine = { time: string; icon: string; team: number; text: string };
export type StoryText = {
  title: string; tipTitle: string; bestOurs: string;
  /** 왜 졌나(까닭 글 — 처방은 advice) */
  tips: { backFirst: string; rangedFoe: string; timeUp: string; focused: string; firstDown: string; other: string };
  /** 숫자로 고른 처방의 글: policy·back·forward = 무엇을({label}) · proof = 근거({n}·{base}·{got}) · proofHp = 승 수는 같고 남은 체력이 나을 때 · none = 바꿔 본 세팅이 다 비슷할 때 */
  advice: { policy: string; back: string; forward: string; proof: string; proofHp: string; none: string };
  adviceIcon: Record<string, string>;
  tipIcon: Record<string, string>;
  /** 한 기사에게 몰린 피해 비율 문턱(0~1) */
  focusedFrac: number;
};
export type TipKind = keyof StoryText['tips'];
export type StoryTip = { kind: TipKind; text: string; icon: string };
export type StoryIn = {
  outcome: 'win' | 'lose' | 'draw';
  /** 연계 장면(시간 순) · 그 밖의 확인된 장면(시간 순) */
  combos: readonly StoryLine[]; moments: readonly StoryLine[];
  /** «이유»의 결정적 장면 글(없으면 '') · «이유» 첫 줄(장면이 하나도 없을 때의 대신) */
  decisive: StoryLine | null; fallback: StoryLine;
  rows: readonly KnightRow[];
  /** 원거리 기사 id · 시간 끝 판정으로 끝났나 · 이 판을 시작한 방침(attack · defend · flex …) · 방침 이름(열쇠 → 글) */
  ranged: ReadonlySet<number>; timeUp: boolean; tactic: string; tacticLabel: Record<string, string>;
};

/** 맨 위 장면 1~2줄(같은 글은 한 번만). */
export function storyScenes(input: StoryIn, max = 2): StoryLine[] {
  const out: StoryLine[] = [], seen = new Set<string>();
  const add = (l: StoryLine | null | undefined) => { if (!l || !l.text || seen.has(l.text) || out.length >= max) return; seen.add(l.text); out.push(l); };
  for (const c of input.combos) add(c);
  add(input.decisive);
  for (const m of input.moments) add(m);
  if (!out.length) add(input.fallback);
  return out;
}

/** 왜 졌나(진 판에만 — 그 밖엔 null): 그 판에서 실제로 있었던 일 하나. 처방(무엇을 바꿀지)은 여기서 정하지 않는다 — 숫자로 고른 것(arenaAdvice.adviseBySim)을 tipLine 이 붙인다. */
export function nextTip(input: StoryIn, T: StoryText): StoryTip | null {
  if (input.outcome !== 'lose') return null;
  const mine = input.rows.filter(r => r.team === 0), foes = input.rows.filter(r => r.team === 1);
  const tip = (kind: TipKind, v: Record<string, string | number>): StoryTip => ({ kind, text: fillKo(T.tips[kind], v), icon: T.tipIcon[kind] ?? 'intent' });
  const down = mine.filter(r => r.diedAt >= 0).sort((a, b) => a.diedAt - b.diedAt || a.id - b.id), first = down[0];
  if (first && input.ranged.has(first.id)) return tip('backFirst', { name: first.name });
  const taken = mine.reduce((s, r) => s + r.dmgTaken, 0), most = mine.reduce<KnightRow | null>((a, b) => (!a || b.dmgTaken > a.dmgTaken || (b.dmgTaken === a.dmgTaken && b.id < a.id) ? b : a), null);
  if (most && mine.length > 1 && taken > 0 && most.dmgTaken / taken >= T.focusedFrac) return tip('focused', { name: most.name, pct: Math.round(most.dmgTaken / taken * 100) });
  const topFoe = foes.reduce<KnightRow | null>((a, b) => (!a || b.dmgDealt > a.dmgDealt || (b.dmgDealt === a.dmgDealt && b.id < a.id) ? b : a), null);
  if (topFoe && topFoe.dmgDealt > 0 && input.ranged.has(topFoe.id)) return tip('rangedFoe', { name: topFoe.name });
  if (input.timeUp) return tip('timeUp', {});
  if (first) return tip('firstDown', { name: first.name });
  return tip('other', {});
}

/** 숫자로 고른 처방(arenaAdvice.Advice 의 모양만 — 이 모듈은 시뮬을 돌리지 않는다) */
export type AdviceLine = { kind: 'policy' | 'back' | 'forward'; label: string; base: { wins: number; n: number }; got: { wins: number; n: number } };
/** «왜 졌나 → 무엇을 바꿔 보자(근거 숫자)» 한 줄: advice = 숫자로 고른 처방(없으면 null = 바꿔 본 세팅이 다 비슷했다) · tried = 돌려 본 세팅 수(0 = 돌려 보지 못함 → 까닭만). */
export function tipLine(cause: StoryTip, advice: AdviceLine | null, tried: number, T: StoryText): StoryTip {
  if (tried <= 0) return cause;
  if (!advice) return { ...cause, text: `${cause.text} → ${T.advice.none}`, icon: T.adviceIcon.none };
  const what = fillKo(T.advice[advice.kind], { label: advice.label });
  const proof = advice.got.wins > advice.base.wins ? fillKo(T.advice.proof, { n: advice.got.n, base: advice.base.wins, got: advice.got.wins }) : fillKo(T.advice.proofHp, { n: advice.got.n });
  return { ...cause, text: `${cause.text} → ${what} (${proof})`, icon: T.adviceIcon[advice.kind] ?? cause.icon };
}

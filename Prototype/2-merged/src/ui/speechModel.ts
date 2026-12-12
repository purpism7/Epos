// NPC 멘트 카드 «줄 세우기» 규칙(Round 26 A-03, 제제 확정) — DOM 없는 순수 모델(Node 시험용). SpeechCards 가 이 모델의 결정대로 DOM 을 움직인다.
//   · 진영별(아군 왼쪽 0 · 적 오른쪽 1) 한 줄에 최대 2장. 등장·퇴장은 시간순으로 위에서 아래로 쌓인다(새 카드 = 맨 아래).
//   · 3장째가 오면 가장 오래된 카드(맨 위)가 먼저 나가고, 남은 카드가 위로 올라간 뒤 새 카드가 아래에 들어온다.
//   · 자리가 바뀐 카드는 바로 끝내지 않는다: 재배치가 끝난 시점부터 relayoutBonusSec(1.0초, 제제) 더 읽을 시간을 준다.
//     한 카드가 반복 재배치로 너무 오래 남지 않게 maxExtraSec 상한(시험값 — 확정 아님)만 둔다.
//   · 같은 NPC 의 새 대사는 옛 카드를 바꿔 쓴다(우선순위가 더 낮은 새 대사가 아직 새 카드(0.5초 안)를 밀어내진 않음).
export type SpeechTiming = { enterSec: number; holdSec: number; exitSec: number; relayoutSec: number; relayoutBonusSec: number; maxExtraSec: number };
export const SPEECH_TIMING: SpeechTiming = { enterSec: 0.22, holdSec: 1.5, exitSec: 0.15, relayoutSec: 0.22, relayoutBonusSec: 1.0, maxExtraSec: 2.0 };   // enter/exit/relayout·maxExtra = 연구판 시험값 · holdSec 1.5·relayoutBonusSec 1.0 = 제제 확정(Round 26 A-02·A-03)

export type MCard = { id: number; key: number; side: 0 | 1; name: string; shape: string; text: string; priority: number; born: number; holdSec: number; minUntil: number; dying: boolean };
export type SayResult = { kind: 'new' | 'replace' | 'ignore'; card: MCard | null; evict: MCard | null };

export class SpeechModel {
  cards: MCard[] = []; private seq = 0; readonly timing: SpeechTiming;
  constructor(timing: SpeechTiming = SPEECH_TIMING) { this.timing = timing; }
  /** 한 줄(side)의 살아 있는 카드 — 시간순(위 → 아래). */
  column(side: 0 | 1): MCard[] { return this.cards.filter(c => c.side === side && !c.dying); }
  say(side: 0 | 1, name: string, shape: string, text: string, key: number, clock: number, priority = 1, holdSec = this.timing.holdSec): SayResult {
    const same = this.cards.find(c => c.key === key && !c.dying);
    if (same) {
      if (priority < same.priority && clock - same.born < 0.5) return { kind: 'ignore', card: same, evict: null };   // 더 중요한 대사가 막 떴으면 덜 중요한 새 대사는 넘긴다
      same.text = text; same.born = clock; same.priority = priority; same.holdSec = holdSec; return { kind: 'replace', card: same, evict: null };
    }
    const col = this.column(side); let evict: MCard | null = null;
    if (col.length >= 2) { evict = col[0]; evict.dying = true; }   // 가장 오래된 것(맨 위)부터
    const card: MCard = { id: this.seq++, key, side, name, shape, text, priority, born: clock, holdSec, minUntil: 0, dying: false };
    this.cards.push(card); return { kind: 'new', card, evict };
  }
  /** 매 프레임: 표시 시간이 끝났고(enter + hold) 재배치 추가 시간(minUntil)도 지난 카드를 돌려준다(호출한 쪽이 퇴장시킨다 — dying 표시까지 해 둔다). */
  expire(clock: number): MCard[] {
    const out: MCard[] = [];
    for (const c of this.cards) if (!c.dying && clock - c.born > this.timing.enterSec + c.holdSec && clock >= c.minUntil) { c.dying = true; out.push(c); }
    return out;
  }
  /** 카드가 실제로 빠져(DOM 제거) 같은 줄의 «뒤에 있던» 카드들이 위로 올라갈 때 — 그 카드들에 재배치 뒤 읽기 시간을 준다. 돌려주는 값 = 자리가 바뀐 카드들. */
  removed(card: MCard, clock: number): MCard[] {
    this.cards = this.cards.filter(c => c !== card);
    const shifted = this.cards.filter(c => c.side === card.side && !c.dying && c.id > card.id);
    const T = this.timing;
    for (const c of shifted) {
      const want = clock + T.relayoutSec + T.relayoutBonusSec, cap = c.born + T.enterSec + c.holdSec + T.maxExtraSec;
      c.minUntil = Math.min(cap, Math.max(c.minUntil, want));
    }
    return shifted;
  }
  /** 숨긴 동안(시네마틱) 시계가 흐르지 않게 — 카드 시각을 통째로 민다. */
  shift(dt: number): void { for (const c of this.cards) { c.born += dt; if (c.minUntil) c.minUntil += dt; } }
  clear(): void { this.cards = []; }
}

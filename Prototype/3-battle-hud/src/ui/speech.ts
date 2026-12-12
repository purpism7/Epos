// NPC 멘트 카드(제제 Round 25 — 진삼국무쌍 오리진식 좌우 분리 · Round 26 A-03 줄 세우기): 아군 = 화면 왼쪽(왼쪽 밖에서 들어와 왼쪽으로 나감) · 적군 = 오른쪽.
//   카드 = 초상(전장 그림 자르기) + 이름 + 대사 + 진영 테두리. 등장 0.22초 → 유지 1.5초(제제 확정) → 퇴장 0.15초(등장보다 빠르게).
//   규칙(어느 카드가 언제 나가나)은 SpeechModel(순수, Node 시험)이 정하고 여기서는 DOM 만 움직인다: 한 줄 최대 2장 · 시간순 위→아래 · 3장째 = 맨 위 퇴장 → 남은 카드 위로(FLIP 0.22초) → 재배치 끝 + 1초 더 읽기.
//   대사 문구는 src/data/dialogue.json(게임 층 Dialogue 가 고른다) — 이 모듈은 받은 글만 보여 준다. 시네마틱 중엔 숨긴다(시계도 멈춤).
import { h } from './dom.ts';
import { SpeechModel, SPEECH_TIMING, type MCard, type SpeechTiming } from './speechModel.ts';
export { SPEECH_TIMING, type SpeechTiming } from './speechModel.ts';

export class SpeechCards {
  private left: HTMLElement; private right: HTMLElement; private els = new Map<number, HTMLElement>(); private hidden = false; private clock = 0;
  readonly model: SpeechModel;
  portraitFor: ((shape: string, team: number) => string) | null = null;
  constructor(layer: HTMLElement, timing: SpeechTiming = SPEECH_TIMING) {
    this.model = new SpeechModel(timing); this.left = h('div', 'speech-col left', layer); this.right = h('div', 'speech-col right', layer);
  }
  get timing(): SpeechTiming { return this.model.timing; }
  /** team 0 = 아군(왼쪽) · 1 = 적군(오른쪽). key = NPC 유닛 id(같은 NPC 새 대사는 바꿔 쓰기). priority·holdSec = 대사 데이터(없으면 기본). */
  say(team: 0 | 1, name: string, shape: string, text: string, key: number, priority = 1, holdSec?: number): void {
    const r = this.model.say(team, name, shape, text, key, this.clock, priority, holdSec);
    if (r.kind === 'ignore' || !r.card) return;
    if (r.kind === 'replace') { this.els.get(r.card.id)?.querySelector('.speech-text')!.replaceChildren(document.createTextNode(text)); return; }
    if (r.evict) this.dismiss(r.evict);
    const col = team === 0 ? this.left : this.right, T = this.model.timing;
    const el = h('div', 'speech ' + (team === 0 ? 'ally' : 'enemy'), col);
    const face = h('img', 'speech-face', el) as HTMLImageElement; face.alt = ''; if (this.portraitFor) face.src = this.portraitFor(shape, team);
    const body = h('div', 'speech-body', el); h('b', 'speech-name', body, name); h('span', 'speech-text', body, text);
    el.style.setProperty('--enter', `${T.enterSec}s`); el.style.setProperty('--exit', `${T.exitSec}s`);
    this.els.set(r.card.id, el);
  }
  /** 퇴장: 밀려나는 애니메이션 → 실제 제거 → 같은 줄 아래 카드들이 위로 올라가는 것을 FLIP 으로 부드럽게(재배치 길이 relayoutSec) + 모델에 알려 읽기 시간을 더 준다. */
  private dismiss(c: MCard): void {
    const el = this.els.get(c.id); if (!el) return; el.classList.add('out'); const T = this.model.timing;
    setTimeout(() => {
      const col = el.parentElement; const others = col ? Array.from(col.children).filter(e => e !== el) as HTMLElement[] : [];
      const before = others.map(e => e.getBoundingClientRect().top);
      el.remove(); this.els.delete(c.id);
      const shifted = this.model.removed(c, this.clock);
      others.forEach((e, i) => {   // FLIP: 빠진 자리만큼 아래에 있던 것처럼 시작해 제자리로
        const dy = before[i] - e.getBoundingClientRect().top; if (Math.abs(dy) < 1) return;
        e.style.transition = 'none'; e.style.transform = `translateY(${dy}px)`; void e.offsetHeight;
        e.style.transition = `transform ${T.relayoutSec}s ease`; e.style.transform = ''; e.classList.add('moved');
        setTimeout(() => { e.style.transition = ''; e.classList.remove('moved'); }, T.relayoutSec * 1000 + 30);
      });
      void shifted;
    }, T.exitSec * 1000 + 30);
  }
  /** 매 프레임(실제 시간). hidden = 시네마틱 중(숨기고 시계도 멈춤). */
  update(clock: number, hidden: boolean): void {
    if (hidden !== this.hidden) { this.hidden = hidden; this.left.classList.toggle('hidden', hidden); this.right.classList.toggle('hidden', hidden); }
    if (hidden) this.model.shift(clock - this.clock);   // 숨긴 동안 유지 시간이 흐르지 않게
    this.clock = clock;
    for (const c of this.model.expire(clock)) this.dismiss(c);
  }
  get visible(): { side: 'left' | 'right'; name: string; text: string }[] { return this.model.cards.filter(c => !c.dying).map(c => ({ side: c.side === 0 ? 'left' : 'right', name: c.name, text: c.text })); }
  clear(): void { for (const el of this.els.values()) el.remove(); this.els.clear(); this.model.clear(); }
}

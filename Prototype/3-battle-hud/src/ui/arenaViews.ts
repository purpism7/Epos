// 아레나 «보기» 스위치 단추 줄(v0 화면 2단계 — 경험 대장 2-7 D-1 «돕지 않는 화면 요소는 켜기·끄기로»):
//   성향 꼬리표(T) · 노리는 선(L) · 의도 그림(I) · 보조 글(G) · 말풍선(B) · 판단 보기(J) · 전투 기록(K). 전투 중 왼쪽 위 · 편성 창 «보기» 칸에 같은 단추.
// UI 층 — 누르면 콜백(게임 층이 켜고 끄고 기억한다). 단추 = 그림 + 짧은 이름 + 키.
import { fmt, h } from './dom.ts';
import { iconSvg } from './arenaIcons.ts';

export type ViewChip = { key: string; label: string; hotkey: string; icon: string; desc: string; on: boolean };

export class ViewChips {
  readonly root: HTMLElement;
  private onToggle: (key: string) => void;
  /** 단추 풀이 틀(«{desc} (키 {key})» — 문구 표 ui.views.keyTip) */
  private keyTip: string;
  constructor(parent: HTMLElement, cls: string, onToggle: (key: string) => void, keyTip: string) {
    this.onToggle = onToggle; this.keyTip = keyTip;
    this.root = h('div', 'ar-views ' + cls, parent);
    this.root.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (b?.dataset.view) this.onToggle(b.dataset.view); });
    window.addEventListener('resize', () => { this.box = null; });
  }
  set(chips: readonly ViewChip[]): void {
    this.root.replaceChildren(); this.box = null;
    for (const c of chips) {
      const b = h('button', 'ar-view' + (c.on ? ' on' : ''), this.root); b.dataset.view = c.key; b.dataset.item = 'view'; b.title = fmt(this.keyTip, { desc: c.desc, key: c.hotkey });
      const i = h('i', '', b); i.innerHTML = iconSvg(c.icon); i.dataset.cue = 'icon';
      h('span', '', b, c.label); h('kbd', '', b, c.hotkey);
    }
  }
  show(on: boolean): void { this.root.classList.toggle('hidden', !on); this.box = null; }
  private box: { x0: number; y0: number; x1: number; y1: number } | null = null;
  /** 화면 사각형(px — 처음 한 번 재고 단추가 바뀌면 다시) · 숨김 = null. 머리 위 판이 밑에 오면 흐리게(fade — 검토 반영: 경기장 먼 쪽 왼편을 덮음). */
  rect(): { x0: number; y0: number; x1: number; y1: number } | null {
    if (this.root.classList.contains('hidden')) return null;
    if (!this.box) { const r = this.root.getBoundingClientRect(); this.box = r.width > 0 ? { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom } : null; }
    return this.box;
  }
  fade(on: boolean): void { if (this.root.classList.contains('under') !== on) this.root.classList.toggle('under', on); }
}

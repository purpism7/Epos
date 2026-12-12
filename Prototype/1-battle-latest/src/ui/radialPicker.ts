// 바퀴 고르기(스파이크 r-multi 안 C) — R 을 누르면 지휘관 둘레(화면 공간, DOM)에 부관 수만큼 조각이 뜬다: 번호 + 상태.
// 고르기: 조각을 누르거나(마우스·탭), 가운데(hub)에서 누른 채 조각 방향으로 끌었다 떼면(터치) 그 조각.
// 위치는 게임 층이 넘기는 지휘관 머리 위 화면 px(실제 시간 — 정지 중 카메라를 끌어도 따라온다).
import { h, setStyle, setText, toggle } from './dom.ts';

export type RadialItem = { d: number; label: string; status: string; selected: boolean; dead: boolean };
type Slice = { el: HTMLButtonElement; num: HTMLElement; st: HTMLElement };

export class RadialPicker {
  readonly root: HTMLElement; private hub: HTMLElement; private slices: Slice[] = [];
  private dragging = false; private near = -1;
  /** 조각이 놓이는 반지름(px) — 손가락이 가리기 쉬운 크기(가정) */
  radius = 78;
  private onSelect: (d: number) => void;
  constructor(parent: HTMLElement, onSelect: (d: number) => void) {
    this.onSelect = onSelect; this.root = h('div', 'radial hidden', parent); this.root.dataset.depUi = '1';
    this.hub = h('div', 'radial-hub', this.root); this.hub.dataset.depUi = '1'; this.hub.textContent = 'R';
    this.hub.onpointerdown = e => { this.dragging = true; this.setNear(-1); try { this.hub.setPointerCapture(e.pointerId); } catch { /* 끝난 포인터 */ } e.preventDefault(); };
    this.hub.onpointermove = e => {
      if (!this.dragging) return;
      const r = this.hub.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      this.setNear(dx * dx + dy * dy < 14 * 14 ? -1 : this.sliceAt(dx, dy));   // 가운데 가까이면 아직 고르지 않음
    };
    this.hub.onpointerup = () => { if (!this.dragging) return; this.dragging = false; const n = this.near; this.setNear(-1); if (n >= 0 && !this.slices[n].el.disabled) this.onSelect(n); };
    this.hub.onpointercancel = () => { this.dragging = false; this.setNear(-1); };
  }
  /** i 번째 조각의 각(도) — 12시 방향부터 시계 방향으로 고르게 */
  private angle(i: number, n: number): number { return -90 + i * 360 / n; }
  private sliceAt(dx: number, dy: number): number {
    const n = this.slices.length; if (!n) return -1;
    const a = Math.atan2(dy, dx) * 180 / Math.PI; let best = -1, bd = 999;
    for (let i = 0; i < n; i++) { const d = Math.abs(((a - this.angle(i, n)) % 360 + 540) % 360 - 180); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  private setNear(i: number): void { if (i === this.near) return; this.near = i; this.slices.forEach((s, k) => toggle(s.el, 'near', k === i)); }
  private build(n: number): void {
    for (const s of this.slices) s.el.remove(); this.slices = [];
    for (let i = 0; i < n; i++) {
      const el = h('button', 'rslice', this.root); el.dataset.depUi = '1'; el.dataset.depPick = String(i); el.dataset.pickKind = 'radial-slice';
      const a = this.angle(i, n); el.style.transform = `translate(-50%, -50%) rotate(${a}deg) translate(${this.radius}px) rotate(${-a}deg)`;
      const num = h('b', '', el), st = h('small', '', el);
      el.onclick = () => { if (!el.disabled) this.onSelect(i); };
      this.slices.push({ el, num, st });
    }
  }
  /** center = 지휘관 머리 위 화면 px(없으면 숨김) · active = R 모드이고 바퀴 방식인가. */
  update(items: readonly RadialItem[], center: { x: number; y: number } | null, active: boolean): void {
    if (!active || !center) { toggle(this.root, 'hidden', true); return; }
    if (this.slices.length !== items.length) this.build(items.length);
    toggle(this.root, 'hidden', false); setStyle(this.root, 'transform', `translate(${center.x.toFixed(0)}px, ${center.y.toFixed(0)}px)`);
    items.forEach((it, i) => { const s = this.slices[i]; setText(s.num, it.label); setText(s.st, it.status); toggle(s.el, 'sel', it.selected); toggle(s.el, 'down', it.dead); s.el.disabled = it.dead; });
  }
  /** 시험용: 가운데(hub) 요소 — 끌어서 고르기 흉내에 쓴다. */
  get hubEl(): HTMLElement { return this.hub; }
}

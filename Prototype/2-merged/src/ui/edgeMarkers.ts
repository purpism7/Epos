// 가장자리 표시(스파이크 r-multi) — 화면 밖에 있는 유닛(부관)의 «방향»을 화면 가장자리에 번호·상태와 함께 보여 준다.
// 부관이 1명인 main 에도 그대로 쓸 수 있는 조각: Overlays 처럼 «유닛 id → 화면 px» locate 콜백을 게임 층이 넘긴다(UI 는 three.js 를 모른다).
//   · 화면 밖: 화면 사각형(안쪽 여백 pad) 과 «화면 가운데 → 유닛» 선이 만나는 점에 붙고, 화살표가 유닛 쪽을 가리킨다.
//   · 화면 안: chip 이 켜진 항목만 머리 위 작은 표(번호 + 상태)로 보인다(필드 고르기 방식에서 씀).
//   · selectable 이면 버튼으로 눌려 onSelect(d), 아니면 포인터를 받지 않는다(표시만 — 땅 클릭을 가로채지 않음).
// 실제 시간(UI 시계)으로 움직인다 — 정지 중에도 카메라를 끌면 따라온다.
import { h, setStyle, setText, toggle } from './dom.ts';

export type Locate = (id: number) => { x: number; y: number } | null;
export type EdgeItem = { id: number; d: number; label: string; status: string; selected: boolean; selectable: boolean; chip: boolean };
type Mark = { el: HTMLButtonElement; num: HTMLElement; st: HTMLElement; arrow: HTMLElement };

export class EdgeMarkers {
  readonly root: HTMLElement;
  private marks = new Map<number, Mark>();
  /** 시험용: 지금 가장자리에 붙은 수 · 머리 위 표 수 */
  edgeCount = 0; chipCount = 0;
  private onSelect?: (d: number) => void;
  constructor(parent: HTMLElement, onSelect?: (d: number) => void) {
    this.onSelect = onSelect; this.root = h('div', 'edge-layer', parent); this.root.dataset.depUi = '1';
  }
  /** 매 프레임. vw·vh = 화면 크기(px). pad = 가장자리 안쪽 여백(px). */
  update(items: readonly EdgeItem[], locate: Locate, vw: number, vh: number, pad = 28): void {
    const seen = new Set<number>(); this.edgeCount = this.chipCount = 0;
    const placed: { x: number; y: number; w: number; h: number }[] = [];   // 머리 위 표끼리 겹치지 않게(부관들이 지휘관 뒤에 모여 서면 겹친다 — 실측) 위로 쌓는다
    for (const it of items) {
      seen.add(it.id);
      let m = this.marks.get(it.id);
      if (!m) {
        const el = h('button', 'edge-mark', this.root); el.dataset.depUi = '1';
        const arrow = h('i', 'edge-arrow', el), num = h('b', '', el), st = h('small', '', el);
        el.onclick = () => { if (el.dataset.selectable === '1') this.onSelect?.(Number(el.dataset.depPick)); };
        m = { el, num, st, arrow }; this.marks.set(it.id, m);
      }
      const at = locate(it.id);
      const inside = !!at && at.x >= 0 && at.x <= vw && at.y >= 0 && at.y <= vh;
      if (!at || (inside && !it.chip)) { setStyle(m.el, 'display', 'none'); continue; }
      setStyle(m.el, 'display', 'flex');
      setText(m.num, it.label); setText(m.st, it.status);
      toggle(m.el, 'sel', it.selected); toggle(m.el, 'pick', it.selectable); toggle(m.el, 'off', !inside);
      m.el.dataset.depPick = String(it.d); m.el.dataset.selectable = it.selectable ? '1' : '0'; m.el.dataset.pickKind = inside ? 'field-label' : 'edge-marker';
      if (inside) {
        const w = m.el.offsetWidth || 60, hh = m.el.offsetHeight || 24; let y = at.y - 4;
        for (let pass = 0; pass < placed.length; pass++) for (const p of placed) if (Math.abs(p.x - at.x) < (p.w + w) / 2 && y > p.y - p.h && y - hh < p.y) y = p.y - p.h - 3;   // 겹치는 표가 있으면 그 위로
        placed.push({ x: at.x, y, w, h: hh });
        setStyle(m.el, 'transform', `translate(${at.x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`); setStyle(m.arrow, 'display', 'none'); this.chipCount++;
      } else {
        // 화면 가운데에서 유닛 쪽으로 뻗은 선이 안쪽 사각형(여백 pad)과 만나는 점
        const cx = vw / 2, cy = vh / 2, dx = at.x - cx, dy = at.y - cy;
        const k = Math.min((vw / 2 - pad) / Math.max(1e-6, Math.abs(dx)), (vh / 2 - pad) / Math.max(1e-6, Math.abs(dy)));
        const ex = cx + dx * k, ey = cy + dy * k, ang = Math.atan2(dy, dx) * 180 / Math.PI;
        setStyle(m.el, 'transform', `translate(${ex.toFixed(0)}px, ${ey.toFixed(0)}px) translate(-50%, -50%)`);
        setStyle(m.arrow, 'display', 'block'); setStyle(m.arrow, 'transform', `rotate(${ang.toFixed(0)}deg)`); this.edgeCount++;
      }
    }
    for (const [id, m] of this.marks) if (!seen.has(id)) setStyle(m.el, 'display', 'none');
  }
  clear(): void { for (const m of this.marks.values()) m.el.remove(); this.marks.clear(); this.edgeCount = this.chipCount = 0; }
}

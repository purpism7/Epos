// 아레나 연계 연출 DOM(9단계 2026-11-06 — 제제 확정 «필살기 = 화면 왼쪽 위에 기사 포트레이트가 금색 띠와 함께 들어오는 컷인 + 그 기사 말풍선 + 타격 순간 금색 섬광 ·
//   호응한 기사가 있으면 참여 순서대로 왼쪽 위 포트레이트가 더 쌓인다 + 호응 기사는 연계 전용 말풍선»):
//   컷인 = 왼쪽 위 줄 묶음(.ar-cutin) — 줄마다 [금색 띠] [마름모 포트레이트(도형 초상 = 기사 종류 그림)] [이름 · 기술 이름] [말 한 줄]. 맨 위 = 필살기를 쓴 기사, 아래 = 호응한 기사(참여 순서).
//   금색 섬광 = 화면 가장자리 금색 번쩍(.ar-goldflash) · 금색 끈 = 두 기사 사이 선(.ar-tether — 화면 좌표, 게임 층이 투영해 넘긴다) · 따라 찍기 줄 = 호응 기사 → 조준점(짧게).
// UI 층 — 시뮬을 모른다: 게임 층이 줄 목록·화면 좌표만 넘긴다. 줄은 «바뀔 때만» 다시 그린다(이미 있는 줄은 그대로 두어 들어오는 움직임이 다시 돌지 않게).
import { h, setStyle, toggle } from './dom.ts';
import { iconSvg } from './arenaIcons.ts';

export type CutinView = { key: string; role: 'ult' | 'combo'; team: number; name: string; icon: string; color: string; line: string; skill: string; special: boolean; broken: boolean };
/** kind: bond = 두 기사 사이 금색 끈 · strike = 따라 찍기 줄(호응 기사 → 조준점) · cast = 넓히기 줄(마법 색) */
export type TetherView = { x0: number; y0: number; x1: number; y1: number; kind: 'bond' | 'strike' | 'cast'; special: boolean };

export class ArenaComboUi {
  readonly root: HTMLElement;
  private flashEl: HTMLElement; private tetherBox: HTMLElement;
  private rows = new Map<string, HTMLElement>();
  private tethers: HTMLElement[] = [];
  private flashOn = false;
  constructor(parent: HTMLElement, tip: string) {
    this.flashEl = h('div', 'ar-goldflash'); parent.prepend(this.flashEl);
    this.tetherBox = h('div', 'ar-tethers', parent);
    this.root = h('div', 'ar-cutin', parent); this.root.title = tip;
  }
  /** 컷인 줄(차례 그대로). 없어진 줄은 내리고, 새 줄만 만든다. */
  setRows(list: readonly CutinView[]): void {
    const keep = new Set(list.map(r => r.key));
    for (const [k, el] of this.rows) if (!keep.has(k)) { el.remove(); this.rows.delete(k); }
    list.forEach((r, i) => {
      let el = this.rows.get(r.key);
      if (!el) {
        el = h('div', `ar-cutin-row ${r.role} ${r.team === 0 ? 'ally' : 'enemy'}${r.special ? ' special' : ''}`, this.root); el.dataset.item = 'cutin'; el.dataset.key = r.key; el.dataset.cue = 'icon';
        h('i', 'ar-cutin-band', el);
        const face = h('span', 'ar-face', el); face.style.setProperty('--tag', r.color); const fi = h('i', '', face); fi.innerHTML = iconSvg(r.icon);
        const tx = h('div', 'ar-cutin-text', el); h('b', '', tx, r.name); h('small', '', tx, r.skill);
        if (r.line) h('span', 'ar-cutin-say', el, r.line);
        this.rows.set(r.key, el);
      }
      setStyle(el, 'order', String(i));
      toggle(el, 'broken', r.broken);
    });
  }
  /** 금색 섬광: 켜지는 순간 한 번 번쩍(CSS 움직임 — 다시 켜지면 처음부터). */
  flash(on: boolean): void {
    if (on === this.flashOn) return; this.flashOn = on;
    if (on) { this.flashEl.classList.remove('on'); void this.flashEl.offsetWidth; this.flashEl.classList.add('on'); } else this.flashEl.classList.remove('on');
  }
  /** 섬광을 처음부터 다시(같은 프레임에 새 섬광이 겹쳤을 때). */
  reflash(): void { this.flashOn = false; this.flash(true); }
  /** 금색 끈(화면 좌표 선분들). */
  setTethers(list: readonly TetherView[]): void {
    while (this.tethers.length < list.length) { const el = h('i', 'ar-tether', this.tetherBox); el.dataset.item = 'tether'; this.tethers.push(el); }
    this.tethers.forEach((el, i) => {
      const t = list[i]; if (!t) { if (el.style.display !== 'none') el.style.display = 'none'; return; }
      const dx = t.x1 - t.x0, dy = t.y1 - t.y0, len = Math.sqrt(dx * dx + dy * dy), deg = Math.atan2(dy, dx) * 180 / Math.PI;
      el.style.display = 'block'; el.className = `ar-tether ${t.kind}${t.special ? ' special' : ''}`;
      el.style.width = `${len.toFixed(1)}px`; el.style.transform = `translate(${t.x0.toFixed(1)}px, ${t.y0.toFixed(1)}px) rotate(${deg.toFixed(2)}deg)`;
    });
  }
  /** 지금 보이는 컷인 줄 수 · 끈 수(시험용). */
  get rowCount(): number { return this.rows.size; }
  get tetherCount(): number { return this.tethers.filter(el => el.style.display !== 'none').length; }
  clear(): void { for (const el of this.rows.values()) el.remove(); this.rows.clear(); this.setTethers([]); this.flash(false); }
}

// 판 안 «손맛» 조절 창(v0 화면 10단계 2026-11-06 — 제제 «각 효과의 강도나 On/Off 수치를 쉽게 조절할 수 있도록» · 제제는 코드를 고치지 않는다):
//   전투 화면 보기 스위치 줄 옆 단추 «손맛» → 창: 게임 쥬스 7줄 — 줄마다 [그림 · 이름 · 풀이] [켬/끔] [약 · 중 · 강] + «처음 값으로» · «닫기».
// UI 층 — 누르면 콜백만(게임 층이 값을 바꾸고 기억하고 다시 넘긴다). 줄은 처음 한 번 만들고 그 뒤로는 표시만 고친다(누르는 사이 단추가 갈리지 않게).
// 색: 켜진 것 = 흰/회(금색은 전술 선택·배너·컷인만 — 8단계 규칙).
import { fmt, h, setText, toggle } from './dom.ts';
import { iconSvg } from './arenaIcons.ts';

export type JuiceRowView = { key: string; name: string; icon: string; desc: string; on: boolean; level: string };
export type JuicePanelText = { button: string; buttonTip: string; title: string; lead: string; on: string; off: string; levels: Record<string, string>; levelTip: string; reset: string; close: string };
export type JuicePanelActs = { toggle(key: string): void; level(key: string, level: string): void; reset(): void };

type RowEls = { root: HTMLElement; on: HTMLButtonElement; lv: Map<string, HTMLButtonElement> };

export class JuicePanel {
  readonly button: HTMLButtonElement; readonly root: HTMLElement;
  private rowsBox: HTMLElement; private note: HTMLElement;
  private rows = new Map<string, RowEls>();
  private text: JuicePanelText; private acts: JuicePanelActs; private levels: readonly string[];
  /** btnHost = 단추를 달 곳(보기 스위치 줄) · panelHost = 창을 달 곳(전투 HUD — 화면 오른쪽에 뜬다) · levels = 세기 열쇠(약·중·강 차례) */
  constructor(btnHost: HTMLElement, panelHost: HTMLElement, text: JuicePanelText, acts: JuicePanelActs, levels: readonly string[]) {
    this.text = text; this.acts = acts; this.levels = levels;
    this.button = h('button', 'ar-juice-btn', btnHost); this.button.dataset.item = 'juice'; this.button.title = text.buttonTip;
    const bi = h('i', '', this.button); bi.innerHTML = iconSvg('burst'); bi.dataset.cue = 'icon';
    h('span', '', this.button, text.button);
    this.button.addEventListener('click', () => this.open(!this.visible));
    this.root = h('div', 'ar-juice hidden', panelHost); this.root.dataset.item = 'juice-panel';
    const head = h('div', 'ar-juice-head', this.root);
    h('b', '', head, text.title); h('small', '', head, text.lead);
    const close = h('button', 'ar-juice-close', head, text.close); close.addEventListener('click', () => this.open(false));
    this.note = h('div', 'ar-juice-note hidden', this.root);
    this.rowsBox = h('div', 'ar-juice-rows', this.root);
    const foot = h('div', 'ar-juice-foot', this.root);
    const reset = h('button', 'ar-juice-reset', foot, text.reset); reset.addEventListener('click', () => this.acts.reset());
    this.rowsBox.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null, row = b?.closest('[data-juice]') as HTMLElement | null;
      if (!b || !row) return;
      const key = row.dataset.juice ?? '';
      if (b.dataset.lv) this.acts.level(key, b.dataset.lv); else this.acts.toggle(key);
    });
  }
  /** 줄 7개의 지금 값(켬/끔 · 세기) · note = 창 위 한 줄 알림(비면 숨김 — 주소 ?juice=0 안내). */
  set(list: readonly JuiceRowView[], note: string): void {
    const T = this.text;
    for (const r of list) {
      let el = this.rows.get(r.key);
      if (!el) {
        const root = h('div', 'ar-juice-row', this.rowsBox); root.dataset.juice = r.key; root.dataset.cue = 'icon';
        const ic = h('i', '', root); ic.innerHTML = iconSvg(r.icon);
        const nm = h('div', 'ar-juice-name', root); h('b', '', nm, r.name); h('small', '', nm, r.desc);
        const on = h('button', 'ar-juice-on', root);
        const box = h('div', 'ar-juice-lv', root), lv = new Map<string, HTMLButtonElement>();
        for (const k of this.levels) { const b = h('button', '', box, T.levels[k] ?? k); b.dataset.lv = k; b.title = fmt(T.levelTip, { level: T.levels[k] ?? k }); lv.set(k, b); }
        el = { root, on, lv }; this.rows.set(r.key, el);
      }
      toggle(el.root, 'on', r.on); toggle(el.on, 'on', r.on); setText(el.on, r.on ? T.on : T.off);
      for (const [k, b] of el.lv) toggle(b, 'cur', k === r.level);
    }
    setText(this.note, note); toggle(this.note, 'hidden', !note);
    toggle(this.button, 'off', list.length > 0 && list.every(r => !r.on));
  }
  get visible(): boolean { return !this.root.classList.contains('hidden'); }
  open(on: boolean): void { toggle(this.root, 'hidden', !on); toggle(this.button, 'on', on); }
  /** 단추 보이기·숨기기(전투 중에만 보인다 — 숨길 땐 창도 닫는다). */
  showButton(on: boolean): void { toggle(this.button, 'hidden', !on); if (!on) this.open(false); }
  /** 지금 보이는 줄 수(시험용) */
  get rowCount(): number { return this.rows.size; }
}

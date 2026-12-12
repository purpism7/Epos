// 작은 DOM 도우미 — UI 층 전용. 값이 «바뀔 때만» 쓰는 setText/setStyle 로 매 프레임 DOM 재작성을 피한다(CARRY 의 버릴 패턴).
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: HTMLElement, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; parent?.appendChild(e); return e;
}
const last = new WeakMap<HTMLElement, string>();
export function setText(e: HTMLElement, s: string): void { if (last.get(e) !== s) { last.set(e, s); e.textContent = s; } }
const lastStyle = new WeakMap<HTMLElement, Record<string, string>>();
export function setStyle(e: HTMLElement, k: string, v: string): void {
  let m = lastStyle.get(e); if (!m) { m = {}; lastStyle.set(e, m); }
  if (m[k] !== v) { m[k] = v; e.style.setProperty(k, v); }
}
export function toggle(e: HTMLElement, cls: string, on: boolean): void { if (e.classList.contains(cls) !== on) e.classList.toggle(cls, on); }
/** 틀 글 자리표시 채우기(«배속 {v}배» → «배속 2배») — 화면 틀 글은 게임 층이 문구 표(src/data/arenaText.json ui)에서 넘긴다. 없는 이름은 그대로. */
export function fmt(t: string, vars: Record<string, string | number>): string { return t.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)); }

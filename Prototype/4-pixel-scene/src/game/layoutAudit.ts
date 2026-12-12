// 화면 배치 검사(추측판 2026-11-16 — 실제 핸드폰(안드로이드 크롬 가로 · 보이는 넓이 약 794×312)에서 영지가 깨진 뒤 넣음). 브라우저 자동 시험만 쓴다(게임 규칙과 무관 · DOM 만 읽음).
// 보는 것 넷: ① 넘침 = 단추가 화면 밖(끌어서 닿을 수 없는 곳)이거나 잘림 ② 작음 = 손가락보다 작은 단추 ③ 겹침 = 단추가 다른 단추를 가리거나 · 위아래로 쌓인 덩어리(줄)끼리 겹치거나 · 단추 한가운데를 다른 것이 덮음
//           ④ 끌기 = 가운데 내용을 세로로 끌어야 다 보이는가(잘못은 아님 — 숫자로 남긴다).
export type Audit = { out: string[]; small: string[]; overlap: string[]; scroll: boolean };
type Box = { l: number; t: number; r: number; b: number };

const shown = (el: Element) => (el as HTMLElement).checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? el.getClientRects().length > 0;
const name = (el: Element) => `${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 3).join('.')}${(el as HTMLElement).dataset?.arg ? `[${(el as HTMLElement).dataset.arg}]` : ''}`;
const boxOf = (el: Element): Box => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
const cut = (a: Box, b: Box): Box => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) });
const area = (a: Box) => Math.max(0, a.r - a.l) * Math.max(0, a.b - a.t);
const hit = (a: Box, b: Box, eps = 2) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > eps && Math.min(a.b, b.b) - Math.max(a.t, b.t) > eps;
const scrollsY = (el: Element) => { const o = getComputedStyle(el).overflowY; return (o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight + 1; };
const clips = (el: Element) => { const s = getComputedStyle(el); return s.overflowY !== 'visible' || s.overflowX !== 'visible'; };

/** 보이는 네모: 자르는 조상(overflow)마다 잘라 낸 것 + 세로로 끌 수 있는 조상이 있는가 */
function visible(el: Element, root: Element): { box: Box; full: Box; scroller: boolean } {
  const full = boxOf(el); let box = full, scroller = false;
  for (let p = el.parentElement; p; p = p.parentElement) { if (clips(p)) { box = cut(box, boxOf(p)); if (scrollsY(p)) scroller = true; } if (p === root) break; }
  return { box, full, scroller };
}

/** root 안을 검사한다. stacks = «위아래(또는 좌우)로 쌓여 서로 겹치면 안 되는» 덩어리들의 부모 선택자 · allow(a, b) = 일부러 겹친 짝(예: 기사 카드 위의 출격 표시 단추) · minH = 손가락 높이 */
/** texts(2026-11-16 전장 화면 검수 뒤) = 단추가 아닌 «글자 덩어리»(알약 · 막대 · 판) 선택자 — 문서 어디에 있든(root 밖 포함) 서로 겹치거나 단추·also 와 겹치면 overlap 에 «글 …»로 적는다.
 *  gap = { sel, min }: sel 에 맞는 단추끼리 나란히 놓였는데(한 축으로 겹치는 이웃) 사이가 min px 보다 좁으면 overlap 에 «좁음 …»으로 적는다. */
export function auditScreen(rootSel: string, opt: { stacks?: string[]; also?: string[]; allow?: (a: Element, b: Element) => boolean; minH?: number; texts?: string[]; gap?: { sel: string; min: number } } = {}): Audit {
  const W = window.innerWidth, H = window.innerHeight, minH = opt.minH ?? 36, screen: Box = { l: -1, t: -1, r: W + 1, b: H + 1 };
  const out: string[] = [], small: string[] = [], overlap: string[] = []; let scroll = false;
  const root = document.querySelector(rootSel); if (!root) return { out: [`없음 ${rootSel}`], small, overlap, scroll };
  const allow = (a: Element, b: Element) => a.contains(b) || b.contains(a) || !!opt.allow?.(a, b) || !!opt.allow?.(b, a);
  for (const e of [root, ...root.querySelectorAll('*')]) if (shown(e) && scrollsY(e)) scroll = true;
  const btns = [...root.querySelectorAll('button')].filter(b => shown(b) && getComputedStyle(b).pointerEvents !== 'none' && !b.closest('.hidden'));
  const vis = btns.map(b => ({ el: b as Element, ...visible(b, root) }));
  const nBtn = vis.length;
  // also = 단추는 아니지만 가려지면 안 되는 것(초상 · 카드) — 넘침 · 겹침만 본다(크기는 안 봄)
  for (const sel of opt.also ?? []) for (const e of root.querySelectorAll(sel)) if (shown(e) && !btns.includes(e as HTMLButtonElement)) vis.push({ el: e, ...visible(e, root) });
  for (const [i, v] of vis.entries()) {
    const inScreen = v.full.l >= screen.l && v.full.t >= screen.t && v.full.r <= screen.r && v.full.b <= screen.b, whole = v.box.l <= v.full.l + 2 && v.box.t <= v.full.t + 2 && v.box.r >= v.full.r - 2 && v.box.b >= v.full.b - 2;   // 2px 까지는 잘림으로 안 본다(테두리 반올림)
    if (!v.scroller && (!inScreen || !whole)) out.push(name(v.el));                                   // 끌 수 없는데 화면 밖이거나 잘림
    else if (v.scroller && area(cut(v.box, screen)) < area(v.box) - 1) out.push(name(v.el) + '(끄는 칸이 화면 밖)');
    if (i < nBtn && v.full.b - v.full.t < minH) small.push(`${name(v.el)}:${Math.round(v.full.b - v.full.t)}`);
  }
  // 단추끼리 겹침(보이는 부분끼리)
  for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
    const a = vis[i], b = vis[j]; if (allow(a.el, b.el)) continue;
    if (area(a.box) > 0 && area(b.box) > 0 && hit(a.box, b.box)) overlap.push(`${name(a.el)} × ${name(b.el)}`);
  }
  // 단추 한가운데를 다른 것이 덮음(누르면 엉뚱한 것이 눌림)
  for (const v of vis.slice(0, nBtn)) {
    if (area(v.box) < 16) continue;
    const x = (v.box.l + v.box.r) / 2, y = (v.box.t + v.box.b) / 2; if (x < 0 || y < 0 || x > W || y > H) continue;
    const top = document.elementFromPoint(x, y); if (!top || top === v.el || v.el.contains(top) || top.contains(v.el)) continue;
    const owner = top.closest('button') ?? top; if (allow(v.el, owner)) continue;
    overlap.push(`${name(v.el)} ← 덮음 ${name(owner)}`);
  }
  // 쌓인 덩어리끼리 겹침(줄이 줄 위로 올라옴)
  for (const sel of opt.stacks ?? []) for (const box of root.matches(sel) ? [root, ...root.querySelectorAll(sel)] : root.querySelectorAll(sel)) {
    if (!shown(box)) continue;
    const kids = [...box.children].filter(k => shown(k) && getComputedStyle(k).position !== 'absolute').map(k => ({ el: k as Element, ...visible(k, root) })).filter(k => area(k.box) > 0);
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) if (hit(kids[i].box, kids[j].box) && !allow(kids[i].el, kids[j].el)) overlap.push(`줄 ${name(kids[i].el)} × ${name(kids[j].el)}`);
    for (const k of kids) { const kid = [...k.el.children].filter(x => shown(x)); for (const x of kid) { const xb = boxOf(x); if (!clips(k.el) && (xb.b > boxOf(k.el).b + 2 || xb.t < boxOf(k.el).t - 2) && getComputedStyle(x).position !== 'absolute') { overlap.push(`삐져나옴 ${name(x)} ⊄ ${name(k.el)}`); break; } } }
  }
  // 글자 덩어리끼리 · 글자 덩어리와 단추/also 의 겹침(보이는 것만 · 서로 품은 것은 뺌)
  if (opt.texts?.length) {
    const texts = [...new Set(opt.texts.flatMap(sel => [...document.querySelectorAll(sel)]))].filter(e => shown(e) && area(boxOf(e)) > 0);
    for (let i = 0; i < texts.length; i++) {
      const a = boxOf(texts[i]);
      if (a.l < screen.l || a.t < screen.t || a.r > screen.r || a.b > screen.b) out.push(`글 ${name(texts[i])}`);
      for (let j = i + 1; j < texts.length; j++) if (!allow(texts[i], texts[j]) && hit(a, boxOf(texts[j]))) overlap.push(`글 ${name(texts[i])} × ${name(texts[j])}`);
      for (const v of vis) if (!texts.includes(v.el) && !allow(texts[i], v.el) && area(v.box) > 0 && hit(a, v.box)) overlap.push(`글 ${name(texts[i])} × ${name(v.el)}`);
    }
  }
  // 단추 사이 간격
  if (opt.gap) {
    const gs = [...document.querySelectorAll(opt.gap.sel)].filter(e => shown(e) && area(boxOf(e)) > 0);
    for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) {
      const a = boxOf(gs[i]), b = boxOf(gs[j]); if (allow(gs[i], gs[j])) continue;
      const dx = Math.max(a.l, b.l) - Math.min(a.r, b.r), dy = Math.max(a.t, b.t) - Math.min(a.b, b.b);   // 음수 = 그 축으로 겹침(나란히 놓임)
      const d = dx < 0 && dy < 0 ? -1 : dx < 0 ? dy : dy < 0 ? dx : Math.sqrt(dx * dx + dy * dy);
      if (d >= 0 && d < opt.gap.min - 0.5) overlap.push(`좁음 ${name(gs[i])} ↔ ${name(gs[j])}: ${Math.round(d)}px`);
    }
  }
  return { out, small, overlap: [...new Set(overlap)], scroll };
}

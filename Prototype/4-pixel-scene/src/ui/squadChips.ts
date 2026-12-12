// 분대 칩(Round 17, 제제 2026-10-25 «전장 유닛 클릭 + 전장 분대 아이콘·전선 칩 두 방식») — Q 분대 선택 상태를 보여 주고 누르면 고른다.
//   · 패널 줄(SquadRow): 명령 UI 위쪽에 아군 분대마다 칩 하나(«분대 1 · 검·방패 24») + «자동» 초기화 칩. 클릭 = 그 분대만 · Shift+클릭 = 넣기/빼기(마우스 이벤트의 shiftKey 를 그대로 넘긴다 — 방어 키와 겹치지 않게 게임 층이 Q 모드에선 방어를 안 보냄).
//   · 전장 칩(SquadField): 분대 한가운데 머리 위 작은 표(DOM) — 게임 층이 locate(si) 로 화면 px 를 준다(UI 는 three.js 를 모른다). Q 정지 중에만 보인다.
// 상태(서로 달라야 함 — 제제 3-5): sel(선택·직접 지휘 가능) · far(선택했지만 지금 반경 밖 — 명령은 안 가고 선택은 유지) · auto(자동 포함) · lead(부관 위임 중 — 자동에서 빠짐, 직접 고르면 위임이 풀린다) · off(그 밖).
// 시뮬 상태를 읽기만 한다(타입만 가져옴) — 분대 요약·선택 집합은 게임 층(세션)이 계산해 ctx 로 넘긴다.
import type { World } from '../sim/types.ts';
import type { SquadPick, SquadView } from '../sim/squads.ts';
import { h, setStyle, setText, toggle } from './dom.ts';

export type SquadCtx = { views: SquadView[]; sel: number[] | null; pick: SquadPick | null; locate: (si: number) => { x: number; y: number } | null; radius: number };
export type SquadActions = { squad(si: number, add: boolean): void; squadReset(): void };

/** 병종 표시 이름(화면용 — 시뮬은 안 읽음): classes 표의 이름이 있으면 그것, 없으면 병종 키의 우리말. */
export function squadTypeName(w: World, type: string): string {
  const ut = w.rules.unitTypes[type], cls = ut?.cls ? w.rules.classes?.[ut.cls]?.name : undefined; if (cls) return cls;
  return ({ soldier: '검·방패', archer: '궁수', spearman: '창병', sorceressSoldier: '소서리스' } as Record<string, string>)[type] ?? type;
}
/** 칩 상태 한 낱말(패널 줄·전장 칩·시험이 같은 글을 쓴다). */
export function squadState(v: SquadView, ctx: SquadCtx): 'sel' | 'far' | 'auto' | 'lead' | 'off' {
  const manual = !!ctx.sel, chosen = manual && ctx.sel!.includes(v.id);
  if (manual) return chosen ? (v.near ? 'sel' : 'far') : v.lead >= 0 ? 'lead' : 'off';
  return v.lead >= 0 ? 'lead' : v.near ? 'auto' : 'off';
}
export const SQUAD_STATE_TEXT: Record<ReturnType<typeof squadState>, string> = { sel: '명령 대상', far: '반경 밖 · 선택 유지', auto: '자동 포함', lead: '부관 위임 중', off: '' };

type Chip = { el: HTMLButtonElement; name: HTMLElement; st: HTMLElement };

export class SquadRow {
  readonly root: HTMLElement; private chips = new Map<number, Chip>(); private autoBtn: HTMLButtonElement; private act: SquadActions;
  /** 시험용: 지금 보이는 칩 수 */
  count = 0;
  constructor(parent: HTMLElement, act: SquadActions) {
    this.act = act; this.root = h('div', 'sq-row for-tactic', parent); this.root.dataset.sqUi = '1';
    this.autoBtn = h('button', 'sq-chip sq-auto', this.root); h('b', '', this.autoBtn, '자동'); h('small', '', this.autoBtn, '초기화'); this.autoBtn.dataset.sqReset = '1';
    this.autoBtn.onclick = () => act.squadReset();
  }
  update(w: World, ctx: SquadCtx | undefined): void {
    toggle(this.root, 'on', !!ctx); this.count = 0; if (!ctx) { for (const c of this.chips.values()) setStyle(c.el, 'display', 'none'); return; }
    const seen = new Set<number>();
    for (const v of ctx.views) {
      seen.add(v.id); let c = this.chips.get(v.id);
      if (!c) {
        const el = h('button', 'sq-chip', this.root); el.dataset.squad = String(v.id); el.dataset.sqUi = '1';
        const name = h('b', '', el, ''), st = h('small', '', el, '');
        el.onclick = ev => this.act.squad(Number(el.dataset.squad), ev.shiftKey);
        c = { el, name, st }; this.chips.set(v.id, c); this.autoBtn.before(el);   // «자동» 칩은 늘 맨 뒤
      }
      const state = squadState(v, ctx);
      setStyle(c.el, 'display', ''); setText(c.name, `분대 ${v.id + 1} · ${squadTypeName(w, v.type)} ${v.alive}`); setText(c.st, state === 'lead' ? `위임 · 부관 ${v.lead + 1}` : SQUAD_STATE_TEXT[state]);
      for (const k of ['sel', 'far', 'auto', 'lead', 'off'] as const) toggle(c.el, k, k === state);
      c.el.dataset.state = state; this.count++;
    }
    for (const [si, c] of this.chips) if (!seen.has(si)) setStyle(c.el, 'display', 'none');
    toggle(this.autoBtn, 'on', !!ctx.sel); this.autoBtn.disabled = !ctx.sel;
  }
}

export class SquadField {
  readonly root: HTMLElement; private marks = new Map<number, Chip>(); private act: SquadActions;
  count = 0;
  constructor(parent: HTMLElement, act: SquadActions) { this.act = act; this.root = h('div', 'sq-layer', parent); this.root.dataset.sqUi = '1'; }
  update(w: World, ctx: SquadCtx | undefined): void {
    this.count = 0;
    if (!ctx) { for (const m of this.marks.values()) setStyle(m.el, 'display', 'none'); return; }
    const seen = new Set<number>(); const placed: { x: number; y: number; w: number; h: number }[] = [];   // 겹치는 표는 위로 쌓는다(한 줄에 분대가 여럿 서면 겹침 — EdgeMarkers 와 같은 방식)
    for (const v of ctx.views) {
      seen.add(v.id); let m = this.marks.get(v.id);
      if (!m) {
        const el = h('button', 'sq-field', this.root); el.dataset.squad = String(v.id); el.dataset.sqUi = '1'; el.dataset.pickKind = 'squad-chip';
        const name = h('b', '', el, ''), st = h('small', '', el, '');
        el.onclick = ev => this.act.squad(Number(el.dataset.squad), ev.shiftKey);
        m = { el, name, st }; this.marks.set(v.id, m);
      }
      const at = ctx.locate(v.id); if (!at) { setStyle(m.el, 'display', 'none'); continue; }
      const state = squadState(v, ctx);
      setStyle(m.el, 'display', 'flex'); setText(m.name, `${v.id + 1}`); setText(m.st, `${squadTypeName(w, v.type)} ${v.alive}`);
      for (const k of ['sel', 'far', 'auto', 'lead', 'off'] as const) toggle(m.el, k, k === state);
      m.el.dataset.state = state;
      const bw = m.el.offsetWidth || 70, bh = m.el.offsetHeight || 26; let y = at.y;
      for (let pass = 0; pass < placed.length; pass++) for (const p of placed) if (Math.abs(p.x - at.x) < (p.w + bw) / 2 + 4 && y > p.y - p.h && y - bh < p.y) y = p.y - p.h - 4;
      placed.push({ x: at.x, y, w: bw, h: bh });
      setStyle(m.el, 'transform', `translate(${at.x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`); this.count++;
    }
    for (const [si, m] of this.marks) if (!seen.has(si)) setStyle(m.el, 'display', 'none');
  }
}

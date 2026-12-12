// 아레나 «지시 반응»([전투] 다듬기 2026-11-16 ⚑ — 노하우 E절 «끼어들기를 누르면 화면에 누구에게 어떤 효과인지 즉시 표시» · 확정 원리 «성향은 선택만 기울인다»):
//   팀 방침(공격형·방어형·유연형)을 바꾼 순간부터 잠깐(windowSec) 동안, 내 기사 한 명 한 명이 «그래서 무엇을 바꿨나»를 시뮬이 이미 내는 이벤트(intent)만 읽어 가른다. 순수(DOM·three 없음 — Node 시험).
//   · 누른 그 틱: 살아 있는 내 기사 전원 = 지시를 받은 사람(발밑 고리 — 화면 층이 그린다).
//   · 그 뒤 windowSec 안에 의도(모드·이유)가 바뀐 기사 = «바꿨다»(새 의도의 글) · 표적만 바뀐 기사 = «표적 바꿈» · 끝까지 안 바뀐 기사 = «그대로»(성향·임무대로 하던 일을 계속).
//   같은 지시에도 기사마다 반응이 다른 것이 곧 성향이다 — 화면은 판단 결과를 옮길 뿐, 반응을 지어내지 않는다.
// 시뮬은 읽기만(★9): 이벤트(teamTactic · intent · death). 외침 3종은 이 시뮬에 아직 규칙이 없다(판단 명세 «외침 없음») — 들어오면 같은 틀로 받는다(kind).
import type { SimEvent, World } from '../sim/types.ts';
import { arenaKnights } from '../sim/arena.ts';
import { secToTicks } from '../sim/time.ts';

export type OrderCfg = { windowSec: number; showSec: number };
/** 기사 하나의 반응: kind = changed(의도가 바뀜) · retarget(표적만 바뀜) · keep(그대로) */
export type OrderReact = { id: number; t: number; kind: 'changed' | 'retarget' | 'keep'; mode: string; reason: string };
/** 지시 하나: t = 누른 틱 · tactic = 방침 열쇠 · ids = 그 순간 살아 있던 내 기사 */
export type OrderStart = { t: number; tactic: string; ids: number[] };
export type OrderOut = { started: OrderStart | null; reacts: OrderReact[] };

type K = { mode: string; reason: string; target: number; alive: boolean };

export class OrderTracker {
  readonly cfg: OrderCfg;
  /** 이번 판에 받은 지시 수 · 반응 기록(시험·결과용) */
  orders: OrderStart[] = [];
  reacts: OrderReact[] = [];
  private ks = new Map<number, K>();
  private open: { start: OrderStart; until: number; before: Map<number, K>; done: Set<number> } | null = null;
  constructor(cfg: OrderCfg) { this.cfg = cfg; }

  begin(w: World): void {
    this.orders = []; this.reacts = []; this.ks.clear(); this.open = null;
    for (const u of arenaKnights(w, 0)) this.ks.set(u.id, { mode: 'engage', reason: 'nearest', target: u.target, alive: u.state !== 'dead' });
  }

  /** 이번 프레임 이벤트(순서 그대로) + 지금 틱 → 새 지시 · 새 반응. */
  feed(events: readonly SimEvent[], now: number): OrderOut {
    const out: OrderOut = { started: null, reacts: [] };
    for (const e of events) {
      this.close(e.t, out);
      if (e.type === 'teamTactic') {
        if (e.team !== 0) continue;
        if (this.open) this.flush(e.t, out);
        const ids = [...this.ks].filter(([, k]) => k.alive).map(([id]) => id);
        const start: OrderStart = { t: e.t, tactic: e.tactic, ids };
        this.open = { start, until: e.t + secToTicks(this.cfg.windowSec), before: new Map(ids.map(id => [id, { ...this.ks.get(id)! }])), done: new Set() };
        this.orders.push(start); out.started = start;
      } else if (e.type === 'intent') {
        const k = this.ks.get(e.id); if (!k) continue;
        const o = this.open, b = o?.before.get(e.id);
        if (o && b && !o.done.has(e.id)) {
          const kind = e.mode !== b.mode || e.reason !== b.reason ? 'changed' : e.target !== b.target ? 'retarget' : null;
          if (kind) { o.done.add(e.id); this.push({ id: e.id, t: e.t, kind, mode: e.mode, reason: e.reason }, out); }
        }
        k.mode = e.mode; k.reason = e.reason; k.target = e.target;
      } else if (e.type === 'death') { const k = this.ks.get(e.id); if (k) { k.alive = false; this.open?.done.add(e.id); } }
    }
    this.close(now, out);
    return out;
  }
  /** 지금 떠 있어야 할 반응(showSec 동안). */
  live(now: number): OrderReact[] { const T = secToTicks(this.cfg.showSec); return this.reacts.filter(r => now - r.t >= 0 && now - r.t < T); }

  private push(r: OrderReact, out: OrderOut): void { this.reacts.push(r); out.reacts.push(r); }
  /** 창이 닫힐 때: 아직 반응이 없는(살아 있는) 기사 = «그대로». */
  private close(t: number, out: OrderOut): void { if (this.open && t >= this.open.until) this.flush(this.open.until, out); }
  private flush(t: number, out: OrderOut): void {
    const o = this.open; if (!o) return; this.open = null;
    for (const id of o.start.ids) { if (o.done.has(id)) continue; const k = this.ks.get(id); if (!k || !k.alive) continue; this.push({ id, t, kind: 'keep', mode: k.mode, reason: k.reason }, out); }
  }
}

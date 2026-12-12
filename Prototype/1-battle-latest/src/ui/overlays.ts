// 화면 위 표시 — 중요 유닛의 머리 위 HP·체간 막대(일반 병사 없음, 제제 결정 11)와 피해 숫자(예산 제한).
// 화면 좌표는 게임 층이 View 의 투영으로 계산해 넘긴다(UI 는 three.js 를 모른다).
// 피해 숫자는 «전투 표현» → 시뮬 시간(틱)으로 떠오른다: 전법 정지 중엔 그 자리에 멈춘다.
import { h, setStyle } from './dom.ts';
import { ticksToSec } from '../sim/time.ts';

type Pop = { el: HTMLElement; born: number; x: number; y: number; on: boolean };
type Bubble = { el: HTMLElement; id: number; born: number; dur: number; on: boolean; seq: number };
/** 유닛 id → 그 유닛 머리 위 화면 좌표(없으면 null) — 게임 층이 투영해서 넘긴다. */
export type Locate = (id: number) => { x: number; y: number } | null;

export class Overlays {
  private layer: HTMLElement; private bars = new Map<number, { el: HTMLElement; hp: HTMLElement; po: HTMLElement; sh: HTMLElement; shb: HTMLElement }>(); private pops: Pop[] = [];
  private budget = 6; private lastTick = 0; private bubbles: Bubble[] = []; private rings = new Map<number, HTMLElement>();
  /** 말풍선을 기준점보다 더 올리는 px(아레나: 머리 위 판(의도 그림·성향 꼬리표) 위로 — 게임 층이 view.arena.heads.bubblePx 를 넣는다 · 무쌍 0) */
  liftPx = 0;
  private bubbleSeq = 0;
  constructor(parent: HTMLElement, poolSize = 40) {
    this.layer = h('div', 'overlays', parent);
    for (let i = 0; i < poolSize; i++) { const el = h('div', 'pop', this.layer); el.style.display = 'none'; this.pops.push({ el, born: 0, x: 0, y: 0, on: false }); }
    for (let i = 0; i < 8; i++) { const el = h('div', 'bubble', this.layer); el.style.display = 'none'; this.bubbles.push({ el, id: -1, born: 0, dur: 0, on: false, seq: 0 }); }
  }
  /** 머리 위 막대 — id 별로 재사용. 화면 밖이면 null 을 넘겨 숨긴다. */
  /** shield = 보호막 / 최대 체력 비율(Round 10 A-4): 0 이면 보조 막대 숨김. 체력 막대 길이는 건드리지 않는다(체력 115/100 처럼 오해하지 않게 — 별도 하늘색 막대). */
  bar(id: number, at: { x: number; y: number } | null, hp: number, posture: number, enemy: boolean, shield = 0): void {
    let b = this.bars.get(id);
    if (!b) { const el = h('div', 'head-bar' + (enemy ? ' enemy' : ''), this.layer); const hpb = h('div', 'bar hp', el); const pob = h('div', 'bar po', el); const shb = h('div', 'bar sh', el); b = { el, hp: h('i', '', hpb), po: h('i', '', pob), sh: h('i', '', shb), shb }; this.bars.set(id, b); }
    if (!at || hp <= 0) { setStyle(b.el, 'display', 'none'); return; }
    setStyle(b.el, 'display', 'block'); setStyle(b.el, 'transform', `translate(${(at.x - 24).toFixed(0)}px, ${(at.y - 12).toFixed(0)}px)`);
    setStyle(b.hp, 'width', `${(hp * 100).toFixed(0)}%`); setStyle(b.po, 'width', `${(posture * 100).toFixed(0)}%`);
    setStyle(b.shb, 'display', shield > 0 ? 'block' : 'none'); if (shield > 0) setStyle(b.sh, 'width', `${(Math.min(1, shield) * 100).toFixed(0)}%`);
  }
  /** 피해 숫자 — 초당 30개·동시 6개 예산(CARRY 실측 패턴). big 은 예산 무시. */
  pop(tick: number, at: { x: number; y: number } | null, text: string, cls: string, big = false, salt = 0): void {
    if (!at) return;
    const jx = ((salt * 37) % 29) - 14, jy = ((salt * 53) % 17) - 8;   // 같은 자리 숫자 겹침 방지(유닛 번호로 정해지는 흩어짐 — 표현 전용)
    this.budget = Math.min(6, this.budget + (tick - this.lastTick) * 0.5); this.lastTick = tick;
    if (!big && this.budget < 1) return; if (!big) this.budget -= 1;
    let p = this.pops.find(q => !q.on); if (!p) p = this.pops.reduce((a, b) => (a.born < b.born ? a : b));
    p.on = true; p.born = tick; p.x = at.x + jx; p.y = at.y + jy; p.el.textContent = text; p.el.className = 'pop ' + cls; p.el.style.display = 'block';
  }
  /** 말풍선(명령한 사람 머리 위 — 제제 지휘 경험 개편 12 ①). 같은 유닛의 앞 말풍선은 바꿔 쓴다. durTicks = 시뮬 틱(정지 중엔 멈춤).
   *  자리를 잡기 전(다음 update 전)엔 숨겨 둔다 — 표현 동기화 뒤에 만든 말풍선(아레나 읽힘 층)이 한 프레임 화면 왼쪽 위 구석(0,0)에 보이지 않게(2026-11-02 검토 반영). */
  bubble(tick: number, id: number, text: string, cls: string, durTicks = 84): void {
    let b = this.bubbles.find(q => q.on && q.id === id) ?? this.bubbles.find(q => !q.on);
    if (!b) b = this.bubbles.reduce((a, c) => (a.born < c.born ? a : c));
    b.on = true; b.id = id; b.born = tick; b.dur = durTicks; b.seq = ++this.bubbleSeq; b.el.textContent = text; b.el.className = 'bubble ' + cls; b.el.style.display = 'block'; b.el.style.visibility = 'hidden'; b.el.dataset.id = String(id);
  }
  private tags = new Map<number, HTMLElement>();
  /** 유닛 머리 위 작은 임무 글자(밤 작업 후보 «부관 임무 표시»). at = null 이면 숨김. */
  tag(id: number, at: { x: number; y: number } | null, text: string, cls: string): void {
    let el = this.tags.get(id); if (!el) { el = h('div', 'unit-tag', this.layer); this.tags.set(id, el); }
    if (!at) { el.style.display = 'none'; return; }
    el.className = 'unit-tag ' + cls; el.style.display = 'block'; el.textContent = text; el.style.transform = `translate(${at.x.toFixed(0)}px, ${at.y.toFixed(0)}px) translate(-50%, -100%)`;
  }
  private fronts = new Map<string, HTMLElement>();
  /** 전선 상태 칩(밤 작업 후보 «전선 상태 · 가장자리»): where = top|bottom, state = push|hold|lose, text. null 이면 숨김. */
  /** extra = 병력 비교 표시(화면 전용 판정): 'danger'(열세) · 'adv'(우세) · '' */
  front(where: 'top' | 'bottom', state: 'push' | 'hold' | 'lose' | null, text = '', extra = ''): void {
    let el = this.fronts.get(where); if (!el) { el = h('div', 'front-chip ' + where, this.layer); this.fronts.set(where, el); }
    if (!state) { el.style.display = 'none'; return; }
    el.className = 'front-chip ' + where + ' ' + state + (extra ? ' ' + extra : ''); el.style.display = 'flex'; el.textContent = text;
  }
  private bannerBox: HTMLElement | null = null;
  /** 상단 중앙 전황 배너(Round 21): 기사급 전장 이탈 — 여러 개면 아래로 쌓이고 3.2초 뒤 사라진다(실제 시간, DOM 애니메이션). */
  banner(text: string, cls: string, ms = 3200): void {   // ms = 유지 시간(실제 시간 — 적 필살기 연출은 2초, Round 21 피드백)
    if (!this.bannerBox) { this.bannerBox = h('div', 'banner-box', this.layer); }
    const el = h('div', 'banner ' + cls, this.bannerBox); el.textContent = text;
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, ms);
  }
  /** 그 유닛의 cls 말풍선을 바로 내린다(예: 적 강공격이 취소되면 «!»). */
  dropBubble(id: number, cls: string): void { for (const b of this.bubbles) if (b.on && b.id === id && b.el.classList.contains(cls)) { b.on = false; b.el.style.display = 'none'; } }
  /** 원형 진행도(통솔 준비 — 3단계). at = null 이면 숨김. frac = 0~1. */
  progress(id: number, at: { x: number; y: number } | null, frac: number): void {
    let el = this.rings.get(id);
    if (!el) { el = h('div', 'lead-ring', this.layer); this.rings.set(id, el); }
    if (!at || frac <= 0) { el.style.display = 'none'; return; }
    el.style.display = 'block'; el.style.transform = `translate(${at.x.toFixed(0)}px, ${at.y.toFixed(0)}px) translate(-50%, -100%)`;
    el.style.background = `conic-gradient(#c9a8ff ${(Math.min(1, frac) * 360).toFixed(0)}deg, rgba(255,255,255,.18) 0)`;
  }
  private castBars = new Map<number, { el: HTMLElement; fill: HTMLElement }>();
  /** 수평 캐스팅 막대(Round 27, 제제 «원형 말고 아이보리색 바» — 필살기 준비 보라 고리와 구별). frac = 시뮬 진행률 0~1(화면이 시간을 따로 재지 않는다). color = 기술별 데이터(없으면 아이보리). at = null 이면 숨김. */
  castBar(id: number, at: { x: number; y: number } | null, frac: number, color = '#fff1c2'): void {
    let b = this.castBars.get(id);
    if (!b) { const el = h('div', 'cast-bar', this.layer); const fill = h('i', '', el); b = { el, fill }; this.castBars.set(id, b); }
    if (!at || frac <= 0) { b.el.style.display = 'none'; return; }
    b.el.style.display = 'block'; b.el.style.transform = `translate(${at.x.toFixed(0)}px, ${at.y.toFixed(0)}px) translate(-50%, -100%)`;
    setStyle(b.fill, 'width', `${(Math.min(1, frac) * 100).toFixed(1)}%`); setStyle(b.fill, 'background', color); setStyle(b.el, 'border-color', color);
  }
  /** tick = 시뮬 틱(정지 중엔 그대로 → 숫자도 멈춤). locate = 말풍선 주인 머리 위 화면 좌표. */
  update(tick: number, locate?: Locate): void {
    // 겹침 풀기(2차 2026-11-16 — 화면만 · 시뮬 무관): 먼저 난 말풍선(궁극기 쓴 기사)은 제자리, 뒤에 난 것(호응 기사 — 참여 순서)은 겹치는 말풍선 위로 쌓는다(원리 3절 «참여 순서대로 쌓임» · 1초 층 «읽힘»)
    const placed: { l: number; r: number; t: number; b: number }[] = [];
    // 피해 숫자 자리도 «놓인 것»으로 셈(2026-11-30 — 막기 · 대시 말풍선이 피해 숫자를 덮지 않게: 겹치면 말풍선을 숫자 위로 올림 · 숫자는 그대로)
    for (const p of this.pops) if (p.on) { const age = ticksToSec(tick - p.born); if (age <= 0.8) { const y = p.y - 18 - age * 40, pw = p.el.offsetWidth || 24, ph = p.el.offsetHeight || 16; placed.push({ l: p.x - 2, r: p.x + pw + 2, t: y - 2, b: y + ph + 2 }); } }
    for (const b of [...this.bubbles].sort((p, q) => p.seq - q.seq)) {
      if (!b.on) continue;
      const age = tick - b.born, at = locate ? locate(b.id) : null;
      if (age > b.dur || !at) { if (age > b.dur) b.on = false; b.el.style.display = 'none'; continue; }
      b.el.style.display = 'block'; b.el.style.visibility = '';
      const w = b.el.offsetWidth, hgt = b.el.offsetHeight, x = at.x;
      let y = at.y - 8 - this.liftPx - Math.min(6, age * 0.5);
      for (let moved = true, guard = 0; moved && guard < 8; guard++) {
        moved = false;
        for (const o of placed) if (x - w / 2 < o.r && x + w / 2 > o.l && y - hgt < o.b && y > o.t) { y = o.t - 2; moved = true; }
      }
      placed.push({ l: x - w / 2, r: x + w / 2, t: y - hgt, b: y });
      b.el.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`;
      b.el.style.opacity = String(Math.min(1, (b.dur - age) / 15));
    }
    for (const p of this.pops) {
      if (!p.on) continue;
      const age = ticksToSec(tick - p.born); if (age > 0.8) { p.on = false; p.el.style.display = 'none'; continue; }
      p.el.style.transform = `translate(${p.x.toFixed(0)}px, ${(p.y - 18 - age * 40).toFixed(0)}px)`; p.el.style.opacity = String(1 - Math.max(0, age - 0.5) / 0.3);
    }
  }
  clear(): void { for (const b of this.bars.values()) b.el.remove(); this.bars.clear(); for (const p of this.pops) { p.on = false; p.el.style.display = 'none'; } for (const b of this.bubbles) { b.on = false; b.el.style.display = 'none'; } for (const r of this.rings.values()) r.style.display = 'none'; for (const c of this.castBars.values()) c.el.style.display = 'none'; for (const f of this.fronts.values()) f.style.display = 'none'; for (const t of this.tags.values()) t.style.display = 'none'; }
}

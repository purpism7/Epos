// 아레나 전투 기록 줄 · 손맛 순간 배너(v0 화면 2단계 — 지시서 3-9 · 경험 대장 2-7 J-1):
//   기록 줄 = 오른쪽 위(소리·성능·편성 단추 아래) 최근 줄(낮은 화면은 더 적게 — 게임 층이 고름) — 줄마다 [그림] 시각 글 · 팀 색 띠(아군 파랑 · 적 빨강) · 손맛 순간 줄은 금색 강조.
//   머리 위 판이 기록 줄 밑에 오면 흐리게(fadeLog — 게임 층이 겹침을 판단, 검토 반영 2026-11-02: 경기장 먼 쪽 오른편을 덮었음).
//   배너 = 위 가운데(타이머 아래) 큰 그림 + 제목(«쓸어버림!» 등) + 누가 — 팀 색 테두리, 잠깐 뒤 사라진다(실제 시간 — UI 알림).
//   9단계: 연계 배너는 front(앞지르기) — 떠 있는 배너를 바로 내리고 뜬다(«트리거 → 호응»이 늦게 보이지 않게 · 한 번에 하나는 그대로).
//   같은 프레임의 순간 여럿 = 배너 하나(첫 순간이 크게, 나머지는 옆에 작은 그림) · 한꺼번에 max 개까지 — 넘치면 **뒤의 것은 기다렸다가** 앞 배너가 내려간 뒤 뜬다(8단계 1초 층 2026-11-03: 한 번에 하나 · 겹치면 둘 다 안 읽힘).
//   기록 줄은 뜬 뒤 fadeSec 초에 사라진다(CSS 애니메이션 — 새 줄이 오면 줄을 다시 그리므로 다시 뜬다).
// UI 층 — 시뮬을 모른다: 게임 층이 만든 줄(글·그림 이름·팀)만 받는다. 적 팀 줄의 방향 있는 그림은 좌우를 뒤집는다.
import { h } from './dom.ts';
import { iconSvg } from './arenaIcons.ts';

export type FeedRow = { time: string; icon: string; team: number; text: string; hot: boolean };
/** cls = 덧붙일 모양 이름(9단계: 연계 배너 'combo' · 특화 짝 'combo special') */
export type FeedBanner = { icon: string; title: string; sub: string; team: number; cls?: string };
export type FeedRect = { x0: number; y0: number; x1: number; y1: number };

export class ArenaFeed {
  readonly log: HTMLElement;
  private bannerBox: HTMLElement;
  private shown = '';
  private rect: FeedRect | null = null;
  private rectDirty = true;
  /** 기다리는 배너(앞 배너가 내려가면 차례로) · 시험용: 지금 기다리는 수 */
  private queue: { items: FeedBanner[]; sec: number }[] = [];
  get queued(): number { return this.queue.length; }
  private fadeSec = -1;
  /** 기록 줄이 사라지는 초(실제 시간 — CSS 변수 --fade) */
  setFade(sec: number): void { if (this.fadeSec !== sec) { this.fadeSec = sec; this.log.style.setProperty('--fade', `${sec}s`); } }
  constructor(parent: HTMLElement) {
    this.log = h('div', 'ar-log hidden', parent);
    this.bannerBox = h('div', 'ar-moments', parent);
    window.addEventListener('resize', () => { this.rectDirty = true; });
  }
  /** 기록 줄(최근 것이 아래) — 바뀔 때만 다시 그린다. */
  setRows(rows: readonly FeedRow[]): void {
    const key = rows.map(r => `${r.time}|${r.text}`).join('\n'); if (key === this.shown) return; this.shown = key; this.rectDirty = true;
    this.log.replaceChildren();
    rows.forEach((r, i) => {
      const row = h('div', 'ar-log-row ' + (r.team === 0 ? 'ally' : r.team === 1 ? 'enemy' : 'both') + (r.hot ? ' hot' : '') + (i === rows.length - 1 ? ' new' : ''), this.log);
      row.dataset.item = 'log';
      const ic = h('i', 'ar-log-ico', row); ic.innerHTML = iconSvg(r.icon, r.team === 1); ic.dataset.cue = 'icon';
      h('small', 'ar-log-time', row, r.time);
      h('span', 'ar-log-text', row, r.text);
    });
  }
  /** 지금 보이는 금색(손맛 순간) 줄 수 — 시험용. */
  hotRows(): number { return this.log.classList.contains('hidden') ? 0 : this.log.querySelectorAll('.ar-log-row.hot').length; }
  showLog(on: boolean): void { if (this.log.classList.contains('hidden') === on) { this.log.classList.toggle('hidden', !on); this.rectDirty = true; } }
  /** 기록 줄의 화면 사각형(px) — 줄이 바뀌거나 창 크기가 바뀔 때만 다시 잰다(매 프레임 배치 읽기를 피함). 숨김·빈 줄 = null. */
  logRect(): FeedRect | null {
    if (this.rectDirty) {
      this.rectDirty = false;
      const r = this.log.classList.contains('hidden') || !this.log.childElementCount ? null : this.log.getBoundingClientRect();
      this.rect = r && r.width > 0 ? { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom } : null;
    }
    return this.rect;
  }
  /** 머리 위 판이 밑에 있으면 흐리게(opacity = 흐릴 때 투명도). */
  fadeLog(on: boolean, opacity: number): void {
    if (this.log.classList.contains('under') !== on) { this.log.classList.toggle('under', on); this.log.style.setProperty('--under', String(opacity)); }
  }
  /** 손맛 순간 배너(sec 초 뒤 사라짐 — 여럿이면 아래로 쌓임): items = 같은 프레임의 순간들(첫 것이 크게, 나머지는 옆에 작은 그림) · max = 한꺼번에 보이는 배너 수. */
  banner(items: readonly FeedBanner[], sec: number, max = 1, front = false): void {
    const b = items[0]; if (!b) return;
    const live = Array.from(this.bannerBox.querySelectorAll('.ar-moment:not(.out)'));
    if (live.length >= Math.max(1, max)) {
      if (!front) { this.queue.push({ items: [...items], sec }); return; }
      // front(9단계 — 연계 배너): 기다리지 않는다 — 떠 있는 배너를 바로 내리고 띄운다(한 번에 하나는 그대로 · 기다리던 다른 배너는 이 배너 뒤에)
      for (const el of live) { el.classList.add('out'); setTimeout(() => el.remove(), 350); }
    }
    this.showBanner(items, sec);
  }
  private showBanner(items: readonly FeedBanner[], sec: number): void {
    const b = items[0]; if (!b) return;
    const el = h('div', 'ar-moment ' + (b.team === 0 ? 'ally' : 'enemy') + (b.cls ? ' ' + b.cls : ''), this.bannerBox); el.dataset.item = 'moment';
    const ic = h('i', 'ar-moment-ico', el); ic.innerHTML = iconSvg(b.icon); ic.dataset.cue = 'icon';
    const tx = h('div', 'ar-moment-text', el); h('b', '', tx, b.title); h('small', '', tx, b.sub);
    if (items.length > 1) {
      const more = h('div', 'ar-moment-more', el);
      for (const x of items.slice(1)) { const mi = h('i', 'ar-moment-mini ' + (x.team === 0 ? 'ally' : 'enemy'), more); mi.innerHTML = iconSvg(x.icon); mi.title = `${x.title} ${x.sub}`; mi.dataset.cue = 'icon'; }
    }
    setTimeout(() => {
      // 앞질러 내려간 배너(front 가 밀어냄)·지워진 배너는 대기열을 건드리지 않는다(밀어낸 배너가 끝날 때 다음 것을 띄운다)
      if (!el.isConnected || el.classList.contains('out')) return;
      el.classList.add('out'); setTimeout(() => el.remove(), 350);
      const next = this.queue.shift(); if (next) this.showBanner(next.items, next.sec);
    }, Math.max(200, sec * 1000));
  }
  clear(): void { this.log.replaceChildren(); this.shown = ''; this.rectDirty = true; this.bannerBox.replaceChildren(); this.queue.length = 0; this.fadeLog(false, 1); }
  hide(): void { this.log.classList.add('hidden'); this.rectDirty = true; this.bannerBox.replaceChildren(); this.queue.length = 0; this.fadeLog(false, 1); }
}

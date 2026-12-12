// 결과 화면 — 승패·시간·생존 수 + 다시(같은 시드) · 새 시드 · 리플레이 기록 내려받기.
import type { BattleResult } from '../sim/types.ts';
import { h } from './dom.ts';
import { ticksToSec } from '../sim/time.ts';

export class ResultPanel {
  readonly root: HTMLElement; private title: HTMLElement; private body: HTMLElement; private list: HTMLElement;
  constructor(parent: HTMLElement, act: { again(): void; reseed(): void; saveReplay(): void; home?: { label: string; go(): void } }) {
    this.root = h('div', 'result hidden', parent);
    const card = h('div', 'result-card', this.root);
    this.title = h('h2', '', card); this.body = h('p', '', card); this.list = h('ul', 'result-list', card);
    const row = h('div', 'result-row', card);
    // 영지에서 나온 출격(추측판 2026-11-16): «영지로»가 맨 앞 · 금색(이 창의 한 곳)
    if (act.home) { const hb = h('button', 'ar-start result-home', row, act.home.label); const go = act.home.go; hb.onclick = () => go(); }
    const a = h('button', 'btn', row, '다시 (같은 시드)'); a.onclick = () => act.again();
    const b = h('button', 'btn', row, '새 전투 (새 시드)'); b.onclick = () => act.reseed();
    const c = h('button', 'btn', row, '리플레이 기록 저장'); c.onclick = () => act.saveReplay();
  }
  /** lines = 전투 기록 집계(게임 층 BattleStats, 사실만 — 제제 2026-10-17 D). 없으면 옛 한 줄만. */
  show(r: BattleResult, extra: string, lines: readonly string[] = []): void {
    this.title.textContent = r.outcome === 'win' ? '승리' : r.outcome === 'lose' ? '패배' : '시간 종료';
    const rout = r.rout === undefined ? '' : r.rout === 1 ? `적 군세 붕괴 — 잔존 ${r.enemyAlive}명 패주 · ` : `아군 군세 붕괴 — 잔존 ${r.allyAlive}명 패주 · `;   // 군세 0 종료(Round 21 D)
    this.body.textContent = `${rout}${ticksToSec(r.tick).toFixed(1)}초 · 아군 ${r.allyAlive} 생존 · 적 ${r.enemyAlive} 생존 · ${extra}`;
    this.list.replaceChildren(); for (const l of lines) h('li', '', this.list, l); this.list.style.display = lines.length ? '' : 'none';
    this.root.classList.remove('hidden');
  }
  hide(): void { this.root.classList.add('hidden'); }
}

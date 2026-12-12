// 양측 경합형 전황 브로드캐스트(제제 Round 25 — 진삼국무쌍 오리진식): 상단 중앙 앵커, 아군 카드 = 왼쪽(파랑) · 적군 카드 = 오른쪽(빨강), 가운데 대각선 접합.
//   타임라인(제제 Round 26 A-05 «만족» — 유지): A 진입 0~0.22 → B 경합 ~1.05 → C 패배측 축소·암전 ~1.25 → D 유지 ~1.80 → E 패배측 대각 퇴장 ~2.20 → F 승리측 잔류 → 2.80 종료.
//   배경(Round 26 A-06): 상자 전체에 깔던 그림자(검은 밑바탕처럼 보임)를 없애고, 카드마다 겉 상자(.vs-side)에 그림자를 둔다 → 그림자가 카드의 사선 모양을 따라가고, 카드와 함께 등장·축소·퇴장·소멸한다(따로 남는 네모 없음).
//   단계 클래스는 p-clash/p-result/p-exit/p-end — ⚠ 옛 이름 result 가 결과 화면 .result(검은 반투명 전체 배경)와 겹쳐 «검은 밑바탕»이 깔렸다(Round 25 실측 원인).
//   승패·인물은 실제 death 이벤트(피해자·마지막 타격자)에서만. 공격자를 모르면 피해자 한 장만(경합을 지어내지 않음). 한 번에 하나(대기열).
import { h } from './dom.ts';

export type VsSide = { name: string; shape: string; sub?: string };
export type VsItem = { ally: VsSide | null; enemy: VsSide | null; loser: 'ally' | 'enemy'; cause?: string; single?: boolean };
export const VS_TIMELINE = { enter: 0.22, clash: 1.05, shrink: 1.25, hold: 1.80, exit: 2.20, end: 2.80 };   // 초(연구판 시험값 — 제제 A-05 «만족»으로 유지)

export class Broadcast {
  private root: HTMLElement; private busyUntil = 0; private queue: VsItem[] = []; private current: HTMLElement | null = null;
  portraitFor: ((shape: string, team: number) => string) | null = null;
  onClash: (() => void) | null = null; onResult: ((loser: 'ally' | 'enemy') => void) | null = null;
  constructor(layer: HTMLElement) { this.root = h('div', 'vs-root', layer); }
  push(item: VsItem): void { this.queue.push(item); }
  get pending(): number { return this.queue.length; }
  get showing(): boolean { return !!this.current; }
  /** 매 프레임(실제 시간). notBefore = 이 시각 전엔 시작하지 않음(시네마틱 끝 + 1초 — A-10, 2.8초에 합산하지 않음). */
  update(clock: number, notBefore: number): void {
    if (this.current || !this.queue.length || clock < notBefore || clock < this.busyUntil) return;
    const it = this.queue.shift()!; this.start(it, clock);
  }
  /** 카드 한 쪽 = 겉 상자(.vs-side: 그림자·축소·퇴장 애니메이션) 안에 사선 카드(.vs-card: 모양·색·글). */
  private side(side: VsSide | null, team: 0 | 1, loser: boolean, cause?: string): HTMLElement {
    const wrap = h('div', 'vs-side ' + (team === 0 ? 'ally' : 'enemy') + (loser ? ' loser' : ' winner'));
    const el = h('div', 'vs-card ' + (team === 0 ? 'ally' : 'enemy'), wrap);
    if (side) {
      const face = h('img', 'vs-face', el) as HTMLImageElement; face.alt = ''; if (this.portraitFor) face.src = this.portraitFor(side.shape, team);
      const body = h('div', 'vs-body', el); h('b', 'vs-name', body, side.name); if (side.sub) h('small', 'vs-sub', body, side.sub); if (cause && !loser) h('small', 'vs-cause', body, cause);
    } else { wrap.classList.add('empty'); }
    return wrap;
  }
  private start(it: VsItem, clock: number): void {
    const T = VS_TIMELINE; const wrap = h('div', 'vs-box' + (it.single ? ' single' : ''), this.root); this.current = wrap;
    const a = this.side(it.ally, 0, it.loser === 'ally', it.cause), e = this.side(it.enemy, 1, it.loser === 'enemy', it.cause);
    wrap.append(a, e); h('div', 'vs-join', wrap);
    wrap.style.setProperty('--enter', `${T.enter}s`);
    const ms = (s: number) => Math.round(s * 1000);
    setTimeout(() => { wrap.classList.add('p-clash'); this.onClash?.(); }, ms(T.enter));
    setTimeout(() => { wrap.classList.add('p-result'); this.onResult?.(it.loser); }, ms(T.clash));
    setTimeout(() => { wrap.classList.add('p-exit'); }, ms(T.hold));
    setTimeout(() => { wrap.classList.add('p-end'); }, ms(T.exit));
    setTimeout(() => { wrap.remove(); if (this.current === wrap) this.current = null; }, ms(T.end) + 60);
    this.busyUntil = clock + T.end + 0.2;
  }
  clear(): void { this.root.replaceChildren(); this.current = null; this.queue.length = 0; this.busyUntil = 0; }
}

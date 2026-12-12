// 디버그·성능 표(` 키) — 프레임 시간·시뮬 비용·렌더 비용·그리기 호출·유닛 수·틱·상태 해시. 자동 시험(tools/browser.ts)도 같은 수치를 읽는다.
import { h, setText } from './dom.ts';

export type PerfSample = { frameMs: number; simMs: number; renderMs: number; uiMs: number; calls: number; triangles: number; ticks: number };

export class Perf {
  private frames: number[] = []; private sims: number[] = []; private renders: number[] = []; private uis: number[] = [];
  calls = 0; triangles = 0; longFrames = 0; heapStart = 0; heapPeak = 0; heapDrops = 0; private lastHeap = 0;
  constructor() {
    try { new PerformanceObserver(l => { this.longFrames += l.getEntries().length; }).observe({ type: 'long-animation-frame', buffered: false }); } catch { /* 지원 안 함 */ }
  }
  add(s: PerfSample): void {
    this.frames.push(s.frameMs); this.sims.push(s.simMs); this.renders.push(s.renderMs); this.uis.push(s.uiMs); this.calls = s.calls; this.triangles = s.triangles;
    for (const a of [this.frames, this.sims, this.renders, this.uis]) if (a.length > 600) a.shift();
    const mem = (performance as any).memory?.usedJSHeapSize as number | undefined;   // 크롬 전용·비표준 — 있으면 GC 흔적(힙이 크게 줄어든 횟수)만 센다
    if (mem) { if (!this.heapStart) this.heapStart = mem; this.heapPeak = Math.max(this.heapPeak, mem); if (this.lastHeap && mem < this.lastHeap - 1e6) this.heapDrops++; this.lastHeap = mem; }
  }
  reset(): void { this.frames = []; this.sims = []; this.renders = []; this.uis = []; this.longFrames = 0; this.heapDrops = 0; this.heapPeak = 0; this.heapStart = 0; this.lastHeap = 0; }
  stats() {
    const q = (a: number[], p: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
    const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
    const fAvg = avg(this.frames);
    return {
      samples: this.frames.length, fpsAvg: fAvg ? 1000 / fAvg : 0, frameMsAvg: fAvg, frameMsP95: q(this.frames, 0.95), frameMsP99: q(this.frames, 0.99), frameMsMax: q(this.frames, 1),
      fpsLow1: q(this.frames, 0.99) ? 1000 / q(this.frames, 0.99) : 0,
      simMsAvg: avg(this.sims), simMsMax: q(this.sims, 1), renderMsAvg: avg(this.renders), renderMsMax: q(this.renders, 1), uiMsAvg: avg(this.uis),
      drawCalls: this.calls, triangles: this.triangles, longFrames: this.longFrames, heapMB: this.lastHeap / 1e6, heapGrowthMB: (this.heapPeak - this.heapStart) / 1e6, gcDrops: this.heapDrops,
    };
  }
}

export class DebugPanel {
  readonly root: HTMLElement; private pre: HTMLElement; private t = 0;
  constructor(parent: HTMLElement) { this.root = h('div', 'debug hidden', parent); this.pre = h('pre', '', this.root); }
  toggle(): void { this.root.classList.toggle('hidden'); }
  get visible(): boolean { return !this.root.classList.contains('hidden'); }
  update(now: number, lines: () => string): void { if (!this.visible || now - this.t < 250) return; this.t = now; setText(this.pre, lines()); }
}

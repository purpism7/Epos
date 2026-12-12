// 궁극기 예시 그림(카드 정보 창 — 2026-11-29): 게임 층이 시뮬을 돌려 만든 장면(자리 · 모양 · 맞음)을 SVG 도형으로 2~3초 되풀이해 그린다. 글 없음.
// 움직임은 실제 시간(싸움은 멈춰 있다). UI 층 — 시뮬을 모른다(받은 숫자만 그림).
export type DemoViewUnit = { team: 0 | 1; size: number; radius: number; body: string; hit: boolean };
export type DemoView = {
  shape: { kind: 'circle'; x: number; z: number; r: number } | { kind: 'path'; x0: number; z0: number; x1: number; z1: number; half: number; endR: number };
  units: DemoViewUnit[]; frames: { x: number; z: number; hit: number; air: boolean }[][]; goSec: number; hitSec: number; lenSec: number; rain: boolean; label: string;
};
const NS = 'http://www.w3.org/2000/svg';
/** 바닥을 비스듬히 본 만큼 위아래를 눌러 그린다 */
const TILT = 0.72, ALLY = '#4f9bff', ENEMY = '#ff5a4a', HOLD_SEC = 0.5;
const el = <K extends keyof SVGElementTagNameMap>(tag: K, parent: Element, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] => {
  const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); parent.appendChild(e); return e;
};
const set = (e: Element, k: string, v: string | number): void => { e.setAttribute(k, String(v)); };

export class UltDemoView {
  readonly root: SVGSVGElement;
  private raf = 0; private t0 = 0; private held: number | null = null; private draw: (t: number) => void;
  constructor(parent: HTMLElement, d: DemoView) {
    const S = d.shape;
    // 그림 틀: 모든 자리 + 닿는 모양을 감싸는 상자
    const xs: number[] = [], ys: number[] = [], add = (x: number, z: number, r: number, up = 0) => { xs.push(x - r, x + r); ys.push(-z * TILT - r * TILT - up, -z * TILT + r * TILT); };
    for (const f of d.frames) f.forEach((p, i) => add(p.x, p.z, d.units[i].radius + 0.25, d.units[i].size + (p.air ? 0.8 : 0.2)));
    if (S.kind === 'circle') add(S.x, S.z, S.r + 0.1); else { add(S.x0, S.z0, S.half); add(S.x1, S.z1, Math.max(S.half, S.endR) + 0.1); }
    const x0 = Math.min(...xs), y0 = Math.min(...ys), vw = Math.max(...xs) - x0, vh = Math.max(...ys) - y0;
    const svg = this.root = el('svg', parent, { class: 'ar-udemo', viewBox: `${x0.toFixed(2)} ${y0.toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}`, preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': d.label });
    const ground = el('g', svg, { transform: `scale(1 ${TILT})` });
    // 닿는 모양(바닥): 예고 = 점선 + 차오름 · 발동 = 번쩍
    const marks: SVGElement[] = [], fill: SVGElement[] = [];
    const ring = (cx: number, cz: number, r: number) => { fill.push(el('circle', ground, { cx, cy: -cz, r, fill: ALLY })); marks.push(el('circle', ground, { cx, cy: -cz, r, fill: 'none', stroke: ALLY, 'stroke-width': 0.09, 'stroke-dasharray': '0.3 0.2' })); };
    if (S.kind === 'circle') ring(S.x, S.z, S.r);
    else {
      const dx = S.x1 - S.x0, dz = S.z1 - S.z0, len = Math.hypot(dx, dz), ang = Math.atan2(-dz, dx) * 180 / Math.PI;
      const box = { x: S.x0, y: -S.z0 - S.half, width: len, height: S.half * 2, transform: `rotate(${ang} ${S.x0} ${-S.z0})` };
      fill.push(el('rect', ground, { ...box, fill: ALLY })); marks.push(el('rect', ground, { ...box, fill: 'none', stroke: ALLY, 'stroke-width': 0.09, 'stroke-dasharray': '0.3 0.2' }));
      el('path', ground, { d: `M${S.x1 - 0.5} ${-S.z1 - 0.4} l0.45 0.4 l-0.45 0.4`, fill: 'none', stroke: '#fff', 'stroke-width': 0.14, transform: `rotate(${ang} ${S.x1} ${-S.z1})` });
      if (S.endR > 0) ring(S.x1, S.z1, S.endR);
    }
    const trails = d.units.map(u => u.team === 1 ? el('line', ground, { stroke: '#fff', 'stroke-width': 0.12, 'stroke-linecap': 'round' }) : null);
    // 말: 발밑 고리 + 몸통 + 머리(싸움터의 색과 같게) · 맞으면 흰 번쩍 + 터짐
    const tokens = d.units.map(u => {
      const g = el('g', svg), shadow = el('ellipse', g, { rx: u.radius + 0.12, ry: (u.radius + 0.12) * TILT, fill: 'rgba(0,0,0,.28)', stroke: u.team === 0 ? ALLY : ENEMY, 'stroke-width': 0.12 });
      const body = el('g', g), w = u.radius * 1.15, hh = u.size;
      const trunk = el('rect', body, { x: -w / 2, y: -hh * 0.78, width: w, height: hh * 0.78, rx: w / 2, fill: u.body, stroke: '#111', 'stroke-width': 0.05 });
      el('circle', body, { cy: -hh * 0.85, r: hh * 0.17, fill: '#f2cfa6', stroke: '#111', 'stroke-width': 0.05 });
      const burst = el('g', g, { stroke: '#fff', 'stroke-width': 0.11, 'stroke-linecap': 'round' });
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; el('line', burst, { x1: Math.cos(a) * 0.45, y1: Math.sin(a) * 0.45, x2: Math.cos(a) * 0.8, y2: Math.sin(a) * 0.8 }); }
      return { g, shadow, body, trunk, burst, color: u.body };
    });
    const arrows = d.rain && S.kind === 'circle' ? Array.from({ length: 12 }, (_, i) => ({ x: S.x + Math.cos(i * 2.4) * S.r * (0.25 + (i % 3) * 0.3), z: S.z + Math.sin(i * 2.4) * S.r * (0.25 + (i % 3) * 0.3), at: d.goSec - 0.26 + (i % 6) * 0.09, line: el('line', svg, { stroke: '#ffe27a', 'stroke-width': 0.16, 'stroke-linecap': 'round' }) })) : [];
    this.draw = (t: number) => {
      const i = Math.min(d.frames.length - 1, Math.max(0, Math.round(t / d.lenSec * (d.frames.length - 1)))), f = d.frames[i];
      const warn = t < d.goSec ? 0.12 + 0.3 * (t / d.goSec) : Math.max(0, 0.75 - (t - d.goSec) * 0.9);
      fill.forEach(m => set(m, 'opacity', warn.toFixed(3))); marks.forEach(m => set(m, 'opacity', t < d.goSec + 0.8 ? 1 : 0.35));
      f.forEach((p, k) => {
        const T = tokens[k], y = -p.z * TILT, lift = p.air ? 0.7 : 0;
        set(T.g, 'transform', `translate(${p.x.toFixed(3)} ${y.toFixed(3)})`); set(T.body, 'transform', `translate(0 ${-lift})${p.hit >= 0 && p.hit < 0.7 ? ' rotate(12)' : ''}`);
        set(T.trunk, 'fill', p.hit >= 0 && p.hit < 0.18 ? '#fff' : T.color);
        set(T.burst, 'opacity', p.hit >= 0 && p.hit < 0.55 ? (1 - p.hit / 0.55).toFixed(2) : 0); set(T.burst, 'transform', `translate(0 ${-d.units[k].size * 0.5}) scale(${(0.8 + Math.max(0, p.hit) * 1.6).toFixed(2)})`);
        // 맞은 표적: 맞기 전 자리에서 밀려난 자국
        const tr = trails[k]; if (tr) { const s = d.frames[0][k], moved = p.hit >= 0 && Math.hypot(p.x - s.x, p.z - s.z) > 0.12; set(tr, 'opacity', moved ? 0.75 : 0); if (moved) { set(tr, 'x1', s.x); set(tr, 'y1', -s.z); set(tr, 'x2', p.x); set(tr, 'y2', -p.z); } }
      });
      for (const a of arrows) { const q = (t - a.at) / 0.26, on = q >= 0 && t < d.goSec + 0.9, fall = Math.min(1, Math.max(0, q)), y = -a.z * TILT - (1 - fall) * 2.4, x = a.x - (1 - fall) * 0.9; set(a.line, 'opacity', on ? 1 : 0); set(a.line, 'x1', x - 0.28); set(a.line, 'y1', y - 0.75); set(a.line, 'x2', x); set(a.line, 'y2', y); }
      svg.dataset.t = t.toFixed(2);
    };
    const loop = (now: number) => { if (!svg.isConnected) return; if (!this.t0) this.t0 = now; this.draw(this.held ?? Math.min(d.lenSec, ((now - this.t0) / 1000) % (d.lenSec + HOLD_SEC))); this.raf = requestAnimationFrame(loop); };
    this.draw(0); this.raf = requestAnimationFrame(loop);
  }
  /** 캡처·시험용: 그 순간에 세워 둔다(null = 다시 되풀이) */
  seek(sec: number | null): void { this.held = sec; if (sec !== null) this.draw(sec); }
  stop(): void { cancelAnimationFrame(this.raf); }
}

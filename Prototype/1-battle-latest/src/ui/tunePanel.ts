// 튜닝 창 — 스키마(src/data/tune.json) 한 줄 = 슬라이더 하나(CARRY 패턴). 기본값과 «다른 값만» 저장(localStorage 'epos.tune.v1').
// sim 값은 «다음 판»부터(전투 중 시뮬 설정을 바꾸지 않는다 — 리플레이 동일성). view 값은 즉시.
// «바뀐 값 복사» = 차이 JSON → 제제가 AI 에게 붙여 주면 rules.json 기본값에 반영.
import presetsJson from '../data/presets.json' with { type: 'json' };
import { h } from './dom.ts';

export type TuneRow = { group: string; path: string; label: string; min: number; max: number; step: number; scope: 'sim' | 'view'; bool?: boolean; enum?: string[]; options?: string[] };   // options = enum 의 다른 이름(스파이크 r-multi 행 호환)   // enum = 슬라이더 번호 → 글자 값(예: 'tint'·'ring'·'both')
export type TuneDiff = Record<string, number | boolean>;
const KEY = 'epos.tune.v1';

export function getPath(o: any, path: string): any { return path.split('.').reduce((a, k) => (a == null ? a : a[k]), o); }
export function setPath(o: any, path: string, v: unknown): void { const ks = path.split('.'); const last = ks.pop()!; const t = ks.reduce((a, k) => a[k], o); t[last] = v; }

export function loadDiff(): TuneDiff { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } }
function saveDiff(d: TuneDiff): void { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* 저장 못 해도 동작 */ } }

/** 차이를 규칙·표현 설정 사본에 적용(알려진 경로·숫자/불만). */
export function applyDiff(rows: TuneRow[], diff: TuneDiff, sim: object, view: object): void {
  for (const r of rows) if (!r.enum && r.options) r.enum = r.options;
  const known = new Set(rows.map(r => r.path));
  for (const [k, v] of Object.entries(diff)) if (!known.has(k) && (typeof v === 'number' || typeof v === 'boolean')) { try { k.startsWith('view.') ? setPath(view, k.slice(5), v) : setPath(sim, k, v); } catch { /* 모르는 경로는 무시 */ } }   // 미리 설정(presets)의 경로는 행이 없어도 적용
  for (const r of rows) { if (!(r.path in diff)) continue; let v: number | boolean | string | undefined = diff[r.path]; if (typeof v !== 'number' && typeof v !== 'boolean') continue; if (r.enum && typeof v === 'number') v = r.enum[Math.max(0, Math.min(r.enum.length - 1, Math.round(v)))]; r.path.startsWith('view.') ? setPath(view, r.path.slice(5), v) : setPath(sim, r.path, v); }
}

export class TunePanel {
  readonly root: HTMLElement; private diff: TuneDiff;
  constructor(parent: HTMLElement, rows: TuneRow[], defaults: { sim: object; view: object }, live: { view: object }, onSimChange: () => void, onViewChange: () => void) {
    this.diff = loadDiff();
    for (const r of rows) if (!r.enum && r.options) r.enum = r.options;
    const root = this.root = h('div', 'tune hidden', parent);
    const head = h('div', 'tune-head', root); h('b', '', head, '튜닝'); h('small', '', head, ' sim 값 = 다음 판(↻)부터 · 화면 값 = 즉시');
    const close = h('button', 'btn small', head, '닫기'); close.onclick = () => root.classList.add('hidden');
    const list = h('div', 'tune-list', root);
    let group = '';
    for (const r of rows) {
      if (r.group !== group) { group = r.group; h('div', 'tune-group', list, group); }
      const def = r.path.startsWith('view.') ? getPath(defaults.view, r.path.slice(5)) : getPath(defaults.sim, r.path);
      const row = h('label', 'tune-row', list); h('span', 'tune-label', row, r.label + (r.scope === 'sim' ? '' : ' ⚡'));
      const inp = h('input', '', row); inp.type = 'range'; inp.min = String(r.min); inp.max = String(r.max); inp.step = String(r.step);
      const cur = r.path in this.diff ? this.diff[r.path] : def; inp.value = String(r.bool ? (cur ? 1 : 0) : r.enum ? Math.max(0, r.enum.indexOf(String(cur))) : cur);
      const show = (v: string) => (r.enum ? r.enum[Number(v)] ?? v : v);
      const val = h('span', 'tune-val', row, show(inp.value));
      const mark = () => row.classList.toggle('changed', r.path in this.diff);
      mark();
      inp.oninput = () => {
        const n = Number(inp.value), v: number | boolean = r.bool ? n >= 0.5 : n; val.textContent = show(inp.value);
        const same = r.enum ? r.enum[n] === def : (r.bool ? Boolean(def) : def) === v;
        if (same) delete this.diff[r.path]; else this.diff[r.path] = v;
        saveDiff(this.diff); mark();
        const applied: number | boolean | string = r.enum ? r.enum[n] : v;
        if (r.scope === 'view') { setPath(live.view, r.path.slice(5), applied); onViewChange(); } else onSimChange();
      };
    }
    const foot = h('div', 'tune-foot', root);
    const out = h('textarea', 'tune-out', root); out.readOnly = true; out.style.display = 'none';
    const copy = h('button', 'btn small', foot, '바뀐 값 복사'); copy.onclick = () => { const s = JSON.stringify(this.diff, null, 1); out.value = s; out.style.display = 'block'; navigator.clipboard?.writeText(s).catch(() => {}); };
    for (const p of (presetsJson as unknown as { presets: { name: string; diff: TuneDiff }[] }).presets) { const b = h('button', 'btn small', foot, p.name); b.onclick = () => { this.diff = { ...p.diff }; saveDiff(this.diff); location.reload(); }; }   // 미리 설정(제제 스냅샷 / 스냅샷 전 / 부관 3명) — 누르면 저장하고 다시 시작
    const reset = h('button', 'btn small', foot, '기본값으로'); let armed = 0;
    reset.onclick = () => { const now = performance.now(); if (now - armed > 3000) { armed = now; reset.textContent = '한 번 더 누르면 초기화'; return; } this.diff = {}; saveDiff({}); location.reload(); };
  }
  get changes(): TuneDiff { return { ...this.diff }; }
  toggle(): void { this.root.classList.toggle('hidden'); }
}

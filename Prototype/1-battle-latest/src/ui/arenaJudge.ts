// 아레나 판단 보기(v0 화면 2단계 — 지시서 3-10, 키 J · 기본 끔): 기사를 누르면 왼쪽에 «후보 3명 점수 + 이유 + 축 값»(시뮬 scoreTargets 그대로 — 판단과 같은 계산).
// Human Gate 때 «왜 저 적을 골랐지?»에 바로 답하는 도구. 실제 표적 줄은 금색. 축 막대 = 축 값(0~1) · 옆 숫자 = 가중치(성향·전술이 곱하고 더한 값).
// 1위 후보가 «지금 표적»이 아니면 그 까닭 한 줄(표적 바꾸기 여유 · 구역 밖 · 다음 판단 — 게임 층이 만든 글). 적 기사를 고르면 방향 있는 그림은 좌우를 뒤집는다(적은 왼쪽으로 온다).
// UI 층 — 게임 층이 만든 모델(글·숫자·그림 이름)만 받는다.
import { h } from './dom.ts';
import { iconSvg } from './arenaIcons.ts';

export type JudgeAxis = { label: string; v: number; w: number };
export type JudgeRow = { rank: number; name: string; icon: string; score: number; reason: string; reasonIcon: string; chosen: boolean; axes: JudgeAxis[] };
export type JudgeModel = {
  name: string; team: number; tag: string; color: string; dispIcon: string; dispLabel: string;
  /** 능력치 글(볼 판 — 없으면 빈 글 · 2026-12-07) */
  stats?: string;
  /** 지금 의도(글 · 그림) */
  mode: string; modeIcon: string;
  rows: JudgeRow[];
  /** 아래 작은 풀이(성향이 고르는 법) */
  note: string;
  /** 1위 후보가 «지금 표적»이 아닐 때 그 까닭 한 줄(없으면 '' — 검토 반영 2026-11-02) */
  why: string;
  /** 축 막대에 마우스를 올렸을 때 풀이 틀({label}·{v}·{w}) */
  axisTip: string;
};

export class ArenaJudge {
  readonly root: HTMLElement;
  private key = '';
  constructor(parent: HTMLElement) { this.root = h('div', 'ar-judge hidden', parent); }
  get visible(): boolean { return !this.root.classList.contains('hidden'); }
  hide(): void { this.root.classList.add('hidden'); this.key = ''; }
  /** m = null 이면 안내 글(«기사를 누르면 …»)만. 같은 내용이면 다시 그리지 않는다. */
  show(title: string, m: JudgeModel | null, hint: string, scoreLabel: string, chosenLabel: string): void {
    const key = JSON.stringify(m) + hint; this.root.classList.remove('hidden'); if (key === this.key) return; this.key = key;
    const r = this.root; r.replaceChildren(); r.dataset.item = 'judge';
    const head = h('div', 'ar-judge-head', r); const hi = h('i', '', head); hi.innerHTML = iconSvg('judge'); h('b', '', head, title);
    if (!m) { h('div', 'ar-judge-hint', r, hint); return; }
    r.dataset.team = String(m.team);
    const flip = m.team === 1;
    const who = h('div', 'ar-judge-who', r);
    h('b', '', who, m.name);
    const tag = h('span', 'ar-tag', who); tag.style.setProperty('--tag', m.color); const ti = h('i', '', tag); ti.innerHTML = iconSvg(m.dispIcon, flip); h('span', '', tag, m.tag); tag.dataset.cue = 'icon';
    h('small', '', who, m.dispLabel);
    if (m.stats) h('div', 'ar-judge-stats', r, m.stats);
    const mode = h('div', 'ar-judge-mode', r); const mi = h('i', '', mode); mi.innerHTML = iconSvg(m.modeIcon, flip); mi.dataset.cue = 'icon'; h('span', '', mode, m.mode);
    for (const row of m.rows) {
      const box = h('div', 'ar-judge-row' + (row.chosen ? ' chosen' : ''), r); box.dataset.item = 'judge-row';
      const top = h('div', 'ar-judge-top', box);
      h('span', 'ar-judge-rank', top, String(row.rank));
      const ti2 = h('i', 'ar-judge-type', top); ti2.innerHTML = iconSvg(row.icon);
      h('b', '', top, row.name);
      const ri = h('i', 'ar-judge-reason', top); ri.innerHTML = iconSvg(row.reasonIcon, flip); ri.dataset.cue = 'icon'; ri.title = row.reason;
      h('span', 'ar-judge-why', top, row.reason);
      h('span', 'ar-judge-score', top, `${scoreLabel} ${row.score.toFixed(3)}`);
      if (row.chosen) h('small', 'ar-judge-chosen', top, chosenLabel);
      const axes = h('div', 'ar-judge-axes', box);
      for (const a of row.axes) {
        const ax = h('div', 'ar-judge-axis', axes); ax.title = m.axisTip.replace('{label}', a.label).replace('{v}', a.v.toFixed(2)).replace('{w}', a.w.toFixed(2));
        h('span', '', ax, a.label);
        const bar = h('i', '', ax); const fill = h('i', '', bar); fill.style.width = `${(Math.max(0, Math.min(1, a.v)) * 100).toFixed(0)}%`;
        h('small', '', ax, `${a.v.toFixed(2)}×${a.w.toFixed(2)}`);
      }
    }
    if (m.why) { const wy = h('div', 'ar-judge-whynot', r); const wi = h('i', '', wy); wi.innerHTML = iconSvg('clock'); h('span', '', wy, m.why); }
    if (m.note) h('small', 'ar-judge-note', r, m.note);
  }
}

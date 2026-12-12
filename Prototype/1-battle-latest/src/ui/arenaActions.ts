// 아레나 행동 보기 판(v0 화면 4단계 2026-11-03 — 경험 대장 2-8 HG-2, 키 H · 기본 켬): 전투 중 기사를 누르면 오른쪽(기록 줄 아래)에
//   [기사 이름 · 성향 꼬리표 · 성향 한 줄] → [할 수 있는 행동 줄: 그림 + 이름 + «언제»(지금 고른 줄은 금색 + «지금 → 표적 · 이유») · 성향이 안 하는 줄은 회색 «이 성향은 안 함»]
//   → [필살기 줄: 별(상태 색) + 상태(준비·쿨·쓰는 중·아끼는 중) + 조건 + 공통 조건 · 아끼는 중이면 «준비는 됐다 — 조건이 되면 바로 쓴다» + 무엇을 기다리는지].
// 판단 보기(J, 왼쪽)와 같이 떠도 겹치지 않게 오른쪽에 둔다. 정지 중에 보기를 권한다(판은 실제 시간으로 갱신 — 정지 중에도 뜬다).
// UI 층 — 게임 층(src/game/arenaActions.ts)이 만든 모델(글·숫자·그림 이름)만 받는다. 적 기사의 방향 있는 그림은 좌우를 뒤집는다(적은 왼쪽으로 온다).
import { h } from './dom.ts';
import { iconSvg } from './arenaIcons.ts';
import type { ActionsModel } from '../game/arenaActions.ts';

export class ArenaActions {
  readonly root: HTMLElement;
  private key = '';
  constructor(parent: HTMLElement) { this.root = h('div', 'ar-actions hidden', parent); }
  get visible(): boolean { return !this.root.classList.contains('hidden'); }
  hide(): void { this.root.classList.add('hidden'); this.key = ''; }
  /** 같은 내용이면 다시 그리지 않는다(값이 바뀔 때만 DOM). */
  show(m: ActionsModel): void {
    const key = JSON.stringify(m); this.root.classList.remove('hidden'); if (key === this.key) return; this.key = key;
    const r = this.root; r.replaceChildren(); r.dataset.item = 'actions'; r.dataset.team = String(m.team); r.dataset.id = String(m.id);
    const flip = m.team === 1;
    const head = h('div', 'ar-act-head', r); const hi = h('i', '', head); hi.innerHTML = iconSvg('actions'); h('b', '', head, m.title);
    const who = h('div', 'ar-act-who', r);
    h('b', '', who, m.name);
    const tag = h('span', 'ar-tag', who); tag.style.setProperty('--tag', m.color); tag.dataset.cue = 'icon'; const ti = h('i', '', tag); ti.innerHTML = iconSvg(m.dispIcon, flip); h('span', '', tag, m.tag);
    h('small', '', who, m.dispLabel);
    if (m.stats) h('div', 'ar-judge-stats', r, m.stats);
    if (m.desc) h('div', 'ar-act-desc', r, m.desc);
    const list = h('div', 'ar-act-rows', r);
    for (const row of m.rows) {
      const box = h('div', 'ar-act-row' + (row.now ? ' now' : '') + (row.allowed ? '' : ' off'), list); box.dataset.item = 'act-row'; box.dataset.key = row.key;
      const top = h('div', 'ar-act-top', box);
      const ic = h('i', 'ar-act-ico', top); ic.innerHTML = iconSvg(row.icon, flip); ic.dataset.cue = 'icon';
      h('b', '', top, row.label);
      if (row.now) h('small', 'ar-act-nowtag', top, m.nowLabel);
      h('div', 'ar-act-when', box, row.when);
      if (row.now) h('div', 'ar-act-nowline', box, m.nowLine);
    }
    const U = m.ult, ub = h('div', 'ar-act-ult' + (U.now ? ' now' : '') + (U.kind === 'none' ? ' off' : ''), r); ub.dataset.item = 'act-ult'; ub.dataset.kind = U.kind;
    const ut = h('div', 'ar-act-top', ub);
    const star = h('i', 'ar-act-ico ar-act-star ' + (m.team === 0 ? 'ally' : 'enemy'), ut); star.innerHTML = iconSvg('star'); star.dataset.kind = U.kind; star.dataset.cue = 'icon';
    h('b', '', ut, U.label);
    if (U.kind !== 'none') { const st = h('span', 'ar-act-state', ut, U.state); st.dataset.kind = U.kind; st.dataset.cue = 'icon'; }
    if (U.now) h('small', 'ar-act-nowtag', ut, m.nowLabel);
    h('div', 'ar-act-when', ub, U.cond);
    if (U.common) h('small', 'ar-act-common', ub, U.common);
    if (U.note) h('div', 'ar-act-nowline', ub, U.note);
    if (U.waiting) h('div', 'ar-act-wait', ub, U.waiting);
  }
}

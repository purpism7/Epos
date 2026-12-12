// 팀 전술 화면 DOM(5·6·7단계 2026-11-03 회의용 → **8단계 FC26식 1초 층** 2026-11-03 저녁 — 02_시스템설계/v0-구현보고-화면.md 8단계 · 제제 «FC26 Edit Tactic 화면이 좋은 예시 — 반응형으로 누르면 화면 안에 정보가 확장·축소·생략·추가»):
//   왼쪽 «팀 전술» 판 = 방침 카드 3(큰 아이콘 + 이름 + 두 줄 팁 — 방침은 3종뿐) · «◀ 유연형 ▶ + 한 줄» · 포메이션 «4열» · 전선 높이 막대(껍데기 · 표시만) ·
//   가운데 진영 = 아군 4열(왼쪽) + 적 격자(오른쪽 · 보기만 · 표적 마크) · 기사 카드 4줄(이름 / 임무 / 포커스 한 단어 / 열) + 종류 그림 · 빈 칸은 아주 옅게 ·
//   오른쪽 «역할» 판 = 기사를 누르면 0.25초 펼쳐지고(anim) 다른 기사를 누르면 바뀜: 기사 그림+이름 · 역할 ◀ ▶ + 한 줄 · 포커스 이름 + 한 줄(단추 셋씩 — 누르면 칸의 화살표·마크가 바로 바뀜) · ✓ ✓ – ! · 「고급 ▾」(개인 전술 값 막대·± 숫자·툴팁·임무 목록 — 열기 2단계 상한) ·
//   아래 레이더 6축(공격·방어·앞·뒤·지속·범위 — 전술을 바꾸면 모양이 바뀜) · «?» 도움말(설명 문장·범례·개발 메모는 여기서만 — 또는 주소 ?debugtext=1) · «돌아가기»(외곽선 — 금색은 고른 기사 칸에만).
// UI 층 — 데이터를 모른다: 게임 층이 «보일 것»(TacticsModel)을 넘기고, 사람이 누른 것은 콜백(TacticsActions)으로만 알린다. 한 곳에서 클릭을 받는다(data-* 로 무엇인지).
import { fmt, h } from './dom.ts';
import { watchMore } from './scrollMore.ts';
import { iconSvg } from './arenaIcons.ts';
import type { TacticsModel } from '../game/arenaTactics.ts';

export type TacticsActions = {
  pick(slot: number): void;
  /** 빈 아군 칸을 누름 = 고른 기사를 그 칸으로(2차 2026-11-16) */
  place(col: number, row: number): void;
  cycle(dir: number): void;
  focus(axis: 'where' | 'who', value: string): void;
  policy(key: string): void;
  policyCycle(dir: number): void;
  advanced(): void;
  back(): void;
};

const SVG_NS = 'http://www.w3.org/2000/svg';

export class ArenaTacticsScreen {
  readonly root: HTMLElement;
  private card: HTMLElement;
  private act: TacticsActions;
  /** 마지막으로 그린 «고른 기사»(바뀌면 역할 판이 0.25초 펼쳐지는 연출) */
  private lastSel = -2;
  constructor(parent: HTMLElement, act: TacticsActions) {
    this.act = act;
    this.root = h('div', 'ar-tacscreen hidden', parent);
    this.card = h('div', 'ar-tacscreen-card', this.root);
    this.root.addEventListener('click', e => this.onClick(e));
  }
  get visible(): boolean { return !this.root.classList.contains('hidden'); }
  hide(): void { this.root.classList.add('hidden'); this.lastSel = -2; }
  /** 도움말(«?») 켜짐 — 시험용 */
  get help(): boolean { return this.root.classList.contains('help'); }

  /** 화면을 (다시) 그려 보인다 — 칸 20개·판 셋이라 통째로 그린다. pulse = 포커스를 바꾼 직후(화살표·마크·옅은 칸이 0.3초 커졌다 돌아옴). */
  show(m: TacticsModel, pulse = false): void {
    const c = this.card, U = m.ui; c.replaceChildren();
    const head = h('div', 'ar-tc-head', c);
    h('h2', '', head, U.title);
    const hb = h('button', 'btn small ar-tc-helpbtn', head, U.help); hb.dataset.act = 'help'; hb.title = U.helpTitle;
    h('small', 'ar-tc-helponly', head, U.lead);
    // 가운데 묶음(추측판 2026-11-16 — 낮은 가로 화면에서는 이 묶음만 세로로 끌린다 · 넓은 화면에서는 display: contents 라 옛 배치 그대로)
    const scroll = h('div', 'ar-tc-scroll', c); watchMore(scroll);   // 낮은 화면에서 아래가 잘리면 «더 있음» 표시
    const main = h('div', 'ar-tc-main', scroll);
    // ① 왼쪽 «팀 전술» 판: 방침 카드 3 · ◀ ▶ 한 줄 · 포메이션 · 전선 높이
    const team = h('section', 'ar-tc-team', main);
    const th = h('div', 'ar-tc-panelhead', team); h('h3', '', th, U.teamTitle);
    const cards = h('div', 'ar-tc-pcards', team);
    for (const p of m.policyCards) {
      const b = h('button', 'ar-tc-pcard' + (p.on ? ' on' : ''), cards); b.dataset.policy = p.key;
      const ic = h('i', 'ar-tc-pico', b); ic.innerHTML = iconSvg(p.icon); ic.dataset.cue = 'icon';
      h('b', '', b, p.label);
      const tip = h('div', 'ar-tc-ptip', b); for (const t of p.tip) h('small', '', tip, t);
    }
    const cur = h('div', 'ar-tc-pcur', team);
    const pv = h('button', 'ar-tc-arrow', cur, '◀'); pv.dataset.pcycle = '-1';
    const pn = h('span', 'ar-tc-pcurname', cur); const pi = h('i', '', pn); pi.innerHTML = iconSvg(m.policyCur.icon); pi.dataset.cue = 'icon'; h('b', '', pn, m.policyCur.label);
    const nx = h('button', 'ar-tc-arrow', cur, '▶'); nx.dataset.pcycle = '1';
    h('div', 'ar-tc-pdesc', team, m.policyCur.desc);
    const fo = h('div', 'ar-tc-row', team); h('span', 'ar-tc-lab', fo, U.formationLabel); h('b', '', fo, m.formation);
    const ln = h('div', 'ar-tc-row', team); h('span', 'ar-tc-lab', ln, U.lineLabel);
    const lb = h('div', 'ar-tc-linebar', ln); lb.dataset.cue = 'shape'; const li = h('i', '', lb); li.style.width = `${m.policyCur.line}%`;
    h('small', 'ar-tc-helponly', team, U.policyNote);
    // ② 가운데 진영: 아군 4열(왼쪽) + 적 격자(오른쪽 · 보기만)
    const board = h('section', 'ar-tc-board', main);
    const bh = h('div', 'ar-tc-boardhead ar-tc-helponly', board); h('h3', '', bh, U.boardTitle);
    const field = h('div', 'ar-tc-field' + (m.foes.length ? ' with-foes' : ''), board);
    this.side(field, m, pulse);
    if (m.foes.length) this.foes(field, m, pulse);
    h('div', 'ar-tc-legend ar-tc-helponly', board, U.legend);
    // ③ 오른쪽 «역할» 판: 기사를 누르면 펼쳐진다(0.25초) · 다른 기사를 누르면 바뀐다
    const P = m.panel, anim = !!P && m.sel !== this.lastSel; this.lastSel = P ? m.sel : -1;
    const panel = h('section', 'ar-tc-panel' + (P ? ' open' : ' closed') + (anim ? ' anim' : ''), main); panel.dataset.item = 'role';
    const ph = h('div', 'ar-tc-panelhead', panel); h('h3', '', ph, U.roleTitle);
    if (!P) { h('small', '', ph, U.pick); }
    else {
      h('small', '', ph, `${P.name} · ${P.dispLabel}`);
      const who = h('div', 'ar-tc-who', panel); const wi = h('i', 'ar-tc-whoico', who); wi.innerHTML = iconSvg(P.icon || 'sword'); wi.dataset.cue = 'icon'; h('b', '', who, P.name); h('small', '', who, P.colLabel);
      const role = h('div', 'ar-tc-role', panel);
      const nm = h('div', 'ar-tc-mission', role);
      const prev = h('button', 'ar-tc-arrow', nm, '◀'); prev.dataset.cycle = '-1';
      const name = h('span', '', nm); h('b', '', name, P.missionLabel); const tag = h('span', `ar-tc-status ar-tc-helponly s-${P.statusKey}`, name, P.statusLabel); tag.dataset.cue = 'icon';
      const next = h('button', 'ar-tc-arrow', nm, '▶'); next.dataset.cycle = '1';
      h('div', 'ar-tc-desc', role, P.short);
      h('div', 'ar-tc-desc ar-tc-helponly', role, P.desc);
      // 포커스 이름 + 한 줄 · 단추 셋씩(누르면 칸의 화살표·마크가 바로 바뀐다)
      const focus = h('div', 'ar-tc-focus', panel);
      const fh = h('div', 'ar-tc-focushead', focus); h('span', 'ar-tc-lab', fh, U.focusLabel); h('b', '', fh, P.focusName); h('small', '', fh, P.focusLine);
      for (const [axis, lab, items] of [['where', U.focusWhereLabel, P.focusWhere], ['who', U.focusWhoLabel, P.focusWho]] as const) {
        const box = h('div', 'ar-tc-focusrow', focus); const bl = h('span', 'ar-tc-lab', box, lab); bl.title = lab;
        const l = h('div', 'ar-tc-focusbtns', box);
        for (const x of items) { const b = h('button', 'ar-tc-fbtn' + (x.on ? ' on' : ''), l); b.dataset.focus = axis; b.dataset.val = x.label; h('i', '', b, x.mark); h('span', '', b, x.label); }
      }
      h('small', 'ar-tc-focusnote ar-tc-helponly', panel, U.focusNote);
      // ✓ ✓ – !
      const checks = h('div', 'ar-tc-checks', panel);
      for (const x of P.ok) h('span', 'ok', checks, x);
      for (const x of P.no) h('span', 'no', checks, x);
      const warn = h('span', 'warn', checks, P.biasTip); warn.dataset.warn = U.warnLabel;
      // 「고급 ▾」 — 개인 전술 값 막대 · ± 숫자 · 툴팁 · 임무 목록(열기 2단계 상한: 기사 → 고급)
      const adv = h('div', 'ar-tc-adv' + (P.advOpen ? ' open' : ''), panel); adv.dataset.act = 'adv';
      h('div', 'ar-tc-advhead', adv, P.advOpen ? U.advancedShortOpen : U.advancedShort);
      const box = h('div', 'ar-tc-advbox', adv);
      const list = h('div', 'ar-tc-list', box);
      for (const x of P.list) h('span', x.on ? 'on' : '', list, x.label);
      const range = h('div', 'ar-tc-range', box);
      const rt = h('div', '', range); h('b', '', rt, U.rangeTitle); h('small', 'ar-tc-helponly', rt, ` — ${U.rangeNote}`);
      const rl = h('div', 'ar-tc-rangeline', range);
      h('span', '', rl, U.aggression); h('small', '', rl, fmt(U.rangeOf, { lo: P.range[0], hi: P.range[1], mission: P.missionLabel }));
      const bias = h('span', 'ar-tc-bias ' + (P.bias >= 0 ? 'plus' : 'minus'), rl, P.biasText); bias.title = P.biasTip;
      h('span', 'ar-tc-tip ar-tc-helponly', rl, P.biasTip);
      const bar = h('div', 'ar-tc-bar', range);
      const rng = h('i', 'rng', bar); rng.style.left = `${P.range[0]}%`; rng.style.width = `${P.range[1] - P.range[0]}%`;
      const pt = h('i', 'pt', bar); pt.style.left = `${P.point}%`;
      if (P.advOpen) for (const x of P.advLines) { const ln2 = h('div', 'ar-tc-adv-line', box); h('span', '', ln2, x); h('i', '', ln2); }
      h('div', 'ar-tc-note ar-tc-helponly', panel, U.zoneNote);
    }
    // ④ 아래 레이더 6축(껍데기 — 전술을 바꾸면 모양이 바뀐다)
    const rad = h('section', 'ar-tc-radar', scroll); rad.dataset.cue = 'shape';
    const rh = h('div', 'ar-tc-panelhead', rad); h('h3', '', rh, U.radarTitle); h('small', 'ar-tc-helponly', rh, U.radarNote);
    rad.appendChild(this.radar(m.radar));
    const foot = h('div', 'ar-tc-foot', c);
    const go = h('button', 'btn ar-tc-go', foot); go.dataset.act = 'back'; h('b', '', go, U.toSetup); h('kbd', '', go, U.toSetupKey);
    this.root.classList.remove('hidden');
  }

  /** 레이더(육각 — 축 6 · 값 0~100 · 값 다각형). */
  private radar(axes: { label: string; v: number }[]): SVGSVGElement {
    const W = 260, H = 170, cx = 130, cy = 88, r = 62, n = Math.max(1, axes.length);
    const svg = document.createElementNS(SVG_NS, 'svg'); svg.setAttribute('class', 'ar-tc-radarsvg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const at = (i: number, k: number) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k]; };
    for (const k of [0.33, 0.66, 1]) {
      const g = document.createElementNS(SVG_NS, 'polygon'); g.setAttribute('class', 'grid'); g.setAttribute('points', axes.map((_, i) => at(i, k).map(v => v.toFixed(1)).join(',')).join(' ')); svg.appendChild(g);
    }
    axes.forEach((_, i) => { const [x, y] = at(i, 1); const l = document.createElementNS(SVG_NS, 'line'); l.setAttribute('class', 'axis'); l.setAttribute('x1', String(cx)); l.setAttribute('y1', String(cy)); l.setAttribute('x2', x.toFixed(1)); l.setAttribute('y2', y.toFixed(1)); svg.appendChild(l); });
    const val = document.createElementNS(SVG_NS, 'polygon'); val.setAttribute('class', 'val'); val.dataset.item = 'radar';
    val.setAttribute('points', axes.map((a, i) => at(i, Math.max(0.04, a.v / 100)).map(v => v.toFixed(1)).join(',')).join(' ')); svg.appendChild(val);
    axes.forEach((a, i) => { const [x, y] = at(i, 1.22); const t = document.createElementNS(SVG_NS, 'text'); t.setAttribute('x', x.toFixed(1)); t.setAttribute('y', (y + 4).toFixed(1)); t.setAttribute('text-anchor', 'middle'); t.setAttribute('class', 'lab'); t.textContent = `${a.label} ${a.v}`; t.dataset.axis = a.label; svg.appendChild(t); });
    return svg;
  }

  /** 아군 격자: 열 머리 + 칸 5줄(왼쪽 최후열 → 오른쪽 최전열). 기사 칸 = 종류 그림 + 4줄(이름 / 임무 / 포커스 / 열) · 고른 기사 칸엔 화살표·표적 마크(+ 도움말에서 성향 ±). */
  private side(parent: HTMLElement, m: TacticsModel, pulse: boolean): void {
    const S = h('div', 'ar-tc-side ally', parent);
    S.style.setProperty('--cols', String(m.columns.length));
    for (const col of m.columns) { const d = h('div', 'ar-tc-colname', S); h('b', '', d, col.label); }
    for (let row = 0; row < m.rows; row++) for (let ci = 0; ci < m.columns.length; ci++) {
      const cell = m.ally.find(x => x.col === ci && x.row === row); if (!cell) continue;
      const d = h('div', 'ar-tc-cell ally' + (cell.filled ? ' filled' : '') + (cell.zone ? ' zone' : '') + (cell.extra ? ' extra' : '') + (cell.sel ? ' sel' : '') + (pulse && cell.extra ? ' pulse' : ''), S);
      d.dataset.cell = cell.key; if (cell.filled) d.dataset.slot = String(cell.slot);
      if (cell.filled) {
        if (cell.icon) { const ki = h('i', 'ar-tc-kico', d); ki.innerHTML = iconSvg(cell.icon); ki.dataset.cue = 'icon'; }
        h('span', 'k', d, cell.name); const t = h('span', 'm', d, cell.tag); t.dataset.cue = 'icon';
        h('span', 'f', d, cell.focus); h('span', 'c', d, cell.colLabel);
      }
      if (cell.sel) {
        const marks = h('div', 'ar-tc-marks' + (pulse ? ' pulse' : ''), d); marks.dataset.cue = 'icon';
        const a = h('span', 'ar-tc-arrowmark', marks, cell.arrow); a.dataset.mark = 'arrow';
        const t = h('span', 'ar-tc-target', marks, cell.mark); t.dataset.mark = 'target';
        if (cell.markSub) h('small', 'ar-tc-targetsub', marks, cell.markSub);
        if (cell.bias) h('small', 'ar-tc-cellbias ar-tc-helponly', d, cell.bias);
      }
    }
  }

  /** 적 격자(이정표 4b 2026-11-03 — 제제 «다시 적 배치도 표시해주세요»): 거울(최전열이 왼쪽 = 아군 쪽) · 보기만(클릭 없음) · 고른 기사의 표적 마크 ◎(+ 뒷줄/♥)가 적 칸 위에 — 포커스를 바꾸면 옮겨 가고 0.3초 pulse. */
  private foes(parent: HTMLElement, m: TacticsModel, pulse: boolean): void {
    const S = h('div', 'ar-tc-foes', parent); S.style.setProperty('--cols', String(m.columns.length)); S.dataset.cue = 'color';
    const order = m.columns.map((_, i) => i).reverse();
    for (const ci of order) { const d = h('div', 'ar-tc-colname', S); h('b', '', d, m.columns[ci].label); }
    for (let row = 0; row < m.rows; row++) for (const ci of order) {
      const cell = m.foes.find(x => x.col === ci && x.row === row); if (!cell) continue;
      const d = h('div', 'ar-tc-foe' + (cell.filled ? ' filled' : '') + (cell.boss ? ' boss' : '') + (cell.mark ? ' marked' : ''), S); d.dataset.foe = cell.key;
      if (cell.filled) { h('span', 'k', d, cell.name); const t = h('span', 'm', d, cell.tag); t.dataset.cue = 'icon'; }
      if (cell.mark) { const mk = h('div', 'ar-tc-foemark' + (pulse ? ' pulse' : ''), d); mk.dataset.mark = 'foe'; mk.dataset.cue = 'icon'; h('span', 'ar-tc-target', mk, cell.mark); if (cell.markSub) h('small', 'ar-tc-targetsub', mk, cell.markSub); }
    }
  }

  private onClick(e: Event): void {
    const t = e.target as HTMLElement;
    const cell = t.closest('.ar-tc-cell[data-slot]') as HTMLElement | null;
    if (cell && this.root.contains(cell)) { this.act.pick(Number(cell.dataset.slot)); return; }
    const empty = t.closest('.ar-tc-cell.ally[data-cell]') as HTMLElement | null;
    if (empty && this.root.contains(empty)) { const [c, r] = (empty.dataset.cell ?? '').split(':').map(Number); this.act.place(c, r); return; }
    const b = t.closest('button') as HTMLButtonElement | null;
    if (b && this.root.contains(b)) {
      const d = b.dataset;
      if (d.act === 'back') this.act.back();
      else if (d.act === 'help') this.root.classList.toggle('help');
      else if (d.cycle !== undefined) this.act.cycle(Number(d.cycle));
      else if (d.pcycle !== undefined) this.act.policyCycle(Number(d.pcycle));
      else if ((d.focus === 'where' || d.focus === 'who') && d.val !== undefined) this.act.focus(d.focus, d.val);
      else if (d.policy) this.act.policy(d.policy);
      return;
    }
    const adv = t.closest('.ar-tc-adv') as HTMLElement | null;
    if (adv && this.root.contains(adv)) { this.act.advanced(); return; }
  }
}

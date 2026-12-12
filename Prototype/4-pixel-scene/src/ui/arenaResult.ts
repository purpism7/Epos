// 아레나 결과 창(v0 화면 1단계 — 화면 지시서 4절 · 경험 E-12 ⚑C): 승리 / 패배 / 무승부 + 판정 문구(시간 끝 «남은 체력 비율 a : e» · «동시 격파 — 무승부») ·
// 기사별 표(두 팀: 이름 · 성향 · 처치 · 쓰러짐 · 도움 · 준 피해 · 받은 피해 · 그로기 유발 · 필살기 시전/명중/차단당함 · 상대 필살기 차단 · 생존 초) · MVP ·
// «이긴 이유» 3줄(2단계 — 게임 층 src/game/arenaWhy.ts) · «결정적 장면» 목록(손맛 순간 — 경험 대장 J-1: 쓸어버림·차단·구했다, 그림 + 시각 + 글) ·
// 버튼(같은 편성 다시 · 다른 시드로 · 편성 바꾸기 · 리플레이 저장).
// 8단계(1초 층 2026-11-03 — 연구 노트 3절 ④ «순서가 뒤집혀 있다»): 승리/패배(가장 큼·골드) → MVP 초상+이름+한 줄 크게 → 이긴 이유 3줄 → 결정적 장면 → «표 펼치기 ▾»(기본 3칸 처치·준 피해·생존 → «전부 보기» 1번에 전부) ·
//   판정 문장은 작게 회색 · 뒤 HUD 는 완전히 덮음 · 골드 단추는 하나(«전리품 받기» 또는 «같은 편성 다시») · 나머지 외곽선.
// 검토 반영(2026-11-02 — 글을 안 읽으면 이겼는지 졌는지 몰랐음): 창 테두리·머리 띠를 승패 색으로(이김 금색 · 짐 빨강 · 무승부 회색) + 큰 그림(왕관 · 깨진 방패 · 저울) ·
//   두 팀 기사 그림 줄(쓰러진 기사 = 흐리게 + 빗금) · 시간 끝 판정이면 남은 체력 비율 막대 둘 · 쓰러진 기사 줄 = 회색 바탕 + 해골 그림.
// 틀 글(머리글·단추)은 게임 층이 문구 표(src/data/arenaText.json ui.result)에서 넘긴다. 적 팀의 방향 있는 성향 그림은 좌우를 뒤집는다.
// UI 층 — 숫자·글은 게임 층(arenaStats · arenaWhy · arenaLog)이 만든 것을 그대로 보여 준다.
import { fmt, h } from './dom.ts';
import { watchMore } from './scrollMore.ts';
import { iconSvg } from './arenaIcons.ts';

export type ResultRow = {
  name: string; dispLabel: string; tag: string; color: string; tagIcon: string; typeIcon: string; dead: boolean; mvp: boolean;
  kills: number; deaths: number; assists: number; dmgDealt: number; dmgTaken: number; groggy: number;
  ultCasts: number; ultHits: number; ultBroken: number; ultNone: boolean; breaks: number; aliveSec: number; score: number;
};
export type ResultModel = {
  outcome: 'win' | 'lose' | 'draw'; title: string; sub: string; seed: number;
  /** 큰 그림(승패) · 시간 끝 판정이면 두 팀 남은 체력 비율(0~1 — 막대), 아니면 null */
  icon: string; hp: [number, number] | null;
  teams: { team: 0 | 1; label: string; rows: ResultRow[] }[];
  /** 맨 위 이야기([전투] 다듬기 2026-11-16): 이번 판의 장면 1~2줄 + (진 판에만) 다음에 바꿔 볼 한 가지 — 없으면 null(옛 화면) */
  story?: { title: string; lines: { time: string; icon: string; team: number; text: string }[]; tip: { title: string; icon: string; text: string } | null } | null;
  why: { title: string; lines: { text: string; icon: string; team: number }[]; pending: string };
  /** 결정적 장면 목록(손맛 순간 — 시간 순) */
  scenes: { title: string; list: { time: string; icon: string; team: number; text: string; title: string; combo?: boolean }[] };
  /** 연계 횟수 한 줄(9단계 — MVP 아래 «연계 n회» · 연계 규칙이 꺼진 판이면 null) */
  combo: { text: string; tip: string; n: number } | null;
  mvpNote: string;
  /** MVP 크게(8단계): 초상(종류 그림) · 이름 · 성향 꼬리표 · 한 줄(처치·준 피해·생존) — 없으면(무승부에 MVP 없음 등) null */
  mvp: { /** 배지 글(빈 글·없음 = «MVP») — 진 판의 «우리 쪽 으뜸» */ badge?: string; name: string; typeIcon: string; tag: string; color: string; tagIcon: string; dispLabel: string; team: 0 | 1; line: string } | null;
  /** 도움 시간 창(초 — 문구 표 mvp.assistSec) */
  assistSec: number;
  /** «노드맵으로»/«처음으로» 단추 글(흐름 껍데기 6단계 — 던전·기사대전 흐름일 때만 · 빈 글이면 단추 없음) */
  home: string;
  /** 던전 전투 승리(7단계): «전리품 받기» 단추 글('' = 없음) */
  loot: string;
  /** 같은 판을 다시 싸우는 단추(같은 편성 다시 · 다른 시드로 · 편성 바꾸기)를 보이나 — 던전 흐름은 false(9단계 «이긴 노드 = 반복 금지») */
  retry: boolean;
  /** 던전에서 짐(9단계 — 제제 확정): 단추 둘 «다시하기»(골드 · 같은 노드 재도전) · «물러나기»(던전 끝) — 글은 문구 표 · 아니면 null */
  lose: { retry: string; retreat: string } | null;
};
export type ArenaResultActions = { again(): void; reseed(): void; setup(): void; save(): void; home(): void; loot(): void; retry(): void; retreat(): void };
/** 틀 글(문구 표 ui.result — cols = [칸 머리, 풀이] · {sec}·{seed} 자리표시) */
export type ResultLabels = { name: string; disp: string; mvp: string; pending: string; cols: [string, string][]; again: string; againTip: string; reseed: string; reseedTip: string; setup: string; save: string; saveTip: string; hpTip: string; mvpLine: string; tableOpen: string; tableClose: string; colsAll: string; colsBasic: string; basic: string[] };

export class ArenaResult {
  readonly root: HTMLElement;
  private card: HTMLElement;
  private act: ArenaResultActions;
  private L: ResultLabels;
  /** 표 펼침·전부 보기(8단계 — 창을 닫아도 기억: 같은 사람이 같은 판을 여러 번 보니) */
  tableOpen = false; allCols = false;
  constructor(parent: HTMLElement, act: ArenaResultActions, labels: ResultLabels) {
    this.act = act; this.L = labels;
    this.root = h('div', 'ar-result hidden', parent);
    this.card = h('div', 'ar-result-card', this.root);
  }
  get visible(): boolean { return !this.root.classList.contains('hidden'); }
  hide(): void { this.root.classList.add('hidden'); }
  show(m: ResultModel): void {
    const c = this.card, L = this.L; c.replaceChildren(); c.dataset.outcome = m.outcome;
    const head = h('div', 'ar-res-head', c);
    const oi = h('i', 'ar-res-icon', head); oi.innerHTML = iconSvg(m.icon); oi.dataset.cue = 'icon'; oi.dataset.item = 'outcome';
    h('h2', 'ar-res-title', head, m.title); h('div', 'ar-res-sub', head, m.sub);   // 판정 문장은 작게 회색(CSS — 8단계)
    // 두 팀 기사 그림 줄(쓰러진 기사 = 흐리게 + 빗금) · 시간 끝이면 남은 체력 막대
    const vs = h('div', 'ar-res-vs', head); vs.dataset.cue = 'icon';
    m.teams.forEach((t, ti) => {
      const side = h('div', 'ar-res-pips ' + (t.team === 0 ? 'ally' : 'enemy'), vs);
      for (const r of t.rows) { const p = h('i', 'ar-res-pip' + (r.dead ? ' dead' : ''), side); p.innerHTML = iconSvg(r.typeIcon); p.title = r.name; }
      if (m.hp) { const bar = h('div', 'ar-res-hp ' + (t.team === 0 ? 'ally' : 'enemy'), side); bar.title = L.hpTip; bar.dataset.cue = 'color'; const f = h('i', '', bar); f.style.width = `${(Math.max(0, Math.min(1, m.hp[t.team])) * 100).toFixed(1)}%`; }
      if (ti === 0) { const sw = h('i', 'ar-res-vsmark', vs); sw.innerHTML = iconSvg('swords'); }
    });
    // 맨 위 이야기([전투] 다듬기 2026-11-16 — 머리 띠 안 둘째 줄): 이번 판의 장면 1~2줄 + (진 판에만) 다음에 바꿔 볼 한 가지 · 그 아래가 가장 빛난 기사(MVP)
    if (m.story && (m.story.lines.length || m.story.tip)) {
      const st = h('div', 'ar-res-story', head); st.dataset.item = 'story';
      if (m.story.lines.length) {
        h('small', 'ar-res-story-title', st, m.story.title);
        for (const l of m.story.lines) { const row = h('div', 'ar-res-story-line ' + (l.team === 0 ? 'ally' : 'enemy'), st); row.dataset.item = 'story-line'; const i = h('i', '', row); i.innerHTML = iconSvg(l.icon, l.team === 1); i.dataset.cue = 'icon'; if (l.time) h('small', '', row, l.time); h('span', '', row, l.text); }
      }
      if (m.story.tip) { const tp = h('div', 'ar-res-tip', st); tp.dataset.item = 'tip'; const i = h('i', '', tp); i.innerHTML = iconSvg(m.story.tip.icon); i.dataset.cue = 'icon'; h('b', '', tp, m.story.tip.title); h('span', '', tp, m.story.tip.text); }
    }
    // 가운데 묶음(추측판 2026-11-16): 낮은 가로 화면(핸드폰)에서 그릴 때만 가운데를 묶어 그 묶음만 세로로 끌리게 한다 — 단추 줄은 늘 아래에 자리를 차지한다. 넓은 화면은 묶지 않는다(자식 순서 옛 그대로 — 시험 arena-1sec 가 그 순서를 본다).
    const mid = window.matchMedia?.('(max-height: 500px)').matches ? h('div', 'ar-res-mid', c) : c;
    if (mid !== c) watchMore(mid);   // 아래가 잘리면 «더 있음» 표시
    // ② MVP 크게(8단계 — 표에서 꺼내 초상 + 이름 + 한 줄: 이기면 «누구 덕인가»가 1초 층)
    if (m.mvp) {
      const mv = h('section', 'ar-res-mvp ' + (m.mvp.team === 0 ? 'ally' : 'enemy'), mid); mv.dataset.item = 'mvp';
      const mi = h('i', 'ar-res-mvp-ico', mv); mi.innerHTML = iconSvg(m.mvp.typeIcon); mi.dataset.cue = 'icon';
      const mt = h('div', 'ar-res-mvp-text', mv);
      const top = h('div', 'ar-res-mvp-top', mt); const badge = h('b', 'ar-mvp-big', top, m.mvp.badge || L.mvp); badge.title = m.mvpNote; h('b', 'ar-res-mvp-name', top, m.mvp.name);
      const tg = h('span', 'ar-tag', top); tg.style.setProperty('--tag', m.mvp.color); tg.dataset.cue = 'icon'; const tgi = h('i', '', tg); tgi.innerHTML = iconSvg(m.mvp.tagIcon, m.mvp.team === 1); h('span', '', tg, m.mvp.tag); h('small', '', top, m.mvp.dispLabel);
      h('div', 'ar-res-mvp-line', mt, m.mvp.line);
      if (m.combo) this.comboLine(mt, m.combo);
    } else if (m.combo) this.comboLine(head, m.combo);
    // ③ 이긴 이유 3줄 · ④ 결정적 장면 — 표보다 먼저(8단계)
    this.why(mid, m);
    // ⑤ 표 펼치기(기본 접힘 · 기본 3칸 · «전부 보기» 1번에 전부 — 열기 단계 2번 상한)
    const wrap = h('div', 'ar-res-table', mid); wrap.dataset.open = this.tableOpen ? '1' : '0'; wrap.dataset.cols = this.allCols ? 'all' : 'basic';
    const tbar = h('div', 'ar-res-tablebar', wrap);
    const tbtn = h('button', 'btn small ar-res-tablebtn', tbar, this.tableOpen ? L.tableClose : L.tableOpen);
    const cbtn = h('button', 'btn small ar-res-colsbtn', tbar, this.allCols ? L.colsBasic : L.colsAll);
    tbtn.onclick = () => { this.tableOpen = !this.tableOpen; wrap.dataset.open = this.tableOpen ? '1' : '0'; tbtn.textContent = this.tableOpen ? L.tableClose : L.tableOpen; };
    cbtn.onclick = () => { this.allCols = !this.allCols; wrap.dataset.cols = this.allCols ? 'all' : 'basic'; cbtn.textContent = this.allCols ? L.colsBasic : L.colsAll; };
    const basic = L.cols.map(([t]) => L.basic.includes(t));
    const tb = h('table', '', wrap);
    const hr = h('tr', '', h('thead', '', tb));
    h('th', 'name', hr, L.name); h('th', 'disp', hr, L.disp);
    L.cols.forEach(([t, tip], i) => { const th = h('th', basic[i] ? 'basic' : '', hr, t); th.title = fmt(tip, { sec: m.assistSec }); });
    const body = h('tbody', '', tb);
    for (const team of m.teams) {
      const flip = team.team === 1;
      const sep = h('tr', 'ar-res-team ' + (team.team === 0 ? 'ally' : 'enemy'), body); const td = h('td', '', sep, team.label); td.colSpan = 2 + L.cols.length;
      for (const r of team.rows) {
        const tr = h('tr', (team.team === 0 ? 'ally' : 'enemy') + (r.dead ? ' dead' : '') + (r.mvp ? ' mvp' : ''), body); tr.dataset.item = 'row';
        const n = h('td', 'name', tr);
        if (r.dead) { const sk = h('i', 'ar-res-down', n); sk.innerHTML = iconSvg('down'); sk.dataset.cue = 'icon'; }
        h('span', '', n, r.name); if (r.mvp) { const b = h('b', 'ar-mvp', n, L.mvp); b.title = m.mvpNote; }
        const d = h('td', 'disp', tr); const t = h('span', 'ar-tag', d); t.style.setProperty('--tag', r.color); t.dataset.cue = 'icon'; const ti = h('i', '', t); ti.innerHTML = iconSvg(r.tagIcon, flip); h('span', '', t, r.tag); h('small', '', d, r.dispLabel);
        const cells = [r.kills, r.deaths, r.assists, Math.round(r.dmgDealt), Math.round(r.dmgTaken), r.groggy, r.ultNone ? '—' : `${r.ultCasts}/${r.ultHits}/${r.ultBroken}`, r.breaks, r.aliveSec.toFixed(1)];
        cells.forEach((v, i) => h('td', 'num' + (basic[i] ? ' basic' : ''), tr, String(v)));
      }
    }
    const row = h('div', 'ar-res-btns', c);
    // 골드 단추는 하나(8단계): «전리품 받기»가 있으면 그것, 없으면 «같은 편성 다시» · 나머지 외곽선
    const btn = (cls: string, icon: string, text: string, tip: string, on: () => void, primary = false) => { const b = h('button', 'btn ' + cls + (primary ? ' ar-primary' : ''), row); const i = h('i', '', b); i.innerHTML = iconSvg(icon); i.dataset.cue = 'icon'; h('span', '', b, text); if (tip) b.title = tip; b.onclick = on; return b; };
    if (m.loot) btn('ar-loot', 'pouch', m.loot, '', () => this.act.loot(), true);   // 던전 전투 승리(7단계) — 맨 앞 큰 단추
    if (m.lose) {   // 던전에서 짐 = 단추 둘뿐(제제 확정): «다시하기»(골드) · «물러나기»
      btn('ar-retry', 'play', m.lose.retry, '', () => this.act.retry(), true);
      btn('ar-retreat', 'back', m.lose.retreat, '', () => this.act.retreat());
      this.root.classList.remove('hidden'); return;
    }
    if (m.retry) {
      btn('ar-again', 'play', L.again, fmt(L.againTip, { seed: m.seed }), () => this.act.again(), !m.loot);
      btn('ar-reseed', 'dice', L.reseed, fmt(L.reseedTip, { seed: m.seed + 1 }), () => this.act.reseed());
      btn('ar-setup-btn', 'roster', L.setup, '', () => this.act.setup());
    }
    btn('ar-save', 'log', L.save, L.saveTip, () => this.act.save());
    if (m.home) btn('ar-home', 'back', m.home, '', () => this.act.home());
    this.root.classList.remove('hidden');
  }

  /** «연계 n회» 한 줄(9단계 — MVP 아래 · 고리 그림 + 글 · 0회면 흐리게). */
  private comboLine(parent: HTMLElement, cb: { text: string; tip: string; n: number }): void {
    const el = h('div', 'ar-res-combo' + (cb.n > 0 ? '' : ' zero'), parent); el.dataset.item = 'combo'; el.dataset.n = String(cb.n); el.dataset.cue = 'icon'; el.title = cb.tip;
    const i = h('i', '', el); i.innerHTML = iconSvg('link'); h('b', '', el, cb.text);
  }
  /** «이긴 이유» 3줄 + «결정적 장면» 목록. */
  private why(c: HTMLElement, m: ResultModel): void {
    const L = this.L;
    const why = h('section', 'ar-why', c);
    h('h3', '', why, m.why.title);
    const ol = h('ol', '', why);
    for (const l of m.why.lines) { const li = h('li', '', ol); li.dataset.item = 'why'; const i = h('i', '', li); i.innerHTML = iconSvg(l.icon, l.team === 1); i.dataset.cue = 'icon'; h('span', '', li, l.text); }
    if (!m.why.lines.length) for (let i = 0; i < 3; i++) h('li', 'pending', ol, L.pending);
    if (m.why.pending) h('small', 'ar-why-note', why, m.why.pending);
    if (m.scenes.list.length) {
      const sc = h('section', 'ar-scenes', c); h('h3', '', sc, m.scenes.title);
      for (const x of m.scenes.list) {
        const row = h('div', 'ar-scene ' + (x.team === 0 ? 'ally' : 'enemy') + (x.combo ? ' combo' : ''), sc); row.dataset.item = 'scene';
        const ic = h('i', '', row); ic.innerHTML = iconSvg(x.icon); ic.dataset.cue = 'icon'; ic.title = x.title;
        h('small', '', row, x.time); h('span', '', row, x.text);
      }
    }
  }
}

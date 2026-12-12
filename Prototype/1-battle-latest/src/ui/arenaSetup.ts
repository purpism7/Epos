// 아레나 편성 창(v0 화면 1단계 — 화면 지시서 2절 · 경험 E-22 ⚑C): 아군 칸(종류·성향 + 한 줄 설명·줄) · 적 방식(기본 / 무작위(시드) / 거울) + 적 칸 보기 ·
// 시드(주사위 = 무작위) · 3 대 3 / 4 대 4 · 팀 전술 버튼 켜기 · «전투 시작». 마법 기사의 효과 없는 성향 등은 작은 주의 글(시뮬 보고서 10-5).
// 2단계(읽힘 층): 성향 꼬리표에 성향 그림(의도 그림과 같은 체계 — 경험 대장 2-7 R-1) · «보기» 칸(성향 꼬리표 T · 선 L · 의도 I · 글 G · 말풍선 B · 판단 J · 기록 K — 지시서 3-2 «편성 창에도 칸»).
// 시드 칸이 바뀌면 창 전체를 다시 그리지 않고 «적 칸·시드»만 고친다(refresh — 검토 반영 2026-11-02: 시드를 친 뒤 «전투 시작»을 한 번 누르면 그 사이 창이 다시 그려져 단추가 바뀌어 클릭이 먹히지 않았음).
// 틀 글(머리글·단추 글)은 게임 층이 문구 표(src/data/arenaText.json ui.setup)에서 넘긴다. 적 칸의 방향 있는 성향 그림은 좌우를 뒤집는다(적은 왼쪽으로 온다).
// UI 층 — 규칙을 모른다: 게임 층이 «보일 것»(SetupModel)을 넘기고, 사람이 바꾼 것은 콜백(SetupActions)으로만 알린다(편성 계산·저장·미리보기는 게임 층).
import { fmt, h } from './dom.ts';
import { iconSvg } from './arenaIcons.ts';
import { ViewChips, type ViewChip } from './arenaViews.ts';

export type Row = 'front' | 'back';
export type SetupOption = { key: string; label: string };
export type SetupSlot = { type: string; disp: string; row: Row; name: string; icon: string; tag: string; color: string; dispIcon: string; desc: string; cautions: string[] };
export type SetupEnemy = { name: string; note?: string; icon: string; dispLabel: string; tag: string; color: string; dispIcon: string; row: Row };
export type SetupModel = {
  types: (SetupOption & { icon: string })[];
  disps: (SetupOption & { tag: string; color: string })[];
  rows: Record<Row, string>;
  enemyModes: SetupOption[];
  ally: SetupSlot[]; enemy: SetupEnemy[]; enemyMode: string;
  seed: number; size: 3 | 4; tactics: boolean;
  /** 보기 스위치(읽힘 층) */
  views: ViewChip[];
  /** «돌아가기» 단추 글(인카운트에서 왔을 때만 — 6단계 · 빈 글이면 단추 없음) */
  back: string;
  /** 던전 흐름(8단계 이정표 5 ② — 🔵 제제 채택): 적 칸 = 그 노드의 몬스터(인카운트와 같은 그림) · 적 방식 칩(기본/무작위/거울)은 숨김 */
  enemyLocked: boolean;
  /** 2차(명세 판): «4 대 4»를 못 고르는 까닭(빈 글 = 고를 수 있음) — 넷째 인물이 없을 때 단추를 흐리게 + 이 한 줄 */
  size4Note: string;
};
export type SetupActions = {
  slot(i: number, patch: { type?: string; disp?: string; row?: Row }): void;
  enemyMode(m: string): void; seed(v: string): void; reseed(): void; size(n: 3 | 4): void; tactics(on: boolean): void; start(): void; back(): void;
  /** 보기 스위치 하나 켜기·끄기 */
  view(key: string): void;
};
/** 틀 글(문구 표 ui.setup — {n} = 인원 · {text} = 주의 글) */
export type SetupLabels = { title: string; lead: string; ally: string; enemy: string; dispTip: string; caution: string; seed: string; seedTip: string; reseedTip: string; size: string; tactics: string; views: string; start: string; startKey: string };

/** 성향 꼬리표: 성향 색 알약 + 성향 그림 + 짧은 글(«글 안 읽고»도 색·그림으로 구별). mirror = 적 칸(방향 있는 그림 좌우 뒤집기). */
const tagEl = (parent: HTMLElement, text: string, color: string, icon: string, mirror = false): HTMLElement => { const t = h('span', 'ar-tag', parent); t.style.setProperty('--tag', color); t.dataset.cue = 'icon'; const i = h('i', '', t); i.innerHTML = iconSvg(icon, mirror); h('span', '', t, text); return t; };
const icoEl = (parent: HTMLElement, icon: string): HTMLElement => { const i = h('span', 'ar-ico', parent); i.innerHTML = iconSvg(icon); return i; };

export class ArenaSetup {
  readonly root: HTMLElement;
  private card: HTMLElement;
  private act: SetupActions;
  private L: SetupLabels; private keyTip: string;
  /** 지금 그린 모델 · 적 칸 묶음 · 시드 칸(refresh 가 이것만 고친다) */
  private m: SetupModel | null = null;
  private enemyList: HTMLElement | null = null;
  private seedInp: HTMLInputElement | null = null;
  constructor(parent: HTMLElement, act: SetupActions, labels: SetupLabels, viewKeyTip: string) {
    this.act = act; this.L = labels; this.keyTip = viewKeyTip;
    this.root = h('div', 'ar-setup hidden', parent);
    this.card = h('div', 'ar-setup-card', this.root);
    // 한 곳에서 받는다(다시 그려도 리스너가 쌓이지 않게): 버튼은 data-* 로 무엇인지 안다
    this.root.addEventListener('click', e => this.onClick(e));
    this.root.addEventListener('change', e => this.onChange(e));
    // 시드 칸·성향 고르기에서 친 키(숫자·Enter)는 게임 입력(창 전체 키 듣기)으로 새지 않게 — Enter 로 시드를 넣다가 전투가 시작되지 않게.
    // 시드 칸의 Enter = 값을 넣고 칸에서 나옴(다음 Enter 가 «전투 시작» — 옛 두 번 누르기 그대로)
    this.root.addEventListener('keydown', e => {
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement) e.stopPropagation();
      if (t instanceof HTMLInputElement && t.classList.contains('ar-seed-input') && e.key === 'Enter') { e.preventDefault(); t.blur(); }
    });
  }
  get visible(): boolean { return !this.root.classList.contains('hidden'); }
  hide(): void { this.root.classList.add('hidden'); }
  /** 편성 창을 (다시) 그려 보인다 — 칸·성향·인원 등이 바뀌면 통째로 그린다(칸 수십 개라 가볍다). */
  show(m: SetupModel): void {
    const c = this.card, L = this.L; c.replaceChildren(); this.m = m;
    const head = h('div', 'ar-setup-head', c);
    h('h2', '', head, L.title);
    h('small', '', head, fmt(L.lead, { n: m.size }));
    const cols = h('div', 'ar-setup-cols', c);
    // 아군 칸
    const ally = h('section', 'ar-col ally', cols); h('h3', '', ally, L.ally);
    m.ally.forEach((s, i) => {
      const box = h('div', 'ar-slot', ally); box.dataset.slot = String(i);
      const top = h('div', 'ar-slot-top', box);
      icoEl(top, s.icon); h('b', 'ar-slot-name', top, s.name);
      const rows = h('span', 'ar-rowsw', top);
      for (const r of ['front', 'back'] as const) { const b = h('button', 'ar-chip' + (s.row === r ? ' on' : ''), rows, m.rows[r]); b.dataset.slot = String(i); b.dataset.row = r; }
      const types = h('div', 'ar-types', box);
      for (const t of m.types) { const b = h('button', 'ar-type' + (s.type === t.key ? ' on' : ''), types); b.dataset.slot = String(i); b.dataset.type = t.key; icoEl(b, t.icon); h('span', '', b, t.label); }
      const line = h('div', 'ar-disp-line', box);
      const sel = h('select', 'ar-disp', line); sel.dataset.slot = String(i); sel.title = L.dispTip;
      for (const d of m.disps) { const o = h('option', '', sel, d.label); o.value = d.key; if (d.key === s.disp) o.selected = true; }
      tagEl(line, s.tag, s.color, s.dispIcon);
      h('div', 'ar-desc', box, s.desc);
      for (const t of s.cautions) h('div', 'ar-caution', box, fmt(L.caution, { text: t }));
    });
    // 적
    const enemy = h('section', 'ar-col enemy', cols); h('h3', '', enemy, L.enemy);
    const modes = h('div', 'ar-modes' + (m.enemyLocked ? ' hidden' : ''), enemy);
    for (const md of m.enemyModes) { const b = h('button', 'ar-chip' + (m.enemyMode === md.key ? ' on' : ''), modes, md.label); b.dataset.mode = md.key; }
    this.enemyList = h('div', 'ar-elist', enemy);
    this.renderEnemy(m);
    // 판 설정
    const opts = h('div', 'ar-setup-opts', c);
    const seedBox = h('label', 'ar-seed', opts); h('span', '', seedBox, L.seed);
    const inp = this.seedInp = h('input', 'ar-seed-input', seedBox); inp.type = 'number'; inp.min = '1'; inp.step = '1'; inp.value = String(m.seed); inp.title = L.seedTip;
    const rs = h('button', 'ar-chip ar-dice', seedBox); rs.dataset.act = 'reseed'; rs.title = L.reseedTip; rs.innerHTML = iconSvg('dice'); rs.dataset.cue = 'icon';
    const sizes = h('span', 'ar-size', opts);
    for (const n of [3, 4] as const) { const off = n === 4 && !!m.size4Note; const b = h('button', 'ar-chip' + (m.size === n ? ' on' : '') + (off ? ' dim' : ''), sizes, fmt(L.size, { n })); b.dataset.size = String(n); if (off) { b.disabled = true; b.title = m.size4Note; } }
    if (m.size4Note) h('small', 'ar-size-note', sizes, m.size4Note);
    const tl = h('label', 'ar-tactics', opts); const cb = h('input', 'ar-tactics-input', tl); cb.type = 'checkbox'; cb.checked = m.tactics; h('span', '', tl, L.tactics);
    // 보기(읽힘 층 켜기·끄기 — 전투 중에도 왼쪽 위 단추·키로 바꿀 수 있다)
    const vw = h('div', 'ar-setup-views', c); h('span', '', vw, L.views);
    new ViewChips(vw, 'setup', k => this.act.view(k), this.keyTip).set(m.views);
    const foot = h('div', 'ar-setup-foot', c);
    if (m.back) { const bk = h('button', 'btn ar-setup-back', foot, m.back); bk.dataset.act = 'back'; }
    const go = h('button', 'ar-start', foot); go.dataset.act = 'start'; h('b', '', go, L.start); h('kbd', '', go, L.startKey);
    this.root.classList.remove('hidden');
  }
  /** 시드만 바뀜(적이 무작위면 적 칸도): 창을 통째로 다시 그리지 않고 적 칸·시드 칸만(지금 고치는 중인 칸은 그대로). */
  refresh(m: SetupModel): void {
    if (!this.m || !this.enemyList || !this.root.contains(this.enemyList)) { this.show(m); return; }
    this.m = m; this.renderEnemy(m);
    if (this.seedInp && document.activeElement !== this.seedInp && this.seedInp.value !== String(m.seed)) this.seedInp.value = String(m.seed);
  }
  private renderEnemy(m: SetupModel): void {
    const list = this.enemyList!; list.replaceChildren();
    for (const k of m.enemy) {
      const row = h('div', 'ar-eslot', list);
      icoEl(row, k.icon); h('b', 'ar-slot-name', row, k.name); if (k.note) h('small', 'ar-eslot-note', row, k.note); if (k.tag) tagEl(row, k.tag, k.color, k.dispIcon, true);   // 꼬리표 없음(던전 몬스터) = 안 그림
      h('span', 'ar-eslot-disp', row, k.dispLabel); h('small', 'ar-eslot-row', row, m.rows[k.row]);
    }
  }
  private onClick(e: Event): void {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b || !this.root.contains(b)) return;
    const d = b.dataset, slot = d.slot !== undefined ? Number(d.slot) : -1;
    if (d.act === 'start') {
      // 시드 칸에 친 값이 아직 안 들어갔으면(칸에서 나오기 전에 누름) 먼저 넣고 시작
      const inp = this.seedInp; if (inp && this.m && inp.value !== String(this.m.seed)) this.act.seed(inp.value);
      this.act.start();
    }
    else if (d.act === 'reseed') this.act.reseed();
    else if (d.act === 'back') this.act.back();
    else if (d.mode) this.act.enemyMode(d.mode);
    else if (d.size) this.act.size(d.size === '4' ? 4 : 3);
    else if (slot >= 0 && d.type) this.act.slot(slot, { type: d.type });
    else if (slot >= 0 && (d.row === 'front' || d.row === 'back')) this.act.slot(slot, { row: d.row });
  }
  private onChange(e: Event): void {
    const t = e.target as HTMLElement;
    if (t instanceof HTMLSelectElement && t.classList.contains('ar-disp')) this.act.slot(Number(t.dataset.slot), { disp: t.value });
    else if (t instanceof HTMLInputElement && t.classList.contains('ar-seed-input')) this.act.seed(t.value);
    else if (t instanceof HTMLInputElement && t.classList.contains('ar-tactics-input')) this.act.tactics(t.checked);
  }
}

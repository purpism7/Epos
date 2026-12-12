// 흐름 껍데기 화면 DOM(6단계 2026-11-03 — 02_시스템설계/v0-구현보고-화면.md): 첫 화면 start(«기사대전» / «던전») · 노드맵 map · 인카운트 encounter(적 배치 자리표시 + «전술 변경» «편성(성향·시드)» «전투 시작» · «돌아가기»).
// 7단계(던전 과정 껍데기 — 제제 «몬스터 배치 · 아이템 장착 · 유물»): 노드맵 = 양피지 위 육각 칸·점선 갈림길·진행 잠금 · 전리품 loot · 장착 equip · 유물 relic · 휴식 rest · 이벤트 event — 맨 위 한 줄 «지금 하는 일» · 큰 단추.
// UI 층 — 데이터를 모른다: 게임 층이 «보일 것»(StartModel · MapModel · EncounterModel)을 넘기고, 누른 것은 data-act 로 콜백 하나(FlowScreenActions.act). 전이는 게임 층(flowStep)이 정한다.
import { h } from './dom.ts';
import { watchMore } from './scrollMore.ts';
import { iconSvg } from './arenaIcons.ts';
import type { EncounterModel, StartModel } from '../game/arenaTactics.ts';
import type { DungeonMapModel, EquipModel, LootModel, NoteModel, RelicModel } from '../game/arenaDungeon.ts';

export type FlowScreenActions = { act(name: string, arg: number): void };
/** 새 화면(7단계 — 제제 «딱 보기에도 재밌고, 하기 쉽다고»): 맨 위 한 줄 «지금 하는 일» · 글 최소 · 큰 단추. */
type FlowKind = 'start' | 'map' | 'encounter' | 'loot' | 'equip' | 'relic' | 'rest' | 'event' | '';

export class ArenaFlowScreen {
  readonly root: HTMLElement;
  private card: HTMLElement;
  private act: FlowScreenActions;
  /** 지금 보이는 화면 이름(시험용) */
  kind: FlowKind = '';
  constructor(parent: HTMLElement, act: FlowScreenActions) {
    this.act = act;
    this.root = h('div', 'ar-flow hidden', parent);
    this.card = h('div', 'ar-flow-card', this.root);
    this.root.addEventListener('click', e => this.onClick(e));
  }
  get visible(): boolean { return !this.root.classList.contains('hidden'); }
  hide(): void { this.root.classList.add('hidden'); this.kind = ''; }

  /** 첫 화면: 맨 위 제목 «에포스:기사전투»(흰색·크게 — 금색은 고른 단추에만, 8단계 «골드 한 곳») + 작은 글 한 줄 + 단추 둘(기사대전 / 던전). 12단계 2026-11-08 — 옛 «에포스 아레나 v0» 제목·설명 줄은 그리지 않는다(game 이 빈 글일 때만 옛 title). */
  showStart(m: StartModel): void {
    const c = this.begin('start'); c.dataset.kind = 'start';
    h('h1', 'ar-fl-title', c, m.game || m.title);
    if (m.sub) h('p', 'ar-fl-sub', c, m.sub);
    const row = h('div', 'ar-fl-choices', c);
    for (const [act, label, note] of [['duel', m.duel, m.duelNote], ['dungeon', m.dungeon, m.dungeonNote]] as const) {
      const b = h('button', 'ar-fl-choice', row); b.dataset.act = act; h('b', '', b, label); h('small', '', b, note);
    }
    if (m.resume) { const b = h('button', 'ar-fl-choice resume', row); b.dataset.act = 'resume'; h('b', '', b, m.resume); }   // 8단계 이정표 5: 저장된 던전이 있을 때만
    this.root.classList.remove('hidden');
  }

  /** 노드맵(7단계 — 참고 그림 꼴): 양피지 판 위 육각 칸 + 그림 · 칸 사이 점선(갈림길) · 왼쪽 → 오른쪽 · 지나온 = 흐림 · 지금 = 금색 고리 · 갈 수 있는 칸 = 밝음(이것만 눌린다 — 잠긴 칸은 pointer-events 없음) · 아래 스테이지 이름. */
  showMap(m: DungeonMapModel): void {
    const c = this.begin('map'); c.dataset.kind = 'map';
    this.nowLine(c, m.now);
    const head = h('div', 'ar-fl-head', c); h('h2', '', head, m.title); h('small', '', head, m.lead);
    const bag = h('span', 'ar-fl-bag', head); bag.dataset.cue = 'icon';
    const bi = h('i', '', bag); bi.innerHTML = iconSvg('armor'); h('b', '', bag, String(m.bag.items)); bag.title = m.bag.itemsLabel;
    const ri = h('i', '', bag); ri.innerHTML = iconSvg('relic'); const rb = h('b', '', bag, String(m.bag.relics)); rb.dataset.bag = 'relics';
    const W = 1000, H = 340;
    const parch = h('div', 'ar-fl-parch', c); parch.dataset.cue = 'color';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'ar-fl-edges'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('preserveAspectRatio', 'none');
    const ey = m.nodes.map(n => n.y), eLo = Math.min(...ey), eHi = Math.max(...ey), py = (y: number) => (eHi > eLo ? (y - eLo) / (eHi - eLo) * 100 : 50);
    for (const e of m.edges) {
      const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      l.setAttribute('x1', (e.x1 / 100 * W).toFixed(1)); l.setAttribute('y1', (py(e.y1) / 100 * H).toFixed(1)); l.setAttribute('x2', (e.x2 / 100 * W).toFixed(1)); l.setAttribute('y2', (py(e.y2) / 100 * H).toFixed(1));
      l.setAttribute('class', 'ar-fl-edge' + (e.lit ? ' lit' : '')); l.setAttribute('vector-effect', 'non-scaling-stroke'); svg.appendChild(l);
    }
    // 칸과 점선은 양피지 안쪽 띠에 놓는다(위아래로 칸 반 높이만큼 들여 — 맨 위·맨 아래 줄의 칸이 틀 밖으로 나가지 않게)
    const field = h('div', 'ar-fl-field', parch);
    field.appendChild(svg);
    for (const n of m.nodes) {
      const b = h('button', `ar-fl-node k-${n.kind} st-${n.state}` + (n.last ? ' last' : ''), field); b.dataset.act = 'node'; b.dataset.node = String(n.i); b.dataset.state = n.state;
      b.style.left = `${n.x.toFixed(2)}%`; b.style.top = `${py(n.y).toFixed(2)}%`; b.title = `${n.label} · ${n.sub}`;
      if (n.state === 'locked' || n.state === 'done') b.setAttribute('aria-disabled', 'true');
      const hex = h('span', 'ar-fl-hex', b); hex.dataset.cue = 'icon'; const ic = h('i', '', hex); ic.innerHTML = iconSvg(n.icon);
      const k = h('span', 'ar-fl-nodekind', b, n.kindLabel); k.dataset.cue = 'color';
      h('b', '', b, n.label);
    }
    const st = h('div', 'ar-fl-stage', c); h('b', '', st, m.stage); h('small', '', st, m.legend);
    const foot = h('div', 'ar-fl-foot', c);
    const back = h('button', m.ended ? 'ar-start ar-fl-big ar-fl-back' : 'btn ar-fl-back', foot, m.back); back.dataset.act = 'back';
    this.root.classList.remove('hidden');
  }

  /** 전리품(7단계): «전리품을 얻었다 → 기사에게 입히자» · 아이템 카드 1~2 · 큰 단추 «기사에게 입히기» · 작은 «노드맵으로». */
  showLoot(m: LootModel): void {
    const c = this.begin('loot'); c.dataset.kind = 'loot';
    this.nowLine(c, m.now);
    const head = h('div', 'ar-fl-head', c); h('h2', '', head, m.title);
    const row = h('div', 'ar-fl-items', c);
    for (const it of m.items) this.itemCard(row, it.i, it.icon, it.name, it.effect, it.partLabel, false, false);
    const btns = h('div', 'ar-fl-btns', c);
    const go = h('button', 'ar-start ar-fl-big', btns); go.dataset.act = 'equip'; const gi = h('i', '', go); gi.innerHTML = iconSvg('armor'); h('b', '', go, m.equip); h('kbd', '', go, 'Enter');
    // 8단계 이정표 5 ①: 전리품을 건너뛰는 «노드맵으로»는 없다 — 결과 → 전리품 → 장착 → 노드맵 순서 강제(장착 화면의 «노드맵으로»가 끝)
    this.root.classList.remove('hidden');
  }

  /** 장착(7단계): 왼쪽 입힐 것(누르면 고름) · 오른쪽 기사 카드 3 + 부위 칸 3(고른 것이 있을 때 기사를 누르면 들어감 — 표시만) · 큰 단추 «노드맵으로». */
  showEquip(m: EquipModel): void {
    const c = this.begin('equip'); c.dataset.kind = 'equip'; c.dataset.picked = m.picked ? '1' : '0';
    this.nowLine(c, m.now);
    const head = h('div', 'ar-fl-head', c); h('h2', '', head, m.title); if (m.hint) h('small', 'ar-fl-hint', head, m.hint);
    const wrap = h('div', 'ar-fl-equip', c);
    const left = h('section', 'ar-fl-lootcol', wrap); h('h3', '', left, m.itemsHead);
    if (!m.items.length) h('div', 'ar-fl-noenemy', left, m.none);
    for (const it of m.items) this.itemCard(left, it.i, it.icon, it.name, it.effect, it.partLabel, true, it.sel);
    const right = h('section', 'ar-fl-knights', wrap); h('h3', '', right, m.knightsHead);
    const grid = h('div', 'ar-fl-kgrid', right);
    for (const k of m.knights) {
      const b = h('button', 'ar-fl-knight' + (m.picked ? ' can' : ''), grid); b.dataset.act = 'wear'; b.dataset.slot = String(k.slot);
      const top = h('div', 'ar-fl-kname', b); const ki = h('i', '', top); ki.innerHTML = iconSvg(k.icon); ki.dataset.cue = 'icon'; h('b', '', top, k.name);
      for (const p of k.parts) { const row = h('div', 'ar-fl-part', b); row.dataset.part = p.key; const pi = h('i', '', row); pi.innerHTML = iconSvg(p.icon); pi.dataset.cue = 'icon'; h('small', '', row, p.label); const v = h('span', 'ar-fl-partval', row, p.item); v.dataset.slot = String(k.slot); }
    }
    const btns = h('div', 'ar-fl-btns', c);
    const go = h('button', 'ar-start ar-fl-big', btns); go.dataset.act = 'map'; const gi = h('i', '', go); gi.innerHTML = iconSvg('go'); h('b', '', go, m.done); h('kbd', '', go, 'Enter');
    this.root.classList.remove('hidden');
  }

  /** 유물(7단계 — 보물 칸): 유물 카드 1 · 큰 단추 «얻는다». */
  showRelic(m: RelicModel): void {
    const c = this.begin('relic'); c.dataset.kind = 'relic';
    this.nowLine(c, m.now);
    const head = h('div', 'ar-fl-head', c); h('h2', '', head, m.title);
    const row = h('div', 'ar-fl-items', c);
    const card = h('div', 'ar-fl-item relic', row); card.dataset.cue = 'icon'; const ic = h('i', 'ar-fl-itemico', card); ic.innerHTML = iconSvg(m.icon); h('b', '', card, m.name); h('small', '', card, m.effect);
    const btns = h('div', 'ar-fl-btns', c);
    const go = h('button', 'ar-start ar-fl-big', btns); go.dataset.act = 'take'; const gi = h('i', '', go); gi.innerHTML = iconSvg('pouch'); h('b', '', go, m.take); h('kbd', '', go, 'Enter');
    this.root.classList.remove('hidden');
  }

  /** 휴식·이벤트(7단계): 한 줄 + 큰 단추 «계속». */
  showNote(m: NoteModel): void {
    const c = this.begin(m.kind); c.dataset.kind = m.kind;
    this.nowLine(c, m.now);
    const head = h('div', 'ar-fl-head', c); h('h2', '', head, m.title);
    const row = h('div', 'ar-fl-items', c);
    const card = h('div', 'ar-fl-item note', row); card.dataset.cue = 'icon'; const ic = h('i', 'ar-fl-itemico', card); ic.innerHTML = iconSvg(m.icon); h('b', '', card, m.line);
    const btns = h('div', 'ar-fl-btns', c);
    const go = h('button', 'ar-start ar-fl-big', btns); go.dataset.act = 'continue'; const gi = h('i', '', go); gi.innerHTML = iconSvg('go'); h('b', '', go, m.go); h('kbd', '', go, 'Enter');
    this.root.classList.remove('hidden');
  }

  /** 맨 위 한 줄 «지금 하는 일». */
  private nowLine(c: HTMLElement, text: string): void { const n = h('div', 'ar-fl-now', c); n.dataset.cue = 'color'; const i = h('i', '', n); i.innerHTML = iconSvg('go'); h('b', '', n, text); }
  /** 아이템 카드(전리품·장착): 부위 그림 + 이름 + 한 줄 효과(표시만). clickable = 장착 화면(누르면 고름). */
  private itemCard(parent: HTMLElement, i: number, icon: string, name: string, effect: string, part: string, clickable: boolean, sel: boolean): HTMLElement {
    const card = h(clickable ? 'button' : 'div', 'ar-fl-item' + (sel ? ' sel' : ''), parent); card.dataset.item = String(i); card.dataset.cue = 'icon';
    if (clickable) { card.dataset.act = 'pick'; }
    const ic = h('i', 'ar-fl-itemico', card); ic.innerHTML = iconSvg(icon);
    h('b', '', card, name); h('small', '', card, part); h('small', 'ar-fl-effect', card, effect);
    return card;
  }

  /** 인카운트(던전 칸) · 상대 보기(기사대전) — 8단계 1초 층(연구 노트 3절 ②): 왼쪽 = 내 기사 4열(전투 화면과 같은 방향으로 마주 보게 · 임무 꼬리표 · 그림) · 오른쪽 = 적 격자(보스 크게 · 빈 칸 옅게) ·
   *  «유리 / 비등 / 불리» 한 줄 막대(표시만 — 전술을 바꾸면 움직임) · 설명 문장은 ?debugtext=1 에서만 · «전투 시작»만 골드. 제목 «인카운트»는 그대로(제제 용어). */
  showEncounter(m: EncounterModel): void {
    const c = this.begin('encounter'); c.dataset.kind = 'encounter'; c.dataset.duel = m.duel ? '1' : '0';
    const head = h('div', 'ar-fl-head', c); h('h2', '', head, m.title); if (m.head) h('b', 'ar-fl-nodehead', head, m.head); h('small', 'ar-fl-helponly', head, m.lead);
    const vs = h('div', 'ar-fl-vs', c); watchMore(vs);   // 낮은 화면에서 아래가 잘리면 «더 있음» 표시
    // 내 기사 4열(왼쪽 — 최후열 … 최전열이 오른쪽 = 적 쪽)
    if (m.ally.length) {
      const ab = h('section', 'ar-fl-board ally', vs); h('h3', '', ab, m.allyHead);
      const ag = h('div', 'ar-fl-grid ar-fl-agrid', ab); ag.style.setProperty('--cols', String(m.columns.length));
      for (const col of m.columns) { const d = h('div', 'ar-fl-colname', ag); h('b', '', d, col.label); }
      for (let row = 0; row < m.rows; row++) for (let ci = 0; ci < m.columns.length; ci++) {
        const cell = m.ally.find(x => x.col === ci && x.row === row); if (!cell) continue;
        const d = h('div', 'ar-fl-acell' + (cell.filled ? ' filled' : ''), ag); d.dataset.cell = cell.key;
        if (cell.filled) { if (cell.icon) { const ki = h('i', 'ar-fl-kico', d); ki.innerHTML = iconSvg(cell.icon); ki.dataset.cue = 'icon'; } h('span', 'k', d, cell.name); const t = h('span', 'm', d, cell.tag); t.dataset.cue = 'icon'; }
      }
      const mk = h('i', 'ar-fl-vsmark', vs); mk.innerHTML = iconSvg('swords'); mk.dataset.cue = 'icon';
    }
    const board = h('section', 'ar-fl-board enemy', vs);
    h('h3', '', board, m.enemyHead);
    const grid = h('div', 'ar-fl-grid', board); grid.style.setProperty('--cols', String(m.columns.length));
    // 적 격자는 거울: 최전열이 왼쪽(아군 쪽) … 최후열이 오른쪽
    const order = m.columns.map((_, i) => i).reverse();
    for (const ci of order) { const d = h('div', 'ar-fl-colname', grid); h('b', '', d, m.columns[ci].label); }
    let filled = 0;
    for (let row = 0; row < m.rows; row++) for (const ci of order) {
      const cell = m.cells.find(x => x.col === ci && x.row === row); if (!cell) continue;
      const d = h('div', 'ar-fl-ecell' + (cell.filled ? ' filled' : '') + (cell.boss ? ' boss' : ''), grid); d.dataset.cell = cell.key;
      if (cell.filled) { filled++; h('span', 'k', d, cell.name); const t = h('span', 'm', d, cell.tag); t.dataset.cue = 'icon'; }
    }
    if (!filled) h('div', 'ar-fl-noenemy', board, m.noEnemy);
    // «유리 / 비등 / 불리» 한 줄 막대(8단계 — 표시만 · 전술을 바꾸면 움직인다)
    if (m.odds) {
      const od = h('div', 'ar-fl-odds ' + m.odds.cls, c); od.dataset.cue = 'shape'; od.dataset.odds = String(m.odds.v);
      h('span', 'ar-fl-oddslab', od, m.odds.title); const bar = h('div', 'ar-fl-oddsbar', od); const pin = h('i', 'ar-fl-oddspin', bar); pin.style.left = `${m.odds.v}%`;
      h('b', 'ar-fl-oddsword', od, m.odds.label);
    }
    const btns = h('div', 'ar-fl-btns', c);
    const b1 = h('button', 'btn ar-fl-tactics', btns, m.tactics); b1.dataset.act = 'tactics';
    const b2 = h('button', 'btn ar-fl-setup', btns, m.setup); b2.dataset.act = 'setup';
    const go = h('button', 'ar-start ar-fl-start', btns); go.dataset.act = 'start'; h('b', '', go, m.start); h('kbd', '', go, m.startKey);
    const foot = h('div', 'ar-fl-foot', c);
    const back = h('button', 'btn ar-fl-back', foot, m.back); back.dataset.act = 'back';
    this.root.classList.remove('hidden');
  }

  private begin(kind: FlowKind): HTMLElement { this.kind = kind; this.card.replaceChildren(); return this.card; }
  private onClick(e: Event): void {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b || !this.root.contains(b)) return;
    const d = b.dataset; if (!d.act) return;
    const arg = d.node !== undefined ? Number(d.node) : d.item !== undefined ? Number(d.item) : d.slot !== undefined ? Number(d.slot) : -1;
    this.act.act(d.act, arg);
  }
}

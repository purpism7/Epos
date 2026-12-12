// 영지(내정) 화면 DOM — 영지 다듬기 2026-11-16(제제 «게임스럽지 않다» 뒤 · 02_시스템설계/영지-다듬기-보고-2026-11-16.md): 표가 아니라 **한 장면**.
// 위 한 줄(영지 단계 · 자원 · 기사단 가치 · 조작) · 장면(건물 도형 4 — 옆자리 = 일하는 기사 · 앞마당 = 쉬는 기사 · 찾아온 기사) · 아래 한 줄(한 번에 맡기기 · 모두 쉬기 · 지금 할 일 · «출격» — 금색은 여기 한 곳).
// 기사 = 장면 안의 도형(성향마다 대기 몸짓 · 박자가 서로 다름 · 맡기면 그 건물로 걸어가 일한다) · 누르면 바로 눌리고(.tw-pop) 말풍선이 뜬다 · 건물 = 상태 표시(● 비었음 / ✓ 맡는 중) · 영지 단계가 오르면 모양이 바뀐다(.g2~.g6).
// 겹침 창 둘: 출격(누가 나가나 — 작은 싸움터 미리보기 + 성향 한 줄 · 어디로) · 귀환 정산(줄이 하나씩 — 카드를 누르면 한 번에 · «영지로»는 처음부터 눌린다).
// UI 층 — 데이터를 모른다: 게임 층이 TownModel 을 넘기고, 누른 것은 콜백 하나(act). 연출은 실제 시간(조작 표현 — ★6) · 난수 없음. 스타일 = src/ui/town.css.
import { h } from './dom.ts';
import { iconSvg } from './arenaIcons.ts';
import type { SettleReport, TownLook, TownModel } from '../game/town.ts';

export type TownActions = { act(name: string, arg: string): void };

// 전체 화면: 브라우저가 «된다»고 할 때만(document.fullscreenEnabled — 아이폰 사파리는 false/없음). 이미 홈 화면 앱처럼 주소창 없이 열렸으면(standalone) 단추가 필요 없다.
type FsDoc = Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };
const canFull = (): boolean => { const d = document as FsDoc, e = document.documentElement as FsEl; return (d.fullscreenEnabled === true || d.webkitFullscreenEnabled === true) && !!(e.requestFullscreen || e.webkitRequestFullscreen) && !window.matchMedia?.('(display-mode: standalone)').matches; };
const isFull = (): boolean => { const d = document as FsDoc; return !!(d.fullscreenElement ?? d.webkitFullscreenElement); };
function toggleFull(after: () => void): void {
  const d = document as FsDoc, e = document.documentElement as FsEl; let p: Promise<void> | void = undefined;
  try { p = isFull() ? (d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen?.()) : (e.requestFullscreen ? e.requestFullscreen({ navigationUI: 'hide' }) : e.webkitRequestFullscreen?.()); } catch { /* 기기가 거절 — 그대로 둔다 */ }
  Promise.resolve(p).catch(() => {}).then(() => setTimeout(after, 60));
}

/** 건물마다 일하는 몸짓(스타일 .w-이름) — 모르는 건물은 대기 몸짓 그대로 */
const WORKS = new Set(['tavern', 'training', 'refinery', 'patrol']);

export class TownScreen {
  readonly root: HTMLElement;
  private body: HTMLElement; private over: HTMLElement;
  private act: TownActions;
  /** 지금 떠 있는 겹침 창(시험용): '' · 'sortie' · 'settle' */
  overlay: '' | 'sortie' | 'settle' = '';
  private model: TownModel | null = null;
  // 연출 기억(화면만): 기사의 지난 자리(px — 걸어가기) · 건물의 지난 표시 · 지난 한 마디 · 방금 누른 것 · 지난 영지 단계 · 방금 닫은 정산(숫자가 떠오른다)
  private spots = new Map<string, { x: number; y: number }>(); private marks = new Map<string, string>();
  private lineId = -1; private lineAt = 0; private pressed = ''; private level = 0; private after: SettleReport | null = null; private report: SettleReport | null = null;
  private sign: { key: string; at: number } | null = null; private timer = 0;
  constructor(parent: HTMLElement, act: TownActions) {
    this.act = act;
    this.root = h('div', 'tw hidden', parent);
    this.body = h('div', 'tw-body', this.root);
    this.over = h('div', 'tw-over hidden', this.root);
    this.root.addEventListener('click', e => this.onClick(e));
  }
  get visible(): boolean { return !this.root.classList.contains('hidden'); }
  hide(): void { this.root.classList.add('hidden'); this.closeOver(); this.spots.clear(); this.marks.clear(); this.sign = null; this.level = 0; cancelAnimationFrame(this.timer); }
  private ico(parent: HTMLElement, name: string, cls = ''): HTMLElement { const i = h('i', cls, parent); i.innerHTML = iconSvg(name); return i; }
  /** 기사 도형: 그림자 · 몸(.mv = 몸짓이 걸리는 곳) — 몸통 · 머리 · 생김새 조각 · 무기 · (출격 명단이면) 삼각 깃 */
  private fig(parent: HTMLElement, look: TownLook, icon: string, cls: string, pen = false): HTMLElement {
    const f = h('span', 'tw-fig ' + cls, parent); f.style.setProperty('--kc', look.color); f.style.setProperty('--beat', look.beat + 's'); f.style.setProperty('--sz', String(look.size));
    f.style.setProperty('--ph', -((performance.now() / 1000) % look.beat).toFixed(2) + 's');   // 다시 그려도 몸짓이 이어지게
    f.style.setProperty('--wk', (look.beat / 4.3).toFixed(2));   // 일하는 박자도 기사마다 다르다(같은 일을 시켜도)
    // .hb = 성향의 버릇(늘 걸린다 — 쉴 때도 일할 때도) · .mv = 일하는 몸짓 · 걸음(그 위에 겹친다)
    h('span', 'sh', f); const bd = h('span', 'bd', f), hb = h('span', 'hb', bd), mv = h('span', 'mv', hb), has = (x: string) => look.feat.includes(x);
    if (has('tail')) h('span', 'tail', mv);
    if (has('wings')) { h('span', 'wing l', mv); h('span', 'wing r', mv); }
    h('span', 'to', mv);
    const hd = h('span', 'hd', mv);
    if (has('ears')) { h('span', 'ear l', hd); h('span', 'ear r', hd); }
    if (has('helmet')) h('span', 'helm', hd);
    if (has('scarf')) h('span', 'scarf', mv);
    if (has('shield')) h('span', 'shield', mv);
    this.ico(mv, icon, 'wp');
    if (pen) h('span', 'pen', f);
    return f;
  }

  show(m: TownModel): void {
    const c = this.body, S = m.scene, now = performance.now(); c.replaceChildren(); c.style.setProperty('--pop', S.popSec + 's');
    // 위 한 줄
    const top = h('div', 'tw-top', c);
    const title = h('div', 'tw-title', top); title.title = m.title; this.ico(title, 'castle'); const lv = h('span', 'tw-lv', title, m.levelText); lv.dataset.level = String(m.level);
    const stats = h('div', 'tw-stats', top);
    const r = h('span', 'tw-stat', stats); r.title = m.resLabel; this.ico(r, 'gem'); const rb = h('b', '', r, String(m.res)); rb.dataset.stat = 'res';
    const v = h('span', 'tw-stat' + (m.valueShown ? '' : ' hide'), stats); v.title = m.valueLabel; this.ico(v, 'star'); const vb = h('b', '', v, String(m.value)); vb.dataset.stat = 'value';
    // 전체 화면(안드로이드 크롬은 눌러서 주소창을 없앨 수 있다): 되는 기기에서만 보인다(아이폰 사파리는 못 해서 숨김)
    if (canFull()) { const fb = h('button', 'tw-ctl tw-full' + (isFull() ? ' on' : ''), top); fb.dataset.act = 'fullscreen'; fb.title = isFull() ? m.fullOff : m.full; fb.setAttribute('aria-label', fb.title); this.ico(fb, 'expand'); }
    const ctl = h('button', 'tw-ctl' + (m.control.on ? ' on' : ''), top); ctl.dataset.act = 'control'; ctl.title = `${m.control.label} — ${m.control.text}`; ctl.setAttribute('aria-label', ctl.title); this.ico(ctl, 'hand'); if (m.control.on) h('em', '', ctl, m.control.text); h('span', 'tw-sw', ctl);
    // 장면
    const mid = h('div', 'tw-mid', c);
    const land = h('div', 'tw-land' + (m.knights.some(k => k.sel) ? ' picking' : ''), mid); land.dataset.level = String(m.castle);
    for (let g = 2; g <= m.castle; g++) land.classList.add('g' + g);
    if (this.level > 0 && m.castle > this.level) land.classList.add('grow');   // 영지가 자랐다 — 건물이 통 하고 커진다
    this.level = m.castle;
    const sc = h('div', 'tw-scene', land);
    h('span', 'tw-hill a', sc); h('span', 'tw-hill b', sc); h('span', 'tw-wall', sc); h('span', 'tw-banner', sc); h('span', 'tw-yard', sc); h('span', 'tw-path', sc); h('span', 'tw-post l', sc); h('span', 'tw-post r', sc);
    const col = 100 / Math.max(1, m.buildings.length);
    m.buildings.forEach((b, i) => {
      const t = h('button', 'tw-bld' + (b.want ? ' want' : '') + (b.chief ? ' has' : ''), sc); t.dataset.act = 'building'; t.dataset.arg = b.key; t.style.left = (i * col + 1) + '%'; t.title = b.sign; t.setAttribute('aria-label', b.sign);
      const hs = h('span', 'tw-house', t); h('span', 'sm', hs); h('span', 'sm b', hs); h('span', 'wl', hs); h('span', 'rf', hs); h('span', 'wn', hs); h('span', 'wn b', hs); h('span', 'dr', hs); this.ico(hs, 'flag', 'fl');
      this.ico(t, b.icon); h('b', '', t, b.short);
      const chief = h('span', 'tw-chief' + (b.chief ? '' : ' none') + (b.match ? ' match' : ''), t); chief.title = b.markText; if (b.chief) h('b', '', chief, b.chief);
      if (this.marks.has(b.key) && this.marks.get(b.key) !== b.mark && b.chief) chief.classList.add('new');
      this.marks.set(b.key, b.mark);
    });
    // 기사 · 찾아온 기사 — 자리는 게임 층의 순수 계산(TownModel.spots)
    const ks = h('div', 'tw-knights' + (m.knights.length > 3 ? ' many' : ''), sc), spots = m.spots, moved: { el: HTMLElement; fig: HTMLElement; key: string }[] = [];
    for (const sp of spots) {
      if (sp.visitor) {
        const vd = m.visitors.find(x => x.key === sp.key)!; const vz = h('div', 'tw-visitor', ks); vz.style.setProperty('--x', sp.x.toFixed(2));
        const jb = h('button', 'tw-join', vz); jb.dataset.act = 'recruit'; jb.dataset.arg = vd.key; jb.title = `${vd.head} «${vd.text}»`; jb.setAttribute('aria-label', jb.title); this.fig(jb, vd.look, vd.icon, ''); h('b', '', jb, vd.join);
        continue;
      }
      const k = m.knights.find(x => x.key === sp.key)!;
      const row = h('div', 'tw-krow' + (k.party ? ' in' : '') + (sp.work ? ' work' : ''), ks); row.style.setProperty('--x', sp.x.toFixed(2));
      const b = h('button', 'tw-knight' + (k.sel ? ' sel' : ''), row); b.dataset.act = 'knight'; b.dataset.arg = k.key; b.title = `${k.name} — ${k.spec} · ${k.post}`;
      const f = this.fig(b, k.look, k.icon, (k.tired ? 'tired ' : '') + 'd-' + k.disp + (sp.work && WORKS.has(k.at) ? ' w-' + k.at : ''), k.party);
      if (k.fat > 0) { const fat = h('span', 'tw-fat', b); fat.title = k.fatLabel; fat.dataset.fat = String(k.fat); for (let i = 0; i < k.fat; i++) h('i', '', fat); }
      h('b', '', b, k.name);
      moved.push({ el: row, fig: f, key: k.key });
    }
    // 한 마디(말풍선): 새 한 마디일 때 띄우고, 잠깐 뒤 스스로 사라진다(다시 그려도 남은 시간만큼만)
    if (m.line && m.lineId !== this.lineId) { this.lineId = m.lineId; this.lineAt = now; this.sign = null; }
    const sayLeft = m.line ? S.sayFadeSec - (now - this.lineAt) / 1000 : 0, sp = m.line ? spots.find(x => x.key === m.lineKey) : undefined;
    if (m.line && sayLeft > 0) {
      const say = h('div', 'tw-say' + (sp?.work ? ' work' : ''), sc); say.style.setProperty('--x', (sp?.x ?? 50).toFixed(2));
      // 일하는 기사의 말: 건물의 상태 표시(● / ✓) 사이의 빈 칸에만 뜬다(표시를 덮지 않는다) — 마지막 건물이면 왼쪽 칸
      if (sp?.work) { const bi = Math.floor(sp.x / col), win = Math.max(0, Math.min(bi, m.buildings.length - 2)); say.style.setProperty('--wx', (win * col + 16).toFixed(2)); } say.style.setProperty('--fade', sayLeft.toFixed(2) + 's');
      h('b', '', say, m.line.name); if (m.lineInfo) h('small', '', say, m.lineInfo); h('span', '', say, `«${m.line.text}»`);
    }
    // 팻말(건물을 눌렀는데 고른 기사가 없을 때): 그 건물이 무엇을 하는 곳인지
    const sg = this.sign ? m.buildings.findIndex(b => b.key === this.sign!.key) : -1, sgLeft = this.sign ? 3 - (now - this.sign.at) / 1000 : 0;
    if (sg >= 0 && sgLeft > 0) { const d = h('div', 'tw-signb', sc, m.buildings[sg].sign); d.style.setProperty('--x', (sg * col + 8).toFixed(2)); d.style.setProperty('--fade', sgLeft.toFixed(2) + 's'); }
    // 아래 한 줄
    const foot = h('div', 'tw-foot', c);
    const a = h('button', 'tw-quick', foot); a.dataset.act = 'auto'; a.title = m.auto; a.setAttribute('aria-label', m.auto); this.ico(a, 'gather'); h('b', '', a, m.autoShort);
    const rest = h('button', 'tw-quick' + (m.canRest ? '' : ' dim'), foot); rest.dataset.act = 'rest'; rest.title = m.rest; rest.setAttribute('aria-label', m.rest); this.ico(rest, 'mug'); if (m.canRest) h('b', '', rest, m.restShort);   // 쉴 것이 있을 때만 글이 붙는다(없으면 흐린 그림만)
    const nowLine = h('div', 'tw-now', foot); this.ico(nowLine, 'go'); h('b', '', nowLine, m.now);
    const go = h('button', 'ar-start tw-go', foot); go.dataset.act = 'sortie'; this.ico(go, 'go'); h('b', '', go, m.sortie);
    this.model = m;
    this.root.classList.remove('hidden');
    // 걸어가기: 단추(누르는 자리)는 바로 새 자리에 — 도형만 옛 자리에서 걸어온다(누름을 막지 않는다)
    const lr = sc.getBoundingClientRect();
    for (const mv of moved) {
      const rr = mv.el.getBoundingClientRect(), at = { x: rr.left - lr.left, y: rr.top - lr.top }, old = this.spots.get(mv.key); this.spots.set(mv.key, at);
      if (!old && this.joined === mv.key) mv.el.classList.add('new');   // 방금 맞이한 기사 — 통 하고 들어온다
      if (!old || (Math.abs(old.x - at.x) < 3 && Math.abs(old.y - at.y) < 3) || !mv.fig.animate) continue;
      mv.fig.classList.add('walk');
      const an = mv.fig.animate([{ transform: `translate(${old.x - at.x}px, ${old.y - at.y}px)` }, { transform: 'none' }], { duration: S.walkSec * 1000, easing: 'ease-in-out' });
      an.onfinish = an.oncancel = () => mv.fig.classList.remove('walk');
    }
    this.joined = '';
    // 방금 누른 것이 통 튄다
    if (this.pressed) { const [act, arg] = this.pressed.split(':'); const e = c.querySelector(arg ? `[data-act="${act}"][data-arg="${arg}"]` : `[data-act="${act}"]`); e?.classList.add('tw-pop'); this.pressed = ''; }
    // 정산 창을 닫은 뒤: 자원 숫자가 올라가고, 시설이 한 일이 건물 위에 떠오른다
    if (this.after) {
      const R = this.after; this.after = null;
      R.facility.filter(l => l.at && l.gain).forEach((l, i) => { const bi = m.buildings.findIndex(b => b.key === l.at); if (bi < 0) return; const f = h('span', 'tw-float', sc, l.gain!); f.style.setProperty('--x', (bi * col + 8).toFixed(2)); f.style.setProperty('--dur', S.floatSec + 's'); f.style.setProperty('--delay', (i * 0.22).toFixed(2) + 's'); });
      if (R.res.to > R.res.from) { r.classList.add('up'); const t0 = performance.now(), tick = () => { const p = Math.min(1, (performance.now() - t0) / (S.countSec * 1000)); rb.textContent = String(Math.round(R.res.from + (R.res.to - R.res.from) * p)); if (p < 1 && rb.isConnected) this.timer = requestAnimationFrame(tick); }; tick(); }
      if (R.value) v.classList.add('up');
    }
    if (this.overlay === 'sortie') this.showSortie();   // 명단을 바꿨으면 출격 창도 다시
  }
  private joined = '';

  /** 출격(겹침 창): 왼쪽 = 누가 나가나(작은 싸움터에서 셋이 성향대로 움직이는 미리보기 + 성향 한 줄 · 기사가 셋보다 많으면 명단 단추) · 오른쪽 = 어디로(누르면 바로 나간다). 바깥을 누르면 닫힌다. */
  showSortie(): void {
    const m = this.model; if (!m) return;
    const o = this.openOver('sortie'); const card = h('div', 'tw-card sortie', o);
    const who = h('div', 'tw-who', card); h('h3', '', who, m.preview.title);
    const field = h('div', 'tw-field', who), P = m.preview.who;
    // 싸움터: 왼쪽부터 뒤 줄 · 앞 줄 · (빈 터) · 적 — 적은 오른쪽에서 온다(화살표 띠). 기사마다 «어디로 가나»가 성향 색 선으로 남는다(멈춘 그림으로도 다르다)
    const zb = h('span', 'tw-zone back', field); h('small', '', zb, m.preview.back); const zf = h('span', 'tw-zone front', field); h('small', '', zf, m.preview.front);
    const zx = h('span', 'tw-zone foe', field); h('small', '', zx, m.preview.foe); h('span', 'tw-come', field);
    for (const k of P) {
      const set = (e: HTMLElement) => { e.style.setProperty('--fx', k.fx.toFixed(1)); e.style.setProperty('--fy', k.fy.toFixed(1)); e.style.setProperty('--gx', k.gx.toFixed(1)); e.style.setProperty('--gy', k.gy.toFixed(1)); e.style.setProperty('--dc', k.dispColor); return e; };
      const moves = Math.abs(k.gx - k.fx) + Math.abs(k.gy - k.fy) > 1;
      if (moves) {   // 가는 선(길이 · 기울기는 싸움터의 실제 크기로) + 닿는 자리 고리
        const pl = set(h('span', 'tw-plan', field)), w = field.clientWidth || 300, hh = field.clientHeight || 90, dx = (k.gx - k.fx) / 100 * w, dy = (k.gy - k.fy) / 100 * hh;
        pl.style.width = Math.sqrt(dx * dx + dy * dy).toFixed(1) + 'px'; pl.style.transform = `rotate(${Math.atan2(dy, dx).toFixed(3)}rad)`; set(h('span', 'tw-goal', field));
      }
      else if (k.disp === 'rearguard') set(h('span', 'tw-plan shot', field)).style.setProperty('--len', (70 - k.fx).toFixed(1));
      else set(h('span', 'tw-plan hold', field));
      const f = set(this.fig(field, k.look, k.icon, 'p-' + k.disp + (moves ? ' p-go' : '')));
      if (k.disp === 'rearguard') h('span', 'arrow', f);
    }
    [[80, 20], [72, 50], [82, 80]].forEach(([x, y], i) => { const e = h('span', 'tw-foe', field); e.style.setProperty('--fx', String(x)); e.style.setProperty('--fy', String(y)); e.style.setProperty('--i', String(i)); e.title = m.preview.foe; });
    const caps = h('div', 'tw-caps', who);
    for (const k of P) { const d = h('div', 'tw-cap', caps); h('b', '', d, k.name); const em = h('em', '', d, k.tag); em.style.setProperty('--dc', k.dispColor); h('small', '', d, k.desc); }
    if (m.canPick) { const ro = h('div', 'tw-roster', who); ro.title = m.preview.hint; for (const k of m.knights) { const pb = h('button', 'tw-party' + (k.party ? ' on' : ''), ro, k.name); pb.dataset.act = 'party'; pb.dataset.arg = k.key; pb.title = k.partyText; } }
    const row = h('div', 'tw-sorties', card);
    for (const s of m.sorties) { const b = h('button', 'tw-sortie' + (s.main ? ' main' : ''), row); b.dataset.act = 'go'; b.dataset.arg = s.key; this.ico(b, s.icon); h('b', '', b, s.name); h('small', '', b, s.note); }
    const x = h('button', 'btn tw-close', card, m.close); x.dataset.act = 'closeOver';
    if (this.pressed.startsWith('party:')) { o.querySelector(`.tw-party[data-arg="${this.pressed.slice(6)}"]`)?.classList.add('tw-pop'); this.pressed = ''; }
  }
  /** 귀환 정산(겹침 창 하나 · 한 번) — «받는 순간»: 얻은 것 → 시설이 한 일 → 기사단 가치(오를 때만) → 영지 성장 → 기사 한 마디가 차례로 통 튀어 들어온다. 카드를 한 번 누르면 전부 바로 · «영지로»는 처음부터 눌린다. */
  showSettle(r: SettleReport): void {
    const o = this.openOver('settle'); const card = h('div', 'tw-card settle reveal', o); this.report = r;
    card.style.setProperty('--step', (this.model?.scene.settleStepSec ?? 0.4) + 's'); let n = 0;
    const rv = (e: HTMLElement) => { e.classList.add('rv'); e.style.setProperty('--i', String(n++)); return e; };
    const hd = h('div', 'tw-cardhead', card); h('h2', '', hd, r.title); h('p', 'tw-sethead', hd, r.head); h('small', 'tw-skip', hd, r.skip);
    const mid = h('div', 'tw-cardmid', card);   // 가운데만 세로로 끌린다 — «영지로» 단추는 늘 보인다
    const cols = h('div', 'tw-setcols', mid);
    const c1 = h('div', 'tw-setcol', cols); for (const l of r.lines) { const d = rv(h('div', 'tw-setline', c1)); this.ico(d, l.icon); h('b', '', d, l.text); }
    const c2 = h('div', 'tw-setcol', cols); for (const l of r.facility) { const d = rv(h('div', 'tw-setline fac', c2)); this.ico(d, l.icon); h('span', '', d, l.text); }
    if (r.value) { const d = rv(h('div', 'tw-setvalue', mid)); this.ico(d, 'star'); h('b', '', d, r.value.text); }
    if (r.levelUp) { const d = rv(h('div', 'tw-setlevel', mid)); this.ico(d, 'castle'); h('b', '', d, r.levelUp); if (r.perk) h('small', '', d, r.perk); }
    if (r.speaker) { const d = rv(h('div', 'tw-setsay', mid)); this.ico(d, r.speaker.icon); h('b', '', d, r.speaker.name); h('span', '', d, `«${r.speaker.text}»`); }
    const ok = h('button', 'ar-start tw-ok', card); ok.dataset.act = 'settleOk'; h('b', '', ok, r.ok);
    // 창 뒤의 장면은 아직 «받기 전» 모습으로 둔다(자원 숫자 · 건물 크기) — 닫는 순간 올라가고 자란다
    const rb = this.body.querySelector('[data-stat="res"]'); if (rb) rb.textContent = String(r.res.from);
    const land = this.body.querySelector('.tw-land'); for (let g = r.level.from + 1; g <= r.level.to; g++) land?.classList.remove('g' + g);
    setTimeout(() => card.classList.remove('reveal'), (n * (this.model?.scene.settleStepSec ?? 0.4) + 0.4) * 1000);
  }
  closeOver(): void { if (this.overlay === 'settle' && this.report) { this.after = this.report; this.level = this.report.level.from; } this.report = null; this.over.classList.add('hidden'); this.over.replaceChildren(); this.overlay = ''; this.root.classList.remove('covered'); }
  private openOver(kind: 'sortie' | 'settle'): HTMLElement { this.over.replaceChildren(); this.over.classList.remove('hidden'); this.over.dataset.kind = kind; this.overlay = kind; this.root.classList.add('covered'); return this.over; }   // covered = 창 아래 장면의 움직임을 멈춘다(가려진 것은 쉬게 — 가볍게)

  private onClick(e: Event): void {
    const t = e.target as HTMLElement;
    if (t === this.over && this.overlay === 'sortie') { this.closeOver(); return; }   // 바깥을 누르면 닫힘(정산 창은 «영지로»로만)
    const b = t.closest('button') as HTMLButtonElement | null;
    if (!b || !this.root.contains(b)) { if (this.overlay === 'settle') this.over.querySelector('.tw-card')?.classList.remove('reveal'); return; }   // 정산 카드를 누르면 = 넘기기(전부 바로 보인다)
    const d = b.dataset; if (!d.act) return;
    if (d.act === 'closeOver') { this.closeOver(); return; }
    if (d.act === 'fullscreen') { toggleFull(() => { if (this.model && this.visible) this.show(this.model); }); return; }
    this.pressed = `${d.act}:${d.arg ?? ''}`;
    if (d.act === 'recruit') this.joined = d.arg ?? '';
    if (d.act === 'building' && this.model && !this.model.knights.some(k => k.sel)) { const bd = this.model.buildings.find(x => x.key === d.arg); this.sign = bd && !bd.chief ? { key: bd.key, at: performance.now() } : null; }
    else if (d.act !== 'party') this.sign = null;
    this.act.act(d.act, d.arg ?? '');   // 게임 층이 새 모델로 다시 그린다(빈 건물을 그냥 누름 = 상태는 그대로 — 팻말만 뜬다)
  }
}

// 싸움 화면 «덜어낸» HUD(2026-11-26 — 제제가 정한 배치 · 자리와 크기는 ⚑). 늘 보이는 것만:
//   위 가운데 = 우리 체력 · 남은 시간 · 적 체력(얇은 한 줄) / 왼쪽 위 = 지금 고른 방침 하나(누르면 셋 · 고르면 접힘) / 오른쪽 위 = 배속·멈춤·소리를 접은 단추 하나 /
//   왼쪽 아래 = 작은 기사 카드 셋(얼굴 · 체력 · 궁극기 표시 — 누르면 싸움터에서 그 기사를 강조) / 아래 가운데 = 해설 한 줄. 순간에만 = 위 가장자리의 알림 낱말 하나.
// 옛 HUD(arenaHud.ts)와 같은 바깥 모양(setCards·update·show·hide·shake·pulse)이라 게임 층은 둘 중 하나를 쓴다. UI 층 — 시뮬을 모른다.
import { fmt, h, setStyle, setText, toggle } from './dom.ts';
import { ICONS, iconSvg } from './arenaIcons.ts';
import { UltDemoView, type DemoView } from './arenaUltDemoView.ts';
import type { HudCard, HudFrame, HudLabels, HudTactic, ArenaHudActions } from './arenaHud.ts';

export type CleanHudActions = ArenaHudActions & { card(i: number): void; closeInfo(): void; advice(): void; adviceClose(): void };
/** 해설 앞의 말하는 사람(팀 리더) */
export type HudSpeaker = { name: string; icon: string; down: boolean };
/** 카드를 눌러 여는 기사 정보 창 — 글은 게임 층이 다 만들어 넘긴다 · frac = 궁극기가 찬 정도(0~1) */
export type KnightInfo = {
  name: string; icon: string; tag: string; color: string; tagIcon: string; dispDesc: string; hp: number; hpText: string; nowLabel: string; now: string; dead: boolean;
  ult: { title: string; name: string; icon: string; effect: string; demo: DemoView | null; kind: string; state: string; frac: number } | null; noUlt: string; stopped: string; close: string;
};
/** 방침을 바꾼 직후 기사 곁의 짧은 표시: at = 화면 좌표 · push = 앞으로 밀기(») · 그 밖 = 방침 그림 */
export type OrderMark = { at: { x: number; y: number }; kind: string; icon: string };
type CardEl = { el: HTMLElement; hp: HTMLElement; ult: HTMLElement };

export class ArenaHudClean {
  readonly root: HTMLElement;
  /** 옛 HUD 의 «보기 스위치 줄» 자리 — 이 화면에선 보이지 않는다 */
  readonly viewHost: HTMLElement;
  private timer: HTMLElement; private hpAlly: HTMLElement; private hpEnemy: HTMLElement;
  private tacRow: HTMLElement; private tacBtns: { el: HTMLElement; ring: HTMLElement }[] = []; private cur = -1;
  private menu: HTMLElement; private menuBtn: HTMLElement; private speedBtn: HTMLElement; private speed = 1; private hintTimer = 0;
  private pauseBtn: HTMLElement; private muteBtn: HTMLElement; private setupBtn: HTMLElement;
  private cardRow: HTMLElement; private cards: CardEl[] = []; private line: HTMLElement; private callEl: HTMLElement; private spotEl: HTMLElement; private dim: HTMLElement;
  private who: HTMLElement; private whoFace: HTMLElement; private whoName: HTMLElement; private said: HTMLElement; private advBtn: HTMLElement; private why: HTMLElement; private advX: HTMLElement; private info: HTMLElement; private field: HTMLElement; private marks: HTMLElement[] = []; private parent: HTMLElement;
  private callUntil = 0; private callRank = 0;
  private act: CleanHudActions; private L: HudLabels; private confirmUntil = 0; private confirmMs: number;
  constructor(parent: HTMLElement, act: CleanHudActions, speeds: readonly number[], labels: HudLabels, confirmSec: number) {
    this.act = act; this.L = labels; this.confirmMs = confirmSec * 1000; this.parent = parent;
    const root = this.root = h('div', 'ar-hud ar-clean hidden', parent);
    this.dim = h('div', 'ar-pausedim'); parent.prepend(this.dim); const di = h('i', 'ar-pausedim-ico', this.dim); di.innerHTML = ICONS.pause; di.dataset.cue = 'icon';
    const top = h('div', 'ar-top', root);
    const ha = h('div', 'ar-teamhp ally', top); this.hpAlly = h('i', '', ha); ha.title = labels.hpAlly; ha.dataset.cue = 'color';
    this.timer = h('div', 'ar-timer', top, '60');
    const he = h('div', 'ar-teamhp enemy', top); this.hpEnemy = h('i', '', he); he.title = labels.hpEnemy; he.dataset.cue = 'color';
    this.tacRow = h('div', 'ar-tacs', root);
    const mb = this.menuBtn = h('button', 'ar-menubtn', root); mb.dataset.cue = 'icon'; mb.onclick = () => toggle(this.menu, 'open', !this.menu.classList.contains('open'));
    const menu = this.menu = h('div', 'ar-menu', root);
    this.pauseBtn = h('button', 'ar-sbtn pause', menu); this.pauseBtn.innerHTML = ICONS.pause; this.pauseBtn.title = labels.pause; this.pauseBtn.onclick = () => act.pause();
    // 배속은 한 칸: 누를 때마다 다음 빠르기(끝 다음은 처음)
    const sp = this.speedBtn = h('button', 'ar-sbtn spd', menu); sp.onclick = () => act.speed(speeds[(speeds.indexOf(this.speed) + 1) % speeds.length]);
    const mu = this.muteBtn = h('button', 'ar-sbtn ar-ibtn', menu); mu.innerHTML = ICONS.sound; mu.title = labels.mute; mu.dataset.cue = 'icon'; mu.onclick = () => { act.mute(); };
    const sb = this.setupBtn = h('button', 'ar-sbtn ar-ibtn ar-setup-quit', menu); sb.title = labels.setupTip; sb.dataset.cue = 'icon'; sb.innerHTML = ICONS.roster;
    sb.onclick = () => { if (performance.now() < this.confirmUntil) { this.quitReset(); act.setup(); return; } this.confirmUntil = performance.now() + this.confirmMs; sb.textContent = this.L.setupConfirm; window.setTimeout(() => this.quitReset(), this.confirmMs); };
    this.cardRow = h('div', 'ar-kcards', root);
    this.line = h('div', 'ar-comment empty', root); this.line.dataset.item = 'comment';
    this.who = h('span', 'ar-who', this.line); this.whoFace = h('i', 'ar-whoface', this.who); this.whoName = h('b', '', this.who); const words = h('span', 'ar-words', this.line); this.why = h('small', 'ar-advwhy', words); this.said = h('span', 'ar-said', words);
    // 조언 단추(리더 말 끝에 하나 — 누르면 바로 방침이 바뀐다). 누른 자리의 pointerdown 으로 받는다: 한 번 누르기
    const ab = this.advBtn = h('button', 'ar-advise', this.line); ab.dataset.item = 'advise'; ab.onclick = () => act.advice();
    const ax = this.advX = h('button', 'ar-advise-x', this.line, '✕'); ax.dataset.item = 'advise-x'; ax.dataset.cue = 'icon'; ax.onclick = () => act.adviceClose();
    this.callEl = h('div', 'ar-call', root); this.callEl.dataset.item = 'call';
    // 싸움터 좌표에 붙는 표시(고른 기사 화살표 · 방침 표시)는 화면 전체를 쓰는 층에 — 싸움 화면 틀(root)은 핸드폰의 안전 여백만큼 안으로 들어가 있어 거기 두면 그만큼 비켜 뜬다
    this.field = h('div', 'ar-field', parent); parent.insertBefore(this.field, root); this.spotEl = h('div', 'ar-spot', this.field);
    this.viewHost = h('div', 'ar-viewrow', root);
    // 정보 창(싸움은 멈춰 있다): 바깥 · «닫고 이어 싸우기» 어느 쪽을 눌러도 닫힌다
    this.info = h('div', 'ar-info', root); this.info.onclick = e => { if (e.target === this.info) act.closeInfo(); };
    // 펼친 것은 바깥(싸움터 · 다른 단추)을 누르면 접힌다
    window.addEventListener('pointerdown', e => { const t = e.target as Node; if (!this.tacRow.contains(t)) toggle(this.tacRow, 'open', false); if (!this.menu.contains(t) && !this.menuBtn.contains(t)) toggle(this.menu, 'open', false); }, true);
  }
  get visible(): boolean { return !this.root.classList.contains('hidden'); }
  show(): void { this.root.classList.remove('hidden'); this.field.classList.remove('hidden'); this.quitReset(); this.closeMenus(); this.callUntil = 0; this.callRank = 0; this.callEl.classList.remove('on'); this.spotlight(null); this.closeInfo(); this.orderMarks([]); this.advice(null); this.comment('', null); }
  hide(): void { this.root.classList.add('hidden'); this.field.classList.add('hidden'); this.closeMenus(); this.closeInfo(); toggle(this.dim, 'on', false); }
  private closeMenus(): void { toggle(this.tacRow, 'open', false); toggle(this.menu, 'open', false); }
  private quitReset(): void { this.confirmUntil = 0; this.setupBtn.innerHTML = ICONS.roster; }

  /** 새 판: 내 기사 카드만(적 카드는 없다) · 방침 단추. */
  setCards(cards: readonly HudCard[], tactics: readonly HudTactic[] | null): void {
    this.cardRow.replaceChildren(); this.cards = [];
    for (const c of cards) {
      if (c.team !== 0) continue;
      const i = this.cards.length, el = h('button', 'ar-kcard', this.cardRow); el.dataset.id = String(c.id); el.title = c.name; el.setAttribute('aria-label', c.name); el.dataset.cue = 'icon';
      const face = h('i', 'ar-kface', el); face.innerHTML = iconSvg(c.icon);
      const ult = h('i', 'ar-kult', el); ult.innerHTML = iconSvg('star'); ult.title = this.L.ultTip;
      if (c.tag) { const t = h('i', 'ar-kdisp', el); t.style.setProperty('--tag', c.color); t.innerHTML = iconSvg(c.tagIcon); t.title = c.dispLabel; }   // 성향 = 색 + 그림(글 없음)
      const bar = h('span', 'ar-khp', el); const hp = h('i', '', bar);
      el.onclick = () => this.act.card(i);
      this.cards.push({ el, hp, ult });
    }
    this.tacRow.replaceChildren(); this.tacBtns = []; this.cur = -1;
    toggle(this.tacRow, 'hidden', !tactics);
    for (const [i, t] of (tactics ?? []).entries()) {
      const b = h('button', 'ar-tac', this.tacRow); b.dataset.tactic = t.key; b.title = fmt(this.L.tacticTip, { label: t.label, desc: t.desc, key: t.hotkey });
      const ti = h('i', 'ar-tac-ico', b); ti.innerHTML = iconSvg(t.icon); ti.dataset.cue = 'icon';
      const words = h('span', 'ar-tac-words', b); h('b', '', words, t.label); if (t.line) h('small', '', words, t.line);   // 펼치면 «고르면 기사들이 무엇을 다르게 하나» 한 줄
      h('i', 'ar-tac-fold', b, '▾');
      const ring = h('i', 'ar-tac-ring', b); const rv = h('i', 'ar-tac-resv', b); rv.innerHTML = iconSvg('clock'); rv.title = this.L.reserved; rv.dataset.cue = 'icon';
      b.onclick = () => {
        if (!this.tacRow.classList.contains('open')) { if (i === this.cur) { toggle(this.tacRow, 'open', true); toggle(this.menu, 'open', false); } else this.act.tactic(i); return; }
        if (i !== this.cur) this.act.tactic(i);
        toggle(this.tacRow, 'open', false);
      };
      this.tacBtns.push({ el: b, ring });
    }
  }

  update(f: HudFrame): void {
    setText(this.timer, String(f.remain));
    if (f.hpSize) { setStyle(this.hpAlly.parentElement!, '--size', f.hpSize[0].toFixed(3)); setStyle(this.hpEnemy.parentElement!, '--size', f.hpSize[1].toFixed(3)); }
    setStyle(this.hpAlly, 'width', `${(f.hp[0] * 100).toFixed(1)}%`); setStyle(this.hpEnemy, 'width', `${(f.hp[1] * 100).toFixed(1)}%`);
    // f.cards 는 setCards 에 넘긴 차례(내 기사가 앞)
    this.cards.forEach((c, i) => {
      const s = f.cards[i]; if (!s) return;
      setStyle(c.hp, 'width', `${(Math.max(0, Math.min(1, s.hp)) * 100).toFixed(1)}%`);
      if (c.el.dataset.kind !== s.ultKind) c.el.dataset.kind = s.ultKind;
      setStyle(c.ult, '--cd', s.ultKind === 'cool' ? s.ultFrac.toFixed(3) : '0');
      toggle(c.el, 'dead', s.dead);
    });
    if (f.tactic) { this.cur = f.tactic.cur; this.tacBtns.forEach((b, i) => {
      toggle(b.el, 'cur', i === f.tactic!.cur);
      const cool = f.tactic!.cdFrac > 0; toggle(b.el, 'cool', cool); setStyle(b.ring, '--cd', cool ? f.tactic!.cdFrac.toFixed(3) : '0');
      toggle(b.el, 'reserved', i === f.tactic!.reserved);
    }); }
    this.speed = f.speed; setText(this.speedBtn, `${f.speed}×`); this.speedBtn.title = fmt(this.L.speed, { v: f.speed });
    toggle(this.pauseBtn, 'on', f.paused); if (this.pauseBtn.dataset.paused !== String(f.paused)) { this.pauseBtn.dataset.paused = String(f.paused); this.pauseBtn.innerHTML = f.paused ? ICONS.play : ICONS.pause; }
    toggle(this.dim, 'on', f.paused);
    // 접힌 단추의 그림 = 지금 상태(멈춤 · 빠름 · 느림 · 보통) — 글자 없이
    const state = f.paused ? 'pause' : f.speed > 1 ? 'fast' : f.speed < 1 ? 'slow' : 'play';
    if (this.menuBtn.dataset.state !== state) { this.menuBtn.dataset.state = state; this.menuBtn.innerHTML = (state === 'pause' ? ICONS.pause : iconSvg(state)) + '<small>▾</small>'; }
    if (this.muteBtn.dataset.muted !== String(f.muted)) { this.muteBtn.dataset.muted = String(f.muted); this.muteBtn.innerHTML = f.muted ? ICONS.mute : ICONS.sound; }
  }
  /** 판을 시작하며 한 번: 방침 단추가 누르는 것임을 잠깐 깜박여 보인다(글 없음). */
  hint(): void { clearTimeout(this.hintTimer); this.tacRow.classList.remove('hint'); void this.tacRow.offsetWidth; this.tacRow.classList.add('hint'); this.hintTimer = window.setTimeout(() => this.tacRow.classList.remove('hint'), 2400); }
  /** 해설 한 줄 = 리더의 말(바뀔 때만 살짝 떠오름 · 빈 글 = 숨김) → 새 글이 떴으면 true. */
  comment(text: string, who: HudSpeaker | null): boolean {
    if (who) { if (this.whoName.textContent !== who.name) { this.whoName.textContent = who.name; this.whoFace.innerHTML = iconSvg(who.icon); } toggle(this.who, 'down', who.down); }
    if (this.said.textContent === text) return false;
    this.said.textContent = text; toggle(this.line, 'empty', !text); this.line.classList.remove('new'); void this.line.offsetWidth; this.line.classList.add('new'); return !!text;
  }
  /** 조언 단추(null = 없음): 까닭 한 마디(why) · 방침 그림 + «○○형으로» · 옆의 «✕» · left = 남은 시간(0~1 — 아래 줄이 줄어든다) */
  advice(a: { why: string; label: string; close: string; icon: string; left: number } | null): void {
    toggle(this.line, 'asking', !!a); if (!a) return;
    setText(this.why, a.why); this.advX.title = a.close; this.advX.setAttribute('aria-label', a.close);
    if (this.advBtn.dataset.label !== a.label) { this.advBtn.dataset.label = a.label; this.advBtn.replaceChildren(); const i = h('i', '', this.advBtn); i.innerHTML = iconSvg(a.icon); h('b', '', this.advBtn, a.label); h('s', '', this.advBtn); }
    setStyle(this.advBtn, '--left', a.left.toFixed(3));
  }
  /** 정보 창의 궁극기 예시(캡처·시험이 순간을 세워 본다) */
  demo: UltDemoView | null = null;
  get infoOpen(): boolean { return this.info.classList.contains('open'); }
  openInfo(i: number, k: KnightInfo): void {
    this.closeMenus(); this.demo?.stop(); this.demo = null; this.info.replaceChildren(); this.cards.forEach((c, j) => toggle(c.el, 'picked', j === i));
    const card = h('div', 'ar-info-card', this.info); if (k.dead) card.classList.add('dead');
    const left = h('div', 'ar-info-who', card);
    const head = h('div', 'ar-info-head', left); const face = h('i', 'ar-info-face', head); face.innerHTML = iconSvg(k.icon); h('b', '', head, k.name);
    const bar = h('div', 'ar-info-bar hp', left); h('i', '', bar).style.width = `${(k.hp * 100).toFixed(1)}%`; h('span', '', bar, k.hpText);
    const tag = h('div', 'ar-info-tag', left); tag.style.setProperty('--tag', k.color); const gi = h('i', '', tag); gi.innerHTML = iconSvg(k.tagIcon); h('b', '', tag, k.tag);
    h('p', '', left, k.dispDesc);
    const now = h('div', 'ar-info-now', left); h('small', '', now, k.nowLabel); h('span', '', now, k.now);
    const right = h('div', 'ar-info-ult', card);
    const U = k.ult;
    if (!U) h('p', '', right, k.noUlt);
    else {
      right.dataset.kind = U.kind;
      const t = h('div', 'ar-info-uhead', right); const ui = h('i', 'ar-info-uico', t); ui.innerHTML = iconSvg(U.icon); const tw = h('span', '', t); h('small', '', tw, U.title); h('b', '', tw, U.name);
      if (U.demo) { const box = h('div', 'ar-info-demo', right); box.dataset.cue = 'icon'; this.demo = new UltDemoView(box, U.demo); }
      h('p', 'effect', right, U.effect);
      const g = h('div', 'ar-info-bar ult', right); h('i', '', g).style.width = `${(U.frac * 100).toFixed(1)}%`;
      h('div', 'ar-info-state', right, U.state);
    }
    const foot = h('div', 'ar-info-foot', card); const st = h('span', '', foot); const pi = h('i', '', st); pi.innerHTML = ICONS.pause; st.append(k.stopped);
    const close = h('button', 'ar-info-close', foot); const ci = h('i', '', close); ci.innerHTML = ICONS.play; close.append(k.close); close.onclick = () => this.act.closeInfo();
    toggle(this.info, 'open', true); toggle(this.parent, 'ar-info-open', true);
  }
  closeInfo(): void { this.demo?.stop(); this.demo = null; toggle(this.info, 'open', false); toggle(this.parent, 'ar-info-open', false); this.cards.forEach(c => toggle(c.el, 'picked', false)); }
  /** 방침을 바꾼 직후의 표시(우리 기사 곁) — 빈 목록 = 지움. */
  orderMarks(list: readonly OrderMark[]): void {
    while (this.marks.length < list.length) this.marks.push(h('i', 'ar-omark', this.field));
    this.marks.forEach((el, i) => {
      const m = list[i]; toggle(el, 'on', !!m); if (!m) return;
      if (el.dataset.kind !== m.kind) { el.dataset.kind = m.kind; el.innerHTML = m.kind === 'attack' ? '<b></b><b></b><b></b>' : iconSvg(m.icon); }
      el.style.transform = `translate(${m.at.x.toFixed(0)}px, ${m.at.y.toFixed(0)}px) translate(-50%, -50%)`;
    });
  }
  /** 알림 낱말: 더 무거운 것이 떠 있으면 버린다 → false. */
  call(word: string, team: 0 | 1, rank: number, tick: number, until: number): boolean {
    if (tick < this.callUntil && rank <= this.callRank) return false;
    this.callUntil = until; this.callRank = rank; this.callEl.textContent = word; this.callEl.className = `ar-call ${team === 0 ? 'ally' : 'enemy'}${rank >= 3 ? ' fin' : ''}`;
    void this.callEl.offsetWidth; this.callEl.classList.add('on'); return true;
  }
  tick(tick: number): void { if (tick >= this.callUntil) toggle(this.callEl, 'on', false); }
  /** 카드를 눌러 고른 기사: 머리 위 화살표 + 카드 테두리(null = 없음). */
  spotlight(s: { id: number; at: { x: number; y: number } | null } | null): void {
    this.cards.forEach((c, i) => toggle(c.el, 'picked', s?.id === i));
    toggle(this.spotEl, 'on', !!s?.at);
    if (s?.at) this.spotEl.style.transform = `translate(${s.at.x.toFixed(0)}px, ${(s.at.y - 9).toFixed(0)}px) translate(-50%, -100%)`;
  }
  orderNote(..._unused: unknown[]): void { /* 방침을 바꾼 것은 리더의 말과 기사 곁 표시(orderMarks)가 알린다 */ }
  shake(i: number): void { this.restart(i, 'shake'); }
  pulse(i: number): void { this.restart(i, 'resv-pulse'); }
  private restart(i: number, cls: string): void { const b = this.tacBtns[i]?.el; if (!b) return; b.classList.remove(cls); void b.offsetWidth; b.classList.add(cls); }
}

// 아레나 전투 HUD(v0 화면 1단계 — 화면 지시서 3-7·3-8·3-11·3-12): 아래 띠 팀 카드(왼쪽 아군 · 오른쪽 적) · 위 가운데 타이머 + 양 팀 남은 체력 막대 ·
// 아래 가운데 배속·정지(⏸ Space · 0.5× · 1× · 2×) · 팀 전술 버튼(공격형·방어형·유연형 — 지금 전술 강조 · 쿨 고리 · 키 1·2·3 · 거절되면 흔들림, 스위치를 끄면 숨김).
// 검토 반영(2026-11-02): 정지 중 받은 전술은 그 버튼에 «예약»(시계 그림 + 깜박이는 테두리)을 바로 보이고, 예약된 것을 또 누르면 흔들림 대신 «이미 예약» 깜박임 ·
//   정지 중엔 화면을 살짝 어둡게 + 가운데 큰 정지 그림 · 오른쪽 위 단추는 그림(소리·성능 표·편성 — 글 숨김에서도 남게) · «편성»(판 그만두기)은 두 번 눌러야.
// 틀 글은 게임 층이 문구 표(src/data/arenaText.json ui.hud)에서 넘긴다. 적 카드의 방향 있는 성향 그림은 좌우를 뒤집는다.
// UI 층 — 시뮬을 모른다: 게임 층이 카드 목록(setCards)과 프레임마다 숫자·글(update)을 넘긴다. 값이 «바뀔 때만» DOM 을 쓴다(setText/setStyle).
import { fmt, h, setStyle, setText, toggle } from './dom.ts';
import { ICONS, iconSvg } from './arenaIcons.ts';

export type HudCard = { id: number; team: 0 | 1; name: string; icon: string; tag: string; color: string; tagIcon: string; dispLabel: string };
/** ultFrac = 남은 쿨 비율(1 → 0 — 8단계 1초 층: «쿨 n초» 글 대신 별 둘레 원형 게이지가 차오른다 · 쿨이 아니면 0) */
export type HudCardState = { hp: number; ult: string; ultKind: string; ultFrac: number; dead: boolean };
export type HudTactic = { key: string; label: string; desc: string; hotkey: string; icon: string; line?: string };
export type HudFrame = {
  /** 남은 초 · 남은 시간 비율(0~1 — 타이머 아래 얇은 막대: 글 숨김에서도 남은 시간이 보이게) · 양 팀 체력 */
  remain: number; remainFrac: number; hp: [number, number]; /** 덜어낸 화면의 체력 줄 길이(큰 팀 = 1) */ hpSize?: [number, number];
  /** setCards 와 같은 순서 */
  cards: HudCardState[];
  /** 팀 전술(버튼을 켰을 때만): 지금 전술 번호 · 남은 쿨 비율(0~1) · 남은 쿨 초 · 예약된(정지 중 받아 둔) 전술 번호(−1 = 없음) */
  tactic: { cur: number; cdFrac: number; cdSec: number; reserved: number } | null;
  speed: number; paused: boolean;
  /** 소리 꺼짐(M 키로 바꿔도 버튼 그림이 따라가게) */
  muted: boolean;
};
export type ArenaHudActions = { tactic(i: number): void; speed(v: number): void; pause(): void; mute(): boolean; debug(): void; setup(): void };
/** 틀 글(문구 표 ui.hud) */
export type HudLabels = { hpAlly: string; hpEnemy: string; mute: string; debug: string; setup: string; setupTip: string; setupConfirm: string; pause: string; speed: string; ultTip: string; tacticTip: string; reserved: string };

type CardEl = { el: HTMLElement; hp: HTMLElement; ult: HTMLElement; dot: HTMLElement; ring: HTMLElement };

export class ArenaHud {
  readonly root: HTMLElement;
  private timer: HTMLElement; private timeBar: HTMLElement; private hpAlly: HTMLElement; private hpEnemy: HTMLElement;
  private allyRow: HTMLElement; private enemyRow: HTMLElement; private tacRow: HTMLElement;
  /** 방침을 누른 직후의 한 줄([전투] 다듬기 2026-11-16 — 팀 전술 단추 위 · 잠깐 떴다 사라짐 · 누를 수 없음) */
  private orderEl: HTMLElement; private orderTimer = 0;
  private cards: CardEl[] = []; private tacBtns: { el: HTMLElement; ring: HTMLElement; cd: HTMLElement }[] = [];
  private speedBtns: { el: HTMLElement; v: number }[] = []; private pauseBtn: HTMLElement; private muteBtn: HTMLElement; private setupBtn: HTMLElement; private bottom: HTMLElement;
  private dim: HTMLElement;
  /** 보기 스위치 줄이 들어갈 자리(팀 전술 단추 바로 위 — 편성 창 «보기» 줄과 같은 모양·차례) */
  readonly viewHost: HTMLElement;
  private act: ArenaHudActions; private L: HudLabels;
  private confirmUntil = 0; private confirmTimer = 0; private confirmMs: number;
  /** confirmSec = «편성»(판 그만두기) 두 번째 누름을 기다리는 실제 시간(초 — 화면 값 DEFAULT_VIEW.arena.quitConfirmSec) */
  constructor(parent: HTMLElement, act: ArenaHudActions, speeds: readonly number[], labels: HudLabels, confirmSec: number) {
    this.act = act; this.L = labels; this.confirmMs = confirmSec * 1000;
    const root = this.root = h('div', 'ar-hud hidden', parent);
    // 정지 중 화면 어둡게 + 가운데 큰 정지 그림 — #ui 맨 앞(경기장 위 · 머리 위 판·기록 줄·판단 보기·HUD 아래: 판단 보기를 정지 중에 쓰므로 글·판은 그대로 밝게)
    this.dim = h('div', 'ar-pausedim'); parent.prepend(this.dim); const di = h('i', 'ar-pausedim-ico', this.dim); di.innerHTML = ICONS.pause; di.dataset.cue = 'icon';
    // 위 가운데: [아군 체력 합] 남은 초 [적 체력 합]
    const top = h('div', 'ar-top', root);
    const ha = h('div', 'ar-teamhp ally', top); this.hpAlly = h('i', '', ha); ha.title = labels.hpAlly; ha.dataset.cue = 'color';
    const tw = h('div', 'ar-timewrap', top); this.timer = h('div', 'ar-timer', tw, '60');
    const tb = h('div', 'ar-timebar', tw); tb.dataset.cue = 'shape'; this.timeBar = h('i', '', tb);
    const he = h('div', 'ar-teamhp enemy', top); this.hpEnemy = h('i', '', he); he.title = labels.hpEnemy; he.dataset.cue = 'color';
    // 오른쪽 위 모서리: 소리 · 성능 표 · 편성으로(그림 단추 — 글 숨김에서도 남게)
    const corner = h('div', 'ar-corner', root);
    const mb = this.muteBtn = h('button', 'btn small ar-ibtn', corner); mb.innerHTML = ICONS.sound; mb.title = labels.mute; mb.dataset.cue = 'icon'; mb.onclick = () => { act.mute(); };
    const db = h('button', 'btn small ar-ibtn', corner); db.innerHTML = ICONS.chart; db.title = labels.debug; db.dataset.cue = 'icon'; db.onclick = () => act.debug();
    const sb = this.setupBtn = h('button', 'btn small ar-ibtn ar-setup-quit', corner); sb.title = labels.setupTip; sb.dataset.cue = 'icon';
    const si = h('i', '', sb); si.innerHTML = ICONS.roster; h('span', '', sb, labels.setup);
    sb.onclick = () => this.quitPress();
    // 아래 띠: 아군 카드 | 가운데(전술 · 배속) | 적 카드
    const bottom = this.bottom = h('div', 'ar-bottom', root);
    this.allyRow = h('div', 'ar-cards ally', bottom);
    const mid = h('div', 'ar-mid', bottom);
    this.viewHost = h('div', 'ar-viewrow', mid);   // 보기 스위치 8개 줄(이정표 4a 2026-11-03 — 제제 «공격형·방어형·유연형 위에 가로 일렬로») — 게임 층이 ViewChips 를 여기에 단다
    this.orderEl = h('div', 'ar-order', mid); this.orderEl.dataset.item = 'order';
    this.tacRow = h('div', 'ar-tacs', mid);
    const sp = h('div', 'ar-speed', mid);
    this.pauseBtn = h('button', 'ar-sbtn pause', sp); this.pauseBtn.innerHTML = ICONS.pause; this.pauseBtn.title = labels.pause; this.pauseBtn.onclick = () => act.pause();
    for (const v of speeds) { const b = h('button', 'ar-sbtn', sp); const i = h('i', '', b); i.innerHTML = iconSvg(v < 1 ? 'slow' : v > 1 ? 'fast' : 'play'); i.dataset.cue = 'icon'; h('span', '', b, `${v}×`); b.title = fmt(labels.speed, { v }); b.onclick = () => act.speed(v); this.speedBtns.push({ el: b, v }); }
    this.enemyRow = h('div', 'ar-cards enemy', bottom);
  }
  get visible(): boolean { return !this.root.classList.contains('hidden'); }
  show(): void { this.root.classList.remove('hidden'); this.quitReset(); }
  hide(): void { this.root.classList.add('hidden'); this.quitReset(); toggle(this.dim, 'on', false); clearTimeout(this.orderTimer); this.orderEl.classList.remove('on'); }

  /** «편성»(이 판 그만두기): 첫 누름 = «그만두기?»로 바뀌고 confirmSec 안에 한 번 더 누르면 그만둔다(검토 반영 — 소리·성능 단추 옆이라 잘못 누르기 쉬웠음). */
  private quitPress(): void {
    const now = performance.now();
    if (now < this.confirmUntil) { this.quitReset(); this.act.setup(); return; }
    this.confirmUntil = now + this.confirmMs; this.setupBtn.classList.add('confirm');
    const sp = this.setupBtn.querySelector('span'); if (sp) sp.textContent = this.L.setupConfirm;
    clearTimeout(this.confirmTimer); this.confirmTimer = window.setTimeout(() => this.quitReset(), this.confirmMs);
  }
  private quitReset(): void {
    this.confirmUntil = 0; clearTimeout(this.confirmTimer); this.setupBtn.classList.remove('confirm');
    const sp = this.setupBtn.querySelector('span'); if (sp) sp.textContent = this.L.setup;
  }

  /** 새 판: 카드(두 팀) · 전술 버튼(null = 스위치 끔 → 숨김). */
  setCards(cards: readonly HudCard[], tactics: readonly HudTactic[] | null): void {
    this.allyRow.replaceChildren(); this.enemyRow.replaceChildren(); this.cards = [];
    // 한 팀 카드 수(4 대 4 면 카드를 좁힌다 — CSS .ar-bottom[data-n])
    this.bottom.dataset.n = String(Math.max(cards.filter(c => c.team === 0).length, cards.filter(c => c.team === 1).length));
    for (const c of cards) {
      const el = h('div', 'ar-card ' + (c.team === 0 ? 'ally' : 'enemy'), c.team === 0 ? this.allyRow : this.enemyRow); el.dataset.id = String(c.id); el.dataset.item = 'card';
      const ico = h('span', 'ar-ico', el); ico.innerHTML = iconSvg(c.icon);
      const main = h('div', 'ar-card-main', el);
      // 이름(한 줄 전체) · 체력 막대 · 성향 꼬리표 + 필살기 상태
      const nm = h('b', 'ar-card-name', main, c.name); nm.title = c.name;
      const bar = h('div', 'bar hp', main); bar.dataset.cue = 'color'; const hp = h('i', '', bar);
      const foot = h('div', 'ar-card-foot', main);
      if (c.tag) { const t = h('span', 'ar-tag', foot); t.style.setProperty('--tag', c.color); t.title = c.dispLabel; t.dataset.cue = 'icon'; const ti = h('i', '', t); ti.innerHTML = iconSvg(c.tagIcon, c.team === 1); h('span', '', t, c.tag); }   // 꼬리표 없음(던전 몬스터) = 안 그림
      // 필살기 상태 = 별 그림(기록 줄의 필살기 그림과 같음 · 색은 머리 위 필살기 점과 같게: 준비 = 금색 반짝 · 쓰는 중 = 팀 색 · 아끼는 중 = 청록 · 쿨 = 흐림) + 글
      const ring = h('i', 'ar-ult-ring', foot); ring.dataset.cue = 'shape';   // 쿨 원형 게이지(8단계) — 별을 감싼다
      const dot = h('i', 'ar-ult-dot ' + (c.team === 0 ? 'ally' : 'enemy'), ring); dot.innerHTML = iconSvg('star');
      const ult = h('span', 'ar-ult', foot, ''); ult.title = this.L.ultTip; ult.dataset.cue = 'shape';
      this.cards.push({ el, hp, ult, dot, ring });
    }
    this.tacRow.replaceChildren(); this.tacBtns = [];
    toggle(this.tacRow, 'hidden', !tactics);
    for (const [i, t] of (tactics ?? []).entries()) {
      const b = h('button', 'ar-tac', this.tacRow); b.dataset.tactic = t.key; b.title = fmt(this.L.tacticTip, { label: t.label, desc: t.desc, key: t.hotkey });
      h('kbd', '', b, t.hotkey); const ti = h('i', 'ar-tac-ico', b); ti.innerHTML = iconSvg(t.icon); ti.dataset.cue = 'icon'; h('b', '', b, t.label);
      const ring = h('i', 'ar-tac-ring', b); const cd = h('small', 'ar-tac-cd', b, '');
      const rv = h('i', 'ar-tac-resv', b); rv.innerHTML = iconSvg('clock'); rv.title = this.L.reserved; rv.dataset.cue = 'icon';
      b.onclick = () => this.act.tactic(i);
      this.tacBtns.push({ el: b, ring, cd });
    }
  }

  /** 프레임마다(실제 시간 — 정지 중에도 돈다): 값이 바뀐 곳만 쓴다. */
  update(f: HudFrame): void {
    setText(this.timer, String(f.remain)); setStyle(this.timeBar, 'width', `${(Math.max(0, Math.min(1, f.remainFrac)) * 100).toFixed(1)}%`);
    setStyle(this.hpAlly, 'width', `${(f.hp[0] * 100).toFixed(1)}%`); setStyle(this.hpEnemy, 'width', `${(f.hp[1] * 100).toFixed(1)}%`);
    f.cards.forEach((s, i) => {
      const c = this.cards[i]; if (!c) return;
      setStyle(c.hp, 'width', `${(Math.max(0, Math.min(1, s.hp)) * 100).toFixed(1)}%`);
      setText(c.ult, s.ult); if (c.ult.dataset.kind !== s.ultKind) { c.ult.dataset.kind = s.ultKind; c.dot.dataset.kind = s.ultKind; c.ring.dataset.kind = s.ultKind; }
      setStyle(c.ring, '--cd', s.ultKind === 'cool' ? s.ultFrac.toFixed(3) : '0');
      toggle(c.el, 'dead', s.dead);
    });
    if (f.tactic) this.tacBtns.forEach((b, i) => {
      toggle(b.el, 'cur', i === f.tactic!.cur);
      const cool = f.tactic!.cdFrac > 0; toggle(b.el, 'cool', cool);
      setStyle(b.ring, '--cd', cool ? f.tactic!.cdFrac.toFixed(3) : '0');
      setText(b.cd, cool && i !== f.tactic!.cur ? `${Math.ceil(f.tactic!.cdSec)}` : '');
      toggle(b.el, 'reserved', i === f.tactic!.reserved);
    });
    for (const s of this.speedBtns) toggle(s.el, 'on', s.v === f.speed && !f.paused);
    toggle(this.pauseBtn, 'on', f.paused); if (this.pauseBtn.dataset.paused !== String(f.paused)) { this.pauseBtn.dataset.paused = String(f.paused); this.pauseBtn.innerHTML = f.paused ? ICONS.play : ICONS.pause; }
    toggle(this.dim, 'on', f.paused);
    if (this.muteBtn.dataset.muted !== String(f.muted)) { this.muteBtn.dataset.muted = String(f.muted); this.muteBtn.innerHTML = f.muted ? ICONS.mute : ICONS.sound; }
  }

  /** 방침을 누른 직후(그 프레임): 누른 단추가 한 번 번쩍 + 단추 위에 «무엇이 누구에게» 한 줄(sec 초 — 실제 시간). */
  orderNote(i: number, icon: string, title: string, sub: string, sec: number): void {
    this.restart(i, 'ordered');
    const el = this.orderEl; el.replaceChildren();
    const ic = h('i', '', el); ic.innerHTML = iconSvg(icon); ic.dataset.cue = 'icon'; h('b', '', el, title); h('span', '', el, sub);
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    clearTimeout(this.orderTimer); this.orderTimer = window.setTimeout(() => el.classList.remove('on'), Math.max(300, sec * 1000));
  }
  /** 거절된 전술 버튼: 작은 흔들림(지시서 3-12). */
  shake(i: number): void { this.restart(i, 'shake'); }
  /** 이미 예약된 전술 버튼: «예약됨» 깜박임(흔들림 대신 — 거절이 아니라 «이미 받아 둠»). */
  pulse(i: number): void { this.restart(i, 'resv-pulse'); }
  private restart(i: number, cls: string): void { const b = this.tacBtns[i]?.el; if (!b) return; b.classList.remove(cls); void b.offsetWidth; b.classList.add(cls); }
}

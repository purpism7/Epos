// 아레나 «트리거 예고» DOM(9단계 2026-11-06 — 제제 확정 «화면 왼쪽에 세로로 내 기사 포트레이트 3개 + 스킬 아이콘 2개(일반기·필살기) + 쿨타임 고리 + 완료(준비됨) 빛» · 참고 목업: 세로 마름모 포트레이트 · 왼쪽 위 작은 사각 아이콘 · 아래 초록 체력 띠):
//   포트레이트(.ar-port) = [사각 아이콘 2개(위 = 일반기 · 아래 = 필살기 — 쿨 고리가 차오르고 준비되면 빛)] [마름모 도형 초상(기사 종류 그림) + 성향 그림 점] [이름] [초록 체력 띠].
//   관계 끈(.ar-port-link) = 관계가 켜진 두 포트레이트를 잇는 얇은 줄(오른쪽 «]» 모양) — 지금 가까우면(호응할 수 있는 거리) 밝게, 멀면 옅게.
// 아래 띠의 내 기사 카드는 이 포트레이트로 옮겨 왔다(HUD 에 .ports 가 붙으면 아군 카드 줄을 숨긴다 — 아래엔 적 카드만).
// UI 층 — 시뮬을 모른다: 게임 층이 목록(setKnights)과 프레임마다 상태(update)를 넘긴다. 값이 바뀔 때만 DOM 을 쓴다.
import { fmt, h, setStyle, toggle } from './dom.ts';
import { iconSvg } from './arenaIcons.ts';

export type PortCard = { id: number; name: string; icon: string; tag: string; color: string; tagIcon: string; dispLabel: string; skillIcon: string; skillName: string; ultIcon: string; ultName: string };
export type PortSlot = { kind: string; frac: number };
export type PortFrame = { hp: number; dead: boolean; skill: PortSlot; ult: PortSlot };
export type PortLinkView = { a: number; b: number; near: boolean; special: boolean };
/** 틀 글(문구 표 ports): 칸 풀이 «일반기 «{name}» — {state}» · 상태 이름 · 끈 풀이 */
export type PortLabels = { skillTip: string; ultTip: string; linkTip: string; state: Record<string, string> };

type PortEl = { el: HTMLElement; hp: HTMLElement; skill: HTMLElement; ult: HTMLElement; card: PortCard };

export class ArenaPorts {
  readonly root: HTMLElement;
  private list: HTMLElement; private linkBox: HTMLElement;
  private ports: PortEl[] = []; private links: HTMLElement[] = [];
  private L: PortLabels; private linkKey = ''; private laid = true; private shownLinks: PortLinkView[] = [];
  constructor(parent: HTMLElement, labels: PortLabels) {
    this.L = labels;
    this.root = h('div', 'ar-ports hidden', parent);
    this.linkBox = h('div', 'ar-port-links', this.root);
    this.list = h('div', 'ar-port-list', this.root);
  }
  get visible(): boolean { return !this.root.classList.contains('hidden'); }
  show(): void { this.root.classList.remove('hidden'); this.laid = false; }
  hide(): void { this.root.classList.add('hidden'); }

  /** 새 판: 내 기사 목록(위에서부터). */
  setKnights(cards: readonly PortCard[]): void {
    this.list.replaceChildren(); this.linkBox.replaceChildren(); this.ports = []; this.links = []; this.linkKey = '';
    this.root.dataset.n = String(cards.length);
    for (const c of cards) {
      const el = h('div', 'ar-port', this.list); el.dataset.id = String(c.id); el.dataset.item = 'port'; el.dataset.cue = 'icon';
      const sk = h('div', 'ar-port-skills', el);
      const mk = (cls: string, icon: string) => { const b = h('i', `ar-port-skill ${cls}`, sk); b.dataset.kind = 'none'; const ic = h('i', 'ar-port-skill-ico', b); ic.innerHTML = iconSvg(icon); return b; };
      const skill = mk('skill', c.skillIcon), ult = mk('ult', c.ultIcon);
      const face = h('span', 'ar-face', el); const fi = h('i', '', face); fi.innerHTML = iconSvg(c.icon);
      if (c.tagIcon) { const tg = h('i', 'ar-port-tag', el); tg.style.setProperty('--tag', c.color); tg.innerHTML = iconSvg(c.tagIcon); tg.title = c.dispLabel; }
      const nm = h('b', 'ar-port-name', el, c.name); nm.title = c.name;
      const bar = h('div', 'bar hp', el); bar.dataset.cue = 'color'; const hp = h('i', '', bar);
      this.ports.push({ el, hp, skill, ult, card: c });
    }
  }

  /** 프레임마다: 상태(목록 차례) · 관계 끈. */
  update(frames: readonly PortFrame[], links: readonly PortLinkView[]): void {
    frames.forEach((s, i) => {
      const p = this.ports[i]; if (!p) return;
      setStyle(p.hp, 'width', `${(Math.max(0, Math.min(1, s.hp)) * 100).toFixed(1)}%`);
      toggle(p.el, 'dead', s.dead);
      this.slot(p.skill, s.skill, this.L.skillTip, p.card.skillName);
      this.slot(p.ult, s.ult, this.L.ultTip, p.card.ultName);
    });
    // 관계 끈: 쌍 목록이 바뀔 때만 다시 만든다(가까움 표시는 클래스만)
    const key = links.map(l => `${l.a}-${l.b}`).join(',');
    if (key !== this.linkKey) {
      this.linkKey = key; this.linkBox.replaceChildren(); this.links = [];
      for (const l of links) { const el = h('i', 'ar-port-link' + (l.special ? ' special' : ''), this.linkBox); el.dataset.item = 'portlink'; el.dataset.a = String(l.a); el.dataset.b = String(l.b); el.title = this.L.linkTip; this.links.push(el); }
      this.shownLinks = links.map(l => ({ ...l })); this.laid = false;
    }
    // 끈 자리는 포트레이트가 화면에 놓인 뒤에 잰다(숨겨진 동안엔 크기가 0)
    if (!this.laid && this.visible) this.laid = this.layoutLinks(this.shownLinks);
    links.forEach((l, i) => { const el = this.links[i]; if (el) toggle(el, 'near', l.near); });
  }
  private slot(el: HTMLElement, s: PortSlot, tip: string, name: string): void {
    if (el.dataset.kind !== s.kind) {
      el.dataset.kind = s.kind; toggle(el, 'ready', s.kind === 'ready');
      el.title = fmt(tip, { name, state: this.L.state[s.kind] ?? s.kind });
    }
    setStyle(el, '--cd', s.kind === 'cool' ? s.frac.toFixed(3) : '0');
  }
  /** 끈 자리: 두 포트레이트의 세로 가운데를 잇는 «]» — 한 칸 건너뛴 쌍은 조금 더 바깥으로. */
  private layoutLinks(links: readonly PortLinkView[]): boolean {
    const box = this.root.getBoundingClientRect(); if (box.height <= 0) return false;
    links.forEach((l, i) => {
      const el = this.links[i], a = this.ports[l.a]?.el.getBoundingClientRect(), b = this.ports[l.b]?.el.getBoundingClientRect(); if (!el || !a || !b) return;
      const y0 = a.top + a.height / 2 - box.top, y1 = b.top + b.height / 2 - box.top;
      el.style.top = `${Math.min(y0, y1).toFixed(0)}px`; el.style.height = `${Math.abs(y1 - y0).toFixed(0)}px`;
      el.style.setProperty('--out', `${(l.b - l.a > 1 ? 9 : 0)}px`);
    });
    return true;
  }
  /** 시험용: 지금 «준비» 빛이 켜진 칸(포트레이트 차례) · 가까움 끈 수. */
  readyFlags(): { skill: boolean; ult: boolean }[] { return this.ports.map(p => ({ skill: p.skill.classList.contains('ready'), ult: p.ult.classList.contains('ready') })); }
  get nearLinks(): number { return this.links.filter(el => el.classList.contains('near')).length; }
}

// 부관 고르기 UI(스파이크 r-multi, 2026-10-12 밤 → 제제 2026-10-12 오후 다듬기) — «부관이 2~4명일 때 누구를 보낼지 어떻게 고르나» 세 안을 한 빌드에 두고 view.rSelectMode 로 바꾼다:
//   cards  = E(일반 명령)·R(필살기) → 아래 카드 줄. 카드 클릭 또는 1~4 키·Tab → 고름(보라 고리·연결 띠는 표현 층) → 땅 클릭. 고른 카드는 바꾸기 전까지 유지.
//   field  = R → 전장 위 부관마다 번호·상태 표(DOM, 누르면 고름) + 화면 밖 부관은 가장자리 표시(누르면 고름). 땅을 찍으면 고른 부관에게 명령(캔버스에서 부관을 바로 찍어도 고름 — main.ts).
//   radial = R → 지휘관 둘레 바퀴(DOM): 조각(번호 + 상태) 누르기 · 터치는 가운데서 끌기 → 고름 → 땅 클릭.
// 카드 한 장(제제 2026-10-12 오후): 초상(전장 그림을 잘라 팀 색 — portraitFor) · 이름 · 상태 · 체력 띠 · 왼쪽 아래 무기 타입(아이콘 + 글자) · 오른쪽 필살기 아이콘(쓸 수 있으면 밝게, 누르면 그 부관 고르기 + 장전).
//   단축키 숫자는 카드 «기본 모양» 밖의 검정 네모(카드 위)로 따로 둔다 — 폰(pointer: coarse)에선 숨김.
// 세 안 공통: 상태 글자는 deputyStatus 한 곳 · 화면 밖 부관 가장자리 표시(EdgeMarkers)는 명령 모드 밖에서도 보임(표시만, 부관 1명인 main 에도 쓸 수 있는 조각).
// 요소에는 data-dep-ui(이 UI 가 만든 것) · data-dep-pick(고를 수 있는 것 = 부관 번호) · data-pick-kind 가 붙는다 — 자동 시험 ux-rselect 가 센다.
import type { World } from '../sim/types.ts';
import { h, setText, setStyle, toggle } from './dom.ts';
import { deputyStatus } from './deputyStatus.ts';
import { EdgeMarkers, type Locate } from './edgeMarkers.ts';
import { RadialPicker } from './radialPicker.ts';
import type { SquadCtx } from './squadChips.ts';

export type RSelectMode = 'cards' | 'field' | 'radial';
export type PickCtx = { depSel: number; mode: RSelectMode; locate: Locate; vw: number; vh: number; commanderAt: { x: number; y: number } | null; focus?: { target: number; d: number } | null; ult?: boolean; squads?: SquadCtx };   // squads(Round 17) = Q 분대 선택 상태(정지 중 전법 모드에서만 — 없으면 분대 UI 숨김)   // ult(Round 15) = R 필살기 모드(E 일반 명령 모드와 구분)   // focus = 지금 E 로 할 수 있는 집중 공격(연구판)
type Card = { el: HTMLButtonElement; face: HTMLImageElement; st: HTMLElement; hp: HTMLElement; weapon: HTMLElement; skill: HTMLElement; shape: string };

// 무기 타입 아이콘(작은 도형 — 비주얼은 유니티). 모르는 무기는 검 하나.
const WEAPON_ICON: Record<string, string> = {
  swordShield: `<svg viewBox="0 0 40 44" aria-hidden="true"><path class="shield" d="M20 2 L36 8 V22 C36 32 28 39 20 42 C12 39 4 32 4 22 V8 Z"/><path class="sword" d="M27 9 L31 13 L19 25 L17 27 L15 25 L17 23 Z M14 26 L18 30 L16 32 L12 28 Z"/></svg>`,
};
const WEAPON_DEFAULT = `<svg viewBox="0 0 40 44" aria-hidden="true"><path class="sword" d="M30 4 L36 10 L16 30 L13 33 L10 30 L13 27 Z M9 31 L13 35 L10 38 L6 34 Z"/></svg>`;
WEAPON_ICON.sorceress = `<svg viewBox="0 0 40 44" aria-hidden="true"><path class="staff" d="M22 10 L14 42" stroke-width="4" stroke-linecap="round"/><circle class="orb" cx="24" cy="8" r="6"/></svg>`;   // 소서리스(Round 26): 지팡이 + 구슬 — 클래스 ID 로 찾는다(cls → weapon 순)
WEAPON_ICON.lance = `<svg viewBox="0 0 40 44" aria-hidden="true"><path class="staff" d="M12 40 L28 10" stroke-width="3.5" stroke-linecap="round"/><path class="sword" d="M26 12 L30 2 L34 10 L30 14 Z"/></svg>`;   // 장창(Round 13): 긴 자루 + 잎 모양 날 — 클래스 ID lance
// 필살기 아이콘: 내려찍기(스매싱) — 아래로 떨어지는 화살 + 터짐
const SKILL_ICON: Record<string, string> = {
  barrier: `<svg viewBox="0 0 40 40" aria-hidden="true"><path class="fx" d="M20 4 L33 9 V20 C33 29 27 35 20 37 C13 35 7 29 7 20 V9 Z" fill="none" stroke-width="3.5" stroke-linejoin="round"/><path class="fx" d="M20 11 V30" stroke-width="3" stroke-linecap="round" opacity=".7"/></svg>`,   // 베리어(Round 6 수정): 방패 윤곽
  heal: `<svg viewBox="0 0 40 40" aria-hidden="true"><path class="fx" d="M20 8 V32 M8 20 H32" fill="none" stroke-width="6" stroke-linecap="round"/><circle class="fx" cx="20" cy="20" r="16" fill="none" stroke-width="2.5" opacity=".55"/></svg>`,   // 치유(Round 6): 십자 + 둘레 고리
  lanceCharge: `<svg viewBox="0 0 40 40" aria-hidden="true"><path class="fx" d="M4 20 H30 M24 12 L33 20 L24 28" fill="none" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path class="fx" d="M14 9 V13 M14 27 V31 M20 7 V12 M20 28 V33" fill="none" stroke-width="2.5" stroke-linecap="round" opacity=".6"/></svg>`,   // 관통 돌진(Round 13): 오른쪽으로 뚫고 나가는 화살 + 가로지른 줄
  smash: `<svg viewBox="0 0 40 40" aria-hidden="true"><path class="fx" d="M20 3 V21 M11 14 L20 23 L29 14" fill="none" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path class="fx" d="M6 31 L14 27 L20 35 L26 27 L34 31" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};
const SKILL_DEFAULT = `<svg viewBox="0 0 40 40" aria-hidden="true"><path class="fx" d="M20 4 L24 16 L36 20 L24 24 L20 36 L16 24 L4 20 L16 16 Z"/></svg>`;

/** d 번째 부관의 필살기(skills 번호) — sim/systems/tactics.deputyUlt 와 같은 규칙(UI 는 시뮬 모듈을 안 부른다): ult 가 적혀 있으면 그것만(없는 이름 = −1 필살기 없음), 없으면 첫 기술. */
export function ultOf(w: World, d: number): number {
  const id = w.deputyIds[d]; if (id === undefined) return -1;
  const ult = w.rules.unitTypes[w.units[id].type].ult;
  if (ult !== undefined) return w.rules.deputy.skills.findIndex(s => s.id === ult);
  return w.rules.deputy.skills.length ? 0 : -1;
}

export class DeputyPicker {
  readonly row: HTMLElement; readonly edge: EdgeMarkers; readonly radial: RadialPicker;
  /** 초상 공급자(main.ts 가 넣는다: 도형 이름 → data URL). 없으면 초상 자리는 빈 원. */
  portraitFor: ((shape: string) => string) | null = null;
  private cards: Card[] = []; private onSelect: (d: number) => void; private onUlt: (d: number) => void;
  constructor(layerParent: HTMLElement, cardsParent: HTMLElement, onSelect: (d: number) => void, onUlt: (d: number) => void = onSelect) {
    this.onSelect = onSelect; this.onUlt = onUlt; this.row = h('div', 'dep-cards for-deputy', cardsParent); this.row.dataset.depUi = '1';
    this.edge = new EdgeMarkers(layerParent, onSelect);
    this.radial = new RadialPicker(layerParent, onSelect);
  }
  private buildCards(w: World): void {
    for (const c of this.cards) c.el.remove(); this.cards = [];
    w.deputyIds.forEach((id, i) => {
      const u = w.units[id], ut = w.rules.unitTypes[u.type], wdef = ut.weapon ? w.rules.weapons?.[ut.weapon] : undefined, ult = ultOf(w, i), sk = ult >= 0 ? w.rules.deputy.skills[ult] : null;
      const el = h('button', 'dep-card', this.row); el.dataset.depUi = '1'; el.dataset.depPick = String(i); el.dataset.pickKind = 'card'; el.style.setProperty('--i', String(i));
      h('span', 'dep-card-key', el, String(i + 1));                                              // 단축키: 기본 모양 밖(카드 위 검정 네모) — 폰에선 숨김
      const face = h('img', 'dep-card-face', el) as HTMLImageElement; face.alt = ''; face.draggable = false;
      const skill = h('span', 'dep-card-skill', el); skill.innerHTML = sk ? (SKILL_ICON[sk.id] ?? SKILL_DEFAULT) : ''; skill.title = sk ? `${sk.name} · Order ${sk.cost} · R` : '궁극기 없음(다음 단계)';   // 소서리스 힐은 미구현 → 빈 칸(쓸 수 없는 필살기를 활성처럼 보이지 않게)
      skill.onclick = ev => { ev.stopPropagation(); if (!el.disabled && sk) this.onUlt(i); };    // 필살기 아이콘: 그 부관 고르기 + 장전(카드 클릭과 구분)
      h('span', 'dep-card-name', el, `부관 ${i + 1}`);
      const st = h('small', 'dep-card-state', el, '');
      const hp = h('i', 'dep-card-hp', el); const hpFill = h('i', '', hp);
      const clsKey = ut.cls ?? ut.weapon ?? '', clsName = w.rules.classes?.[clsKey]?.name;
      const weapon = h('span', 'dep-card-weapon', el); weapon.innerHTML = WEAPON_ICON[clsKey] || (ut.weapon && WEAPON_ICON[ut.weapon]) || WEAPON_DEFAULT; h('em', '', weapon, clsName ?? wdef?.label ?? wdef?.name ?? '검');   // 무기 타입 = 클래스(제제 2026-10-12): 왼쪽 아래 — 클래스 표(rules.classes) 이름 우선
      el.onclick = () => { if (!el.disabled) this.onSelect(i); };
      this.cards.push({ el, face, st, hp: hpFill, weapon, skill, shape: ut.shape });
    });
  }
  /** 매 프레임(HUD 가 부른다). active = 부관 명령 모드(R)로 멈춰 있는가. */
  update(w: World, ctx: PickCtx, active: boolean): void {
    const ids = w.deputyIds; if (this.cards.length !== ids.length) this.buildCards(w);
    const items = ids.map((id, d) => { const u = w.units[id], s = deputyStatus(w, u); return { id, d, label: String(d + 1), status: s.text, selected: d === ctx.depSel, dead: u.state === 'dead' }; });
    const cardsOn = active && ctx.mode === 'cards', fieldOn = active && ctx.mode === 'field';
    toggle(this.row, 'on', cardsOn);
    items.forEach((it, i) => {
      const c = this.cards[i], u = w.units[it.id], ut = w.rules.unitTypes[u.type];
      if (!c.face.src && this.portraitFor) c.face.src = this.portraitFor(c.shape);
      setText(c.st, it.status); toggle(c.el, 'sel', it.selected); toggle(c.el, 'down', it.dead); c.el.disabled = it.dead;
      setStyle(c.hp, 'width', `${Math.max(0, u.hp / ut.hp * 100).toFixed(1)}%`);
      const ult = ultOf(w, i), sk = ult >= 0 ? w.rules.deputy.skills[ult] : null, casting = !!w.deputyCasts[i];
      toggle(c.skill, 'ready', !!sk && !it.dead && !casting && w.order >= sk.cost); toggle(c.skill, 'cast', casting); toggle(c.skill, 'off', it.dead || !sk);   // 쓰러지면 필살기도 못 씀(제제 답 6)
    });
    this.edge.update(items.filter(it => !it.dead).map(it => ({ ...it, chip: fieldOn, selectable: active })), ctx.locate, ctx.vw, ctx.vh);   // 가장자리 표시는 어느 방식이든 R 모드면 누를 수 있다(제제 2026-10-12: 카드 + 전장 직접 찍기 병행)
    this.radial.update(items, ctx.commanderAt, active && ctx.mode === 'radial');
  }
}

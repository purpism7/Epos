// 조작 판(추측판 2026-11-16 · 조작 다듬기 같은 날 — 조작 스위치가 켜진 전투에서만): 떠 있는 가상 스틱(왼쪽 절반을 누른 자리에 — 데드존 고리 포함) + 오른쪽 아래 단추(방어 · 대시 · 켜면 액티브) + 작은 «따라보기» 단추.
// UI 층 — 시뮬을 모른다: 게임 층이 프레임마다 스틱 자리·쿨 비율을 넘기고, 누른 것은 콜백(돌려받는 값 now·buffer·no 로 단추가 «그 자리에서» 반응한다 — 누른 프레임에 색·크기).
// 기본 공격 단추는 없다(자동). 단추를 연타해도 얻는 것이 없다(쿨 — 시뮬이 정함).
import { h, setStyle, setText, toggle } from './dom.ts';
import { iconSvg } from './arenaIcons.ts';

export type PadAct = 'dash' | 'guard' | 'skill';
export type PadAnswer = 'now' | 'buffer' | 'no';
export type PilotFrame = {
  stick: { active: boolean; ox: number; oy: number; x: number; y: number; r: number; dead: number };
  dashCd: number; guardCd: number; skillCd: number; guarding: boolean; perfect: boolean; down: boolean; camOn: boolean; skill: boolean;
};
type Btn = { b: HTMLElement; f: HTMLElement; was: number };
export class PilotPad {
  readonly root: HTMLElement;
  private base: HTMLElement; private knob: HTMLElement; private dead: HTMLElement; private hint: HTMLElement; private cam: HTMLElement; private camText: HTMLElement; private camLabels: [string, string];
  private btn: Partial<Record<PadAct, Btn>> & { dash: Btn; guard: Btn };
  constructor(parent: HTMLElement, act: { press(a: PadAct): PadAnswer; cam(): void }, labels: { dash: string; guard: string; skill: string; cam: string; camOff: string; hint: string }, skill = false) {
    this.root = h('div', 'pp hidden', parent);
    this.hint = h('div', 'pp-hint', this.root); const hi = h('i', '', this.hint); hi.innerHTML = iconSvg('hand'); h('span', '', this.hint, labels.hint);
    this.base = h('div', 'pp-base', this.root); this.dead = h('div', 'pp-dead', this.base); this.knob = h('div', 'pp-knob', this.base);
    const btns = h('div', 'pp-btns', this.root);
    const mk = (cls: PadAct, icon: string, label: string): Btn => {
      const b = h('button', `pp-btn ${cls}`, btns); const f = h('span', 'pp-fill', b); const i = h('i', '', b); i.innerHTML = iconSvg(icon); h('b', '', b, label);
      b.addEventListener('pointerdown', e => { e.preventDefault(); this.react(b, act.press(cls)); });
      return { b, f, was: 0 };
    };
    this.cam = h('button', 'pp-cam', btns); const ci = h('i', '', this.cam); ci.innerHTML = iconSvg('intent'); this.camText = h('b', '', this.cam, labels.cam); this.camLabels = [labels.camOff, labels.cam];   // 글자를 늘 보인다(검수 2026-11-16 «글자 없는 둥근 화살표 단추가 무엇인지 모른다»)
    this.cam.addEventListener('pointerdown', e => { e.preventDefault(); act.cam(); });
    const sk = skill ? mk('skill', 'burst', labels.skill) : undefined, guard = mk('guard', 'shield', labels.guard), dash = mk('dash', 'chase', labels.dash);   // 액티브 단추는 스위치(skillByHand)가 켜졌을 때만 만든다
    this.btn = { dash, guard, skill: sk };
  }
  /** 누른 그 순간의 반응: 받았으면 «눌림»(작아졌다 돌아옴 + 밝은 테) · 안 받았으면 «아직»(어둡게 잠깐). 키보드로 눌러도 게임 층이 부른다. */
  hit(a: PadAct, ans: PadAnswer): void { const x = this.btn[a]; if (x) this.react(x.b, ans); }
  private react(b: HTMLElement, ans: PadAnswer): void {
    const cls = ans === 'no' ? 'deny' : 'hit';
    b.classList.remove('hit', 'deny'); void b.offsetWidth; b.classList.add(cls);
    window.setTimeout(() => b.classList.remove(cls), 180);
  }
  get visible(): boolean { return !this.root.classList.contains('hidden'); }
  show(on: boolean): void { toggle(this.root, 'hidden', !on); }
  update(f: PilotFrame): void {
    toggle(this.base, 'on', f.stick.active); toggle(this.hint, 'off', f.stick.active);
    if (f.stick.active) {
      const R = f.stick.r, dx = f.stick.x - f.stick.ox, dy = f.stick.y - f.stick.oy, len = Math.sqrt(dx * dx + dy * dy), k = len > R ? R / len : 1;
      setStyle(this.base, 'left', `${f.stick.ox.toFixed(1)}px`); setStyle(this.base, 'top', `${f.stick.oy.toFixed(1)}px`);
      setStyle(this.base, 'width', `${(R * 2).toFixed(0)}px`); setStyle(this.base, 'height', `${(R * 2).toFixed(0)}px`); setStyle(this.base, 'margin', `${(-R).toFixed(0)}px 0 0 ${(-R).toFixed(0)}px`);
      setStyle(this.dead, 'width', `${(R * 2 * f.stick.dead).toFixed(0)}px`); setStyle(this.dead, 'height', `${(R * 2 * f.stick.dead).toFixed(0)}px`);
      setStyle(this.knob, 'transform', `translate(${(dx * k).toFixed(1)}px, ${(dy * k).toFixed(1)}px)`);
      toggle(this.knob, 'live', len > R * f.stick.dead);
    }
    const cd = (x: Btn, v: number) => {
      setStyle(x.f, 'height', `${(v * 100).toFixed(0)}%`); toggle(x.b, 'cd', v > 0);
      if (x.was > 0 && v <= 0) { x.b.classList.remove('ready'); void x.b.offsetWidth; x.b.classList.add('ready'); }   // 쿨이 끝난 순간 한 번 반짝
      x.was = v;
    };
    cd(this.btn.dash, f.dashCd); cd(this.btn.guard, f.guardCd);
    if (this.btn.skill) { cd(this.btn.skill, f.skillCd); toggle(this.btn.skill.b, 'hidden', !f.skill); }
    toggle(this.btn.guard.b, 'on', f.guarding); toggle(this.btn.guard.b, 'perfect', f.perfect); toggle(this.cam, 'on', f.camOn); setText(this.camText, this.camLabels[f.camOn ? 1 : 0]); toggle(this.root, 'down', f.down);
  }
}

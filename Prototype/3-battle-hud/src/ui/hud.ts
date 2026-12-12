// HUD — 남은 시간·병력·Order·지휘관/부관 체력·체간, 전법 슬롯·부관 기술·Q 버튼, 전법 모드 안내.
// 시뮬 상태는 «읽기만»(import type). 버튼은 콜백으로 게임 층에 «의도»만 알린다(명령 만들기는 게임 층).
import type { World } from '../sim/types.ts';
import { h, setStyle, setText, toggle } from './dom.ts';
import { TacticPanel, deputyStateText, type AimSel } from './tacticPanel.ts';
import { DeputyPicker, ultOf, type PickCtx } from './deputyPicker.ts';
import { SquadField } from './squadChips.ts';
import { secToTicks, ticksToSec } from '../sim/time.ts';
import { strengthView, STAGE_TEXT, type Stage } from '../sim/strength.ts';   // 상대적 군세(Round 21 D) — 읽기만

export type HudActions = { tactic(): void; deputyMode(): void; ultMode(): void; move(): void; ret(): void; slot(i: number): void; deputy(i: number): void; pickDeputy(d: number): void; ultDeputy(d: number): void; focus(): void; cancel(): void; squad(si: number, add: boolean): void; squadReset(): void; lead(stance: number): void; guard(on: boolean): void; dodge(): void; restart(): void; toggleTune(): void; toggleDebug(): void; toggleMute(): boolean };
export type { AimSel } from './tacticPanel.ts';
export type { PickCtx, RSelectMode } from './deputyPicker.ts';
/** 임무 목표 글자(Round 27 H): mission.required 가 1 인 종류의 이름 — 없으면 옛 규칙(heroic 전부). */
export function goalText(w: World): string {
  const R = w.rules, M = R.mission; const types = M ? Object.entries(M.required).filter(([, v]) => v > 0).map(([k]) => k) : Object.entries(R.unitTypes).filter(([, u]) => u.heroic).map(([k]) => k);
  const nm = (k: string) => { const u = R.unitTypes[k]; const c = u?.cls ? R.classes?.[u.cls]?.name : undefined; return k === 'hero' ? '적 기사' : c ? `적 ${c}` : `적 ${k}`; };
  return types.length ? `목표: ${types.map(nm).join(' · ')} 격파 + 적 20% 이하` : '목표: 적 20% 이하';
}
/** 환급 숫자 유지 시간(초) — 제제 확정(Round 26 A-09 «2초로 두자»). */
export const REFUND_POP_SEC = 2.0;

export class Hud {
  readonly root: HTMLElement;
  private time: HTMLElement; private ally: HTMLElement; private enemy: HTMLElement; private goal!: HTMLElement; private orderFill: HTMLElement; private orderNum: HTMLElement;
  private bars: { hp: HTMLElement; po: HTMLElement; label: HTMLElement; sh: HTMLElement; shb: HTMLElement }[] = [];
  private slots: { el: HTMLElement; cd: HTMLElement; name: HTMLElement }[] = [];
  private depBtn!: HTMLElement; private depHint!: HTMLElement; private depCmdBtn!: HTMLElement; private focusBtn!: HTMLElement; private orderBox!: HTMLElement;
  /** Order 환급 숫자(Round 25 · 유지 2초 = 제제 Round 26 A-09 확정): 게이지 위 «+N» — N = 실제 반영액(상한 때문에 25 보다 작을 수 있음). 같은 이벤트는 호출한 쪽이 한 번만 부른다. */
  refundPop(amount: number): void { if (amount <= 0) return; this.orderPop(`+${amount}`, 'refund'); }
  /** Order 변화 숫자(2026-10-17 가독성): gain = 획득(금) · spend = 소비(붉게, 왼쪽) · refund = 환급(초록, 옛 그대로). 유지 시간은 환급과 같은 2초. */
  orderPop(text: string, cls: 'gain' | 'spend' | 'refund'): void { const el = h('span', 'order-pop ' + cls, this.orderBox, text); el.style.setProperty('--pop', `${REFUND_POP_SEC}s`); setTimeout(() => el.remove(), REFUND_POP_SEC * 1000 + 100); }
  private qBtn: HTMLElement; private tactic: TacticPanel;
  private sBox!: HTMLElement; private sAlly!: HTMLElement; private sEnemy!: HTMLElement; private sStage!: HTMLElement; private sNums!: HTMLElement; private sNote!: HTMLElement; private sEvent!: HTMLElement; private sEventUntil = 0; private lastStage: Stage | null = null;   // 군세 게이지(Round 21 D)
  /** 시험용: 지금 게이지 상태 */
  strengthState = { share: 0.5, stage: 'even' as Stage, danger: false };
  /** 부관 고르기 UI(스파이크 r-multi: 카드·필드·바퀴 + 가장자리 표시) — 시험이 읽는다 */
  readonly picker: DeputyPicker;
  /** 전장 분대 칩(Round 17 — 분대 한가운데 머리 위 표, Q 정지 중에만) — 시험이 읽는다 */
  readonly squadField: SquadField;
  constructor(parent: HTMLElement, w: World, act: HudActions) {
    const root = this.root = h('div', 'hud', parent);
    const field = h('div', 'field', root);          // 기본 필드 전투 UI — 전법 모드에선 화면 밖으로 밀려 나간다(CSS)
    const top = h('div', 'hud-top', field);
    const left = h('div', 'hud-left', top);
    for (const label of ['지휘관', '부관']) {
      const row = h('div', 'unit-bar', left); const l = h('span', 'unit-name', row, label);
      const hp = h('div', 'bar hp', row); const hpf = h('i', '', hp); const po = h('div', 'bar po', row); const pof = h('i', '', po);
      const shb = h('div', 'bar sh', row); const shf = h('i', '', shb); shb.style.display = 'none'; shb.title = '보호막(베리어) — 체력과 별도';   // Round 10 A-4: 보호막 보조 막대(최대 체력 기준, 체력 막대는 그대로)
      this.bars.push({ hp: hpf, po: pof, label: l, sh: shf, shb });
    }
    const center = h('div', 'hud-center', top);
    this.time = h('div', 'hud-time', center, '60');
    const counts = h('div', 'hud-counts', center); this.ally = h('span', 'ally', counts, '아군 0'); h('span', 'vs', counts, ' : '); this.enemy = h('span', 'enemy', counts, '적 0');
    this.goal = h('div', 'hud-goal', left, goalText(w));
    const sb = this.sBox = h('div', 'strength', center); sb.title = '상대적 군세(Round 21 D 연구판): 초기 보유 전력 대비 보존율 — 아군(파랑) : 적(빨강). 게이지는 두 보존율의 몫. 능력치엔 아무 영향 없음';   // 군세 게이지(제제 확정: 쌍방향 · 아군 위기는 테두리 붉은 점멸만)
    const sbar = h('div', 'strength-bar', sb); this.sAlly = h('i', 'ally', sbar); this.sEnemy = h('i', 'enemy', sbar); for (const p of [0.25, 0.5, 0.75]) { const m = h('b', 'mark', sbar); m.style.left = `${p * 100}%`; }
    const srow = h('div', 'strength-row', sb); this.sStage = h('span', 'strength-stage', srow, '경합'); this.sNums = h('span', 'strength-nums', srow, ''); this.sNote = h('small', 'strength-note', sb, ''); this.sEvent = h('div', 'strength-event', sb, '');   // 임무 목표(Round 27 H): 무엇을 격파해야 이기나 — 왼쪽 패널 아래(가운데 두면 전선 칩과 겹침)
    const right = h('div', 'hud-right', top);
    const tb = h('button', 'btn small dev', right, '⚙ 튜닝'); tb.onclick = () => act.toggleTune();
    const db = h('button', 'btn small dev', right, '📊'); db.title = '성능·디버그(` 키)'; db.onclick = () => act.toggleDebug();
    const mb = h('button', 'btn small', right, '🔊'); mb.title = '소리 켜기/끄기(M 키)'; mb.onclick = () => { mb.textContent = act.toggleMute() ? '🔇' : '🔊'; };
    const rb = h('button', 'btn small dev', right, '↻'); rb.title = '다시 시작(같은 시드)'; rb.onclick = () => act.restart();
    // 아래: Order 게이지 + 부관 기술 · 전법 슬롯 · Q
    const bottom = h('div', 'hud-bottom', field);
    const orderBox = h('div', 'order-box', bottom);
    h('div', 'order-label', orderBox, '명령권 Order');
    const ob = h('div', 'bar order', orderBox); this.orderFill = h('i', '', ob); this.orderNum = h('span', 'order-num', ob, '0'); this.orderBox = orderBox;
    const depRow = h('div', 'dep-row', orderBox);
    const db1 = h('button', 'btn dep', depRow); h('b', '', db1, '부관 명령'); h('small', '', db1, 'E · 파견·복귀'); db1.onclick = () => act.deputyMode(); this.depCmdBtn = db1;   // E = 일반 명령(Order 없음, Round 15)
    const db2 = h('button', 'btn dep', depRow); h('b', '', db2, '궁극기'); this.depHint = h('small', '', db2, 'R'); db2.onclick = () => act.ultMode(); this.depBtn = db2;   // R = 필살기 모드(Round 15)
    const slotRow = h('div', 'slot-row', bottom);
    w.slots.forEach((s, i) => {
      const def = w.rules.tactics.defs.find(d => d.id === s.id)!;
      const b = h('button', 'btn slot', slotRow); h('kbd', '', b, String(i + 1)); const nm = h('b', '', b, def.name); const cd = h('div', 'cd', b);
      b.onclick = () => act.slot(i); this.slots.push({ el: b, cd, name: nm });
    });
    this.qBtn = h('button', 'btn q', bottom); h('b', '', this.qBtn, 'Q'); h('small', '', this.qBtn, '병사'); this.qBtn.onclick = () => act.tactic();
    // 모바일용: 방어(누르는 동안)·회피
    const mob = h('div', 'mobile-only act-row', field);
    const g = h('button', 'btn act', mob, '방어'); g.onpointerdown = () => act.guard(true); g.onpointerup = g.onpointerleave = () => act.guard(false);
    const d = h('button', 'btn act', mob, '회피'); d.onclick = () => act.dodge();
    const fb = this.focusBtn = h('button', 'btn focus', field); h('b', '', fb, '강타'); h('small', '', fb, 'F'); fb.onclick = () => act.focus();   // 집중 공격(연구판): 할 수 있을 때만 보임(폰도 이 버튼) — Round 15: F
    this.tactic = new TacticPanel(root, w, { move: () => act.move(), slot: i => act.slot(i), deputy: i => act.deputy(i), ret: () => act.ret(), cancel: () => act.cancel(), squad: (si, add) => act.squad(si, add), squadReset: () => act.squadReset(), lead: st => act.lead(st) });
    this.squadField = new SquadField(parent, { squad: (si, add) => act.squad(si, add), squadReset: () => act.squadReset() });   // 전장 칩은 #ui 바로 아래(화면 px)
    this.picker = new DeputyPicker(parent, this.tactic.root, d => act.pickDeputy(d), d => act.ultDeputy(d));   // 좌표를 쓰는 조각(가장자리·필드 표·바퀴)은 #ui 바로 아래(화면 px 그대로), 카드 줄은 명령 UI 안
  }

  /** 군세 게이지(Round 21 D): 몫 = 아군 보존율 / (아군 + 적) · 단계 글자 · 두 기준 숫자(표시 기준 굵게, 다른 기준은 작은 글자) · 열세·위기 = 테두리 붉은 점멸(그 밖의 큰 배너·음성 없음 — 제제 확정). 시뮬은 안 바뀐다. */
  private updateStrength(w: World): void {
    const S = w.rules.strength; toggle(this.sBox, 'hidden', !S?.enabled); if (!S?.enabled) return;
    const v = strengthView(w), pct = (k: number) => `${Math.round(k * 100)}%`;
    setStyle(this.sAlly, 'width', `${(v.share * 100).toFixed(1)}%`); setStyle(this.sEnemy, 'width', `${((1 - v.share) * 100).toFixed(1)}%`);
    const danger = v.stage === 'behind' || v.stage === 'crisis';
    toggle(this.sBox, 'danger', danger); for (const k of ['dominate', 'lead', 'even', 'behind', 'crisis'] as const) toggle(this.sBox, k, v.stage === k);
    setText(this.sStage, STAGE_TEXT[v.stage]); setText(this.sNums, `아군 ${pct(v.ally.keep)} : 적 ${pct(v.enemy.keep)}`);
    const other = v.model === 'weighted' ? v.count : v.weighted; setText(this.sNote, `${v.model === 'weighted' ? '기사 가중' : '머릿수'} 기준 · ${v.model === 'weighted' ? '머릿수' : '기사 가중'}로는 ${pct(other[0].keep)} : ${pct(other[1].keep)}`);
    this.strengthState = { share: v.share, stage: v.stage, danger };
    if (this.lastStage !== null && this.lastStage !== v.stage) this.strengthEvent(`전황 ${STAGE_TEXT[this.lastStage]} → ${STAGE_TEXT[v.stage]}`);   // 전황 변화(알림만 — 버프·디버프 없음)
    this.lastStage = v.stage;
    if (this.sEventUntil && performance.now() > this.sEventUntil) { setText(this.sEvent, ''); this.sEventUntil = 0; }
  }
  /** 게이지 아래 주요 사건 한 줄(기사 격파 · 분대 전멸 · 우회 저지 · 전황 변화) — 2.5초. */
  strengthEvent(text: string): void { setText(this.sEvent, text); this.sEventUntil = performance.now() + 2500; }
  resetStrength(): void { this.lastStage = null; setText(this.sEvent, ''); this.sEventUntil = 0; }

  /** 부관 상태 한 마디(옛 호출용). */
  deputyState(w: World): string { return deputyStateText(w); }

  /** ctx = 부관 고르기 UI 에 필요한 화면 좌표 묶음(게임 층이 넘김). 없으면(옛 호출) 고르기 UI 는 갱신하지 않는다. */
  update(w: World, sel: AimSel, ctx?: PickCtx): void {
    const remain = Math.max(0, ticksToSec(w.ticks.battle - w.tick));
    setText(this.time, remain.toFixed(0));
    let a = 0, e = 0; for (const u of w.units) if (u.state !== 'dead') { if (u.team === 0) a++; else e++; }
    setText(this.ally, `아군 ${a}`); setText(this.enemy, `적 ${e}`); setText(this.goal, goalText(w));
    this.updateStrength(w);
    const R = w.rules;
    setStyle(this.orderFill, 'width', `${(w.order / R.order.max * 100).toFixed(1)}%`); setText(this.orderNum, String(Math.floor(w.order)));
    [w.units[w.commanderId], w.units[w.deputyId]].forEach((u, i) => {
      const ut = R.unitTypes[u.type], b = this.bars[i];
      setStyle(b.hp, 'width', `${Math.max(0, u.hp / ut.hp * 100).toFixed(1)}%`); setStyle(b.po, 'width', `${(u.posture / ut.posture * 100).toFixed(1)}%`);
      setStyle(b.shb, 'display', u.shield > 0 ? 'block' : 'none'); if (u.shield > 0) setStyle(b.sh, 'width', `${Math.min(100, u.shield / ut.hp * 100).toFixed(1)}%`);
      toggle(b.label, 'groggy', u.groggy > 0); toggle(b.label, 'dead', u.state === 'dead');
    });
    const aiming = w.tactic.phase === 'aiming';
    w.slots.forEach((s, i) => {
      const def = R.tactics.defs.find(d => d.id === s.id)!, total = Math.max(1, s.cdTotal ?? secToTicks(def.cooldownSec, 1));   // Round 21 A: 분대 수 배율이 적용된 실제 전체 길이 기준(없으면 기본 쿨타임)
      setStyle(this.slots[i].cd, 'height', `${(Math.min(1, s.cd / total) * 100).toFixed(1)}%`);
      toggle(this.slots[i].el, 'ready', s.cd === 0); toggle(this.slots[i].el, 'sel', sel.kind === 'slot' && sel.index === i); toggle(this.slots[i].el, 'live', aiming);
    });
    const anyDep = w.deputyIds.some((id, d) => { const i = ultOf(w, d); return i >= 0 && w.units[id].state !== 'dead' && !w.deputyCasts[d] && w.order >= R.deputy.skills[i].cost; });   // 누구든 «자기» 필살기를 쓸 수 있나(필살기 없는 부관은 안 셈 — Round 26)
    toggle(this.depBtn, 'ready', anyDep); setText(this.depHint, anyDep ? 'R · 쓸 수 있음' : 'R');
    toggle(this.depCmdBtn, 'ready', w.deputyIds.some(id => w.units[id].state !== 'dead'));   // E 일반 명령은 살아 있는 부관만 있으면 됨(Order 없음)
    toggle(this.qBtn, 'on', w.tactic.phase !== 'none');
    toggle(this.focusBtn, 'on', !!ctx?.focus);
    toggle(this.root, 'mode-tactic', w.tactic.phase !== 'none');   // 명령 모드(전법·부관): 필드 UI 나가고 명령 UI 들어옴(CSS 전환)
    if (this.root.parentElement) toggle(this.root.parentElement, 'mode-tactic', w.tactic.phase !== 'none');   // 머리 막대·피해 숫자 층도 흐리게
    if (w.tactic.phase !== 'none') this.tactic.update(w, sel, ctx?.depSel ?? 0, ctx?.mode ?? 'cards', !!ctx?.ult, ctx?.squads);
    if (ctx) this.squadField.update(w, w.tactic.phase === 'aiming' && w.tactic.mode === 'tactic' ? ctx.squads : undefined);
    if (ctx) this.picker.update(w, ctx, w.tactic.phase === 'aiming' && w.tactic.mode === 'deputy');
  }
}

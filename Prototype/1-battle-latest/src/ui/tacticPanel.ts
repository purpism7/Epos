// 명령 모드 전용 UI(제제 피드백, 2026-10-11) — Q(전법 모드)·R(부관 명령 모드)로 시뮬이 멈추면 들어오는 화면:
// 전법 모드 = 금색 «전법» + 전법 카드(1·2·3 키) · 부관 명령 모드(E) = 보라 «부관 명령»(파견·복귀) · 필살기 모드(R, Round 15) = «부관 필살기» + 고른 부관의 필살기 카드(클릭·탭 — 1·2·3 은 부관 고르기, 제제 2026-10-12 오후).
// 위: «전법» 제목 + 안내 · 아래: 전법 카드(1·2·3)와 부관 기술 카드(R) · 오른쪽 위: 취소 · 가장자리 어둡게(비네트).
// 고른 카드는 금빛 테두리·떠오름·«선택» 표시, 나머지는 흐리게. 들어오고 나가는 연출은 CSS(실제 시간, UI 시계).
import type { World } from '../sim/types.ts';
import { h, setStyle, setText, toggle } from './dom.ts';
import { secToTicks, ticksToSec } from '../sim/time.ts';
import { ultOf, type RSelectMode } from './deputyPicker.ts';
import { SquadRow, type SquadCtx } from './squadChips.ts';
import { squadCost, squadRule } from '../sim/squads.ts';   // 읽기만(Round 21 A: 적용 분대 수에 따른 실제 쿨타임 표시 — 시뮬과 같은 계산)

export type AimSel = { kind: 'none' } | { kind: 'move' } | { kind: 'slot'; index: number } | { kind: 'deputy'; index: number; d: number } | { kind: 'lead'; stance: number };
export type TacticActions = { move(): void; slot(i: number): void; deputy(i: number): void; ret(): void; cancel(): void; squad(si: number, add: boolean): void; squadReset(): void; lead(stance: number): void };

/** 부관 상태 한 마디(칩·화면 밖 표시·임무 글자가 같은 글을 쓴다). */
export function deputyStateText(w: World): string {
  const d = w.units[w.deputyId], D = w.rules.deputy.dispatch; if (!D) return '';
  const full = secToTicks(D.leadSec, 1);
  return d.state === 'dead' ? '쓰러짐' : w.deputyCasts[0] ? '스매싱' : d.cmd === 0 ? '동행' : d.cmd === 1 ? ((d.x - d.cmdX) ** 2 + (d.z - d.cmdZ) ** 2 > 0.36 ? '이동 중' : '대기') : d.cmd === 2 ? '공격 중' : d.cmd === 4 ? (d.stance === 1 ? '위임·방어' : '위임·공격') : d.lead >= 0 ? '통솔 중' : d.leadT > 0 ? `통솔 준비 ${Math.round(d.leadT / full * 100)}%` : '호위하러 가는 중';
}

type Card = { el: HTMLElement; cd: HTMLElement; state: HTMLElement; meta?: HTMLElement };

export class TacticPanel {
  readonly root: HTMLElement;
  private cards: Card[] = []; private deps: Card[] = []; private depNames: HTMLElement[] = []; private moveCard: Card | null = null; private retCard: HTMLElement | null = null;
  private leadCards: HTMLElement[] = [];   // 위임 카드(Round 17 C): [0] 공격 · [1] 방어
  private hint: HTMLElement; private title: HTMLElement; private orderFill: HTMLElement; private orderNum: HTMLElement; private cardRow: HTMLElement; private depRow: HTMLElement;
  /** 분대 칩 줄(Round 17) — 시험이 읽는다 */
  readonly squadRow: SquadRow;
  constructor(parent: HTMLElement, w: World, act: TacticActions) {
    const root = this.root = h('div', 'tactic-ui', parent);
    h('div', 'tactic-vignette', root);
    const head = h('div', 'tactic-head', root);
    this.title = h('div', 'tactic-title', head, '전법');
    this.hint = h('div', 'tactic-hint', head, '');
    const cancel = h('button', 'btn tactic-cancel', root); h('b', '', cancel, '취소'); h('small', '', cancel, 'Esc · 오른쪽 클릭'); cancel.onclick = () => act.cancel();
    this.squadRow = new SquadRow(root, { squad: (si, add) => act.squad(si, add), squadReset: () => act.squadReset() });   // 분대 칩 줄(Round 17): 카드 줄 위
    const row = this.cardRow = h('div', 'tactic-cards for-tactic', root);
    const mv = w.rules.orders?.move;
    if (mv) {   // 기본 명령 «이동»(제제 지휘 경험 개편 1단계) — Q 를 누르면 먼저 골라져 있다: 땅만 찍으면 «너희는 저기로 가»
      const c = h('button', 'tcard move', row); c.dataset.kind = 'move'; c.style.setProperty('--i', '0');
      h('kbd', '', c, '기본'); h('b', 'tcard-name', c, '이동'); h('p', 'tcard-desc', c, '지휘 반경 안 병사를 찍은 곳으로 보낸다 — 도착하면 그 줄에서 싸운다');
      const meta = h('small', 'tcard-meta', c, `반경 ${mv.radius} · 무료`);
      const cd = h('div', 'tcard-cd', c); const st = h('div', 'tcard-state', c, '');
      c.onclick = () => act.move(); this.moveCard = { el: c, cd, state: st, meta };
    }
    w.slots.forEach((s, i) => {
      const def = w.rules.tactics.defs.find(d => d.id === s.id)!;
      const c = h('button', 'tcard', row); c.dataset.kind = 'slot'; c.dataset.index = String(i);
      c.style.setProperty('--i', String(i + 1));
      h('kbd', '', c, String(i + 1)); h('b', 'tcard-name', c, def.name);
      h('p', 'tcard-desc', c, def.desc ?? '');
      const meta = h('small', 'tcard-meta', c, `반경 ${def.radius} · 쿨타임 ${def.cooldownSec}초`);
      const cd = h('div', 'tcard-cd', c); const st = h('div', 'tcard-state', c, '');
      c.onclick = () => act.slot(i); this.cards.push({ el: c, cd, state: st, meta });
    });
    const depRowEl = this.depRow = h('div', 'tactic-cards for-deputy', root);
    const depBox = h('div', 'tactic-deputy', depRowEl);
    const ob = h('div', 'bar order', depBox); this.orderFill = h('i', '', ob); this.orderNum = h('span', 'order-num', ob, '0');
    if (w.rules.deputy.dispatch) {   // 2단계: 복귀 카드 — 찍은 대상이 명령(땅 이동·적 공격·아군 호위). 부관 상태·고르기는 DeputyPicker(스파이크 r-multi — 옛 «부관 1 · 동행» 칩을 대신함)
      const rc = this.retCard = h('button', 'tcard dep ret', depBox); rc.dataset.kind = 'return'; rc.style.setProperty('--i', '0');
      h('b', 'tcard-name', rc, '복귀'); h('p', 'tcard-desc', rc, '지휘관 곁으로 돌아와 다시 동행'); h('small', 'tcard-meta', rc, '무료');
      rc.onclick = () => act.ret();
      if (w.rules.deputy.lead?.enabled) [['공격', 'Z', '이 전선을 밀어붙여라 — 분대와 함께 적에게 접근·전진'], ['방어', 'X', '이 전선을 지켜라 — 기준점을 지키고 무리한 추격 없음']].forEach(([nm, kb, desc], st) => {   // 위임 카드(Round 17 C): 고르고 아군 병사를 찍으면 그 분대 통솔권을 고른 부관에게(복귀 전까지)
        const lc = h('button', 'tcard dep lead', depBox); lc.dataset.kind = 'lead'; lc.dataset.stance = String(st); lc.style.setProperty('--i', String(st + 1));
        h('kbd', '', lc, kb); h('b', 'tcard-name', lc, `위임 · ${nm}`); h('p', 'tcard-desc', lc, desc); h('small', 'tcard-meta', lc, '아군 병사 클릭 = 그 분대 · 무료');
        lc.onclick = () => act.lead(st); this.leadCards.push(lc);
      });
    }
    w.rules.deputy.skills.forEach((s, i) => {
      const c = h('button', 'tcard dep', depBox); c.dataset.kind = 'deputy'; c.dataset.index = String(i);
      c.style.setProperty('--i', String(i + 1));
      h('kbd', '', c, 'R'); const name = h('b', 'tcard-name', c, `부관 1 · ${s.name}`); h('p', 'tcard-desc', c, s.desc ?? ''); const meta = h('small', 'tcard-meta', c, `Order ${s.cost}`);
      const cd = h('div', 'tcard-cd', c); const st = h('div', 'tcard-state', c, '');
      c.onclick = () => act.deputy(i); this.deps.push({ el: c, cd, state: st, meta }); this.depNames.push(name);
    });
  }

  /** depSel·mode = 고른 부관 번호와 고르기 방식(스파이크 r-multi) — 복귀 카드와 안내 글에 쓴다. */
  update(w: World, sel: AimSel, depSel = 0, mode: RSelectMode = 'cards', ult = false, squads?: SquadCtx): void {
    const R = w.rules;
    const dep = w.tactic.mode === 'deputy';
    toggle(this.root, 'is-deputy', dep); toggle(this.root, 'is-ult', dep && ult); setText(this.title, dep ? (ult ? '부관 궁극기' : '부관 명령') : '병사 명령');   // Round 15: E = 일반 명령 · R = 필살기
    toggle(this.cardRow, 'has-sel', sel.kind === 'slot' || sel.kind === 'move');
    this.squadRow.update(w, !dep ? squads : undefined);
    let moveN = 0;
    const sq = !dep ? squads : undefined, sqSoldiers = sq?.pick ? sq.pick.picked.reduce((n, si) => n + (sq.views.find(v => v.id === si)?.alive ?? 0), 0) : -1;   // 분대 규칙: 명령받을 병사 수 = 적용 분대들의 생존 병사 합(세션 moveCandidates 와 같은 계산)
    if (this.moveCard && R.orders) {   // 반경 안 병사 수(읽기만) — 0 명이면 카드가 흐리고 찍어도 무효
      const M = R.orders.move, c = w.units[w.commanderId];
      if (sqSoldiers >= 0) moveN = sqSoldiers; else for (const u of w.units) if (u.team === 0 && u.role === 'soldier' && u.state !== 'dead' && (u.x - c.x) * (u.x - c.x) + (u.z - c.z) * (u.z - c.z) <= M.radius * M.radius) moveN++;
      const on = sel.kind === 'move'; toggle(this.moveCard.el, 'ready', moveN > 0); toggle(this.moveCard.el, 'sel', on);
      const nSq = sq?.pick?.picked.length ?? 0, nSkip = sq?.pick?.skipped.length ?? 0;
      setText(this.moveCard.state, moveN === 0 ? (sq ? (nSkip > 0 ? '선택 분대가 반경 밖' : '반경 안 분대 없음') : '반경 안 병사 없음') : on ? (sq ? `▲ ${nSq}개 분대${nSkip ? ` · ${nSkip}개 밖` : ''}` : '▲ 선택') : (sq ? `${nSq}개 분대${nSkip ? ` · ${nSkip}개 밖` : ''}` : ''));
      if (this.moveCard.meta) setText(this.moveCard.meta, sq ? `분대 지휘 반경 ${sq.radius} · 무료` : `반경 ${M.radius} · 무료`);   // 튜닝으로 바뀐 값도 보이게 · 분대 규칙이면 분대 반경
    } toggle(this.depRow, 'has-sel', sel.kind === 'deputy' || sel.kind === 'lead');
    w.slots.forEach((s, i) => {
      const def = R.tactics.defs.find(d => d.id === s.id)!, c = this.cards[i];
      setStyle(c.cd, 'height', `${(Math.min(1, s.cd / Math.max(1, s.cdTotal ?? secToTicks(def.cooldownSec, 1))) * 100).toFixed(1)}%`);   // Round 21 A: 분대 수 배율이 적용된 전체 길이 기준
      const isSel = sel.kind === 'slot' && sel.index === i;
      const SQ = squadRule(w), nSq = sq?.pick?.picked.length ?? 0, nSkip = sq?.pick?.skipped.length ?? 0, cdSec = SQ && sq ? def.cooldownSec * squadCost(SQ, nSq).cdMul : def.cooldownSec;   // 실제 적용 분대 수 기준 쿨타임(제제 결정 2026-10-26: 1개 8초 · 2개 12초 · 3개 16초 …)
      if (c.meta) setText(c.meta, SQ ? `쿨타임 ${def.cooldownSec}초 × 분대 수(${SQ.cost.mode === 'cooldown' ? `+${SQ.cost.perSquadCdMul * 100}%/분대` : SQ.cost.mode === 'order' ? `Order ${SQ.cost.orderPerSquad}/분대` : '배율 없음'})` : `반경 ${def.radius} · 쿨타임 ${def.cooldownSec}초`);
      toggle(c.el, 'ready', s.cd === 0); toggle(c.el, 'sel', isSel);
      setText(c.state, isSel ? (sq ? (nSq > 0 ? `▲ ${nSq}개 분대 · 쿨타임 ${+cdSec.toFixed(1)}초${nSkip ? ` · ${nSkip}개 밖` : ''}` : `▲ 받을 분대 없음${nSkip ? ` · ${nSkip}개 밖` : ''}`) : '▲ 선택') : s.cd > 0 ? `${ticksToSec(s.cd).toFixed(1)}초` : (sq && nSq > 0 ? `${nSq}개 분대 · ${+cdSec.toFixed(1)}초` : ''));
    });
    if (this.retCard) { const d = w.units[w.deputyIds[depSel]]; toggle(this.retCard, 'ready', !!d && d.state !== 'dead' && d.cmd !== 0); }   // 복귀 카드 = 고른 부관에게(이미 동행 중이면 흐리게)
    this.leadCards.forEach((lc, st) => { const d = w.units[w.deputyIds[depSel]]; toggle(lc, 'ready', !!d && d.state !== 'dead' && !ult); toggle(lc, 'sel', sel.kind === 'lead' && sel.stance === st); });   // 위임 카드 = 고른 부관이 살아 있으면(필살기 모드에선 흐리게)
    const n = w.deputyIds.length, pickHint = n > 1 ? `부관 ${depSel + 1} 선택(${mode === 'cards' ? `카드 · 1~${n} 키 · Tab` : mode === 'field' ? '전장의 번호표 · 가장자리 표시' : '바퀴 조각'}로 바꿈) · ` : '';   // 스파이크 r-multi · 제제 2026-10-12 오후: 숫자 = 부관 고르기
    setStyle(this.orderFill, 'width', `${(w.order / R.order.max * 100).toFixed(1)}%`); setText(this.orderNum, `Order ${Math.floor(w.order)}`);
    R.deputy.skills.forEach((s, i) => {
      const du = w.units[w.deputyIds[depSel]], alive = !!du && du.state !== 'dead', mine = ultOf(w, depSel) === i;   // 카드는 고른 부관의 필살기(부관 한 명 = 슬롯 하나) — 쓰러졌으면 못 씀(제제 답 6) · 그 부관 것이 아니면(소서리스: 힐 미구현) «필살기 없음»
      const c = this.deps[i], ok = alive && mine && w.order >= s.cost && !w.deputyCasts[depSel], isSel = sel.kind === 'deputy' && sel.index === i;
      const owner = w.deputyIds.findIndex((_, d) => ultOf(w, d) === i);   // 이 기술을 가진 부관(Round 6: 카드는 기술마다 하나 — 검·방패 = 스매싱 · 소서리스 = 치유)
      toggle(c.el, 'ready', ok); toggle(c.el, 'sel', isSel); if (c.meta) setText(c.meta, `Order ${s.cost}`); setText(this.depNames[i], owner >= 0 ? `부관 ${owner + 1} · ${s.name}` : `${s.name}(가진 부관 없음)`);
      setText(c.state, isSel ? '▲ 선택' : owner < 0 ? '가진 부관 없음' : !mine ? `${owner + 1}번 부관을 고르면` : !alive ? '쓰러짐' : ok ? '' : `Order ${Math.floor(w.order)}/${s.cost}`);   // Round 6: 카드는 기술마다 하나, 고른 부관 것만 켜짐(검·방패 = 스매싱 · 소서리스 = 치유)
    });
    setText(this.hint, sel.kind === 'none' ? (dep ? (R.deputy.dispatch ? pickHint + '부관 파견(Order 없음) — 땅: 이동·대기 · 적: 공격 · 아군 병사: 그 부대 호위 · 복귀 · R = 궁극기 모드' : '전장이 멈췄습니다 — 부관 기술 카드를 누르세요 · Q 는 병사 명령으로') : '전장이 멈췄습니다 — 이동 또는 1·2·3 전법을 고르세요 · E 부관 명령 · R 궁극기으로')
      : sel.kind === 'move' ? (sq ? (moveN > 0 ? `땅 = ${sq.sel ? '선택' : '반경 안'} 분대 전체 이동 · 병사 클릭 = 그 분대만 · Shift+클릭 = 추가·제외 · 자동 = 초기화 · 1·2·3 전법` : (sq.sel ? '선택한 분대가 모두 반경 밖 — 다가가거나 다른 분대를 고르세요(선택은 유지)' : '지휘 반경 안에 분대가 없습니다 — 분대 쪽으로 다가가거나 병사를 클릭해 고르세요')) : (moveN > 0 ? '병사 이동 — 땅을 찍으면 반경 안 병사가 그곳으로 · 1·2·3 전법 · E 부관 명령 · R 궁극기' : '지휘 반경 안에 병사가 없습니다 — 병사 쪽으로 다가가거나 1·2·3 전법 · E 부관 명령 · R 궁극기')) : sel.kind === 'lead' ? `${pickHint}위임 · ${sel.stance === 1 ? '방어' : '공격'} — 아군 병사를 클릭하면 그 분대를 부관 ${depSel + 1}에게 맡긴다(복귀 명령 전까지 유지 · 위임 중에도 R 궁극기 가능) · 같은 카드 다시 = 해제` : (dep && ult ? `${pickHint}궁극기 조준 — 땅을 눌러(클릭·탭) 확정 · 1·2·3 으로 부관 바꾸기 · E 는 일반 명령으로` : '땅을 눌러(클릭·탭) 확정 · 다른 카드로 바꾸기'));
  }
}

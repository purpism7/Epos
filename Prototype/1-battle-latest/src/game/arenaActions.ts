// 아레나 «행동 보기»(v0 화면 4단계 2026-11-03 — 경험 대장 2-8 Human Gate 1회차 HG-2: 제제 «기사 하나의 행동들이 뭐가 있고, 왜 그 행동을 하는지 인지가 안된다 …
// 필살기를 왜 그렇게 하는지 모르겠다» → «기사를 누르면 할 수 있는 행동 목록 + 지금 고른 이유 + 필살기를 쓰는 조건이 뜨는 창», 제제 «넣도록 하죠»).
// 참고 모양 = 유니콘 오버로드 «작전» 화면(행동 + 조건 목록) — v0 는 보기만(설정은 2단계). 대장 R-1 «우리 기사의 행동이 목적(이유)이 읽혀야»의 밑바닥.
// 순수 모듈(DOM·three 없음 — Node 시험 tests/arenaActions.test.ts): 규칙(rules.arena · dispositions · unitTypes · enemyUlt · deputy.skills)과 세계를 «읽기만» 하고(★9)
//   «이 기사가 고를 수 있는 행동 전부 + 각 행동을 고르는 조건(언제) + 지금 고른 행동 + 필살기 상태·조건·기다리는 것»을 글·그림 이름으로 만든다.
// 행동 줄 = 시뮬이 실제로 고르는 의도(src/sim/arena.ts REASONS 12 + 의도 MODE 4 — systems/disposition.ts decide·pickTarget·reasonVs 가 내는 것)와
//   원거리 후방 유지의 거리 유지(kite — combat.kite 재사용, 의도 이벤트는 아님). 어떤 줄이 이 성향에 있나 = 축 가중치(기본 × 성향 배수 + 가산 + 팀 전술 가산)가 0 보다 큰 축의 이유 +
//   성향 움직임(hold·rear·guard)의 의도 + 반격(counter 스위치 · 구역 게이트가 있는 갈래) + 물러섬(성향 문턱 · baseHp 스위치 · 전술 가산 — 후퇴 거부는 «이 성향은 안 함»).
// «언제» 문구·줄 이름 = src/data/arenaText.json actions(★7 — 수치는 {자리표시}에 규칙 값을 끼운다, 코드에 박지 않는다).
// 축 가중치 계산(dispWeights)은 시뮬 weightsOf 와 같은 식이어야 한다 — Node 시험이 실제 세계에서 둘을 맞춰 본다(어긋나면 빨간불).
import type { ArenaAxis, ArenaRule, ArenaTacticDef, DispositionDef, MissionDef, Rules } from '../sim/rules.ts';
import type { Unit, World } from '../sim/types.ts';
import { attackRange, dispositionName, isRanged, teamTacticOf } from '../sim/arena.ts';
import { dashEnd, dashTargets } from '../sim/systems/dash.ts';
import { ticksToSec } from '../sim/time.ts';
import { knightName, knightNote, ultView, type UltKind } from './arenaStats.ts';
import { intentIcon, intentWord, unitIntent } from './arenaReadModel.ts';
import { fillText, type ArenaText } from './arenaText.ts';

const AXES: readonly ArenaAxis[] = ['dist', 'hpLack', 'keep', 'cluster', 'depth', 'allyThreat', 'strength', 'fleeing', 'ranged', 'affinity'];
/** 축 → 행동 줄 열쇠(= 의도 이유 코드, src/sim/systems/disposition.ts AXIS_REASON 과 같은 짝 — dist·keep 은 «간다»). */
const AXIS_ACTION: Record<ArenaAxis, string> = { dist: 'nearest', hpLack: 'weakest', keep: 'nearest', cluster: 'cluster', depth: 'backline', allyThreat: 'protect', strength: 'duel', fleeing: 'fleeing', ranged: 'ranged', affinity: 'affinity' };
/** 줄 차례(위에서 아래로): 표적 고르는 이유 → 자리 의도 → 반격 → 물러섬. 필살기는 따로(ult 칸). */
const ORDER: readonly string[] = ['nearest', 'weakest', 'duel', 'backline', 'cluster', 'protect', 'fleeing', 'ranged', 'affinity', 'counter', 'hold', 'rear', 'kite', 'guard', 'retreat'];

export type ActionRow = { key: string; icon: string; label: string; when: string; allowed: boolean; now: boolean };
export type ActionsUlt = { label: string; kind: UltKind; state: string; cond: string; common: string; note: string; waiting: string; now: boolean };
export type ActionsModel = {
  id: number; name: string; team: 0 | 1; tag: string; color: string; dispIcon: string; dispLabel: string; desc: string;
  /** 능력치 글(볼 판 — 없으면 빈 글 · 2026-12-07) */
  stats?: string;
  rows: ActionRow[];
  /** 지금 고른 행동(줄 열쇠 — intent 이벤트의 mode·reason 과 같은 것) · 그림 · «지금 → 표적 · 이유» 한 줄 */
  nowKey: string; nowIcon: string; nowLine: string;
  ult: ActionsUlt;
  title: string; nowLabel: string; notThis: string;
};

/** 숫자 → 글(소수 둘째 자리까지, 끝 0 떼기). */
const num = (v: number): string => String(Number(v.toFixed(2)));
/** 비율(0~1) → 백분율 정수 글. */
const pct = (v: number): string => String(Math.round(v * 100));

/** 의도(mode·reason) → 행동 줄 열쇠: engage 가 아니면 의도 이름(hold·guard·rear·retreat), engage 면 이유 코드. intent 이벤트와 같은 재료. */
export function actionKey(mode: string, reason: string): string { return mode !== 'engage' ? mode : reason; }

/** 축 가중치 = 기본 × 성향 배수 + 성향 가산 + 팀 전술 가산(0 아래는 0) — 시뮬 weightsOf 와 같은 식(세계 없이 규칙만으로). */
export function dispWeights(A: ArenaRule, D: DispositionDef | null, T: ArenaTacticDef | null, M: MissionDef | null = null): Record<ArenaAxis, number> {
  const out = {} as Record<ArenaAxis, number>, aff = A.affinity?.enabled ? A.affinity.w : 0;
  for (const k of AXES) { const v = ((A.axes.base[k] ?? 0) + (k === 'affinity' ? aff : 0)) * (D?.wMul?.[k] ?? 1) + (D?.wAdd?.[k] ?? 0) + (M?.wAdd?.[k] ?? 0) + (T?.w?.[k] ?? 0); out[k] = v > 0 ? v : 0; }
  return out;
}

/** 방어형처럼 «물러섬 문턱 가산»이 있는 팀 전술 하나(whenTactic 문구의 수치 — 없으면 null). */
function retreatTactic(A: ArenaRule): ArenaTacticDef | null {
  for (const d of Object.values(A.tactics?.defs ?? {})) if ((d.retreatHpAdd ?? 0) > 0) return d;
  return null;
}

/** 이 성향·종류의 기사가 고를 수 있는 행동 줄 전부(차례 고정 · now 는 모두 false — actionsModel 이 켠다). T = 지금 팀 전술(없으면 null = 유연형과 같음). */
export function actionRows(rules: Rules, dispKey: string, type: string, T: ArenaTacticDef | null, text: ArenaText): ActionRow[] {
  const A = rules.arena!, D = rules.dispositions?.[dispKey] ?? null, ut = rules.unitTypes[type], R = text.actions.rows, I = text.intent.icon;
  const ranged = isRanged(ut), wt = dispWeights(A, D, T), move = D?.move ?? 'chase';
  const icon = (key: string) => I.byReason[key] ?? I.byMode[key] ?? 'go';
  const out: ActionRow[] = [];
  const push = (key: string, when: string, allowed = true, iconName = icon(key)) => { out.push({ key, icon: iconName, label: R[key]?.label ?? key, when, allowed, now: false }); };
  // ① 표적 고르는 이유(축) — 가중치가 0 보다 큰 축만(거리·유지 = «간다»는 늘)
  push('nearest', R.nearest?.when ?? '');
  for (const ax of ['hpLack', 'strength', 'depth', 'cluster', 'allyThreat', 'fleeing', 'ranged', 'affinity'] as const) {
    const key = AXIS_ACTION[ax];
    if (key === 'protect') { if (wt[ax] > 0 || move === 'guard') push(key, move === 'guard' ? fillText(R.protect?.whenGuard ?? '', { r: num(D?.threatRadius ?? 0) }) : fillText(R.protect?.when ?? '', { w: num(wt[ax]) })); continue; }
    if (wt[ax] <= 0) continue;
    const vars: Record<string, string> = { w: num(wt[ax]) };
    if (key === 'duel') vars.keep = num(D?.wMul?.keep ?? 1);
    if (key === 'cluster') vars.r = num(A.axes.clusterRadius);
    if (key === 'ranged') vars.range = num(attackRange(ut));
    push(key, fillText(R[key]?.when ?? '', vars));
  }
  // ② 반격(구역 게이트가 있는 갈래 — 라인 고수 · 근접 후방 유지, counter 스위치 켬)
  if (A.counter?.enabled && (move === 'hold' || (move === 'rear' && !ranged))) push('counter', R.counter?.when ?? '');
  // ③ 자리 의도(성향 움직임)
  if (move === 'hold') push('hold', fillText(R.hold?.when ?? '', { r: num(D?.anchorRadius ?? 0) }));
  if (move === 'rear' && !ranged) push('rear', fillText(R.rear?.when ?? '', { r: num(D?.engageRadius ?? 0), d: num(D?.rearDist ?? 0) }));
  if (move === 'rear' && ranged && D?.kiteStartMul !== undefined && D.kiteStopMul !== undefined) push('kite', fillText(R.kite?.when ?? '', { start: pct(D.kiteStartMul), stop: pct(D.kiteStopMul) }), true, I.byMode.rear ?? 'rear');
  if (move === 'guard') push('guard', fillText((ranged ? R.guard?.whenRanged : R.guard?.when) ?? '', { r: num(D?.threatRadius ?? 0), d: num(D?.guardDist ?? 0) }));
  // ④ 물러섬: 후퇴 거부 = 안 함 · 성향 문턱(위험 회피) · baseHp 스위치 · 그 밖은 방어형 전술 가산만(기본은 안 함)
  const RT = A.retreat, base = RT.baseHp ?? 0, add = T?.retreatHpAdd ?? 0;
  if (D?.noRetreat) push('retreat', text.actions.notThis, false);
  else if (D?.retreatHp !== undefined) push('retreat', fillText(R.retreat?.whenHp ?? '', { hp: pct(D.retreatHp + add), dist: num(RT.triggerDist), sec: num(RT.sec), cd: num(RT.cooldownSec) }));
  else if (base > 0) push('retreat', fillText(R.retreat?.whenBase ?? '', { hp: pct(base + add), sec: num(RT.sec), cd: num(RT.cooldownSec) }));
  else { const tac = retreatTactic(A); push('retreat', fillText(R.retreat?.whenTactic ?? '', { hp: pct(tac?.retreatHpAdd ?? 0), sec: num(RT.sec) }), !!tac); }
  return out.sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
}

/** 필살기 조건(성향 ult 정책 — now/cluster/save, 값은 규칙에서) + 공통 조건 한 줄. 필살기 없는 종류(마법 기사)는 cond.none · common ''. */
export function ultCondition(rules: Rules, dispKey: string, type: string, text: ArenaText): { cond: string; common: string } {
  const U = text.actions.ult, D = rules.dispositions?.[dispKey], ut = rules.unitTypes[type], E = rules.enemyUlt;
  if (!ut.enemyUlt || !E?.enabled) return { cond: U.cond.none, common: '' };
  const pol = D?.ult ?? 'now';
  const cond = pol === 'cluster' ? fillText(U.cond.cluster, { n: String(D?.ultMin ?? 1), wait: num(D?.ultWaitSec ?? 0) })
    : pol === 'save' ? fillText(U.cond.save, { hp: pct(D?.saveHp ?? 0), time: pct(D?.saveTimeFrac ?? 0) })
    : U.cond.now;
  return { cond, common: fillText(U.common, { range: num(E.range), first: num(E.firstUseSec), cd: num(E.cooldownSec) }) };
}

/** 아끼는 중(holdWhy ≥ 0)이면 «무엇을 기다리는지» 한 줄(시뮬 ultDecision 과 같은 재료를 읽기만: 조준 둘레 적 수 · 준비된 지 몇 초 · 표적 체력 · 생존 수 · 남은 시간). 아니면 ''. */
export function ultWaiting(w: World, u: Unit, text: ArenaText): string {
  const U = text.actions.ult, D = w.rules.dispositions?.[dispositionName(w.rules, u.disp)];
  if (!D || u.holdWhy < 0) return '';
  const pol = D.ult;
  if (pol === 'cluster') {
    const t = u.target >= 0 ? w.units[u.target] : null, sk = w.rules.unitTypes[u.type].enemyUlt, def = w.rules.deputy.skills.find(k => k.id === sk);
    let now = 0;
    if (t && t.state !== 'dead' && def) {
      if ((def.effect ?? 'areaDamage') === 'pathStrike') { const end = dashEnd(w, u, def, t.x, t.z); now = end ? dashTargets(w, u, def, end).length : 0; }
      else { const r2 = def.radius * def.radius; for (const o of w.units) { if (o.team === u.team || o.state === 'dead') continue; const dx = o.x - t.x, dz = o.z - t.z; if (dx * dx + dz * dz <= r2) now++; } }
    }
    return fillText(U.waiting.cluster, { n: String(D.ultMin ?? 1), now: String(now), waited: num(ticksToSec(u.ultWait)), wait: num(D.ultWaitSec ?? 0) });
  }
  if (pol === 'save') {
    let a = 0, e = 0; for (const o of w.units) { if (o.disp < 0 || o.state === 'dead') continue; if (o.team === u.team) a++; else e++; }
    const t = u.target >= 0 ? w.units[u.target] : null, hp = t && t.state !== 'dead' ? pct(Math.max(0, t.hp) / w.rules.unitTypes[t.type].hp) : '-';
    const remain = ticksToSec(Math.max(0, w.ticks.battle - w.tick)), limit = ticksToSec(w.ticks.battle) * (D.saveTimeFrac ?? 0);
    return fillText(U.waiting.save, { hp, saveHp: pct(D.saveHp ?? 0), a: String(a), e: String(e), remain: num(remain), limit: num(limit) });
  }
  return '';
}

/** 기사 하나의 행동 보기 모델(화면이 그대로 그린다): 머리 · 행동 줄(지금 고른 줄 켬) · «지금 → 표적 · 이유» · 필살기 줄(상태·조건·기다리는 것). */
export function actionsModel(w: World, u: Unit, text: ArenaText): ActionsModel {
  const T = text, d = dispositionName(w.rules, u.disp), DT = T.dispositions[d], D = w.rules.dispositions?.[d];
  const rows = actionRows(w.rules, d, u.type, teamTacticOf(w, u.team), T);
  const { mode, reason } = unitIntent(u), key = actionKey(mode, reason);
  for (const r of rows) r.now = r.key === key;
  const word = intentWord(T, mode, reason), t = u.target >= 0 ? w.units[u.target] : null;
  const nowLine = t && t.state !== 'dead' && mode === 'engage' ? fillText(T.actions.nowLine, { target: knightName(w, t), word }) : fillText(T.actions.nowLineNoTarget, { word });
  const uv = ultView(w, u, T), { cond, common } = ultCondition(w.rules, d, u.type, T);
  const ult: ActionsUlt = { label: T.actions.ult.label, kind: uv.kind, state: uv.text, cond, common, note: uv.kind === 'hold' ? T.actions.ult.holdNote : '', waiting: uv.kind === 'hold' ? ultWaiting(w, u, T) : '', now: uv.kind === 'casting' };
  return {
    id: u.id, name: knightName(w, u), stats: knightNote(w, u), team: u.team, tag: DT?.tag ?? d, color: DT?.color ?? '#888', dispIcon: DT?.icon ?? 'go', dispLabel: D?.label ?? d, desc: DT?.desc ?? '',
    rows, nowKey: key, nowIcon: intentIcon(T, mode, reason), nowLine, ult, title: T.actions.title, nowLabel: T.actions.now, notThis: T.actions.notThis,
  };
}

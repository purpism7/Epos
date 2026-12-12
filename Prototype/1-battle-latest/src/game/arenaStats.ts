// 아레나 결과·카드 집계(v0 화면 1단계 — 지시서 3-7·3-8·4절): 시뮬이 이미 내는 이벤트와 끝난 세계만 읽어 숫자를 센다. 순수(DOM·three 없음 — Node 시험).
// 규칙·시뮬은 안 건드린다. 화면(UI)은 여기서 만든 글·숫자만 받는다.
//   처치 = death.by 가 상대 팀 기사 · 쓰러짐 = death · 도움 = 내가 때린 적이 assistSec 안에 «다른 기사의 마지막 타격»으로 쓰러짐(🟠 지시서 4절)
//   준 피해·받은 피해 = hit.dmg(상대 팀끼리만 — 아레나엔 아군 피해 없음) · 그로기 유발 = 새 그로기를 만든 타격의 주인(아래 attributeGroggy)
//   필살기 시전 = 실제 발동(enemyUltEnd reason cast) · 명중 = 필살기 타격(hit kind deputy — 스매싱 착탄·관통 돌진 경로·종점) · 차단당함 = ultBreak 의 id · 상대 필살기 차단 = ultBreak 의 by
//   생존 = 쓰러진 틱(없으면 판이 끝난 틱)까지 · MVP = 점수(문구 표 mvp.weights)가 가장 큰 기사 — 승리 팀에서(무승부면 두 팀 모두에서), 동점이면 id 가 작은 쪽.
import type { BattleResult, SimEvent, Unit, World } from '../sim/types.ts';
import { arenaKnights, dispositionName, HOLD_REASONS } from '../sim/arena.ts';
import { secToTicks, ticksToSec } from '../sim/time.ts';
import { fillKo, fillText, type ArenaText } from './arenaText.ts';

export type KnightRow = {
  id: number; team: 0 | 1; slot: number; name: string; type: string; disp: string; dispLabel: string;
  kills: number; deaths: number; assists: number; dmgDealt: number; dmgTaken: number; groggyCaused: number;
  ultCasts: number; ultHits: number; ultBroken: number; breaks: number;
  /** 쓰러진 틱(−1 = 끝까지 살아 있음) */
  diedAt: number;
  aliveSec: number; aliveFrac: number; score: number; mvp: boolean;
};

/** 이름(편성 명단의 같은 칸) — 아레나 기사 id → 팀 안 순번 → rules.arena.teams[팀][순번].name. */
export function knightName(w: World, u: Unit): string {
  const slot = arenaKnights(w, u.team).indexOf(u);
  return w.rules.arena?.teams[u.team]?.[slot]?.name ?? u.type;
}

/** 능력치 글(볼 판의 rules.arena.teams[팀][순번].note — 없으면 빈 글): 편성 창 · 판정 창에서만 보인다(머리 위 이름표엔 안 붙음 · 2026-12-07). */
export function knightNote(w: World, u: Unit): string {
  const slot = arenaKnights(w, u.team).indexOf(u);
  return w.rules.arena?.teams[u.team]?.[slot]?.note ?? '';
}

export class ArenaStats {
  readonly text: ArenaText;
  private rows = new Map<number, KnightRow>();
  /** 맞은 기사 id → (때린 기사 id → 마지막으로 때린 틱) — 도움 계산 */
  private lastHit = new Map<number, Map<number, number>>();
  /** 아직 주인을 못 찾은 그로기(같은 틱의 다음 타격·차단을 기다림) */
  private pendingGroggy: { id: number; t: number }[] = [];
  private creditedGroggy = new Set<string>();
  /** 집계에 쓴 이벤트 수(시험용) */
  fed = 0;
  constructor(text: ArenaText) { this.text = text; }

  /** 새 판: 기사 명단을 세계에서 읽어 줄을 만든다(지휘관 «빈 자리» 등 성향 없는 유닛은 빠짐). */
  begin(w: World): void {
    this.rows.clear(); this.lastHit.clear(); this.pendingGroggy.length = 0; this.creditedGroggy.clear(); this.fed = 0;
    for (const u of arenaKnights(w)) {
      const disp = dispositionName(w.rules, u.disp);
      this.rows.set(u.id, { id: u.id, team: u.team, slot: arenaKnights(w, u.team).indexOf(u), name: knightName(w, u), type: u.type, disp, dispLabel: w.rules.dispositions?.[disp]?.label ?? disp,
        kills: 0, deaths: 0, assists: 0, dmgDealt: 0, dmgTaken: 0, groggyCaused: 0, ultCasts: 0, ultHits: 0, ultBroken: 0, breaks: 0, diedAt: -1, aliveSec: 0, aliveFrac: 1, score: 0, mvp: false });
    }
  }

  /** 이번 프레임에 모인 이벤트(session.events — 순서 그대로). */
  feed(events: readonly SimEvent[]): void {
    const assistTicks = secToTicks(this.text.mvp.assistSec);
    for (const e of events) {
      this.fed++;
      if (this.pendingGroggy.length && this.pendingGroggy[0].t < e.t) this.pendingGroggy = this.pendingGroggy.filter(p => p.t >= e.t);
      if (e.type === 'hit') {
        const a = this.rows.get(e.src), d = this.rows.get(e.dst);
        if (a && d && a.team !== d.team) {
          a.dmgDealt += e.dmg; d.dmgTaken += e.dmg;
          if (e.kind === 'deputy') a.ultHits++;
          let m = this.lastHit.get(d.id); if (!m) { m = new Map(); this.lastHit.set(d.id, m); } m.set(a.id, e.t);
        }
        this.attributeGroggy(e.dst, e.src, e.t);
      } else if (e.type === 'combo') {
        // 호응(9단계): 따라 찍기 타격은 호응 기사의 «필살기 명중»이 아니다(같은 틱 앞에서 센 만큼 되돌린다 — 준 피해는 그대로 호응 기사 몫)
        const b = this.rows.get(e.by); if (b) b.ultHits = Math.max(0, b.ultHits - e.hits);
      } else if (e.type === 'groggy') {
        this.pendingGroggy.push({ id: e.id, t: e.t });
      } else if (e.type === 'ultBreak') {
        const v = this.rows.get(e.id), b = this.rows.get(e.by);
        if (v) v.ultBroken++;
        if (b && v && b.team !== v.team) b.breaks++;
        this.attributeGroggy(e.id, e.by, e.t);
      } else if (e.type === 'enemyUltEnd') {
        const k = this.rows.get(e.id); if (k && e.reason === 'cast') k.ultCasts++;
      } else if (e.type === 'death') {
        const v = this.rows.get(e.id); if (!v) continue;
        v.deaths = 1; v.diedAt = e.t;
        const k = this.rows.get(e.by); if (k && k.team !== v.team) k.kills++;
        const hits = this.lastHit.get(v.id);
        if (hits) for (const [aid, t] of hits) { const a = this.rows.get(aid); if (a && aid !== e.by && a.team !== v.team && e.t - t <= assistTicks) a.assists++; }
      }
    }
  }

  /** 그로기의 주인: 시뮬은 «체간 그로기 → 그 타격(hit)» 순서로, «시전 차단 → 타격(hit) · 그로기 · ultBreak(by)» 순서로 이벤트를 낸다.
   *  그래서 같은 틱에 기다리던 그로기가 있으면 «다음 hit 의 src» 또는 «ultBreak 의 by» 가 주인. 한 틱에 같은 기사의 그로기는 한 번만 센다. */
  private attributeGroggy(victim: number, by: number, t: number): void {
    const i = this.pendingGroggy.findIndex(p => p.id === victim && p.t === t); if (i < 0) return;
    this.pendingGroggy.splice(i, 1);
    const key = `${victim}|${t}`; if (this.creditedGroggy.has(key)) return;
    this.creditedGroggy.add(key);
    const v = this.rows.get(victim), b = this.rows.get(by); if (v && b && v.team !== b.team) b.groggyCaused++;
  }

  /** 결과표(두 팀, 팀 0 먼저 · 팀 안 순번): 생존·점수·MVP 를 지금 세계로 계산해 채운다. */
  table(w: World): KnightRow[] {
    const end = w.result?.tick ?? w.tick, W = this.text.mvp.weights, out = [...this.rows.values()].sort((a, b) => a.team - b.team || a.slot - b.slot);
    for (const r of out) {
      const alive = r.diedAt >= 0 ? r.diedAt : end;
      r.aliveSec = ticksToSec(alive); r.aliveFrac = end > 0 ? Math.min(1, alive / end) : 1;
      r.score = r.dmgDealt * W.dmg + r.kills * W.kill + r.assists * W.assist + r.breaks * W.break + r.aliveFrac * W.survive;
      r.mvp = false;
    }
    if (w.result) {
      const team = w.result.outcome === 'win' ? 0 : w.result.outcome === 'lose' ? 1 : -1;
      let best: KnightRow | null = null;
      for (const r of out) { if (team >= 0 && r.team !== team) continue; if (!best || r.score > best.score || (r.score === best.score && r.id < best.id)) best = r; }
      if (best) best.mvp = true;
    }
    return out;
  }
}

/** hp = 시간 끝 판정이면 두 팀 «남은 체력 비율» 평균(0~1 — 결과 창 막대), 아니면 null · icon = 큰 그림(승패 — 문구 표 result.icon) */
export type Headline = { outcome: 'win' | 'lose' | 'draw'; title: string; sub: string; hp: [number, number] | null; icon: string };

/** 판정 문구의 두 수(소수 둘째 자리 — 승패가 갈렸는데 보이는 두 수가 같으면 자릿수를 늘림, 최대 넷째 · 검토 반영 2026-11-02: «0.10 : 0.10» 인데 «승리»였던 판). */
export function ratioText(a: number, e: number, decided: boolean): [string, string] {
  let d = 2; while (decided && d < 4 && a.toFixed(d) === e.toFixed(d)) d++;
  return [a.toFixed(d), e.toFixed(d)];
}

/** 결과 머리(지시서 4절): 승리 / 패배 / 무승부 + 판정 문구. 시간 끝 = «남은 체력 비율 a : e»(팀 기사 수로 나눈 평균 — 판정 비교와 같은 차례 · 조사는 끝 숫자 소리에 맞춤 «0.03으로») ·
 *  같은 틱 맞격파 = «동시 격파 — 무승부»(시뮬 보고서 10-5). */
export function arenaHeadline(r: BattleResult, teamSize: [number, number], text: ArenaText): Headline {
  const T = text.result, outcome = r.outcome === 'win' ? 'win' : r.outcome === 'lose' ? 'lose' : 'draw', title = T[outcome], icon = T.icon[outcome];
  if (r.judged && r.hpRatio) {
    const av = r.hpRatio[0] / Math.max(1, teamSize[0]), ev = r.hpRatio[1] / Math.max(1, teamSize[1]), [a, e] = ratioText(av, ev, outcome !== 'draw');
    return { outcome, title, sub: fillKo(outcome === 'draw' ? T.judgedDraw : T.judged, { a, e }), hp: [av, ev], icon };
  }
  const sec = ticksToSec(r.tick).toFixed(1);
  if (outcome === 'draw') return { outcome, title, sub: T.simul, hp: null, icon };
  return { outcome, title, sub: fillText(outcome === 'win' ? T.wipeWin : T.wipeLose, { sec }), hp: null, icon };
}

export type UltKind = 'none' | 'ready' | 'casting' | 'cool' | 'hold' | 'dead';
/** 아래 띠 카드의 필살기 상태(지시서 3-7): 쓰러짐 · 필살기 없음(마법 기사) · 쓰는 중(예고 중 또는 필살기 돌진 중) · 쿨 n초(첫 사용 대기 포함) · 아끼는 중(성향 보류 이유) · 준비. */
export function ultView(w: World, u: Unit, text: ArenaText): { kind: UltKind; text: string } {
  const S = text.ultState;
  if (u.state === 'dead') return { kind: 'dead', text: S.dead };
  if (!w.rules.unitTypes[u.type].enemyUlt) return { kind: 'none', text: S.none };
  if (w.enemyUlts.some(e => e.id === u.id) || w.dashes.some(s => s.id === u.id && s.d === -1)) return { kind: 'casting', text: S.casting };
  if (u.ultCd > 0) return { kind: 'cool', text: fillText(S.cool, { n: Math.ceil(ticksToSec(u.ultCd)) }) };
  if (u.holdWhy >= 0) return { kind: 'hold', text: S.hold[HOLD_REASONS[u.holdWhy]] ?? S.ready };
  return { kind: 'ready', text: S.ready };
}

/** 필살기 남은 쿨 비율(1 → 0 — 아래 띠 카드 원형 게이지 · 8단계): 총량 = 재사용 쿨과 개전 첫 사용 대기 중 큰 것. 쿨이 아니면 0. */
export function ultCdFrac(w: World, u: Unit): number {
  const E = w.rules.enemyUlt; if (!E || u.ultCd <= 0 || !w.rules.unitTypes[u.type].enemyUlt) return 0;
  const total = secToTicks(Math.max(E.cooldownSec, E.firstUseSec), 1);
  return Math.max(0, Math.min(1, u.ultCd / total));
}

/** 팀의 «남은 체력 비율» 평균(0~1 — 쓰러진 기사 = 0, 팀 기사 수로 나눔): 위 가운데 체력 막대 = 시간 끝 판정과 같은 값. */
export function teamHpAvg(w: World, team: 0 | 1): number {
  let s = 0, n = 0;
  for (const u of arenaKnights(w, team)) { n++; if (u.state !== 'dead') s += Math.max(0, u.hp) / w.rules.unitTypes[u.type].hp; }
  return n ? s / n : 0;
}

/** 남은 시간(초, 올림) — 위 가운데 타이머. */
export function remainSec(w: World): number { return Math.max(0, Math.ceil(ticksToSec(w.ticks.battle - w.tick))); }

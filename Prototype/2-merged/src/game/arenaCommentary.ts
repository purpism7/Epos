// 싸움 화면 덜어내기(2026-11-26): 아래 가운데 «해설 한 줄»과 위의 «알림 낱말» 판정 — 순수(DOM·three 없음 — Node 시험 tests/arenaCommentary.test.ts).
//   해설 = **팀 리더가 우리 편에게 하는 말**(2026-11-28 — 제제 «시스템스럽다»): 두 박자 «무슨 일이 났나 → 무엇을 대비하나»를 차례로 한 줄씩.
//   큰 일에만: 첫 상황 · 적의 궁극기(돌격 · 내려치기 · 화살비) · 뒷줄을 노리는 적 · 크게 다친 아군 · 쓰러짐(남은 수에 따라) · 흐름 뒤집힘 · 크게 앞섬/밀림 · 방침 바꿈.
//   시뮬 이벤트와 지금 세계에서만 뽑는다(일어나지 않은 일은 말하지 않음). 말풍선이 떠 있는 동안엔 기다린다
//   (방침 바꿈·한 팀 전멸·눈앞의 위험은 바로 — 그때는 화면 층이 말풍선을 미룬다). 할 말을 하면 줄을 비운다.
import type { SimEvent, Unit, World } from '../sim/types.ts';
import { arenaKnights, isRanged } from '../sim/arena.ts';
import { secToTicks } from '../sim/time.ts';
import { knightName, teamHpShare } from './arenaStats.ts';
import { fillKo, type ArenaText } from './arenaText.ts';

export type CommentCfg = { holdSec: number; minSec: number; staleSec: number; startSec: number; flip: number; big: number; beatSec: number; lingerSec: number; threatGapSec: number; diveDist: number; diveGapSec: number; lowHp: number; maxLines: number };
type Line = { beats: string[]; rank: number; at: number; urgent: boolean };
/** 조언이 붙은 말: key = 권하는 방침 · since = 단추가 나온 틱(−1 = 아직 첫 박자) */
type Advised = { key: string; since: number };
/** 방침 바꿈(사람이 누른 것)·한 팀 전멸 — 기다리지 않는다 · 쓰러짐 · 눈앞의 위험(적의 궁극기 · 위기 · 노림) */
const NOW = 9, DOWN = 6, THREAT = 5, CRISIS = 4.8, DIVE = 4.5;
/** 적의 궁극기 id → 해설 열쇠(없는 것은 말하지 않는다) */
const THREATS: Record<string, 'charge' | 'smash' | 'arrows'> = { lanceCharge: 'charge', smash: 'smash', arrowRain: 'arrows' };

export class Commentary {
  private cur: Line = { beats: [], rank: 0, at: 0, urgent: false };
  private advised: Advised | null = null;
  /** 이번 feed 에서 새 «단서»(싸움에서 일어난 일)를 말하기 시작했나 — 조언은 이 뒤에만 붙는다 */
  fresh = false;
  private wait: Line | null = null;
  /** 지금 앞선 팀: 1 우리 · −1 적 · 0 아직 모름 · 크게 벌어진 쪽(한 번씩만 말한다) */
  private lead = 0; private far = 0;
  /** 같은 말을 되풀이하지 않게: 열쇠 → 마지막으로 말하려 한 틱 */
  private said = new Map<string, number>();
  private leaderId = -1;
  /** 이번 판에 말한 줄 수(덜어내기 — maxLines) · 마지막으로 말한 수의 우열(1 우리가 많음 · 0 같음 · −1 적음) · 우리 쪽 첫 쓰러짐을 지났나 */
  private count = 0; private edge = 0; private lost = false;
  private text: ArenaText; private cfg: CommentCfg;
  constructor(text: ArenaText, cfg: CommentCfg) { this.text = text; this.cfg = cfg; }
  begin(w: World): void {
    const mine = arenaKnights(w, 0);
    // 리더 = 문구 표의 leader 종류 · 편성에 없으면 우리 편 첫 기사(말은 이어진다)
    this.leaderId = (mine.find(u => u.type === this.text.commentary.leader) ?? mine[0])?.id ?? -1;
    this.cur = { beats: this.fill('start', { n: arenaKnights(w, 1, true).length }), rank: 0, at: w.tick, urgent: false };
    this.wait = null; this.said.clear();
    // 수가 다른 판은 시작부터 합이 다르다 — 처음의 우열은 «흐름이 바뀜»이 아니다
    const d0 = teamHpShare(w, 0) - teamHpShare(w, 1); this.lead = d0 > this.cfg.flip ? 1 : d0 < -this.cfg.flip ? -1 : 0; this.far = d0 > this.cfg.big ? 1 : d0 < -this.cfg.big ? -1 : 0; this.advised = null; this.fresh = false;
    this.count = 1; this.lost = false; this.edge = Math.sign(mine.length - arenaKnights(w, 1, true).length);
  }
  /** 말하는 사람(줄 앞의 얼굴) — 쓰러져도 말은 이어지고 얼굴만 흐려진다. */
  speaker(w: World): { name: string; type: string; down: boolean } | null {
    const u = w.units[this.leaderId]; return u ? { name: knightName(w, u), type: u.type, down: u.state === 'dead' } : null;
  }

  /** 지금 «단서»를 말하고 있나(첫 상황·방침 바꿈·승패는 아님) */
  get onClue(): boolean { return this.cur.beats.length > 1 && this.cur.rank > 0 && this.cur.rank < NOW; }
  /** 단서 뒤에 할 일을 붙인다: 첫 박자 = 그 방침이 지금 좋은 까닭 · 둘째 = 조언의 말 + 단추(까닭을 먼저 보이고 단추). 승패·방침 바꿈의 말 위에는 붙이지 않는다. */
  advise(key: string, why: string, tick: number): boolean {
    const l = this.text.commentary.advice[key]; if (!l || this.cur.rank >= NOW) return false;
    this.cur = { beats: [why, l.say], rank: THREAT, at: tick, urgent: false }; this.advised = { key, since: -1 }; return true;
  }
  /** 지금 누를 수 있는 조언(둘째 박자가 떠 있을 때) */
  get offered(): { key: string; since: number; why: string } | null { return this.advised && this.advised.since >= 0 ? { ...this.advised, why: this.cur.beats[0] } : null; }
  /** 조언을 거둔다(안 누름 · 못 누르게 됨 · 누름) — 붙어 있던 말도 비운다. */
  drop(): void { if (!this.advised) return; this.advised = null; this.cur = { ...this.cur, beats: [], rank: 0 }; }
  /** 이번 프레임의 이벤트 → 지금 보일 한 줄(빈 글 = 비움). busy = 말풍선이 떠 있다 · hold = 조언을 생각 중(말을 지우지 않는다). */
  feed(w: World, events: readonly SimEvent[], busy = false, hold = false): string {
    this.fresh = false;
    for (const e of events) this.lineOf(w, e);
    if (!w.result) this.watch(w);
    const d = teamHpShare(w, 0) - teamHpShare(w, 1), side = d > this.cfg.flip ? 1 : d < -this.cfg.flip ? -1 : 0, far = d > this.cfg.big ? 1 : d < -this.cfg.big ? -1 : 0;
    if (!w.result && side && side !== this.lead) { this.lead = side; if (this.once(`flip${side}`, w.tick, 999)) this.offer(this.fill(side > 0 ? 'flipUp' : 'flipDown'), 4, w.tick); }
    else if (!w.result && far && far !== this.far) { this.far = far; this.offer(this.fill(far > 0 ? 'bigUp' : 'bigDown'), 3, w.tick); }
    const q = this.wait, beat = secToTicks(this.cfg.beatSec);
    // 조언이 붙어 있는 동안에는 새 말이 밀어내지 않는다(승패·방침 바꿈만) — 단추가 눈앞에서 바뀌지 않게
    if (q && (!this.advised || q.rank >= NOW)) {
      // 앞말의 두 박자가 끝날 틈을 준다(더 무거운 일이면 minSec 뒤) · 말풍선이 떠 있으면 기다린다 · 쓰러짐은 늦어도 버리지 않는다
      const heavier = q.rank > this.cur.rank, second = this.cur.beats.length > 1 ? beat : 0;
      const need = !this.cur.beats.length ? 0 : q.urgent && heavier ? secToTicks(this.cfg.minSec) : second + secToTicks(heavier ? this.cfg.minSec : this.cfg.holdSec);
      if (q.rank < DOWN && w.tick - q.at > secToTicks(this.cfg.staleSec)) this.wait = null;
      else if (q.rank >= NOW || ((!busy || q.urgent) && w.tick - this.cur.at >= need)) { this.wait = null; this.cur = { ...q, at: w.tick }; this.advised = null; this.fresh = this.onClue; this.count++; }
    }
    const age = w.tick - this.cur.at;
    // 할 말을 했으면 비운다(필요한 순간에만 떠 있다) · 마지막 말(한 팀 전멸)은 남긴다
    const life = this.cur.rank === 0 ? secToTicks(this.cfg.startSec) : (this.cur.beats.length > 1 ? beat : 0) + secToTicks(this.cfg.lingerSec);
    if (this.advised) {
      if (age < beat && this.advised.since < 0) return this.cur.beats[0];
      if (this.advised.since < 0) this.advised.since = w.tick;
      return this.cur.beats[1];
    }
    if (this.cur.beats.length && this.cur.rank < NOW && age >= life && !(hold && !w.result)) this.cur = { ...this.cur, beats: [] };
    if (this.cur.rank >= NOW && !w.result && age >= life) this.cur = { ...this.cur, beats: [], rank: 0 };
    return this.cur.beats[this.cur.beats.length > 1 && age >= beat ? 1 : 0] ?? '';
  }
  private offer(beats: string[], rank: number, t: number, urgent = false): void {
    if (this.count >= this.cfg.maxLines && rank < DOWN) return;   // 한 판의 줄 수를 넘으면 쓰러짐·승패·방침 바꿈만
    if (!this.wait || rank >= this.wait.rank) this.wait = { beats, rank, at: t, urgent };
  }
  private fill(key: Exclude<keyof ArenaText['commentary'], 'leader' | 'tactic' | 'advice' | 'why' | 'adviceClose'>, vars: Record<string, string | number> = {}): string[] { return this.text.commentary[key].map(s => fillKo(s, vars)); }
  /** 열쇠마다 gap 초에 한 번 */
  private once(key: string, tick: number, gapSec: number): boolean {
    const last = this.said.get(key); if (last !== undefined && tick - last < secToTicks(gapSec)) return false;
    this.said.set(key, tick); return true;
  }
  /** 적을 부르는 말: 병종 이름(«적 랜서») · 몬스터는 이름 그대로 */
  private foeName(w: World, u: Unit): string {
    const label = this.text.types[u.type]?.label;
    if (!label || w.rules.unitTypes[u.type].monster) return knightName(w, u);
    return `${this.text.ui.enemyPrefix}${label}`;
  }
  /** 눈앞의 위험 — 세계를 읽기만 한다: 크게 다친 우리 기사(한 번) · 뒷줄 기사를 노리고 가까이 온 근접 적. */
  private watch(w: World): void {
    const mine = arenaKnights(w, 0, true);
    for (const u of mine) {
      if (u.hp >= w.rules.unitTypes[u.type].hp * this.cfg.lowHp || this.said.has(`low${u.id}`)) continue;
      this.said.set(`low${u.id}`, w.tick);
      this.offer(this.fill(u.id === this.leaderId ? 'lowMe' : 'low', { name: knightName(w, u) }), CRISIS, w.tick, true);
    }
    for (const e of arenaKnights(w, 1, true)) {
      const t = e.target >= 0 ? w.units[e.target] : null;
      if (!t || t.team !== 0 || t.state === 'dead' || isRanged(w.rules.unitTypes[e.type])) continue;
      if (this.text.types[t.type]?.row !== 'back' || Math.sqrt((e.x - t.x) * (e.x - t.x) + (e.z - t.z) * (e.z - t.z)) > this.cfg.diveDist) continue;
      if (!this.once(`dive${t.id}`, w.tick, this.cfg.diveGapSec)) continue;
      this.offer(this.fill(t.id === this.leaderId ? 'diveMe' : 'dive', { foe: this.foeName(w, e), name: knightName(w, t) }), DIVE, w.tick, true);
    }
  }
  private lineOf(w: World, e: SimEvent): void {
    if (e.type === 'death' && (w.units[e.id]?.disp ?? -1) >= 0) {
      const team = w.units[e.id].team, a = arenaKnights(w, 0, true).length, b = arenaKnights(w, 1, true).length;
      if ((team === 0 ? a : b) === 0) return this.offer(this.fill(team === 0 ? 'allyWiped' : 'enemyWiped'), NOW, w.tick);
      // 격파 줄은 수의 우열이 달라질 때만(우리 리더가 쓰러지거나 우리 쪽 첫 쓰러짐은 늘)
      const edge = Math.sign(a - b), turned = edge !== this.edge, ownFirst = team === 0 && !this.lost; this.edge = edge; if (team === 0) this.lost = true;
      if (!turned && !ownFirst && e.id !== this.leaderId) return;
      const key = team !== 0 ? (a > b ? 'enemyDownMany' : 'enemyDown') : e.id === this.leaderId ? 'meDown' : a < b ? 'allyDownFew' : a > b ? 'allyDownMany' : 'allyDownEven';
      return this.offer(this.fill(key, { name: knightName(w, w.units[e.id]) }), DOWN, w.tick);
    }
    if (e.type === 'enemyUlt' && w.units[e.id]?.team === 1) {
      const key = THREATS[e.skill];
      if (key && this.once(key, w.tick, this.cfg.threatGapSec)) this.offer(this.fill(key), THREAT, w.tick, true);
    }
    if (e.type === 'teamTactic' && e.team === 0) {
      const l = this.text.commentary.tactic[e.tactic];   // 조언을 눌러도 직접 고를 때와 같은 말
      if (l) this.offer([...l], NOW, w.tick);
    }
  }
}

/** 알림 낱말 하나(없으면 null): 연계(2) > 궁극기 발동(1) — 결정타(3)는 쥬스가 알린다. 적의 것은 낱말에 «적»을 붙인다(색만으로 가르지 않는다). */
export function callOf(w: World, e: SimEvent, text: ArenaText): { word: string; team: 0 | 1; rank: number } | null {
  if (e.type !== 'combo' && !(e.type === 'enemyUltEnd' && e.reason === 'cast')) return null;
  const u = w.units[e.id]; if (!u || u.disp < 0) return null;
  const C = text.call, combo = e.type === 'combo';
  return { word: combo ? (u.team === 0 ? C.combo : C.enemyCombo) : (u.team === 0 ? C.ult : C.enemyUlt), team: u.team as 0 | 1, rank: combo ? 2 : 1 };
}

// 아레나 «읽힘 층»의 판정 부분(v0 화면 2단계 · 검토 반영 2026-11-02): 이벤트·세계를 읽어 «무엇을 보일지»만 정한다 — 순수(DOM·three 없음, Node 시험).
//   기사마다: 머리 위 의도 그림(규칙 'distinct' | 'all' — plateIcon) · 커짐 배율 · 보조 글(의도 글 2초 반복 막기 · 필살기 아낌 글은 따로) ·
//   말풍선 차례(기사당 6초에 한 번) · 손맛 순간(감지기 MomentTracker 에 이벤트를 넘김 → 짧은 멈춤 초) · 전투 기록 줄(ArenaLogBook).
//   ArenaRead(src/game/arenaRead.ts)가 프레임마다 부르고, 나온 값만 DOM·three 에 그린다(검토 지적: 화면에 잇는 판정이 Node 시험에 없어 다섯 군데를 고장 내도 통과했음).
// 두 시계(★6): 여기 시각은 모두 시뮬 틱(정지 중 멈춤). 시뮬은 읽기만(★9).
import type { SimEvent, Unit, World } from '../sim/types.ts';
import { arenaKnights, dispositionName, MODE_NAMES, REASONS } from '../sim/arena.ts';
import { secToTicks } from '../sim/time.ts';
import { MomentTracker, type Moment, type MomentCfg } from './arenaMoments.ts';
import { ArenaLogBook } from './arenaLog.ts';
import type { ArenaText } from './arenaText.ts';
import type { ArenaLook, ArenaShow } from './present.ts';

/** 머리 위 의도 그림 규칙(DEFAULT_VIEW.arena.intent.icons). */
export type IconRule = 'distinct' | 'all';

/** 지금 의도 → 그림 이름(문구 표 intent.icon — 의도가 engage 가 아니면 byMode, engage 면 이유 byReason). */
export function intentIcon(text: ArenaText, mode: string, reason: string): string {
  const I = text.intent.icon;
  return mode !== 'engage' ? I.byMode[mode] ?? 'go' : I.byReason[reason] ?? 'go';
}
/** 지금 의도 → 보조 글(문구 표 intent.byMode / byReason). */
export function intentWord(text: ArenaText, mode: string, reason: string): string {
  return mode !== 'engage' ? text.intent.byMode[mode] ?? '' : text.intent.byReason[reason] ?? '';
}
/** 유닛의 지금 의도(mode·reason 이름). */
export function unitIntent(u: Unit): { mode: string; reason: string } {
  return { mode: MODE_NAMES[u.mode] ?? 'engage', reason: u.why >= 0 ? REASONS[u.why] ?? 'nearest' : 'nearest' };
}

/** 머리 위 의도 그림 고르기(경험 대장 2-7 R-1 «왜 그렇게 움직이나» · 검토 반영): now = 지금 의도 그림 · disp = 그 기사의 성향 그림 · flash = 막 바뀐 그림(없으면 '') · tags = 성향 꼬리표 보임.
 *  'all' = 막 바뀐 그림 또는 지금 그림(옛 방식). 'distinct' = «→ 간다(가장 가까운 적)»는 비움(이유가 없는 것 — 노리는 선이 표적을 보여 줌) ·
 *  성향 그림과 같으면 비움(꼬리표가 이미 말함) — 단 막 바뀐 동안은 띄움(꼬리표를 끄면 안 띄움 — 성향을 드러내지 않게, «보일 때 vs 안 보일 때» 비교가 깨끗하게) · 그 밖(다른 이유)은 늘 띄움. '' = 비움. */
export function plateIcon(p: { now: string; disp: string; flash: string; rule: IconRule; tags: boolean }): string {
  const icon = p.flash || p.now;
  if (p.rule === 'all') return icon;
  if (icon === 'go') return '';
  if (icon === p.disp) return p.flash && p.tags ? icon : '';
  return icon;
}
/** 같은 기사의 새 글·깜박임을 띄워도 되나(반복 막기 — 지시서 3-4 «같은 기사는 2초 안에 다시 띄우지 않는다»): last = 마지막으로 띄운 틱. */
export function repeatOk(last: number, t: number, repeatTicks: number): boolean { return t - last >= repeatTicks; }
/** 말풍선을 띄워도 되나(지시서 3-5 «기사당 6초에 한 번까지»): last = 마지막 말풍선 틱. */
export function speakOk(last: number, t: number, gapTicks: number): boolean { return t - last >= gapTicks; }
/** «지금 위험한 한 쌍» 고르기용 유닛 요약(순수 — Node 시험). hp/maxHp = 체력 · target = 노리는 유닛 id(−1 없음) · retreat = 물러서는 중(노리는 선을 안 그림) */
export type PairUnit = { id: number; team: 0 | 1; hp: number; maxHp: number; target: number; dead: boolean; retreat: boolean; x: number; z: number };
/** «지금 위험한 한 쌍»(8단계 1초 층 — 연구 노트 3절 ③ «노리는 선은 기본 얇고 옅게, 위험한 한 쌍만 굵게» · 제제 결정 2026-11-03 저녁 2차):
 *  **항상 체력 비율이 가장 낮은 내 기사(팀 0 · 살아 있는 것 · 같은 비율이면 id 작은 쪽) ↔ 그 기사를 노리는 적**(살아 있고 물러서지 않는 적 · 여럿이면 가장 가까운 것 · 같은 거리면 id 작은 쪽).
 *  아무도 그 기사를 노리지 않으면 null(굵은 선 0 — «가장 가까운 교전 쌍» 대체 규칙은 쓰지 않는다). 결과 = { from: 노리는 적, to: 내 기사 }. 순수. */
export function dangerPair(units: readonly PairUnit[]): { from: number; to: number } | null {
  const allies = units.filter(u => u.team === 0 && !u.dead && u.maxHp > 0);
  if (!allies.length) return null;
  const weak = allies.reduce((a, b) => { const ra = a.hp / a.maxHp, rb = b.hp / b.maxHp; return rb < ra || (rb === ra && b.id < a.id) ? b : a; });
  const d2 = (a: PairUnit, b: PairUnit) => (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z);
  const foes = units.filter(u => u.team === 1 && !u.dead && !u.retreat && u.target === weak.id);
  if (!foes.length) return null;
  const near = foes.reduce((a, b) => { const da = d2(a, weak), db = d2(b, weak); return db < da || (db === da && b.id < a.id) ? b : a; });
  return { from: near.id, to: weak.id };
}
/** 이번 프레임 손맛 순간 → 짧은 멈춤(초): 하나라도 있으면 hitStopMs. */
export function momentStopSec(found: readonly Moment[], hitStopMs: number): number { return found.length ? hitStopMs / 1000 : 0; }

export type ReadKnight = {
  id: number; team: 0 | 1; disp: string; dispIcon: string;
  /** 의도가 바뀐 틱(그림 커짐·선 굵어짐) */
  changed: number;
  /** 지난 의도 그림 · 막 바뀐 의도 그림 · 그때 틱(그림이 실제로 바뀌고 반복 막기를 지난 것만 — 표적만 바뀐 것은 깜박이지 않음) */
  icon: string; flashIcon: string; flashAt: number;
  /** 보조 글(의도) · 띄운 틱 */
  word: string; wordAt: number;
  /** 필살기 아낌(⏳ 그림·글) · 그때 틱 — 의도 글과 따로 센다(검토 반영: 같은 반복 막기를 써서 약 10% 가 안 떴음) */
  hold: string; holdIcon: string; holdAt: number;
  reason: string; spoke: number; engaged: boolean;
};
export type SayOut = { id: number; team: 0 | 1; line: string; ticks: number };
export type ReadFeedOut = { says: SayOut[]; found: Moment[]; hitStopSec: number };
export type PlateOut = { icon: string; scale: number; say: string; sayAlpha: number };

/** 읽힘 층 판정 묶음(한 판). */
export class ArenaReadModel {
  readonly text: ArenaText;
  readonly look: ArenaLook;
  readonly moments: MomentTracker;
  readonly log: ArenaLogBook;
  ks: ReadKnight[] = [];
  private byId = new Map<number, ReadKnight>();
  constructor(text: ArenaText, look: ArenaLook) {
    this.text = text; this.look = look;
    const M = look.moments;
    const cfg: MomentCfg = { sweepMin: M.sweepMin, saveHp: M.saveHp, saveSurviveSec: M.saveSurviveSec, saveGapSec: M.saveGapSec, saveByUlt: M.saveByUlt };
    this.moments = new MomentTracker(cfg);
    this.log = new ArenaLogBook(text, look.log.guardGapSec);
  }
  /** 새 판: 기사 명단 · 감지기·기록 줄 비우기. */
  begin(w: World): void {
    const T = this.text;
    this.ks = arenaKnights(w).map(u => {
      const disp = dispositionName(w.rules, u.disp);
      return { id: u.id, team: u.team, disp, dispIcon: T.dispositions[disp]?.icon ?? 'go', changed: -9999, icon: '', flashIcon: '', flashAt: -9999, word: '', wordAt: -9999, hold: '', holdIcon: '', holdAt: -9999, reason: '', spoke: -99999, engaged: false };
    });
    this.byId = new Map(this.ks.map(k => [k.id, k]));
    this.moments.begin(w); this.log.begin(w);
  }
  knight(id: number): ReadKnight | undefined { return this.byId.get(id); }

  /** 이번 프레임 이벤트(순서 그대로) → 말풍선 · 새 손맛 순간 · 짧은 멈춤. show = 보기 스위치(말풍선 B 가 꺼져 있으면 말풍선 없음). */
  feed(w: World, events: readonly SimEvent[], show: ArenaShow): ReadFeedOut {
    const A = this.look, T = this.text, repeatT = secToTicks(A.intent.repeatSec), out: ReadFeedOut = { says: [], found: [], hitStopSec: 0 };
    for (const e of events) {
      if (e.type === 'intent') {
        const k = this.byId.get(e.id); if (!k) continue;
        k.changed = e.t;
        const icon = intentIcon(T, e.mode, e.reason);
        if (icon !== k.icon && repeatOk(k.flashAt, e.t, repeatT)) { k.flashIcon = icon; k.flashAt = e.t; }
        k.icon = icon;
        const word = intentWord(T, e.mode, e.reason);
        if (word && repeatOk(k.wordAt, e.t, repeatT)) { k.word = word; k.wordAt = e.t; }
        if (e.reason === 'protect' && k.reason !== 'protect') this.say(w, k, 'protect', show, out);
        k.reason = e.reason;
      } else if (e.type === 'ultHold') {
        const k = this.byId.get(e.id); if (k) { k.hold = T.intent.ultHold[e.reason] ?? ''; k.holdIcon = T.intent.icon.ultHold[e.reason] ?? ''; k.holdAt = e.t; }
      } else if (e.type === 'hit') {
        const k = this.byId.get(e.src); if (k && !k.engaged) { k.engaged = true; this.say(w, k, 'firstEngage', show, out); }
      } else if (e.type === 'retreat' && e.phase === 'start') { const k = this.byId.get(e.id); if (k) this.say(w, k, 'retreat', show, out); }
      else if (e.type === 'enemyUltEnd' && e.reason === 'cast') { const k = this.byId.get(e.id); if (k) this.say(w, k, 'ult', show, out); }
      else if (e.type === 'death') {
        const v = w.units[e.id]; let mate: ReadKnight | null = null, bd = Infinity;
        for (const k of this.ks) { const u = w.units[k.id]; if (k.team !== v.team || u.state === 'dead' || u.id === v.id) continue; const d = (u.x - v.x) * (u.x - v.x) + (u.z - v.z) * (u.z - v.z); if (d < bd) { bd = d; mate = k; } }
        if (mate) this.say(w, mate, 'allyDown', show, out);
      }
    }
    this.log.feed(events);
    const found = this.moments.feed(events);
    for (const m of found) this.log.moment(m);
    if (found.length) this.log.entries.sort((a, b) => a.t - b.t);
    out.found = found; out.hitStopSec = momentStopSec(found, A.moments.hitStopMs);
    return out;
  }
  /** 말풍선(성향 말투 한 줄 — 문구 표 speech): 보기 스위치가 켜졌을 때만 · 기사당 gapSec 에 한 번(시뮬 시간). */
  private say(w: World, k: ReadKnight, moment: string, show: ArenaShow, out: ReadFeedOut): void {
    if (!show.speech) return;
    const S = this.look.speech, u = w.units[k.id];
    if (u.state === 'dead' || !speakOk(k.spoke, w.tick, secToTicks(S.gapSec))) return;
    const line = this.text.speech[k.disp]?.[moment]; if (!line) return;
    k.spoke = w.tick;
    out.says.push({ id: k.id, team: k.team, line, ticks: secToTicks(S.sec) });
  }

  /** 기사 하나의 머리 위(시뮬 틱 기준): 의도 그림(규칙) · 커짐 배율 · 보조 글·투명도(필살기 아낌 글이 의도 글보다 먼저). */
  plate(w: World, k: ReadKnight, show: ArenaShow): PlateOut {
    const I = this.look.intent, u = w.units[k.id], t = w.tick;
    const popT = secToTicks(I.popSec), flashT = secToTicks(I.flashSec), bumpT = Math.max(1, secToTicks(I.bumpSec));
    const within = (at: number, len: number) => t - at >= 0 && t - at < len;
    const { mode, reason } = unitIntent(u), now = intentIcon(this.text, mode, reason);
    const holdOn = !!k.holdIcon && within(k.holdAt, popT);
    const flash = holdOn ? k.holdIcon : within(k.flashAt, flashT) ? k.flashIcon : '';
    const icon = show.intent ? plateIcon({ now, disp: k.dispIcon, flash, rule: I.icons, tags: show.tags }) : '';
    const bumpAge = t - k.changed, scale = bumpAge >= 0 && bumpAge < bumpT ? 1 + I.bump * (1 - bumpAge / bumpT) : 1;
    const wordAt = holdOn && k.hold ? k.holdAt : within(k.wordAt, popT) ? k.wordAt : -1, say = wordAt < 0 ? '' : holdOn && k.hold ? k.hold : k.word;
    const sayAlpha = say ? Math.min(1, (popT - (t - wordAt)) / Math.max(1, popT * I.fadeFrac)) : 0;
    return { icon, scale, say, sayAlpha };
  }
}

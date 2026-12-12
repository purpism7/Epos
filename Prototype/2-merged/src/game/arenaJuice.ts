// 아레나 «게임 쥬스» 판정(v0 화면 10단계 2026-11-06 — 제제 «타격감을 위해서 필살기와 연계기에 대한 게임쥬스 7가지»). 순수(DOM·three 없음 — Node 시험).
//   7가지: ① 히트 스톱 ② 하얀 번쩍임 ③ 넉백 ④ 효과음 타이밍·피치 ⑤ 화면 흔들림 ⑥ 파편·피해 숫자 ⑦ 쇼크웨이브(+ 결정타 슬로).
//   언제: 필살기 적중(ult) · 연계기 적중(combo) · 결정타(finisher = 그 판의 마지막 적을 쓰러뜨리는 한 방 — 판당 1번). 평타·일반기는 그대로.
// 볼트 확정 규약 «결정론·표현분리»: 시뮬은 표현을 모른다. 여기는 이벤트를 «읽기만» 한다(★9) — 세계를 바꾸지 않고 world.rng 를 쓰지 않는다.
//   시뮬 쪽으로 가는 것은 «틱 공급을 잠깐 멈추는 시간»(히트 스톱 — juiceStopSec → Session.hitStop ★5) 하나뿐이다 → 같은 시드 = 같은 결과 해시(Node 시험 «쥬스 ①»).
//   피치·파편 흩어짐 난수 = JuiceRng(표현용 — 시뮬 난수와 따로).
// 설정 = src/data/arenaJuice.json(효과마다 on · level(약·중·강) · 세기마다 값) — 판 안 «손맛» 조절 창이 on·level 만 바꾼다.
import juiceJson from '../data/arenaJuice.json' with { type: 'json' };
import type { SimEvent, World } from '../sim/types.ts';
import { arenaKnights } from '../sim/arena.ts';

export const JUICE_KEYS = ['hitStop', 'flash', 'knockback', 'sound', 'shake', 'debris', 'shockwave'] as const;
export type JuiceKey = typeof JUICE_KEYS[number];
export const JUICE_LEVELS = ['weak', 'mid', 'strong'] as const;
export type JuiceLevel = typeof JUICE_LEVELS[number];
export type ShakeName = 'light' | 'medium' | 'strong' | 'extreme';
type Row<V> = { on: boolean; level: JuiceLevel; levels: Record<JuiceLevel, V> };
/** 맞는 순간의 크기 3단계([전투] 다듬기 2026-11-16 ⚑ — arenaJuice.json tiers): 약 = 기본 공격·액티브 · 강 = 궁극기 적중 · 큼 = 연계·쓸어버림·구해 주기·차단·결정타(한 판에 bigMax 번까지). */
export type JuiceTiers = {
  on: boolean; bigMax: number; bigReserve: number; bigGapSec: number; sweepMin: number; lead: boolean;
  stagger: { debrisMs: number; numberMs: number; knockAfterStop: boolean };
  weak: { pitch: number; dmgLow: number; dmgHigh: number; lowPitch: number; highPitch: number };
  zoom: { on: boolean; k: number; inSec: number; holdSec: number; outSec: number; pull: number };
};
export type JuiceTier = 'strong' | 'big';
export type JuiceData = {
  tiers: JuiceTiers;
  order: JuiceKey[];
  hitStop: Row<{ ultMs: number; comboMs: number }> & { maxMs: number; fullSpeed: number };
  flash: Row<{ ms: number; white: number }>;
  knockback: Row<{ dist: number; backSec: number }> & { outFrac: number };
  sound: Row<{ pitch: number; gain: number }>;
  shake: Row<{ ult: ShakeName; combo: ShakeName; finisher: ShakeName }>;
  debris: Row<{ ult: number; combo: number; dmgScale: number }> & { finisherMul: number; lifeSec: number; speed: number; up: number; gravity: number; size: number; height: number; colors: Record<BlastKind, string> };
  shockwave: Row<{ radius: number; sec: number; slow: number; slowSec: number; bigMul: number }> & { comboMul: number; width: number; height: number; maxSlowSec: number; colors: Record<BlastKind, string> };
};
export const JUICE_DATA = juiceJson as unknown as JuiceData;

/** 조절 창이 바꾸는 것(효과마다 켬/끔 · 세기) — 브라우저에 기억하는 모양. */
export type JuiceState = Record<JuiceKey, { on: boolean; level: JuiceLevel }>;
/** 기억 열쇠(localStorage) — 모양이 바뀌면 끝 번호를 올린다. */
export const JUICE_STORE_KEY = 'epos-arena-juice-v1';

/** 처음 값(설정 파일의 on·level 그대로). */
export function juiceDefault(D: JuiceData = JUICE_DATA): JuiceState {
  const out = {} as JuiceState;
  for (const k of JUICE_KEYS) out[k] = { on: !!D[k].on, level: D[k].level };
  return out;
}
/** 전부 끔(주소 ?juice=0 — 비교용): 세기는 처음 값 그대로. */
export function juiceAllOff(D: JuiceData = JUICE_DATA): JuiceState {
  const out = juiceDefault(D);
  for (const k of JUICE_KEYS) out[k].on = false;
  return out;
}
/** 기억된 값(무엇이든) → 상태: 효과마다 on 이 참·거짓이고 level 이 약·중·강이면 그 값, 아니면 처음 값. */
export function parseJuice(raw: unknown, D: JuiceData = JUICE_DATA): JuiceState {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}, out = juiceDefault(D);
  for (const k of JUICE_KEYS) {
    const r = o[k] && typeof o[k] === 'object' ? o[k] as Record<string, unknown> : {};
    if (typeof r.on === 'boolean') out[k].on = r.on;
    if ((JUICE_LEVELS as readonly unknown[]).includes(r.level)) out[k].level = r.level as JuiceLevel;
  }
  return out;
}
/** 지금 세기의 값(꺼져 있으면 null) — 효과 하나. */
export function juiceRow<K extends JuiceKey>(D: JuiceData, S: JuiceState, key: K): JuiceData[K]['levels'][JuiceLevel] | null {
  return S[key].on ? D[key].levels[S[key].level] : null;
}

// ── 표현용 난수(시뮬 난수와 따로 — 피치·파편 흩어짐) ──
/** 작은 난수기(mulberry32): 같은 씨앗 = 같은 차례. 시뮬의 world.rng 와 아무 상관이 없다. */
export class JuiceRng {
  private s: number;
  constructor(seed = 20261106) { this.s = seed >>> 0; }
  /** 0 이상 1 미만 */
  next(): number {
    this.s = (this.s + 0x6D2B79F5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** −1 이상 1 미만 */
  signed(): number { return this.next() * 2 - 1; }
}
/** 피치 배율: 1 ± spread(예: 0.06 → 0.94~1.06). */
export function juicePitch(rng: JuiceRng, spread: number): number { return 1 + rng.signed() * Math.max(0, spread); }

// ── 적중 가르기(이벤트 → 필살기 적중 · 연계 적중 · 결정타) ──
export type BlastKind = 'ult' | 'combo' | 'finisher';
/** 맞은 기사 하나(필살기 타격 hit kind deputy 한 건) — kind = 필살기 / 연계 */
export type JuiceHit = { t: number; kind: 'ult' | 'combo'; src: number; dst: number; dmg: number };
/** 터진 자리 하나(히트 스톱·흔들림·파동·소리의 단위): by = 때린 기사 · x·z = 터진 자리(시뮬 좌표) · list = 그 한 방에 맞은 기사들 · victim = 결정타에 쓰러진 적(그 밖엔 −1) */
export type JuiceBlast = { t: number; kind: BlastKind; by: number; x: number; z: number; list: JuiceHit[]; victim: number; /** 크기 단계(잇기 층이 «큼» 몫을 보고 넣는다 — 없으면 종류대로: 연계·결정타 = 큼 · 궁극기 = 강) */ tier?: JuiceTier };
/** 이 터진 자리의 값 칸(7줄의 ult / combo / finisher): 결정타는 늘 finisher · 큼 = combo 값 · 강 = ult 값. */
export function blastVal(b: JuiceBlast): BlastKind { return b.kind === 'finisher' ? 'finisher' : (b.tier ?? (b.kind === 'combo' ? 'big' : 'strong')) === 'big' ? 'combo' : 'ult'; }
/** 세기 순위(같은 프레임에 겹치면 가장 센 하나만 소리·흔들림·파동): 결정타 3 · 큼 2 · 강 1. */
export function blastRank(b: JuiceBlast): number { const v = blastVal(b); return v === 'finisher' ? 3 : v === 'combo' ? 2 : 1; }
/** 이번 프레임의 «가장 센 하나»(같으면 먼저 온 것) — 없으면 null. */
export function leadBlast(blasts: readonly JuiceBlast[]): JuiceBlast | null { let best: JuiceBlast | null = null; for (const b of blasts) if (!best || blastRank(b) > blastRank(best)) best = b; return best; }

/** «큼» 몫(한 판에 bigMax 번까지 — 순수 · 시각 = 시뮬 틱): 결정타가 아닌 큼은 bigMax − bigReserve 번까지(결정타 몫을 남겨 둔다) ·
 *  gapTicks 안에 이어진 요청은 같은 장면(앞 요청의 답을 그대로 — 연계 적중 + 그 배너 + 쓸어버림이 한 번으로) · 꺼져 있으면(on = false) 늘 허락(옛 방식). */
export class BigBudget {
  used = 0;
  /** 허락한 큼(시험·결과 창용): 틱 · 까닭 */
  log: { t: number; why: string }[] = [];
  /** 몫이 없어 낮춘 요청 수 */
  denied = 0;
  private lastT = -999999; private lastOk = false;
  readonly on: boolean; readonly max: number; readonly reserve: number; readonly gapTicks: number;
  constructor(on: boolean, max: number, reserve: number, gapTicks: number) { this.on = on; this.max = Math.max(0, max); this.reserve = Math.max(0, Math.min(reserve, this.max)); this.gapTicks = Math.max(0, gapTicks); }
  begin(): void { this.used = 0; this.log = []; this.denied = 0; this.lastT = -999999; this.lastOk = false; }
  take(t: number, why: string, finisher = false): boolean {
    if (!this.on) return true;
    if (t - this.lastT <= this.gapTicks && t >= this.lastT && !finisher) return this.lastOk;
    const ok = this.used < (finisher ? this.max : this.max - this.reserve);
    if (ok) { this.used++; this.log.push({ t, why }); } else this.denied++;
    this.lastT = t; this.lastOk = ok;
    return ok;
  }
}
/** 약(기본 공격·액티브)의 소리 높낮이: 피해가 작으면 높고 가볍게 → 크면 낮고 묵직하게 + 조금 흔들기(표현용 난수). */
export function weakPitch(W: JuiceTiers['weak'], dmg: number, rng: JuiceRng): number {
  const p = Math.min(1, Math.max(0, (dmg - W.dmgLow) / Math.max(0.001, W.dmgHigh - W.dmgLow)));
  return (W.lowPitch + (W.highPitch - W.lowPitch) * p) * (1 + rng.signed() * Math.max(0, W.pitch));
}
/** 큼의 짧은 당김(0 = 평소 · 1 = 가장 가까이): age(초 — 실제 시간) inSec 에 들어가 holdSec 머물고 outSec 에 돌아온다. */
export function zoomAmount(Z: JuiceTiers['zoom'], age: number): number {
  if (!(age >= 0)) return 0;
  if (age < Z.inSec) return Z.inSec > 0 ? age / Z.inSec : 1;
  if (age < Z.inSec + Z.holdSec) return 1;
  const o = age - Z.inSec - Z.holdSec; if (o >= Z.outSec || Z.outSec <= 0) return 0;
  const r = 1 - o / Z.outSec; return r * r;
}
export type JuiceOut = { hits: JuiceHit[]; blasts: JuiceBlast[] };

/** 이벤트 순서 약속(시뮬 — arenaMoments.ts 머리말과 같다): 스매싱 = 타격(hit) … → ultLand → enemyUltEnd → [따라 찍기: 타격(호응 기사) … → combo(follow)] / [넓히기: combo(widen)] ·
 *  관통 돌진 = 타격 → dashHit(맞을 때마다) … → 종점 타격 … → dashEnd · 쓰러짐(death)은 동시 묶음 끝.
 *  가르기: 필살기 타격(hit kind deputy)을 때린 기사별로 모아 두었다가 — ultLand·dashHit·dashEnd 가 오면 «필살기 적중» · combo(follow, by = 그 기사)가 오면 «연계 적중» ·
 *  combo(widen)이 오면 같은 틱 그 필살기 착탄을 «연계 적중»으로 올린다(넓힌 내려찍기 = 연계기) · 틱이 끝날 때까지 주인을 못 찾은 타격은 필살기 적중(안전망).
 *  결정타 = 적 팀(1) 기사가 모두 쓰러지게 한 death 한 건(판당 1번 — 내 팀이 전멸한 판·시간 판정 판엔 없다 ⚑C). */
export class JuiceModel {
  /** 결정타 틱(−1 = 아직 없음) · 쓰러진 적 · 때린 기사 */
  finisherAt = -1; finisherVictim = -1; finisherBy = -1;
  /** 지금까지 가른 수(시험·기록용) */
  counts: Record<BlastKind, number> = { ult: 0, combo: 0, finisher: 0 };
  private team = new Map<number, 0 | 1>();
  private foesLeft = 0;

  /** 새 판: 기사 명단(팀)과 살아 있는 적 수. */
  begin(w: World): void {
    this.finisherAt = -1; this.finisherVictim = -1; this.finisherBy = -1; this.counts = { ult: 0, combo: 0, finisher: 0 };
    this.team.clear(); this.foesLeft = 0;
    for (const u of arenaKnights(w)) { this.team.set(u.id, u.team); if (u.team === 1 && u.state !== 'dead') this.foesLeft++; }
  }

  /** 이번 프레임 이벤트(순서 그대로) → 맞은 기사들 · 터진 자리들. pos = 기사의 지금 자리(읽기만 — 관통 돌진·결정타의 터진 자리). */
  feed(events: readonly SimEvent[], pos: (id: number) => { x: number; z: number }): JuiceOut {
    const hits: JuiceHit[] = [], blasts: JuiceBlast[] = [];
    let tick = -1;
    const pend = new Map<number, JuiceHit[]>(), lastUlt = new Map<number, JuiceBlast>();
    const take = (src: number): JuiceHit[] => { const l = pend.get(src) ?? []; pend.delete(src); return l; };
    const blast = (t: number, kind: 'ult' | 'combo', by: number, x: number, z: number, list: JuiceHit[]): JuiceBlast | null => {
      if (!list.length) return null;
      for (const h of list) { h.kind = kind; hits.push(h); }
      const b: JuiceBlast = { t, kind, by, x, z, list, victim: -1 }; blasts.push(b); this.counts[kind]++; return b;
    };
    const flush = (): void => {
      for (const [src, list] of pend) { let x = 0, z = 0; for (const h of list) { const p = pos(h.dst); x += p.x; z += p.z; } blast(tick, 'ult', src, x / list.length, z / list.length, list); }
      pend.clear(); lastUlt.clear();
    };
    for (const e of events) {
      if (e.t !== tick) { flush(); tick = e.t; }
      if (e.type === 'hit') {
        if (e.kind !== 'deputy') continue;
        const l = pend.get(e.src) ?? []; l.push({ t: e.t, kind: 'ult', src: e.src, dst: e.dst, dmg: e.dmg }); pend.set(e.src, l);
      } else if (e.type === 'ultLand') { const b = blast(e.t, 'ult', e.id, e.x, e.z, take(e.id)); if (b) lastUlt.set(e.id, b); }
      else if (e.type === 'dashHit') { const p = pos(e.target); blast(e.t, 'ult', e.id, p.x, p.z, take(e.id)); }
      else if (e.type === 'dashEnd') blast(e.t, 'ult', e.id, e.x, e.z, take(e.id));
      else if (e.type === 'combo') {
        if (e.kind === 'follow') blast(e.t, 'combo', e.by, e.x, e.z, take(e.by));
        else { const b = lastUlt.get(e.id); if (b && b.kind === 'ult') { b.kind = 'combo'; for (const h of b.list) h.kind = 'combo'; this.counts.ult--; this.counts.combo++; } }
      } else if (e.type === 'death') {
        if (this.team.get(e.id) !== 1) continue;
        this.team.delete(e.id); this.foesLeft--;
        if (this.foesLeft === 0 && this.finisherAt < 0) {
          const p = pos(e.id);
          this.finisherAt = e.t; this.finisherVictim = e.id; this.finisherBy = e.by; this.counts.finisher++;
          blasts.push({ t: e.t, kind: 'finisher', by: e.by, x: p.x, z: p.z, list: [], victim: e.id });
        }
      }
    }
    flush();
    return { hits, blasts };
  }
}

// ── 시뮬 쪽으로 가는 단 하나: 히트 스톱 길이(틱 공급만 멈춤 ★5) ──
/** 이번 프레임에 걸 히트 스톱(초 — 실제 시간): 터진 자리들 가운데 가장 긴 것 하나(쌓지 않는다) · maxMs 로 자름 · 배속이 fullSpeed 를 넘으면 그만큼 줄임(4배 = 절반 · 8배 = 1/4).
 *  결정타는 판이 끝난 뒤라 멈출 틱이 없다(슬로 모션이 대신 — juiceSlow). 히트 스톱이 꺼져 있으면 0. */
export function juiceStopSec(D: JuiceData, S: JuiceState, blasts: readonly JuiceBlast[], speed = 1): number {
  const v = juiceRow(D, S, 'hitStop'); if (!v) return 0;
  let ms = 0;
  for (const b of blasts) if (b.kind !== 'finisher') ms = Math.max(ms, blastVal(b) === 'combo' ? v.comboMs : v.ultMs);
  ms = Math.min(ms, D.hitStop.maxMs) / Math.max(1, speed / Math.max(0.01, D.hitStop.fullSpeed));
  return ms / 1000;
}
/** 결정타 슬로 모션(화면 시계만 — 판이 끝난 뒤라 시뮬과 무관): scale = 화면 시계 배율 · sec = 실제 시간(배속과 무관 · maxSlowSec 로 자름). 쇼크웨이브 줄이 꺼져 있으면 null. */
export function juiceSlow(D: JuiceData, S: JuiceState): { scale: number; sec: number } | null {
  const v = juiceRow(D, S, 'shockwave'); if (!v) return null;
  return { scale: Math.min(1, Math.max(0.05, v.slow)), sec: Math.min(D.shockwave.maxSlowSec, Math.max(0, v.slowSec)) };
}

// ── 그림만 움직이는 값(순수) ──
/** 넉백 그림 밀림(월드유닛): age(초) 0 → outFrac·backSec 까지 빠르게 dist 로 밀려났다가 backSec 에 제자리(0). 범위 밖은 0 — 시뮬 좌표는 안 바뀐다. */
export function knockOffset(age: number, dist: number, backSec: number, outFrac: number): number {
  if (!(age >= 0) || age >= backSec || backSec <= 0) return 0;
  const out = backSec * Math.min(0.9, Math.max(0.05, outFrac));
  if (age < out) { const a = 1 - age / out; return dist * (1 - a * a); }
  const b = 1 - (age - out) / (backSec - out);
  return dist * b * b;
}
/** 하얀 번쩍임(0~1): 앞 절반은 그대로 · 뒤 절반에 스르르 꺼짐. */
export function flashWhite(age: number, sec: number, white: number): number {
  if (!(age >= 0) || age >= sec || sec <= 0) return 0;
  const half = sec * 0.5;
  return age < half ? white : white * (1 - (age - half) / half);
}
/** 밀리는 방향(단위 벡터): 터진 자리 → 맞은 기사 · 너무 가까우면 때린 기사 → 맞은 기사 · 그것도 겹치면 오른쪽(+x). */
export function knockDir(cx: number, cz: number, ax: number, az: number, vx: number, vz: number): { x: number; z: number } {
  let dx = vx - cx, dz = vz - cz, d = Math.sqrt(dx * dx + dz * dz);
  if (d < 0.2) { dx = vx - ax; dz = vz - az; d = Math.sqrt(dx * dx + dz * dz); }
  return d < 0.01 ? { x: 1, z: 0 } : { x: dx / d, z: dz / d };
}

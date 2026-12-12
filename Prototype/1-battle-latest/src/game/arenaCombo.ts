// 아레나 연계 연출 판정(9단계 2026-11-06 — 제제 확정 «필살기·연계기 트리거 발동 → 호응 → 결과 화면 노출까지 한 줄로»). 순수(DOM 없음 — Node 시험).
//   필살기(내 기사) = 화면 왼쪽 위 «컷인»(기사 포트레이트 + 금색 띠 + 그 기사 말 한 줄) — 예고 시작(enemyUlt)에 들어와 발동 뒤 holdSec 까지.
//   호응(combo 이벤트) = 호응한 기사의 포트레이트가 «참여 순서대로» 컷인 아래에 쌓인다 + 연계 전용 말 한 줄(성향마다 1줄 — 문구 표 combo.speech) + 두 기사 사이 금색 끈 + 금색 섬광.
//   두 층: 특화 짝(special — 전용 이름 배너 · 전용 말 · 전용 연출: v0 = 검 기사 필살기 → 마법 기사 «넓히기» = 조준점의 원이 금색 → 마법 색으로 번지며 커진다) / 범용(«연계!» — 따라 찍기).
//   배너는 손맛 배너와 같은 대기열(한 번에 하나 — 8단계 규칙)로 나간다.
//   결과 창 재료: 연계 횟수(호응이 붙은 필살기 수 — 호응 기사가 둘이어도 1회 ⚑C) · 연계 장면 목록(결정적 장면 맨 위).
// 시간 = 시뮬 틱(★6 전투 표현 — 정지 때 같이 멈춤). 시뮬은 읽기만(★9).
import type { SimEvent, World } from '../sim/types.ts';
import { arenaKnights, dispositionName } from '../sim/arena.ts';
import { secToTicks } from '../sim/time.ts';
import { knightName } from './arenaStats.ts';
import { fillKo, type ArenaText } from './arenaText.ts';

/** 화면 값(DEFAULT_VIEW.arena.combo): 컷인이 발동 뒤 남는 초 · 끊겼을 때 남는 초 · 말풍선 초(제제 «4초 유지») · 금색 끈 초 · 섬광 초 · 내 팀만 컷인(적 필살기는 기존 예고 표식만) */
export type ComboLook = { holdSec: number; brokenSec: number; speechSec: number; tetherSec: number; flashSec: number; team: number };
export type CutinRow = { key: string; id: number; role: 'ult' | 'combo'; team: 0 | 1; name: string; icon: string; color: string; line: string; skill: string; special: string; broken: boolean };
/** follow = 따라 찍기에 맞은 수(−1 = 따라 찍기 없음) · widen = 넓혀서 더 맞은 수(−1 = 넓히기 없음) */
export type ComboScene = { t: number; a: number; b: number[]; special: string; skill: string; follow: number; widen: number };
export type ComboBanner = { icon: string; title: string; sub: string; team: number; special: boolean };
/** kind = 필살기를 쓴 기사의 말(ult) / 호응한 기사의 연계 전용 말(combo) */
export type ComboSay = { id: number; team: 0 | 1; line: string; ticks: number; kind: 'ult' | 'combo' };
/** kind = 호응 동작(따라 찍기 / 넓히기) · radius = 따라 찍기 범위 / 넓힌 범위 · base = 넓히기 전 범위(넓히기일 때만 — 원이 base → radius 로 커진다) */
export type ComboTether = { a: number; b: number; x: number; z: number; from: number; until: number; special: boolean; kind: 'follow' | 'widen'; radius: number; base: number };
export type ComboOut = { says: ComboSay[]; banners: ComboBanner[]; flash: boolean };

/** 결과 창 «결정적 장면» 차례(순수): 연계 장면이 맨 위(시간 순) → 그 밖의 장면(시간 순) · 모두 max 개까지(연계 장면이 max 를 넘으면 앞의 것부터). */
export function scenesComboFirst<A, B>(combos: readonly A[], others: readonly B[], max: number): (A | B)[] {
  const out: (A | B)[] = [...combos.slice(0, Math.max(0, max))];
  for (const o of others) { if (out.length >= max) break; out.push(o); }
  return out;
}

type Who = { name: string; disp: string; dispLabel: string; team: 0 | 1; icon: string; color: string };

export class ComboTracker {
  readonly text: ArenaText; readonly look: ComboLook;
  /** 지금 컷인 줄(맨 위 = 필살기를 쓴 기사 · 아래 = 호응한 기사, 참여 순서) · 닫히는 틱(−1 = 닫힘 · Infinity = 예고 중) */
  rows: CutinRow[] = []; until = -1;
  /** 기다리는 다음 컷인(앞 컷인이 발동 뒤 남아 있는 동안 같은 팀의 다음 필살기 예고가 시작됐을 때 — 앞 것이 내려가면 올라온다. 같은 틱에 «검 기사 발동 → 창 기사 예고 시작»이 흔하다) */
  private next: CutinRow | null = null;
  tethers: ComboTether[] = [];
  /** 연계 장면(시간 순) — 결과 창 */
  scenes: ComboScene[] = [];
  /** 마지막 섬광 틱(−1 없음) · 지금까지 섬광 수(시험용) */
  flashAt = -1; flashes = 0;
  private who = new Map<number, Who>();
  /** 기사 id → 연계 말을 한 틱(그 말풍선이 떠 있는 동안엔 자기 필살기 말로 덮지 않는다 — 호응 직후 같은 틱에 자기 예고가 시작되는 일이 흔하다) */
  private saidCombo = new Map<number, number>();
  private skills = new Map<string, string>();
  constructor(text: ArenaText, look: ComboLook) { this.text = text; this.look = look; }

  begin(w: World): void {
    const T = this.text;
    this.rows = []; this.until = -1; this.next = null; this.tethers = []; this.scenes = []; this.flashAt = -1; this.flashes = 0; this.who.clear(); this.skills.clear(); this.saidCombo.clear();
    for (const u of arenaKnights(w)) {
      const d = dispositionName(w.rules, u.disp), mon = w.rules.unitTypes[u.type].monster;
      this.who.set(u.id, { name: knightName(w, u), disp: d, dispLabel: w.rules.dispositions?.[d]?.label ?? d, team: u.team, icon: (mon ? T.monsters[mon]?.icon : T.types[u.type]?.icon) ?? 'sword', color: T.dispositions[d]?.color ?? '#888' });
    }
    for (const k of w.rules.deputy.skills) this.skills.set(k.id, k.name ?? k.id);
  }
  /** 연계 횟수 = 호응이 붙은 필살기 수. */
  get count(): number { return this.scenes.length; }
  /** 연계 이름(특화 짝 = 전용 이름 · 범용 = «연계»). */
  comboName(special: string): string { const C = this.text.combo; return C.special[special]?.name ?? C.generic.name; }
  /** 연계 장면 한 줄 글(기록 줄·결과 창). */
  sceneText(s: ComboScene): string {
    const C = this.text.combo, a = this.who.get(s.a), b = s.b.map(id => this.who.get(id)?.name ?? '?').join(' · ');
    const what = [s.widen >= 0 ? fillKo(C.whatWiden, { n: s.widen }) : '', s.follow >= 0 ? fillKo(C.whatFollow, { n: s.follow }) : ''].filter(Boolean).join(' · ');
    return fillKo(C.scene, { a: a?.name ?? '?', b, name: this.comboName(s.special), skill: this.skills.get(s.skill) ?? s.skill, what });
  }
  /** 지금 보일 컷인 줄(닫혔으면 빈 목록). 앞 컷인이 내려갔으면 기다리던 다음 컷인을 올린다. */
  visible(tick: number): CutinRow[] {
    if (this.next && !(this.until >= 0 && tick <= this.until)) this.promote();
    return this.until >= 0 && tick <= this.until ? this.rows : [];
  }
  private promote(): void { if (!this.next) return; this.rows = [this.next]; this.until = Infinity; this.next = null; }
  /** 지금 보일 금색 끈. */
  liveTethers(tick: number): ComboTether[] { return this.tethers.filter(t => tick >= t.from && tick <= t.until); }
  /** 섬광이 켜져 있나. */
  flashing(tick: number): boolean { return this.flashAt >= 0 && tick - this.flashAt >= 0 && tick - this.flashAt <= secToTicks(this.look.flashSec); }

  private row(id: number, role: 'ult' | 'combo', line: string, skill: string, special: string): CutinRow | null {
    const k = this.who.get(id); if (!k) return null;
    return { key: `${role}:${id}`, id, role, team: k.team, name: k.name, icon: k.icon, color: k.color, line, skill, special, broken: false };
  }

  /** 이번 프레임 이벤트(순서 그대로) → 말풍선 · 배너 · 섬광. */
  feed(w: World, events: readonly SimEvent[]): ComboOut {
    const T = this.text, C = T.combo, L = this.look, out: ComboOut = { says: [], banners: [], flash: false };
    const mine = (id: number) => { const k = this.who.get(id); return !!k && (L.team < 0 || k.team === L.team); };
    const flash = (t: number) => { this.flashAt = t; this.flashes++; out.flash = true; };
    const sayT = secToTicks(L.speechSec);
    for (const e of events) {
      if (e.type === 'enemyUlt') {
        if (!mine(e.id)) continue;
        const k = this.who.get(e.id)!, line = T.speech[k.disp]?.ult ?? '', r = this.row(e.id, 'ult', line, this.skills.get(e.skill) ?? e.skill, '');
        if (!r) continue;
        const said = this.saidCombo.get(e.id);
        if (line && !(said !== undefined && e.t - said < sayT)) out.says.push({ id: e.id, team: k.team, line, ticks: sayT, kind: 'ult' });
        // 앞 컷인이 발동 뒤 남아 있는 중(호응 포트레이트를 읽을 시간)이면 기다렸다가 올린다 · 아니면 바로
        if (this.rows.length && this.until !== Infinity && this.until >= e.t) this.next = r; else { this.rows = [r]; this.until = Infinity; this.next = null; }
      } else if (e.type === 'enemyUltEnd') {
        if (!mine(e.id)) continue;
        if (this.next && this.next.id === e.id) this.promote();
        if (!this.rows.length || this.rows[0].id !== e.id) continue;
        if (e.reason === 'cast') this.until = e.t + secToTicks(L.holdSec);
        else { this.rows[0].broken = true; this.until = e.t + secToTicks(L.brokenSec); }
      } else if (e.type === 'ultLand') { if (mine(e.id)) flash(e.t); }
      else if (e.type === 'dashEnd') { if (e.d === -1 && mine(e.id)) flash(e.t); }
      else if (e.type === 'combo') {
        if (!mine(e.id)) continue;
        const a = this.who.get(e.id)!, b = this.who.get(e.by); if (!b) continue;
        // 컷인: 필살기 줄이 없으면(관통 돌진은 예고 끝 = 출발이라 줄이 남아 있다 — 안전망) 새로 연다
        if (this.next && this.next.id === e.id) this.promote();
        if (!this.rows.length || this.rows[0].id !== e.id || this.until < e.t) { const r0 = this.row(e.id, 'ult', T.speech[a.disp]?.ult ?? '', this.skills.get(e.skill) ?? e.skill, ''); this.rows = r0 ? [r0] : []; }
        // 연계 전용 말: 특화 짝이면 그 짝의 전용 말, 아니면 성향마다 한 줄
        const line = C.special[e.special]?.speech || C.speech[b.disp] || C.speechDefault, r = this.row(e.by, 'combo', line, e.kind === 'widen' ? C.widen : C.follow, e.special);
        if (r && !this.rows.some(x => x.key === r.key)) this.rows.push(r);
        this.until = e.t + secToTicks(L.holdSec);
        out.says.push({ id: e.by, team: b.team, line, ticks: sayT, kind: 'combo' }); this.saidCombo.set(e.by, e.t);
        const wm = w.rules.arena?.combo?.widenMul ?? 1;
        this.tethers.push({ a: e.id, b: e.by, x: e.x, z: e.z, from: e.t, until: e.t + secToTicks(L.tetherSec), special: !!e.special, kind: e.kind, radius: e.radius, base: e.kind === 'widen' && wm > 0 ? e.radius / wm : e.radius });
        flash(e.t);
        // 장면: 같은 틱·같은 필살기의 호응은 한 장면(연계 1회)으로 묶는다 — 특화 짝 이름이 있으면 그것
        const last = this.scenes[this.scenes.length - 1];
        const add = (s: ComboScene) => { if (e.kind === 'widen') s.widen = Math.max(0, s.widen) + e.hits; else s.follow = Math.max(0, s.follow) + e.hits; };
        if (last && last.t === e.t && last.a === e.id) { last.b.push(e.by); add(last); if (!last.special && e.special) last.special = e.special; }
        else {
          const s: ComboScene = { t: e.t, a: e.id, b: [e.by], special: e.special, skill: e.skill, follow: -1, widen: -1 }; add(s); this.scenes.push(s);
          const sp = C.special[e.special], g = C.generic;
          out.banners.push({ icon: sp?.icon ?? g.icon, title: sp?.title ?? g.title, sub: fillKo(sp?.sub ?? g.sub, { a: a.name, b: b.name }), team: a.team, special: !!sp });
        }
      }
    }
    if (this.tethers.length > 8) this.tethers = this.tethers.slice(-8);
    return out;
  }
}

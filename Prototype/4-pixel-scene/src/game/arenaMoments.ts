// 아레나 «손맛 순간» 감지(v0 화면 2단계 — 경험 대장 2-7 J-1 «필살기가 전술의 의도에 맞게 터지는 순간»): 시뮬이 이미 내는 이벤트만 읽는다(순수 — Node 시험).
//   ⓐ 쓸어버림(sweep) = 필살기 한 번(예고 시작 enemyUlt → 스매싱 착탄 ultLand / 관통 돌진 끝 dashEnd·dashCancel)에 맞힌 적(필살기 타격 hit kind deputy 의 서로 다른 대상)이 sweepMin 명 이상.
//   ⓑ 차단(break) = 적 필살기를 끊음(ultBreak — by 가 끊은 기사).
//   ⓒ 구했다(save) — ⚑C 정의(클로드 — 제제 확인 전): 적 E 의 지금 표적(마지막 intent 이벤트의 target)이 체력 saveHp(20%) 이하로 살아 있는 아군 A 일 때,
//       A 의 다른 아군 S 가 E 를 막음 = ① E 를 쓰러뜨림(death by S) ② E 의 필살기를 끊음(ultBreak by S) ③ E 를 그로기로 만듦(그 틱 «그로기 → S 의 타격» 순서) ④ S 의 필살기가 E 에 맞음(hit kind deputy).
//       ④ 는 스위치(saveByUlt — 기본 끔, 검토 반영 2026-11-02: 피해·밀림뿐이라 E 를 못 멈춰 «구했다!» 직후 A 가 3초 안에 쓰러진 경우가 31% — 대장 J-1 «막아 살림»과 어긋남. 그로기로 멈춘 필살기는 ③ 으로 센다).
//       A 의 체력이 이미 0 이하면(같은 틱 동시 묶음에서 A 도 맞아 쓰러짐 — 쓰러짐 이벤트는 묶음 끝에 온다) «구했다»가 아니다(검토 반영: 쓰러진 아군에게 «구했다!»가 떴음).
//       화면 강조(배너·멈춤·기록 줄)는 그 순간 바로(«와, 살렸네») · 결과 창 «결정적 장면»은 A 가 그 뒤 saveSurviveSec(5초) 넘게 살아 있거나 판이 끝날 때까지 살아남은 것만(ok).
//       같은 A 를 saveGapSec(3초) 안에 다시 구한 것은 한 번으로 센다. A 의 체력 = 최대 체력 − 받은 피해 합(hit.dmg — 아레나엔 회복 없음).
//   그 밖에 «이긴 이유»의 재료: 첫 격파(첫 death) · 처음 물러선 때(retreat start — 끝까지 살아남았나는 결과 표의 쓰러짐으로).
// 이벤트 순서 약속(시뮬): 스매싱 = 타격(hit) → ultLand → enemyUltEnd(cast) · 관통 돌진 = enemyUltEnd(cast) → dashStart → 타격 … → dashEnd · 시전 차단 = 타격 → 그로기 → ultBreak · 동시 묶음의 쓰러짐(death)은 묶음 끝(시뮬 보고서 10-5).
import type { SimEvent, World } from '../sim/types.ts';
import { arenaKnights } from '../sim/arena.ts';
import { secToTicks } from '../sim/time.ts';
import type { MomentKind } from './arenaText.ts';

/** 감지 문턱(화면 값 — DEFAULT_VIEW.arena.moments) · saveByUlt = «구했다» ④(필살기 명중)도 셈(없으면 끔) */
export type MomentCfg = { sweepMin: number; saveHp: number; saveSurviveSec: number; saveGapSec: number; saveByUlt?: boolean };
/** by = 해낸 기사 · n = 맞힌 적 수(쓸어버림) · foe = 끊긴·막힌 적(차단·구했다) · ally = 구한 아군 · ok = 결과에 쓸 만큼 확인됨(쓸어버림·차단은 늘 참, 구했다는 살아남은 뒤) */
export type Moment = { kind: MomentKind; t: number; team: 0 | 1; by: number; n: number; foe: number; ally: number; ok: boolean };

type K = { team: 0 | 1; maxHp: number; hp: number; alive: boolean; target: number };

export class MomentTracker {
  readonly cfg: MomentCfg;
  /** 감지한 순간 전부(시간 순) */
  list: Moment[] = [];
  /** 첫 격파(없으면 null) */
  firstKill: { t: number; id: number; by: number } | null = null;
  /** 쓰러짐 전부(시간 순 — «진 이유»의 «우리 쪽 첫 쓰러짐») */
  deaths: { t: number; id: number; by: number }[] = [];
  /** 기사 id → 처음 물러서기 시작한 틱 */
  readonly retreatAt = new Map<number, number>();
  private ks = new Map<number, K>();
  /** 필살기 하나(예고 시작 → 착탄·돌진 끝)가 맞힌 적 — 열려 있는 것만 */
  private ult = new Map<number, Set<number>>();
  private pendingSave: { m: Moment; until: number }[] = [];
  private lastSave = new Map<number, number>();
  /** 같은 틱에 «그로기 → 타격»을 기다리는 그로기(그로기 → 그 타격의 주인) */
  private groggy: { id: number; t: number }[] = [];
  private seen = new Set<string>();
  constructor(cfg: MomentCfg) { this.cfg = cfg; }

  /** 새 판: 기사 명단(팀·최대 체력)을 세계에서 읽는다. */
  begin(w: World): void {
    this.list = []; this.firstKill = null; this.deaths = []; this.retreatAt.clear(); this.ks.clear(); this.ult.clear(); this.pendingSave = []; this.lastSave.clear(); this.groggy = []; this.seen.clear();
    for (const u of arenaKnights(w)) { const max = w.rules.unitTypes[u.type].hp; this.ks.set(u.id, { team: u.team, maxHp: max, hp: Math.min(max, u.hp), alive: u.state !== 'dead', target: u.target }); }
  }

  /** 이번 프레임 이벤트(순서 그대로) → 새로 생긴 순간(화면 강조용). */
  feed(events: readonly SimEvent[]): Moment[] {
    const out: Moment[] = [];
    const add = (m: Moment | null) => { if (m) { this.list.push(m); out.push(m); } };
    for (const e of events) {
      this.settle(e.t);
      if (this.groggy.length && this.groggy[0].t < e.t) this.groggy = this.groggy.filter(g => g.t >= e.t);
      if (e.type === 'intent') { const k = this.ks.get(e.id); if (k) k.target = e.target; }
      else if (e.type === 'enemyUlt') { if (this.ks.has(e.id)) this.ult.set(e.id, new Set()); }
      else if (e.type === 'hit') {
        const d = this.ks.get(e.dst), a = this.ks.get(e.src);
        if (d && a && d.team !== a.team) {
          if (e.kind === 'deputy') { this.ult.get(e.src)?.add(e.dst); if (this.cfg.saveByUlt) add(this.trySave(e.src, e.dst, e.t)); }
          const gi = this.groggy.findIndex(g => g.id === e.dst && g.t === e.t);
          if (gi >= 0) { this.groggy.splice(gi, 1); add(this.trySave(e.src, e.dst, e.t)); }
        }
        if (d) d.hp -= e.dmg;
      } else if (e.type === 'groggy') { if (this.ks.has(e.id)) this.groggy.push({ id: e.id, t: e.t }); }
      else if (e.type === 'ultLand' || e.type === 'dashEnd' || e.type === 'dashCancel') add(this.closeUlt(e.id, e.t));
      else if (e.type === 'enemyUltEnd') { if (e.reason !== 'cast') this.ult.delete(e.id); }
      else if (e.type === 'ultBreak') {
        const v = this.ks.get(e.id), b = this.ks.get(e.by); this.ult.delete(e.id);
        this.groggy = this.groggy.filter(g => !(g.id === e.id && g.t === e.t));
        if (v && b && v.team !== b.team) { add({ kind: 'break', t: e.t, team: b.team, by: e.by, n: 0, foe: e.id, ally: -1, ok: true }); add(this.trySave(e.by, e.id, e.t)); }
      } else if (e.type === 'death') {
        const v = this.ks.get(e.id); if (!v) continue;
        if (!this.firstKill) this.firstKill = { t: e.t, id: e.id, by: e.by };
        this.deaths.push({ t: e.t, id: e.id, by: e.by });
        add(this.trySave(e.by, e.id, e.t));
        v.alive = false; v.hp = Math.min(v.hp, 0);
        this.pendingSave = this.pendingSave.filter(p => p.m.ally !== e.id);
      } else if (e.type === 'retreat' && e.phase === 'start') { if (!this.retreatAt.has(e.id)) this.retreatAt.set(e.id, e.t); }
    }
    return out;
  }

  /** 판 끝: 아직 확인 못 한 «구했다»는 그 아군이 끝까지 살아 있으면 확인. */
  finish(): void { for (const p of this.pendingSave) if (this.ks.get(p.m.ally)?.alive) p.m.ok = true; this.pendingSave = []; }

  /** 확인 시각이 지난 «구했다»: 그때까지 쓰러지지 않았으면(쓰러지면 death 에서 지움) 확인. */
  private settle(t: number): void {
    if (!this.pendingSave.length) return;
    this.pendingSave = this.pendingSave.filter(p => { if (t < p.until) return true; p.m.ok = true; return false; });
  }

  private closeUlt(id: number, t: number): Moment | null {
    const s = this.ult.get(id); if (!s) return null;
    this.ult.delete(id);
    const k = this.ks.get(id); if (!k || s.size < this.cfg.sweepMin) return null;
    return { kind: 'sweep', t, team: k.team, by: id, n: s.size, foe: -1, ally: -1, ok: true };
  }

  /** S 가 E 를 막은 순간 — E 가 노리던 표적이 체력 문턱 아래 살아 있는 S 의 아군이면 «구했다». */
  private trySave(by: number, foe: number, t: number): Moment | null {
    const s = this.ks.get(by), e = this.ks.get(foe); if (!s || !e || s.team === e.team || !e.alive) return null;
    const A = e.target; if (A < 0 || A === by) return null;
    const a = this.ks.get(A); if (!a || !a.alive || a.hp <= 0 || a.team !== s.team || a.hp > a.maxHp * this.cfg.saveHp) return null;
    const key = `${by}|${foe}|${t}`; if (this.seen.has(key)) return null; this.seen.add(key);
    const last = this.lastSave.get(A); if (last !== undefined && t - last < secToTicks(this.cfg.saveGapSec)) return null;
    this.lastSave.set(A, t);
    const m: Moment = { kind: 'save', t, team: s.team, by, n: 0, foe, ally: A, ok: false };
    this.pendingSave.push({ m, until: t + secToTicks(this.cfg.saveSurviveSec) });
    return m;
  }
}

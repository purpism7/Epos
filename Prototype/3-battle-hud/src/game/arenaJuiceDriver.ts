// 아레나 «게임 쥬스» 잇기(v0 화면 10단계 2026-11-06): 판정(순수 — arenaJuice.ts)을 화면에 잇는다.
//   ① 히트 스톱 = Session.hitStop(틱 공급만 멈춤 ★5) ② 하얀 번쩍임 · ③ 넉백 = Presenter 가 유닛을 그릴 때 물어 간다(UnitFx — 그림만, 시뮬 좌표 그대로)
//   ④ 효과음 = 적중 이벤트가 온 그 프레임에 Sound.play(피치 = 표현용 난수) ⑤ 화면 흔들림 = Presenter.shakeNow(기존 곡선 흔들기 단계)
//   ⑥ 파편 = view/juiceFx.ts Debris · 피해 숫자 꼴 = hitClass ⑦ 쇼크웨이브 = view/juiceFx.ts Shockwaves · 결정타 = 화면 시계만 늦춤(판이 끝난 뒤 — 결과 창을 그동안 미룬다).
// 화면 시계(clock): 실제 시간 × 배율(결정타 슬로) · 사람이 정지(⏸)하면 멈춤. 히트 스톱 중에도 흐른다(멈춘 화면 위에서 번쩍·파편이 움직임).
// 시뮬은 읽기만(★9): 이벤트 · 유닛 자리. world.rng 를 건드리지 않는다(난수 = JuiceRng).
import type { Session } from './session.ts';
import type { World } from '../sim/types.ts';
import type { SceneKit } from './scene.ts';
import type { UnitFx } from './present.ts';
import { Debris, Shockwaves } from '../view/juiceFx.ts';
import { BigBudget, blastVal, flashWhite, JUICE_DATA, JuiceModel, juicePitch, JuiceRng, juiceRow, juiceSlow, juiceStopSec, knockDir, knockOffset, leadBlast, weakPitch, zoomAmount, type BlastKind, type JuiceBlast, type JuiceData, type JuiceState } from './arenaJuice.ts';
import { secToTicks } from '../sim/time.ts';

type Knock = { at: number; x: number; z: number; dist: number; sec: number };
type White = { at: number; sec: number; white: number };
/** 결정타에 쓰러진 적(슬로 모션 동안만 더 그린다): at = 시작(화면 시계) · dur = 슬로가 끝날 때까지의 화면 시계 길이 · x·z = 밀리는 방향 · dist = 밀리는 거리(돌아오지 않는다) */
type Ghost = { id: number; at: number; dur: number; x: number; z: number; dist: number };
/** 결정타 그림 값(코드 안 비율 — 세기는 arenaJuice.json 이 정한다): 쓰러진 적이 밀리는 거리 = 넉백 × pushMul · 뒤로 넘어가는 기울임(라디안) · 번쩍 길이 = 번쩍 × flashMul · «결정타!» 글자 높이 */
const FIN = { pushMul: 4, lean: 1.15, flashMul: 2.5, textUp: 0.7 };

export class ArenaJuice implements UnitFx {
  readonly data: JuiceData;
  /** 조절 창이 바꾸는 값(효과마다 켬/끔 · 세기) — 게임 층(arenaApp)이 넣고 기억한다 */
  state: JuiceState;
  readonly model = new JuiceModel();
  readonly rng = new JuiceRng();
  /** 화면 시계(초) · 그 배율(결정타 슬로 동안 < 1) */
  clock = 0; scale = 1;
  /** 시험·기록용: 이번 판에 건 횟수(히트 스톱 · 번쩍 · 넉백) · 마지막 히트 스톱 길이(초) */
  stats = { stops: 0, flashes: 0, knocks: 0, shakes: 0, debris: 0, pops: 0, waves: 0, bigWaves: 0, slowFrames: 0 };
  /** 크기 단계 집계(시험·기록용 — 효과를 꺼도 센다): 큼 · 강 · 당김 · 같은 프레임에 더 센 것이 있어 조용히 넘긴 자리 */
  tierStats = { bigs: 0, strongs: 0, zooms: 0, quiet: 0 };
  lastStopSec = 0;
  /** 크기 3단계([전투] 다듬기 2026-11-16 — arenaJuice.json tiers): «큼» 몫(한 판 bigMax 번) · 실제 시간 시계(당김 — 결정타 슬로와 무관) · 늦게 터뜨릴 것(파편 +50ms) */
  readonly budget: BigBudget;
  private real = 0; private zoomAt = -9; private zoomX = 0; private zoomZ = 0; private zoomOut = { k: 1, x: 0, z: 0, pull: 0 };
  private later: { at: number; run: () => void }[] = [];
  /** ⑦ 쇼크웨이브(셰이더 고리 풀) · 결정타 슬로가 끝나기까지 남은 실제 시간(초 — 그동안 결과 창을 미룬다) · 그 동안 더 그리는 쓰러진 적 */
  readonly waves: Shockwaves;
  private holdLeft = 0; private fin: Ghost | null = null;
  /** 캡처·시험용 얼리기: freezeOn 종류의 적중이 온 뒤 화면 시계로 freezeAfter 초에 화면을 그대로 세운다(틱 공급도 멈춤 ★5 — 결과 불변 · 결과 창도 미룸). '' = 안 씀(기본) */
  freezeOn: BlastKind | '' = ''; freezeAfter = 0.05; frozen = false;
  private freezeAt = -1;
  /** 시험·기록용: 결정타 슬로가 시작된 판의 틱(−1 없음) · 그때 화면 시계 배율 */
  slowAt = -1; slowScale = 1;
  /** 시험·기록용: 소리를 낸 기록(이름 · 그 적중의 틱 · 피치 배율 · 낸 프레임 번호) · 적중을 받은 기록(종류 · 틱 · 받은 프레임 번호) — 소리는 적중 이벤트가 온 바로 그 프레임에 낸다 */
  soundLog: { name: string; t: number; pitch: number; frame: number }[] = [];
  blastLog: { kind: BlastKind; t: number; frame: number }[] = [];
  private frameNo = 0;
  /** 시험·기록용: 마지막으로 부른 흔들기 단계 */
  lastShake = '';
  /** ⑥ 파편(인스턴스 하나) */
  readonly debris: Debris;
  readonly kit: SceneKit; private host: HTMLElement;
  private knocks = new Map<number, Knock>();   // at 이 아직 안 왔으면(멈춤이 끝나기 전) 밀림 0
  private whites = new Map<number, White>();
  private kinds = new Map<string, 'ult' | 'combo'>();
  private tmp = { x: 0, z: 0 };
  private finText: string;
  constructor(kit: SceneKit, host: HTMLElement, state: JuiceState, finText: string, data: JuiceData = JUICE_DATA) {
    this.kit = kit; this.host = host; this.state = state; this.data = data; this.finText = finText;
    this.debris = new Debris(kit.stage.scene); this.waves = new Shockwaves(kit.stage.scene);
    const T = data.tiers; this.budget = new BigBudget(T.on, T.bigMax, T.bigReserve, secToTicks(T.bigGapSec));
    host.style.setProperty('--juice-num-ms', `${T.on ? T.stagger.numberMs : 0}ms`);
    this.setState(state);
  }
  /** 조절 값 바꾸기(조절 창 · 처음 값으로): 피해 숫자 배율은 CSS 변수(--juice-dmg)로 넘긴다. */
  setState(next: JuiceState): void {
    this.state = next;
    this.host.style.setProperty('--juice-dmg', String(juiceRow(this.data, next, 'debris')?.dmgScale ?? 1));
  }

  /** 새 판(시작 자리): 판정·화면 시계·남은 효과를 비운다. */
  begin(w: World): void {
    this.model.begin(w); this.clock = 0; this.scale = 1; this.lastStopSec = 0;
    this.stats = { stops: 0, flashes: 0, knocks: 0, shakes: 0, debris: 0, pops: 0, waves: 0, bigWaves: 0, slowFrames: 0 }; this.tierStats = { bigs: 0, strongs: 0, zooms: 0, quiet: 0 }; this.lastShake = '';
    this.budget.begin(); this.later = []; this.zoomAt = -9; this.real = 0;
    this.knocks.clear(); this.whites.clear(); this.kinds.clear(); this.debris.clear(); this.waves.clear();
    this.holdLeft = 0; this.fin = null; this.slowAt = -1; this.slowScale = 1; this.frozen = false; this.freezeAt = -1;
    this.soundLog = []; this.blastLog = []; this.frameNo = 0;
  }

  /** 한 프레임(세션이 틱을 돌린 뒤 · 표현 동기화 앞): 이번 프레임 이벤트 → 적중 가르기 → 효과. battle = 전투 단계인가(그 밖엔 아무것도 안 함). */
  frame(s: Session, battle: boolean, realDt: number): void {
    this.kinds.clear();
    const cam = this.kit.stage.camera.quaternion;
    if (!battle) { this.debris.update(this.clock, this.data.debris.gravity); this.waves.update(this.clock, cam); return; }
    const w = s.world; this.frameNo++;
    if (this.frozen) { s.hitStop(1); return; }
    // 결정타 슬로: 실제 시간으로 센다(배속·정지와 무관) — 끝나면 화면 시계가 제 빠르기로 돌아가고 쓰러진 적 그림을 내린다
    if (this.holdLeft > 0) { this.holdLeft -= realDt; this.stats.slowFrames++; if (this.holdLeft <= 0) { this.holdLeft = 0; this.scale = 1; this.fin = null; } }
    this.clock += realDt * (s.paused ? 0 : this.scale); if (!s.paused) this.real += realDt;
    if (this.later.length) { const due = this.later.filter(l => l.at <= this.clock); if (due.length) { this.later = this.later.filter(l => l.at > this.clock); for (const l of due) l.run(); } }
    this.debris.update(this.clock, this.data.debris.gravity); this.waves.update(this.clock, cam);
    if (this.freezeAt >= 0 && this.clock >= this.freezeAt) { this.frozen = true; s.hitStop(1); }
    const out = this.model.feed(s.events, id => w.units[id]);
    for (const h of out.hits) this.kinds.set(`${h.t}:${h.src}:${h.dst}`, h.kind);
    if (!out.blasts.length) return;
    // 크기 단계: 결정타 = 큼(남겨 둔 몫) · 연계 적중 · 여럿을 쓸어버린 궁극기 = 큼 후보(몫이 없으면 강으로 낮춤) · 그 밖의 궁극기 적중 = 강
    const T = this.data.tiers;
    for (const b of out.blasts) {
      if (b.kind === 'finisher') { this.budget.take(b.t, 'finisher', true); b.tier = 'big'; }
      else if (b.kind === 'combo') b.tier = this.budget.take(b.t, 'combo') ? 'big' : 'strong';
      else b.tier = T.on && b.list.length >= T.sweepMin && this.budget.take(b.t, 'sweep') ? 'big' : 'strong';
      if (b.tier === 'big') this.tierStats.bigs++; else this.tierStats.strongs++;
    }
    const stop = juiceStopSec(this.data, this.state, out.blasts, s.speed);
    if (stop > 0) { s.hitStop(stop); this.stats.stops++; this.lastStopSec = stop; }
    // 같은 프레임에 겹치면 가장 센 하나만 소리·흔들림·파동(나머지는 번쩍·밀림·파편만)
    const lead = T.on && T.lead ? leadBlast(out.blasts) : null;
    for (const b of out.blasts) { const loud = !lead || b === lead; if (!loud) this.tierStats.quiet++; this.blast(w, b, loud, stop); }
    if (this.freezeOn && this.freezeAt < 0 && out.blasts.some(b => b.kind === this.freezeOn)) this.freezeAt = this.clock + this.freezeAfter;
  }

  /** 터진 자리 하나 → 화면 흔들림(강한 공격에만 — 필살기·연계 적중 · 결정타) · 맞은 기사마다 번쩍·넉백·파편. */
  private blast(w: World, b: JuiceBlast, loud = true, stopSec = 0): void {
    const D = this.data, S = this.state, fl = juiceRow(D, S, 'flash'), kb = juiceRow(D, S, 'knockback'), sh = juiceRow(D, S, 'shake'), db = juiceRow(D, S, 'debris');
    const a = w.units[b.by], sd = loud ? juiceRow(D, S, 'sound') : null, val = blastVal(b), T = D.tiers, stag = T.on ? T.stagger : null;
    this.blastLog.push({ kind: b.kind, t: b.t, frame: this.frameNo });
    // ④ 효과음: 적중 이벤트가 온 이 프레임에 바로 · 높낮이는 표현용 난수로 조금씩 다르게(소리 끔 단추는 Sound 가 지킨다)
    if (sd) { const name = val === 'finisher' ? 'finisher' : val === 'combo' ? 'comboHit' : 'ultHit', pitch = juicePitch(this.rng, sd.pitch); this.kit.sound.play(name, sd.gain, pitch); this.soundLog.push({ name, t: b.t, pitch, frame: this.frameNo }); }
    if (sh && loud) { this.kit.presenter.shakeNow(sh[val]); this.stats.shakes++; this.lastShake = sh[val]; }
    // 큼에만 짧은 당김(실제 시간 — 흔들림 줄이 꺼져 있으면 없다)
    if (sh && loud && T.on && T.zoom.on && b.tier === 'big') this.zoomTo(b.x, b.z);
    const look = { lifeSec: D.debris.lifeSec, speed: D.debris.speed, up: D.debris.up, gravity: D.debris.gravity, size: D.debris.size, color: parseInt(D.debris.colors[b.kind].slice(1), 16) };
    const rnd = () => this.rng.next();
    const sw = loud ? juiceRow(D, S, 'shockwave') : null;
    if (sw) {
      const big = b.kind === 'finisher', radius = sw.radius * (big ? sw.bigMul : val === 'combo' ? D.shockwave.comboMul : 1);
      // 고리 두께는 반지름이 커져도 같은 굵기로(width = 기본 반지름 대비 비율 — 큰 파동이 뿌연 도넛이 되지 않게)
      this.waves.spawn(b.x, b.z, D.shockwave.height, radius, sw.sec, parseInt(D.shockwave.colors[b.kind].slice(1), 16), D.shockwave.width * sw.radius / Math.max(0.01, radius), this.clock);
      this.stats.waves++; if (big) this.stats.bigWaves++;
    }
    if (b.kind === 'finisher') this.finisher(w, b);
    for (const h of b.list) {
      const v = w.units[h.dst]; if (!v) continue;
      // 겹쳐 쌓는 순서(실제 시간): 0ms 소리·멈춤·번쩍 → +debrisMs 파편 → +numberMs 피해 숫자(CSS --juice-num-ms) · 밀림은 멈춤이 끝난 뒤
      const n = val === 'ult' ? (db?.ult ?? 0) : (db?.combo ?? 0);
      if (db && n > 0) { const vx = v.x, vz = v.z, run = () => this.debris.burst(vx, vz, D.debris.height, n, look, rnd, this.clock); if (stag && stag.debrisMs > 0) this.later.push({ at: this.clock + stag.debrisMs / 1000, run }); else run(); this.stats.debris += n; }
      if (fl) { this.whites.set(h.dst, { at: this.clock, sec: fl.ms / 1000, white: fl.white }); this.stats.flashes++; }
      if (kb) { const d = knockDir(b.x, b.z, a ? a.x : b.x, a ? a.z : b.z, v.x, v.z); this.knocks.set(h.dst, { at: this.clock + (stag?.knockAfterStop ? stopSec : 0), x: d.x, z: d.z, dist: kb.dist, sec: kb.backSec }); this.stats.knocks++; }
    }
  }

  /** 결정타(그 판의 마지막 적을 쓰러뜨린 한 방 — 판은 이미 끝났다): 슬로 모션(화면 시계만 늦춤 · 실제 slowSec 초 동안 결과 창을 미룬다) + 쓰러진 적을 그 동안 더 그려 하얗게 밀려나며 넘어가게 + 파편 + «결정타!» 글자.
   *  슬로는 «쇼크웨이브 · 결정타» 줄, 파편·글자는 «파편 · 피해 숫자» 줄, 번쩍·밀림은 각자 줄을 따른다. */
  private finisher(w: World, b: JuiceBlast): void {
    const D = this.data, S = this.state, v = w.units[b.victim], a = w.units[b.by]; if (!v) return;
    const slow = juiceSlow(D, S), fl = juiceRow(D, S, 'flash'), kb = juiceRow(D, S, 'knockback'), db = juiceRow(D, S, 'debris');
    if (slow && slow.sec > 0) {
      const d = knockDir(a ? a.x : v.x - 1, a ? a.z : v.z, a ? a.x : v.x - 1, a ? a.z : v.z, v.x, v.z);
      this.scale = slow.scale; this.holdLeft = slow.sec; this.slowAt = w.tick; this.slowScale = slow.scale;
      this.fin = { id: v.id, at: this.clock, dur: slow.sec * slow.scale, x: d.x, z: d.z, dist: kb ? kb.dist * FIN.pushMul : 0 };
      if (fl) { this.whites.set(v.id, { at: this.clock, sec: fl.ms / 1000 * FIN.flashMul, white: fl.white }); this.stats.flashes++; }
    }
    if (db) {
      const n = Math.round(db.combo * D.debris.finisherMul);
      this.debris.burst(v.x, v.z, D.debris.height, n, { lifeSec: D.debris.lifeSec, speed: D.debris.speed * 1.3, up: D.debris.up * 1.2, gravity: D.debris.gravity, size: D.debris.size * 1.2, color: parseInt(D.debris.colors.finisher.slice(1), 16) }, () => this.rng.next(), this.clock);
      this.stats.debris += n;
      this.kit.overlays.pop(w.tick, this.kit.stage.project(v.x, v.z, w.rules.unitTypes[v.type].size[1] + FIN.textUp), this.finText, 'lethal juice-fin', true, 1);
    }
  }
  /** 큼의 짧은 당김 시작(터진 자리 쪽으로 — 이미 당기는 중이면 그대로 둔다). */
  private zoomTo(x: number, z: number): void {
    const Z = this.data.tiers.zoom; if (this.real - this.zoomAt < Z.inSec + Z.holdSec + Z.outSec) return;
    this.zoomAt = this.real; this.zoomX = x; this.zoomZ = z; this.tierStats.zooms++;
  }
  /** 읽힘 층의 손맛 순간(구해 주기 · 차단 · 쓸어버림 배너 · 연계 배너)이 «큼»으로 나가도 되나 — 몫을 쓰고, 되면 그 자리로 짧게 당긴다. t = 시뮬 틱. */
  bigMoment(t: number, why: string, x?: number, z?: number): boolean {
    const ok = this.budget.take(t, why);
    if (ok && x !== undefined && z !== undefined && this.data.tiers.on && this.data.tiers.zoom.on && this.state.shake.on) this.zoomTo(x, z);
    return ok;
  }
  /** Presenter 가 카메라를 잡을 때 묻는다: 지금 당김(k = 거리 배율 · x·z = 터진 자리 · pull = 그쪽으로 옮기는 비율) — 없으면 null. */
  zoom(): { k: number; x: number; z: number; pull: number } | null {
    const Z = this.data.tiers.zoom, a = zoomAmount(Z, this.real - this.zoomAt); if (a <= 0) return null;
    const o = this.zoomOut; o.k = 1 + (Z.k - 1) * a; o.x = this.zoomX; o.z = this.zoomZ; o.pull = Z.pull * a; return o;
  }
  /** 약(기본 공격·액티브) 소리의 높낮이 — 피해 크기에 따라 + 조금 흔들기(소리 줄이 꺼져 있으면 1). */
  hitPitch(dmg: number): number { return this.state.sound.on && this.data.tiers.on ? weakPitch(this.data.tiers.weak, dmg, this.rng) : 1; }
  /** 결정타 슬로가 도는 중인가(게임 층이 그동안 결과 창을 미룬다). */
  holding(): boolean { return this.holdLeft > 0 || (this.frozen && this.model.finisherAt >= 0); }

  // ── Presenter 가 유닛을 그릴 때 묻는 것(UnitFx — 그림만) ──
  offset(id: number): { x: number; z: number } | null {
    const f = this.fin;
    if (f && f.id === id) { const p = Math.min(1, Math.max(0, (this.clock - f.at) / Math.max(0.001, f.dur))), d = f.dist * (1 - (1 - p) * (1 - p)); this.tmp.x = f.x * d; this.tmp.z = f.z * d; return this.tmp; }
    const k = this.knocks.get(id); if (!k) return null;
    const age = this.clock - k.at;
    if (age >= k.sec) { this.knocks.delete(id); return null; }
    const d = knockOffset(age, k.dist, k.sec, this.data.knockback.outFrac);
    this.tmp.x = k.x * d; this.tmp.z = k.z * d; return this.tmp;
  }
  white(id: number): number {
    const f = this.whites.get(id); if (!f) return 0;
    const age = this.clock - f.at;
    if (age >= f.sec) { this.whites.delete(id); return 0; }
    return flashWhite(age, f.sec, f.white);
  }
  ghost(id: number): boolean { return !!this.fin && this.fin.id === id; }
  /** 자세 기울임(성향이 움직임으로 읽히게 — 읽힘 층이 넣는다 · 기본 0) */
  extraLean: (id: number) => number = () => 0;
  lean(id: number): number {
    const f = this.fin; if (!f || f.id !== id) return this.extraLean(id);
    const p = Math.min(1, Math.max(0, (this.clock - f.at) / Math.max(0.001, f.dur)));
    return (f.x >= 0 ? 1 : -1) * FIN.lean * Math.sqrt(p);
  }
  hitClass(t: number, src: number, dst: number): string {
    const k = this.kinds.get(`${t}:${src}:${dst}`);
    if (!k || !this.state.debris.on) return '';
    this.stats.pops++;
    return k === 'combo' ? 'juice-combo' : 'juice-ult';
  }
  shakeOn(): boolean { return this.state.shake.on; }
  /** 지금 밀려 있는 기사 수 · 하얗게 번쩍이는 기사 수(시험용) */
  get knockNow(): number { let n = 0; for (const k of this.knocks.values()) if (this.clock - k.at < k.sec) n++; return n; }
  get whiteNow(): number { let n = 0; for (const f of this.whites.values()) if (this.clock - f.at < f.sec) n++; return n; }
}

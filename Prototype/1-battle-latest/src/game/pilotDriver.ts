// 조작의 잇기(조작 다듬기 2026-11-16 — 조작 전용 · 화면만): 입력(스틱·키) → 이동 의도 · 누른 순간의 도형 반응 · 막은 순간의 흰 번쩍과 짧은 멈칫 · 대시 자국 · 조작 카메라.
// 세계를 바꾸지 않는다 · world.rng 를 쓰지 않는다. 시뮬 쪽으로 가는 것은 둘뿐: 명령(Session 의 큐 → 틱에서 소비)과 «틱 공급을 잠깐 멈추는 시간»(Session.hitStop — ★5).
// 두 시계(★6): 누름 반응·카메라·고리 = 실제 시간(정지 중에도 손에 반응) · 막기 이벤트는 시뮬 이벤트에서.
import type { Scene, Camera } from 'three';
import type { Session } from './session.ts';
import type { InputState } from './input.ts';
import type { SoundName } from '../view/sound.ts';
import { PilotFx } from '../view/pilotFx.ts';
import { DT, ticksToSec } from '../sim/time.ts';
import { evadeTicks } from '../sim/systems/evade.ts';
import { blockAt, camStart, camStep, popAt, stickFollow, stickOut, stickRadius, type Cam, type CamState, type PilotFeel } from './pilotFeel.ts';

const hex = (s: string) => parseInt(s.slice(1), 16);
export type PilotKit = { camera: Camera; height: number; sound: { play(name: SoundName, gain?: number, pitch?: number): void } };

export class PilotDriver {
  readonly fx: PilotFx;
  /** 조작 카메라(끄기 스위치 — 조작 판의 «따라보기» 단추 · 주소 ?pcam=0) */
  camOn: boolean;
  private cam: CamState = camStart();
  private clock = 0; private pops: number[] = []; private block = { at: -9, perfect: false }; private trail: { x: number; z: number; at: number }[] = [];
  private aiTrails = new Map<number, { x: number; z: number; at: number }[]>();
  /** AI 대시 이펙트(2026-11-30 셋째 · 제제 3-38 · 주소 ?dashfx=1 · false = 옛 흰 발자국): 대시마다 출발 · 지금(끝) 자리 · 방향 · 계획 거리 · 시작 · 끝난 화면 시각(−1 = 아직 달림) */
  dashFx = false;
  private dashes: { id: number; sx: number; sz: number; ex: number; ez: number; dx: number; dz: number; dist: number; at: number; endAt: number }[] = [];
  /** 확인용: 끝난 대시마다 화면에 그린 길이(= 출발 → 도착 실제 거리) · 그 기사의 민첩 */
  readonly dashLens: { id: number; nimble: number; len: number; sx: number; sz: number; ex: number; ez: number }[] = [];
  private ai = new Map<number, number>(); private handAt = -99; private handK = 0; private pos: { x: number; z: number } | null = null; private mv = { x: 0, z: 0 };
  /** 시험·확인용: 지금까지 막은 수 · 멈칫 수 · 마지막 스틱 출력 */
  readonly seen = { blocks: 0, perfects: 0, stops: 0, pops: 0, releases: 0, flashes: 0, aiStarts: 0, aiHelds: 0, aiRings: 0, aiDashes: 0 };
  /** 캡처용(시험 전용): 켜면 조작 연출의 화면 시계가 멈춘다 — 막은 순간의 번쩍을 사진으로 남기려고 */
  freeze = false;
  readonly F: PilotFeel;
  constructor(scene: Scene, feel: PilotFeel) { this.F = feel; this.fx = new PilotFx(scene); this.camOn = feel.camera.on; }
  reset(): void { this.cam = camStart(); this.pops.length = 0; this.block = { at: -9, perfect: false }; this.trail.length = 0; this.handK = 0; this.handAt = -99; this.ai.clear(); this.aiTrails.clear(); this.dashes.length = 0; this.pos = null; this.mv = { x: 0, z: 0 }; }

  /** 이번 프레임의 이동 의도: 스틱이 눌려 있으면 스틱(데드존·재매핑·받침 따라오기) · 아니면 키보드(input.move). 스틱 반지름도 돌려준다(조작 판 그림). */
  move(input: InputState, screenH: number): { x: number; z: number; r: number } {
    const S = this.F.stick, r = stickRadius(S, screenH), st = input.stick;
    if (!st.active) return { x: input.move.x, z: input.move.z, r };
    if (S.follow) { const o = stickFollow(st.ox, st.oy, st.x, st.y, r); st.ox = o.ox; st.oy = o.oy; }
    const o = stickOut(st.x - st.ox, st.y - st.oy, r, S.dead);
    return { x: o.x, z: o.z, r };
  }
  /** 대시·방어·액티브를 누른 그 순간(받았을 때) — 시뮬 틱을 기다리지 않고 고리가 먼저 «통». */
  pressed(): void { this.pops.push(this.clock); this.seen.pops++; if (this.pops.length > 4) this.pops.shift(); }

  /** 한 프레임(세션 프레임 뒤 · 표현 프레임 앞): on = 조작 중인 전투인가 · move = 이번 프레임의 이동 의도. */
  frame(s: Session, kit: PilotKit, dt: number, on: boolean, move: { x: number; z: number }): void {
    if (!this.freeze) this.clock += dt; this.fx.begin();
    const w = s.world, P = on ? w.pilot : undefined, F = this.F;
    if (on) this.aiBlocks(s, kit);
    if (on) this.aiDashes(s, kit);
    if (!P) { this.pos = null; this.mv = { x: 0, z: 0 }; this.fx.end(); return; }
    const u = w.units[P.id], alpha = Math.min(1, s.loop.alpha), x = u.px + (u.x - u.px) * alpha, z = u.pz + (u.z - u.pz) * alpha, alive = u.state !== 'dead';
    this.pos = alive ? { x, z } : null; this.mv = move;
    // 시뮬 이벤트: 막음(가장 센 하나 — 딱 맞춘 막기 우선) · 손 뗌
    let got = 0;
    for (const e of s.events) {
      if (e.type !== 'pilot') continue;
      if (e.act === 'block') got = Math.max(got, e.perfect ? 2 : 1); else if (e.act === 'release') this.seen.releases++;
      else if (e.act === 'dash') kit.sound.play('dodge', 0.7, 1.1);
    }
    if (got && this.clock - this.block.at >= F.block.minGapSec) {
      const perfect = got === 2; this.block = { at: this.clock, perfect }; this.seen.blocks++; this.seen.flashes++; if (perfect) this.seen.perfects++;
      s.hitStop(perfect ? F.block.perfectStopSec : F.block.stopSec); this.seen.stops++;
      kit.sound.play(F.block.sound as SoundName, perfect ? 1 : 0.7, perfect ? F.block.perfectPitch : F.block.pitch);
    }
    if (!alive) { this.fx.end(); return; }
    // 발밑 고리: 손이 닿으면 굵고 밝게 · 떼면 fadeSec 에 걸쳐 가늘고 옅게(스스로 싸우는 중 — 뚝 끊기지 않게)
    const hand = move.x !== 0 || move.z !== 0 || w.tick < P.dashUntil;
    if (hand || w.tick < P.guardUntil) this.handAt = this.clock;
    const k = 1 - Math.exp(-dt / Math.max(0.01, hand ? 0.05 : F.ring.fadeSec)); this.handK += ((hand ? 1 : 0) - this.handK) * k;
    const bright = F.ring.idleAlpha + (F.ring.handAlpha - F.ring.idleAlpha) * this.handK;
    this.fx.ring(x, z, F.ring.d, 0xffffff, bright, this.handK > 0.5);
    if (move.x !== 0 || move.z !== 0) { this.fx.wedge(x, z, move.x, move.z, F.ring.arrowDist, F.ring.arrowSize * (0.6 + 0.4 * Math.min(1, Math.sqrt(move.x * move.x + move.z * move.z))), 0xffffff); }
    // 누른 순간 퍼지는 고리
    for (const at of this.pops) { const p = popAt(this.clock - at, F.press); if (p) this.fx.ring(x, z, F.ring.d * p.scale, 0xffffff, p.alpha); }
    // 방어 중: 굵은 고리(딱 맞춘 막기가 되는 동안은 흰색)
    if (w.tick < P.guardUntil) { const R = w.rules.arena?.pilot?.guard, perfect = !!R?.perfectSec && !P.perfect && ticksToSec(w.tick - P.guardAt) <= R.perfectSec; this.fx.ring(x, z, F.guard.ringD, hex(perfect ? F.guard.perfectColor : F.guard.color), 1, true); }
    // 막은 순간: 흰 번쩍 + 퍼지는 고리
    const b = blockAt(this.clock - this.block.at, this.block.perfect, F.block);
    if (b) { const size = w.rules.unitTypes[u.type].size; if (b.flash) this.fx.flash(kit.camera, x, z, size[0], size[1]); this.fx.ring(x, z, b.burstD, hex(this.block.perfect ? F.guard.perfectColor : F.guard.color), b.burstAlpha, this.block.perfect); }
    // 대시 자국
    if (w.tick < P.dashUntil) { const last = this.trail[this.trail.length - 1]; if (!last || (last.x - x) * (last.x - x) + (last.z - z) * (last.z - z) > 0.09) this.trail.push({ x, z, at: this.clock }); if (this.trail.length > F.dash.trail) this.trail.shift(); }
    this.trail = this.trail.filter(t => this.clock - t.at < F.dash.trailSec);
    for (const t of this.trail) { const a = 1 - (this.clock - t.at) / F.dash.trailSec; this.fx.disc(t.x, t.z, 0.9 * a + 0.2, 0xffffff, 0.55 * a); }
    this.fx.end();
  }
  /** AI 기사가 스스로 고른 대시(시뮬 이벤트 evade — rules.evade 가 있을 때만 생김 · 2026-11-30): 조작 기사의 대시 표현을 빌림 — 대시 동안 흰 발자국 · 시작 때 소리. 세계를 바꾸지 않는다(멈칫 없음). */
  private aiDashes(s: Session, kit: PilotKit): void {
    const F = this.F, A = F.aiDash, w = s.world; if (!A.on) return;
    for (const e of s.events) if (e.type === 'evade' && e.phase === 'start') { kit.sound.play('dodge', 0.6, A.pitch); this.seen.aiDashes++; }
    const alpha = Math.min(1, s.loop.alpha);
    if (this.dashFx) { this.dashEffects(s, kit); return; }
    for (const u of w.units) {
      if (u.disp < 0 || u.evd < 0 || u.state === 'dead' || w.tick >= u.evdUntil) continue;
      const x = u.px + (u.x - u.px) * alpha, z = u.pz + (u.z - u.pz) * alpha, tr = this.aiTrails.get(u.id) ?? [];
      const last = tr[tr.length - 1]; if (!last || (last.x - x) * (last.x - x) + (last.z - z) * (last.z - z) > 0.04) tr.push({ x, z, at: this.clock }); if (tr.length > F.dash.trail) tr.shift();
      this.aiTrails.set(u.id, tr);
    }
    for (const [id, tr] of this.aiTrails) {
      const live = tr.filter(t => this.clock - t.at < F.dash.trailSec); if (!live.length) { this.aiTrails.delete(id); continue; } this.aiTrails.set(id, live);
      for (const t of live) { const a = 1 - (this.clock - t.at) / F.dash.trailSec; this.fx.disc(t.x, t.z, 0.9 * a + 0.2, 0xffffff, 0.55 * a); }
    }
  }
  /** AI 대시 이펙트(2026-11-30 셋째 · 화면만): 약한 바닥 차기(출발 자리의 작은 먼지) + 몸에 붙는 가속선(대시하는 동안 · 끝난 뒤 holdSec 동안 줄어들며 — 기사와 함께 움직이고 뒤쪽으로 뻗음).
   *  출발 자리 = 시작 틱에 이미 한 틱 걸었으므로(성향 판단 → 이동) 지금 자리에서 걸은 틱 수만큼 되돌림(한 틱이면 직전 자리 px 그대로). 가속선 길이 = 그 대시의 거리(event.dist) × lenK. */
  private dashEffects(s: Session, kit: PilotKit): void {
    const w = s.world, E = w.rules.evade, X = this.F.aiDashFx, alpha = Math.min(1, s.loop.alpha); if (!E) return;
    const n = evadeTicks(E);
    for (const e of s.events) {
      if (e.type !== 'evade' || e.phase !== 'start') continue;
      const u = w.units[e.id], moved = Math.max(1, Math.min(n, w.tick - (u.evdUntil - n) + 1));
      const sx = moved === 1 ? u.px : u.x - u.evdX * u.evdV * DT * moved, sz = moved === 1 ? u.pz : u.z - u.evdZ * u.evdV * DT * moved;
      this.dashes.push({ id: u.id, sx, sz, ex: u.x, ez: u.z, dx: u.evdX, dz: u.evdZ, dist: e.dist ?? 0, at: this.clock, endAt: -1 });
    }
    for (const d of this.dashes) {
      const u = w.units[d.id]; d.ex = u.px + (u.x - u.px) * alpha; d.ez = u.pz + (u.z - u.pz) * alpha;
      if (d.endAt >= 0) continue;
      if (!(u.evd >= 0 && w.tick < u.evdUntil && u.state !== 'dead')) { d.endAt = this.clock; this.dashLens.push({ id: d.id, nimble: u.nimble, len: Math.sqrt((u.x - d.sx) * (u.x - d.sx) + (u.z - d.sz) * (u.z - d.sz)), sx: d.sx, sz: d.sz, ex: u.x, ez: u.z }); }
    }
    this.dashes = this.dashes.filter(d => this.clock - d.at < X.sec || (d.endAt < 0 || this.clock - d.endAt < X.holdSec));
    for (const d of this.dashes) {
      // 약한 바닥 차기: 출발 자리의 작은 먼지 + 뒤쪽 부채꼴 셋(sec 초에 옅어짐)
      const kd = 1 - (this.clock - d.at) / X.sec;
      if (kd > 0) {
        this.fx.disc(d.sx, d.sz, X.dustD * (1.3 - 0.3 * kd), 0xffffff, X.dustBright * kd);
        for (let i = 0; i < X.puffs; i++) {
          const t = X.puffs === 1 ? 0 : i / (X.puffs - 1) - 0.5, a = t * X.spread, c = Math.cos(a), sn = Math.sin(a);
          const bx = -(d.dx * c - d.dz * sn), bz = -(d.dx * sn + d.dz * c), r = X.reach * (0.5 + 0.5 * (1 - kd));
          this.fx.disc(d.sx + bx * r, d.sz + bz * r, X.puffD, 0xffffff, X.dustBright * kd);
        }
      }
      // 몸에 붙는 가속선: 지금 기사 자리에서 뒤쪽으로(끝난 뒤엔 holdSec 에 걸쳐 짧아지고 옅어짐)
      const u = w.units[d.id]; if (u.state === 'dead') continue;
      const kl = d.endAt < 0 ? 1 : 1 - (this.clock - d.endAt) / X.holdSec; if (kl <= 0) continue;
      const size = w.rules.unitTypes[u.type].size, px = -d.dz, pz = d.dx, L = d.dist * X.lenK * kl;
      for (let i = 0; i < X.lines; i++) {
        const o = X.off[i % X.off.length] * size[0], h = X.h[i % X.h.length] * size[1], x0 = d.ex - d.dx * X.back + px * o, z0 = d.ez - d.dz * X.back + pz * o;
        this.fx.bodyLine(kit.camera, x0, h, z0, d.dx, d.dz, L * X.len[i % X.len.length], X.width, 0xffffff, X.bright * kl);
      }
    }
  }
  /** AI 기사가 스스로 고른 막기(시뮬 이벤트 block — rules.block 이 있을 때만 생김 · 2026-11-30): 조작 기사의 막기 표현을 그대로 — 막는 동안 굵은 방어 고리 · 막아 낸 순간 흰 번쩍 + 퍼지는 고리 + 짧은 멈칫 + 소리.
   *  세계를 바꾸지 않는다(멈칫 = Session.hitStop — 틱 공급만 · ★5). 번쩍은 하나뿐(가장 최근에 막아 낸 기사). */
  private aiBlocks(s: Session, kit: PilotKit): void {
    const F = this.F, A = F.aiBlock, w = s.world; if (!A.on) return;
    let held = -1;
    for (const e of s.events) if (e.type === 'block') { if (e.phase === 'start') this.seen.aiStarts++; else { held = e.id; this.seen.aiHelds++; } }
    if (held >= 0 && this.clock - (this.ai.get(held) ?? -9) >= F.block.minGapSec) {
      this.ai.set(held, this.clock); s.hitStop(F.block.stopSec); this.seen.stops++;
      kit.sound.play(F.block.sound as SoundName, 0.6, F.block.pitch);
    }
    const alpha = Math.min(1, s.loop.alpha); let rings = 0, flashAt = -9, flashId = -1;
    for (const u of w.units) {
      if (u.disp < 0 || u.state === 'dead') continue;
      const x = u.px + (u.x - u.px) * alpha, z = u.pz + (u.z - u.pz) * alpha;
      if (u.blk >= 0 && rings < A.maxShown) { this.fx.ring(x, z, F.guard.ringD, hex(F.guard.color), 1, true); rings++; }
      const at = this.ai.get(u.id); if (at === undefined) continue;
      const b = blockAt(this.clock - at, false, F.block); if (!b) continue;
      this.fx.ring(x, z, b.burstD, hex(F.guard.color), b.burstAlpha);
      if (b.flash && at > flashAt) { flashAt = at; flashId = u.id; }
    }
    if (flashId >= 0) { const u = w.units[flashId], size = w.rules.unitTypes[u.type].size; this.fx.flash(kit.camera, u.px + (u.x - u.px) * alpha, u.pz + (u.z - u.pz) * alpha, size[0], size[1]); this.seen.flashes++; }
    this.seen.aiRings = Math.max(this.seen.aiRings, rings);
  }
  /** 카메라 갈고리(Presenter.camHook): 고정 화면 → 조작 기사 쪽으로 조금 · 가는 쪽 앞서 보기. 조작이 없거나 끄면 부드럽게 고정 화면으로. */
  camHook(base: Cam, dt: number): Cam {
    // 손을 뗀 뒤 lingerSec 가 지나면 고정 화면(경기장 전체)으로 — 손을 떼면 세 기사가 성향대로 싸우는 것이 다시 다 보이게(재미 기준 1-1 ①)
    const L = this.F.camera.lingerSec, near = !(L > 0) || this.clock - this.handAt < L;
    return camStep(this.cam, base, this.camOn && near ? this.pos : null, this.mv, dt, this.F.camera);
  }
  /** 지금 카메라가 고정 화면에서 벗어난 만큼(시험용). */
  get camShift(): { x: number; z: number; zoom: number } { return { x: this.cam.x, z: this.cam.z, zoom: this.cam.zoom }; }
}

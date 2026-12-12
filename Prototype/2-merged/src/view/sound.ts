// 효과음 — 소리 파일 없이 Web Audio 로 합성(표현 층). 시뮬 이벤트·UI 동작을 듣고 소리를 낸다(★9).
// 대군 전투라 같은 소리가 수백 번 겹치지 않게: 종류마다 «최소 간격»(실제 시간)과 동시 재생 한도, 마지막에 압축기(UNDERSLING 패턴).
// 브라우저 정책상 첫 클릭·키 입력 뒤에만 소리가 난다(unlock).
export type SoundName = 'voiceWa' | 'voiceU' | 'voiceOo' | 'tacticIn' | 'tacticOut' | 'select' | 'confirm' | 'cancel' | 'shoot' | 'arrowHit' | 'arrowMiss' | 'hit' | 'heavyHit' | 'smashCast' | 'heal' | 'barrier' | 'smashLand' | 'groggy' | 'dodge' | 'win' | 'lose' | 'warn' | 'parry' | 'bannerEnemy' | 'bannerAlly' | 'vsClash' | 'castStart' | 'fireballShoot' | 'fireballLand' | 'shout' | 'ultHit' | 'comboHit' | 'finisher';   // Round 21 B: shout = 부관 보고 대사와 함께 나는 짧은 기합·호령(절제 — 경고음 아님)   // Round 26: vsClash = 경합 브로드캐스트 전용 충돌음(A-08) · castStart/fireballShoot/fireballLand = 소서리스 파이어볼

const MIN_GAP: Record<SoundName, number> = {   // 초 — 이보다 자주 오면 버린다
  voiceWa: 0.3, voiceU: 0.3, voiceOo: 0.3, warn: 0.25, parry: 0.1, bannerEnemy: 0.5, bannerAlly: 0.5, vsClash: 0.5, castStart: 0.12, fireballShoot: 0.08, fireballLand: 0.1, shout: 1.2,
  tacticIn: 0.05, tacticOut: 0.05, select: 0.03, confirm: 0.05, cancel: 0.05, shoot: 0.045, arrowHit: 0.05, arrowMiss: 0.07,
  ultHit: 0.05, comboHit: 0.05, finisher: 0.5,
  hit: 0.06, heavyHit: 0.08, smashCast: 0.1, heal: 0.14, barrier: 0.14, smashLand: 0.1, groggy: 0.15, dodge: 0.08, win: 1, lose: 1,
};

export class Sound {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null; private noiseBuf: AudioBuffer | null = null;
  private last: Partial<Record<SoundName, number>> = {};
  volume = 0.6; muted = false;
  /** 지금 만드는 소리의 높낮이 배율(10단계 게임 쥬스 — 같은 소리가 질리지 않게 play 의 pitch 로 조금씩 바꾼다 · 1 = 원래 높이) */
  private rate = 1;
  readonly counts: Partial<Record<SoundName, number>> = {};   // 시험용: 실제로 낸 횟수
  readonly dropped: Partial<Record<SoundName, number>> = {};  // 간격 제한으로 버린 횟수

  /** 첫 사용자 입력 때 부른다. */
  unlock(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!AC) return;
    const ctx = this.ctx = new AC();
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 6; comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = this.volume; this.master.connect(comp);
    const len = ctx.sampleRate * 0.5, buf = this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;   // 표현 전용 난수
  }
  /** 미리 듣기·검사용: 소리 하나를 오프라인으로 녹음해 PCM(모노 44.1kHz)을 돌려준다. */
  static async render(name: SoundName, sec = 1.2, pitch = 1): Promise<Float32Array> {
    const ctx = new OfflineAudioContext(1, Math.round(44100 * sec), 44100);
    const s = new Sound(); s.ctx = ctx as unknown as AudioContext;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 6; comp.connect(ctx.destination);
    s.master = ctx.createGain(); s.master.gain.value = 0.8; s.master.connect(comp);
    const len = ctx.sampleRate * 0.5, buf = s.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    s.play(name, 1, pitch);
    return (await ctx.startRendering()).getChannelData(0);
  }

  setVolume(v: number, muted: boolean): void { this.volume = v; this.muted = muted; if (this.master) this.master.gain.value = muted ? 0 : v; }

  /** pitch = 높낮이 배율(1 = 원래 · 1.06 = 6% 높게 — 톤·스윕·잡음 필터의 주파수에 곱한다). 소리 끔(muted)이면 아무것도 안 낸다. */
  play(name: SoundName, gain = 1, pitch = 1): void {
    const ctx = this.ctx; if (!ctx || !this.master || this.muted) return;
    const now = ctx.currentTime, prev = this.last[name] ?? -1;
    if (now - prev < MIN_GAP[name]) { this.dropped[name] = (this.dropped[name] ?? 0) + 1; return; }
    this.last[name] = now; this.counts[name] = (this.counts[name] ?? 0) + 1;
    const g = gain;
    this.rate = pitch > 0 ? pitch : 1;
    switch (name) {
      /* 게임 쥬스(10단계) — 적중 이벤트가 온 그 프레임에: 필살기 적중 = 짧고 단단한 «딱!»(낮은 밀침 + 중음 잡음 + 날 선 틱) */
      case 'ultHit': this.sweep(now, 230, 78, 0.14, 'triangle', 0.9 * g); this.noise(now, 0.07, 'bandpass', 1900, 0.7 * g, 1.4); this.tone(now, 1400, 0.045, 'square', 0.14 * g); break;
      /* 연계 적중 = 더 묵직한 «콰앙» 위에 쇠 울림 두 음(필살기 적중보다 길고 밝다) */
      case 'comboHit': this.sweep(now, 260, 66, 0.22, 'sine', 1.1 * g); this.noise(now, 0.1, 'bandpass', 2400, 0.8 * g, 1.6); this.tone(now + 0.01, 1760, 0.16, 'triangle', 0.2 * g); this.tone(now + 0.04, 2640, 0.2, 'sine', 0.12 * g); break;
      /* 결정타 = 길게 가라앉는 «쿠우웅» + 맑은 울림(슬로 모션 동안 남는다) */
      case 'finisher': this.sweep(now, 180, 28, 0.9, 'sine', 1.0 * g); this.noise(now, 0.5, 'lowpass', 600, 0.7 * g); this.noise(now + 0.02, 0.25, 'highpass', 2600, 0.2 * g); this.tone(now + 0.03, 880, 0.6, 'triangle', 0.18 * g); this.tone(now + 0.03, 1320, 0.7, 'sine', 0.1 * g); break;
      // 전법 함성(여러 병사가 함께 외침): 모음 특징 주파수(포먼트)로 «아·우·오»를 만든다
      case 'voiceWa': this.crowd(now, 0.62, [[300, 780], [820, 1320]], 175, 1.12, 0.9 * g, 0.025, 0.9); break;   // «와!» = 우→아로 미끄러지며 높아짐(아 = 밝음)
      case 'voiceU': this.crowd(now, 0.6, [[300, 740], [320, 700]], 112, 0.97, 0.85 * g, 0.09, 0.25); break;   // «우!» = 낮고 굵게(가장 어두움)
      case 'voiceOo': this.crowd(now, 0.3, [[440, 820], [470, 860]], 138, 1.04, 0.75 * g, 0.025, 0.45); this.crowd(now + 0.3, 0.38, [[460, 850], [490, 880]], 152, 1.07, 0.8 * g, 0.025, 0.45); break;   // «오오!» = 두 번(중간 밝기)
      case 'tacticIn': this.sweep(now, 140, 42, 0.32, 'sine', 0.9 * g); this.noise(now, 0.28, 'lowpass', 900, 0.4 * g, 0.5); this.tone(now + 0.06, 1320, 0.18, 'triangle', 0.12 * g); break;   // «쿵» + 멈춤 울림
      case 'tacticOut': this.sweep(now, 220, 520, 0.14, 'triangle', 0.25 * g); this.noise(now, 0.12, 'highpass', 1800, 0.12 * g); break;
      case 'select': this.tone(now, 1180, 0.045, 'square', 0.12 * g); break;
      case 'confirm': this.tone(now, 660, 0.08, 'triangle', 0.3 * g); this.tone(now + 0.07, 990, 0.12, 'triangle', 0.3 * g); break;
      case 'cancel': this.tone(now, 440, 0.07, 'triangle', 0.25 * g); this.tone(now + 0.06, 330, 0.1, 'triangle', 0.22 * g); break;
      case 'shoot': this.noise(now, 0.08, 'bandpass', 2600, 0.5 * g, 2.5); break;
      case 'arrowHit': this.noise(now, 0.06, 'lowpass', 1400, 0.3 * g); this.tone(now, 180, 0.05, 'sine', 0.2 * g); break;
      case 'arrowMiss': this.noise(now, 0.05, 'bandpass', 900, 0.45 * g, 2); break;
      case 'hit': this.noise(now, 0.05, 'lowpass', 2200, 0.3 * g); break;
      case 'heavyHit': this.sweep(now, 160, 70, 0.12, 'sine', 0.45 * g); this.noise(now, 0.08, 'lowpass', 1600, 0.3 * g); break;
      case 'smashCast': this.noise(now, 0.3, 'bandpass', 700, 0.6 * g, 1.0, 2400); break;   // 휘익
      case 'barrier': this.sweep(now, 300, 1200, 0.22, 'sine', 0.18 * g); this.tone(now + 0.05, 1500, 0.3, 'triangle', 0.07 * g); this.noise(now, 0.25, 'bandpass', 3200, 0.06 * g, 2.0); break;   // 보호막(Round 6 베리어): 짧고 빠르게 올라가는 울림 + 유리 같은 고음
      case 'heal': this.sweep(now, 420, 840, 0.35, 'sine', 0.16 * g); this.tone(now + 0.12, 1260, 0.18, 'triangle', 0.08 * g); this.tone(now + 0.24, 1680, 0.22, 'sine', 0.06 * g); break;   // 회복(Round 6): 올라가는 울림 + 맑은 두 음
      case 'smashLand': this.sweep(now, 110, 32, 0.5, 'sine', 1.0 * g); this.noise(now, 0.35, 'lowpass', 700, 0.7 * g); this.noise(now + 0.02, 0.15, 'highpass', 2500, 0.15 * g); break;   // 쿠웅
      case 'groggy': this.tone(now, 1250, 0.16, 'triangle', 0.18 * g); this.tone(now + 0.05, 1660, 0.14, 'triangle', 0.12 * g); break;
      case 'dodge': this.noise(now, 0.16, 'bandpass', 1200, 0.5 * g, 1.0, 3200); break;
      case 'parry': this.tone(now, 2600, 0.05, 'square', 0.22 * g); this.tone(now + 0.01, 3900, 0.12, 'triangle', 0.2 * g); this.tone(now + 0.02, 1300, 0.2, 'sine', 0.16 * g); this.noise(now, 0.06, 'highpass', 3000, 0.35 * g); break;   // 패링: 쇠 부딪는 «챙!»(일반 막기와 다른 높은 금속음)
      case 'bannerEnemy': this.tone(now, 196, 0.9, 'sine', 0.35 * g); this.tone(now, 392, 0.6, 'triangle', 0.18 * g); this.noise(now, 0.12, 'highpass', 4000, 0.18 * g); break;   // 징(적 기사 이탈 = 성과)
      case 'bannerAlly': this.sweep(now, 120, 60, 0.5, 'sine', 0.5 * g); this.noise(now, 0.2, 'lowpass', 500, 0.5 * g); this.noise(now + 0.25, 0.2, 'lowpass', 500, 0.35 * g); break;   // 북 두 번(아군 부관 이탈 = 위험)
      case 'vsClash': this.sweep(now, 240, 55, 0.22, 'sine', 0.75 * g); this.noise(now, 0.09, 'bandpass', 1700, 0.55 * g, 2.2); this.noise(now + 0.01, 0.3, 'lowpass', 420, 0.5 * g); this.tone(now + 0.02, 660, 0.32, 'triangle', 0.22 * g); this.tone(now + 0.02, 990, 0.26, 'sine', 0.14 * g); break;   // 경합 충돌(Round 26 A-08): 묵직한 «쿵» + 쇠가 맞부딪는 중음 + 짧은 울림 — 패링(높은 «챙!»)·강타(낮은 «퍽»)와 구별
      case 'castStart': this.sweep(now, 320, 900, 0.5, 'sine', 0.16 * g); this.noise(now, 0.45, 'bandpass', 2400, 0.1 * g, 1.5, 3600); break;   // 소서리스 캐스팅 시작: 올라가는 울림 + 반짝임(0.8초 캐스팅의 시작을 알림)
      case 'fireballShoot': this.noise(now, 0.22, 'bandpass', 900, 0.55 * g, 1.2, 320); this.sweep(now, 180, 90, 0.18, 'sine', 0.3 * g); break;   // 파이어볼 발사: 휘익(낮아지는 바람) + 낮은 밀침
      case 'fireballLand': this.sweep(now, 150, 38, 0.36, 'sine', 0.9 * g); this.noise(now, 0.28, 'lowpass', 900, 0.65 * g); this.noise(now + 0.03, 0.14, 'highpass', 2200, 0.2 * g, 1.0); break;   // 착탄 폭발: 쿵 + 불꽃 튀는 소리(스매싱 «쿠웅»보다 짧고 밝음)
      case 'shout': this.crowd(now, 0.26, [[560, 1150], [680, 1250]], 165, 1.05, 0.28 * g, 0.012, 0.6); break;   // «핫!» — 한 사람 몫의 짧은 기합(전법 함성 «와!»보다 짧고 작게 · 1.2초 안 반복 금지)
      case 'warn': this.tone(now, 740, 0.09, 'square', 0.16 * g); this.tone(now + 0.11, 740, 0.09, 'square', 0.16 * g); this.sweep(now + 0.05, 90, 60, 0.3, 'sine', 0.35 * g); break;   // 적 강공격 예고: «띵띵» + 낮은 울림
      case 'win': [523, 659, 784, 1047].forEach((f, i) => this.tone(now + i * 0.11, f, 0.22, 'triangle', 0.3 * g)); break;
      case 'lose': [392, 330, 262].forEach((f, i) => this.tone(now + i * 0.16, f, 0.3, 'triangle', 0.3 * g)); break;
    }
    this.rate = 1;
  }

  /** 함성 — 병사 여럿(톱니파, 음높이·떨림을 조금씩 다르게) → 포먼트 대역 필터 두 개(F1·F2, 시작→끝 모음으로 미끄러짐) → 엔벌로프.
   *  formants = [[시작 F1, 시작 F2], [끝 F1, 끝 F2]] · pitch = 기본 음높이(Hz) · bend = 끝 음높이 배율 · attack = 소리가 올라오는 시간(초). */
  private crowd(t: number, dur: number, formants: [number, number][], pitch: number, bend: number, peak: number, attack = 0.025, f2Gain = 0.55): void {
    const ctx = this.ctx!, out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(peak, t + attack); out.gain.setValueAtTime(peak, t + dur * 0.55); out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    out.connect(this.master!);
    const [f0, f1] = formants;
    const bands = [0, 1].map(k => { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = k === 0 ? 6 : 9; b.frequency.setValueAtTime(f0[k], t); b.frequency.linearRampToValueAtTime(f1[k], t + Math.min(0.12, dur * 0.3)); const gk = ctx.createGain(); gk.gain.value = k === 0 ? 1.0 : f2Gain; b.connect(gk); gk.connect(out); return b; });
    for (let v = 0; v < 7; v++) {   // 7명
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      const p0 = pitch * (0.88 + Math.random() * 0.26);
      o.frequency.setValueAtTime(p0, t); o.frequency.linearRampToValueAtTime(p0 * bend, t + dur * 0.5);
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5 + Math.random() * 2; lg.gain.value = p0 * 0.02; lfo.connect(lg); lg.connect(o.frequency);
      const vg = ctx.createGain(); vg.gain.value = 0.16;
      o.connect(vg); for (const b of bands) vg.connect(b);
      const st = t + Math.random() * 0.04; o.start(st); lfo.start(st); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
    }
    this.noise(t, dur * 0.7, 'bandpass', 1200 + f2Gain * 800, peak * 0.08 * f2Gain, 1.2);   // 숨소리(밝은 모음일수록 조금 더)
  }

  private env(t: number, dur: number, peak: number): GainNode {
    const g = this.ctx!.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.master!); return g;
  }
  private tone(t: number, f: number, dur: number, type: OscillatorType, peak: number): void {
    const o = this.ctx!.createOscillator(); o.type = type; o.frequency.setValueAtTime(f * this.rate, t); o.connect(this.env(t, dur, peak)); o.start(t); o.stop(t + dur + 0.02);
  }
  private sweep(t: number, f0: number, f1: number, dur: number, type: OscillatorType, peak: number): void {
    const o = this.ctx!.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0 * this.rate, t); o.frequency.exponentialRampToValueAtTime(f1 * this.rate, t + dur); o.connect(this.env(t, dur, peak)); o.start(t); o.stop(t + dur + 0.02);
  }
  private noise(t: number, dur: number, type: BiquadFilterType, f: number, peak: number, q = 0.8, fEnd?: number): void {
    const s = this.ctx!.createBufferSource(); s.buffer = this.noiseBuf;
    const flt = this.ctx!.createBiquadFilter(); flt.type = type; flt.frequency.setValueAtTime(f * this.rate, t); flt.Q.value = q; if (fEnd) flt.frequency.exponentialRampToValueAtTime(fEnd * this.rate, t + dur);
    s.connect(flt); flt.connect(this.env(t, dur, peak)); s.start(t, Math.random() * 0.2); s.stop(t + dur + 0.02);
  }
}

// 전투 세션 — 게임 층의 핵심. three.js·DOM 을 모른다(Node 시험 가능).
// 하는 일: ① 입력 «의도»(이동·Q·슬롯·확정·취소…)를 시뮬 «명령»으로 바꿔 큐에 담기 ② 고정 틱 루프로 시뮬을 돌리며 기록(리플레이)
// ③ 전법 모드 단계에 맞춰 틱 공급 속도(simScale)를 바꾸기 — 감속·정지는 여기서만, 시뮬 결과엔 영향 없음.
import type { Rules } from '../sim/rules.ts';
import type { SimEvent, World } from '../sim/types.ts';
import type { Command } from '../sim/commands.ts';
import { createWorld } from '../sim/world.ts';
import { Recorder, summarize } from '../sim/replay.ts';
import { canDeputy, deputyUlt } from '../sim/systems/tactics.ts';
import { pickFocus } from '../sim/systems/focus.ts';
import { allySquads, resolveSquads, squadRule, squadSoldiers, squadsArg, type SquadPick, type SquadView } from '../sim/squads.ts';
import { FixedLoop } from './loop.ts';
import { pilotCan, type PilotAct } from '../sim/systems/pilot.ts';

export type AimSel = { kind: 'none' } | { kind: 'move' } | { kind: 'slot'; index: number } | { kind: 'deputy'; index: number; d: number } | { kind: 'lead'; stance: number };   // deputy: index = 기술 번호 · d = 쓰는 부관 번호 · lead(Round 17 C): 위임 카드(stance 0 공격 · 1 방어) — 아군 병사를 찍으면 그 분대를 고른 부관에게
const q = (v: number) => Math.round(v * 100) / 100;   // 명령 값은 0.01 단위로(기록이 짧고 읽기 쉬움)

export class Session {
  readonly rules: Rules; readonly seed: number;
  world: World; rec: Recorder; loop = new FixedLoop();
  sel: AimSel = { kind: 'none' };
  /** 다음 R 파견 명령을 받을 부관 번호(d) — 스파이크 r-multi. 고른 것은 바꾸기 전까지 유지된다(명령 모드를 나가도). count 1 이면 늘 0. */
  depSel = 0;
  /** Q 분대 선택(Round 17, 제제 2026-10-25 확정): null = 자동(직접 지휘 가능한 분대 전부 — 옛 «주변 병사에게 명령» 편의 유지) · 배열 = 수동 선택 집합(id 오름차순).
   *  명령이 나가도 유지(3-4) · 멀어져도 유지(2-2: «선택»과 «지금 직접 명령 가능»은 다른 상태 — 가까워지면 다시 가능) · 전멸한 분대만 지운다. 초기화 = resetSquads(). */
  selSquads: number[] | null = null;
  /** 분대 규칙(orders.squad.enabled)이 켜져 있나 — 꺼져 있으면 선택 UI 도 없고 옛 병사 개별 반경. */
  squadMode(): boolean { return !!squadRule(this.world); }
  /** 시뮬 좌표에서 찍기 판정(deputy.dispatch.pickRadius, 기본 0.9) 안 가장 가까운 «살아 있는 아군 병사»의 분대 — 없으면 −1. Q 모드에서 땅 클릭과 분대 클릭을 가른다. */
  squadAt(x: number, z: number): number {
    const w = this.world, r = this.rules.deputy.dispatch?.pickRadius ?? 0.9; let best = -1, bd = r * r;
    for (const u of w.units) { if (u.team !== 0 || u.role !== 'soldier' || u.state === 'dead' || u.squad < 0) continue; const q2 = (u.x - x) * (u.x - x) + (u.z - z) * (u.z - z); if (q2 < bd) { bd = q2; best = u.squad; } }
    return best;
  }
  /** 분대 클릭(3-2 단일 · 3-3 Shift 다중): add=false → 그 분대만 남김(이미 그것만이면 해제 → 자동) · add=true → 집합에 넣기/빼기(비면 자동). 돌려주는 값 = 무엇이 일어났나(소리·시험용). */
  clickSquad(si: number, add: boolean): 'only' | 'auto' | 'add' | 'remove' | 'none' {
    if (!this.squadMode() || si < 0 || !this.world.squads[si]) return 'none';
    const cur = this.selSquads;
    if (!add) { if (cur && cur.length === 1 && cur[0] === si) { this.selSquads = null; return 'auto'; } this.selSquads = [si]; return 'only'; }
    const set = new Set(cur ?? []); const had = set.has(si); if (had) set.delete(si); else set.add(si);
    this.selSquads = set.size ? [...set].sort((a, b) => a - b) : null; return had ? 'remove' : 'add';
  }
  /** 기본 자동 선택으로 초기화(3-4). */
  resetSquads(): void { this.selSquads = null; }
  /** 아군 분대 요약(직접 지휘 반경 기준 near·위임 부관) — UI 칩·미리보기용. 분대 규칙 없으면 빈 목록. */
  squadViews(): SquadView[] { const S = squadRule(this.world); return S ? allySquads(this.world, S.radius) : []; }
  /** 지금 Q 명령이 실제로 갈 분대(선택 집합을 풀어서) — 시뮬이 명령을 받을 때 쓰는 함수와 같다. 분대 규칙 없으면 null. */
  squadPick(): SquadPick | null { const S = squadRule(this.world); return S ? resolveSquads(this.world, this.squadsArg(), S.radius) : null; }
  /** 명령에 붙일 수동 선택 문자열(자동이면 없음). */
  squadsArg(): string | undefined { return this.selSquads ? squadsArg(this.selSquads) : undefined; }
  /** 이번 프레임에 생긴 의미 이벤트(여러 틱 몫을 모은 것) — 표현·UI 가 읽고 버린다. */
  events: SimEvent[] = [];
  /** 자동 조종(봇) — 시험·성능 측정용. 켜면 매 틱 봇이 명령을 낸다. */
  autopilot: ((w: World) => Command[]) | null = null;
  private pending: Command[] = [];
  /** 배속(아레나 화면 0.5·1·2 — 지시서 3-11) · 정지(⏸): 실제 1초에 내주는 틱 수만 바꾼다(★5 — 시뮬 결과는 그대로). 무쌍은 늘 1·false(옛 동작 그대로). */
  speed = 1;
  paused = false;
  /** 히트스톱 남은 실제 시간(초) — 타격감용 «아주 짧은 멈춤». 표현 시계만 멈추고 시뮬 결과는 그대로(★5). */
  private hitStopLeft = 0;
  hitStop(sec: number): void { this.hitStopLeft = Math.max(this.hitStopLeft, sec); }
  private lastMove = { x: 0, z: 0 };

  constructor(rules: Rules, seed: number) {
    this.rules = rules; this.seed = seed;
    this.world = createWorld(rules, seed); this.rec = new Recorder(rules, seed);
  }

  // ── 의도 → 명령 ──
  queue(c: Command): void { this.pending.push(c); }
  setMove(x: number, z: number): void { const mx = q(x), mz = q(z); if (mx === this.lastMove.x && mz === this.lastMove.z) return; this.lastMove = { x: mx, z: mz }; this.queue({ type: 'move', x: mx, z: mz }); }
  /** hold = 홀드만(패링 입력으로 안 셈 — Round 17: Q 정지가 끝난 뒤에도 눌려 있던 Shift). */
  setGuard(on: boolean, hold = false): void { if (on !== this.world.guardHeld) this.queue(hold && on ? { type: 'guard', on, hold: true } : { type: 'guard', on }); }
  dodge(x: number, z: number): void { this.queue({ type: 'dodge', x: q(x), z: q(z) }); }
  /** Q: 전법 모드 들어가기 · 이미 전법 모드면 나가기 · 부관 명령 모드면 전법 모드로 바꾸기. */
  toggleTactic(): void { this.toggleMode('tactic'); }
  /** 필살기 모드(Round 15 제제 확정: R = 부관 필살기 · E = 부관 일반 명령) — 부관 명령 모드와 같은 시뮬 정지(mode 'deputy')를 쓰되, 들어가면서 고른 부관의 필살기를 바로 장전한다. */
  ultMode = false;
  /** E: 부관 일반 명령 모드(파견·복귀 — Order 없음) 들어가기 · 이미 일반 명령 모드면 나가기 · 필살기 모드였으면 일반 명령으로 바꾸기(정지 유지) · 전법 모드면 부관 모드로. */
  toggleDeputy(): void {
    const t = this.world.tactic;
    if (t.phase !== 'none' && t.mode === 'deputy' && this.ultMode) { this.ultMode = false; this.sel = { kind: 'none' }; return; }   // R 모드 → E 모드: 정지는 그대로, 장전만 푼다
    this.ultMode = false; this.toggleMode('deputy');
  }
  /** R: 부관 필살기 모드 — 들어가면서 고른 부관(depSel)의 필살기를 장전(1·2·3 으로 부관을 바꾸면 그 부관 것을 다시 장전) · 이미 필살기 모드면 나가기 · 일반 명령 모드였으면 필살기 모드로 바꾸기(정지 유지). */
  toggleUlt(): boolean {
    const t = this.world.tactic;
    if (t.phase !== 'none' && t.mode === 'deputy' && this.ultMode) { this.ultMode = false; this.queue({ type: 'tacticMode', on: false }); this.sel = { kind: 'none' }; return true; }
    if (!(t.phase !== 'none' && t.mode === 'deputy')) this.toggleMode('deputy');
    this.ultMode = true; return this.armUlt();
  }
  private toggleMode(mode: 'tactic' | 'deputy'): void {
    const t = this.world.tactic;
    if (t.phase !== 'none' && t.mode === mode) { this.queue({ type: 'tacticMode', on: false }); this.sel = { kind: 'none' }; return; }
    this.queue(mode === 'tactic' ? { type: 'tacticMode', on: true } : { type: 'tacticMode', on: true, mode });
    this.sel = mode === 'tactic' && this.rules.orders ? { kind: 'move' } : { kind: 'none' };   // Q 병사 명령 모드: «이동»이 먼저 골라져 있다(땅만 찍으면 이동)
    if (mode === 'deputy') this.fixDepSel();
  }
  /** 골라 둔 부관이 쓰러졌으면 살아 있는 첫 부관으로(없으면 그대로). */
  private fixDepSel(): void {
    const w = this.world, cur = w.units[w.deputyIds[this.depSel]];
    if (cur && cur.state !== 'dead') return;
    const i = w.deputyIds.findIndex(id => w.units[id].state !== 'dead'); if (i >= 0) this.depSel = i;
  }
  /** d 번째 부관을 «다음 명령 받을 부관»으로 고른다(스파이크 r-multi: 카드·필드·바퀴 세 방식이 모두 이 함수로 온다). 부관 명령 모드가 아니면 들어가면서. 죽은 부관·없는 번호는 무시. */
  /** Tab: 다음 살아 있는 부관으로(제제 2026-10-12). 부관 모드 정지 중에만. */
  cycleDeputy(): boolean {
    const w = this.world; if (w.tactic.phase !== 'aiming' || w.tactic.mode !== 'deputy' || w.deputyIds.length < 2) return false;
    for (let k = 1; k <= w.deputyIds.length; k++) { const d = (this.depSel + k) % w.deputyIds.length; if (w.units[w.deputyIds[d]].state !== 'dead') { if (d === this.depSel) return false; this.depSel = d; this.sel = { kind: 'none' }; if (this.ultMode) this.armUlt(); return true; } }
    return false;
  }
  selectDeputyUnit(d: number): boolean {
    const w = this.world; if (d < 0 || d >= w.deputyIds.length || w.units[w.deputyIds[d]].state === 'dead') return false;
    const t = w.tactic; if (t.phase === 'none' || t.mode !== 'deputy') this.queue({ type: 'tacticMode', on: true, mode: 'deputy' });
    this.depSel = d; this.sel = { kind: 'none' }; if (this.ultMode) this.armUlt(); return true;   // 필살기 모드(Round 15)면 바꾼 부관의 필살기를 바로 장전
  }
  /** 시뮬 좌표에서 가장 가까운 살아 있는 부관의 번호(d) — 찍기 판정(pickRadius) 안이면. 없으면 −1. 필드 고르기(field)가 땅 클릭과 구분하는 데 쓴다. */
  deputyAt(x: number, z: number): number {
    const w = this.world, r = this.rules.deputy.dispatch?.pickRadius ?? 0.9; let best = -1, bd = r * r;
    w.deputyIds.forEach((id, d) => { const u = w.units[id]; if (u.state === 'dead') return; const q2 = (u.x - x) * (u.x - x) + (u.z - z) * (u.z - z); if (q2 < bd) { bd = q2; best = d; } });
    return best;
  }
  /** 병사 «이동» 고르기 — 병사 명령 모드가 아니면 들어가면서. */
  selectMove(): void { if (!this.rules.orders) return; const t = this.world.tactic; if (t.phase === 'none' || t.mode !== 'tactic') this.queue({ type: 'tacticMode', on: true }); this.sel = { kind: 'move' }; }
  /** 지금 «이동»을 내리면 받을 병사 수(지휘 반경 안 살아 있는 아군 병사). */
  moveCandidates(): number {
    const M = this.rules.orders?.move, w = this.world, c = w.units[w.commanderId]; if (!M) return 0;
    const pk = this.squadPick(); if (pk) return squadSoldiers(w, pk.picked).length;   // 분대 규칙(Round 17): 실제 명령받을 분대들의 병사 수
    let n = 0; for (const u of w.units) if (u.team === 0 && u.role === 'soldier' && u.state !== 'dead' && (u.x - c.x) * (u.x - c.x) + (u.z - c.z) * (u.z - c.z) <= M.radius * M.radius) n++;
    return n;
  }
  /** 슬롯 고르기 — 전법 모드가 아니면 들어가면서 고른다. */
  selectSlot(i: number): void { if (i < 0 || i >= this.world.slots.length) return; const t = this.world.tactic; if (t.phase === 'none' || t.mode !== 'tactic') this.queue({ type: 'tacticMode', on: true }); this.sel = { kind: 'slot', index: i }; }
  selectDeputy(i: number): void { if (i < 0 || i >= this.rules.deputy.skills.length) return; const t = this.world.tactic; if (t.phase === 'none' || t.mode !== 'deputy') this.queue({ type: 'tacticMode', on: true, mode: 'deputy' }); this.fixDepSel(); this.sel = { kind: 'deputy', index: i, d: this.depSel }; }
  /** 집중 공격(연구판): 지금 F 로 할 수 있는 대상(그로기 적 기사 + 사거리 안 부관)이 있으면 그 명령을 넣는다(Round 15: E → F 로 옮김). 전투 중(정지 아님)에만. */
  focusCandidate(): ReturnType<typeof pickFocus> { return pickFocus(this.world); }
  focus(): boolean { const f = this.focusCandidate(); if (!f) return false; this.queue({ type: 'focus', target: f.target.id }); return true; }
  /** 고른 부관(depSel)의 필살기를 장전 — Round 15 부터 R(필살기 모드)·카드 아이콘이 부른다(옛 «R 모드 안 E» 는 폐기). 부관 모드가 아니면 들어가면서. 쓰러진 부관·필살기 없음이면 false. */
  armUlt(): boolean {
    const w = this.world; this.fixDepSel(); const u = w.units[w.deputyIds[this.depSel]]; if (!u || u.state === 'dead') return false;
    const i = deputyUlt(w, this.depSel); if (i < 0) return false; this.selectDeputy(i); return true;
  }
  /** R 부관 파견: 찍은 자리에서 무엇을 골랐나 — 적 = 공격 · 아군 병사 = 그 부대 호위 · 지휘관 = 복귀 · 그 밖 = 땅(이동·대기). 표현의 미리보기도 같은 것을 쓴다. */
  resolveDeputyTarget(x: number, z: number): { kind: 'move' | 'attack' | 'escort' | 'return'; target: number; x: number; z: number } {
    const w = this.world, r = this.rules.deputy.dispatch?.pickRadius ?? 0.9; let best = -1, bd = r * r;
    for (const u of w.units) { if (u.state === 'dead' || u.role === 'deputy') continue; const d = (u.x - x) * (u.x - x) + (u.z - z) * (u.z - z); if (d < bd) { bd = d; best = u.id; } }   // 부관(전원)은 찍기 대상이 아니다 — 부관 위를 찍으면 그 자리로 이동
    if (best >= 0) {
      const u = w.units[best];
      if (u.team === 1) return { kind: 'attack', target: best, x: u.x, z: u.z };
      if (u.role === 'commander') return { kind: 'return', target: -1, x: u.x, z: u.z };
      if (u.role === 'soldier' && u.squad >= 0) return { kind: 'escort', target: u.squad, x: u.x, z: u.z };
    }
    return { kind: 'move', target: -1, x, z };
  }
  /** 위임 카드(Round 17 C, E 모드 Z/X): stance 0 공격 · 1 방어 — 고르면 다음 아군 병사 클릭이 «그 분대 통솔권 위임». 같은 카드 다시 = 해제(보통 파견으로). 부관 모드가 아니면 들어가면서. 규칙 없으면 false. */
  selectLead(stance: number): boolean {
    if (!this.rules.deputy.lead?.enabled || !this.rules.deputy.dispatch) return false;
    const t = this.world.tactic; if (t.phase === 'none' || t.mode !== 'deputy') this.queue({ type: 'tacticMode', on: true, mode: 'deputy' });
    this.fixDepSel(); this.ultMode = false;
    this.sel = this.sel.kind === 'lead' && this.sel.stance === stance ? { kind: 'none' } : { kind: 'lead', stance }; return true;
  }
  /** 위임 미리보기: 찍은 자리의 아군 병사 분대(없으면 −1) — 땅·적·지휘관·부관은 위임 대상이 아니다. */
  leadTargetAt(x: number, z: number): number { const t = this.resolveDeputyTarget(x, z); return t.kind === 'escort' ? t.target : -1; }
  /** R «복귀» 카드 — 부관 명령 모드 정지 중이면 바로 명령. */
  deputyReturn(): boolean {
    if (this.world.tactic.phase !== 'aiming' || this.world.tactic.mode !== 'deputy' || !this.rules.deputy.dispatch) return false;
    const d = this.world.units[this.world.deputyIds[this.depSel]]; if (!d || d.state === 'dead' || (d.cmd === 0 && d.lead < 0)) return false;   // 이미 동행 중이면 아무 일도 없다(흐린 카드 — 정지도 안 풀림)
    this.queue({ type: 'deputyOrder', d: this.depSel, kind: 'return', x: 0, z: 0, target: -1 }); this.sel = { kind: 'none' }; return true;
  }
  /** 조준 확정 — 조준점은 «시뮬 좌표»(화면 좌표 아님 → 카메라·화면비와 무관하게 리플레이). */
  confirmAt(x: number, z: number): boolean {
    if (this.world.tactic.phase !== 'aiming') return false;
    const sq = this.squadsArg();   // 수동 선택 분대(Round 17) — 자동이면 안 붙임(명령 기록이 옛 모양 그대로)
    if (this.sel.kind === 'move') { if (this.world.tactic.mode !== 'tactic' || this.moveCandidates() === 0) return false; this.queue(sq === undefined ? { type: 'soldierMove', x: q(x), z: q(z) } : { type: 'soldierMove', x: q(x), z: q(z), squads: sq }); }
    else if (this.sel.kind === 'slot') { if (this.world.tactic.mode !== 'tactic' || this.world.slots[this.sel.index].cd > 0) return false; this.queue(sq === undefined ? { type: 'tactic', slot: this.sel.index, x: q(x), z: q(z) } : { type: 'tactic', slot: this.sel.index, x: q(x), z: q(z), squads: sq }); }
    else if (this.sel.kind === 'deputy') { if (this.world.tactic.mode !== 'deputy' || !canDeputy(this.world, this.sel.index, this.sel.d)) return false; this.queue({ type: 'deputy', skill: this.sel.index, d: this.sel.d, x: q(x), z: q(z) }); }   // 고른 부관의 필살기
    else if (this.sel.kind === 'none' && this.world.tactic.mode === 'deputy' && this.rules.deputy.dispatch) { const t = this.resolveDeputyTarget(x, z); this.queue({ type: 'deputyOrder', d: this.depSel, kind: t.kind, x: q(t.x), z: q(t.z), target: t.target }); }   // 골라 둔 부관(depSel)에게
    else if (this.sel.kind === 'lead' && this.world.tactic.mode === 'deputy' && this.rules.deputy.lead?.enabled) { const si = this.leadTargetAt(x, z); if (si < 0) return false; const t = this.resolveDeputyTarget(x, z); this.queue({ type: 'deputyOrder', d: this.depSel, kind: 'lead', x: q(t.x), z: q(t.z), target: si, stance: this.sel.stance }); }   // 위임(Round 17 C): 아군 병사가 아니면 명령 없음(정지 유지)
    else return false;
    this.sel = { kind: 'none' }; this.ultMode = false; return true;
  }
  cancel(): void { if (this.world.tactic.phase !== 'none') this.queue({ type: 'tacticMode', on: false }); this.sel = { kind: 'none' }; this.ultMode = false; }

  /** 아레나 팀 전술 버튼(지시서 3-12 · 키 1·2·3): 지금 받힐 명령이면 넣고 true, 아니면 false(화면은 흔들림).
   *  미리 보는 조건 = 시뮬 setTeamTactic 과 같다(전술 켬 · 있는 전술 · 지금 전술과 다름 · 쿨 지남 · 판 끝 아님) + 아직 안 들어간 전술 명령이 없음(정지 중 두 번 누르기).
   *  명령은 다음 step 맨 앞(틱을 올리기 전 — 그때 w.tick 은 지금 값)에 적용되므로 쿨은 지금 틱으로 본다. 정본 판정은 시뮬이다(여기서 받아도 시뮬이 거절하면 기록에 안 남음). */
  requestTeamTactic(id: string): boolean {
    const w = this.world, T = w.rules.arena?.enabled ? w.rules.arena.tactics : undefined;
    if (!T?.enabled || w.result || this.pending.some(c => c.type === 'teamTactic')) return false;
    const k = Object.keys(T.defs).indexOf(id);
    if (k < 0 || w.arenaTactic[0] === k || w.tick < w.arenaTacticCd[0]) return false;
    this.queue({ type: 'teamTactic', tactic: id }); return true;
  }

  // ── 조작 기사(추측판 2026-11-16 — rules.arena.pilot 스위치): 이동 의도는 바뀔 때만 명령으로(0.01 단위) · 대시·방어는 누른 순간 한 번 ──
  private lastPilot = { x: 0, z: 0 };
  setPilot(x: number, z: number): void { if (!this.world.pilot) return; const mx = q(x), mz = q(z); if (mx === this.lastPilot.x && mz === this.lastPilot.z) return; this.lastPilot = { x: mx, z: mz }; this.queue({ type: 'pilotMove', x: mx, z: mz }); }
  /** 대시·방어·액티브(조작 다듬기 2026-11-16): 누른 것은 큐에 넣고 다음 틱 맨 앞에서 시뮬이 소비한다(프레임 사이의 빠른 탭도 안 사라짐). 돌려주는 값 = 시뮬이 어떻게 받을지(now 바로 · buffer 잠깐 기억 · no 안 받음 —
   *  화면의 단추가 누른 프레임에 반응하는 데 쓴다 · 정본 판정은 시뮬). 안 받을 것은 큐에 넣지 않는다 — 연타해도 기록이 늘지 않는다. */
  pilotPress(act: PilotAct): 'now' | 'buffer' | 'no' {
    const can = pilotCan(this.world, act); if (can === 'no') return 'no';
    const type = act === 'dash' ? 'pilotDash' : act === 'guard' ? 'pilotGuard' : 'pilotSkill';
    if (!this.pending.some(c => c.type === type)) this.queue({ type });
    return can;
  }
  pilotDash(): boolean { return this.pilotPress('dash') !== 'no'; }
  pilotGuard(): boolean { return this.pilotPress('guard') !== 'no'; }
  /** 전투 중 기사 바꾸기(swap 스위치): 아군 slot 번째 기사로. */
  pilotSwap(slot: number): boolean {
    const w = this.world, P = w.pilot, S = w.rules.arena?.pilot?.swap; if (!P || !S?.enabled || w.result || w.tick < P.swapCd || this.pending.some(c => c.type === 'pilotSwap')) return false;
    const t = w.units.filter(u => u.disp >= 0 && u.team === 0)[slot]; if (!t || t.id === P.id || t.state === 'dead') return false;
    this.queue({ type: 'pilotSwap', slot }); return true;
  }

  /** 아직 안 들어간(정지 중 받아 둔) 팀 전술 명령의 전술 이름 — 없으면 null(아레나 HUD «예약» 표시 · 검토 반영 2026-11-02). */
  pendingTeamTactic(): string | null { const c = this.pending.find(x => x.type === 'teamTactic'); return c && c.type === 'teamTactic' ? c.tactic : null; }

  /** 한 프레임: 실제 경과 시간 → 몇 틱 돌릴지 정하고 돌린다. 돌려주는 값 = 돌린 틱 수·시뮬에 쓴 시간(ms). */
  frame(realDt: number, now: () => number = () => 0): { ticks: number; simMs: number } {
    const w = this.world;
    // 사람이 고른 배속·정지(아레나 — 무쌍은 늘 1): 명령 모드 단계(정지 0 · 감속 slowScale · 보통 1) 배율에 곱한다. 틱 공급만 바뀐다(★5)
    const user = this.paused ? 0 : this.speed;
    this.loop.simScale = (w.tactic.phase === 'aiming' ? 0 : w.tactic.phase === 'slowing' ? this.rules.tactics.slowScale : 1) * user;
    if (this.hitStopLeft > 0 && w.tactic.phase === 'none') { this.hitStopLeft -= realDt; this.loop.simScale = 0; }
    let n = this.loop.advance(realDt);
    const supplied = n;   // 실제 시간으로 내준 틱 수(아래 «정지 중 한 번» 강제 틱은 누산기를 안 써서 여기 안 든다)
    this.events.length = 0;
    const t0 = now();
    let ran = 0;
    // 틱 공급은 «실제 시간 × simScale» 뿐이다. 예외는 정지(aiming) 하나: 확정·취소 명령은 바로 적용하고(확정이면 이 호출에서 재개),
    // 자동 조종이면 봇에게 한 번 기회를 준다(안 주면 영원히 정지 — 실측 버그). 그 밖의 대기 명령은 다음 틱을 기다린다.
    // (예전엔 대기 명령만 있으면 틱을 더 돌려 120·144Hz 연속 입력에서 게임이 2배 이상 빨라졌다 — 적대검증 2026-10-11 실측)
    if (n === 0 && w.tactic.phase === 'aiming' && (this.pending.length || this.autopilot)) n = 1;
    for (let i = 0; i < n && !w.result; i++) {
      const cmds = i === 0 ? this.pending.splice(0) : [];
      if (this.autopilot) cmds.push(...this.autopilot(w));
      const before = w.tick;
      this.rec.step(w, cmds);
      for (const e of w.events) this.events.push(e);
      if (w.tick !== before) ran++;
      else if (i < supplied) this.loop.refund();                          // 내준 틱이 진행 안 됨(Q·R 로 그 틱에서 정지 진입) → 시간을 돌려준다(보간 계수가 줄어 화면이 뒤로 튀지 않게)
      if (w.tactic.phase === 'aiming' && !this.autopilot) break;          // 정지에 들어가면 남은 틱은 버린다
      // 감속 진입: 이 프레임의 남은 틱은 버리고 다음 프레임부터 감속(기기마다 감속 길이가 같게) — «보통 배율»은 사람이 고른 배속(무쌍 = 1)
      if (w.tactic.phase !== 'none' && user > 0 && this.loop.simScale === user && !this.autopilot) { this.loop.simScale = (w.tactic.phase === 'aiming' ? 0 : this.rules.tactics.slowScale) * user; this.loop.resetAccumulator(); break; }
    }
    if (w.result) this.pending.length = 0;
    // 명령 모드 밖이면 고른 것을 지운다 — 단, 모드에 들어가는 명령이 아직 대기 중이면(이 프레임에 틱이 0개: 120·144Hz·히트스톱) 지우지 않는다
    // (지우면 Q 로 골라 둔 «이동»·1·2·3 이 풀려 다음 땅 클릭이 무시됐다 — 적대검증 2026-10-11 실측: 120Hz 6/12 · 144Hz 5/12)
    if (w.tactic.phase === 'none' && this.sel.kind !== 'none' && !this.autopilot && !this.pending.some(c => c.type === 'tacticMode' && c.on)) this.sel = { kind: 'none' };
    if (ran > 0 && w.tactic.phase === 'none') this.ultMode = false;
    if (this.selSquads && ran > 0) { const alive = new Set(this.squadViews().map(v => v.id)); const kept = this.selSquads.filter(si => alive.has(si)); if (kept.length !== this.selSquads.length) this.selSquads = kept.length ? kept : null; }   // 전멸한 분대만 선택에서 지운다(멀어진 것은 유지 — 2-2)   // 정지가 끝났으면(틱이 흘렀고 모드 없음) 필살기 모드도 끝(Round 15) — 막 들어가는 프레임(명령 대기 중)엔 풀지 않는다
    return { ticks: ran, simMs: now() - t0 };
  }

  summary() { return summarize(this.world, this.rec); }
}

// 우리 시뮬 ↔ 점 그림 화면을 잇는 얇은 층(읽기만). 규칙 코드(src/sim · src/game)는 고치지 않는다.
// 규칙 = 지금 통의 기본 화면과 같은 길(명세 판 — specPlacedRules: arena.json → arenaBonds.json → arenaSpec.json + 팀 전술 기본 자리).
// 세계는 createWorld 로 만들고 60틱/초로 step 한다(runArena 가 한 판을 도는 것과 같은 호출). 방침 단추 = 시뮬 명령 teamTactic 하나(★4 — 입력은 명령으로만).
// 이 층은 시뮬 이벤트를 듣고 «보일 것»(번쩍 · 밀림 · 때리기 자세 · 말풍선 · 화살 · 궁극기 고리)만 기억한다 — 세계를 바꾸지 않고 world.rng 를 쓰지 않는다(★9).
import rulesJson from '../../src/data/rules.json' with { type: 'json' };
import textJson from '../../src/data/arenaText.json' with { type: 'json' };
import type { Rules } from '../../src/sim/rules.ts';
import type { World, Unit } from '../../src/sim/types.ts';
import type { Command } from '../../src/sim/commands.ts';
import { createWorld, step } from '../../src/sim/world.ts';
import { arenaKnights, dispositionName, tacticKeys } from '../../src/sim/arena.ts';
import { specPlacedRules } from '../../src/game/arenaFormation.ts';
import type { Kind } from './dummyArt.ts';

type Text = { dispositions: Record<string, { tag: string; color: string; icon: string }>; intent: { byMode: Record<string, string>; byReason: Record<string, string> }; speech: Record<string, Record<string, string>>; orders: { keep: string } };
const TEXT = textJson as unknown as Text;
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/** 유닛 종류 → 더미 그림 갈래(아군 셋은 무기로 · 적은 가까이 붙는 잡몹 / 쏘는 궁수 둘로). */
export function kindOf(rules: Rules, type: string, team: number): Kind {
  const ut = rules.unitTypes[type] as (Rules['unitTypes'][string] & { cls?: string; weapon?: string }) | undefined;
  const ranged = !!(ut?.projectile || ut?.caster);
  if (team !== 0) return ranged ? 'archer' : 'brute';
  if (ranged) return 'bow';
  const w = `${ut?.cls ?? ''} ${ut?.weapon ?? ''}`.toLowerCase();
  return w.includes('lance') ? 'spear' : 'sword';
}

export type Bubble = { text: string; until: number };
export type Look = {
  id: number; team: 0 | 1; kind: Kind; name: string; disp: string; mark: string; color: string;
  flashUntil: number; knockX: number; knockUntil: number; strikeUntil: number;
  walk: number; lastX: number; lastZ: number; vx: number; vz: number;
  bubble: Bubble | null; lastBubble: number; engaged: boolean; orderUntil: number; orderSaid: boolean;
};
export type Arrow = { id: number; t0: number; t1: number; x0: number; z0: number; x1: number; z1: number; lob: boolean };
export type Ring = { by: number; x: number; z: number; t0: number; t1: number; team: 0 | 1; kind: 'warn' | 'boom' };
export type Pop = { x: number; z: number; t0: number; text: string; team: 0 | 1 };

/** 말풍선 간격(틱): 한 기사가 이보다 자주 말하지 않는다 · 한 번에 떠 있는 수 상한 · 떠 있는 길이. */
const BUBBLE_GAP = 210, BUBBLE_MAX = 3, BUBBLE_LIFE = 110;

export class Battle {
  readonly base: Rules = clone(rulesJson) as unknown as Rules;
  rules!: Rules; world!: World; looks: Look[] = [];
  arrows: Arrow[] = []; rings: Ring[] = []; pops: Pop[] = [];
  tacticKeys: string[] = []; tacticLabels: string[] = [];
  banner: { text: string; until: number } | null = null;
  /** 이번 판에 실제로 들어간 명령(틱 · 명령) — 보고 · 재현용. */
  applied: { t: number; c: Command }[] = [];
  private queued: Command[] = [];

  readonly seed: number;
  /** 말풍선을 띄우는 진영(제제 결정 2026-11-22 «말풍선은 우리 기사만» — 겹침을 줄이고 우리 기사의 성향에 눈이 가게). 비교 · 시험용으로만 [0, 1]. */
  readonly speakers: readonly number[];
  constructor(seed: number, speakers: readonly number[] = [0]) { this.seed = seed; this.speakers = speakers; this.reset(); }

  reset() {
    this.rules = specPlacedRules(this.base);
    this.world = createWorld(this.rules, this.seed);
    const A = this.rules.arena!;
    this.tacticKeys = tacticKeys(A);
    this.tacticLabels = this.tacticKeys.map(k => A.tactics!.defs[k].label ?? k);
    const names = A.teams;
    this.looks = arenaKnights(this.world).map(u => {
      const slot = arenaKnights(this.world, u.team).indexOf(u), disp = dispositionName(this.rules, u.disp), D = TEXT.dispositions[disp];
      return {
        id: u.id, team: u.team, kind: kindOf(this.rules, u.type, u.team), name: names[u.team]?.[slot]?.name ?? u.type, disp,
        mark: D?.icon ?? 'star', color: D?.color ?? '#c8c4d8',
        flashUntil: -1, knockX: 0, knockUntil: -1, strikeUntil: -1, walk: 0, lastX: u.x, lastZ: u.z, vx: 0, vz: 0,
        bubble: null, lastBubble: -9999, engaged: false, orderUntil: -1, orderSaid: false,
      };
    });
    this.arrows = []; this.rings = []; this.pops = []; this.banner = null; this.applied = []; this.queued = [];
  }

  unit(id: number): Unit { return this.world.units[id]; }
  get tick() { return this.world.tick; }
  get over() { return !!this.world.result; }
  /** 지금 방침 번호 · 다시 바꿀 수 있는 틱. */
  get tactic() { return this.world.arenaTactic[0]; }
  get tacticReadyAt() { return this.world.arenaTacticCd[0]; }
  timeLeftSec() { return Math.max(0, this.rules.battle.durationSec - this.world.tick / 60); }

  /** 방침 단추: 다음 틱에 명령으로 넣는다. 시뮬이 거절하면(쿨 · 같은 방침) 아무 일도 없다. */
  press(i: number): 'ok' | 'same' | 'wait' {
    const key = this.tacticKeys[i]; if (!key || this.over) return 'same';
    if (this.world.arenaTactic[0] === i) return 'same';
    if (this.world.tick < this.world.arenaTacticCd[0]) return 'wait';
    this.queued.push({ type: 'teamTactic', tactic: key });
    return 'ok';
  }

  /** 한 틱. */
  stepOnce() {
    if (this.over) return;
    const w = this.world, cmds = this.queued; this.queued = [];
    const applied = step(w, cmds);
    for (const c of applied) this.applied.push({ t: w.tick, c });
    this.listen();
    for (const L of this.looks) {
      const u = this.unit(L.id), dx = u.x - L.lastX, dz = u.z - L.lastZ;
      L.vx = L.vx * 0.8 + dx * 0.2; L.vz = L.vz * 0.8 + dz * 0.2;
      L.walk += Math.sqrt(dx * dx + dz * dz); L.lastX = u.x; L.lastZ = u.z;
      if (L.orderUntil >= 0 && w.tick >= L.orderUntil) { if (!L.orderSaid && u.state !== 'dead') this.say(L, TEXT.orders.keep, true); L.orderUntil = -1; }
      if (L.bubble && w.tick >= L.bubble.until) L.bubble = null;
    }
    this.arrows = this.arrows.filter(a => w.tick <= a.t1);
    this.rings = this.rings.filter(r => w.tick <= r.t1);
    this.pops = this.pops.filter(p => w.tick - p.t0 < 40);
    if (this.banner && w.tick >= this.banner.until) this.banner = null;
  }

  private look(id: number) { return this.looks.find(L => L.id === id); }
  private say(L: Look, text: string | undefined, force = false) {
    if (!text || !this.speakers.includes(L.team)) return;
    if (this.looks.some(x => x !== L && x.bubble?.text === text)) return;   // 같은 말이 이미 떠 있으면 한 번만(방침 직후 «하던 대로» 셋이 겹치던 것)
    const t = this.world.tick;
    if (!force && t - L.lastBubble < BUBBLE_GAP) return;
    if (!force && this.looks.filter(x => x.bubble).length >= BUBBLE_MAX) return;
    L.bubble = { text, until: t + BUBBLE_LIFE }; L.lastBubble = t;
  }

  private listen() {
    const w = this.world, t = w.tick;
    for (const e of w.events) {
      if (e.type === 'hit') {
        const L = this.look(e.dst), S = this.look(e.src);
        if (S) S.strikeUntil = t + 9;
        if (L) {
          L.flashUntil = t + 2;   // 한두 프레임 하양
          const su = this.unit(e.src), du = this.unit(e.dst);
          L.knockX = su && du ? Math.sign(du.x - su.x) || 1 : 0; L.knockUntil = t + 4;
          if (e.dmg >= 1) this.pops.push({ x: du.x, z: du.z, t0: t, text: String(Math.round(e.dmg)), team: du.team as 0 | 1 });
        }
      } else if (e.type === 'shoot') {
        const S = this.look(e.src), su = this.unit(e.src); if (S) S.strikeUntil = t + 10;
        if (su) this.arrows.push({ id: e.id, t0: t, t1: Math.max(t + 1, e.arrive), x0: su.x, z0: su.z, x1: e.tx, z1: e.tz, lob: e.lob });
      } else if (e.type === 'arrowLand') {
        this.arrows = this.arrows.filter(a => a.id !== e.id);
      } else if (e.type === 'enemyUlt') {
        const L = this.look(e.id); if (L) this.say(L, TEXT.speech[L.disp]?.ult, true);
        this.rings.push({ by: e.id, x: e.x, z: e.z, t0: t, t1: t + Math.max(10, e.ticks), team: (this.unit(e.id)?.team ?? 1) as 0 | 1, kind: 'warn' });
      } else if (e.type === 'ultLand' || e.type === 'deputyLand') {
        const by = e.type === 'ultLand' ? this.unit(e.id) : undefined;
        this.rings = this.rings.filter(r => !(r.kind === 'warn' && Math.abs(r.x - e.x) < 0.01 && Math.abs(r.z - e.z) < 0.01));
        this.rings.push({ by: -1, x: e.x, z: e.z, t0: t, t1: t + 18, team: (by?.team ?? 0) as 0 | 1, kind: 'boom' });
      } else if (e.type === 'enemyUltEnd' && e.reason !== 'cast') {
        this.rings = this.rings.filter(r => !(r.kind === 'warn' && r.by === e.id));
      } else if (e.type === 'intent') {
        const L = this.look(e.id); if (!L) continue;
        const sp = TEXT.speech[L.disp];
        let line = e.mode === 'engage' ? TEXT.intent.byReason[e.reason] : TEXT.intent.byMode[e.mode] ?? TEXT.intent.byReason[e.reason];
        if (!L.engaged && e.mode === 'engage') { L.engaged = true; line = sp?.firstEngage ?? line; }
        if (L.orderUntil >= 0 && !L.orderSaid) { L.orderSaid = true; this.say(L, line, true); }
        else this.say(L, line);
      } else if (e.type === 'retreat' && e.phase === 'start') {
        const L = this.look(e.id); if (L) this.say(L, TEXT.speech[L.disp]?.retreat);
      } else if (e.type === 'death') {
        const D = this.look(e.id); if (D) D.bubble = null;
        for (const L of this.looks) if (D && L.team === D.team && L.id !== D.id && this.unit(L.id).state !== 'dead') { this.say(L, TEXT.speech[L.disp]?.allyDown); break; }
      } else if (e.type === 'teamTactic' && e.team === 0) {
        const i = this.tacticKeys.indexOf(e.tactic);
        this.banner = { text: `방침: ${this.tacticLabels[i] ?? e.tactic}`, until: t + 90 };
        for (const L of this.looks) if (L.team === 0 && this.unit(L.id).state !== 'dead') { L.orderUntil = t + 30; L.orderSaid = false; }
      } else if (e.type === 'combo') {
        this.banner = { text: '연계!', until: t + 60 };
      }
    }
  }
}

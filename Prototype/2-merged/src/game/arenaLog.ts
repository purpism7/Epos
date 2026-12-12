// 아레나 전투 기록 줄(v0 화면 2단계 — 지시서 3-9): 이벤트 → 한 줄(«0:12 검 기사(전방 돌파)가 적 마법 기사를 쓰러뜨림»). 순수(DOM 없음 — Node 시험).
//   적는 것 = 처치(death) · 필살기 시전(예고 끝 실제 발동 enemyUltEnd cast) · 물러섬(retreat start) · 보호 시작(guard — 같은 기사·같은 대상은 다시 안 적고, guardGapSec 안엔 안 적음) ·
//   팀 전술 바꿈(teamTactic) · 손맛 순간(쓸어버림·차단·구했다 — 금색 강조 줄, 시전 차단은 이 줄 하나로만). 성향 이름을 괄호로 붙인다(성향과 결과를 잇는 연습).
// 줄마다 그림 이름(문구 표 logIcon · moments.*.icon)과 팀(아군 0 · 적 1)을 함께 — «글 안 읽고»도 그림·색으로 무엇이 일어났는지 보이게.
import type { SimEvent, World } from '../sim/types.ts';
import { arenaKnights, dispositionName } from '../sim/arena.ts';
import { secToTicks, ticksToSec } from '../sim/time.ts';
import { knightName } from './arenaStats.ts';
import type { Moment } from './arenaMoments.ts';
import { clockText, fillKo, type ArenaText } from './arenaText.ts';

export type LogEntry = { t: number; time: string; icon: string; team: 0 | 1 | -1; text: string; hot: boolean; kind: string };
type Who = { name: string; disp: string; team: 0 | 1 };

export class ArenaLogBook {
  readonly text: ArenaText;
  readonly guardGapSec: number;
  entries: LogEntry[] = [];
  private who = new Map<number, Who>();
  private skills = new Map<string, string>();
  private tactics = new Map<string, string>();
  private lastGuard = new Map<number, { t: number; ally: number }>();
  constructor(text: ArenaText, guardGapSec: number) { this.text = text; this.guardGapSec = guardGapSec; }

  /** 새 판: 이름·성향 이름·기술 이름·전술 이름을 세계에서 읽어 둔다. */
  begin(w: World): void {
    this.entries = []; this.who.clear(); this.lastGuard.clear(); this.skills.clear(); this.tactics.clear();
    for (const u of arenaKnights(w)) { const d = dispositionName(w.rules, u.disp); this.who.set(u.id, { name: knightName(w, u), disp: w.rules.dispositions?.[d]?.label ?? d, team: u.team }); }
    for (const k of w.rules.deputy.skills) this.skills.set(k.id, k.name ?? k.id);
    for (const [k, d] of Object.entries(w.rules.arena?.tactics?.defs ?? {})) this.tactics.set(k, d.label);
  }
  private line(t: number, kind: string, icon: string, team: 0 | 1 | -1, text: string, hot = false): LogEntry {
    const e: LogEntry = { t, time: clockText(ticksToSec(t)), icon, team, text, hot, kind }; this.entries.push(e); return e;
  }
  /** 이번 프레임 이벤트 → 새 줄(순서 그대로). */
  feed(events: readonly SimEvent[]): LogEntry[] {
    const L = this.text.log, I = this.text.logIcon, out: LogEntry[] = [];
    for (const e of events) {
      if (e.type === 'death') {
        const v = this.who.get(e.id), k = this.who.get(e.by); if (!v) continue;
        out.push(this.line(e.t, 'kill', I.kill, k ? k.team : (v.team === 0 ? 1 : 0), fillKo(L.kill, { killer: k?.name ?? '?', killerDisp: k?.disp ?? '?', victim: v.name })));
      } else if (e.type === 'enemyUltEnd' && e.reason === 'cast') {
        const u = this.who.get(e.id); if (!u) continue;
        out.push(this.line(e.t, 'ult', I.ult, u.team, fillKo(L.ult, { name: u.name, disp: u.disp, skill: this.skills.get(e.skill) ?? e.skill })));
      } else if (e.type === 'retreat' && e.phase === 'start') {
        const u = this.who.get(e.id); if (!u) continue;
        out.push(this.line(e.t, 'retreat', I.retreat, u.team, fillKo(L.retreat, { name: u.name, disp: u.disp })));
      } else if (e.type === 'guard') {
        const u = this.who.get(e.id), a = this.who.get(e.ally); if (!u || !a) continue;
        const last = this.lastGuard.get(e.id); if (last && (last.ally === e.ally || e.t - last.t < secToTicks(this.guardGapSec))) continue;
        this.lastGuard.set(e.id, { t: e.t, ally: e.ally });
        out.push(this.line(e.t, 'guard', I.guard, u.team, fillKo(L.guard, { name: u.name, disp: u.disp, ally: a.name })));
      } else if (e.type === 'combo') {
        // 호응(9단계 연계): 참여한 기사마다 한 줄 — «창 기사(보호 우선)가 검 기사의 필살기에 호응 — «방벽 돌파»»
        const a = this.who.get(e.id), b = this.who.get(e.by); if (!a || !b) continue;
        const C = this.text.combo;
        out.push(this.line(e.t, 'combo', I.combo ?? 'link', b.team, fillKo(C.log, { a: a.name, b: b.name, bDisp: b.disp, name: C.special[e.special]?.name ?? C.generic.name })));
      } else if (e.type === 'teamTactic') {
        out.push(this.line(e.t, 'tactic', I.tactic, e.team, fillKo(L.tactic, { tactic: this.tactics.get(e.tactic) ?? e.tactic })));
      }
    }
    return out;
  }
  /** 손맛 순간 한 줄 글(기록 줄·결과 창 «결정적 장면» 목록이 같은 글). */
  momentText(m: Moment): string {
    const u = this.who.get(m.by);
    return fillKo(this.text.moments[m.kind].log, { name: u?.name ?? '?', disp: u?.disp ?? '?', n: m.n, victim: this.who.get(m.foe)?.name ?? '?', ally: this.who.get(m.ally)?.name ?? '?' });
  }
  /** 손맛 순간 줄(금색 강조). */
  moment(m: Moment): LogEntry { return this.line(m.t, m.kind, this.text.moments[m.kind].icon, m.team, this.momentText(m), true); }
  /** 손맛 순간 배너 아래 작은 글(누가). */
  momentSub(m: Moment): string {
    return fillKo(this.text.moments[m.kind].sub, { name: this.who.get(m.by)?.name ?? '?', n: m.n, victim: this.who.get(m.foe)?.name ?? '?', ally: this.who.get(m.ally)?.name ?? '?' });
  }
  /** 최근 n 줄(시간 순 — 같은 틱이면 들어온 순서). */
  recent(n: number): LogEntry[] { return this.entries.slice(-n); }
}

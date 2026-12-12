// NPC 대사 고르기(Round 26 A-01 — 제제 «나중에 쉽게 다른 대사로 변경할 수 있도록 의도와 조건을 정리»): 데이터(src/data/dialogue.json)만 읽는 순수 모듈.
//   찾는 차례 = char:<캐릭터 ID> → class:<클래스>@enemy(적일 때) → class:<클래스> → *@enemy(적일 때) → *(공통). 없으면 null(오류 아님).
//   문구 안 {target} 같은 자리표시는 vars 로 채운다(Round 27: «적 {target} 발견!» → «적 지휘관 발견!»).
//   사건마다 우선순위(priority — 카드가 겹칠 때 높은 것이 이김)·반복 제한(cooldownSec — 같은 캐릭터·같은 사건은 이 시간 안에 다시 안 말함)·표시 길이(holdSec, 없으면 카드 기본).
//   시계는 실제 시간(표현 시계) — 대사는 화면 연출이라 시뮬에 없다(★9).
export type DialogueEvent = { priority: number; cooldownSec: number; holdSec?: number; note?: string };
export type DialogueDb = { events: Record<string, DialogueEvent>; lines: Record<string, Record<string, string>> };
export type Line = { text: string; priority: number; holdSec?: number; event: string; from: string };
export type Vars = Record<string, string>;
const fill = (t: string, vars?: Vars) => vars ? t.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m) : t;

export class Dialogue {
  private db: DialogueDb; private last = new Map<string, number>();
  constructor(db: DialogueDb) { this.db = db; }
  /** 어느 표에서 찾았나까지 돌려준다(시험·설명용). enemy = 적 진영이면 class:…@enemy 표를 먼저 본다. */
  lookup(charId: string, cls: string | undefined, event: string, enemy = false, vars?: Vars): Line | null {
    const ev = this.db.events[event]; if (!ev) return null;
    const keys = [`char:${charId}`, ...(cls ? (enemy ? [`class:${cls}@enemy`, `class:${cls}`] : [`class:${cls}`]) : []), ...(enemy ? ['*@enemy'] : []), '*'];
    for (const k of keys) { const t = this.db.lines[k]?.[event]; if (t) return { text: fill(t, vars), priority: ev.priority, holdSec: ev.holdSec, event, from: k }; }
    return null;
  }
  /** 반복 제한까지 적용한 선택: clock(초) 기준으로 같은 캐릭터·사건이 cooldownSec 안이면 null. */
  pick(charId: string, cls: string | undefined, event: string, clock: number, enemy = false, vars?: Vars): Line | null {
    const line = this.lookup(charId, cls, event, enemy, vars); if (!line) return null;
    const ev = this.db.events[event], key = `${charId}|${event}`, prev = this.last.get(key);
    if (prev !== undefined && ev.cooldownSec > 0 && clock - prev < ev.cooldownSec) return null;
    this.last.set(key, clock); return line;
  }
  reset(): void { this.last.clear(); }
}

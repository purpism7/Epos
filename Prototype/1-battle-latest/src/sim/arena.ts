// 아레나(v0 — 기사 N vs N 성향 자동 전투, 2026-11-02 제제 확정 «v0 = 기사 3 vs 3 성향 자동 전투 한 판 · 캐릭터 조작 보류»).
// rules.arena.enabled 일 때만 쓰인다(키 없음·false = 옛 무쌍 그대로 — 옛 시험·골든 불변).
// 규칙 표 = src/data/arena.json 을 rules.json 위에 덮어쓴 것(게임 층 src/game/arenaRules.ts). 시뮬은 합쳐진 규칙만 안다.
// 이 파일 = 세계 준비(팀 명단 → 기사 생성) · 규칙 표 검사 · 승패 판정 · 여러 시스템이 같이 쓰는 읽기 함수.
// 틱마다의 판단(표적·의도·물러섬·엄호)은 systems/disposition.ts, 이동은 systems/movement.ts 의 아레나 갈래.
import type { ArenaKnight, ArenaRule, ArenaTacticDef, DispositionDef, MentalStats, MissionDef, Rules, UnitType } from './rules.ts';
import { GUARD_ART_MID, MENTAL_FULL, NIMBLE_MID, TENACITY_MID } from './mental.ts';
import type { ArenaModeName, ArenaReason, Unit, World } from './types.ts';
import { range } from './rng.ts';
import { secToTicks } from './time.ts';

/** Unit.mode 번호 */
export const MODE_ENGAGE = 0, MODE_HOLD = 1, MODE_GUARD = 2, MODE_REAR = 3, MODE_RETREAT = 4;
export const MODE_NAMES: readonly ArenaModeName[] = ['engage', 'hold', 'guard', 'rear', 'retreat'];
/** Unit.why 번호 = 이 목록의 순서(intent 이벤트의 reason). 새 이유는 끝에만 덧붙인다(번호 유지).
 *  counter = 구역 밖이지만 맞붙은 적에게 반격 · fleeing = 물러서는 적을 쫓음(추격 집착) · ranged = 사거리 안 원거리·시전자 위협(후방 유지) — 2026-11-02 검토 반영. */
export const REASONS: readonly ArenaReason[] = ['nearest', 'weakest', 'protect', 'duel', 'backline', 'cluster', 'retreat', 'hold', 'guard', 'counter', 'fleeing', 'ranged', 'affinity', 'help'];   // help = 이웃 돕기(판단 명세 2-10 ④ · 2026-11-28) — 끝에 덧붙임(앞 번호 · 옛 해시 그대로)
/** Unit.holdWhy 번호 = 이 목록의 순서(ultHold 이벤트의 reason). */
export const HOLD_REASONS = ['cluster', 'save'] as const;

export function arenaRule(w: World): ArenaRule | null { const A = w.rules.arena; return A?.enabled ? A : null; }
export function arenaOn(rules: Rules): boolean { return rules.arena?.enabled === true; }

/** 동시 처리 묶음의 이벤트 약속(아레나): w.events[from..] 안에서 쓰러짐(death)을 묶음 끝으로 옮긴다(나머지 순서는 그대로).
 *  같은 틱에 «동시»로 친 타격·착탄은 먼저 맞아 쓰러진 기사의 타격도 그대로 일어난다 — 이벤트도 «이번 묶음의 타격 전부 → 쓰러짐 전부» 순서로 내서
 *  화면이 «쓰러진 뒤 휘두르는» 그림을 그리지 않게 한다(검토 지적 2026-11-02). */
export function deathsLast(w: World, from: number): void {
  const ev = w.events; if (ev.length - from < 2) return;
  const tail = ev.splice(from);
  for (const e of tail) if (e.type !== 'death') ev.push(e);
  for (const e of tail) if (e.type === 'death') ev.push(e);
}

/** 성향 키 목록(키 순서 = 성향 번호). */
export function dispositionKeys(rules: Rules): string[] { return Object.keys(rules.dispositions ?? {}); }
export function dispositionOf(w: World, u: Unit): DispositionDef | null {
  if (u.disp < 0) return null;
  const k = dispositionKeys(w.rules)[u.disp];
  return k === undefined ? null : w.rules.dispositions![k];
}
export function dispositionName(rules: Rules, disp: number): string { return dispositionKeys(rules)[disp] ?? ''; }
/** 그 기사의 임무(명세 맞춤 2026-11-16 — 없으면 null = 구역 없음 · 옛 판). */
export function missionOf(w: World, u: Unit): MissionDef | null {
  const M = w.rules.arena?.missions; if (!M || u.mission < 0) return null;
  const k = Object.keys(M)[u.mission]; return k === undefined ? null : M[k];
}

/** 팀 전술 키 목록(키 순서 = 전술 번호). */
export function tacticKeys(A: ArenaRule): string[] { return Object.keys(A.tactics?.defs ?? {}); }
/** 그 팀의 지금 전술(전술 스위치가 꺼졌거나 없으면 null). */
export function teamTacticOf(w: World, team: number): ArenaTacticDef | null {
  const A = arenaRule(w); if (!A?.tactics?.enabled) return null;
  const k = tacticKeys(A)[w.arenaTactic[team === 0 ? 0 : 1]];
  return k === undefined ? null : A.tactics.defs[k];
}

/** 원거리 기사인가(캐스터·화살). */
export function isRanged(ut: UnitType): boolean { return !!(ut.caster || ut.projectile); }
/** 공격 사거리(중심 거리) — 캐스터는 파이어볼 사거리. */
export function attackRange(ut: UnitType): number { return ut.caster ? ut.caster.range : ut.range; }

/** 아레나 기사(성향이 있는 유닛) — 팀·생존으로 거름(id 순). */
export function arenaKnights(w: World, team?: number, aliveOnly = false): Unit[] {
  const out: Unit[] = [];
  for (const u of w.units) { if (u.disp < 0 || (team !== undefined && u.team !== team) || (aliveOnly && u.state === 'dead')) continue; out.push(u); }
  return out;
}

/** 팀의 «남은 체력 비율» 합(쓰러진 기사 = 0) — 시간 끝 판정(judge hpRatio)과 화면이 같은 값을 쓴다. */
export function teamHpRatio(w: World, team: number): number {
  let s = 0;
  for (const u of w.units) { if (u.disp < 0 || u.team !== team || u.state === 'dead') continue; s += Math.max(0, u.hp) / w.rules.unitTypes[u.type].hp; }
  return s;
}

/** 패시브 → Unit.pas 의 숫자(0 없음 · 1 패링 · 2 대시). */
export const PASSIVE_CODE: Record<string, number> = { none: 0, parry: 1, dash: 2 };

/** 기사 한 명의 정신 능력치(2026-11-26 · 둘째 판 2026-11-28): 명단의 stats → 기사 종류의 stats → 기본값(대담성 · 활동력 20 · 승부욕 10 — 옛 판). */
export function mentalOf(rules: Rules, k: ArenaKnight): Required<MentalStats> {
  const t = rules.unitTypes[k.type]?.stats, pick = (key: keyof MentalStats, d: number) => k.stats?.[key] ?? t?.[key] ?? d;
  return { boldness: pick('boldness', MENTAL_FULL), activity: pick('activity', MENTAL_FULL), tenacity: pick('tenacity', TENACITY_MID), intellect: pick('intellect', MENTAL_FULL), judgment: pick('judgment', MENTAL_FULL), guardArt: pick('guardArt', GUARD_ART_MID), nimble: pick('nimble', NIMBLE_MID) };
}

/** 규칙 표 검사 — 아레나 데이터를 고치다 생긴 실수를 전투 전에 알린다(조용히 엉뚱하게 도는 것보다 낫다). */
export function validateArena(rules: Rules): void {
  const A = rules.arena!, D = rules.dispositions ?? {};
  if (!Array.isArray(A.teams) || A.teams.length !== 2) throw new Error('rules.arena.teams 는 팀 두 개(배열 두 개)여야 한다');
  if (typeof A.move?.edgeMargin !== 'number') throw new Error('rules.arena.move.edgeMargin(경기장 끝 여유)이 없다');
  if (A.counter?.enabled && typeof A.counter.slack !== 'number') throw new Error('rules.arena.counter.slack 이 없다');
  const lists = [...A.teams, A.dungeon?.mobs ?? [], A.dungeon?.boss ?? []];
  for (const team of lists) for (const k of team) {
    if (!rules.unitTypes[k.type]) throw new Error(`rules.arena.teams: 기사 종류 «${k.type}» 이 unitTypes 에 없다`);
    const d = D[k.disp]; if (!d) throw new Error(`rules.arena.teams: 성향 «${k.disp}» 이 dispositions 에 없다`);
    if (k.x !== undefined && !Number.isFinite(k.x)) throw new Error(`rules.arena.teams: «${k.name}» 의 x 가 숫자가 아니다`);
    if (k.z !== undefined && !Number.isFinite(k.z)) throw new Error(`rules.arena.teams: «${k.name}» 의 z 가 숫자가 아니다`);
    if (k.mission !== undefined && !A.missions?.[k.mission]) throw new Error(`rules.arena.teams: «${k.name}» 의 임무 «${k.mission}» 이 arena.missions 에 없다`);
    if (k.hp0 !== undefined && !(k.hp0 > 0 && k.hp0 <= 1)) throw new Error(`rules.arena.teams: «${k.name}» 의 hp0 는 0 보다 크고 1 이하여야 한다`);
    if (k.passive !== undefined && !(k.passive in PASSIVE_CODE)) throw new Error(`rules.arena.teams: «${k.name}» 의 passive 는 none · parry · dash 가운데 하나여야 한다`);
    for (const [key, v] of Object.entries(k.stats ?? {})) if (!(typeof v === 'number' && v >= 1)) throw new Error(`rules.arena.teams: «${k.name}» 의 능력치 ${key} 는 1 이상의 숫자여야 한다(눈금 1~20)`);
  }
  for (const [name, d] of Object.entries(D)) {
    if (d.move === 'rear' && (d.rearDist === undefined || d.engageRadius === undefined)) throw new Error(`dispositions.${name}: rear 는 rearDist·engageRadius 가 있어야 한다`);
    if (d.move === 'guard' && (d.guardDist === undefined || d.threatRadius === undefined)) throw new Error(`dispositions.${name}: guard 는 guardDist·threatRadius 가 있어야 한다`);
    if (d.move === 'hold' && d.anchorRadius === undefined) throw new Error(`dispositions.${name}: hold 는 anchorRadius 가 있어야 한다`);
    if (d.ult === 'cluster' && (d.ultMin === undefined || d.ultWaitSec === undefined)) throw new Error(`dispositions.${name}: ult cluster 는 ultMin·ultWaitSec 가 있어야 한다`);
    if (d.ult === 'save' && (d.saveHp === undefined || d.saveTimeFrac === undefined)) throw new Error(`dispositions.${name}: ult save 는 saveHp·saveTimeFrac 가 있어야 한다`);
  }
  const T = A.tactics;
  if (T?.enabled && (!T.defs[T.start] || !T.defs[T.enemy])) throw new Error('rules.arena.tactics: start·enemy 전술이 defs 에 없다');
  const C = A.combo;
  if (C?.enabled) {
    if (!(C.near >= 0) || !(C.followMul >= 0) || !(C.widenMul > 0) || !Array.isArray(C.bonds)) throw new Error('rules.arena.combo: near·followMul·widenMul·bonds 가 있어야 한다');
    for (const b of C.bonds) {
      if (!rules.unitTypes[b.a] || !rules.unitTypes[b.b]) throw new Error(`rules.arena.combo.bonds: 기사 종류 «${b.a}»·«${b.b}» 이 unitTypes 에 없다`);
      if (b.special && b.special.from !== b.a && b.special.from !== b.b) throw new Error(`rules.arena.combo.bonds: 특화 짝 «${b.special.id}» 의 from 은 그 짝의 두 종류 중 하나여야 한다`);
    }
  }
  const S = A.skill;
  if (S?.enabled) {
    if (!(S.saveSec >= 0) || !(S.firstUseSec >= 0) || !S.defs) throw new Error('rules.arena.skill: saveSec·firstUseSec·defs 가 있어야 한다');
    for (const [k, d] of Object.entries(S.defs)) { if (!rules.unitTypes[k]) throw new Error(`rules.arena.skill.defs: 기사 종류 «${k}» 이 unitTypes 에 없다`); if (!(d.cooldownSec > 0) || !(d.range > 0)) throw new Error(`rules.arena.skill.defs.${k}: cooldownSec·range 는 0 보다 커야 한다`); }
  }
}

/** createWorld 가 부른다(지휘관 «빈 자리» 다음): 팀 명단의 앞 teamSize 명을 시작 자리에 세운다.
 *  팀 0 = 왼쪽(x<0) · 팀 1 = 오른쪽 · 앞줄/뒷줄 x · z = rowZ[편성 순번] · 시드마다 자리 흔들림(jitter — 시드가 다르면 다른 판이 되게: 아레나엔 다른 난수 사용이 거의 없다).
 *  첫 판단 틱은 팀 안 순번으로 엇갈린다(같은 순번은 두 팀이 같은 틱 — 한쪽만 먼저 움직이지 않게). */
export function spawnArena(w: World, rules: Rules, spawn: (type: string, team: 0 | 1, x: number, z: number) => Unit): void {
  validateArena(rules);
  const A = rules.arena!, S = A.spawn, keys = dispositionKeys(rules), period = secToTicks(A.decisionSec, 1);
  for (const team of [0, 1] as const) {
    const list = A.teams[team].slice(0, Math.max(1, Math.floor(A.teamSize)));
    const side = team === 0 ? -1 : 1;
    list.forEach((k, i) => {
      const x = (k.x ?? (k.row === 'back' ? S.backX : S.frontX)) * side + range(w.rng, -S.jitter, S.jitter);   // x = 명단 지정(팀 전술 칸 — 없으면 옛 앞줄/뒷줄)
      const z = (k.z ?? S.rowZ[i] ?? 0) + range(w.rng, -S.jitter, S.jitter);   // 명단에 z 가 있으면 그 줄(던전 몬스터 — 없으면 옛 rowZ 그대로)
      const u = spawn(k.type, team, x, z);
      u.disp = keys.indexOf(k.disp); u.anchorX = x; u.anchorZ = z; u.slotX = x; u.slotZ = z;
      if (k.mission !== undefined && A.missions) u.mission = Object.keys(A.missions).indexOf(k.mission);
      const m = mentalOf(rules, k); u.bold = m.boldness; u.act = m.activity; u.ten = m.tenacity; u.intel = m.intellect; u.judg = m.judgment; u.gArt = m.guardArt; u.nimble = m.nimble;
      const P = rules.evade?.passive; if (P) u.pas = PASSIVE_CODE[k.passive ?? rules.unitTypes[k.type].passive ?? P.byCls[rules.unitTypes[k.type].cls ?? ''] ?? 'none'];   // 패시브(2026-11-30 — 규칙 있을 때만 · 없으면 0)
      if (k.hp0 !== undefined) u.hp = rules.unitTypes[k.type].hp * k.hp0;   // 볼 판 전용 시작 HP(낮은 HP 판 — 키 없으면 가득 = 옛 판)
      u.decideAt = 1 + Math.floor(i * period / list.length);
      w.startCounts[team]++;
    });
  }
  const T = A.tactics, tk = tacticKeys(A);
  w.arenaTactic = T?.enabled ? [tk.indexOf(T.start), tk.indexOf(T.enemy)] : [-1, -1];
  // 조작 기사(추측판 2026-11-16 — 스위치): 아군 slot 번째 기사(없는 번호면 첫 기사)
  if (A.pilot?.enabled) { const mine = w.units.filter(u => u.disp >= 0 && u.team === 0), p = mine[A.pilot.slot] ?? mine[0]; if (p) w.pilot = { id: p.id, x: 0, z: 0, dashUntil: 0, dashCd: 0, dx: 0, dz: 0, guardUntil: 0, guardCd: 0, guardAt: 0, perfect: 0, buf: 0, bufUntil: 0, hitTick: -1, hitDmg: 0, hitSrc: -1, hand: 0, swapCd: 0 }; }
}

/** 아레나 승패(checkResult 가 부른다): 상대 기사 전멸 = 승 · 우리 기사 전멸 = 패 · 같은 틱에 둘 다 = 무승부 ·
 *  시간 끝 = 남은 체력 비율 합 비교(judge hpRatio, 차이 1e-9 이하 = 무승부). 지휘관 «빈 자리»(쓰러진 상태)는 세지 않는다. */
export function checkArenaResult(w: World): void {
  if (w.result) return;
  let ally = 0, enemy = 0;
  for (const u of w.units) { if (u.disp < 0 || u.state === 'dead') continue; if (u.team === 0) ally++; else enemy++; }
  let outcome: 'win' | 'lose' | 'timeout' | null = ally === 0 && enemy === 0 ? 'timeout' : enemy === 0 ? 'win' : ally === 0 ? 'lose' : null;
  if (outcome) { w.result = { outcome, tick: w.tick, allyAlive: ally, enemyAlive: enemy }; w.events.push({ t: w.tick, type: 'end', result: w.result }); return; }
  if (w.tick < w.ticks.battle) return;
  const a = teamHpRatio(w, 0), e = teamHpRatio(w, 1);
  outcome = a - e > 1e-9 ? 'win' : e - a > 1e-9 ? 'lose' : 'timeout';
  w.result = { outcome, tick: w.tick, allyAlive: ally, enemyAlive: enemy, judged: true, hpRatio: [a, e] };
  w.events.push({ t: w.tick, type: 'end', result: w.result });
}

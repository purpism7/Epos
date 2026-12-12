// 결과 창 «이긴 이유» 3줄(v0 화면 2단계 — 지시서 4절 · 경험 E-12 ⚑C): 끝난 판의 집계(arenaStats 표)·손맛 순간(arenaMoments)만 읽어 문장 세 줄을 만든다(순수 — Node 시험).
//   ① 첫 격파 — 누가 누구를 몇 초에(쓰러진 쪽 성향까지) · 아무도 안 쓰러졌으면 그렇게.
//   ② 가장 많이 준 기사와 성향 — 이긴 팀에서(무승부면 두 팀 모두에서) · 같으면 번호가 작은 기사.
//   ③ 결정적 장면 하나 — 이긴 팀(무승부면 두 팀)의 장면 중 점수(문구 표 why.weights — ⚑C)가 가장 큰 것: 필살기 다중 명중(맞힌 수 × ultMultiPerHit) ·
//      차단(break) · 보호 대상을 지켜 냄(확인된 «구했다» — protect) · 물러섰다가 살아남음(retreatSurvive). 같으면 먼저 일어난 것.
// 지면 «진 이유»(제목 — 문구 표 why.title). 검토 반영(2026-11-02 · ⚑C): loseView 'ours'(기본)면 ① 우리 쪽 첫 쓰러짐 ② 우리 쪽 가장 많이 맞은 기사(성향) ③ 상대의 결정적 장면 —
//   옛 틀은 세 줄이 다 적 이야기라 «우리 편성에서 무엇을 바꿀지»(성공 기준 ④)가 안 보였음. 'winner' = 옛 틀(이긴 쪽 기준).
//   ③ 은 ①과 같은 순간(같은 기사가 sameMomentSec 안에 한 일)을 다시 쓰지 않는다 · «지켜 냄»은 지킨 아군이 판 끝까지 또는 protectSurviveSec 넘게 살아남았을 때만(곧 쓰러질 아군의 «지켜 냄»을 고르던 것).
import { secToTicks, ticksToSec } from '../sim/time.ts';
import type { KnightRow } from './arenaStats.ts';
import type { Moment } from './arenaMoments.ts';
import { clockText, fillKo, type ArenaText } from './arenaText.ts';

export type Death = { t: number; id: number; by: number };
export type WhyInput = {
  outcome: 'win' | 'lose' | 'draw';
  /** 결과 표(arenaStats.table) — 이름·성향·준 피해·받은 피해·쓰러짐 */
  rows: readonly KnightRow[];
  firstKill: Death | null;
  moments: readonly Moment[];
  /** 기사 id → 처음 물러선 틱 */
  retreatAt: ReadonlyMap<number, number>;
  /** 쓰러짐 전부(시간 순 — MomentTracker.deaths) · 없으면 firstKill 만으로 */
  deaths?: readonly Death[];
};
export type WhySceneKind = 'ultMulti' | 'break' | 'protect' | 'retreatSurvive';
export type WhyScene = { kind: WhySceneKind; t: number; team: 0 | 1; by: number; score: number; text: string };
/** lineTeams = 줄마다 «누구 이야기인가»(그림 방향 — 적 팀이면 좌우 뒤집기) */
export type Why = { title: string; lines: string[]; scene: WhyScene | null; lineTeams: number[] };

/** 이긴 쪽 팀(무승부 = null — 두 팀 모두 본다). */
export function winnerTeam(outcome: WhyInput['outcome']): 0 | 1 | null { return outcome === 'win' ? 0 : outcome === 'lose' ? 1 : null; }

/** 결정적 장면 후보 전부(점수·문장 포함) — 시험·화면이 같은 것을 쓴다. */
export function whyScenes(input: WhyInput, text: ArenaText): WhyScene[] {
  const W = text.why.weights, D = text.why.decisive, side = winnerTeam(input.outcome), keepT = secToTicks(text.why.protectSurviveSec);
  const by = new Map(input.rows.map(r => [r.id, r]));
  const nm = (id: number) => by.get(id)?.name ?? '?', dp = (id: number) => by.get(id)?.dispLabel ?? '?';
  const out: WhyScene[] = [];
  for (const m of input.moments) {
    if (side !== null && m.team !== side) continue;
    if (m.kind === 'sweep') out.push({ kind: 'ultMulti', t: m.t, team: m.team, by: m.by, score: m.n * W.ultMultiPerHit, text: fillKo(D.ultMulti, { name: nm(m.by), disp: dp(m.by), n: m.n }) });
    else if (m.kind === 'break') out.push({ kind: 'break', t: m.t, team: m.team, by: m.by, score: W.break, text: fillKo(D.break, { name: nm(m.by), disp: dp(m.by), victim: nm(m.foe) }) });
    else if (m.kind === 'save' && m.ok) {
      const ally = by.get(m.ally); if (ally && ally.diedAt >= 0 && ally.diedAt - m.t < keepT) continue;
      out.push({ kind: 'protect', t: m.t, team: m.team, by: m.by, score: W.protect, text: fillKo(D.protect, { name: nm(m.by), disp: dp(m.by), ally: nm(m.ally) }) });
    }
  }
  for (const r of input.rows) {
    const t = input.retreatAt.get(r.id);
    if (t === undefined || r.deaths > 0 || (side !== null && r.team !== side)) continue;
    out.push({ kind: 'retreatSurvive', t, team: r.team, by: r.id, score: W.retreatSurvive, text: fillKo(D.retreatSurvive, { name: r.name, disp: r.dispLabel }) });
  }
  return out;
}

/** 세 줄 만들기. */
export function arenaWhy(input: WhyInput, text: ArenaText): Why {
  const T = text.why, side = winnerTeam(input.outcome), ours = input.outcome === 'lose' && T.loseView === 'ours';
  const by = new Map(input.rows.map(r => [r.id, r]));
  const lines: string[] = [], lineTeams: number[] = [];
  const killLine = (tpl: string, d: Death) => { const killer = by.get(d.by), victim = by.get(d.id); return fillKo(tpl, { time: clockText(ticksToSec(d.t)), killer: killer?.name ?? '?', killerDisp: killer?.dispLabel ?? '?', victim: victim?.name ?? '?', victimDisp: victim?.dispLabel ?? '?' }); };
  // ① 첫 격파(지면 'ours' = 우리 쪽 첫 쓰러짐)
  let first: Death | null = input.firstKill;
  if (ours) {
    first = (input.deaths ?? (input.firstKill ? [input.firstKill] : [])).find(d => by.get(d.id)?.team === 0) ?? null;
    lines.push(first ? killLine(T.ownFirstDown, first) : T.ownFirstDownNone); lineTeams.push(0);
  } else {
    const victim = first ? by.get(first.id) : undefined;
    lines.push(first && victim ? killLine(T.firstKill, first) : T.firstKillNone); lineTeams.push(first ? by.get(first.by)?.team ?? 0 : 0);
  }
  // ② 가장 많이 준 기사(이긴 쪽 — 무승부면 모두) · 지면 'ours' = 우리 쪽 가장 많이 맞은 기사
  let top: KnightRow | null = null;
  if (ours) {
    for (const r of input.rows) { if (r.team !== 0) continue; if (!top || r.dmgTaken > top.dmgTaken || (r.dmgTaken === top.dmgTaken && r.id < top.id)) top = r; }
    if (top) { lines.push(fillKo(T.mostTaken, { name: top.name, disp: top.dispLabel, dmg: Math.round(top.dmgTaken) })); lineTeams.push(0); }
  } else {
    for (const r of input.rows) { if (side !== null && r.team !== side) continue; if (!top || r.dmgDealt > top.dmgDealt || (r.dmgDealt === top.dmgDealt && r.id < top.id)) top = r; }
    if (top) { lines.push(fillKo(T.topDamage, { name: top.name, disp: top.dispLabel, dmg: Math.round(top.dmgDealt) })); lineTeams.push(top.team); }
  }
  // ③ 결정적 장면(① 과 같은 순간 — 같은 기사가 sameMomentSec 안에 한 일 — 은 빼고: 돌진 필살기는 쓰러뜨린 틱과 돌진이 끝난 틱이 달라 같은 장면이 두 줄에 나왔음)
  let scene: WhyScene | null = null;
  const sameT = secToTicks(T.sameMomentSec);
  for (const s of whyScenes(input, text)) {
    if (first && s.by === first.by && Math.abs(s.t - first.t) <= sameT) continue;
    if (!scene || s.score > scene.score || (s.score === scene.score && (s.t < scene.t || (s.t === scene.t && s.by < scene.by)))) scene = s;
  }
  if (scene) { lines.push(fillKo(T.decisiveLine, { time: clockText(ticksToSec(scene.t)), scene: scene.text })); lineTeams.push(scene.team); }
  else {
    // 뚜렷한 장면이 없던 판([전투] 다듬기 2차 — 검수 «힘 빠지는 문구»): «아무 일도 없었다» 대신 그 판에서 실제로 있었던 것 하나 —
    //   ⓐ 판을 끝낸 마지막 쓰러짐(①의 쓰러짐과 다른 것 · 이긴 판 = 적의 마지막 · 진 판 = 우리의 마지막 · 무승부 = 맨 마지막) ⓑ 가장 많이 맞고도 서 있던 기사(이긴 쪽 · 무승부면 모두) ⓒ 그것도 없으면 짧은 한 줄
    const loserSide = input.outcome === 'win' ? 1 : input.outcome === 'lose' ? 0 : null;
    const ds = (input.deaths ?? []).filter(d => loserSide === null || by.get(d.id)?.team === loserSide), last = ds[ds.length - 1];
    let stood: KnightRow | null = null;
    for (const r of input.rows) { if (r.deaths > 0 || r.dmgTaken <= 0 || (side !== null && r.team !== side)) continue; if (!stood || r.dmgTaken > stood.dmgTaken || (r.dmgTaken === stood.dmgTaken && r.id < stood.id)) stood = r; }
    if (last && !(first && last.id === first.id && last.t === first.t)) { lines.push(killLine(T.lastDown, last)); lineTeams.push(by.get(last.by)?.team ?? 0); }
    else if (stood) { lines.push(fillKo(T.stood, { name: stood.name, disp: stood.dispLabel, dmg: Math.round(stood.dmgTaken) })); lineTeams.push(stood.team); }
    else { lines.push(T.decisiveNone); lineTeams.push(0); }
  }
  return { title: T.title[input.outcome], lines, scene, lineTeams };
}

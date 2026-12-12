// 아레나 밸런스 점검(v0 — 기사 N vs N 성향 자동 전투) — 시드 N판(기본 20)을 명령 없이 돌려 표로.
// 쓰임: npm run balance:arena      (시드 20판)   ·   node tools/arenaBalance.ts 40   ·   npm run balance -- --arena
//       --size=4    4 vs 4 스위치로   ·   --no-swap   «성향 하나만 바꾼 판» 표들(④·⑥·⑦·⑧) 생략(빠름)
// 표: ① 판별 결과(승패·판정·길이·격파 순서) ② 합계(승/패/무·판정 수·평균·최소·최대·30~60초 안 판 수·길이 분포)
//     ③ 기사별(기본 편성 — 성향마다 기사가 한 명뿐이라 «성향별»이 아니라 «그 칸의 기사별»이다: 처치·생존·물러섬·필살기·보류·준 피해)
//     ④ 성향 하나만 바꾼 판(두 팀 칸마다 다른 성향 9개): 머리 숫자 = «승패가 바뀐 판» · 첫 격파 기사가 바뀐 판 · (참고) 결과 열쇠가 다른 판 — 바탕선과 함께
//        (검토 반영 2026-11-02: 옛 «결과 열쇠(승패·끝난 틱·격파 순서) 다름»은 끝난 틱이 들어 있어 기사 하나를 10억분의 1 옮겨도 58% 가 달라졌다 — 효과를 부풀림)
//     ⑤ 거울 판(두 팀이 같은 편성·같은 성향)
//     ⑥ 판 길이 견고성(칸 하나 바꾼 편성 전부 — 30초 밑·판정 비율) ⑦ 칸 고정·성향만 바꾼 행동 표(성향마다, 그 칸 기사만 셈) ⑧ 처음 10초 움직임으로 구별되나(칸마다 «10초 무리»)
import { pathToFileURL } from 'node:url';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { World } from '../src/sim/types.ts';
import { arenaRulesFrom, runArena, type ArenaRun } from '../src/game/arenaRules.ts';
import { arenaKnights, attackRange, dispositionKeys, isRanged } from '../src/sim/arena.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { ticksToSec } from '../src/sim/time.ts';

const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
const sec = (t: number) => ticksToSec(t);
const outLabel = (r: ArenaRun) => (r.summary.outcome === 'win' ? '승' : r.summary.outcome === 'lose' ? '패' : '무') + (r.world.result?.judged ? '(판정)' : '');
const pct = (a: number, b: number) => `${b ? Math.round(a / b * 100) : 0}%`;
const median = (a: number[]) => { if (!a.length) return NaN; const b = [...a].sort((x, y) => x - y), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };

/** 명령줄 낱말 → 판 수·4 vs 4·성향 바꾼 표 여부. 숫자가 없으면 fallbackN. */
export function parseArenaArgs(args: readonly string[], fallbackN = 20): { N: number; size: number; swap: boolean } {
  return { N: Number(args.find(a => /^\d+$/.test(a)) ?? fallbackN), size: Number(args.find(a => a.startsWith('--size='))?.slice(7) ?? 0), swap: !args.includes('--no-swap') };
}

/** 한 판(명령 없음)을 돌리며 칸 하나(팀·순번) 기사의 처음 10초 자리·표적과 행동 값을 잰다. */
type Probe = { outcome: string; endTick: number; judged: boolean; first: number; phys: string; traj: Float64Array; tgt: Int32Array;
  contact: number; firstUlt: number; retreats: number; kites: number; vol: number };
function probe(rules: Rules, seed: number, team: 0 | 1, slot: number): Probe {
  const w: World = createWorld(rules, seed), u = arenaKnights(w, team)[slot], ut = rules.unitTypes[u.type];
  const traj = new Float64Array(1200), tgt = new Int32Array(600);
  const reach = isRanged(ut) ? attackRange(ut) + 0.1 : ut.range + 2 * ut.radius + 0.1;
  let first = -1, contact = -1, firstUlt = -1, retreats = 0, kites = 0, vol = 0, last = -1;
  while (!w.result) {
    step(w);
    for (const e of w.events) {
      if (e.type === 'death' && first < 0) first = e.id;
      else if (e.type === 'retreat' && e.phase === 'start' && e.id === u.id) retreats++;
      else if (e.type === 'kite' && e.id === u.id) kites++;
      else if (e.type === 'enemyUlt' && e.id === u.id && firstUlt < 0) firstUlt = e.t;
    }
    const dead = u.state === 'dead';
    if (w.tick <= 600) { traj[2 * w.tick - 2] = dead ? NaN : u.x; traj[2 * w.tick - 1] = dead ? NaN : u.z; tgt[w.tick - 1] = dead ? -2 : u.target; }
    if (dead) continue;
    if (contact < 0) for (const o of arenaKnights(w, team === 0 ? 1 : 0, true)) { const dx = o.x - u.x, dz = o.z - u.z; if (dx * dx + dz * dz <= reach * reach) { contact = w.tick; break; } }
    if (u.target >= 0) { if (last >= 0 && u.target !== last && w.units[last].state !== 'dead') vol++; last = u.target; }
  }
  const r = w.result!;
  return { outcome: r.outcome, endTick: r.tick, judged: !!r.judged, first, phys: w.units.map(o => `${o.x},${o.z},${o.hp}`).join(';'), traj, tgt, contact, firstUlt, retreats, kites, vol };
}
/** 처음 10초 안에 갈라졌나: 자리 0.3 넘게 다르거나 표적이 다른 틱이 있음. */
function diverged10(a: Probe, b: Probe): boolean {
  for (let t = 0; t < 600; t++) {
    const ax = a.traj[2 * t], bx = b.traj[2 * t];
    if (Number.isNaN(ax) !== Number.isNaN(bx)) return true;
    if (!Number.isNaN(ax)) { const dx = ax - bx, dz = a.traj[2 * t + 1] - b.traj[2 * t + 1]; if (dx * dx + dz * dz > 0.09) return true; }
    if (a.tgt[t] !== b.tgt[t]) return true;
  }
  return false;
}

export function arenaBalance(N: number, size = 0, swap = true): void {
  const rules = arenaRulesFrom(rulesJson as unknown as Rules);
  if (size > 0) rules.arena!.teamSize = size;
  const A = rules.arena!, labels = rules.dispositions!, teamN = Math.min(A.teamSize, A.teams[0].length), keys = dispositionKeys(rules);
  const who = (t: 0 | 1) => A.teams[t].slice(0, teamN).map(k => `${k.name}(${labels[k.disp].label})`).join(' · ');

  // ① 판별
  const runs: ArenaRun[] = [], rows: string[] = [];
  for (let seed = 1; seed <= N; seed++) {
    const r = runArena(rules, seed); runs.push(r);
    const nm = (id: number) => r.knights.find(k => k.id === id)?.name ?? String(id);
    rows.push(`| ${seed} | ${outLabel(r)} | ${sec(r.summary.endTick).toFixed(1)}초 | ${r.summary.allyAlive} : ${r.summary.enemyAlive} | ${r.deaths.map(d => `${nm(d.id)} ${sec(d.t).toFixed(0)}초`).join(' → ')} |`);
  }
  console.log(`## 아레나 시드 ${N}판 (${teamN} vs ${teamN} · 명령 없음 · 팀 0 = ${who(0)} / 팀 1 = ${who(1)})\n`);
  console.log(`| 시드 | 결과(팀 0) | 길이 | 생존 0:1 | 격파 순서 |\n|---|---|---|---|---|\n${rows.join('\n')}`);

  // ② 합계
  const lens = runs.map(r => sec(r.summary.endTick)).sort((a, b) => a - b);
  const cnt = (f: (r: ArenaRun) => boolean) => runs.filter(f).length;
  const within = lens.filter(s => s >= 30 && s <= 60).length;
  const buckets = [[0, 20], [20, 30], [30, 40], [40, 50], [50, 60]].map(([a, b]) => `${a}~${b}초 ${lens.filter(s => s >= a && s < b).length}판`).concat(`60초(시간 끝) ${lens.filter(s => s >= 60).length}판`);
  console.log(`\n합계 ${N}판: 승 ${cnt(r => r.summary.outcome === 'win')} · 패 ${cnt(r => r.summary.outcome === 'lose')} · 무 ${cnt(r => r.summary.outcome === 'timeout')} · 판정(시간 끝) ${cnt(r => !!r.world.result?.judged)} · 평균 ${(lens.reduce((a, b) => a + b, 0) / N).toFixed(1)}초 · 가운데 ${lens[Math.floor(N / 2)].toFixed(1)}초 · 최소 ${lens[0].toFixed(1)}초 · 최대 ${lens[N - 1].toFixed(1)}초 · 30~60초 안 ${within}/${N}판`);
  console.log(`길이 분포: ${buckets.join(' · ')}`);

  // ③ 기사별(기본 편성)
  const krow: string[] = [];
  for (const team of [0, 1] as const) for (let slot = 0; slot < teamN; slot++) {
    const ks = runs.map(r => r.knights.find(k => k.team === team && k.slot === slot)!), n = ks.length;
    const s = (f: (k: (typeof ks)[number]) => number) => ks.reduce((a, k) => a + f(k), 0) / n;
    const k0 = A.teams[team][slot];
    krow.push(`| ${k0.name} | ${labels[k0.disp].label} | ${s(k => k.kills).toFixed(2)} | ${pct(ks.filter(k => k.alive).length, n)} | ${s(k => k.retreats).toFixed(2)} | ${s(k => k.ults).toFixed(2)} | ${s(k => k.holds).toFixed(2)} | ${s(k => k.ultBreaks).toFixed(2)} | ${s(k => k.dmg).toFixed(0)} |`);
  }
  console.log(`\n### 기사별(기본 편성 — 성향마다 기사가 한 명뿐이라 «성향 효과»와 «기사 종류·팀 효과»가 섞여 있다. 성향만의 효과는 아래 «성향별 행동(칸 고정)» · 판당 평균)\n| 기사 | 성향 | 처치 | 생존 | 물러섬 | 필살기 | 필살기 보류 | 상대 필살기 차단 | 준 피해 |\n|---|---|---|---|---|---|---|---|---|\n${krow.join('\n')}`);

  // ⑤ 거울 판
  const m = clone(rules); m.arena!.teams[1] = clone(m.arena!.teams[0]).map(k => ({ ...k, name: '적 ' + k.name }));
  const mr = Array.from({ length: N }, (_, i) => runArena(m, i + 1));
  const mw = mr.filter(r => r.summary.outcome === 'win').length, ml = mr.filter(r => r.summary.outcome === 'lose').length;
  console.log(`\n### 거울 판(두 팀 = 팀 0 편성·성향 그대로) ${N}판: 팀 0 승 ${mw} · 패 ${ml} · 무 ${N - mw - ml} · 평균 ${(mr.reduce((a, r) => a + sec(r.summary.endTick), 0) / N).toFixed(1)}초 · 30~60초 안 ${mr.filter(r => sec(r.summary.endTick) >= 30 && sec(r.summary.endTick) <= 60).length}/${N}판 — 한쪽으로 크게 기울면 처리 순서 이점 의심(정확한 판정은 시험 아레나 8 의 «편 바꾸기 짝»)`);
  if (!swap) return;

  // ④·⑥·⑦·⑧ 칸 하나의 성향만 바꾼 판(두 팀 칸 전부 × 성향 10종 × 시드 N)
  const base0 = runs.map(r => ({ outcome: r.summary.outcome, endTick: r.summary.endTick, first: r.deaths[0]?.id ?? -1 }));
  let nudgeFlip = 0;
  for (let seed = 1; seed <= N; seed++) { const w = createWorld(rules, seed); arenaKnights(w, 0)[0].x += 1e-9; while (!w.result) step(w); if (w.result.outcome !== base0[seed - 1].outcome) nudgeFlip++; }
  const srow: string[] = [], lenAll: { L: number; j: boolean }[] = [], groupRows: string[] = [];
  const beh: Record<string, { n: number; retreats: number; kites: number; kn: number; vol: number; contact: number[]; ult: number[] }> = {};
  for (const k of keys) beh[k] = { n: 0, retreats: 0, kites: 0, kn: 0, vol: 0, contact: [], ult: [] };
  let flipAll = 0, firstAll = 0, keyAll = 0, total = 0;
  for (const team of [0, 1] as const) for (let slot = 0; slot < teamN; slot++) {
    const cur = A.teams[team][slot].disp, ranged = isRanged(rules.unitTypes[A.teams[team][slot].type]), parts: string[] = [], per: Record<string, Probe[]> = {};
    for (const d of keys) {
      const v = clone(rules); v.arena!.teams[team][slot].disp = d; per[d] = [];
      for (let seed = 1; seed <= N; seed++) {
        const p = probe(v, seed, team, slot); per[d].push(p);
        if (d !== cur) lenAll.push({ L: sec(p.endTick), j: p.judged });
        const b = beh[d]; b.n++; b.retreats += p.retreats; b.vol += p.vol;
        if (ranged) { b.kn++; b.kites += p.kites; } else { if (p.firstUlt >= 0) b.ult.push(sec(p.firstUlt)); if (p.contact >= 0) b.contact.push(sec(p.contact)); }
      }
      if (d === cur) continue;
      let flip = 0, first = 0, key = 0;
      per[d].forEach((p, i) => { const b0 = base0[i]; if (p.outcome !== b0.outcome) flip++; if (p.first !== b0.first) first++; if (p.outcome !== b0.outcome || p.endTick !== b0.endTick || p.first !== b0.first) key++; });
      flipAll += flip; firstAll += first; keyAll += key; total += N;
      parts.push(`${labels[d].label} ${flip}/${N}`);
    }
    srow.push(`| 팀 ${team} ${A.teams[team][slot].name}(${labels[cur].label} →) | ${parts.join(' · ')} |`);
    // ⑧ 10초 무리(10초 안 갈라진 판이 10% 이하인 성향끼리 묶음) · 끝까지 같은 판이 절반 넘는 쌍
    const par: Record<string, string> = {}; for (const k of keys) par[k] = k;
    const find = (k: string): string => (par[k] === k ? k : (par[k] = find(par[k])));
    const same: string[] = [];
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      let div = 0, ident = 0;
      for (let s = 0; s < N; s++) { if (diverged10(per[keys[i]][s], per[keys[j]][s])) div++; if (per[keys[i]][s].phys === per[keys[j]][s].phys) ident++; }
      if (div <= N * 0.1) par[find(keys[i])] = find(keys[j]);
      if (ident > N / 2) same.push(`${labels[keys[i]].label}=${labels[keys[j]].label} ${ident}/${N}`);
    }
    const groups: Record<string, string[]> = {}; for (const k of keys) (groups[find(k)] ??= []).push(labels[k].label);
    groupRows.push(`| 팀 ${team} ${A.teams[team][slot].name} | ${Object.keys(groups).length} | ${Object.values(groups).filter(g => g.length > 1).map(g => `{${g.join(', ')}}`).join(' ') || '—'} | ${same.join(' · ') || '—'} |`);
  }
  console.log(`\n### 성향 하나만 바꾼 판 — 같은 시드 ${N}판, 칸 하나의 성향만 바꿈(두 팀) · 칸마다 «승패가 바뀐 판»\n| 칸(기본 성향 →) | 바꾼 성향: 승패가 바뀐 판 |\n|---|---|\n${srow.join('\n')}`);
  console.log(`모두: 승패가 바뀐 판 ${flipAll}/${total}(${pct(flipAll, total)}) · 첫 격파 기사가 바뀐 판 ${firstAll}/${total}(${pct(firstAll, total)}) · (참고) 결과 열쇠(승패·끝난 틱·첫 격파)가 다른 판 ${keyAll}/${total}(${pct(keyAll, total)})`);
  console.log(`바탕선: 같은 판에서 팀 0 첫 기사를 10억분의 1 옮긴 판의 승패 바뀜 ${nudgeFlip}/${N} · 처리 순서만 바꾼 판(편 바꾸기 짝)의 승패 바뀜 = 0(시험 아레나 8 이 매번 확인) — 위 숫자가 이보다 커야 «성향이 결과를 가른다»`);

  // ⑥ 판 길이 견고성
  const lt = lenAll.length, u30 = lenAll.filter(x => x.L < 30).length, jd = lenAll.filter(x => x.j).length, mn = Math.min(...lenAll.map(x => x.L));
  console.log(`\n### 판 길이 견고성 — 칸 하나 바꾼 편성 전부(${lt}판): 평균 ${(lenAll.reduce((a, x) => a + x.L, 0) / lt).toFixed(1)}초 · 최소 ${mn.toFixed(1)}초 · 30초 밑 ${u30}판(${pct(u30, lt)}) · 시간 끝 판정 ${jd}판(${pct(jd, lt)})`);

  // ⑦ 칸 고정·성향만 바꾼 행동 표
  const brow = keys.map(k => { const b = beh[k]; return `| ${labels[k].label} | ${(b.retreats / b.n).toFixed(2)} | ${b.kn ? (b.kites / b.kn).toFixed(2) : '—'} | ${(b.vol / b.n).toFixed(2)} | ${b.contact.length ? (b.contact.reduce((a, x) => a + x, 0) / b.contact.length).toFixed(1) : '—'} | ${b.ult.length ? median(b.ult).toFixed(1) : '—'} |`; });
  console.log(`\n### 성향별 행동(칸 고정 — 그 칸 기사의 성향만 바꾼 판, 두 팀 칸 전부 × 시드 ${N} · 판당)\n| 성향 | 물러섬 | 원거리 물러섬(마법 칸) | 스스로 표적 바꿈 | 첫 접촉 초(근접 칸) | 첫 필살기 가운데 초(근접 칸) |\n|---|---|---|---|---|---|\n${brow.join('\n')}`);

  // ⑧ 10초 무리
  console.log(`\n### 처음 10초 움직임으로 구별되나 — 칸마다 성향 10종을 «10초 안 갈라진 판(자리 0.3 넘게 · 표적 다름)이 10% 이하»끼리 묶은 무리 수(10 = 다 구별됨) · 끝까지 같은 판이 절반 넘는 쌍\n| 칸 | 10초 무리 수 | 묶인 무리 | 끝까지 같은 판이 절반 넘는 쌍 |\n|---|---|---|---|\n${groupRows.join('\n')}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) { const o = parseArenaArgs(process.argv.slice(2)); arenaBalance(o.N, o.size, o.swap); }

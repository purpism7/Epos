// 싸움 중 조언의 효과 재기([통] 2026-11-28): 상대 16가지 × 시드 × 시작 방침 — «한 판에 제안이 몇 번 나오나 · 따랐을 때 이긴 비율이 얼마나 달라지나»를 솜씨 높음/낮음으로.
//   쓰임: node tools/coachEffect.ts [--seeds=10] [--start=flex,attack,defend] · 나눠 돌리기: --shard=0/6 --out=파일.json … → node tools/coachEffect.ts --merge=파일1,파일2,…
import { readFileSync, writeFileSync } from 'node:fs';
import { COACH_DATA, skillOf } from '../src/game/arenaCoach.ts';
import { runArena } from '../src/game/arenaRules.ts';
import { coachMatchups, playCoached } from './coachRun.ts';

const arg = (k: string, d: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const N = Number(arg('seeds', '10')), starts = arg('start', 'flex,attack,defend').split(','), [shard, of] = arg('shard', '0/1').split('/').map(Number);
const skills = [['높음(라디아)', skillOf('radia')], ['낮음', COACH_DATA.defaultSkill]] as const;
/** 값 시험: --cfg='{"minMargin":0.05}' · --per=한 화면 계산 조각 수(3 = 60틱) */
const CFG = { ...COACH_DATA, ...JSON.parse(arg('cfg', '{}')) }, PER = Number(arg('per', '3'));
type Row = { m: string; si: number; base: boolean; got: boolean; mb: number; mg: number; adv: number; waits: number[]; gain: number[]; keys: string[] };
const rows: Row[] = [], merge = arg('merge', '');
if (merge) for (const f of merge.split(',')) rows.push(...JSON.parse(readFileSync(f, 'utf8')) as Row[]);
else {
  let k = 0;
  for (const m of coachMatchups()) for (const st of starts) for (let seed = 11; seed < 11 + N; seed++) {
    if (k++ % of !== shard) continue;
    const R = m.rules(seed, st), a = runArena(R, seed);
    const frac = (team: number) => { const ks = a.knights.filter(x => x.team === team); return ks.reduce((s, x) => s + Math.max(0, x.hp) / x.hpMax, 0) / ks.length; };
    skills.forEach(([, sk], si) => { const b = playCoached(R, seed, sk, true, CFG, 1.5, PER); rows.push({ m: m.name, si, base: a.summary.outcome === 'win', got: b.win, mb: frac(0) - frac(1), mg: b.margin, adv: b.shown.length, waits: b.shown.map(x => x.wait / 60), gain: b.shown.map(x => x.opt.got.margin - x.opt.base.margin), keys: b.shown.map(x => x.key) }); });
  }
}
if (arg('out', '')) writeFileSync(arg('out', ''), JSON.stringify(rows));
else {
  const avg = (l: number[]) => l.reduce((s, x) => s + x, 0) / Math.max(1, l.length), pct = (l: boolean[]) => (avg(l.map(Number)) * 100);
  console.log(`따름 = 단추가 나오고 1.5초 뒤 누름 · 칸 = 한 판 제안 수 / 이긴 비율(안 따름 → 따름) · 상대마다 ${rows.length / 2 / coachMatchups().length}판`);
  console.log(`| 상대 | ${skills.map(s => s[0]).join(' | ')} |`); console.log('|---|---|---|');
  for (const m of coachMatchups()) console.log(`| ${m.name} | ${skills.map((_, si) => { const r = rows.filter(x => x.m === m.name && x.si === si); return `${avg(r.map(x => x.adv)).toFixed(2)}번 / ${Math.round(pct(r.map(x => x.base)))}% → ${Math.round(pct(r.map(x => x.got)))}%`; }).join(' | ')} |`);
  console.log(`| **모두** | ${skills.map((_, si) => { const r = rows.filter(x => x.si === si); return `${avg(r.map(x => x.adv)).toFixed(2)}번 / ${pct(r.map(x => x.base)).toFixed(1)}% → ${pct(r.map(x => x.got)).toFixed(1)}%`; }).join(' | ')} |`);
  const flipped = (k: string[]) => k.some((x, i) => i > 0 && ((x === 'attack' && k[i - 1] === 'defend') || (x === 'defend' && k[i - 1] === 'attack')));
  skills.forEach(([name], si) => {
    const all = rows.filter(x => x.si === si); console.log(`${name} 정반대를 다시 권한 판 ${all.filter(x => flipped(x.keys ?? [])).length} / 두 번 권한 판 ${all.filter(x => x.adv > 1).length}`);
    const r = rows.filter(x => x.si === si), w = r.filter(x => x.adv), waits = r.flatMap(x => x.waits).sort((a, b) => a - b);
    console.log(`${name}: ${r.length}판 · 제안이 나온 판 ${w.length}(1번 ${w.filter(x => x.adv === 1).length} · 2번 ${w.filter(x => x.adv === 2).length}) · 그 판들의 이긴 비율 ${pct(w.map(x => x.base)).toFixed(1)}% → ${pct(w.map(x => x.got)).toFixed(1)}% · 진 판→이긴 판 ${w.filter(x => x.got && !x.base).length} · 이긴 판→진 판 ${w.filter(x => !x.got && x.base).length} · 남은 체력 차 ${avg(w.map(x => x.mb)).toFixed(3)} → ${avg(w.map(x => x.mg)).toFixed(3)}(떨어진 판 ${w.filter(x => x.mg < x.mb - 0.1).length}) · 고를 때 어림한 이득 ${avg(r.flatMap(x => x.gain)).toFixed(3)}`);
    if (waits.length) console.log(`  단서 → 단추(초 · 핸드폰 어림 60틱/화면): 가운데 ${waits[waits.length >> 1].toFixed(1)} · 열에 아홉 ${waits[Math.floor(waits.length * 0.9)].toFixed(1)} · 가장 김 ${waits[waits.length - 1].toFixed(1)}`);
  });
}

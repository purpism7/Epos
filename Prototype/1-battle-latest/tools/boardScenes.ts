// 볼 판의 «보여 줄 장면» 셈(2026-11-30 · 항목 정의 3-52 — 막기 문턱 12 뒤 볼 판을 다시 짠 뒤): 판마다 시드 1~N 을 끝까지 돌려
//   그 판의 장면이 몇 판에서 나오는지 · 처음 나오는 시드와 시각(캡처 후보) · 기사별 막기 · 대시 · 받아침 · 놓침 수를 적는다.
//   기사 이름 = 명단의 name(없으면 종류) · «우리:» / «적:».
// 쓰임: node tools/boardScenes.ts [N=160] [--boards=K,L,...]
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { World } from '../src/sim/types.ts';
import { arenaSpecRules, boardOverlay, overlayRules } from '../src/game/arenaRules.ts';
import { createWorld, step } from '../src/sim/world.ts';

const N = Number(process.argv.slice(2).find(a => /^\d+$/.test(a)) ?? 160);
const BOARDS = process.argv.find(a => a.startsWith('--boards='))?.slice(9).split(',') ?? ['K', 'K0', 'L', 'L0', 'PR', 'PR0', 'X', 'W', 'P', 'P0'];
const BASE = arenaSpecRules(rulesJson as unknown as Rules);
type Ev = { t: number; who: string; what: string; hp: number };
// 판마다 장면 = 한 판의 일 목록 → 장면 이름별 첫 시각(없으면 −1)
const has = (evs: Ev[], f: (e: Ev) => boolean) => evs.find(f)?.t ?? -1;
const SCENES: Record<string, [string, (evs: Ev[]) => number][]> = {
  K: [['방어술 20 막기', e => has(e, x => x.who === '적:방어술 20' && x.what === '막기')], ['방어술 12 막기', e => has(e, x => x.who === '적:방어술 12' && x.what === '막기')], ['둘 다(한 판에)', e => Math.max(has(e, x => x.who === '적:방어술 20' && x.what === '막기'), has(e, x => x.who === '적:방어술 12' && x.what === '막기'))]],
  L: [['판단력 18 낮은 HP 대시', e => has(e, x => x.who.startsWith('적:판단력 18') && x.what === '대시' && x.hp < 30)], ['판단력 4 HP 30% 아래 막기', e => has(e, x => x.who.startsWith('적:판단력 4') && x.what === '막기' && x.hp < 30)], ['문턱 위 HP 막기(창 기사)', e => has(e, x => x.who.startsWith('적:판단력') && x.what === '막기' && x.hp >= 30)]],
  L0: [['창 기사 HP 30% 아래 막기', e => has(e, x => x.who.startsWith('적:판단력') && x.what === '막기' && x.hp < 30)]],
  PR: [['적 받아침', e => has(e, x => x.who.startsWith('적:') && x.what === '받아침')], ['적 놓침(막음)', e => has(e, x => x.who.startsWith('적:') && x.what === '놓침')], ['라디아 패링 시도', e => has(e, x => x.who === '우리:라디아' && (x.what === '받아침' || x.what === '놓침'))], ['라디아 받아침', e => has(e, x => x.who === '우리:라디아' && x.what === '받아침')]],
  PR0: [['적 막기', e => has(e, x => x.who.startsWith('적:') && x.what === '막기')], ['라디아 막기', e => has(e, x => x.who === '우리:라디아' && x.what === '막기')]],
  X: [['방어술 18 막기', e => has(e, x => x.who.startsWith('적:방어술 18') && x.what === '막기')], ['방어술 3 대시', e => has(e, x => x.who.startsWith('적:방어술 3') && x.what === '대시')]],
  W: [['민첩 18 대시', e => has(e, x => x.who.startsWith('적:민첩 18') && x.what === '대시')], ['민첩 3 대시', e => has(e, x => x.who.startsWith('적:민첩 3') && x.what === '대시')]],
  P: [['라디아 패링 시도', e => has(e, x => x.who === '우리:라디아' && (x.what === '받아침' || x.what === '놓침'))], ['라디아 받아침', e => has(e, x => x.who === '우리:라디아' && x.what === '받아침')], ['적 기사 A 패링 시도', e => has(e, x => x.who === '적:적 기사 A' && (x.what === '받아침' || x.what === '놓침'))], ['포치 · 노르테 막기(없어야 함)', e => has(e, x => (x.who === '우리:포치' || x.who === '우리:노르테') && x.what === '막기')]],
  P0: [['라디아 막기', e => has(e, x => x.who === '우리:라디아' && x.what === '막기')], ['포치 · 노르테 막기(없어야 함)', e => has(e, x => (x.who === '우리:포치' || x.who === '우리:노르테') && x.what === '막기')]],
};
SCENES.K0 = [['막기(없어야 함)', e => has(e, x => x.what === '막기')]];

for (const k of BOARDS) {
  const R = overlayRules(BASE, boardOverlay(k)), sc = SCENES[k] ?? [];
  const hit = sc.map(() => ({ games: 0, first: [] as [number, number][] })), per = new Map<string, Record<string, number>>();
  let win = 0, timeout = 0, sec = 0;
  for (let seed = 1; seed <= N; seed++) {
    const w: World = createWorld(R, seed), evs: Ev[] = [];
    const nm = (id: number) => { const u = w.units[id], ks = w.units.filter(x => x.disp >= 0 && x.team === u.team); const k = R.arena!.teams[u.team][ks.indexOf(u)]; return `${u.team ? '적' : '우리'}:${k ? k.note ?? k.name : u.type}`; };   // 볼 판은 능력치 글(note)로 가름
    while (!w.result) {
      step(w, []);
      for (const e of w.events) {
        let what = '';
        if (e.type === 'block' && e.phase === 'start') what = '막기';
        else if (e.type === 'evade' && e.phase === 'start') what = '대시';
        else if (e.type === 'block' && e.phase === 'held' && e.parry !== undefined) what = e.parry ? '받아침' : '놓침';
        if (!what || (e.type !== 'block' && e.type !== 'evade')) continue;
        const u = w.units[e.id], who = nm(e.id); evs.push({ t: w.tick, who, what, hp: Math.round(100 * u.hp / R.unitTypes[u.type].hp) });
        const p = per.get(who) ?? {}; p[what] = (p[what] ?? 0) + 1; per.set(who, p);
      }
    }
    sc.forEach(([, f], i) => { const t = f(evs); if (t >= 0) { hit[i].games++; if (hit[i].first.length < 3) hit[i].first.push([seed, t]); } });
    sec += w.tick / 60; if (w.result!.outcome === 'win') win++; if (w.result!.judged || w.result!.outcome === 'timeout') timeout++;
  }
  console.log(`## 판 ${k} — 시드 1~${N} · 아군 승 ${win} · 시간 끝 ${timeout} · 한 판 ${(sec / N).toFixed(2)}초`);
  sc.forEach(([name], i) => console.log(`- ${name}: ${hit[i].games} / ${N}판 · 첫 시드(시각) ${hit[i].first.map(([s, t]) => `${s}(${(t / 60).toFixed(1)}초)`).join(' · ') || '—'}`));
  console.log(`- 기사별(${N}판 합): ${[...per].sort().map(([w, c]) => `${w} ${Object.entries(c).map(([a, b]) => `${a} ${b}`).join(' ')}`).join(' / ') || '없음'}\n`);
}

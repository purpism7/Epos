// 조작 다듬기의 다섯 크기 검사(2026-11-16): `npm run check:pilot`.
// 낮은 가로 화면 다섯 크기마다 조작 시험 둘(pilot-feel = 전투의 조작 판·스틱·선저장·막기·카메라·결정론 / pilot-pick = 전투 앞 «직접 움직일 기사» 고르기·기사 바꾸기)을 돌리고 표를 찍는다.
// 캡처도 남긴다: test-results/pilot-shot-<크기>.png(스틱을 끌고 방어를 누른 순간) · pilot-feel-<크기>.png · pilot-pick-<크기>.png · 결과 표 test-results/pilot-sizes.json.
// 쓰임: node tools/pilotSizes.ts [--only=794x312]
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

/** 낮은 가로 화면 다섯 크기(tools/phoneSizes.ts 와 같은 값 — 그 파일은 불러오면 바로 돌기 때문에 여기 따로 적는다) */
const PHONE_SIZES: [number, number][] = [[640, 260], [740, 300], [794, 312], [844, 390], [915, 412]];
const only = process.argv.find(a => a.startsWith('--only='))?.slice(7);
const sizes = PHONE_SIZES.filter(([w, h]) => !only || only === `${w}x${h}`);
const run = (test: string, w: number, h: number, q: string[]) => {
  const r = spawnSync(process.execPath, ['tools/browser.ts', test, `--vw=${w}`, `--vh=${h}`, '--touch', `--tag=-${w}x${h}`, ...q.map(x => `--q=${x}`)], { encoding: 'utf8' });
  let res: { ok?: boolean; error?: string; checks?: Record<string, unknown> } = {};
  try { res = JSON.parse(readFileSync(`test-results/${test}.json`, 'utf8')).result ?? {}; } catch { /* 결과 파일 없음 */ }
  return { code: r.status ?? 1, res };
};
const FEEL = ['spec=1', 'pilot=0', 'seed=3'], table: Record<string, Record<string, unknown>> = {}, fails: string[] = [];
for (const [w, h] of sizes) {
  const key = `${w}x${h}`;
  const a = run('pilot-feel', w, h, FEEL), b = run('pilot-pick', w, h, ['home=town', 'spec=1']), s = run('pilot-shot', w, h, FEEL); run('pilot-pickshot', w, h, ['home=town', 'spec=1']);
  const bad = (c: Record<string, unknown> | undefined) => Object.entries(c ?? {}).filter(([, v]) => v === false || (Array.isArray(v) && v.length > 0)).map(([k, v]) => `${k}${Array.isArray(v) ? `=${v.join(',')}` : ''}`);
  table[key] = { feel: a.code === 0, pick: b.code === 0, shot: s.code === 0, layoutBad: (a.res.checks?.layoutBad as string[] | undefined)?.length ?? -1, encBad: ((b.res.checks?.encBad as string[] | undefined)?.length ?? -1) + ((b.res.checks?.encBadOn as string[] | undefined)?.length ?? 0), blocks: a.res.checks?.blocks, mash: a.res.checks?.mash, replay: a.res.checks?.replay };
  if (a.code !== 0) fails.push(`${key} 조작(전투): ${a.res.error ?? bad(a.res.checks).join(' · ')}`);
  if (b.code !== 0) fails.push(`${key} 고르기(전투 앞): ${b.res.error ?? bad(b.res.checks).join(' · ')}`);
  if (s.code !== 0) fails.push(`${key} 캡처: ${s.res.error ?? ''}`);
  console.log(`${key} · 조작 ${a.code === 0 ? '통과' : '실패'} · 고르기 ${b.code === 0 ? '통과' : '실패'} · 조작 판 넘침·겹침 ${table[key].layoutBad} · 전투 앞 넘침·겹침 ${table[key].encBad} · 막기 ${table[key].blocks} · 연타로 늘어난 명령 ${table[key].mash} · 다시 돌리기 ${table[key].replay ? '같음' : '다름'}`);
}
writeFileSync('test-results/pilot-sizes.json', JSON.stringify({ sizes: Object.keys(table), table, fails }, null, 1));
if (fails.length) console.log('\n실패:\n' + fails.join('\n'));
process.exit(fails.length ? 1 : 0);

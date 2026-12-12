// 낮은 가로 화면 다섯 크기 검사(추측판 2026-11-16 — 실제 핸드폰에서 영지가 깨진 뒤): `npm run check:phone`.
// 크기마다 한 바퀴 시험(phone-loop — 화면마다 넘침 · 겹침 · 끌기)과 대규모 판 시험(phone-field)을 돌리고, «크기 × 화면» 표를 찍는다(test-results/phone-sizes.json 에도 남김).
// 쓰임: node tools/phoneSizes.ts [--only=794x312] [--no-field]
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

export const PHONE_SIZES: [number, number][] = [[640, 260], [740, 300], [794, 312], [844, 390], [915, 412]];
const only = process.argv.find(a => a.startsWith('--only='))?.slice(7), noField = process.argv.includes('--no-field');
const sizes = PHONE_SIZES.filter(([w, h]) => !only || only === `${w}x${h}`);
type Cell = { out: number; overlap: number; scroll: boolean };
const table: Record<string, Record<string, Cell>> = {}; const fails: string[] = [];
const run = (test: string, w: number, h: number, q: string[]) => {
  const r = spawnSync(process.execPath, ['tools/browser.ts', test, `--vw=${w}`, `--vh=${h}`, '--touch', `--tag=-${w}x${h}`, ...q.map(x => `--q=${x}`)], { encoding: 'utf8' });
  let res: { ok?: boolean; error?: string; checks?: Record<string, unknown> } = {};
  try { res = JSON.parse(readFileSync(`test-results/${test}.json`, 'utf8')).result ?? {}; } catch { /* 결과 파일 없음 */ }
  return { code: r.status ?? 1, res };
};
for (const [w, h] of sizes) {
  const key = `${w}x${h}`; table[key] = {};
  const a = run('phone-loop', w, h, ['home=town', 'spec=1']); const c = a.res.checks ?? {};
  Object.assign(table[key], (c.table as Record<string, Cell>) ?? {});
  if (a.code !== 0) fails.push(`${key} 한 바퀴: ${a.res.error ?? ((c.badScreens as string[]) ?? []).join(' / ') ?? ''} ${a.res.ok === false && !(c.badScreens as string[] | undefined)?.length ? '(배치 말고 다른 단언이 틀림 — test-results/phone-loop.json)' : ''}`);
  console.log(`${key} 한 바퀴 ${a.code === 0 ? '통과' : '실패'} · 도움 ${c.helped ?? '?'} · ${c.loopSec ?? '?'}초`);
  if (!noField) {
    const f = run('phone-field', w, h, ['mode=musou', 'from=town']); const fc = f.res.checks ?? {};
    table[key]['대규모'] = (fc.table as Cell) ?? { out: f.code === 0 ? 0 : 1, overlap: 0, scroll: false };
    if (f.code !== 0) fails.push(`${key} 대규모 판: ${f.res.error ?? JSON.stringify(fc.bad ?? fc)}`);
    console.log(`${key} 대규모 판 ${f.code === 0 ? '통과' : '실패'}`);
  }
}
const NAMES: Record<string, string> = { town: '영지', townVisit: '영지(찾아온 기사)', town5: '영지(기사 다섯)', townWork: '영지(일하는 기사)', townAuto: '영지(한 번에 맡김)', sortie: '출격 고르기', sortie5: '출격(기사 다섯 · 명단)', map: '노드맵', encounter: '인카운트', tactics: '팀 전술', battle: '전투', battlePolicy: '전투(방침 펼침)', battleMenu: '전투(단추 펼침)', result: '결과', loot: '전리품', equip: '장착', rest: '휴식', settle: '귀환 정산' };
const rows = [...new Set(Object.values(table).flatMap(t => Object.keys(t)))];
console.log('\n화면 × 크기 — 넘침/겹침(끌 = 가운데를 세로로 끌어야 다 보임 · 잘못 아님)');
console.log(['화면'.padEnd(14), ...Object.keys(table).map(k => k.padEnd(10))].join(' | '));
for (const r of rows) console.log([(NAMES[r] ?? r).padEnd(14), ...Object.keys(table).map(k => { const x = table[k][r]; return (x ? `${x.out}/${x.overlap}${x.scroll ? ' 끌' : ''}` : '—').padEnd(10); })].join(' | '));
writeFileSync('test-results/phone-sizes.json', JSON.stringify({ sizes: Object.keys(table), table, fails }, null, 1));
if (fails.length) console.log('\n실패:\n' + fails.join('\n'));
process.exit(fails.length ? 1 : 0);

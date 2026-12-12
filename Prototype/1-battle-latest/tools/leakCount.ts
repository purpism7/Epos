// 금지 낱말 세기(2026-11-16 팀장 검수) — 빌드 두 판(dist · dist-single)의 글 파일에서 tests/leakWords.ts 의 NAME_WORDS 가 나온 곳 수를 낱말별로 찍는다. 0 이어야 한다.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { NAME_WORDS } from '../tests/leakWords.ts';
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
let total = 0;
for (const dir of process.argv.slice(2).length ? process.argv.slice(2) : ['dist', 'dist-single']) {
  let sum = 0; const hits: string[] = [];
  for (const file of walk(dir)) {
    const text = readFileSync(file, 'utf8');
    for (const re of NAME_WORDS) { const n = (text.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')) ?? []).length; if (n) { sum += n; hits.push(`${file} ${re.source} ×${n}`); } }
  }
  console.log(`${dir}: ${sum}곳`); for (const h of hits) console.log('   ' + h); total += sum;
}
process.exit(total ? 1 : 0);

// 골든 차이 보고 — 마지막 커밋의 골든(tests/fixtures/golden.json · 아레나 v0 = golden-arena.json)과 지금 파일을 비교해 «전 → 후»를 찍는다.
// npm run golden 이 갱신 뒤 자동으로 부른다. AI 는 이 출력을 그대로 보고에 붙인다.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

function diff(path: string): void {
  if (!existsSync(path)) return;
  let before: unknown = null;
  try { before = JSON.parse(execSync(`git show HEAD:${path}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { console.log(`${path}: (이전 골든 없음 — 새로 만듦)`); return; }
  const after = JSON.parse(readFileSync(path, 'utf8'));
  const lines: string[] = [];
  function walk(a: unknown, b: unknown, p: string): void {
    if (JSON.stringify(a) === JSON.stringify(b)) return;
    if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
      for (const k of new Set([...Object.keys(a as object), ...Object.keys(b as object)])) walk((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], p ? `${p}.${k}` : k);
      return;
    }
    const f = (v: unknown) => (Array.isArray(v) ? `[${v.length}개] ${JSON.stringify(v).slice(0, 80)}` : JSON.stringify(v));
    lines.push(`  ${p}: ${f(a)} → ${f(b)}`);
  }
  if (before) walk(before, after, '');
  console.log(lines.length ? `${path} 바뀐 값 ${lines.length}개 (마지막 커밋 → 지금):\n${lines.join('\n')}` : `${path}: 골든 그대로`);
}

diff('tests/fixtures/golden.json');
diff('tests/fixtures/golden-arena.json');
console.log('※ stateHash 만 바뀜 = 슬롯 구성 등 «구조» 변화 · eventsHash·outcome·counts 가 바뀜 = 전투 자체가 달라짐. 여러 판 영향은 npm run balance(아레나: npm run balance:arena).');

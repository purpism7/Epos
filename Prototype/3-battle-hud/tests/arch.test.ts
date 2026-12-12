// 구조 규칙 검사 — AI 가 고치다가 층을 섞으면 여기서 바로 빨간불.
// ① 시뮬(src/sim)은 three.js·DOM·시계·전역 난수를 모른다(결정론 규약 조1·조2).
// ② 시뮬은 브라우저마다 결과가 다를 수 있는 삼각·지수 함수를 쓰지 않는다(벡터 + Math.sqrt 만; sqrt 는 IEEE 754 로 정확).
// ③ 표현(src/view)은 시뮬 상태를 «읽기만» 한다 — 시뮬 함수 중 상태를 바꾸는 것(step·applyCommand)을 부르지 않는다.
// ④ UI(src/ui)는 three.js 를 모른다.
import { LEAK_WORDS } from './leakWords.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
function files(dir: string): string[] {
  const out: string[] = [];
  for (const f of readdirSync(join(root, dir))) {
    const p = join(dir, f);
    if (statSync(join(root, p)).isDirectory()) out.push(...files(p)); else if (/\.(ts|js)$/.test(f)) out.push(p);
  }
  return out;
}
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');   // 주석 안의 낱말은 무시

test('① 시뮬은 three·DOM·시계·전역 난수·다른 층을 모른다', () => {
  const bad: string[] = [];
  const rules: [RegExp, string][] = [
    [/from\s+['"]three/, 'three.js import'], [/from\s+['"](\.\.\/)+(view|ui|game)\//, '다른 층 import(깊이 무관)'], [/\bdocument\b|\bwindow\b|\blocalStorage\b/, 'DOM'],
    [/Math\.random/, 'Math.random'], [/\bDate\b|performance\.now|requestAnimationFrame|setTimeout|setInterval/, '실제 시계'],
  ];
  for (const f of files('src/sim')) { const s = strip(readFileSync(join(root, f), 'utf8')); for (const [re, why] of rules) if (re.test(s)) bad.push(`${f}: ${why}`); }
  assert.deepEqual(bad, []);
});

test('② 시뮬은 «구현 근사» 계산을 쓰지 않는다(ECMA-262: 삼각·쌍곡·지수·로그·cbrt·hypot·pow 와 ** 연산자) — 브라우저 간 리플레이 안전', () => {
  const bad: string[] = [];
  const re = /Math\.(sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|asinh|acosh|atanh|exp|expm1|log|log1p|log10|log2|pow|cbrt|hypot)\b|\*\*/g;
  for (const f of files('src/sim')) { const s = strip(readFileSync(join(root, f), 'utf8')); const m = s.match(re); if (m) bad.push(`${f}: ${[...new Set(m)].join(',')}`); }
  assert.deepEqual(bad, []);
});

test('③ 표현·UI 는 시뮬 상태를 바꾸는 모듈을 가져오지 않는다(타입만 가능)', () => {
  // 바꾸는 쪽: world(step·createWorld) · commands · systems · replay · bot — 이것들은 game 층(main·loop)만 부른다.
  const bad: string[] = [];
  for (const f of [...files('src/view'), ...files('src/ui')]) {
    const s = strip(readFileSync(join(root, f), 'utf8'));
    for (const m of s.matchAll(/^import\s+(?!type\b)[^;]*?from\s+['"]([^'"]+)['"]/gm)) if (/\/sim\/(world|commands|systems|replay|bot)/.test(m[1])) bad.push(`${f} → ${m[1]}`);
  }
  assert.deepEqual(bad, []);
});

test('③-2 표현·UI 는 게임 층(src/game)을 가져오지 않는다(타입만 가능) — 잇기는 game 이 한다', () => {
  const bad: string[] = [];
  for (const f of [...files('src/view'), ...files('src/ui')]) {
    const s = strip(readFileSync(join(root, f), 'utf8'));
    for (const m of s.matchAll(/^import\s+(?!type\b)[^;]*?from\s+['"]([^'"]+)['"]/gm)) if (/(^|\/)game\//.test(m[1])) bad.push(`${f} → ${m[1]}`);
  }
  assert.deepEqual(bad, []);
});

test('④ UI 는 three.js 를 모른다', () => {
  const bad = files('src/ui').filter(f => /from\s+['"]three/.test(strip(readFileSync(join(root, f), 'utf8'))));
  assert.deepEqual(bad, []);
});

// ⑤ 유출 검사 — 빌드 폴더 아래 «모든» 파일을 하위 폴더까지 본다(2026-10-11 O13: 전엔 .map·.css 와 assets/ 안의 PNG 를 안 봤다).
// 그림은 이름·파일 머리 바이트·글 속 base64 로 잡는다(build:single 은 그림을 HTML 안에 base64 로 넣는다). 처음 보는 종류도 빨간불 — 무엇인지 보고 TEXT 에 더한다.
// 2026-10-27 제제 결정 «출처 문장·라벨만 제거, 수치 유지»: 출처 주석(_source)·역개발 낱말도 실행본에 남으면 빨간불(vite.config.ts stripSourceNotes 가 빌드에서 뺀다).
// _source 는 낱말 경계로 본다(/\b_source\b/) — three.js 의 식별자 _sources·_sourceId 가 소스맵 names 에 남는 것은 출처 문장이 아니다.
// 2026-11-02 리폼(v0 아레나 지시서 0-3): 참고작 이름(가칭의 바탕 — 볼트 K6 «외부 공유 전 교체»)도 실행본에 남으면 빨간불 — 영문은 대소문자 무시.
// 낱말 목록 = tests/leakWords.ts(한 곳 — 2026-11-16)
const TEXT = /\.(js|mjs|html|css|map|json|svg|txt)$/i;
const isImage = (b: Buffer) => (b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') || (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) || (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP');
function leaks(top: string, sub = ''): string[] {
  const bad: string[] = [];
  for (const f of readdirSync(join(top, sub))) {
    const rel = join(sub, f), p = join(top, rel);
    if (f === '.DS_Store') continue;   // 파인더가 만드는 폴더 정보
    if (statSync(p).isDirectory()) { bad.push(...leaks(top, rel)); continue; }
    if (/\.(png|jpe?g|webp)$/i.test(f)) { bad.push(`${rel}: 그림 파일`); continue; }
    const b = readFileSync(p);
    if (isImage(b)) bad.push(`${rel}: 그림 내용(이름만 다름)`);
    if (!TEXT.test(f)) { bad.push(`${rel}: 처음 보는 종류`); continue; }
    const s = b.toString('utf8').replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));   // 쿠 처럼 이스케이프된 한글도 잡게
    for (const w of LEAK_WORDS) if (typeof w === 'string' ? s.includes(w) : w.test(s)) bad.push(`${rel}: «${typeof w === 'string' ? w : w.source}»`);
    if (/data:image\/(png|jpe?g|webp)/i.test(s) || s.includes('iVBORw0KGgo')) bad.push(`${rel}: 글 속 그림(base64)`);
  }
  return bad;
}

test('⑤ 빌드 산출물에 추출물·참고작 표시가 섞이지 않는다(K6 · 낱말 목록 tests/leakWords.ts) — dist·dist-single 의 모든 파일', () => {
  const bad: string[] = [];
  for (const dir of ['dist', 'dist-single']) if (existsSync(join(root, dir))) bad.push(...leaks(join(root, dir)).map(x => `${dir}/${x}`));   // 빌드 전이면 건너뜀
  assert.deepEqual(bad, []);
});

test('⑤-0 유출 검사기가 실제로 잡는다(하위 폴더 PNG·이름만 바꾼 그림·.map 속 낱말·이스케이프된 한글·글 속 base64·처음 보는 종류·출처 주석 _source·RG-·역개발 — three.js 식별자 _sources 는 통과)', () => {
  const d = mkdtempSync(join(tmpdir(), 'leak-'));
  try {
    mkdirSync(join(d, 'assets'));
    writeFileSync(join(d, 'assets/a.png'), '');
    writeFileSync(join(d, 'assets/b.js'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    writeFileSync(join(d, 'assets/c.js.map'), JSON.stringify({ sourcesContent: ['// 쿠키런크럼블 추출물'] }));
    writeFileSync(join(d, 'assets/d.js'), 'const s = "\\uCFE0\\uD0A4\\uB7F0\\uD06C\\uB7FC\\uBE14";');
    writeFileSync(join(d, 'e.wasm'), 'x');
    writeFileSync(join(d, 'f.html'), '<img src="data:image/png;base64,iVBORw0KGgo=">');
    writeFileSync(join(d, '.DS_Store'), 'x');
    writeFileSync(join(d, 'g.js'), 'const r={_source:{a:"볼트 RG-38 (원작 역개발 노트, Ghidra 디컴파일)"}};');   // 출처 주석이 번들에 남은 꼴
    writeFileSync(join(d, 'h.js.map'), JSON.stringify({ names: ['_sources', '_sourceId'] }));   // three.js 식별자 — 출처 아님
    writeFileSync(join(d, 'ok.js'), 'console.log("깨끗")');
    writeFileSync(join(d, 'i.js'), 'const t = "ESLABONG 처럼"; const u = "애슬라봉";');
    writeFileSync(join(d, 'j.js'), 'const m = "crumble";');   // 로마자 소문자(2026-11-16 ㉱1)
    writeFileSync(join(d, 'k.js'), 'const n = "CRUMBLE";');   // 대문자
    assert.deepEqual(leaks(d).sort(), [
      'assets/a.png: 그림 파일', 'assets/b.js: 그림 내용(이름만 다름)', 'assets/c.js.map: «쿠키런크럼블»', 'assets/c.js.map: «크럼블»',
      'assets/d.js: «쿠키런크럼블»', 'assets/d.js: «크럼블»', 'e.wasm: 처음 보는 종류', 'f.html: 글 속 그림(base64)',
      'g.js: «역개발»', 'g.js: «Ghidra»', 'g.js: «디컴파일»', 'g.js: «\\b_source\\b»', 'g.js: «RG-»', 'g.js: «원작»',   // 2026-10-27 «크럼블»·«원작» 추가(낱말 자체가 출처 표시)
      'i.js: «eslabong»', 'i.js: «애슬라봉»', 'j.js: «crumble»', 'k.js: «crumble»',
    ].sort());
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('⑥ 초↔틱 환산은 src/sim/time.ts 의 함수로만(흩어진 `* TICK`·`/ 60` 금지 — AI 수정성 시험 T1 이 찾은 문서·코드 불일치)', () => {
  const bad: string[] = [];
  for (const f of files('src')) {
    if (f.endsWith('sim/time.ts')) continue;
    const s = strip(readFileSync(join(root, f), 'utf8'));
    if (/\*\s*TICK\b|\bTICK\s*\*|[*/]\s*60\b|\b60\s*[*/]/.test(s)) bad.push(f);
  }
  assert.deepEqual(bad, []);
});

test('⑦ 줄 끝 `//` 주석이 뒤 문장을 삼키지 않는다 — 주석 안에 코드 낱말(await·const·let·while(·for(·assert.·step(w)이 있으면 빨간불(2026-10-25~30 같은 사고 9번: self-test 장면·시험 묶음이 통째로 안 돌았음)', () => {
  const bad: string[] = [];
  const re = /\/\/.*(\bawait |\bconst |\blet |\bwhile \(|\bfor \(|\bassert\.|\bstep\(w)/;
  for (const f of [...files('src'), ...files('tests'), ...files('tools')]) {
    if (f.endsWith('arch.test.ts')) continue;   // 이 검사 자체(정규식 글자)는 뺀다
    const lines = readFileSync(join(root, f), 'utf8').split('\n');
    lines.forEach((ln, i) => { if (/^\s*\/\//.test(ln)) return; const k = ln.indexOf('//'); if (k < 0) return; const before = ln.slice(0, k); if ((before.match(/'/g) ?? []).length % 2 === 1 || (before.match(/`/g) ?? []).length % 2 === 1 || /https?:$/.test(before)) return; if (re.test(ln.slice(k))) bad.push(`${f}:${i + 1}`); });
  }
  assert.deepEqual(bad, []);
});

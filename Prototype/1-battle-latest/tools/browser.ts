// 브라우저 자동 확인 도구 — 개발 서버를 띄우고 설치된 크롬(playwright-core, 브라우저 내려받기 없음)으로 페이지를 열어
// window.__epos 훅으로 시험을 돌린 뒤 결과 JSON·스크린샷을 test-results/ 에 남긴다.
// 쓰임: node tools/browser.ts <시험이름> [--headed] [--gpu]
//   pause   — 전법 정지 중 렌더·카메라·피킹·UI 가 계속 도는지
//   perf    — 대표 전투 부하 측정(병사 수는 --n=200)
//   stress  — 엔진 한계(빈 병사 --n=3000)
//   replay  — 브라우저에서 같은 전투 두 번 → 해시 비교
//   shot    — 스크린샷 한 장
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const name = args.find(a => !a.startsWith('--')) ?? 'shot';
const opt = (k: string, d: string) => (args.find(a => a.startsWith(`--${k}=`))?.split('=')[1]) ?? d;
const headed = args.includes('--headed');

const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5199, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(); const port = typeof addr === 'object' && addr ? addr.port : 5199;
const extra = args.filter(a => a.startsWith('--q=')).map(a => '&' + a.slice(4)).join('');
const url = `http://127.0.0.1:${port}/?test=${name}&n=${opt('n', '200')}&seed=${opt('seed', '1')}&sec=${opt('sec', '')}${extra}`;
const browser = await chromium.launch({
  channel: 'chrome', headless: !headed,
  // 맥 GPU(Metal) 경로를 쓰게 하고, 화면 주사율 제한을 풀어 «여유 프레임»까지 재게 한다(측정 시험에서만 의미 있음).
  args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', ...(args.includes('--uncapped') ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])],
});
// 화면 크기(--vw=844 --vh=390 = 가로로 눕힌 핸드폰 — 추측판 2026-11-16) · --touch = 터치 기기처럼(손가락 입력)
const page = await browser.newPage({ viewport: { width: Number(opt('vw', '1280')), height: Number(opt('vh', '720')) }, deviceScaleFactor: 1, hasTouch: args.includes('--touch') });
const logs: string[] = [];
page.on('console', m => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', e => logs.push(`[pageerror] ${e.message}`));
mkdirSync('test-results', { recursive: true });
let result: unknown = null, ok = false;
try {
  await page.goto(url);
  await page.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 30000 });
  page.setDefaultTimeout(180000);
  result = await page.evaluate(async (t) => (window as any).__epos.runTest(t), name);
  ok = (result as any)?.ok !== false;
  await page.screenshot({ path: `test-results/${name}${opt('tag', '')}.png` });
} catch (e) { result = { ok: false, error: String(e) }; }
// 효과음 미리 듣기: sounds 시험은 WAV 를 test-results/sounds/ 에 쓴다(제제가 바로 들어 볼 수 있게)
const snd = (result as { sounds?: Record<string, { wav: string }> } | null)?.sounds;
if (snd) { mkdirSync('test-results/sounds', { recursive: true }); for (const [k, v] of Object.entries(snd)) { writeFileSync(`test-results/sounds/${k}.wav`, Buffer.from(v.wav, 'base64')); (v as { wav?: string }).wav = undefined; } }
writeFileSync(`test-results/${name}.json`, JSON.stringify({ name, url, result, logs: logs.slice(-60) }, null, 2));
console.log(JSON.stringify(result, null, 1).slice(0, 4000));
const errors = logs.filter(l => l.startsWith('[error]') || l.startsWith('[pageerror]'));
if (errors.length) console.log('콘솔 오류:\n' + errors.join('\n'));
await browser.close(); await server.close();
process.exit(ok && !errors.length ? 0 : 1);

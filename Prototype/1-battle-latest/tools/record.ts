// 화면 영상 기록 도구 — tools/browser.ts 와 같은 방식(개발 서버 + 설치된 크롬, playwright-core)으로 페이지를 열고,
// 페이지 안 시험이 크롬 내장 MediaRecorder(캔버스 captureStream)로 녹화한 webm(base64)을 받아 파일로 쓴다.
// Playwright recordVideo 는 ffmpeg 내려받기가 필요해(이 맥에 없음) 쓰지 않는다 — 내려받기 없이 되는 길.
// 쓰임: node tools/record.ts <시험이름> [--seed=1] [--sec=12] [--q=mode=curve] [--out=test-results/shake/이름.webm] [--headed]
//   shake  — 화면 흔들기(곡선 흔들기): --q=mode=curve | --q=mode=legacy
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const args = process.argv.slice(2);
const name = args.find(a => !a.startsWith('--')) ?? 'shake';
const opt = (k: string, d: string) => (args.find(a => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=')) ?? d;
const headed = args.includes('--headed');
const extra = args.filter(a => a.startsWith('--q=')).map(a => '&' + a.slice(4)).join('');
const tag = (args.find(a => a.startsWith('--q=mode='))?.slice(9)) ?? 'default';
const out = opt('out', `test-results/${name}/${name}-${tag}-seed${opt('seed', '1')}.webm`);
mkdirSync(dirname(out), { recursive: true });

const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5201, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(); const port = typeof addr === 'object' && addr ? addr.port : 5201;
const url = `http://127.0.0.1:${port}/?test=${name}&record=1&n=${opt('n', '200')}&seed=${opt('seed', '1')}&sec=${opt('sec', '12')}${extra}`;
const browser = await chromium.launch({ channel: 'chrome', headless: !headed, args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const logs: string[] = [];
page.on('console', m => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', e => logs.push(`[pageerror] ${e.message}`));
let result: Record<string, unknown> | null = null, ok = false, wrote: string | null = null;
try {
  await page.goto(url);
  await page.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 30000 });
  page.setDefaultTimeout(180000);
  result = await page.evaluate(async (t) => (window as any).__epos.runTest(t), name) as Record<string, unknown>;
  ok = result?.ok !== false;
  if (typeof result?.video === 'string' && result.video.length > 0) { writeFileSync(out, Buffer.from(result.video, 'base64')); wrote = out; }
  if (result) result.video = undefined;
} catch (e) { result = { ok: false, error: String(e) }; }
writeFileSync(out.replace(/\.webm$/, '.json'), JSON.stringify({ name, url, video: wrote, result, logs: logs.slice(-60) }, null, 2));
console.log(JSON.stringify({ video: wrote, result }, null, 1).slice(0, 3000));
const errors = logs.filter(l => l.startsWith('[error]') || l.startsWith('[pageerror]'));
if (errors.length) console.log('콘솔 오류:\n' + errors.join('\n'));
await browser.close(); await server.close();
process.exit(ok && !errors.length && wrote ? 0 : 1);

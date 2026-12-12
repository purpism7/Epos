// 막기 캡처(막기를 스스로 고르는 첫 판 2026-11-30) — `node tools/blockShot.ts [--seed=1] [--n=2] [--board=K]`:
//   볼 판 K(주소 ?home=start&mental=K)를 헤드리스 크롬으로 열어 기사대전 → 전투 시작 → AI 기사가 «막아 낸» 순간마다 그 프레임에서 판을 잠깐 세우고(정지 + 조작 연출 시계 멈춤)
//   test-results/block-<판>-<시드>-<번호>.png 에 둔다(가로 1280×720). 눈으로 보는 용도(자동 판정 없음). 끝에 막기 시작 · 막아 냄 · 말 · «막음» 수와 콘솔 오류를 찍는다.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const opt = (k: string, d: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const seed = opt('seed', '1'), N = Number(opt('n', '2')), board = opt('board', 'K');
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5195, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(), port = typeof addr === 'object' && addr ? addr.port : 5195, base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
mkdirSync('test-results', { recursive: true });
const errors: string[] = [];
try {
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${base}?home=start&mental=${board}&seed=${seed}`);
  await page.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 30000 });
  const click = async (t: string) => { await page.evaluate((t: string) => { const e = [...document.querySelectorAll('*')].find(x => x.children.length === 0 && x.textContent?.trim() === t) as HTMLElement | undefined; e?.click(); }, t); await page.waitForTimeout(500); };
  await click('기사대전'); await click('전투 시작');
  for (let i = 1; i <= N; i++) {
    // 다음 «막아 냄»까지 기다림(시뮬 이벤트를 보고 그 프레임에서 세움 — 그림은 이미 그 프레임에 그려짐)
    const got = await page.evaluate(`new Promise(res => { const app = window.__epos.app, s0 = app.pilot.seen.aiHelds, t0 = performance.now();
      const f = () => { if (app.pilot.seen.aiHelds > s0) { setTimeout(() => { app.session.paused = true; app.pilot.freeze = true; res(true); }, 0); return; } if (app.phase !== 'battle' || performance.now() - t0 > 60000) { res(false); return; } requestAnimationFrame(f); }; f(); })`);
    if (!got) { console.log('더 막지 않음(판 끝 · 시간 넘김)'); break; }
    await page.waitForTimeout(150);
    const path = `test-results/block-${board}-${seed}-${i}.png`; await page.screenshot({ path }); console.log(`찍음: ${path}`);
    await page.evaluate(`(() => { const app = window.__epos.app; app.pilot.freeze = false; app.session.paused = false; })()`);
  }
  console.log(JSON.stringify(await page.evaluate(`(() => { const app = window.__epos.app; return { seen: app.pilot.seen, says: app.read.blockSays, pops: app.read.blockPops }; })()`)));
} finally { await browser.close(); await server.close(); }
console.log(errors.length ? `콘솔 오류 ${errors.length}: ${errors.slice(0, 3).join(' | ')}` : '콘솔 오류 0');

// 대시 캡처(대시로 피하기의 첫 판 2026-11-30) — `node tools/dodgeShot.ts [--seed=1] [--n=2] [--board=W]`:
//   볼 판 W(주소 ?home=start&mental=W)를 헤드리스 크롬으로 열어 기사대전 → 전투 시작 → AI 기사가 «대시»를 시작한 뒤 몇 프레임(흰 발자국 · 머리 위 «대시»)에서 한 장,
//   그 강공격이 «빗나간»(피함) 순간에 한 장 — 판을 잠깐 세우고(정지 + 조작 연출 시계 멈춤) test-results/dodge-<판>-<시드>-<번호>-dash|clear.png 에 둔다(가로 1280×720).
//   눈으로 보는 용도(자동 판정 없음). 끝에 대시 · 말 · «피함» 수와 콘솔 오류를 찍는다. blockShot.ts 와 같은 꼴.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const opt = (k: string, d: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const seed = opt('seed', '1'), N = Number(opt('n', '2')), board = opt('board', 'W');
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5194, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(), port = typeof addr === 'object' && addr ? addr.port : 5194, base = `http://127.0.0.1:${port}/`;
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
  // cond = 카운터가 늘면 frames 프레임 뒤에 세움(그림이 그 프레임에 그려진 뒤)
  const waitStop = (counter: string, frames: number) => page.evaluate(`new Promise(res => { const app = window.__epos.app, get = () => ${counter}, s0 = get(), t0 = performance.now(); let left = -1;
      const f = () => { if (left < 0 && get() > s0) left = ${frames}; if (left === 0) { app.session.paused = true; app.pilot.freeze = true; res(true); return; } if (left > 0) left--; if (app.phase !== 'battle' || performance.now() - t0 > 60000) { res(false); return; } requestAnimationFrame(f); }; f(); })`);
  const resume = () => page.evaluate(`(() => { const app = window.__epos.app; app.pilot.freeze = false; app.session.paused = false; })()`);
  for (let i = 1; i <= N; i++) {
    if (!(await waitStop('app.pilot.seen.aiDashes', 3))) { console.log('더 대시하지 않음(판 끝 · 시간 넘김)'); break; }
    await page.waitForTimeout(150);
    let path = `test-results/dodge-${board}-${seed}-${i}-dash.png`; await page.screenshot({ path }); console.log(`찍음: ${path}`);
    await resume();
    if (!(await waitStop('app.read.dashClears', 1))) { console.log('빗나간 순간 없음'); break; }
    await page.waitForTimeout(150);
    path = `test-results/dodge-${board}-${seed}-${i}-clear.png`; await page.screenshot({ path }); console.log(`찍음: ${path}`);
    await resume();
  }
  console.log(JSON.stringify(await page.evaluate(`(() => { const app = window.__epos.app; return { dashes: app.pilot.seen.aiDashes, says: app.read.dashSays, clears: app.read.dashClears }; })()`)));
} finally { await browser.close(); await server.close(); }
console.log(errors.length ? `콘솔 오류 ${errors.length}: ${errors.slice(0, 3).join(' | ')}` : '콘솔 오류 0');

// 영지 장면 캡처(영지 다듬기 2026-11-16) — `node tools/townShots.ts [--vw=794 --vh=312]`: 영지의 여덟 장면을 test-results/town-<크기>-*.png 에 찍고,
// 눈으로는 못 재는 것 셋을 숫자로 남긴다(test-results/town-shots.json): ① 3초 간격 세 장이 서로 다른가(가만히 있는 화면이 아닌가) ② 누름 → 화면이 바뀌기까지(ms) ③ 첫 실행 스위치(?first=1)가 싸움으로 바로 들어가는가.
// 자동 시험 주소(?test=shot)라 기억된 값 없이 늘 같은 화면이다. 재미는 못 잰다 — «고장 신호»만.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';

const arg = (k: string, d: number) => Number(process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d);
const VW = arg('vw', 794), VH = arg('vh', 312), pre = `town-${VW}x${VH}-`;
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5193, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(), port = typeof addr === 'object' && addr ? addr.port : 5193, base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 2, hasTouch: true });
mkdirSync('test-results', { recursive: true });
const errors: string[] = [], out: Record<string, unknown> = { size: `${VW}x${VH}` };
type Page = import('playwright-core').Page;
const shot = async (page: Page, name: string, wait = 250) => { await page.waitForTimeout(wait); const buf = await page.screenshot({ path: `test-results/${pre}${name}.png` }); console.log(`찍음: test-results/${pre}${name}.png`); return createHash('sha1').update(buf).digest('hex'); };
const open = async (q: string) => { const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); await page.goto(`${base}?test=shot&home=town&spec=1&seed=1${q}`); await page.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 30000 }); return page; };
try {
  const page = await open('');
  const run = (fn: string) => page.evaluate(`(async () => { const app = window.__epos.app; ${fn} })()`);
  // 1 첫 화면(아무것도 안 누름) — 3초 간격 세 장: 기사들이 움직이고 있는가
  const h1 = await shot(page, '1-첫-화면'), h2 = await shot(page, '1-첫-화면-3초뒤', 3000), h3 = await shot(page, '1-첫-화면-6초뒤', 3000);
  out.stillFrames = [h1, h2, h3].filter((h, i, a) => a.indexOf(h) !== i).length;   // 0 = 세 장이 다 다르다
  // 누름 → 화면이 바뀌기까지(ms): 기사를 누른 순간부터 그 기사가 «골라짐»으로 다시 그려질 때까지 — 열 번 재서 가장 느린 값
  out.pressMs = await page.evaluate(`(async () => { const ms = []; for (let i = 0; i < 10; i++) { const key = ['pochi','radia','norte'][i % 3]; const b = document.querySelector('.tw-knight[data-arg="' + key + '"]'); const t = performance.now(); b.click(); const on = !!document.querySelector('.tw-knight.sel[data-arg="' + key + '"]') || !document.querySelector('.tw-knight.sel'); ms.push(on ? performance.now() - t : 999); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); } const app = window.__epos.app; if (app.town.sel) app.townAct('knight', app.town.sel); return Math.round(Math.max(...ms) * 10) / 10; })()`);
  // 2 기사를 골랐다(건물 이름표 · 잘 맞는 곳 초록) → 3 걸어가는 중 → 4 일하는 중
  await page.click('.tw-knight[data-arg="radia"]'); await shot(page, '2-기사를-골랐다');
  await page.click('.tw-bld[data-arg="training"]'); await shot(page, '3-걸어가는-중', 180); await shot(page, '4-일하는-중', 900);
  await page.click('.tw-bld[data-arg="refinery"]'); await shot(page, '4b-빈-건물-팻말');
  await page.click('.tw [data-act="auto"]'); await shot(page, '5-한-번에-맡기기', 700);
  await page.click('.tw [data-act="sortie"]'); await shot(page, '6-출격-누가-나가나', 1300);
  // 7 귀환 정산: 한 판 이기고 돌아온다 — 줄이 들어오는 중 → 넘긴 뒤 → 닫은 직후(숫자가 떠오름 · 건물이 자람)
  await run(`app.sortie('dungeon'); app.go('node', 0); app.go('start'); app.setSpeed(8);`);
  await page.waitForFunction(`window.__epos.app.phase === 'result'`, null, { timeout: 120000 });
  await run(`app.setSpeed(1); app.go('loot'); app.go('equip'); app.go('map'); app.town = { ...app.town, res: 18 }; app.go('back');`);
  await shot(page, '7-귀환-받는-중', 700);
  await page.click('.tw-card.settle h2'); await shot(page, '7b-귀환-넘긴-뒤');
  await page.click('.tw-ok'); await shot(page, '7c-돌아온-영지', 350);
  // 8 영지가 자란 뒤: 찾아온 기사 → 맞이함 → 기사 다섯 · 출격 창의 명단
  await run(`app.town = { ...app.town, res: 90 }; app.townAct('knight', 'pochi'); app.townAct('knight', 'pochi');`); await shot(page, '8-찾아온-기사', 400);
  await page.click('.tw-join'); await page.waitForTimeout(200); await page.click('.tw-join'); await shot(page, '8b-기사-다섯', 700);
  await run(`app.town = { ...app.town, res: 210, knights: { ...app.town.knights, pochi: { fat: 4, skill: 0 } } }; app.townAct('knight', 'elina');`); await shot(page, '8c-영지-6단계-지친-포치', 500);
  await page.click('.tw [data-act="sortie"]'); await page.click('.tw-party:not(.on)'); await shot(page, '9-출격-명단-바꿈', 1300);
  await page.close();
  // 첫 실행 스위치: 영지를 건너뛰고 첫 싸움부터(켠 뒤 싸움이 돌기까지 ms)
  const t0 = Date.now(), first = await open('&first=1');
  out.firstPhase = await first.evaluate(`window.__epos.app.phase`); out.firstMs = Date.now() - t0; await shot(first, '0-첫-실행-바로-싸움', 2500);
  await first.close();
  const off = await open('&first=0'); out.firstOffPhase = await off.evaluate(`window.__epos.app.phase`); await off.close();
} catch (e) { errors.push(String(e)); }
out.errors = errors; writeFileSync('test-results/town-shots.json', JSON.stringify(out, null, 1)); console.log(JSON.stringify(out));
await browser.close(); await server.close();
process.exit(errors.length ? 1 : 0);

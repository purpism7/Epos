// 단일 HTML 실행본을 file:// 로 열어(서버 없이, 더블클릭과 같음) 실제로 도는지 확인한다.
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
const file = pathToFileURL(new URL('../dist-single/index.html', import.meta.url).pathname).href;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs: string[] = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto(file);
let ok = false, tick = 0;
try { await p.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 15000 }); await p.waitForTimeout(2500); tick = await p.evaluate(() => (window as any).__epos.session.world.tick); ok = tick > 60; } catch (e) { errs.push(String(e)); }
await p.screenshot({ path: 'test-results/file-open.png' });
console.log(JSON.stringify({ ok, url: file, tickAfter2_5s: tick, errors: errs }));
await b.close(); process.exit(ok && !errs.length ? 0 : 1);

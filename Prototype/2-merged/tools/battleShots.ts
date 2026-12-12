// 전투 캡처([전투] 다듬기 2026-11-16) — `node tools/battleShots.ts [--vw=844 --vh=390] [--tag=이름] [--seed=1] [--node=0]`:
//   가로로 눕힌 핸드폰 크기로 영지 흐름의 던전 전투 한 판을 돌리며 몇 장면(시작 · 2초마다 · 방침 누른 직후 · 결과 창)을 test-results/battle-*.png 에 둔다.
//   눈으로 보는 용도다(자동 판정 없음 — 넘침·겹침은 npm run check:phone).
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const opt = (k: string, d: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const VW = Number(opt('vw', '844')), VH = Number(opt('vh', '390')), tag = opt('tag', ''), seed = opt('seed', '1'), node = Number(opt('node', '0'));
const pre = `${VW === 844 && VH === 390 ? '' : `${VW}x${VH}-`}${tag ? tag + '-' : ''}`;
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5196, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(), port = typeof addr === 'object' && addr ? addr.port : 5196, base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 2, hasTouch: true });
mkdirSync('test-results', { recursive: true });
const errors: string[] = [];
try {
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async (name: string) => { await page.screenshot({ path: `test-results/battle-${pre}${name}.png` }); console.log(`찍음: test-results/battle-${pre}${name}.png`); };
  await page.goto(`${base}?test=shot&home=town&spec=1&seed=${seed}${opt('q', '') ? '&' + opt('q', '') : ''}`);
  await page.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 30000 });
  const run = (fn: string) => page.evaluate(`(async () => { const app = window.__epos.app; ${fn} })()`);
  await run(`app.townAct('auto',''); ${opt('stage', '') ? `app.town = { ...app.town, stage: ${Number(opt('stage', '1'))} };` : ''} app.sortie('dungeon'); app.go('node', ${node}); app.go('start');`);
  await page.waitForTimeout(600); await shot('0-시작');
  for (let i = 1; i <= 6; i++) {
    await page.waitForTimeout(2000);
    if (await page.evaluate(`window.__epos.app.phase`) !== 'battle') break;
    if (i === 2) { await run(`app.requestTactic(0);`); await page.waitForTimeout(350); await shot(`${i}-방침-누른-직후`); await page.waitForTimeout(1000); await shot(`${i}b-방침-1초-뒤`); continue; }
    await shot(`${i}-${i * 2}초`);
  }
  await run(`app.setSpeed(8);`);
  await page.waitForFunction(`window.__epos.app.phase === 'result'`, null, { timeout: 120000 });
  await run(`app.setSpeed(1);`); await page.waitForTimeout(500); await shot('9-결과');
  // --more=1,2 : 이어서 그 칸들을 8배속으로 싸워 결과 창만 찍는다(진 판의 «다음엔 이렇게»를 보려고 — 지면 거기서 멈춘다)
  for (const n of opt('more', '').split(',').filter(Boolean).map(Number)) {
    if (await page.evaluate(`window.__epos.app.session.world.result.outcome`) !== 'win') break;
    await run(`app.go('loot'); app.go('equip'); app.go('map'); app.go('node', ${n}); app.go('start'); app.setSpeed(8);`);
    if (await page.evaluate(`window.__epos.app.phase`) !== 'battle') { console.log(`칸 ${n}에 못 들어감`); break; }
    await page.waitForFunction(`window.__epos.app.phase === 'result'`, null, { timeout: 120000 });
    await run(`app.setSpeed(1);`); await page.waitForTimeout(500); await shot(`9-결과-칸${n}-${await page.evaluate(`window.__epos.app.session.world.result.outcome`)}`);
  }
  console.log(JSON.stringify(await page.evaluate(`(() => { const a = window.__epos.app, w = a.session.world; return { outcome: w.result?.outcome, sec: +(w.tick / 60).toFixed(1), juice: a.juice.stats, tiers: a.juice.tierStats, big: a.juice.budget.used, counts: a.juice.model.counts }; })()`)));
  await page.close();
} catch (e) { errors.push(String(e)); }
if (errors.length) console.log('오류:\n' + errors.join('\n'));
await browser.close(); await server.close();
process.exit(errors.length ? 1 : 0);

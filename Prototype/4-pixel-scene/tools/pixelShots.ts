// 점 그림 장면 캡처(2026-11-21) — `npm run pixel:shots` (= node tools/pixelShots.ts [--dpr=2]):
// 핸드폰 가로 다섯 크기(640×260 · 740×300 · 794×312 · 844×390 · 915×412 · 터치)와 컴퓨터 한 크기(1280×720)에서
// 시작 · 싸우는 중 · 방침 누른 뒤 · 끝 네 장을 test-results/pixel-<가로>x<세로>-*.png 에 찍고,
// 캔버스가 화면에서 차지하는 비율(가로 · 세로 %) · 단추 높이(CSS px) · 배율 · 오류를 test-results/pixel-shots.json 에 남긴다.
// 시간은 ?hold=1 로 멈춰 두고 손잡이(window.__pixel.run)로만 돌린다 = 같은 시드면 늘 같은 장면.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const arg = (k: string, d: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const DPR = Number(arg('dpr', '2')), SEED = arg('seed', '1');
const SIZES: [number, number, boolean][] = [[640, 260, true], [740, 300, true], [794, 312, true], [844, 390, true], [915, 412, true], [1280, 720, false]];
const server = await createServer({ configFile: new URL('../vite.pixel.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5195, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(), port = typeof addr === 'object' && addr ? addr.port : 5195;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
mkdirSync('test-results', { recursive: true });
type Row = Record<string, unknown>;
const rows: Row[] = [], errors: string[] = [];
for (const [vw, vh, touch] of SIZES) for (let attempt = 0; attempt < 2; attempt++) {
  const before = errors.length;
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: DPR, hasTouch: touch, isMobile: false });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${vw}x${vh}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`${vw}x${vh}: ${m.text()}`); });
  const pre = `test-results/pixel-${vw}x${vh}${DPR === 2 ? '' : `@${DPR}x`}-`;
  try {
    await page.goto(`http://127.0.0.1:${port}/?hold=1&seed=${SEED}`);
    await page.waitForFunction(() => (window as any).__pixel?.ready === true, null, { timeout: 60000 });
    const ev = <T,>(s: string) => page.evaluate(s) as Promise<T>;
    const shot = async (name: string) => { await page.waitForTimeout(120); await page.screenshot({ path: `${pre}${name}.png` }); };
    await ev('__pixel.draw()'); await shot('1-시작');
    await ev('__pixel.run(420)'); await shot('2-싸우는-중');
    // 단추를 실제로 눌러 본다(터치 크기에선 손가락으로): 공격형 단추 한가운데
    const b = await ev<{ x: number; y: number; w: number; h: number; W: number; k: number; dpr: number; cw: number }>('(() => { const L = __pixel.layout(), b = L.btns[0], f = __pixel.fill(); return { ...b, W: f.W, k: f.k, dpr: f.dpr, cw: f.cw }; })()');
    const sc = b.cw / b.W, px = (b.x + b.w / 2) * sc, py = (b.y + b.h / 2) * sc;
    if (touch) await page.touchscreen.tap(px, py); else await page.mouse.click(px, py);
    await ev('__pixel.run(1)'); const afterTap = await ev<number>('__pixel.battle.world.arenaTactic[0]');
    await ev('__pixel.run(40)'); await shot('3-방침-누른-뒤');
    await ev('__pixel.run(700)'); await shot('3b-싸우는-중-둘째');
    for (let i = 0; i < 20 && !(await ev<boolean>('__pixel.battle.over')); i++) await ev('__pixel.run(600)');
    await shot('4-끝');
    // 안쪽 해상도 그대로(1점 = 1픽셀) 한 장 — 확대해서 외곽선 · 반 픽셀을 본다
    const raw = await ev<string>('document.getElementById("screen").toDataURL("image/png")');
    writeFileSync(`${pre}5-안쪽-1배.png`, Buffer.from(raw.split(',')[1], 'base64'));
    const f = await ev<{ cw: number; ch: number; vw: number; vh: number; W: number; H: number; k: number; dpr: number }>('__pixel.fill()');
    const L = await ev<{ btns: { h: number; w: number }[] }>('__pixel.layout()');
    const res = await ev<unknown>('__pixel.battle.world.result');
    rows.push({ size: `${vw}x${vh}`, dpr: DPR, inner: `${f.W}x${f.H}`, k: f.k, knightPct: Math.round((17 / f.H) * 1000) / 10, fillW: Math.round((f.cw / f.vw) * 1000) / 10, fillH: Math.round((f.ch / f.vh) * 1000) / 10,
      btnCss: `${Math.round((L.btns[0].w * f.k / f.dpr) * 10) / 10}x${Math.round((L.btns[0].h * f.k / f.dpr) * 10) / 10}` , tapGave: afterTap === 0 ? '공격형 들어감' : `안 들어감(${afterTap})`, result: res });
    console.log(JSON.stringify(rows[rows.length - 1]));
  } catch (e) { errors.push(`${vw}x${vh}: ${String(e)}`); }
  await ctx.close();
  // 헤드리스 크롬이 가끔 첫 불러오기에서 멈춘다(크기마다 무작위) — 한 번만 다시 해 보고, 되면 그 오류는 지운다
  if (errors.length === before) break;
  if (attempt === 0) { console.log(`다시 시도: ${errors.slice(before).join(' / ')}`); errors.length = before; }
}
// 확인 화면(?sheet — 기사 셋: 기준 그림 · 점 그림 · 게임 크기) 한 장(개발 서버라 기준 그림이 보인다)
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: DPR });
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push(`sheet: ${e.message}`));
  await page.goto(`http://127.0.0.1:${port}/?sheet`);
  await page.waitForFunction(() => (window as any).__pixel?.sheet === true, null, { timeout: 60000 });
  await page.waitForFunction(() => [...document.images].every(i => i.complete), null, { timeout: 20000 });
  await page.screenshot({ path: `test-results/pixel-sheet${DPR === 2 ? '' : `@${DPR}x`}.png`, fullPage: true });
  await ctx.close();
} catch (e) { errors.push(`sheet: ${String(e)}`); }
writeFileSync(`test-results/pixel-shots${DPR === 2 ? '' : `@${DPR}x`}.json`, JSON.stringify({ rows, errors }, null, 1));
if (errors.length) console.log('오류:', errors);
await browser.close(); await server.close();
process.exit(errors.length ? 1 : 0);

// AI 대시 이펙트 캡처(2026-11-30 · 셋째 = 몸에 붙는 가속선 + 약한 바닥 차기 ?dashfx=1) — `node tools/dashFxShot.ts [--seed=1] [--board=W] [--fx=1] [--sizes=1280x720,890x350] [--out=test-results]`:
//   이펙트 · 크기마다 판을 두 번 연다. 첫 번째 = 판 끝까지 돌며 대시가 «끝난» 순간마다 민첩 · 그린 길이(칸) · 화면 길이(px — 출발 · 도착을 카메라로 비춘 거리) ·
//   붐빔(끝난 순간 그 기사 둘레 2.5 안의 살아 있는 다른 기사 수)을 센다 → 두 번째 = 같은 시드로 다시 열어 ① 첫 대시 ② 가장 붐빈 대시(같으면 뒤의 것)가
//   한가운데(시작 뒤 3프레임 — 가속선이 몸에 붙어 있는 때 · 제제 3-38)에 판을 세우고 원래 크기 한 장 + 그 기사 둘레를 자른 한 장. 끝에 민첩마다 칸 · px 평균. 눈으로 보는 용도(자동 판정 없음).
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const opt = (k: string, d: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const seed = opt('seed', '1'), board = opt('board', 'W'), fxs = opt('fx', '1').split(','), out = opt('out', 'test-results');
const sizes = opt('sizes', '1280x720,890x350').split(',').map(s => s.split('x').map(Number) as [number, number]);
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5193, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(), port = typeof addr === 'object' && addr ? addr.port : 5193, base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
mkdirSync(out, { recursive: true });
const errors: string[] = [];
type Done = { nimble: number; len: number; px: number; cx: number; cy: number; crowd: number };

async function open(fx: string, vw: number, vh: number) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1, hasTouch: vh < 500 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${base}?home=start&mental=${board}&seed=${seed}&dashfx=${fx}`);
  await page.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 30000 });
  const click = async (t: string) => { await page.evaluate((t: string) => { const e = [...document.querySelectorAll('*')].find(x => x.children.length === 0 && x.textContent?.trim() === t) as HTMLElement | undefined; e?.click(); }, t); await page.waitForTimeout(500); };
  await click('기사대전'); await click('전투 시작');
  return { page, ctx };
}
// 대시가 끝날 때마다(dashLens 가 늘면) 기록 — stopAt 번째에서 frames 프레임 뒤 세움. 화면 자리 = 카메라로 비춘 px(유니티 z → three −z).
const watch = (stopAt: number, frames: number) => `new Promise(res => { const app = window.__epos.app, cam = app.kit.stage.camera, V = cam.position.constructor, done = []; let seen = app.pilot.dashLens.length, starts = app.pilot.seen.aiDashes, left = -1; const t0 = performance.now();
  const scr = (x, z) => { const v = new V(x, 0, -z).project(cam); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
  const f = () => { const w = app.session.world, L = app.pilot.dashLens;
    while (seen < L.length) { const d = L[seen++], a = scr(d.sx, d.sz), b = scr(d.ex, d.ez); let c = 0; for (const o of w.units) if (o.id !== d.id && o.disp >= 0 && o.state !== 'dead' && (o.x - d.ex) ** 2 + (o.z - d.ez) ** 2 < 6.25) c++;
      done.push({ nimble: d.nimble, len: d.len, px: Math.hypot(b[0] - a[0], b[1] - a[1]), cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2, crowd: c }); }
    const st = app.pilot.seen.aiDashes; if (${stopAt} > 0 && left < 0 && st > starts && st >= ${stopAt}) left = ${frames};
    if (left === 0) { app.session.paused = true; app.pilot.freeze = true; res({ done, stopped: true }); return; } if (left > 0) left--;
    if (app.phase !== 'battle' || performance.now() - t0 > 120000) { res({ done, stopped: false }); return; } requestAnimationFrame(f); }; f(); })`;

const sum: string[] = [];
for (const [vw, vh] of sizes) for (const fx of fxs) {
  const tag = `${fx}-${board}-${seed}-${vw}x${vh}`;
  const o1 = await open(fx, vw, vh);
  const r1 = await o1.page.evaluate(watch(-1, 0)) as { done: Done[] };
  await o1.ctx.close();
  if (!r1.done.length) { console.log(`${tag}: 대시 없음`); continue; }
  const crowd = r1.done.map(d => d.crowd), busy = crowd.lastIndexOf(Math.max(...crowd)) + 1;
  console.log(`${tag}: 대시 ${r1.done.length}번 · ${r1.done.map(d => `민첩 ${d.nimble} ${d.len.toFixed(2)}칸 ${d.px.toFixed(0)}px 붐빔 ${d.crowd}`).join(' / ')} → 가장 붐빈 = ${busy}번째`);
  const by: Record<number, Done[]> = {}; for (const d of r1.done) (by[d.nimble] ??= []).push(d);
  for (const [n, a] of Object.entries(by)) sum.push(`${tag} · 민첩 ${n}: ${(a.reduce((x, d) => x + d.len, 0) / a.length).toFixed(2)}칸 · ${(a.reduce((x, d) => x + d.px, 0) / a.length).toFixed(0)}px (${a.length}번)`);
  for (const [name, at] of [['first', 1], ['busy', busy]] as const) {
    if (name === 'busy' && busy === 1) continue;
    const o = await open(fx, vw, vh);
    const r = await o.page.evaluate(watch(at, 3)) as { done: Done[]; stopped: boolean };
    if (r.stopped) {
      await o.page.waitForTimeout(150); const d = await o.page.evaluate(`(() => { const app = window.__epos.app, cam = app.kit.stage.camera, V = cam.position.constructor, w = app.session.world, u = w.units.find(u => u.evd >= 0) ?? w.units[0], v = new V(u.x, 0.6, -u.z).project(cam); return { cx: (v.x + 1) / 2 * innerWidth, cy: (1 - v.y) / 2 * innerHeight }; })()`) as { cx: number; cy: number };
      let path = `${out}/dashfx-${tag}-${name}.png`; await o.page.screenshot({ path }); console.log(`찍음: ${path}`);
      const cw = Math.min(vw, 300), ch = Math.min(vh, 220), x = Math.max(0, Math.min(vw - cw, d.cx - cw / 2)), y = Math.max(0, Math.min(vh - ch, d.cy - ch / 2));
      path = `${out}/dashfx-${tag}-${name}-crop.png`; await o.page.screenshot({ path, clip: { x, y, width: cw, height: ch } }); console.log(`찍음: ${path}`);
    } else console.log(`${tag} ${name}: 세우지 못함`);
    await o.ctx.close();
  }
}
await browser.close(); await server.close();
for (const s of sum) console.log(s);
console.log(errors.length ? `콘솔 오류 ${errors.length}: ${errors.slice(0, 3).join(' | ')}` : '콘솔 오류 0');

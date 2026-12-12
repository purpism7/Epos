// 궁극기 예시 캡처([통] 2026-11-29) — `node tools/ultShots.ts` → shots/ult-demo-1129/  (890×410 · 640×260 · 안전 여백 44px 흉내)
//   기사 셋의 카드 정보 창을 열고 예시를 두 순간에 세워 찍는다: 1 시작(예고) · 2 닿는 순간. 던전(몬스터 상대)도 한 장. 창 안에 들어오는지 · «닫고 이어 싸우기»가 가려지지 않는지 함께 잰다(seen.json).
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = 'shots/ult-demo-1129';
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5198 + 3, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(), port = typeof addr === 'object' && addr ? addr.port : 5201, base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const errors: string[] = [], seen: Record<string, unknown> = {};
const MEASURE = `(() => {
  const r = s => document.querySelector(s)?.getBoundingClientRect(), card = r('.ar-info-card'), demo = r('.ar-info-demo'), close = r('.ar-info-close'), c = document.querySelector('.ar-info-card');
  const top = close && document.elementFromPoint(close.left + close.width / 2, close.top + close.height / 2)?.closest('.ar-info-close');
  const cut = [...document.querySelectorAll('.ar-info-card p, .ar-info-state, .ar-info-demo')].filter(e => e.scrollWidth > e.clientWidth + 1).length;
  return { inside: !!card && card.top >= 0 && card.bottom <= innerHeight + .5 && card.right <= innerWidth + .5, scroll: c.scrollHeight > c.clientHeight + 1, demo: demo ? [Math.round(demo.width), Math.round(demo.height)] : null, closeOk: !!top && close.bottom <= card.bottom + .5 && close.height >= 44, cut, t: document.querySelector('.ar-udemo')?.dataset.t };
})()`;
try {
  for (const [vw, vh] of [[890, 410], [640, 260], ...(process.argv.includes("--mid") ? [[794, 312]] : [])]) {
    const key = `${vw}x${vh}`, ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`${key} ${e.message}`)); page.on('console', m => { if (m.type() === 'error') errors.push(`${key} ${m.text()}`); });
    const run = (fn: string) => page.evaluate(`(async () => { const app = window.__epos.app; ${fn} })()`);
    for (const kind of ['duel', 'dungeon']) {
      await page.goto(`${base}?test=shot&home=town&spec=1&seed=7`);
      await page.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 30000 });
      await page.addStyleTag({ content: ':root { --pad-l: 44px; --pad-r: 44px; }' });
      await run(kind === 'duel' ? `app.townAct('auto',''); app.sortie('duel'); app.go('start');` : `app.townAct('auto',''); app.sortie('dungeon'); app.go('node', 0); app.go('start');`);
      await page.waitForTimeout(1500);
      for (const i of kind === 'duel' ? [0, 1, 2] : [1]) {
        await page.tap(`.ar-kcard >> nth=${i}`); await page.waitForTimeout(200);
        const info = await page.evaluate(`(() => { const d = window.__epos.app.hud.demo; return { name: document.querySelector('.ar-info-head b').textContent, ult: document.querySelector('.ar-info-uhead b').textContent, has: !!d }; })()`) as { name: string; ult: string; has: boolean };
        // 시작 = 0.45초(예고) · 닿는 순간 = 첫 타격 직후(화면이 알려 주는 장면에서 읽는다)
        const times = await page.evaluate(`(async () => { const { knightInfo } = await import('/src/game/arenaInfo.ts'); const app = window.__epos.app, w = app.session.world, u = w.units[app.cardIds[${i}]], d = knightInfo(w, u, app.text).ult.demo; return { go: d.goSec, hit: d.hitSec, len: d.lenSec, hits: d.units.filter(x => x.hit).length }; })()`) as { go: number; hit: number; len: number; hits: number };
        for (const [n, label, t] of [[1, '시작', 0.45], [2, '닿는순간', times.hit + 0.12]] as const) {
          await run(`app.hud.demo.seek(${t});`); await page.waitForTimeout(120);
          const name = `${key}-${kind}-${info.name}-${n}-${label}`; await page.screenshot({ path: `${out}/${name}.png` });
          seen[name] = { ...info, ...times, ...(await page.evaluate(MEASURE) as object) }; console.log(name, JSON.stringify(seen[name]));
        }
        // 되풀이가 실제로 움직이고, 그동안 싸움은 멈춰 있나
        await run(`app.hud.demo.seek(null);`);
        const a = await page.evaluate(`[window.__epos.app.session.world.tick, document.querySelector('.ar-udemo').dataset.t]`) as [number, string]; await page.waitForTimeout(500);
        const b = await page.evaluate(`[window.__epos.app.session.world.tick, document.querySelector('.ar-udemo').dataset.t]`) as [number, string];
        seen[`${key} ${kind} ${i} loop`] = { battleStopped: a[0] === b[0], demoMoves: a[1] !== b[1] }; console.log(JSON.stringify(seen[`${key} ${kind} ${i} loop`]));
        await page.tap('.ar-info-close'); await page.waitForTimeout(200);
      }
    }
    await ctx.close();
  }
} catch (e) { errors.push(String(e)); }
writeFileSync(`${out}/seen.json`, JSON.stringify(seen, null, 1));
if (errors.length) console.log('errors:\n' + errors.join('\n'));
await browser.close(); await server.close();
process.exit(errors.length ? 1 : 0);

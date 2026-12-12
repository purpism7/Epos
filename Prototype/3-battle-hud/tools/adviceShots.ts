// 리더의 조언 캡처([통] 2026-11-28) — `node tools/adviceShots.ts [--q=advskill=30]` → shots/battle-hud-1128/advice/
//   890×410 · 640×260(안전 여백 44px 흉내): ① 제안 단추가 붙은 때 ② 누른 직후 ③ 안 눌러 사라진 뒤 ④ 가장 붐비는 순간의 제안(알림·방침 표시가 함께 뜬 때).
//   제안이 나오는 판을 시드를 바꿔 가며 찾는다. 화면마다 겹침 · 화면 밖 · 말 잘림을 같이 적고, 계산에 든 시간(화면 수 · 합 · 가장 긴 화면)도 적는다(seen.json).
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const opt = (k: string, d: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = opt('out', 'shots/battle-hud-1128/advice'), q = opt('q', ''), only = opt('only', '');
const SIZES: [number, number][] = ([[890, 410], [640, 260]] as [number, number][]).filter(([w, h]) => !only || only === `${w}x${h}`);
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5196, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(), port = typeof addr === 'object' && addr ? addr.port : 5196, base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const errors: string[] = [], seen: Record<string, unknown> = {};
/** 지금 보이는 해설 줄·단추·말풍선·알림과 그 겹침 */
const SEEN = `(() => {
  const vis = e => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }), box = e => e.getBoundingClientRect();
  const items = ['.ar-comment', '.ar-advise', '.ar-advise-x', '.bubble', '.ar-call', '.ar-kcard', '.ar-top', '.ar-tac.cur', '.ar-menubtn'].flatMap(s => [...document.querySelectorAll(s)].filter(vis).map(e => [s, box(e), e.textContent.trim()]));
  const hit = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) { const [a, r] = items[i], [b, s] = items[j]; if (a === '.ar-comment' && b.startsWith('.ar-advise')) continue; if (r.left < s.right - 1 && r.right > s.left + 1 && r.top < s.bottom - 1 && r.bottom > s.top + 1) hit.push(a + ' x ' + b); }
  const outside = items.filter(([, r]) => r.left < 0 || r.top < 0 || r.right > innerWidth + .5 || r.bottom > innerHeight + .5).map(x => x[0]);
  const why = document.querySelector('.ar-advwhy'), x = document.querySelector('.ar-advise-x');
  const said = document.querySelector('.ar-said'), btn = document.querySelector('.ar-advise');
  return { words: items.filter(x => x[2]).map(x => x[0] + ' ' + x[2]), overlap: hit, outside, cut: said ? said.scrollWidth > said.clientWidth + 1 : false, button: btn && vis(btn) ? [Math.round(box(btn).width), Math.round(box(btn).height)] : null, close: x && vis(x) ? [Math.round(box(x).width), Math.round(box(x).height), Math.round(box(x).left - box(btn).right)] : null, whyCut: !!why && vis(why) && (why.scrollHeight > why.clientHeight + 1 || why.scrollWidth > why.clientWidth + 1) };
})()`;
/** 제안이 뜰 때까지(판이 끝나면 false) */
const WAIT = `new Promise(res => { const app = window.__epos.app; const loop = () => { if (app.phase !== 'battle') return res(false); if (document.querySelector('.ar-comment.asking')) return res(true); requestAnimationFrame(loop); }; requestAnimationFrame(loop); })`;
try {
  for (const [vw, vh] of SIZES) {
    const key = `${vw}x${vh}`, ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`${key} ${e.message}`)); page.on('console', m => { if (m.type() === 'error') errors.push(`${key} ${m.text()}`); });
    const shot = async (name: string) => { await page.screenshot({ path: `${out}/${key}-${name}.png` }); (seen as any)[`${key} ${name}`] = await page.evaluate(SEEN); console.log(`${key}-${name}`, JSON.stringify((seen as any)[`${key} ${name}`])); };
    const run = (fn: string) => page.evaluate(`(async () => { const app = window.__epos.app; ${fn} })()`);
    /** seed 의 판을 열어 제안이 뜰 때까지 → true */
    const offer = async (seed: number, node: boolean) => {
      await page.goto(`${base}?test=shot&home=town&spec=1&seed=${seed}${q ? '&' + q : ''}`);
      await page.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 30000 });
      await page.addStyleTag({ content: ':root { --pad-l: 44px; --pad-r: 44px; }' });
      await run(node ? `app.townAct('auto',''); app.town = { ...app.town, runs: ${seed} }; app.sortie('dungeon'); app.go('node', 0); app.go('start');` : `app.townAct('auto',''); app.sortie('duel'); app.go('start');`);
      const ok = await page.evaluate(WAIT) as boolean;
      const cost = await page.evaluate(`(() => { const c = window.__epos.app.coachCost; return { frames: c.frames, totalMs: Math.round(c.totalMs), maxMs: +c.maxMs.toFixed(1) }; })()`);
      console.log(key, node ? 'dungeon' : 'duel', seed, ok, JSON.stringify(cost));
      (seen as any)[`${key} cost ${node ? 'dungeon' : 'duel'} ${seed}`] = { offered: ok, ...(cost as object) };
      return ok;
    };
    let n = 0;
    for (let i = 1; i <= 30 && n < 4; i++) for (const node of [true, false]) {
      if (n >= 4) break;
      if (!await offer(i, node)) continue;
      n++;
      await run(`app.session.hitStop(60);`); await page.waitForTimeout(350);
      if (n === 1) {
        await shot('1-제안');
        await page.tap('.ar-advise'); await run(`app.session.hitStopLeft = 0;`); await page.waitForTimeout(600); await run(`app.session.hitStop(60);`); await page.waitForTimeout(250); await shot('2-누른직후');
        (seen as any)[`${key} after`] = { tactic: await page.evaluate(`document.querySelector('.ar-tac.cur')?.dataset.tactic`), seed: i, dungeon: node };
      } else if (n === 2) {
        await shot('4-붐비는순간-a');
        await shot('5-X가-붙은-제안'); await page.tap('.ar-advise-x'); await page.waitForTimeout(250); await shot('6-X로-닫은-직후');
        (seen as any)[`${key} closed`] = { tactic: await page.evaluate(`document.querySelector('.ar-tac.cur')?.dataset.tactic`) };
        await offer(i, node); await run(`app.session.hitStop(60);`); await page.waitForTimeout(350);
        await run(`app.session.hitStopLeft = 0;`); await page.waitForFunction(`!document.querySelector('.ar-comment.asking')`, null, { timeout: 30000, polling: 'raf' }); await run(`app.session.hitStop(60);`); await page.waitForTimeout(250); await shot('3-안누르고-사라진뒤');
      } else {
        // 붐비는 순간: 제안이 떠 있는 동안 틱을 흘려 알림 낱말이 함께 뜨는 때를 기다린다(없으면 사라지기 전 마지막)
        await run(`app.session.hitStopLeft = 0;`);
        await page.evaluate(`new Promise(res => { const app = window.__epos.app, t0 = app.session.world.tick; const loop = () => { if (app.phase !== 'battle' || document.querySelector('.ar-call.on') || app.session.world.tick - t0 > 220 || !document.querySelector('.ar-comment.asking')) return res(true); requestAnimationFrame(loop); }; requestAnimationFrame(loop); })`);
        await run(`app.session.hitStop(60);`); await page.waitForTimeout(250); await shot(`4-붐비는순간-${n === 3 ? 'b' : 'c'}`);
      }
    }
    await ctx.close();
  }
} catch (e) { errors.push(String(e)); }
writeFileSync(`${out}/seen.json`, JSON.stringify(seen, null, 1));
if (errors.length) console.log('errors:\n' + errors.join('\n'));
await browser.close(); await server.close();
process.exit(errors.length ? 1 : 0);

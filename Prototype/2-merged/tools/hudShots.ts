// 싸움 화면 캡처([통] 덜어내기 2026-11-26) — `node tools/hudShots.ts --out=shots/battle-hud-1126/new [--q=hud=old] [--only=890x350] [--seed=7]`
//   네 크기 × 네 장면: ① 시작 직후 ② 가장 붐비는 순간(연계 · 궁극기 · 말풍선이 겹치려는 때 — 그 틱에서 틱 공급만 멈추고 찍음) ③ 방침을 펼친 때 ④ 결과 창이 뜬 직후.
//   장면마다 «지금 화면에 보이는 것»(글 · 칸 이름)을 같이 적는다(<out>/seen.json). 눈으로 보는 용도 — 판정은 사람이 한다.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const opt = (k: string, d: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = opt('out', 'test-results/hud'), seed = opt('seed', '7'), q = opt('q', ''), only = opt('only', ''), mode = opt('mode', 'duel');
const SET = opt('set', '');   // --set=1128: 2026-11-28 여섯 장면(890×350 · 640×260)
const SIZES: [number, number][] = ((SET === '1128b' ? [[890, 410], [640, 260]] : SET === '1128' ? [[890, 350], [640, 260]] : [[890, 350], [640, 260], [844, 390], [915, 412]]) as [number, number][]).filter(([w, h]) => !only || only === `${w}x${h}`);
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5195, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(), port = typeof addr === 'object' && addr ? addr.port : 5195, base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const errors: string[] = [], seen: Record<string, unknown> = {};

/** 지금 #ui 에 보이는 것: 맨 위 칸 이름별 글. */
const SEEN = `(() => {
  const shown = e => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const texts = [], tw = document.createTreeWalker(document.getElementById('ui'), NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) { const t = n.textContent.trim(), e = n.parentElement; if (!t || !shown(e)) continue; const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue; texts.push((e.closest('[class]')?.className || '?') + ' : ' + t); }
  const hangul = texts.reduce((s, x) => s + (x.split(' : ')[1].match(/[가-힣]/g) || []).length, 0);
  return { hangul, texts };
})()`;
/** 붐비는 순간 잡기: 연계가 터지면(없으면 두 번째 궁극기) 조금 뒤에 틱 공급을 멈춘다 — 말풍선·알림이 아직 떠 있는 때. */
const ARM = `(() => {
  const app = window.__epos.app; window.__busy = null; let ults = 0, at = -1, why = '';
  const loop = () => {
    if (app.phase !== 'battle') { window.__busy = { why: '판이 먼저 끝남' }; return; }
    const s = app.session;
    for (const e of s.events) { if (e.type === 'combo' && at < 0) { at = s.world.tick + 14; why = '연계'; } if (e.type === 'enemyUlt') ults++; }
    if (at >= 0 && s.world.tick >= at) { s.hitStop(60); window.__busy = { why, tick: s.world.tick }; return; }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
})()`;

try {
  for (const [vw, vh] of SIZES) {
    const key = `${vw}x${vh}`;
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`${key} ${e.message}`)); page.on('console', m => { if (m.type() === 'error') errors.push(`${key} ${m.text()}`); });
    const shot = async (name: string) => { await page.screenshot({ path: `${out}/${key}-${name}.png` }); (seen as any)[`${key} ${name}`] = await page.evaluate(SEEN); console.log(`찍음 ${out}/${key}-${name}.png`); };
    const run = (fn: string) => page.evaluate(`(async () => { const app = window.__epos.app; ${fn} })()`);
    await page.goto(`${base}?test=shot&home=town&spec=1&seed=${seed}${q ? '&' + q : ''}`);
    await page.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 30000 });
    const enter = mode === 'duel' ? `app.townAct('auto',''); app.sortie('duel'); app.go('start');` : `app.townAct('auto',''); app.sortie('dungeon'); app.go('node', 0); app.go('start');`;
    if (SET === '1128b') {   // 핸드폰에서 짚인 것(2026-11-28): ⑦ 카드를 고른 때(안전 여백 44px 흉내) ⑧ 던전 지도 ⑨ 출격 창
      await page.addStyleTag({ content: ':root { --pad-l: 44px; --pad-r: 44px; }' });
      await run(`app.townAct('sortie','');`); await page.waitForTimeout(500); await shot('9-출격창');
      await run(`app.townAct('auto',''); app.sortie('dungeon');`); await page.waitForTimeout(500); await shot('8-던전지도');
      (seen as any)[`${key} map`] = await page.evaluate(`(() => { const f = document.querySelector('.ar-fl-parch').getBoundingClientRect(); return [...document.querySelectorAll('.ar-fl-node')].filter(n => { const h = n.querySelector('.ar-fl-hex').getBoundingClientRect(), b = n.querySelector('b').getBoundingClientRect(); return h.top - 5 < f.top || b.bottom > f.bottom; }).length; })()`);
      await run(`app.go('node', 0); app.go('start');`); await page.waitForTimeout(2500);
      for (const i of [0, 2]) {
        await run(`document.querySelectorAll('.ar-kcard')[${i}].click(); document.querySelector('.ar-info-close').click(); app.session.hitStop(60);`); await page.waitForTimeout(350); await shot(`7-카드고름-${i + 1}`);
        (seen as any)[`${key} spot${i}`] = await page.evaluate(`(() => { const app = window.__epos.app, w = app.session.world, u = w.units[app.cardIds[${i}]], p = { x: app.kit.stage.project(u.x, u.z, 0).x, y: app.kit.stage.project(u.x, u.z, w.rules.unitTypes[u.type].size[1] + 0.5).y }, r = document.querySelector('.ar-spot').getBoundingClientRect(), c = app.kit.stage.renderer.domElement.getBoundingClientRect(); return { 어긋남x: Math.round(r.left + r.width / 2 - c.left - p.x), 어긋남y: Math.round(r.bottom - c.top - (p.y - 9)) }; })()`);
        await run(`app.session.hitStopLeft = 0;`);
      }
      await run(`app.setSpeed(2);`); await page.waitForTimeout(3500);
      await run(`app.session.hitStop(60);`); await page.waitForTimeout(200); await shot('5-붙어선때');
      (seen as any)[`${key} 가운데`] = await page.evaluate(`(() => { const app = window.__epos.app, w = app.session.world, a = w.units.filter(u => u.disp >= 0 && u.state !== 'dead').map(u => app.kit.stage.project(u.x, u.z, 0).x); return { 기사들가운데: Math.round((Math.min(...a) + Math.max(...a)) / 2), 화면가운데: Math.round(app.kit.stage.width / 2) }; })()`);
      await ctx.close(); continue;
    }
    await run(enter);
    if (SET === '1128') {
      /** 조건이 맞는 프레임에서 틱 공급만 멈추고 찍는다 */
      const grab = async (cond: string, name: string, delay = 120) => {
        const ok = await page.evaluate(`new Promise(res => { const app = window.__epos.app; app.session.hitStopLeft = 0; const t0 = performance.now(); const loop = () => { if (app.phase !== 'battle' || performance.now() - t0 > 60000) return res(false); if (${cond}) { setTimeout(() => { app.session.hitStop(60); res(true); }, ${delay}); return; } requestAnimationFrame(loop); }; requestAnimationFrame(loop); })`);
        if (ok) { await page.waitForTimeout(350); await shot(name); } else console.log(`${key} ${name}: 그 순간이 없었음`);
        await run(`app.session.hitStopLeft = 0;`);
      };
      const SAID = `(document.querySelector('.ar-comment:not(.empty) .ar-said')?.textContent ?? '')`;
      await page.waitForTimeout(500); await shot('1-시작');
      await grab(`/돌격|내려친다|화살비|노려/.test(${SAID})`, '5a-리더-무슨일');
      await grab(`/대비해|조심해|곁을 지켜|도와줘/.test(${SAID})`, '5b-리더-대비');
      await page.evaluate(ARM); await page.waitForFunction(() => (window as any).__busy, null, { timeout: 90000 }); await page.waitForTimeout(450); await shot('2-붐비는순간');
      await run(`app.session.hitStopLeft = 0; document.querySelector('.ar-tac.cur').click();`); await page.waitForTimeout(350); await shot('3-방침펼침');
      await run(`document.querySelector('.ar-tac[data-tactic="attack"]').click();`); await grab(`!!document.querySelector('.ar-omark.on')`, '3b-공격형-직후', 500);
      await grab(`!!document.querySelector('.ar-kcard[data-kind="ready"], .ar-kcard[data-kind="hold"]')`, '4a-궁극기-찬-카드', 0);
      for (const i of [0, 1, 2]) { await run(`document.querySelectorAll('.ar-kcard')[${i}].click();`); await page.waitForTimeout(300); await shot(`4-정보창-${i + 1}`); await run(`document.querySelector('.ar-info-close').click();`); }
      await run(`app.setSpeed(2);`); await grab(`Math.min(app.hudFrame().hp[0], app.hudFrame().hp[1]) <= 0.55`, '6-체력-반');
      await run(`app.session.paused = true; app.setSpeed; document.querySelector('.ar-tac.cur').click(); `); await run(`app.session.paused = false; document.querySelector('.ar-tac[data-tactic="defend"]')?.click(); app.setSpeed(1);`); await grab(`!!document.querySelector('.ar-omark.on')`, '3c-방어형-직후', 600);
      await ctx.close(); continue;
    }
    if (process.argv.includes('--log')) {
      const r = await page.evaluate(`new Promise(res => { const app = window.__epos.app, lines = [], bubbles = []; let line = '', bub = '', both = 0, hidden = 0, frames = 0, lineAt = -999;
        const vis = e => !!e && e.checkVisibility({ checkVisibilityCSS: true });
        const loop = () => { if (app.phase !== 'battle') return res({ lines, bubbles, both, hidden, frames });
          const t = app.session.world.tick, c = document.querySelector('.ar-comment'), l = vis(c) ? c.textContent : '', b = [...document.querySelectorAll('.bubble')].filter(vis).map(e => e.textContent).join('|');
          const nl = l !== line && !!l, nb = b !== bub && !!b;
          if (l !== line) { lines.push((t / 60).toFixed(1) + 's ' + (l || '(비움)')); if (l) lineAt = t; }
          if (nb) bubbles.push((t / 60).toFixed(1) + 's ' + b);
          if ((nl && b) || (nb && t - lineAt < 30)) both++;
          line = l; bub = b; frames++;
          const top = document.querySelector('.ar-top').getBoundingClientRect();
          const under = [...document.querySelectorAll('.head-bar')].filter(vis).map(e => e.getBoundingClientRect()).filter(r => r.left < top.right && r.right > top.left && r.top < top.bottom && r.bottom > top.top);
          if (under.length) { hidden++; if (hidden < 8) bubbles.push('(가림) ' + (t / 60).toFixed(2) + 's y=' + Math.round(under[0].top) + ' x=' + Math.round(under[0].left)); }
          requestAnimationFrame(loop); };
        requestAnimationFrame(loop); })`);
      (seen as any)[`${key} log`] = r; console.log(key, JSON.stringify(r, null, 1)); await ctx.close(); continue;
    }
    await page.waitForTimeout(700); await shot('1-시작');
    await run(`app.setSpeed(2);`); await page.evaluate(ARM);
    await page.waitForFunction(() => (window as any).__busy, null, { timeout: 90000 });
    await page.waitForTimeout(450); await shot('2-붐비는순간');
    (seen as any)[`${key} busy`] = await page.evaluate(`window.__busy`);
    // ②b 말풍선이 뜨는 때(새 화면은 알림 낱말 뒤로 미룬다) · ②c 쓰러진 직후
    const until = async (cond: string, name: string) => {
      await run(`app.session.hitStopLeft = 0; app.setSpeed(1);`);
      const ok = await page.evaluate(`new Promise(res => { const app = window.__epos.app; const t0 = performance.now(); const loop = () => { if (app.phase !== 'battle' || performance.now() - t0 > 40000) return res(false); if (${cond}) { setTimeout(() => { app.session.hitStop(60); res(true); }, 150); return; } requestAnimationFrame(loop); }; requestAnimationFrame(loop); })`);
      if (ok) { await page.waitForTimeout(300); await shot(name); } else console.log(`${key} ${name}: 그 순간이 없었음`);
    };
    await until(`[...document.querySelectorAll('.bubble')].some(e => e.checkVisibility({ checkVisibilityCSS: true }))`, '2b-말풍선');
    await until(`app.session.events.some(e => e.type === 'death')`, '2c-쓰러짐');
    // ③ 방침 펼치기(새 화면에만 있음 — 옛 화면은 늘 펼쳐져 있다)
    await run(`app.session.hitStop(60); document.querySelector('.ar-tac.cur')?.click(); app.session.paused = false;`);
    await page.waitForTimeout(400); await shot('3-방침펼침');
    await run(`document.querySelector('.ar-tac.cur')?.click(); document.querySelector('.ar-menubtn')?.click();`); await page.waitForTimeout(300); await shot('3b-단추펼침');
    await run(`document.querySelector('.ar-menubtn')?.click(); document.querySelector('.ar-kcard:not(.dead)')?.click();`); await page.waitForTimeout(250); await shot('3c-카드누름');
    await run(`app.session.hitStopLeft = 0; app.setSpeed(8);`);
    const fin = await page.waitForFunction(`!!document.querySelector('.ar-call.fin.on') || window.__epos.app.phase === 'result'`, null, { timeout: 150000, polling: 'raf' }).then(() => page.evaluate(`window.__epos.app.phase === 'battle'`));
    if (fin) { await page.waitForTimeout(230); await shot('2d-결정타'); } else console.log(`${key} 결정타 장면을 못 잡음`);
    await page.waitForFunction(`window.__epos.app.phase === 'result'`, null, { timeout: 150000 });
    await page.waitForTimeout(120); await shot('4-결과직후');
    await ctx.close();
  }
} catch (e) { errors.push(String(e)); }
writeFileSync(`${out}/${process.argv.includes('--log') ? 'log' : 'seen'}.json`, JSON.stringify(seen, null, 1));
if (errors.length) console.log('오류:\n' + errors.join('\n'));
await browser.close(); await server.close();
process.exit(errors.length ? 1 : 0);

// 검수 반영 캡처([통] 2026-11-28) — `node tools/r3Shots.ts` → shots/battle-hud-1128/r3/  (890×410 · 640×260 · 안전 여백 44px 흉내)
//   1 까닭이 방침과 이어진 조언(까닭이 서로 다른 셋) · 2 방어형을 누른 뒤의 대꾸 · 3 지는 판의 마지막 말 → 결과 창 · 4 시간 끝 판정 글과 체력 줄(3 대 5) · 5 «연계» 알림 ·
//   6 방침 쉬는 시간 원 · «궁극기!» 딱지 · 7 던전 지도 · 8 출격 창. 지는 판과 시간 끝은 세계의 체력·남은 시간을 손으로 당겨 만든 장면이다(화면 확인용).
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = 'shots/battle-hud-1128/r3';
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5197, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(), port = typeof addr === 'object' && addr ? addr.port : 5197, base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const errors: string[] = [], seen: Record<string, unknown> = {};
/** 조건이 맞는 프레임에서 틱 공급만 멈춘다(판이 끝나거나 못 만나면 false) */
const until = (cond: string, delay = 0) => `new Promise(res => { const app = window.__epos.app; app.session.hitStopLeft = 0; const t0 = performance.now(); const loop = () => { if (app.phase !== 'battle' || performance.now() - t0 > 45000) return res(false); if (${cond}) { setTimeout(() => { app.session.hitStop(60); res(true); }, ${delay}); return; } requestAnimationFrame(loop); }; requestAnimationFrame(loop); })`;
try {
  for (const [vw, vh] of [[890, 410], [640, 260]]) {
    const key = `${vw}x${vh}`, ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`${key} ${e.message}`)); page.on('console', m => { if (m.type() === 'error') errors.push(`${key} ${m.text()}`); });
    const run = (fn: string) => page.evaluate(`(async () => { const app = window.__epos.app; ${fn} })()`);
    const shot = async (name: string, note: unknown = '') => { await page.waitForTimeout(320); await page.screenshot({ path: `${out}/${key}-${name}.png` }); (seen as any)[`${key} ${name}`] = note; console.log(key, name, JSON.stringify(note)); };
    const open = async (seed: number) => {
      await page.goto(`${base}?test=shot&home=town&spec=1&seed=${seed}`);
      await page.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 30000 });
      await page.addStyleTag({ content: ':root { --pad-l: 44px; --pad-r: 44px; }' });
    };
    const duel = async (seed: number) => { await open(seed); await run(`app.townAct('auto',''); app.sortie('duel'); app.go('start');`); };
    const dungeon = async (runs: number) => { await open(runs); await run(`app.townAct('auto',''); app.town = { ...app.town, runs: ${runs} }; app.sortie('dungeon'); app.go('node', 0); app.go('start');`); };
    const LINE = `(() => { const t = s => { const e = document.querySelector(s); return e && e.checkVisibility({ checkVisibilityCSS: true }) ? e.textContent : ''; }; const b = e => document.querySelector(e)?.getBoundingClientRect(); const c = b('.ar-comment'); return { why: t('.ar-advwhy'), say: t('.ar-said'), button: t('.ar-advise'), band: c ? [Math.round(c.top), Math.round(c.height)] : null }; })()`;
    // 1 · 2 조언 셋(까닭이 다른 것) — 방어형이 나오면 눌러 대꾸를 찍는다
    const whys = new Set<string>(); let pressed = false;
    for (let seed = 1; seed <= 14 && (whys.size < 3 || !pressed); seed++) for (const kind of ['duel', 'dungeon']) {
      if (whys.size >= 3 && pressed) break;
      if (kind === 'duel') await duel(seed); else await dungeon(seed);
      if (!await page.evaluate(until(`!!document.querySelector('.ar-comment.asking')`))) continue;
      await page.waitForTimeout(300);
      const l = await page.evaluate(LINE) as { why: string; button: string };
      const shape = l.why.replace(/^\S+(이|가) /, '');
      if (!whys.has(shape) && whys.size < 4) { whys.add(shape); await shot(`1-조언-${whys.size}`, { ...l, kind, seed }); }
      if (!pressed && l.button.includes('방어형')) { pressed = true; await page.tap('.ar-advise'); await page.evaluate(until(`/좋아/.test(document.querySelector('.ar-said')?.textContent ?? '')`, 100)); await shot('2-방어형-누른뒤', await page.evaluate(LINE)); }
    }
    // 3 지는 판: 우리 체력을 1로 당겨 전멸시킨다 → 마지막 말 → 결과 창
    await duel(7); await page.waitForTimeout(2500);
    await run(`for (const u of app.session.world.units) if (u.disp >= 0 && u.team === 0 && u.state !== 'dead') u.hp = 1;`);
    await page.waitForFunction(`!!window.__epos.app.session.world.result`, null, { timeout: 60000, polling: 'raf' });
    await page.waitForTimeout(500); await page.screenshot({ path: `${out}/${key}-3a-지는판-마지막말.png` }); console.log(key, '3a', JSON.stringify(await page.evaluate(LINE)), await page.evaluate(`window.__epos.app.phase`));
    await page.waitForFunction(`window.__epos.app.phase === 'result'`, null, { timeout: 20000 }); await shot('3b-지는판-결과');
    // 4 시간 끝(3 대 5): 싸우다가 남은 시간을 당긴다
    for (const n of [1, 2, 3, 4, 5]) {
      await dungeon(n); await run(`app.flow = { ...app.flow, phase: 'encounter', node: 1 }; app.go('start');`); await page.waitForTimeout(3500);
      const teams = await page.evaluate(`(() => { const w = window.__epos.app.session.world; return [0, 1].map(t => w.units.filter(u => u.disp >= 0 && u.team === t).length); })()`) as number[];
      if (teams[0] === teams[1] && n < 5) continue;
      await run(`app.session.hitStop(60);`); await shot('4a-체력줄', { teams });
      await run(`const w = app.session.world; w.ticks.battle = w.tick + 2; app.session.hitStopLeft = 0;`);
      await page.waitForFunction(`window.__epos.app.phase === 'result'`, null, { timeout: 20000 });
      await shot('4b-시간끝-결과', await page.evaluate(`document.querySelector('.ar-res-sub')?.textContent + ' / ' + document.querySelector('.ar-res-title')?.textContent`)); break;
    }
    // 5 · 6 «연계» 알림 · 쉬는 시간 원 · 궁극기 딱지
    for (let seed = 7; seed < 20; seed++) {
      await duel(seed); await page.waitForTimeout(700);
      await run(`document.querySelector('.ar-tac.cur').click(); document.querySelector('.ar-tac[data-tactic="attack"]').click();`);
      await page.waitForTimeout(500); await run(`app.session.hitStop(60);`); await shot('6-쉬는시간-원');
      if (await page.evaluate(until(`!!document.querySelector('.ar-call.on') && /연계/.test(document.querySelector('.ar-call').textContent)`, 220))) { await shot('5-연계-알림'); break; }
    }
    await duel(7); await page.evaluate(until(`document.querySelectorAll('.ar-kcard[data-kind="ready"], .ar-kcard[data-kind="hold"]').length >= 1`)); await shot('6b-궁극기-딱지');
    // 7 · 8 던전 지도 · 출격 창
    await open(3); await run(`app.townAct('sortie','');`); await shot('8-출격창', await page.evaluate(`Math.round(document.querySelector('.tw-close')?.getBoundingClientRect().height ?? 0)`));
    await run(`app.townAct('auto',''); app.sortie('dungeon');`); await shot('7-던전지도');
    await ctx.close();
  }
} catch (e) { errors.push(String(e)); }
writeFileSync(`${out}/seen.json`, JSON.stringify(seen, null, 1));
if (errors.length) console.log('errors:\n' + errors.join('\n'));
await browser.close(); await server.close();
process.exit(errors.length ? 1 : 0);

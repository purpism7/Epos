// 이름표에서 능력치 글 떼기 캡처(2026-12-07 · 🔵 제제 «능력치 글만 떼요») — `node tools/nameNoteShot.ts --board=PR --seed=3 [--size=844x390] [--out=test-results] [--tag=after]`:
//   ① 싸움 전 화면(«전투 시작»을 누르기 직전 — 적 칸에 능력치 글) ② 싸움 중 «가장 붐비는 순간»(기사 둘이 2.5 안에 붙은 쌍이 가장 많은 틱 — 첫 판에서 셈) ③ 같은 순간에 능력치 글이 있는 적 기사를 골라 연 행동 판.
//   ①은 인카운트(상대 보기)와 편성 창 두 장. ③ 행동 판은 낮은 가로 화면(높이 ≤ 500)에선 원래 숨김(style.css)이라 넓은 크기로 한 번 더 찍는다.
//   판을 두 번 연다(셈 한 번 · 찍기 한 번). 머리 위 이름은 볼 판 기본(켬) 그대로. 눈으로 보는 용도(자동 판정 없음) — 끝에 머리 위 이름표 글과 능력치 글이 겹치는지(.ah-name 안에 능력치 낱말) 센 값을 찍는다.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const opt = (k: string, d: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const board = opt('board', 'PR'), seed = opt('seed', '3'), out = opt('out', 'test-results'), tag = opt('tag', 'after');
const [vw, vh] = opt('size', '844x390').split('x').map(Number);
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5193, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(), port = typeof addr === 'object' && addr ? addr.port : 5193;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
mkdirSync(out, { recursive: true });
const errors: string[] = [], name = (s: string) => `${out}/names-${board}-${seed}-${vw}x${vh}-${tag}-${s}.png`;
async function open() {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1, hasTouch: vh < 500 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/?home=start&mental=${board}&seed=${seed}&dashfx=1`);
  await page.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 30000 });
  const click = async (t: string) => { await page.evaluate((t: string) => { const e = [...document.querySelectorAll('*')].find(x => x.children.length === 0 && x.textContent?.trim() === t) as HTMLElement | undefined; e?.click(); }, t); await page.waitForTimeout(500); };
  return { page, ctx, click };
}
const watch = (stopAt: number) => `new Promise(res => { const app = window.__epos.app; let busy = { n: -1, t: 0 }; const t0 = performance.now();
  const f = () => { const w = app.session.world, K = w.units.filter(u => u.disp >= 0 && u.state !== 'dead'); let n = 0;
    for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) if ((K[i].x - K[j].x) ** 2 + (K[i].z - K[j].z) ** 2 < 6.25) n++;
    if (n > busy.n) busy = { n, t: w.tick };
    if (${stopAt} >= 0 && w.tick >= ${stopAt}) { app.session.paused = true; res({ busy, stopped: true, at: w.tick }); return; }
    if (app.phase !== 'battle' || performance.now() - t0 > 120000) { res({ busy, stopped: false, at: w.tick }); return; } requestAnimationFrame(f); }; f(); })`;

const o1 = await open(); await o1.click('기사대전'); await o1.click('전투 시작');
const r1 = await o1.page.evaluate(watch(-1)) as { busy: { n: number; t: number } }; await o1.ctx.close();
const o = await open(); await o.click('기사대전');
await o.page.screenshot({ path: name('encounter') });
await o.click('편성(성향·시드)'); await o.page.screenshot({ path: name('setup') });
const setupNotes = await o.page.evaluate(() => [...document.querySelectorAll('.ar-eslot-note')].map(e => e.textContent));
await o.click('전투 시작');
const r = await o.page.evaluate(watch(r1.busy.t)) as { stopped: boolean; at: number };
await o.page.waitForTimeout(200); await o.page.screenshot({ path: name('busy') });
const heads = await o.page.evaluate(() => [...document.querySelectorAll('.ah-name')].map(e => e.textContent ?? '').filter(Boolean));
// 능력치 글이 있는 적 기사(없으면 첫 적 기사)를 골라 행동 판을 연다
const picked = await o.page.evaluate(() => { const app = (window as any).__epos.app, w = app.session.world, T = w.rules.arena.teams[1];
  const en = w.units.filter((u: any) => u.disp >= 0 && u.team === 1 && u.state !== 'dead'); const all = w.units.filter((u: any) => u.disp >= 0 && u.team === 1);
  const u = en.find((x: any) => T[all.indexOf(x)]?.note) ?? en[0]; if (!u) return ''; app.read.picked = u.id; return `${T[all.indexOf(u)]?.name} / ${T[all.indexOf(u)]?.note ?? ''}`; });
await o.page.waitForTimeout(600); await o.page.screenshot({ path: name('panel') });
const panel = await o.page.evaluate(() => { const e = document.querySelector('[data-item="actions"]') as HTMLElement | null; return !e ? '없음' : getComputedStyle(e).display === 'none' ? '숨김(낮은 화면 — display none)' : (e.querySelector('.ar-judge-stats')?.textContent ?? '능력치 줄 없음'); });
await o.ctx.close(); await browser.close(); await server.close();
const STAT = /판단력|방어술|민첩|승부욕|활동력|지능|대담성|패시브|안 막음/;
console.log(`${board} 시드 ${seed} ${vw}×${vh} [${tag}] · 가장 붐빈 ${(r1.busy.t / 60).toFixed(2)}초(붙은 쌍 ${r1.busy.n}) · 세움 ${r.stopped ? (r.at / 60).toFixed(2) + '초' : '못 함'}`);
console.log(`  머리 위 이름표 ${heads.length}개: ${heads.join(' · ')} · 그 가운데 능력치 글 ${heads.filter(t => STAT.test(t)).length}`);
console.log(`  편성 창 적 칸 능력치 글: ${setupNotes.join(' · ') || '없음'}`);
console.log(`  고른 기사 ${picked} · 행동 판의 능력치 줄: ${panel}`);
console.log(errors.length ? `  콘솔 오류 ${errors.length}: ${errors.slice(0, 3).join(' | ')}` : '  콘솔 오류 0');

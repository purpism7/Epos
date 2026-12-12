// 패시브 기술의 1단계 캡처(2026-11-30 셋째 · 볼 판 L) · 패링(2단계 — 볼 판 PR: --board=PR → ① 첫 받아침 ② 첫 놓침(«막음»으로 떨어짐) ③ 가장 붐빈 틱 · 판 P(3-52): --board=P → 우리 라디아의 받아침 · 놓침) — `node tools/passiveShot.ts [--seed=21] [--board=L] [--sizes=1280x720,890x350] [--out=test-results]`:
//   크기마다 판을 네 번 연다. 첫 번째 = 판 끝까지 돌며 «적 창 기사 둘(대시 패시브)»의 막기 · 대시 시작 틱과 그때 HP · 가장 붐빈 틱(그 둘 둘레 2.5 안의 살아 있는 다른 기사 수가 가장 많은 틱)을 적는다 →
//   같은 시드로 다시 열어 ① 첫 대시 시작 뒤 3프레임(dash) ② 판단력 4 기사가 HP 30% 아래에서 막기를 든 뒤 3프레임(block — 없으면 건너뜀) ③ 가장 붐빈 틱(busy)에 판을 세우고 원래 크기 한 장.
//   대시 이펙트 = ?dashfx=1(몸에 붙는 가속선 + 약한 바닥 차기) · 머리 위 이름은 판 L 에서 기본으로 켬. 눈으로 보는 용도(자동 판정 없음).
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const opt = (k: string, d: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const seed = opt('seed', '21'), board = opt('board', 'L'), out = opt('out', 'test-results');
const sizes = opt('sizes', '1280x720,890x350').split(',').map(s => s.split('x').map(Number) as [number, number]);
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5194, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(), port = typeof addr === 'object' && addr ? addr.port : 5194, base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
mkdirSync(out, { recursive: true });
const errors: string[] = [];

async function open(vw: number, vh: number) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1, hasTouch: vh < 500 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${base}?home=start&mental=${board}&seed=${seed}&dashfx=1`);
  await page.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 30000 });
  const click = async (t: string) => { await page.evaluate((t: string) => { const e = [...document.querySelectorAll('*')].find(x => x.children.length === 0 && x.textContent?.trim() === t) as HTMLElement | undefined; e?.click(); }, t); await page.waitForTimeout(500); };
  await click('기사대전'); await click('전투 시작');
  return { page, ctx };
}
// stop = { kind: 'evade' | 'block' | 'tick', tick?: number } — 그 일이 처음 보인 프레임에서 3프레임 뒤 세움. 기록 = 막기 · 대시 시작마다 [틱, 판단력, 종류, HP %] · 붐빔.
const watch = (kind: string, tick: number) => `new Promise(res => { const app = window.__epos.app, log = []; let left = -1, busy = { n: -1, t: 0 }; const t0 = performance.now();
  const f = () => { const w = app.session.world, L = w.units.filter(u => u.disp >= 0 && u.team === (${JSON.stringify(board)} === 'P' ? 0 : 1) && u.pas === (${JSON.stringify(board)}.startsWith('P') ? 1 : 2));
    for (const e of app.session.events) if ((e.type === 'block' || e.type === 'evade') && L.some(u => u.id === e.id)) { const u = w.units[e.id], hp = Math.round(100 * u.hp / w.rules.unitTypes[u.type].hp);
      if (e.phase === 'held' && e.parry !== undefined) { log.push([e.t, u.nimble, e.parry ? 'parried' : 'missed', hp]); if (left < 0 && ${JSON.stringify(kind)} === (e.parry ? 'pok' : 'pmiss')) left = 3; continue; }
      if (e.phase !== 'start') continue; log.push([e.t, u.judg, e.type, hp]);
      if (left < 0 && ((${JSON.stringify(kind)} === 'evade' && e.type === 'evade') || (${JSON.stringify(kind)} === 'block' && e.type === 'block' && u.judg < 10 && hp < 30))) left = 3; }
    let n = 0; for (const u of L) if (u.state !== 'dead') for (const o of w.units) if (o.id !== u.id && o.disp >= 0 && o.state !== 'dead' && (o.x - u.x) ** 2 + (o.z - u.z) ** 2 < 6.25) n++;
    if (n > busy.n) busy = { n, t: w.tick };
    if (${JSON.stringify(kind)} === 'tick' && left < 0 && w.tick >= ${tick}) left = 0;
    if (left === 0) { app.session.paused = true; app.pilot.freeze = true; res({ log, busy, stopped: true, at: w.tick }); return; } if (left > 0) left--;
    if (app.phase !== 'battle' || performance.now() - t0 > 120000) { res({ log, busy, stopped: false, at: w.tick }); return; } requestAnimationFrame(f); }; f(); })`;

for (const [vw, vh] of sizes) {
  const tag = `${board}-${seed}-${vw}x${vh}`;
  const o1 = await open(vw, vh);
  const r1 = await o1.page.evaluate(watch('none', 0)) as { log: [number, number, string, number][]; busy: { n: number; t: number } };
  await o1.ctx.close();
  console.log(`${tag}: ${r1.log.map(([t, j, k, hp]) => k === 'parried' || k === 'missed' ? `${(t / 60).toFixed(1)}초 민첩 ${j} ${k === 'parried' ? '받아침' : '놓침(막음)'}` : `${(t / 60).toFixed(1)}초 판단력 ${j} ${k === 'evade' ? '대시' : '막기'} HP ${hp}%`).join(' / ') || '막기 · 대시 없음'} · 가장 붐빈 = ${(r1.busy.t / 60).toFixed(1)}초(곁 ${r1.busy.n})`);
  const plan = board.startsWith('P') ? [['parried', 'pok', 0], ['missed', 'pmiss', 0], ['busy', 'tick', r1.busy.t]] as const : [['dash', 'evade', 0], ['block', 'block', 0], ['busy', 'tick', r1.busy.t]] as const;
  for (const [name, kind, tick] of plan) {
    const o = await open(vw, vh);
    const r = await o.page.evaluate(watch(kind, tick)) as { stopped: boolean; at: number };
    if (r.stopped) { await o.page.waitForTimeout(150); const path = `${out}/passive-${tag}-${name}.png`; await o.page.screenshot({ path }); console.log(`찍음: ${path} (${(r.at / 60).toFixed(2)}초)`); }
    else console.log(`${tag} ${name}: 세우지 못함`);
    await o.ctx.close();
  }
}
await browser.close(); await server.close();
console.log(errors.length ? `콘솔 오류 ${errors.length}: ${errors.slice(0, 3).join(' | ')}` : '콘솔 오류 0');

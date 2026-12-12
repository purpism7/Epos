// 핸드폰 가로 캡처(추측판 2026-11-16) — `npm run shots:phone`: 가로로 눕힌 핸드폰 크기(844×390 · 2배 선명도 · 터치)로 한 바퀴의 화면을 차례로 찍어 test-results/phone-*.png 에 둔다.
// 찍는 것: 영지 · 편성(인카운트) · 던전(노드맵) · 전투 · 결과 · 대규모 + 덤(귀환 정산 · 조작 판 · 출격 고르기). 자동 시험 주소(?test=shot)라 기억된 값 없이 늘 같은 화면이다.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5197, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(), port = typeof addr === 'object' && addr ? addr.port : 5197, base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=metal', '--ignore-gpu-blocklist'] });
// 크기: --vw=794 --vh=312 처럼 주면 그 크기로 찍고 파일 이름에 크기가 붙는다(phone-794x312-1-영지.png). 안 주면 844×390 · 옛 이름 그대로.
const arg = (k: string, d: number) => Number(process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d);
const VW = arg('vw', 844), VH = arg('vh', 390), pre = VW === 844 && VH === 390 ? '' : `${VW}x${VH}-`;
const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 2, hasTouch: true });
mkdirSync('test-results', { recursive: true });
const shot = async (page: import('playwright-core').Page, name: string) => { await page.waitForTimeout(250); await page.screenshot({ path: `test-results/phone-${pre}${name}.png` }); console.log(`찍음: test-results/phone-${pre}${name}.png`); };
const errors: string[] = [];
try {
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${base}?test=shot&home=town&spec=1&seed=1`);
  await page.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 30000 });
  const run = (fn: string) => page.evaluate(`(async () => { const app = window.__epos.app; ${fn} })()`);
  const wait = (cond: string, ms = 120000) => page.waitForFunction(cond, null, { timeout: ms });
  // 1 영지
  await run(`app.townAct('auto',''); app.townAct('knight','radia'); app.townAct('knight','radia'); app.townAct('knight','pochi');`); await shot(page, '1-영지');
  await run(`app.townAct('sortie','');`); await shot(page, '1b-출격-고르기');
  // 3 던전(노드맵) → 2 편성(인카운트)
  await run(`app.sortie('dungeon');`); await shot(page, '3-던전');
  await run(`app.go('node', 0);`); await shot(page, '2-편성');
  await run(`app.go('tactics');`); await shot(page, '2b-팀전술'); await run(`app.go('back');`);
  // 4 전투 → 5 결과
  await run(`app.go('start');`); await page.waitForTimeout(4200); await shot(page, '4-전투');
  await run(`app.setSpeed(8);`); await wait(`window.__epos.app.phase === 'result'`); await run(`app.setSpeed(1);`); await page.waitForTimeout(400); await shot(page, '5-결과');
  // 덤: 전리품 → 장착 → 노드맵 → 영지로(귀환 정산)
  await run(`app.go('loot');`); await shot(page, '5b-전리품');
  await run(`app.go('equip');`); await page.click('.ar-flow [data-act="pick"]'); await page.click('.ar-flow [data-act="wear"][data-slot="0"]'); await shot(page, '5c-장착');
  await run(`app.go('map');`);
  // 덤: 휴식 칸(전투 칸 둘을 더 이겨야 열린다 — 빠르게 돌린다 · 지면 휴식 캡처는 건너뛴다)
  let alive = true;
  for (const n of [1, 2]) {
    if (!alive) break;
    await run(`app.go('node', ${n}); app.go('start'); app.setSpeed(8);`); await wait(`window.__epos.app.phase === 'result'`);
    alive = await page.evaluate(`window.__epos.app.session.world.result.outcome === 'win'`) as boolean;
    await run(alive ? `app.setSpeed(1); app.go('loot'); app.go('equip'); app.go('map');` : `app.setSpeed(1); app.go('retreat');`);
  }
  if (alive) { await run(`app.go('node', 4);`); if (await page.evaluate(`window.__epos.app.phase`) === 'rest') { await shot(page, '5d-휴식'); await run(`app.go('continue');`); } }
  else console.log('휴식 칸에 못 갔다(전투에서 짐) — 휴식 캡처 없음');
  await run(`if (app.phase === 'map') app.go('back');`); await shot(page, '7-귀환-정산');
  // 덤: 조작 판(포치를 직접)
  await run(`app.townAct('settleOk',''); app.townAct('control',''); app.sortie('duel'); app.go('start');`); await page.waitForTimeout(2500);
  await page.touchscreen.tap(120, 250); await shot(page, '8-조작');
  // 덤(2단계): 영지가 자란 뒤 — 찾아온 기사 · 기사 넷 · 출격 명단 단추 / 판마다 다른 무리의 인카운트
  await run(`app.setSpeed(8);`); await wait(`window.__epos.app.phase === 'result'`); await run(`app.setSpeed(1); app.go('home');`);
  await run(`app.townAct('settleOk',''); app.town = { ...app.town, res: 50 }; app.townAct('auto','');`); await shot(page, '9a-영지-찾아온-기사'); await run(`app.townAct('recruit','rudi'); app.townAct('auto','');`); await shot(page, '9-영지-기사-넷');
  await run(`app.townAct('party','rudi'); app.sortie('dungeon'); app.go('node', 1);`); await shot(page, '10-인카운트-무리');
  await run(`app.go('back'); if (app.phase === 'map') app.go('back'); if (app.townUi.overlay) app.townAct('settleOk',''); app.town = { ...app.town, res: 90 }; app.townAct('auto',''); app.townAct('recruit','elina'); app.townAct('auto','');`); await shot(page, '11-영지-기사-다섯-명단');
  await page.close();
  // 6 대규모
  const big = await ctx.newPage();
  big.on('pageerror', e => errors.push(e.message));
  await big.goto(`${base}?test=shot&mode=musou&from=town&seed=1`);
  await big.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 30000 });
  await big.waitForTimeout(9000); await shot(big, '6-대규모');
} catch (e) { errors.push(String(e)); }
if (errors.length) console.log('오류:\n' + errors.join('\n'));
await browser.close(); await server.close();
process.exit(errors.length ? 1 : 0);

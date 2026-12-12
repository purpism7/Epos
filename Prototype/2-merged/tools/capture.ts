// 고해상도 장면 캡처 도구(Round 11) — 개발 서버를 띄우고 설치된 크롬으로 페이지를 연 뒤, 카메라를 원하는 무리 쪽으로 당겨 test-results/capture-<이름>.png 를 남긴다.
// 쓰임: node tools/capture.ts --out=이름 [--q=test=mage-demo] [--wait=6] [--dist=6] [--team=0] [--role=soldier] [--type=sorceressSoldier] [--scale=2] [--hold=1.5] [--fireballs=N] [--when=JS식] [--script=JS문] [--nocam] [--file=경로]
//   --nocam 카메라를 당기지 않는다(아레나 = 고정 카메라 그대로 — 2026-11-02 화면 2단계) · --file 저장 경로(없으면 test-results/capture-<이름>.png) · --eval=JS식 찍은 뒤 값 출력
//   --q     주소 물음표 뒤(여러 개는 & 로) · --wait 장면이 익을 때까지 기다리는 초 · --dist 카메라 거리(6~16, 작을수록 가까움)
//   --team/--role/--type  카메라를 당길 무리 고르기(살아 있는 유닛의 가운데) · --hold 카메라가 자리 잡는 시간
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => (args.find(a => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=')) ?? d;
const out = opt('out', 'shot');
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, logLevel: 'error', server: { port: 5201, strictPort: false } });
await server.listen();
const addr = server.httpServer?.address(); const port = typeof addr === 'object' && addr ? addr.port : 5201;
const q = opt('q', ''); const url = `http://127.0.0.1:${port}/?${q}`;
const browser = await chromium.launch({ channel: 'chrome', headless: !args.includes('--headed'), args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: Number(opt('scale', '2')) });
const logs: string[] = [];
page.on('pageerror', e => logs.push(`[pageerror] ${e.message}`));
mkdirSync('test-results', { recursive: true });
let ok = true;
try {
  await page.goto(url);
  await page.waitForFunction(() => (window as any).__epos?.ready === true, null, { timeout: 30000 });
  await page.waitForTimeout(Number(opt('wait', '6')) * 1000);
  const focus = { team: opt('team', ''), role: opt('role', ''), type: opt('type', ''), dist: Number(opt('dist', '6')) };
  const info = args.includes('--nocam') ? null : await page.evaluate((f) => {
    const E = (window as any).__epos;
    const center = () => {   // 매 프레임 다시 잰다(장면 시험이 세션을 새로 만들거나 카메라를 되돌려도 따라가게)
      const w = E.session.world; const cmd = w.units.find((u: any) => u.role === 'commander' && u.team === 0);
      const pick = w.units.filter((u: any) => u.hp > 0 && (f.team === '' || u.team === Number(f.team)) && (f.role === '' || u.role === f.role) && (f.type === '' || u.type === f.type));
      const cx = pick.length ? pick.reduce((a: number, u: any) => a + u.x, 0) / pick.length : cmd.x;
      const cz = pick.length ? pick.reduce((a: number, u: any) => a + u.z, 0) / pick.length : cmd.z;
      return { n: pick.length, cx, cz, dx: cx - cmd.x, dz: cz - cmd.z };
    };
    const loop = () => { const c = center(); const p = E.presenter; p.view.camera.distance = f.dist; p.panX = c.dx; p.panZ = c.dz; (window as any).__capRaf = requestAnimationFrame(loop); };
    loop();
    return center();
  }, focus);
  await page.waitForTimeout(Number(opt('hold', '1.5')) * 1000);
  const mouse = opt('mouse', '');   // --mouse=x,y : 화면 픽셀 자리로 포인터 이동(조준 미리보기 캡처용)
  if (mouse) { const [mx, my] = mouse.split(',').map(Number); await page.mouse.move(mx, my); }
  const script = opt('script', '');   // --script=<JS 식> : 장면이 익은 뒤 한 번 실행(명령 넣기 등 — E = window.__epos). 상태 기계는 window 에 두고 --when 으로 기다린다
  if (script) await page.evaluate((src) => { const E = (window as any).__epos; (new Function('E', src))(E); }, script);
  const when = opt('when', '');   // --when=<JS 식> : E(= window.__epos) 를 써서 참이 되는 순간을 기다렸다 찍는다. 예: --when="E.session.world.units.some(u=>u.chgLock)"
  if (when) await page.waitForFunction((src) => { const E = (window as any).__epos; return !!(new Function('E', 'return (' + src + ')'))(E); }, when, { timeout: 40000 });
  const until = Number(opt('fireballs', '0'));   // --fireballs=N : 날아가는 파이어볼이 N개 이상인 순간을 기다렸다 찍는다
  if (until > 0) await page.waitForFunction((n) => (window as any).__epos.session.world.projectiles.filter((q: any) => q.kind === 'fireball').length >= n, until, { timeout: 40000 });
  const file = opt('file', `test-results/capture-${out}.png`);
  const blur = Number(opt('blur', '0'));   // --blur=8 : body 에 흐림을 걸고 찍는다(8단계 1초 층 점검 — 흐려도 남는 덩어리가 의도한 1초 층인가)
  if (blur > 0) await page.addStyleTag({ content: `body { filter: blur(${blur}px); }` });
  await page.screenshot({ path: file });
  // --eval=<JS 식> : 찍은 뒤 E(= window.__epos)로 값을 읽어 함께 출력(화면 점검용)
  const ev = opt('eval', ''), val = ev ? await page.evaluate((src) => { const E = (window as any).__epos; return (new Function('E', 'return (' + src + ')'))(E); }, ev) : undefined;
  console.log(JSON.stringify({ out, url, info, eval: val }));
} catch (e) { ok = false; console.log(String(e)); }
if (logs.length) { ok = false; console.log(logs.join('\n')); }
await browser.close(); await server.close();
process.exit(ok ? 0 : 1);

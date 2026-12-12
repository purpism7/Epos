// 핸드폰으로 여는 길(추측판 2026-11-16) — `npm run phone` 하나로: 실행본을 만들고(build) → 같은 와이파이에서 들어올 수 있게 서버를 띄우고(vite preview --host) →
// 주소와 QR 그림을 터미널과 phone.html(맥 화면에 띄울 안내 — 자동으로 열린다)에 낸다. 끄려면 Ctrl+C.
// 실행본만 내보낸다(AGENTS ★13 — 개발 서버는 이 맥 안에서만). 옵션: --port=5300 · --no-build(이미 만든 dist 그대로) · --no-open(안내 창 안 띄움) · --once(주소만 내고 끝 — 자동 확인용).
import { build, preview } from 'vite';
import { networkInterfaces } from 'node:os';
import { writeFileSync, existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { qrMatrix, qrSvg, qrText } from './qr.ts';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => (args.find(a => a.startsWith(`--${k}=`))?.split('=')[1]) ?? d;
const root = fileURLToPath(new URL('..', import.meta.url)), configFile = fileURLToPath(new URL('../vite.config.ts', import.meta.url));

/** 이 맥의 집 와이파이 주소(IPv4 · 안쪽 주소 먼저: 192.168 · 10 · 172.16~31). 없으면 빈 목록. */
function lanAddresses(nets = networkInterfaces()): string[] {
  const out: string[] = [];
  for (const list of Object.values(nets)) for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  const priv = (ip: string) => /^192\.168\./.test(ip) || /^10\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
  return out.sort((a, b) => Number(priv(b)) - Number(priv(a)));
}

if (!args.includes('--no-build') || !existsSync(`${root}dist/index.html`)) {
  console.log('실행본을 만드는 중…');
  await build({ configFile, logLevel: 'warn' });
}
const server = await preview({ configFile, logLevel: 'warn', preview: { host: true, port: Number(opt('port', '5300')), strictPort: false } });
const addr = server.httpServer.address(), port = typeof addr === 'object' && addr ? addr.port : Number(opt('port', '5300'));
const ips = lanAddresses(), ip = ips[0] ?? '';
const url = ip ? `http://${ip}:${port}/` : '', local = `http://localhost:${port}/`;

const lines = [
  '', '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
  ' 에포스 — 핸드폰으로 열기',
  '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
  url ? ` 핸드폰 주소:  ${url}` : ' ⚠ 와이파이 주소를 찾지 못했습니다 — 맥이 와이파이에 붙어 있는지 봐 주세요.',
  ` 이 맥에서:    ${local}`,
  ' · 핸드폰과 맥이 같은 와이파이여야 합니다 · 핸드폰을 가로로 돌려 주세요',
  ' · 끄려면 이 창에서 Ctrl+C', '',
];
console.log(lines.join('\n'));
const target = url || local, m = qrMatrix(target);
console.log(qrText(m) + '\n');

const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>에포스 — 핸드폰으로 열기</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#10140f;color:#f2efe4;font-family:system-ui,-apple-system,"Apple SD Gothic Neo",sans-serif;text-align:center}
main{padding:24px}h1{margin:0 0 6px;font-size:30px}p{margin:6px 0;opacity:.85}.qr{display:inline-block;margin:18px 0;padding:10px;background:#fff;border-radius:14px}.qr svg{display:block;width:300px;height:300px}
.url{font-size:30px;font-weight:800;color:#ffd34d;letter-spacing:.02em;user-select:all}small{opacity:.65}</style></head><body><main>
<h1>에포스 — 핸드폰으로 열기</h1><p>핸드폰 카메라로 아래 그림을 비추거나, 주소를 직접 쳐 넣으세요.</p>
<div class="qr">${qrSvg(m)}</div><div class="url">${target}</div>
<p>핸드폰과 이 맥이 <b>같은 와이파이</b>여야 합니다 · 핸드폰을 <b>가로로</b> 돌려 주세요.</p>
<p><small>이 맥에서 바로 보기: <a style="color:#9fc8ff" href="${local}">${local}</a> · 서버를 끄면(터미널에서 Ctrl+C) 주소가 닫힙니다.</small></p>
${ips.length > 1 ? `<p><small>다른 주소 후보: ${ips.slice(1).map(a => `http://${a}:${port}/`).join(' · ')}</small></p>` : ''}
</main></body></html>`;
writeFileSync(`${root}phone.html`, html);
console.log(` 안내 창: ${root}phone.html\n`);
if (args.includes('--once')) { await new Promise<void>(r => server.httpServer.close(() => r())); process.exit(0); }
if (!args.includes('--no-open') && process.platform === 'darwin') execFile('open', [`${root}phone.html`], () => {});

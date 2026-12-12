// QR 그림 만들기(의존성 없음 — 추측판 2026-11-16 `npm run phone` 용): 글(주소) → 검은 칸 격자.
// 범위: 바이트 모드 · 오류 정정 M · 버전 1~6(주소 106바이트까지 — 집 와이파이 주소엔 넉넉). 표준(ISO 18004)의 공개된 방식 그대로: 리드-솔로몬 → 지그재그 배치 → 마스크 8종 중 벌점 최소 → 형식 정보.
// 순수 함수 — Node 시험(tests/qr.test.ts)이 형식 정보·찾기 무늬·크기를 보고, 브라우저에서 실제로 읽히는지는 phone.html 을 띄워 확인한다.

/** 버전별(오류 정정 M): [블록당 오류 정정 수, 블록 수, 블록당 데이터 수] */
const SPEC: Record<number, [number, number, number]> = { 1: [10, 1, 16], 2: [16, 1, 28], 3: [26, 1, 44], 4: [18, 2, 32], 5: [24, 2, 43], 6: [16, 4, 27] };
const ALIGN: Record<number, number[]> = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34] };

function gfMul(x: number, y: number): number { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 0xff; }
function rsDivisor(degree: number): number[] {
  const r = new Array<number>(degree).fill(0); r[degree - 1] = 1; let root = 1;
  for (let i = 0; i < degree; i++) { for (let j = 0; j < degree; j++) { r[j] = gfMul(r[j], root); if (j + 1 < degree) r[j] ^= r[j + 1]; } root = gfMul(root, 2); }
  return r;
}
function rsRemainder(data: number[], div: number[]): number[] {
  const r = new Array<number>(div.length).fill(0);
  for (const b of data) { const f = b ^ (r.shift() as number); r.push(0); div.forEach((c, i) => { r[i] ^= gfMul(c, f); }); }
  return r;
}

/** 글 → 데이터+오류 정정 코드워드(끼워 넣은 차례)와 버전. 너무 길면 오류. */
export function qrCodewords(text: string): { version: number; words: number[] } {
  const bytes = [...new TextEncoder().encode(text)];
  let version = 0; for (let v = 1; v <= 6; v++) { const [, n, d] = SPEC[v]; if (bytes.length + 2 <= n * d) { version = v; break; } }
  if (!version) throw new Error(`QR: 글이 너무 깁니다(${bytes.length}바이트 — 106까지)`);
  const [ec, blocks, per] = SPEC[version], cap = blocks * per;
  const bits: number[] = []; const put = (v: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(4, 4); put(bytes.length, 8); for (const b of bytes) put(b, 8);
  put(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data: number[] = []; for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0xec; data.length < cap; pad ^= 0xec ^ 0x11) data.push(pad);
  const div = rsDivisor(ec), dBlocks: number[][] = [], eBlocks: number[][] = [];
  for (let b = 0; b < blocks; b++) { const d = data.slice(b * per, (b + 1) * per); dBlocks.push(d); eBlocks.push(rsRemainder(d, div)); }
  const words: number[] = [];
  for (let i = 0; i < per; i++) for (const d of dBlocks) words.push(d[i]);
  for (let i = 0; i < ec; i++) for (const e of eBlocks) words.push(e[i]);
  return { version, words };
}

/** 형식 정보 15비트(오류 정정 M = 0 · 마스크 번호). */
export function formatBits(mask: number): number { const data = (0 << 3) | mask; let rem = data; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537); return ((data << 10) | (rem & 0x3ff)) ^ 0x5412; }
const MASKS: ((y: number, x: number) => boolean)[] = [
  (y, x) => (x + y) % 2 === 0, (y) => y % 2 === 0, (_y, x) => x % 3 === 0, (y, x) => (x + y) % 3 === 0,
  (y, x) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (y, x) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (y, x) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (y, x) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** 글 → 검은 칸 격자(m[y][x] = 검정). 둘레 여백(4칸)은 그리는 쪽이 둔다. */
export function qrMatrix(text: string): boolean[][] {
  const { version, words } = qrCodewords(text), n = 17 + 4 * version;
  const m: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const fn: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const set = (x: number, y: number, dark: boolean) => { if (x < 0 || y < 0 || x >= n || y >= n) return; m[y][x] = dark; fn[y][x] = true; };
  // 찾기 무늬 셋(+ 흰 띠)
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); }
  // 맞춤 무늬
  const al = ALIGN[version];
  for (const cy of al) for (const cx of al) { if ((cx === 6 && cy === 6) || (cx === 6 && cy === n - 7) || (cx === n - 7 && cy === 6)) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }
  // 박자 무늬
  for (let i = 8; i < n - 8; i++) { if (!fn[6][i]) set(i, 6, i % 2 === 0); if (!fn[i][6]) set(6, i, i % 2 === 0); }
  // 형식 정보 자리(나중에 채움) + 늘 검은 칸
  const drawFormat = (mask: number) => {
    const b = formatBits(mask), bit = (i: number) => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  drawFormat(0);
  // 데이터 지그재그
  let k = 0; const total = words.length * 8;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < n; v++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - v : v;
      if (fn[y][x]) continue;
      m[y][x] = k < total ? ((words[k >>> 3] >>> (7 - (k & 7))) & 1) === 1 : false; k++;
    }
  }
  // 마스크: 벌점(같은 색 줄 · 2×2 덩어리 · 검정 비율)이 가장 작은 것
  const apply = (mask: number) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fn[y][x] && MASKS[mask](y, x)) m[y][x] = !m[y][x]; };
  const penalty = (): number => {
    let p = 0, dark = 0;
    for (let y = 0; y < n; y++) { let run = 1; for (let x = 1; x < n; x++) { if (m[y][x] === m[y][x - 1]) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; } }
    for (let x = 0; x < n; x++) { let run = 1; for (let y = 1; y < n; y++) { if (m[y][x] === m[y - 1][x]) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; } }
    for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) if (m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) dark++;
    p += Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
    return p;
  };
  let best = 0, bestP = Infinity;
  for (let mask = 0; mask < 8; mask++) { apply(mask); drawFormat(mask); const p = penalty(); if (p < bestP) { bestP = p; best = mask; } apply(mask); }
  apply(best); drawFormat(best);
  return m;
}

/** 터미널에 찍을 글(반 칸 문자 — 두 줄을 한 줄로 · 둘레 여백 2칸). 어두운 바탕 터미널에서도 읽히게 흰 바탕을 직접 칠한다. */
export function qrText(m: boolean[][]): string {
  const n = m.length, q = 2, at = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n && m[y][x];
  const out: string[] = [];
  for (let y = -q; y < n + q; y += 2) { let line = ''; for (let x = -q; x < n + q; x++) { const a = at(x, y), b = at(x, y + 1); line += a && b ? ' ' : a ? '▄' : b ? '▀' : '█'; } out.push(line); }
  return out.join('\n');
}
/** SVG 그림(흰 바탕 · 둘레 여백 4칸). */
export function qrSvg(m: boolean[][], px = 8): string {
  const n = m.length, q = 4, s = (n + q * 2) * px; let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) d += `M${(x + q) * px} ${(y + q) * px}h${px}v${px}h-${px}z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" shape-rendering="crispEdges"><rect width="${s}" height="${s}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

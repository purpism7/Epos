// QR 그림 만들기(tools/qr.ts — 추측판 2026-11-16 `npm run phone`): 크기 · 찾기 무늬 · 형식 정보 · 길이 한도. 실제로 읽히는지는 브라우저(BarcodeDetector)로 확인했다 — 02_시스템설계/추측판-보고-2026-11-16.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatBits, qrCodewords, qrMatrix, qrSvg, qrText } from '../tools/qr.ts';

test('QR ①: 형식 정보(오류 정정 M · 마스크 0) = 표준 값 101010000010010 · 마스크마다 다르다', () => {
  assert.equal(formatBits(0), 0b101010000010010);
  assert.equal(new Set([0, 1, 2, 3, 4, 5, 6, 7].map(formatBits)).size, 8);
});
test('QR ②: 집 와이파이 주소 = 버전 2(25칸) · 세 모서리에 찾기 무늬 · 박자 무늬 · 늘 검은 칸', () => {
  const m = qrMatrix('http://192.168.0.27:5300/'), n = m.length;
  assert.equal(n, 25); assert.ok(m.every(r => r.length === n));
  for (const [ox, oy] of [[0, 0], [n - 7, 0], [0, n - 7]]) for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
    const d = Math.max(Math.abs(x - 3), Math.abs(y - 3)); assert.equal(m[oy + y][ox + x], d !== 2, `찾기 무늬 (${ox + x},${oy + y})`);
  }
  for (let i = 8; i < n - 8; i++) { assert.equal(m[6][i], i % 2 === 0); assert.equal(m[i][6], i % 2 === 0); }
  assert.equal(m[n - 8][8], true);
});
test('QR ③: 코드워드 수 = 버전의 전체 칸 수(1: 26 · 2: 44 · 4: 100) · 같은 글 → 같은 그림 · 너무 긴 글은 오류', () => {
  assert.equal(qrCodewords('a').words.length, 26); assert.equal(qrCodewords('a').version, 1);
  assert.equal(qrCodewords('x'.repeat(20)).words.length, 44);
  assert.equal(qrCodewords('x'.repeat(50)).words.length, 100);
  assert.deepEqual(qrMatrix('http://10.0.0.5:5300/'), qrMatrix('http://10.0.0.5:5300/'));
  assert.throws(() => qrMatrix('x'.repeat(200)));
});
test('QR ④: 터미널 글 · SVG 가 나온다(둘레 여백 포함)', () => {
  const m = qrMatrix('http://192.168.0.27:5300/');
  assert.equal(qrText(m).split('\n').length, Math.ceil((25 + 4) / 2));
  const svg = qrSvg(m, 8); assert.ok(svg.startsWith('<svg')); assert.ok(svg.includes(`width="${(25 + 8) * 8}"`));
});

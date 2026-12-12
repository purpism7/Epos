// 상태·이벤트 해시(FNV-1a 32비트) — 리플레이 동일성 검사용. 숫자는 64비트 실수 비트 그대로 섞는다(반올림 없음).
const buf = new DataView(new ArrayBuffer(8));

export class Hasher {
  h = 0x811c9dc5;
  byte(b: number): void { this.h ^= b & 0xff; this.h = Math.imul(this.h, 0x01000193) >>> 0; }
  num(n: number): this { buf.setFloat64(0, n); for (let i = 0; i < 8; i++) this.byte(buf.getUint8(i)); return this; }
  str(s: string): this { for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); this.byte(c); this.byte(c >>> 8); } return this; }
  hex(): string { return (this.h >>> 0).toString(16).padStart(8, '0'); }
}

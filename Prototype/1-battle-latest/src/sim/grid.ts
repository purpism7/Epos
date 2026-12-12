// 공간 격자 — «가까운 유닛 찾기»를 전부 훑지 않고 근처 칸만 보게 한다(병사 수백~수천에서도 싸게).
// 매 틱 다시 짓는다. 칸 안 순서 = 유닛 id 순서(결정론).
import type { Unit } from './types.ts';

export class Grid {
  readonly cell: number; readonly cols: number; readonly rows: number;
  private head: Int32Array; private next: Int32Array; private ox: number; private oz: number;
  constructor(halfW: number, halfD: number, cell: number, capacity: number) {
    this.cell = cell; this.ox = -halfW - cell; this.oz = -halfD - cell;
    this.cols = Math.ceil((halfW * 2 + cell * 2) / cell) + 1; this.rows = Math.ceil((halfD * 2 + cell * 2) / cell) + 1;
    this.head = new Int32Array(this.cols * this.rows); this.next = new Int32Array(capacity);
  }
  private ci(x: number, z: number): number {
    const c = Math.min(this.cols - 1, Math.max(0, Math.floor((x - this.ox) / this.cell)));
    const r = Math.min(this.rows - 1, Math.max(0, Math.floor((z - this.oz) / this.cell)));
    return r * this.cols + c;
  }
  build(units: Unit[]): void {
    this.head.fill(-1);
    for (let i = units.length - 1; i >= 0; i--) {   // 뒤에서부터 넣어 칸 안 목록이 id 오름차순이 되게
      const u = units[i]; if (u.state === 'dead') continue;
      const k = this.ci(u.x, u.z); this.next[i] = this.head[k]; this.head[k] = i;
    }
  }
  /** (x,z) 반경 r 안의 산 유닛 id 를 fn 에 넘긴다. */
  query(x: number, z: number, r: number, fn: (id: number) => void): void {
    const c0 = Math.max(0, Math.floor((x - r - this.ox) / this.cell)), c1 = Math.min(this.cols - 1, Math.floor((x + r - this.ox) / this.cell));
    const r0 = Math.max(0, Math.floor((z - r - this.oz) / this.cell)), r1 = Math.min(this.rows - 1, Math.floor((z + r - this.oz) / this.cell));
    for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) for (let i = this.head[row * this.cols + col]; i !== -1; i = this.next[i]) fn(i);
  }
}

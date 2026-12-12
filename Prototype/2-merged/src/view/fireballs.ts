// 파이어볼(Round 26) — 날아가는 불덩이를 InstancedMesh 하나로(그리기 호출 1, ★10): 본체(밝은 구) + 꼬리(작은 구 2개, 진행 방향 뒤). 진영 색은 인스턴스 색.
// 궤적 = 낮은 곡선(제제 확정 «로켓처럼 날아가는 낮은 곡사»): 쏘는 높이 h0 → 착탄 0.1 · 높이는 arc·4t(1−t). 진행도는 시뮬 틱(+보간)으로 게임 층이 준다 → 정지 때 공중에 멈춘다(★6).
// 유니티 좌표로 받아 z 를 뒤집는다(★8). 프레임마다 begin → put … → commit.
import { Color, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
const QUAT0 = new Quaternion();

export class Fireballs {
  readonly mesh: InstancedMesh; private n = 0; private m = new Matrix4(); private p = new Vector3(); private s = new Vector3(); private c = new Color();
  private readonly cap: number;
  constructor(capacity = 64) {
    this.cap = capacity * 3;
    this.mesh = new InstancedMesh(new SphereGeometry(1, 10, 8), new MeshBasicMaterial({ color: 0xffffff }), this.cap);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = 2;
    for (let i = 0; i < this.cap; i++) this.mesh.setColorAt(i, this.c.setHex(0xffffff));
  }
  get count(): number { return this.n; }
  begin(): void { this.n = 0; }
  private ball(x: number, y: number, z: number, r: number, color: number): void {
    if (this.n >= this.cap) return;
    this.m.compose(this.p.set(x, y, -z), QUAT0, this.s.set(r, r, r)); this.mesh.setMatrixAt(this.n, this.m); this.mesh.setColorAt(this.n, this.c.setHex(color)); this.n++;
  }
  /** (x0,z0) → (x1,z1) 진행도 t(0~1), 쏘는 높이 h0, 호 높이 arc. team 0 = 아군(푸른 불) · 1 = 적(붉은 불). */
  flying(x0: number, z0: number, x1: number, z1: number, t: number, h0: number, arc: number, team: number, size = 0.17): void {
    const k = Math.min(1, Math.max(0, t)), at = (q: number) => [x0 + (x1 - x0) * q, h0 * (1 - q) + 0.1 * q + arc * 4 * q * (1 - q), z0 + (z1 - z0) * q] as const;
    const core = team === 0 ? 0x9fd0ff : 0xffb347, tail = team === 0 ? 0x3f78e6 : 0xff5a1f;
    const [x, y, z] = at(k); this.ball(x, y, z, size, core);
    const [tx, ty, tz] = at(Math.max(0, k - 0.045)); this.ball(tx, ty, tz, size * 0.7, tail);
    const [ux, uy, uz] = at(Math.max(0, k - 0.09)); this.ball(ux, uy, uz, size * 0.42, tail);
  }
  commit(): void { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
}

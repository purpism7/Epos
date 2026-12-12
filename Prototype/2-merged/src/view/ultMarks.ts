// 아레나 필살기 예고 바닥 표식(v0 화면 — 지시서 3-6 · 경험 대장 2-7 J-1 «필살기가 터지는 순간»의 기대감 · 검토 반영 2026-11-02):
//   1단계 = 조준점 둘레 «점선 고리»(시간만큼 조각이 하나씩 켜지는 시계 — 글 없이 남은 시간) · 2단계 = 착탄 원(Warnings — 파이어볼과 같은 그림) 바깥의 얇은 «바깥 고리»(겹 원 — 파이어볼과 구별) · 시전자 발밑 고리.
//   옛 화면은 1단계(1.8초)에 땅 표시가 없었고, 2단계 원이 파이어볼 착탄 원과 같은 모양·팀 색이라 «늘 있는 원»으로 묻혔다.
// 수가 적어도 ★10 대로 인스턴스 셋(점선 조각 · 발밑 고리 · 바깥 고리 = 그리기 호출 3). 색 = 인스턴스마다(팀 색). 표현 층 — 좌표는 유니티(시뮬) 좌표로 받아 여기서 z 를 뒤집는다(★8).
// 프레임마다 begin → ring·halo·dashRing … → end.
import { Color, DoubleSide, InstancedBufferAttribute, InstancedMesh, MeshBasicMaterial, Object3D, PlaneGeometry, RingGeometry, type Scene } from 'three';

export class UltMarks {
  readonly dashes: InstancedMesh; readonly rings: InstancedMesh; readonly halos: InstancedMesh;
  private nD = 0; private nR = 0; private nH = 0;
  private o = new Object3D(); private c = new Color();
  constructor(scene: Scene, capDashes = 256, capRings = 32) {
    const mk = (geo: PlaneGeometry | RingGeometry, cap: number, opacity: number) => {
      const m = new InstancedMesh(geo, new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity, depthWrite: false, side: DoubleSide }), cap);
      m.instanceColor = new InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      m.frustumCulled = false; m.renderOrder = 2; m.count = 0; scene.add(m); return m;
    };
    this.dashes = mk(new PlaneGeometry(1, 1), capDashes, 0.95);
    this.rings = mk(new RingGeometry(0.4, 0.5, 40), capRings, 0.9);
    this.halos = mk(new RingGeometry(0.475, 0.5, 64), capRings, 0.95);
    this.o.rotation.order = 'YXZ';
  }
  /** 지금 그린 수(시험용): 점선 조각 · 발밑 고리 · 바깥 고리. */
  get counts(): { dashes: number; rings: number; halos: number } { return { dashes: this.nD, rings: this.nR, halos: this.nH }; }
  begin(): void { this.nD = this.nR = this.nH = 0; }
  /** 발밑 고리(지름 d · 색 — 두께 = 지름의 10%). */
  ring(x: number, z: number, d: number, color: number): void { if (this.nR < this.rings.instanceMatrix.count) this.nR = this.put(this.rings, this.nR, x, z, d, color); }
  /** 바깥 고리(지름 d · 색 — 두께 = 지름의 2.5%, 얇게). */
  halo(x: number, z: number, d: number, color: number): void { if (this.nH < this.halos.instanceMatrix.count) this.nH = this.put(this.halos, this.nH, x, z, d, color); }
  private put(m: InstancedMesh, i: number, x: number, z: number, d: number, color: number): number {
    this.o.position.set(x, 0.052, -z); this.o.rotation.set(-Math.PI / 2, 0, 0); this.o.scale.set(d, d, 1); this.o.updateMatrix();
    m.setMatrixAt(i, this.o.matrix); m.setColorAt(i, this.c.setHex(color)); return i + 1;
  }
  /** 점선 고리: 반지름 r 둘레에 n 조각 중 앞 lit 조각만(시계 방향 — 12시부터) · arc = 조각이 차지하는 호 비율 · thick = 두께 · spin = 돌린 바퀴(0~1). */
  dashRing(x: number, z: number, r: number, n: number, lit: number, arc: number, thick: number, spin: number, color: number): void {
    const step = (Math.PI * 2) / Math.max(1, n), len = r * step * arc;
    for (let i = 0; i < Math.min(n, lit); i++) {
      if (this.nD >= this.dashes.instanceMatrix.count) return;
      const a = Math.PI / 2 - (i + 0.5) * step - spin * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      this.o.position.set(px, 0.054, -pz); this.o.rotation.set(-Math.PI / 2, a + Math.PI / 2, 0); this.o.scale.set(len, thick, 1); this.o.updateMatrix();
      this.dashes.setMatrixAt(this.nD, this.o.matrix); this.dashes.setColorAt(this.nD++, this.c.setHex(color));
    }
  }
  end(): void {
    for (const [m, n] of [[this.dashes, this.nD], [this.rings, this.nR], [this.halos, this.nH]] as [InstancedMesh, number][]) {
      m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}

// 조작 기사의 도형 반응(조작 다듬기 2026-11-16 — 조작 전용 · 전투의 타격 연출과 따로): 발밑 고리(손이 닿으면 굵고 밝게) · 가는 쪽 화살촉 · 누른 순간 퍼지는 고리 ·
// 방어 고리 · 막은 순간 흰 번쩍(기사 위 흰 원)과 퍼지는 고리 · 대시 자국. 인스턴스 셋(고리·화살촉·원 = 그리기 호출 3) + 번쩍 하나.
// 표현 층 — 좌표는 유니티(시뮬) 좌표로 받아 여기서 z 를 뒤집는다(★8). 프레임마다 begin → ring·wedge·disc·flash … → end.
import { BufferAttribute, BufferGeometry, CircleGeometry, Matrix4, PlaneGeometry, Vector3, Color, DoubleSide, InstancedBufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, RingGeometry, type Camera, type Scene } from 'three';

function instanced(scene: Scene, geo: BufferGeometry, cap: number): InstancedMesh {
  const mesh = new InstancedMesh(geo, new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, depthWrite: false, side: DoubleSide }), cap);
  mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(cap * 3), 3);
  mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.count = 0; scene.add(mesh);
  return mesh;
}

export class PilotFx {
  private rings: InstancedMesh; private thick: InstancedMesh; private wedges: InstancedMesh; private discs: InstancedMesh; private body: InstancedMesh; private nb = 0; private m4 = new Matrix4(); private va = new Vector3(); private vb = new Vector3(); private vc = new Vector3(); private flashMesh: Mesh;
  private n = [0, 0, 0, 0]; private o = new Object3D(); private c = new Color();
  constructor(scene: Scene) {
    const tri = new BufferGeometry(); tri.setAttribute('position', new BufferAttribute(new Float32Array([0.5, 0, 0, -0.5, 0.55, 0, -0.5, -0.55, 0]), 3));
    this.rings = instanced(scene, new RingGeometry(0.455, 0.5, 40), 24); this.thick = instanced(scene, new RingGeometry(0.4, 0.5, 40), 8);
    this.wedges = instanced(scene, tri, 4); this.discs = instanced(scene, new CircleGeometry(0.5, 24), 48);
    this.body = instanced(scene, new PlaneGeometry(1, 1), 48); (this.body.material as MeshBasicMaterial).depthTest = false; this.body.renderOrder = 8;   // 몸에 붙는 가속선 — 기사 그림 위(DOM 이름표 · 말풍선은 더 위)
    this.flashMesh = new Mesh(new CircleGeometry(0.5, 24), new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false, depthTest: false }));
    this.flashMesh.renderOrder = 9; this.flashMesh.visible = false; this.flashMesh.frustumCulled = false; scene.add(this.flashMesh);
    this.o.rotation.order = 'YXZ';
  }
  /** 지금 그린 수(시험용): 가는 고리 · 굵은 고리 · 화살촉 · 원 · 번쩍. */
  get counts(): { rings: number; thick: number; wedges: number; discs: number; flash: boolean } { return { rings: this.n[0], thick: this.n[1], wedges: this.n[2], discs: this.n[3], flash: this.flashMesh.visible }; }
  begin(): void { this.n = [0, 0, 0, 0]; this.nb = 0; this.flashMesh.visible = false; }
  private put(m: InstancedMesh, k: number, x: number, z: number, yaw: number, sx: number, sy: number, color: number, bright: number): void {
    if (this.n[k] >= m.instanceMatrix.count) return;
    this.o.position.set(x, 0.055 + k * 0.002, -z); this.o.rotation.set(-Math.PI / 2, yaw, 0); this.o.scale.set(sx, sy, 1); this.o.updateMatrix();
    m.setMatrixAt(this.n[k], this.o.matrix); m.setColorAt(this.n[k], this.c.setHex(color).multiplyScalar(bright)); this.n[k]++;
  }
  /** 바닥 고리(지름 d · bright 0..1 = 밝기 — 어두운 바닥 위라 밝기로 «옅음»을 낸다) · thick = 굵은 고리. */
  ring(x: number, z: number, d: number, color: number, bright = 1, thick = false): void { this.put(thick ? this.thick : this.rings, thick ? 1 : 0, x, z, 0, d, d, color, bright); }
  /** 가는 쪽 화살촉: (x,z) 에서 (dx,dz) 쪽으로 dist 떨어진 자리에 크기 size. */
  wedge(x: number, z: number, dx: number, dz: number, dist: number, size: number, color: number): void {
    const l = Math.sqrt(dx * dx + dz * dz); if (l < 1e-4) return;
    this.put(this.wedges, 2, x + dx / l * dist, z + dz / l * dist, Math.atan2(dz, dx), size, size, color, 1);
  }
  /** 바닥 원(대시 자국). */
  disc(x: number, z: number, d: number, color: number, bright: number): void { this.put(this.discs, 3, x, z, 0, d, d, color, bright); }
  /** 몸에 붙는 가속선(AI 대시 이펙트 2026-11-30 셋째): 유니티 좌표 (x, y 높이, z) 에서 가는 방향 (dx,dz) 의 반대쪽으로 len 만큼 뻗은 폭 width 의 선 — 선의 넓은 면이 카메라를 봄. */
  bodyLine(cam: Camera, x: number, y: number, z: number, dx: number, dz: number, len: number, width: number, color: number, bright: number): void {
    const l = Math.sqrt(dx * dx + dz * dz); if (l < 1e-4 || len < 1e-3 || this.nb >= this.body.instanceMatrix.count) return;
    const u = this.va.set(dx / l, 0, -dz / l), f = cam.getWorldDirection(this.vc), w = this.vb.crossVectors(u, f).normalize(), n = f.crossVectors(u, w);
    this.m4.makeBasis(u.clone().multiplyScalar(len), w.multiplyScalar(width), n).setPosition(x - u.x * len / 2, y, -z - u.z * len / 2);
    this.body.setMatrixAt(this.nb, this.m4); this.body.setColorAt(this.nb, this.c.setHex(color).multiplyScalar(bright)); this.nb++;
  }
  /** 기사 위 흰 번쩍(카메라를 보는 원 — 기사 도형을 덮는다): w·h = 기사 크기. */
  flash(cam: Camera, x: number, z: number, w: number, h: number): void {
    this.flashMesh.visible = true; this.flashMesh.position.set(x, h * 0.5, -z); this.flashMesh.quaternion.copy(cam.quaternion); this.flashMesh.scale.set(Math.max(w, h) * 1.25, Math.max(w, h) * 1.25, 1);
  }
  end(): void {
    this.body.count = this.nb; this.body.instanceMatrix.needsUpdate = true; if (this.body.instanceColor) this.body.instanceColor.needsUpdate = true;
    [this.rings, this.thick, this.wedges, this.discs].forEach((m, k) => { m.count = this.n[k]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
  }
}

// 아레나 «노리는 선»·«지키는 선»(v0 화면 2단계 — 지시서 3-3 · 경험 대장 2-7 R-1): 바닥에 눕힌 선.
//   노리는 선 = 기사 → 지금 표적(실선 + 끝 화살촉 — 아군 파랑 · 적 빨강, 반투명) · 지키는 선 = 보호 기사 ↔ 지키는 아군(점선 — 모양이 달라 노리는 선과 헷갈리지 않게) ·
//   고리 = 판단 보기로 고른 기사·후보 표시.
// 수가 적어도 ★10 대로 인스턴스 넷(선 토막 · 화살촉 · 점 · 고리 = 그리기 호출 4). 표현 층 — 좌표는 유니티(시뮬) 좌표로 받아 여기서 z 를 뒤집는다(★8).
// 프레임마다 begin → arrow·dotted·ring … → end. 색은 인스턴스마다(팀 색), 투명도는 종류마다 하나(setOpacity).
import { BufferAttribute, BufferGeometry, CircleGeometry, Color, DoubleSide, InstancedBufferAttribute, InstancedMesh, MeshBasicMaterial, Object3D, PlaneGeometry, RingGeometry, type Scene } from 'three';

/** 선 테두리 색(어두운 풀색) */
const RIM = 0x0d140c;

function instanced(scene: Scene, geo: BufferGeometry, cap: number, opacity: number): InstancedMesh {
  const mesh = new InstancedMesh(geo, new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity, depthWrite: false, side: DoubleSide }), cap);
  mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(cap * 3), 3);
  mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.count = 0; scene.add(mesh);
  return mesh;
}

export class IntentLines {
  readonly segs: InstancedMesh; readonly heads: InstancedMesh; readonly dots: InstancedMesh; readonly rings: InstancedMesh;
  private nS = 0; private nH = 0; private nD = 0; private nR = 0; private nA = 0;
  private o = new Object3D(); private c = new Color();
  constructor(scene: Scene, cap = 64) {
    const seg = new PlaneGeometry(1, 1); seg.translate(0.5, 0, 0);
    const tri = new BufferGeometry(); tri.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, -1, 0.5, 0, -1, -0.5, 0]), 3));
    this.segs = instanced(scene, seg, cap, 0.6);
    this.heads = instanced(scene, tri, cap, 0.8);
    this.dots = instanced(scene, new CircleGeometry(0.5, 12), cap * 8, 0.85);
    this.rings = instanced(scene, new RingGeometry(0.4, 0.5, 32), 16, 0.95);
    this.o.rotation.order = 'YXZ';
  }
  /** 지금 그린 수(시험용): 노리는 선 · 지키는 선 점 · 고리. */
  get counts(): { lines: number; dots: number; rings: number } { return { lines: this.nA, dots: this.nD, rings: this.nR }; }
  setOpacity(line: number, head: number, dot: number): void {
    (this.segs.material as MeshBasicMaterial).opacity = line; (this.heads.material as MeshBasicMaterial).opacity = head; (this.dots.material as MeshBasicMaterial).opacity = dot;
  }
  begin(): void { this.nS = this.nH = this.nD = this.nR = this.nA = 0; }
  private put(m: InstancedMesh, i: number, x: number, y: number, z: number, yaw: number, sx: number, sy: number, color: number): void {
    this.o.position.set(x, y, -z); this.o.rotation.set(-Math.PI / 2, yaw, 0); this.o.scale.set(sx, sy, 1); this.o.updateMatrix();
    m.setMatrixAt(i, this.o.matrix); m.setColorAt(i, this.c.setHex(color));
  }
  /** 실선 + 끝 화살촉: (x0,z0) → (x1,z1) · width = 선 폭 · head = 화살촉 길이(0 = 없음) · rim = 어두운 테두리 두께(밝은 바닥에서도 읽히게 — 먼저 그린 어두운 선 위에 색 선). 아주 짧으면 안 그림. */
  arrow(x0: number, z0: number, x1: number, z1: number, color: number, width: number, head: number, rim = 0): void {
    const dx = x1 - x0, dz = z1 - z0, len = Math.sqrt(dx * dx + dz * dz); if (len < 0.05) return;
    const yaw = Math.atan2(dz, dx), body = Math.max(0.01, len - head * 0.8), cap = this.segs.instanceMatrix.count - 1;
    if (this.nS >= cap || this.nH >= cap) return;
    this.nA++;
    if (rim > 0) this.put(this.segs, this.nS++, x0, 0.045, z0, yaw, body, width + rim, RIM);
    this.put(this.segs, this.nS++, x0, 0.045, z0, yaw, body, width, color);
    if (head <= 0) return;
    if (rim > 0) this.put(this.heads, this.nH++, x1 + Math.cos(yaw) * rim * 0.6, 0.047, z1 + Math.sin(yaw) * rim * 0.6, yaw, head + rim * 1.6, (head + rim * 1.6) * 0.9, RIM);
    this.put(this.heads, this.nH++, x1, 0.047, z1, yaw, head, head * 0.9, color);
  }
  /** 점선: 지름 dot 의 점을 gap 간격으로(양 끝 조금 비움). */
  dotted(x0: number, z0: number, x1: number, z1: number, color: number, dot: number, gap: number): void {
    const dx = x1 - x0, dz = z1 - z0, len = Math.sqrt(dx * dx + dz * dz); if (len < gap) return;
    const n = Math.floor(len / gap);
    for (let i = 1; i <= n; i++) {
      if (this.nD >= this.dots.instanceMatrix.count) return;
      const t = i / (n + 1); this.put(this.dots, this.nD++, x0 + dx * t, 0.046, z0 + dz * t, 0, dot, dot, color);
    }
  }
  /** 바닥 점 하나(지름 d) — 발자취([전투] 다듬기 2026-11-16). */
  dot(x: number, z: number, d: number, color: number): void {
    if (this.nD < this.dots.instanceMatrix.count) this.put(this.dots, this.nD++, x, 0.044, z, 0, d, d, color);
  }
  /** 바닥 고리(지름 d). */
  ring(x: number, z: number, d: number, color: number): void {
    if (this.nR < this.rings.instanceMatrix.count) this.put(this.rings, this.nR++, x, 0.05, z, 0, d, d, color);
  }
  end(): void {
    for (const [m, n] of [[this.segs, this.nS], [this.heads, this.nH], [this.dots, this.nD], [this.rings, this.nR]] as [InstancedMesh, number][]) {
      m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}

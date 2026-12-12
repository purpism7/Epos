// 바닥 표시 — 그림자 원판(전 유닛, 인스턴싱 1번), 발밑 고리(지휘관·부관·적 기사), 조준 고리·범위 고리, 착탄 파동.
// 표현 전용: 시뮬 상태를 읽어 그리기만 한다. 좌표는 유니티(시뮬) 좌표로 받아 여기서 z 를 뒤집는다.
import { BoxGeometry, CircleGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, Scene, ShaderMaterial, Vector3 } from 'three';

const DECAL_VERT = /* glsl */`
  attribute vec3 iPos; attribute float iScale;
  varying vec2 vUv;
  void main() { vUv = uv; vec3 p = vec3(position.x * iScale, 0.0, -position.y * iScale * 0.6) + iPos; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`;
const DECAL_FRAG = /* glsl */`
  varying vec2 vUv; uniform float uAlpha;
  void main() { float d = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0, 0.55, d) * uAlpha; if (a < 0.01) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, a); }`;

export class Shadows {
  readonly mesh: InstancedMesh; private pos: InstancedBufferAttribute; private scale: InstancedBufferAttribute;
  constructor(capacity: number) {
    const geo = new CircleGeometry(0.5, 16);
    this.pos = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3); this.scale = new InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.pos.setUsage(35048); this.scale.setUsage(35048);
    geo.setAttribute('iPos', this.pos); geo.setAttribute('iScale', this.scale);
    const mat = new ShaderMaterial({ vertexShader: DECAL_VERT, fragmentShader: DECAL_FRAG, uniforms: { uAlpha: { value: 0.32 } }, transparent: true, depthWrite: false });
    this.mesh = new InstancedMesh(geo, mat, capacity); this.mesh.frustumCulled = false; this.mesh.renderOrder = -1;
    const id = new Matrix4(); for (let i = 0; i < capacity; i++) this.mesh.setMatrixAt(i, id); this.mesh.count = 0;
  }
  set(i: number, x: number, z: number, r: number): void { this.pos.setXYZ(i, x, 0.012, -z); this.scale.setX(i, r); }
  commit(n: number): void { this.mesh.count = n; for (const a of [this.pos, this.scale]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } }
}

/** 바닥에 눕힌 고리 하나(지름 1 기준). */
function ring(color: number, inner = 0.42, opacity = 0.9): Mesh {
  const m = new Mesh(new RingGeometry(inner, 0.5, 48), new MeshBasicMaterial({ color, transparent: true, opacity, side: DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = 1; m.visible = false; return m;
}
function disc(color: number, opacity: number): Mesh {
  const m = new Mesh(new CircleGeometry(0.5, 48), new MeshBasicMaterial({ color, transparent: true, opacity, side: DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = 0; m.visible = false; return m;
}

export class GroundMarks {
  readonly aim = ring(0xffd34d, 0.46);              // 조준점(효과 반경)
  readonly aimFill = disc(0xffd34d, 0.16);
  readonly reach = ring(0xffffff, 0.485, 0.35);     // 명령을 받는 반경(지휘관 둘레) 또는 사거리
  readonly depTarget = ring(0xff5050, 0.4, 0.9);    // 부관 공격 대상(파견 — 2단계)
  readonly depEscort = ring(0xb48cff, 0.45, 0.7);   // 부관 호위 부대(파견 — 2단계)
  readonly depSel = ring(0xb48cff, 0.4, 0.95);      // R 모드: 선택된 부관
  readonly preview = ring(0xffffff, 0.42, 0.8);     // R 모드: 찍으면 무엇이 될지 미리보기(적 빨강·아군 보라·지휘관 금색)
  readonly flankTarget = ring(0xff8a3a, 0.44, 0.85);   // 우회 목표(위협받는 아군 후열 분대) — 정지 중 전술 정보(Round 21 B, 주황)
  readonly feet: Mesh[] = [];
  private pulses: { m: Mesh; t: number; dur: number; size: number }[] = [];
  /** 지금 보이는 바닥 표시 수(고리·원판·발밑 고리·파동 — 시험용). */
  get visibleCount(): number { let n = 0; for (const m of [this.aim, this.aimFill, this.reach, this.depTarget, this.depEscort, this.depSel, this.preview, this.flankTarget, ...this.feet]) if (m.visible) n++; return n + this.pulses.length; }
  private scene: Scene;
  constructor(scene: Scene) { this.scene = scene; scene.add(this.aim, this.aimFill, this.reach, this.depTarget, this.depEscort, this.depSel, this.preview, this.flankTarget); }
  place(m: Mesh, x: number, z: number, diameter: number, y = 0.02): void { m.visible = true; m.position.set(x, y, -z); m.scale.set(diameter, diameter, diameter); }
  hide(...ms: Mesh[]): void { for (const m of ms) m.visible = false; }
  tint(m: Mesh, color: number): void { (m.material as MeshBasicMaterial).color.setHex(color); }
  opacity(m: Mesh, o: number): void { (m.material as MeshBasicMaterial).opacity = o; }
  footRing(i: number, color: number): Mesh { while (this.feet.length <= i) { const r = ring(0xffffff, 0.38, 0.85); this.scene.add(r); this.feet.push(r); } const r = this.feet[i]; (r.material as MeshBasicMaterial).color.setHex(color); return r; }
  private pools = new Map<string, Mesh[]>();
  /** 같은 종류 고리를 부관마다 하나씩(스파이크 r-multi) — k 번째. k=0 은 기존 단일 메시(depTarget·depEscort) 그대로라 옛 시험·화면이 그대로다. 프레임 시작에 hidePooled 로 숨기고 place 가 다시 켠다. */
  pooled(key: 'depTarget' | 'depEscort', k: number): Mesh {
    let p = this.pools.get(key); if (!p) { p = [this[key]]; this.pools.set(key, p); }
    while (p.length <= k) { const base = this[key].material as MeshBasicMaterial, m = ring(base.color.getHex(), (this[key].geometry as RingGeometry).parameters.innerRadius, base.opacity); this.scene.add(m); p.push(m); }
    return p[k];
  }
  hidePooled(): void { for (const p of this.pools.values()) for (let i = 1; i < p.length; i++) p[i].visible = false; }
  /** 퍼지는 파동(전법 확정·전용기 착탄). 표현 시계로 움직인다(정지 중에도 끝까지 재생). */
  pulse(x: number, z: number, size: number, color: number, dur = 0.45): void {
    const m = ring(color, 0.4, 0.9); this.scene.add(m); this.place(m, x, z, size * 0.3, 0.03); this.pulses.push({ m, t: 0, dur, size });
  }
  update(realDt: number): void {
    for (const p of this.pulses) { p.t += realDt; const k = Math.min(1, p.t / p.dur); const s = p.size * (0.3 + 0.7 * k); p.m.scale.set(s, s, s); (p.m.material as MeshBasicMaterial).opacity = 0.9 * (1 - k); }
    for (const p of this.pulses) if (p.t >= p.dur) { this.scene.remove(p.m); p.m.geometry.dispose(); (p.m.material as MeshBasicMaterial).dispose(); }
    this.pulses = this.pulses.filter(p => p.t < p.dur);
  }
}

/** 깃발 — 명령 목적지(병사 이동·부관 파견)와 통솔 표시. 미리 만든 묶음을 다시 쓴다(★10 — 수가 적어 묶음당 메시 3개).
 *  유니티 좌표로 받아 z 를 뒤집는다. 프레임마다 begin → put … → end. */
export class Flags {
  private pool: { g: Group; cloth: Mesh; base: Mesh }[] = [];
  private n = 0;
  private scene: Scene;
  constructor(scene: Scene) { this.scene = scene; }
  begin(): void { this.n = 0; }
  /** 지금 보이는 깃발 수(시험용). */
  get count(): number { return this.n; }
  /** 깃발 하나. color = 천 색 · opacity = 미리보기는 옅게 · scale = 크기 · sway = 천 흔들림(실제 시간 값). */
  put(x: number, z: number, color: number, opacity = 1, scale = 1, sway = 0, y = 0): void {
    if (this.n >= this.pool.length) {
      const g = new Group();
      const pole = new Mesh(new BoxGeometry(0.06, 1.6, 0.06), new MeshBasicMaterial({ color: 0x3a2a1a, transparent: true }));
      pole.position.y = 0.8;
      const cloth = new Mesh(new PlaneGeometry(0.85, 0.52), new MeshBasicMaterial({ color: 0xffffff, side: DoubleSide, transparent: true }));
      cloth.position.set(0.45, 1.32, 0); cloth.rotation.order = 'YXZ'; cloth.rotation.x = -0.9;   // 위에서 내려다보는 카메라(64°)에 납작하게 안 보이게 천을 카메라 쪽으로 기울임
      const base = ring(0xffffff, 0.36, 0.8); base.visible = true; base.scale.set(0.9, 0.9, 0.9); base.position.y = 0.02;
      g.add(pole, cloth, base); this.scene.add(g); this.pool.push({ g, cloth, base });
    }
    const f = this.pool[this.n++];
    f.g.visible = true; f.g.position.set(x, y, -z); f.g.scale.setScalar(scale);
    const cm = f.cloth.material as MeshBasicMaterial, bm = f.base.material as MeshBasicMaterial, pm = (f.g.children[0] as Mesh).material as MeshBasicMaterial;
    cm.color.setHex(color); cm.opacity = opacity; bm.color.setHex(color); bm.opacity = 0.85 * opacity; pm.opacity = opacity;
    f.cloth.rotation.y = sway;
  }
  end(): void { for (let i = this.n; i < this.pool.length; i++) this.pool[i].g.visible = false; }
}

/** 바닥에 눕힌 띠(연결선) — R 부관 명령 모드에서 «부관 → 파견 대상» 관계를 보여 준다(1px 선은 안 보여서 납작한 띠). 미리 만든 것을 다시 쓴다. */
export class Links {
  private pool: Mesh[] = []; private n = 0; private scene: Scene;
  constructor(scene: Scene) { this.scene = scene; }
  begin(): void { this.n = 0; }
  /** 지금 보이는 띠 수(시험용). */
  get count(): number { return this.n; }
  put(x0: number, z0: number, x1: number, z1: number, color: number, opacity = 0.8, width = 0.09): void {
    const dx = x1 - x0, dz = z1 - z0, len = Math.sqrt(dx * dx + dz * dz); if (len < 0.05) return;
    if (this.n >= this.pool.length) { const m = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: DoubleSide })); m.rotation.order = 'YXZ'; m.renderOrder = 1; this.scene.add(m); this.pool.push(m); }
    const m = this.pool[this.n++], mat = m.material as MeshBasicMaterial;
    m.visible = true; m.position.set((x0 + x1) / 2, 0.035, -(z0 + z1) / 2);
    m.rotation.set(-Math.PI / 2, Math.atan2(dz, dx), 0);   // YXZ: 띠의 길이축 X → (cos θ, 0, −sin θ) = 유니티 (dx, dz) 의 three 방향 (dx, 0, −dz)
    m.scale.set(len, width, 1); mat.color.setHex(color); mat.opacity = opacity;
  }
  end(): void { for (let i = this.n; i < this.pool.length; i++) this.pool[i].visible = false; }
}


/** 강공격 예고 — 바닥 부채꼴(제제 지휘 경험 개편 4·5단계). 범위 전체(옅게) + 예비동작 진행만큼 안에서부터 차오르는 면 + 테두리.
 *  방향·범위·진행은 시뮬 상태(예비동작 남은 틱·고정된 조준점)를 읽기만 한다 — 실제 판정 모양과 같게 그린다(사거리 + 반경). */
export class Cones {
  private pool: { area: Mesh; grow: Mesh; edge: Mesh; rim: Mesh; half: number }[] = []; private n = 0; private scene: Scene;
  constructor(scene: Scene) { this.scene = scene; }
  begin(): void { this.n = 0; }
  /** 지금 보이는 예고 수(시험용). */
  get count(): number { return this.n; }
  /** x·z = 원점 · dx·dz = 방향 · range = 반지름 · half = 반각(라디안) · progress = 0~1 · strength = 진하기(적 1, 아군 옅게). */
  put(x: number, z: number, dx: number, dz: number, range: number, half: number, color: number, progress: number, strength = 1, rim = false): void {   // rim = 어두운 테두리(밝은 색 부채꼴이 밝은 바닥에서도 읽히게 — 제제 지시 2026-10-13 4절)
    if (this.n >= this.pool.length) {
      const mk = (o: number) => { const m = new Mesh(new CircleGeometry(1, 8), new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, side: DoubleSide, depthWrite: false })); m.rotation.order = 'YXZ'; m.renderOrder = 1; m.visible = false; this.scene.add(m); return m; };
      this.pool.push({ area: mk(0.14), grow: mk(0.32), edge: mk(0.9), rim: mk(0.7), half: -1 });
    }
    const c = this.pool[this.n++];
    if (Math.abs(c.half - half) > 1e-3) {   // 각도가 바뀌면 모양을 다시 만든다(무기마다 한 번)
      c.half = half;
      for (const m of [c.area, c.grow]) { m.geometry.dispose(); m.geometry = new CircleGeometry(1, 40, -half, half * 2); }
      c.edge.geometry.dispose(); c.edge.geometry = new RingGeometry(0.94, 1, 40, 1, -half, half * 2);
      c.rim.geometry.dispose(); c.rim.geometry = new RingGeometry(1.0, 1.045, 40, 1, -half, half * 2);
    }
    const yaw = Math.atan2(dz, dx), p = Math.min(1, Math.max(0, progress));
    for (const [m, s, y, o] of [[c.area, range, 0.026, 0.14], [c.grow, range * Math.max(0.04, p), 0.028, 0.18 + 0.27 * p], [c.edge, range, 0.03, 0.55 + 0.4 * p]] as [Mesh, number, number, number][]) {
      m.visible = true; m.position.set(x, y, -z); m.rotation.set(-Math.PI / 2, yaw, 0); m.scale.set(s, s, s);
      const mat = m.material as MeshBasicMaterial; mat.color.setHex(color); mat.opacity = o * strength;
    }
    c.rim.visible = rim; if (rim) { c.rim.position.set(x, 0.029, -z); c.rim.rotation.set(-Math.PI / 2, yaw, 0); c.rim.scale.set(range, range, range); const mat = c.rim.material as MeshBasicMaterial; mat.color.setHex(0x2a1e10); mat.opacity = (0.45 + 0.3 * p) * strength; }
  }
  end(): void { for (let i = this.n; i < this.pool.length; i++) { const c = this.pool[i]; c.area.visible = c.grow.visible = c.edge.visible = c.rim.visible = false; } }
}

/** 선 판정 예고·경로 띠(Round 13 장창): 원점에서 방향으로 길이 len · 폭 width 의 직사각형 — 범위 전체(옅게) + 진행만큼 원점부터 차오르는 면 + 어두운 테두리. Cones 와 같은 쓰임(begin → put … → end). */
export class Bands {
  private pool: { area: Mesh; grow: Mesh; rim: Mesh }[] = []; private n = 0; private scene: Scene;
  constructor(scene: Scene) { this.scene = scene; }
  begin(): void { this.n = 0; }
  get count(): number { return this.n; }
  /** x·z = 원점 · dx·dz = 방향 · len = 길이 · width = 전체 폭 · progress 0~1 · strength = 진하기 · rim = 어두운 테두리. */
  put(x: number, z: number, dx: number, dz: number, len: number, width: number, color: number, progress: number, strength = 1, rim = false): void {
    if (this.n >= this.pool.length) {
      const mk = (o: number) => { const g = new PlaneGeometry(1, 1); g.translate(0.5, 0, 0); const m = new Mesh(g, new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, side: DoubleSide, depthWrite: false })); m.rotation.order = 'YXZ'; m.renderOrder = 1; m.visible = false; this.scene.add(m); return m; };
      this.pool.push({ area: mk(0.14), grow: mk(0.32), rim: mk(0.6) });
    }
    const c = this.pool[this.n++], yaw = Math.atan2(dz, dx), p = Math.min(1, Math.max(0, progress));
    for (const [m, l, wd, y, o] of [[c.rim, len + 0.06, width + 0.12, 0.026, rim ? 0.55 + 0.3 * p : 0], [c.area, len, width, 0.028, 0.16], [c.grow, len * Math.max(0.04, p), width, 0.03, 0.2 + 0.3 * p]] as [Mesh, number, number, number, number][]) {
      m.visible = o > 0; m.position.set(x, y, -z); m.rotation.set(-Math.PI / 2, yaw, 0); m.scale.set(l, wd, 1);
      const mat = m.material as MeshBasicMaterial; mat.color.setHex(m === c.rim ? 0x2a1e10 : color); mat.opacity = o * strength;
    }
  }
  end(): void { for (let i = this.n; i < this.pool.length; i++) { const c = this.pool[i]; c.area.visible = c.grow.visible = c.rim.visible = false; } }
}

/** 작은 바닥 점·고리 여럿(인스턴싱 1번) — 이동 미리보기 발자국(ghost)·선택 병사 발밑 고리(밤 작업 후보). 유니티 좌표 → z 뒤집기. 프레임마다 begin → put … → end. */
export class Dots {
  readonly mesh: InstancedMesh; private n = 0; private m = new Matrix4();
  constructor(scene: Scene, capacity: number, color: number, ring: boolean, opacity = 0.8) {
    const geo = ring ? new RingGeometry(0.3, 0.5, 20) : new CircleGeometry(0.5, 14);   // 고리 두께 0.2(지름 1 기준) — 명령 모드 줌아웃에서도 2px 넘게
    this.mesh = new InstancedMesh(geo, new MeshBasicMaterial({ color, transparent: true, opacity, side: DoubleSide, depthWrite: false }), capacity);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.count = 0; scene.add(this.mesh);
  }
  get count(): number { return this.n; }
  begin(): void { this.n = 0; }
  put(x: number, z: number, diameter: number): void {
    if (this.n >= this.mesh.instanceMatrix.count) return;
    this.m.makeRotationX(-Math.PI / 2); this.m.scale(new Vector3(diameter, diameter, 1)); this.m.setPosition(x, 0.025, -z);
    this.mesh.setMatrixAt(this.n++, this.m);
  }
  end(): void { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; }
}

/** 착탄 경고(Round 26 PART E, 제제 확정 디자인): 바깥 원 = 실제 피해 범위(고정) · 안쪽 채움 = 착탄까지 진행률(0 → 100%, 반지름이 커진다). 발사 순간 나타나 착탄에 사라진다.
 *  색 = 진영(적 파이어볼 빨강 · 아군 파랑, 판정은 같다). 미리 만든 묶음을 다시 쓴다. 유니티 좌표 → z 뒤집기. 프레임마다 begin → put … → end. */
export class Warnings {
  private pool: { outer: Mesh; inner: Mesh; rim: Mesh }[] = []; private n = 0; private scene: Scene;
  constructor(scene: Scene) { this.scene = scene; }
  begin(): void { this.n = 0; }
  /** 지금 보이는 경고 수(시험용). */
  get count(): number { return this.n; }
  put(x: number, z: number, radius: number, progress: number, color: number, strength = 1): void {
    if (this.n >= this.pool.length) { const outer = ring(0xffffff, 0.46, 0.9), inner = disc(0xffffff, 0.3), rim = ring(0xffffff, 0.49, 0.6); this.scene.add(outer, inner, rim); this.pool.push({ outer, inner, rim }); }
    const w = this.pool[this.n++], p = Math.min(1, Math.max(0, progress)), d = radius * 2;
    this.place(w.outer, x, z, d, 0.031); this.place(w.inner, x, z, Math.max(0.05, d * p), 0.029); this.place(w.rim, x, z, d * 1.06, 0.028);
    (w.outer.material as MeshBasicMaterial).color.setHex(color); (w.outer.material as MeshBasicMaterial).opacity = (0.75 + 0.2 * p) * strength;
    (w.inner.material as MeshBasicMaterial).color.setHex(color); (w.inner.material as MeshBasicMaterial).opacity = (0.22 + 0.2 * p) * strength;
    (w.rim.material as MeshBasicMaterial).color.setHex(0x2a1e10); (w.rim.material as MeshBasicMaterial).opacity = 0.45 * strength;   // 어두운 테두리(밝은 바닥에서도 읽히게 — 예고 부채꼴과 같은 방식)
  }
  private place(m: Mesh, x: number, z: number, diameter: number, y: number): void { m.visible = true; m.position.set(x, y, -z); m.scale.set(diameter, diameter, diameter); }
  end(): void { for (let i = this.n; i < this.pool.length; i++) { const w = this.pool[i]; w.outer.visible = w.inner.visible = w.rim.visible = false; } }
}

// 게임 쥬스 그림(v0 화면 10단계 2026-11-06): ⑥ 파편(Debris — 맞은 자리에서 튀는 작은 조각) · ⑦ 쇼크웨이브(Shockwaves — 맞은 자리에서 퍼지는 둥근 파동, 셰이더 재질).
// 표현 층 — 시뮬을 모른다. 좌표는 유니티(시뮬) 좌표로 받아 여기서 z 를 뒤집는다(★8). 시각은 «화면 시계»(게임 층이 넘기는 초 — 결정타 슬로 동안 느리게 흐른다).
// 수가 많은 파편은 인스턴스 하나(★10 — 그리기 호출 1) · 파동은 한꺼번에 몇 개뿐이라 미리 만든 풀(메시 12개 — 새로 만들지 않는다).
// 쇼크웨이브는 화면 전체 후처리 패스가 아니다(무거움) — 카메라를 보는 네모 한 장에 고리를 그리는 셰이더: 밝은 앞 가장자리 + 바로 뒤의 어두운 띠(굴절처럼 보이는 명암) + 옅은 뒤 물결.
import { BoxGeometry, Color, InstancedBufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial, NormalBlending, Object3D, PlaneGeometry, ShaderMaterial, type Quaternion, type Scene } from 'three';

/** 파편 한 번의 모양: 사라지기까지(초) · 옆으로·위로 튀는 빠르기 · 떨어지는 힘 · 조각 크기 · 색 */
export type DebrisLook = { lifeSec: number; speed: number; up: number; gravity: number; size: number; color: number };
type Part = { x: number; y: number; z: number; vx: number; vy: number; vz: number; born: number; life: number; size: number; spin: number; r: number; g: number; b: number };

export class Debris {
  readonly mesh: InstancedMesh;
  private parts: Part[] = [];
  private o = new Object3D(); private c = new Color();
  readonly cap: number;
  constructor(scene: Scene, cap = 320) {
    this.cap = cap;
    this.mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: 0xffffff }), cap);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = 3; this.mesh.name = 'juice-debris';
    scene.add(this.mesh);
  }
  /** 지금 날고 있는 조각 수(시험용) */
  get active(): number { return this.parts.length; }
  /** 한 번 터뜨리기: (x, z) 높이 h 에서 n 조각 — 방향·빠르기·크기는 rnd(0~1 표현용 난수)로 흩는다. now = 화면 시계(초). */
  burst(x: number, z: number, h: number, n: number, look: DebrisLook, rnd: () => number, now: number): void {
    this.c.setHex(look.color);
    for (let i = 0; i < n; i++) {
      if (this.parts.length >= this.cap) this.parts.shift();
      const a = rnd() * Math.PI * 2, sp = look.speed * (0.45 + 0.75 * rnd()), tone = 0.75 + 0.25 * rnd();
      this.parts.push({
        x, y: h * (0.6 + 0.6 * rnd()), z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: look.up * (0.5 + 0.8 * rnd()),
        born: now, life: look.lifeSec * (0.7 + 0.5 * rnd()), size: look.size * (0.6 + 0.8 * rnd()), spin: (rnd() * 2 - 1) * 14,
        r: this.c.r * tone, g: this.c.g * tone, b: this.c.b * tone,
      });
    }
  }
  /** 화면 시계에 맞춰 조각을 옮긴다(포물선 · 땅에 닿으면 멈춤 · 끝으로 갈수록 작아짐). gravity = 떨어지는 힘. */
  update(now: number, gravity: number): void {
    let n = 0;
    this.parts = this.parts.filter(p => now - p.born < p.life && now >= p.born);
    for (const p of this.parts) {
      const t = now - p.born, k = 1 - t / p.life;
      const y = Math.max(0.03, p.y + p.vy * t - 0.5 * gravity * t * t), s = p.size * Math.sqrt(Math.max(0, k));
      this.o.position.set(p.x + p.vx * t, y, -(p.z + p.vz * t)); this.o.rotation.set(p.spin * t, p.spin * t * 0.7, 0); this.o.scale.set(s, s, s); this.o.updateMatrix();
      this.mesh.setMatrixAt(n, this.o.matrix); this.mesh.setColorAt(n, this.c.setRGB(p.r, p.g, p.b)); n++;
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  clear(): void { this.parts = []; this.mesh.count = 0; }
}

const WAVE_VERT = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
/* uP = 진행(0 → 1) · uWidth = 고리 두께(반지름 대비) · uColor = 밝은 가장자리 색 · uAlpha = 진하기.
   r = 고리 반지름(빠르게 퍼지다 느려짐) · ring = 밝은 앞 가장자리(바깥은 날카롭게, 안쪽은 부드럽게) · dark = 바로 뒤의 어두운 띠 · tail = 옅은 뒤 물결. */
const WAVE_FRAG = /* glsl */`
  varying vec2 vUv;
  uniform float uP; uniform float uWidth; uniform vec3 uColor; uniform float uAlpha;
  void main() {
    float d = length(vUv * 2.0 - 1.0);
    float e = 1.0 - (1.0 - uP) * (1.0 - uP);
    float r = mix(0.1, 0.94, e);
    float w = uWidth * (1.0 - 0.45 * uP);
    float ring = smoothstep(r - w, r, d) * (1.0 - smoothstep(r, r + w * 0.3, d));
    float dark = smoothstep(r - w * 2.2, r - w, d) * (1.0 - smoothstep(r - w, r - w * 0.2, d));
    float tail = smoothstep(r - w * 4.0, r - w * 2.6, d) * (1.0 - smoothstep(r - w * 2.6, r - w * 1.8, d));
    float fade = (1.0 - uP) * (1.0 - uP);
    float a = (ring + dark * 0.4 + tail * 0.22) * fade * uAlpha;
    if (a < 0.004) discard;
    vec3 col = (uColor * (ring + tail * 0.22) + vec3(0.04, 0.06, 0.1) * dark * 0.4) / max(0.0001, ring + dark * 0.4 + tail * 0.22);
    gl_FragColor = vec4(col, min(1.0, a));
  }
`;

type Wave = { mesh: Mesh; mat: ShaderMaterial; born: number; sec: number; on: boolean };

export class Shockwaves {
  private pool: Wave[] = [];
  /** 지금까지 터뜨린 수(시험용) */
  spawned = 0;
  constructor(scene: Scene, cap = 12) {
    const geo = new PlaneGeometry(2, 2);
    for (let i = 0; i < cap; i++) {
      const mat = new ShaderMaterial({ vertexShader: WAVE_VERT, fragmentShader: WAVE_FRAG, uniforms: { uP: { value: 0 }, uWidth: { value: 0.2 }, uColor: { value: new Color(0xffffff) }, uAlpha: { value: 1 } }, transparent: true, depthWrite: false, depthTest: false, blending: NormalBlending });
      const mesh = new Mesh(geo, mat); mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.name = 'juice-shockwave';
      scene.add(mesh); this.pool.push({ mesh, mat, born: 0, sec: 1, on: false });
    }
  }
  /** 지금 퍼지고 있는 파동 수 · 그 가운데 가장 큰 반지름(시험용) */
  get active(): number { return this.pool.filter(w => w.on).length; }
  get maxRadius(): number { return this.pool.reduce((m, w) => (w.on ? Math.max(m, w.mesh.scale.x) : m), 0); }
  /** 파동 하나: (x, z) 높이 h 에서 반지름 radius 까지 sec 초 동안(화면 시계). 풀이 다 찼으면 가장 오래된 것을 다시 쓴다. */
  spawn(x: number, z: number, h: number, radius: number, sec: number, color: number, width: number, now: number): void {
    const w = this.pool.find(q => !q.on) ?? this.pool.reduce((a, b) => (a.born < b.born ? a : b));
    w.on = true; w.born = now; w.sec = Math.max(0.01, sec);
    w.mesh.position.set(x, h, -z); w.mesh.scale.set(radius, radius, 1); w.mesh.visible = true;
    (w.mat.uniforms.uColor.value as Color).setHex(color); w.mat.uniforms.uWidth.value = width; w.mat.uniforms.uP.value = 0;
    this.spawned++;
  }
  /** 화면 시계에 맞춰 퍼뜨리고, 네모를 카메라 쪽으로 돌린다(어디서 봐도 둥근 파동). */
  update(now: number, camera: Quaternion): void {
    for (const w of this.pool) {
      if (!w.on) continue;
      const p = (now - w.born) / w.sec;
      if (p >= 1 || p < 0) { w.on = false; w.mesh.visible = false; continue; }
      w.mat.uniforms.uP.value = p; w.mesh.quaternion.copy(camera);
    }
  }
  clear(): void { for (const w of this.pool) { w.on = false; w.mesh.visible = false; } }
}

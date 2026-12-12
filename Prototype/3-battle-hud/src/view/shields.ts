// 보호막(Round 10 → Round 11 수정, 제제 2026-10-20 «LoL 식 — 몸을 감싸는 반투명 막이 보여야»): 유닛을 감싸는 타원 셸 — InstancedMesh 하나(그리기 호출 1, ★10).
// Round 10 판이 안 보인 원인: 덧셈 혼합(additive) + 셰이딩 없는 기본 재질 → 밝은 풀밭 위에서 «균일한 연한 원»으로만 보였고, 가장자리가 없어 발밑 고리와 구별되지 않았다.
// Round 11: 자체 셰이더 — 가장자리(프레넬) 가 밝고 뚜렷하며 가운데는 거의 투명(몸·머리가 비침) · 위쪽에 옅은 광택 · 보통 혼합(normal) · 앞면만 · 깊이 쓰기 끔(겹쳐도 가리지 않음).
// 색은 진영과 무관하게 하늘색·청백색 공통(제제 결정). 유니티 좌표로 받아 z 를 뒤집는다(★8). 프레임마다 begin → put … → commit.
import { Color, DoubleSide, FrontSide, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
const QUAT0 = new Quaternion();
void DoubleSide; void Color;

const VERT = /* glsl */`
  attribute float iBright;
  varying float vRim; varying float vY; varying float vB;
  void main() {
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vec3 wn = normalize(mat3(modelMatrix) * (mat3(instanceMatrix) * normal));
    vec3 vd = normalize(cameraPosition - wp.xyz);
    vRim = 1.0 - clamp(abs(dot(wn, vd)), 0.0, 1.0);
    vY = position.y; vB = iBright;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const FRAG = /* glsl */`
  precision mediump float;
  uniform float uOpacity;
  varying float vRim; varying float vY; varying float vB;
  void main() {
    float rim = pow(vRim, 2.4);                                   // 가장자리 윤곽(프레넬)
    float top = smoothstep(0.35, 1.0, vY) * 0.22;                 // 위쪽 광택
    float a = (0.10 + 0.85 * rim + top) * uOpacity * min(1.6, vB);
    vec3 col = mix(vec3(0.50, 0.90, 1.0), vec3(0.95, 1.0, 1.0), rim) * min(1.6, vB);
    gl_FragColor = vec4(col, clamp(a, 0.0, 0.95));
  }`;

export class Shields {
  readonly mesh: InstancedMesh; private n = 0; private m = new Matrix4(); private p = new Vector3(); private s = new Vector3();
  private bright: InstancedBufferAttribute; readonly cap: number;
  constructor(capacity = 320) {
    this.cap = capacity;
    const geo = new SphereGeometry(1, 18, 12);
    this.bright = new InstancedBufferAttribute(new Float32Array(capacity).fill(1), 1); geo.setAttribute('iBright', this.bright);
    const mat = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uOpacity: { value: 1.0 } }, transparent: true, depthWrite: false, depthTest: true, side: FrontSide });
    this.mesh = new InstancedMesh(geo, mat, capacity);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = 3;
  }
  get count(): number { return this.n; }
  get material(): ShaderMaterial { return this.mesh.material as ShaderMaterial; }
  begin(): void { this.n = 0; }
  /** (x, y, z) 셸 가운데 · rx = 가로 반지름(몸 폭을 덮게) · ry = 세로 반지름(머리까지) · scale = 팽창/수축(1 = 평상) · bright = 밝기(1 = 평상, >1 흡수 번쩍, <1 소멸 중) */
  put(x: number, y: number, z: number, rx: number, ry: number, scale = 1, bright = 1): void {
    if (this.n >= this.cap) return;
    const k = Math.max(0.001, scale);
    this.m.compose(this.p.set(x, y, -z), QUAT0, this.s.set(rx * k, ry * k, rx * k)); this.mesh.setMatrixAt(this.n, this.m);
    this.bright.setX(this.n, Math.max(0, bright)); this.n++;
  }
  commit(): void { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; this.bright.needsUpdate = true; }
}

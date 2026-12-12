// 병사·기사 빌보드 — InstancedMesh 하나로 수백 명을 한 번에 그린다(그리기 호출 1).
// 발 기준 빌보드(배운 원리 1-13 «앞뒤 기준은 발 자리»): 발(바닥 점)을 화면 공간으로 옮긴 뒤 사각형을 화면에 평행하게 편다 → 그림은 늘 똑바로 보이고 깊이는 발 기준(2.5D 정렬이 자동).
// 투명 정렬 대신 알파 잘라내기(alphaTest) + 깊이 쓰기 — 인스턴스끼리 순서를 몰라도 겹침이 맞다.
// 인스턴스마다: 발 위치(유니티 좌표를 three 로 바꾼 것)·크기·팀 색·피격 번쩍·도형 칸·좌우 뒤집기·하이라이트.
import { CanvasTexture, Color, DoubleSide, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Vector3, type Texture } from 'three';

export const SHAPES = { soldier: 0, knight: 1, commander: 2, archer: 3, knightBare: 4, sorceress: 5, spearman: 6 } as const;   // spearman(Round 11) = 긴 창 실루엣   // knightBare = 그린 무기 없는 기사(3D 검·방패를 들 때) · sorceress = 뾰족 모자 + 구슬 지팡이(Round 26 임시 실루엣)
export type ShapeName = keyof typeof SHAPES;
const CELLS = 7;   // 도형 칸 수(가로 한 줄 아틀라스)

/** 그림 없이 도형 실루엣 아틀라스를 만든다(흰색 = 팀 색으로 물듦, 회색 = 그대로). */
export function makeShapeAtlas(): Texture {
  const S = 64, c = document.createElement('canvas'); c.width = S * CELLS; c.height = S;
  const g = c.getContext('2d')!;
  const body = (i: number, w: number, h: number, head: number, extra?: (x: number) => void) => {
    const x = i * S + S / 2;
    g.fillStyle = '#222'; g.beginPath(); g.ellipse(x, S - 3, w * 0.55, 3, 0, 0, Math.PI * 2); g.fill();            // 발밑 테두리
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - w / 2, S - h - 2, w, h, w * 0.35); g.fill();           // 몸(팀 색)
    g.fillStyle = '#f2d2b0'; g.beginPath(); g.arc(x, S - h - head * 0.6, head, 0, Math.PI * 2); g.fill();        // 머리
    g.lineWidth = 2; g.strokeStyle = '#111'; g.stroke(); g.beginPath(); g.roundRect(x - w / 2, S - h - 2, w, h, w * 0.35); g.stroke();
    extra?.(x);
  };
  body(0, 18, 24, 8, x => {   // 검·방패 병사(Round 11 제제 «막대기가 아니라 검으로, 방패 추가»): 오른손 짧은 검(날·코등이) + 왼손 둥근 방패 — 기사 장비보다 작고 단순. 표현만(판정·능력치 불변)
    g.fillStyle = '#6f8aa0'; g.beginPath(); g.arc(x - 12, S - 17, 6.5, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#2a3a48'; g.lineWidth = 1.5; g.stroke(); g.fillStyle = '#c9d6e2'; g.beginPath(); g.arc(x - 12, S - 17, 2, 0, Math.PI * 2); g.fill();   // 둥근 방패 + 돌기
    g.strokeStyle = '#e8ecf0'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x + 11, S - 33); g.lineTo(x + 11, S - 14); g.stroke();   // 검날
    g.strokeStyle = '#8a5a2a'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x + 7, S - 14); g.lineTo(x + 15, S - 14); g.stroke(); g.beginPath(); g.moveTo(x + 11, S - 14); g.lineTo(x + 11, S - 7); g.stroke();   // 코등이 + 손잡이
  });
  body(6, 18, 24, 8, x => {   // 창병(Round 11): 몸보다 훨씬 긴 가는 창대(갈색) + 끝의 뚜렷한 창날(밝은 쐐기) — 오른쪽(공격 방향)으로 살짝 기울여 앞을 가리킨다. 방패 없음
    g.strokeStyle = '#7a5a30'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(x + 8, S - 4); g.lineTo(x + 14, S - 50); g.stroke();
    g.fillStyle = '#e8ecf0'; g.beginPath(); g.moveTo(x + 14, S - 62); g.lineTo(x + 10.5, S - 49); g.lineTo(x + 17.5, S - 49); g.closePath(); g.fill(); g.strokeStyle = '#333'; g.lineWidth = 1; g.stroke();
  });
  body(1, 24, 30, 9, x => { g.fillStyle = '#9aa'; g.fillRect(x - 16, S - 30, 6, 16); g.strokeStyle = '#ddd'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 14, S - 44); g.lineTo(x + 14, S - 8); g.stroke(); });   // 기사: 방패+검
  body(2, 26, 34, 10, x => { g.fillStyle = '#ffd34d'; g.beginPath(); g.moveTo(x - 9, S - 52); g.lineTo(x - 5, S - 60); g.lineTo(x, S - 54); g.lineTo(x + 5, S - 60); g.lineTo(x + 9, S - 52); g.fill(); });   // 지휘관: 관
  body(4, 24, 30, 9);   // 기사(무기 없음) — 손에 3D 검·방패를 들 때 2D 무기가 겹치지 않게(적대검증)
  body(3, 16, 22, 8, x => {   // 궁병(Round 28 제제 «궁수가 활을 들고 있어야»): 몸 키만 한 큰 활(활대 갈색 + 활시위 밝은 선)을 앞(오른쪽)에 세워 든다 — 대기·이동·후퇴 중에도 보인다
    const cx = x + 11, cy = S - 19, R = 15, a0 = -1.3, a1 = 1.3;
    g.strokeStyle = '#8a5a2a'; g.lineWidth = 3.5; g.beginPath(); g.arc(cx, cy, R, a0, a1); g.stroke();
    g.strokeStyle = '#f4f0e0'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx + R * Math.cos(a0), cy + R * Math.sin(a0)); g.lineTo(cx + R * Math.cos(a1), cy + R * Math.sin(a1)); g.stroke();
    g.fillStyle = '#5a3a1a'; g.fillRect(cx + R - 2, cy - 4, 4, 8);   // 손잡이
  });
  body(5, 22, 30, 9, x => {   // 소서리스(Round 26): 검·방패와 다른 실루엣 — 뾰족 모자(어두운 보라) + 왼손 지팡이(끝에 주황 구슬) · 몸은 팀 색
    g.fillStyle = '#3a2a5a'; g.beginPath(); g.moveTo(x - 13, S - 43); g.lineTo(x + 2, S - 61); g.lineTo(x + 13, S - 43); g.closePath(); g.fill(); g.strokeStyle = '#111'; g.lineWidth = 1.5; g.stroke();
    g.strokeStyle = '#8a6a3a'; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 16, S - 46); g.lineTo(x - 16, S - 6); g.stroke(); g.fillStyle = '#ffb347'; g.beginPath(); g.arc(x - 16, S - 50, 4.5, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#111'; g.lineWidth = 1; g.stroke();
  });
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

/** 카드 초상(제제 2026-10-12 «부관 카드에 캐릭터 얼굴»): 아틀라스 칸의 머리·상체(위 40×40 텍셀)를 잘라 흰 몸을 팀 색으로 바꾼 작은 그림(data URL). 전장 그림 = 카드 그림 — 종류가 늘면 저절로 달라진다. */
export function makePortrait(atlas: HTMLCanvasElement, cell: number, color: string, out = 48): string {
  const S = atlas.height, c = document.createElement('canvas'); c.width = out; c.height = out; const g = c.getContext('2d')!;
  g.drawImage(atlas, cell * S + 12, 12, 40, 40, 0, 0, out, out);
  const [r, gg, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  const img = g.getImageData(0, 0, out, out), d = img.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0 && d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) { d[i] = r; d[i + 1] = gg; d[i + 2] = b; }   // 흰 몸만 팀 색(피부·테두리는 그대로)
  g.putImageData(img, 0, 0); return c.toDataURL();
}

/** 윤곽 마스크(제제 2026-10-12 «윤곽선도 보고 싶다» · 조사 1 발견 1): 아틀라스의 실루엣을 8방향으로 T 텍셀씩 밀어 찍은 «두꺼운 모양». 셰이더가 본체 밖·마스크 안 픽셀을 윤곽색으로 칠한다.
 *  1 텍셀 ≈ 화면 0.4px(거리 13) → 6 텍셀 ≈ 2.4px(명령 줌아웃에선 약 1.8px). 지휘관 관 위 여백(4 텍셀)은 살짝 잘림(지휘관은 윤곽 대상이 거의 안 됨). */
export function makeOutlineMask(atlas: HTMLCanvasElement, T = 6): Texture {
  const sil = document.createElement('canvas'); sil.width = atlas.width; sil.height = atlas.height;
  const gs = sil.getContext('2d')!; gs.drawImage(atlas, 0, 0); gs.globalCompositeOperation = 'source-in'; gs.fillStyle = '#fff'; gs.fillRect(0, 0, sil.width, sil.height);   // 흰 실루엣
  const c = document.createElement('canvas'); c.width = atlas.width; c.height = atlas.height;
  const g = c.getContext('2d')!;
  for (let dx = -T; dx <= T; dx++) for (let dy = -T; dy <= T; dy++) if (dx * dx + dy * dy <= T * T) g.drawImage(sil, dx, dy);   // 둥근 붓으로 두껍게
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

const VERT = /* glsl */`
  attribute vec3 iPos; attribute vec2 iSize; attribute vec3 iColor; attribute vec4 iFx; attribute float iDim; attribute float iTilt;   // iTilt = 발을 축으로 기울임(라디안, 화면 평면) — 그로기·패링 휘청임   // iFx = (번쩍 0~1, 도형 칸, 좌우 뒤집기 ±1, 하이라이트 0~1) · iDim = 밝기(1 = 원색, 정지 중 명령 못 받는 유닛은 낮춤)
  varying vec2 vUv; varying vec3 vColor; varying vec2 vFx; varying float vDim;
  uniform float uCells;
  void main() {
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    vec2 corner = vec2(position.x, position.y + 0.5);          // 사각형 (-0.5..0.5, 0..1) — 발이 아래 가운데
    vec2 sz = corner * iSize; float ct = cos(iTilt), stl = sin(iTilt);
    mv.xy += vec2(sz.x * ct - sz.y * stl, sz.x * stl + sz.y * ct);
    gl_Position = projectionMatrix * mv;
    float u = (iFx.z < 0.0) ? 1.0 - uv.x : uv.x;
    vUv = vec2((iFx.y + u) / uCells, uv.y);
    vColor = iColor; vFx = iFx.xw; vDim = iDim;
  }`;
const FRAG = /* glsl */`
  uniform sampler2D uAtlas; uniform sampler2D uMask; uniform vec3 uOutline; uniform float uOutlineOn;   // uMask = 두꺼운 실루엣, uOutline = 윤곽색(모드 색), uOutlineOn = 스위치
  varying vec2 vUv; varying vec3 vColor; varying vec2 vFx; varying float vDim;
  void main() {
    vec4 t = texture2D(uAtlas, vUv);
    if (t.a < 0.5) {   // 본체 밖: 강조(≥0.99)된 유닛이면 마스크 안을 윤곽색으로(그로기 0.5·고리 모드 0.35 는 윤곽 없음)
      if (uOutlineOn > 0.5 && vFx.y >= 0.99 && texture2D(uMask, vUv).a > 0.5) { gl_FragColor = vec4(uOutline, 1.0);
        #include <colorspace_fragment>
        return; }
      discard;
    }
    float white = step(0.97, min(t.r, min(t.g, t.b)));          // 흰 부분만 팀 색으로
    vec3 c = mix(t.rgb, vColor, white) * vDim;                   // 흐리기(피부·테두리까지 — 몸 색만 낮추면 안 보임)
    c = mix(c, vec3(1.0), vFx.x);                                // 피격 번쩍(흰색)
    c = mix(c, vec3(1.0, 0.85, 0.3), vFx.y * 0.55);             // 하이라이트(금색)
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;

export class Billboards {
  readonly mesh: InstancedMesh;
  private pos: InstancedBufferAttribute; private size: InstancedBufferAttribute; private color: InstancedBufferAttribute; private fx: InstancedBufferAttribute; private dim: InstancedBufferAttribute; private tilt: InstancedBufferAttribute;
  private tmp = new Vector3(); private mat: ShaderMaterial;
  /** 윤곽선 켜기·색(모드 색: Q 금 · R 보라). */
  setOutline(on: boolean, color: number): void { this.mat.uniforms.uOutlineOn.value = on ? 1 : 0; (this.mat.uniforms.uOutline.value as Color).setHex(color); }
  constructor(capacity: number, atlas: Texture) {
    const geo = new PlaneGeometry(1, 1);
    this.pos = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.size = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    this.color = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.fx = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.dim = new InstancedBufferAttribute(new Float32Array(capacity).fill(1), 1);
    this.tilt = new InstancedBufferAttribute(new Float32Array(capacity), 1);
    for (const a of [this.pos, this.size, this.color, this.fx, this.dim, this.tilt]) a.setUsage(35048 /* DynamicDrawUsage */);
    geo.setAttribute('iPos', this.pos); geo.setAttribute('iSize', this.size); geo.setAttribute('iColor', this.color); geo.setAttribute('iFx', this.fx); geo.setAttribute('iDim', this.dim); geo.setAttribute('iTilt', this.tilt);
    const mask = makeOutlineMask(atlas.image as HTMLCanvasElement);
    const mat = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uAtlas: { value: atlas }, uMask: { value: mask }, uCells: { value: CELLS }, uOutline: { value: new Color(0xffd34d) }, uOutlineOn: { value: 1 } }, side: DoubleSide });
    this.mat = mat;
    this.mesh = new InstancedMesh(geo, mat, capacity);
    this.mesh.frustumCulled = false;            // 발 위치를 셰이더가 정하므로 three 의 경계 상자는 의미 없음
    this.mesh.instanceMatrix.setUsage(35044);   // 인스턴스 행렬은 안 쓴다(단위 행렬 그대로)
    const id = new Matrix4(); for (let i = 0; i < capacity; i++) this.mesh.setMatrixAt(i, id);
    this.mesh.count = 0;
  }
  /** i번째 칸을 채운다. x·z 는 유니티(시뮬) 좌표 — 여기서 three 좌표로 바꾼다(z 뒤집기). */
  set(i: number, x: number, z: number, w: number, h: number, r: number, g: number, b: number, flash: number, shape: number, flip: number, highlight: number, lift = 0, dim = 1, tilt = 0): void {
    this.tmp.set(x, lift, -z);
    this.pos.setXYZ(i, this.tmp.x, this.tmp.y, this.tmp.z); this.size.setXY(i, w, h); this.color.setXYZ(i, r, g, b); this.fx.setXYZW(i, flash, shape, flip, highlight); this.dim.setX(i, dim); this.tilt.setX(i, tilt);
  }
  commit(count: number): void {
    this.mesh.count = count;
    for (const a of [this.pos, this.size, this.color, this.fx, this.dim, this.tilt]) { a.clearUpdateRanges(); a.addUpdateRange(0, count * a.itemSize); a.needsUpdate = true; }
  }
}

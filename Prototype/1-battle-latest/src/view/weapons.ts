// 기사 무기(검·방패) — 제제 무기 가시화 지시(2026-10-12): «저 기사는 검·방패를 쓴다 → 검을 크게 젖혔다 → 큰 공격이 온다 → 막거나 피한다 → 검이 휘둘러지는 순간 맞는다».
// 몸은 빌보드 그대로, 기사급 유닛 손에만 저폴리 3D 검·방패를 붙인다(Spine·외부 모델 없음). 표현 전용: 동작 단계·타격 틱은 시뮬(attackPose)이 정하고,
// 여기서는 그 단계·진행도를 무기 각도로 바꿔 그리기만 한다(weaponTransform — 순수 함수, Node 시험 가능).
// 계층: root(유닛 자리·바라보는 방향) → torso(강공격 때 몸 틀기) → swordPivot(오른손) → sword / shieldPivot(왼손) → shield. 휘두른 자국(trail)은 root 에 붙는다(부채꼴과 같은 중심).
// 좌표: 유니티(시뮬) 좌표로 받아 z 를 뒤집는다. 방향각 yaw = atan2(dz, dx)(유니티) — root.rotation.y 그대로(YXZ 아님, Y 하나라 순서 무관).
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshLambertMaterial, OctahedronGeometry, Scene, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** 무기 크기·손 위치 — 화면 수치(★7, 튜닝 창 «기사 무기» ⚡). 모두 가정값(제제 지시 23항). 크기는 읽히게 실제보다 크게. */
export type WeaponLook = { show: boolean; easeOut?: boolean;   // easeOut = 회복 단계 감속 곡선(Round 13, 화면만)
 scale: number; swordLen: number; shieldSize: number; shieldTilt: number; handHeight: number; handSide: number; handForward: number; arcMul: number; trail: boolean; trailOpacity: number; kind?: 'sword' | 'lance' };   // kind lance(Round 13) = 장창 모양(자루 + 잎 날), shieldSize 0 = 방패 안 그림   // shieldTilt = 방패 면을 하늘 쪽으로 젖히는 각(도) — 내려다보는 카메라에서 옆면만 보이지 않게
/** rules.json weapons.*.steps.*.motion 과 같은 모양(뷰는 sim 모듈을 값으로 가져오지 않는다). */
export type WeaponMotion = { kind: 'slash' | 'bash' | 'thrust'; fromDeg: number; toDeg: number; raiseDeg?: number; thrust?: number };   // thrust(Round 13 장창): 검(창)을 앞으로 내지름
/** 시뮬 attackPose() 결과를 옮겨 담은 것(없으면 rest). */
export type WeaponPoseIn = { phase: 'rest' | 'prep' | 'hold' | 'swing' | 'recover'; k: number; swing: number; motion: WeaponMotion | null; strong: boolean };
/** 무기 자세(라디안·유닛). yaw: 0 = 바라보는 방향, + = 방패 쪽(왼쪽), − = 검 쪽(오른쪽). raise: 검 끝을 드는 각. twist: 몸(무기 묶음) 틀기. */
export type WeaponXf = { yaw: number; raise: number; twist: number; shieldThrust: number; shieldYaw: number; trailOn: boolean; trailFrom: number; trailTo: number; swordThrust?: number };   // swordThrust(Round 13) = 검·창 손을 앞으로 내지른 거리(없음 = 0)

const D = Math.PI / 180;
export const REST = { yaw: -35 * D, raise: 12 * D, shieldYaw: 20 * D };
const TWIST = -22 * D;   // 강공격 준비 때 몸(무기 묶음)을 뒤로 트는 각
const ease = (k: number) => k * k * (3 - 2 * k);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** 동작 단계 → 무기 자세. 휘두르기(swing 0~1)는 타격 틱에 0.5 = 시작·끝 각의 한가운데(제제 확정 원칙: 무기 움직임 = 판정 순간). arcMul = 평타 각 배율(강공격엔 안 씀). */
export function weaponTransform(p: WeaponPoseIn, arcMul = 1): WeaponXf {
  const rest: WeaponXf = { yaw: REST.yaw, raise: REST.raise, twist: 0, shieldThrust: 0, shieldYaw: REST.shieldYaw, trailOn: false, trailFrom: 0, trailTo: 0 };
  const m = p.motion; if (p.phase === 'rest' || !m) return rest;
  const k = ease(Math.min(1, Math.max(0, p.k))), s = Math.min(1, Math.max(0, p.swing));
  if (m.kind === 'thrust') {   // 찌르기(Round 13 장창): 창끝을 노린 방향으로 모으며(준비) 뒤로 당겼다가 → 멈춤 → 타격 틱에 가장 멀리 내지름(swing 0.5) → 제자리
    const back = -0.18, out = m.thrust ?? 0.5, raise = (m.raiseDeg ?? 10) * D, tw = p.strong ? TWIST * 0.6 : 0, aim: WeaponXf = { ...rest, yaw: 0, raise, twist: tw, shieldYaw: 35 * D };
    if (p.phase === 'prep') return { ...aim, yaw: lerp(REST.yaw, 0, k), raise: lerp(REST.raise, raise, k), twist: lerp(0, tw, k), shieldYaw: lerp(REST.shieldYaw, 35 * D, k), swordThrust: lerp(0, back, k) };
    if (p.phase === 'hold') return { ...aim, swordThrust: back };
    if (p.phase === 'swing') return { ...aim, raise: lerp(raise, 0, Math.min(1, s * 2)), swordThrust: s < 0.5 ? lerp(back, out, ease(s * 2)) : lerp(out, out * 0.7, (s - 0.5) * 2) };
    return { ...aim, yaw: lerp(0, REST.yaw, k), raise: lerp(0, REST.raise, k), twist: lerp(tw, 0, k), shieldYaw: lerp(35 * D, REST.shieldYaw, k), swordThrust: lerp(out * 0.7, 0, k) };
  }
  if (m.kind === 'bash') {   // 방패 치기: 검은 옆으로 비키고 방패를 당겼다가(준비) 타격 틱에 가장 멀리 내지름
    const back = -0.12, out = m.thrust ?? 0.4, sw = { ...rest, yaw: -55 * D, raise: 22 * D, shieldYaw: 0 };
    if (p.phase === 'prep') return { ...sw, yaw: lerp(REST.yaw, sw.yaw, k), shieldYaw: lerp(REST.shieldYaw, 0, k), shieldThrust: lerp(0, back, k) };
    if (p.phase === 'hold') return { ...sw, shieldThrust: back };
    if (p.phase === 'swing') return { ...sw, shieldThrust: s < 0.5 ? lerp(back, out, ease(s * 2)) : out };
    return { ...sw, yaw: lerp(sw.yaw, REST.yaw, k), shieldYaw: lerp(0, REST.shieldYaw, k), shieldThrust: lerp(out, 0, k) };
  }
  const mul = p.strong ? 1 : arcMul, from = m.fromDeg * mul * D, to = m.toDeg * mul * D, raise = (m.raiseDeg ?? 10) * D, tw = p.strong ? TWIST : 0;
  const cross = !p.strong && from > 0 ? Math.sin(Math.PI * k) * 65 * D : 0;   // 되베기(시작 각이 방패 쪽): 준비 중 칼이 앞을 가로지르므로 그동안 칼끝을 들어 «지금 베는 것»처럼 안 보이게(적대검증)
  if (p.phase === 'prep') return { ...rest, yaw: lerp(REST.yaw, from, k), raise: Math.max(lerp(REST.raise, raise, k), cross), twist: lerp(0, tw, k), shieldYaw: lerp(REST.shieldYaw, 35 * D, k) };
  if (p.phase === 'hold') return { ...rest, yaw: from, raise, twist: tw, shieldYaw: 35 * D };
  if (p.phase === 'swing') { const e = ease(s), yaw = lerp(from, to, e); return { ...rest, yaw, raise: lerp(raise, 0, Math.min(1, s * 2)), twist: lerp(tw, -tw * 0.6, e), shieldYaw: lerp(35 * D, REST.shieldYaw, e), trailOn: true, trailFrom: from, trailTo: yaw }; }
  return { ...rest, yaw: lerp(to, REST.yaw, k), raise: lerp(0, REST.raise, k), twist: lerp(-tw * 0.6, 0, k), trailOn: false };
}

// ── 모양(저폴리, 정점 색) — 검: 끝이 좁아지는 날 · 코등이 · 손잡이 · 폼멜 / 방패: 원판 · 테두리 · 가운데 boss ──
function colored(g: BufferGeometry, hex: number): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g; const c = new Color(hex), n = geo.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new BufferAttribute(a, 3)); geo.deleteAttribute('uv'); return geo;
}
/** 검(길이 1 기준, 손 = 원점, 날은 +X): 날 0.09~1.0 끝으로 좁아짐 · 코등이 · 손잡이 · 폼멜. 날 넓은 면이 위를 보게(내려다보는 카메라에서 폭이 보이게). */
export function swordGeometry(): BufferGeometry {
  const blade = new BoxGeometry(0.9, 0.04, 0.18, 6, 1, 1); blade.translate(0.55, 0, 0);
  const p = blade.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), t = (x - 0.1) / 0.9; p.setZ(i, p.getZ(i) * (1 - 0.55 * t * t)); if (x > 0.99) p.setZ(i, 0); }   // 끝으로 갈수록 좁게, 끝은 뾰족
  const guard = new BoxGeometry(0.06, 0.07, 0.4); guard.translate(0.08, 0, 0);
  const grip = new CylinderGeometry(0.03, 0.03, 0.16, 6); grip.rotateZ(Math.PI / 2); grip.translate(-0.02, 0, 0);
  const pommel = new OctahedronGeometry(0.055); pommel.translate(-0.12, 0, 0);
  return mergeGeometries([colored(blade, 0xe4ebf2), colored(guard, 0xd2a63c), colored(grip, 0x5a3b22), colored(pommel, 0xd2a63c)]);
}
/** 장창(길이 1 기준, 손 = 원점, 날은 +X — Round 13): 긴 자루(갈색) · 잎 모양 날(끝 0.78~1.0) · 날 아래 띠. 날 넓은 면이 위를 보게. */
export function lanceGeometry(): BufferGeometry {
  const shaft = new CylinderGeometry(0.022, 0.026, 0.92, 6); shaft.rotateZ(Math.PI / 2); shaft.translate(0.32, 0, 0);
  const blade = new BoxGeometry(0.24, 0.03, 0.11, 6, 1, 1); blade.translate(0.88, 0, 0);
  const p = blade.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), t = (x - 0.76) / 0.24, wdt = t < 0.35 ? t / 0.35 : 1 - (t - 0.35) / 0.65; p.setZ(i, p.getZ(i) * Math.max(0.05, wdt)); }   // 잎 모양: 밑에서 넓어졌다 끝으로 뾰족
  const collar = new CylinderGeometry(0.04, 0.04, 0.05, 8); collar.rotateZ(Math.PI / 2); collar.translate(0.76, 0, 0);
  const butt = new CylinderGeometry(0.03, 0.03, 0.05, 6); butt.rotateZ(Math.PI / 2); butt.translate(-0.15, 0, 0);
  return mergeGeometries([colored(shaft, 0x6a4a2a), colored(blade, 0xe4ebf2), colored(collar, 0xd2a63c), colored(butt, 0x9aa3ad)]);
}
/** 방패(지름 1 기준, 면이 +X): 원판(팀 색) · 테두리 · 가운데 boss. */
export function shieldGeometry(face: number): BufferGeometry {
  const disc = new CylinderGeometry(0.5, 0.5, 0.07, 18); disc.rotateZ(Math.PI / 2);
  const rim = new CylinderGeometry(0.54, 0.54, 0.05, 18); rim.rotateZ(Math.PI / 2); rim.translate(-0.015, 0, 0);
  const boss = new SphereGeometry(0.14, 8, 6); boss.scale(0.6, 1, 1); boss.translate(0.04, 0, 0);
  return mergeGeometries([colored(disc, face), colored(rim, 0x9aa3ad), colored(boss, 0xc9d1da)]);
}

const TRAIL_SEG = 20;
type Slot = { root: Group; torso: Group; swordPivot: Group; sword: Mesh; shieldPivot: Group; shield: Mesh; trail: Mesh; trailPos: BufferAttribute; trailCol: BufferAttribute };

/** 기사 무기 묶음 — 기사급만(지금 3명)이라 묶음마다 메시 3개(검·방패·자국). 미리 만든 것을 다시 쓴다(★10). 프레임마다 begin → put … → end. */
export class Weapons {
  private pool: Slot[] = []; private n = 0; private scene: Scene;
  private swordGeo = swordGeometry(); private lanceGeo = lanceGeometry(); private shieldGeo = [shieldGeometry(0x3f6fd6), shieldGeometry(0xc23a30)];   // 아군 파랑 · 적 빨강
  private mat = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private matFar = new MeshLambertMaterial({ vertexColors: true, flatShading: true, polygonOffset: true, polygonOffsetFactor: 6, polygonOffsetUnits: 60 });   // 카메라에서 몸보다 먼 쪽 손: 깊이를 뒤로 밀어 몸 그림(빌보드) 뒤에 숨게(적대검증: 먼 쪽 방패가 머리를 가림)
  constructor(scene: Scene) {
    this.scene = scene;
    // 조명은 무기(Lambert)에만 듣는다 — 나머지(빌보드·바닥)는 MeshBasic 이라 그대로.
    const hemi = new HemisphereLight(0xffffff, 0x4a5a3a, 1.9); const sun = new DirectionalLight(0xffffff, 1.6); sun.position.set(-3, 8, 4);
    scene.add(hemi, sun);
  }
  begin(): void { this.n = 0; }
  /** 지금 보이는 무기 묶음 수(시험용). */
  get count(): number { return this.n; }
  /** 마지막으로 그린 묶음의 검 각(시험용 — 라디안). */
  lastYaw = 0;
  /** x·z = 유닛 자리 · yaw = 바라보는 방향(유니티 atan2(dz, dx)) · lift = 몸 들림 · team = 0 아군·1 적 · trailR = 휘두른 자국 바깥 반지름(부채꼴 강공격이면 그 판정 반지름). */
  /** 카메라가 보는 방향(유니티 x·z, 수평) — 어느 손이 몸 뒤인지 정한다. */
  camFwd: [number, number] = [0, 1];
  put(x: number, z: number, yaw: number, lift: number, team: number, xf: WeaponXf, look: WeaponLook, trailR: number, trailColor: number): void {
    if (this.n >= this.pool.length) this.pool.push(this.make());
    const s = this.pool[this.n++];
    s.root.visible = true; s.root.position.set(x, lift, -z); s.root.rotation.y = yaw;
    s.torso.rotation.y = xf.twist;
    const sc = look.scale;
    s.swordPivot.position.set((look.handForward + (xf.swordThrust ?? 0)) * sc, look.handHeight, look.handSide * sc);
    s.sword.geometry = look.kind === 'lance' ? this.lanceGeo : this.swordGeo; s.shield.visible = look.shieldSize > 0;   // 장창(Round 13): 창 모양 · 방패 없음
    s.swordPivot.rotation.set(0, xf.yaw, xf.raise, 'YZX');
    s.sword.scale.set(look.swordLen * sc, sc, sc);
    s.shieldPivot.position.set((look.handForward + 0.05 + xf.shieldThrust) * sc, look.handHeight - 0.05, -look.handSide * sc);
    s.shieldPivot.rotation.set(0, xf.shieldYaw, look.shieldTilt * D, 'YZX');
    s.shield.scale.setScalar(look.shieldSize * sc);
    (s.shield as Mesh).geometry = this.shieldGeo[team === 1 ? 1 : 0];
    {   // 몸 뒤쪽 손(카메라 기준) = 깊이를 뒤로 민 재질
      const cy = Math.cos(yaw), sy = Math.sin(yaw), [fx, fz] = this.camFwd;
      const sx = cy * look.handForward - sy * (-look.handSide), sz = sy * look.handForward + cy * (-look.handSide);   // 검 손 자리(유니티 x·z, root 회전 적용 — three z 뒤집힘 보정은 아래 부호)
      const swordFar = (sx * fx + (-sz) * fz) > 0.05, shieldFar = (-sx * fx + (sz) * fz) > 0.05;
      s.sword.material = swordFar ? this.matFar : this.mat; s.shield.material = shieldFar ? this.matFar : this.mat;
    }
    this.lastYaw = xf.yaw;
    // 휘두른 자국: 시작 각 → 지금 각(몸 틀기 포함), 안쪽은 옅게·지금 날 쪽은 진하게
    const on = look.trail && xf.trailOn && Math.abs(xf.trailTo - xf.trailFrom) > 0.02;
    s.trail.visible = on;
    if (on) {
      const a0 = xf.trailFrom + xf.twist, a1 = xf.trailTo + xf.twist, r1 = Math.max(0.3, trailR), r0 = r1 * 0.55, c = new Color(trailColor);
      for (let i = 0; i <= TRAIL_SEG; i++) {
        const t = i / TRAIL_SEG, a = a0 + (a1 - a0) * t, ca = Math.cos(a), sa = Math.sin(a), al = look.trailOpacity * t * t;
        s.trailPos.setXYZ(i * 2, ca * r0, look.handHeight * 0.9, -sa * r0); s.trailPos.setXYZ(i * 2 + 1, ca * r1, look.handHeight * 0.9, -sa * r1);
        s.trailCol.setXYZW(i * 2, c.r, c.g, c.b, al * 0.5); s.trailCol.setXYZW(i * 2 + 1, c.r, c.g, c.b, al);
      }
      s.trailPos.needsUpdate = true; s.trailCol.needsUpdate = true; s.trail.geometry.computeBoundingSphere();
    }
  }
  end(): void { for (let i = this.n; i < this.pool.length; i++) this.pool[i].root.visible = false; }

  private make(): Slot {
    const root = new Group(), torso = new Group(), swordPivot = new Group(), shieldPivot = new Group();
    const sword = new Mesh(this.swordGeo, this.mat), shield = new Mesh(this.shieldGeo[0], this.mat);
    swordPivot.add(sword); shieldPivot.add(shield); torso.add(swordPivot, shieldPivot); root.add(torso);
    const tg = new BufferGeometry(), pos = new BufferAttribute(new Float32Array((TRAIL_SEG + 1) * 2 * 3), 3), col = new BufferAttribute(new Float32Array((TRAIL_SEG + 1) * 2 * 4), 4);
    const idx: number[] = []; for (let i = 0; i < TRAIL_SEG; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    pos.setUsage(35048); col.setUsage(35048); tg.setAttribute('position', pos); tg.setAttribute('color', col); tg.setIndex(idx);
    const trail = new Mesh(tg, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true }));   // 납작한 띠라 양면 두 번 그리기 불필요(적대검증: 셰이더 2벌·첫 휘두르기 7.6~10.6ms 튐)
    trail.renderOrder = 2; trail.frustumCulled = false; root.add(trail);
    for (const m of [sword, shield]) m.renderOrder = 1;
    this.scene.add(root);
    return { root, torso, swordPivot, sword, shieldPivot, shield, trail, trailPos: pos, trailCol: col };
  }
}

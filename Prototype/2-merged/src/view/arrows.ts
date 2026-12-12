// 화살 — 날아가는 화살과 «땅에 박힌» 화살을 InstancedMesh 하나로(그리기 호출 1, ★10). 시뮬 좌표(유니티)로 받아 여기서 z 를 뒤집는다(★8).
// 진행도 p(0~1)는 시뮬 틱 기준으로 게임 층이 계산해 준다 → 전법 정지 때 화살도 공중에 멈춘다(★6).
// 박힌 화살: 빗나간 화살이 떨어진 자리에 stuckSec 동안 남고, 동시에 maxStuck(100)개를 넘으면 가장 오래된 것부터 바로 지운다(제제 결정 2026-10-11).
// 곡사 궤적(제제 피드백 4 «바람 없는 전장», 2026-10-11): 높이를 하늘 쪽 대신 «카메라 화면 위쪽»으로 더하고(깊이가 그대로라 원근 때문에 옆으로 밀리지 않음),
// 화살마다 쏠 때 «화면에서 뒤로 가지 않는 최대 높이»로 자른다(screenLiftCap). 진단: 옛 방식은 곡사 55% 가 화면에서 뒤로 감(부메랑) → 0.1%.
import { BoxGeometry, DataTexture, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three';

/** 유니티 좌표(x, z, 높이) → 화면 px. 카메라 뒤면 null. */
export type Project = (x: number, z: number, h: number) => { x: number; y: number } | null;
/** 화살 끝(땅에 닿는) 높이. */
export const ARROW_END_Y = 0.05;
/** 화살 길이(배율 1). 그림자가 «땅에서 화살과 같은 크기»로 맞출 때 쓴다. */
export const ARROW_LEN = 0.4;

/** 화면에서 뒤로 가지 않는 들어올림 높이 상한. 들어올림 방향 = 카메라 화면 위쪽(유니티 (0, cos p, sin p)) — 이 방향은 카메라 깊이를 바꾸지 않아
 *  화면에서 순수한 세로 혹 κ(t)·L·4t(1−t) 만 더한다(κ = 그 자리에서 카메라 위쪽 1 유닛의 화면 px, 깊이에 반비례).
 *  쏜 자리 S → 떨어질 자리 E 의 화면 진행 방향 성분이 처음부터 끝까지 줄지 않으려면 L ≤ C / (4·uy·κ_가까운 끝)
 *  (C = S→E 화면 거리, uy = 그 세로 비율, 화면 아래로 가는 사격은 E 쪽, 위로 가는 사격은 S 쪽 κ). noBack = 그 상한의 몇 배까지 쓸지(1 = 멈추기 직전까지,
 *  작을수록 낮고 고르게 — 상한에 걸린 화살의 화면 속도는 (1+n)/(1−n) 배 안에서 변함). 적대검증: 가운데 κ 를 쓰면 휠 줌 6 에서 최대 19px 되돌아감 → 끝 κ 로 0px. */
export function screenLiftCap(project: Project, x0: number, z0: number, h0: number, x1: number, z1: number, pitchDeg: number, design: number, noBack: number): number {
  if (noBack <= 0 || design <= 0) return Math.max(0, design);
  const S = project(x0, z0, h0), E = project(x1, z1, ARROW_END_Y);
  if (!S || !E) return 0;
  const C = Math.hypot(E.x - S.x, E.y - S.y);
  if (C < 1e-6) return 0;
  const dy = E.y - S.y, uy = Math.abs(dy) / C;
  if (uy < 1e-9) return design;                                   // 화면에서 순수 옆 사격: 세로 혹은 진행을 막지 않음
  const pr = pitchDeg * Math.PI / 180, down = dy > 0;
  const P = down ? E : S, B = down ? project(x1, z1 + Math.sin(pr), ARROW_END_Y + Math.cos(pr)) : project(x0, z0 + Math.sin(pr), h0 + Math.cos(pr));
  if (!B) return 0;
  const k = Math.abs(B.y - P.y);
  return k < 1e-9 ? design : Math.min(design, noBack * C / (4 * k * uy));
}

export type LiftSettings = { screenLift: boolean; liftMul: number; noBack: number; pitchDeg: number; h0: number };
/** 화살 하나의 들어올림 높이(Presenter 와 시험이 함께 쓰는 한 곳). base = 옛 방식 최고 높이(곡사·직사 높이 × min(1, 거리/5)).
 *  screenLift 가 꺼져 있으면 base 그대로(하늘 쪽). 켜져 있으면 카메라 위쪽 방향 높이 = base × liftMul × cos p 를 screenLiftCap 으로 자른 값. */
export function liftHeight(project: Project, x0: number, z0: number, x1: number, z1: number, base: number, o: LiftSettings): number {
  if (!o.screenLift) return base;
  return screenLiftCap(project, x0, z0, o.h0, x1, z1, o.pitchDeg, base * o.liftMul * Math.cos(o.pitchDeg * Math.PI / 180), o.noBack);
}
/** 들어올림 방향(유니티 좌표의 높이·깊이 성분). */
export function liftDir(screenLift: boolean, pitchDeg: number): [number, number] {
  const pr = pitchDeg * Math.PI / 180;
  return screenLift ? [Math.cos(pr), Math.sin(pr)] : [1, 0];
}

type Stuck = { x: number; z: number; dx: number; dy: number; dz: number; born: number };

export class Arrows {
  readonly mesh: InstancedMesh;
  readonly maxStuck: number;
  /** 화살 크기 배율(1 = 0.035×0.035×0.4). 날아가는 화살·박힌 화살 모두. 제제 피드백 6 «지금보다 0.6 스케일» → DEFAULT_VIEW.arrowScale. */
  scale = 1;
  private stuck: Stuck[] = [];            // 오래된 것이 앞(FIFO)
  private m = new Matrix4(); private q = new Quaternion(); private pos = new Vector3(); private dir = new Vector3(); private one = new Vector3(1, 1, 1);
  private static readonly FWD = new Vector3(0, 0, 1);
  private n = 0;
  constructor(capacityFlying = 400, maxStuck = 100) {
    this.maxStuck = maxStuck;
    const geo = new BoxGeometry(0.035, 0.035, ARROW_LEN);   // 병사 크기에 맞게 반으로(제제: «큰 창(발리스타) 같다»)
    this.mesh = new InstancedMesh(geo, new MeshBasicMaterial({ color: 0xf1e2bd }), capacityFlying + maxStuck);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
  }
  get stuckCount(): number { return this.stuck.length; }
  /** 프레임 시작: 화살 칸을 비운다. */
  begin(): void { this.n = 0; }
  private put(x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
    if (this.n >= this.mesh.instanceMatrix.count) return;
    this.pos.set(x, y, -z); this.dir.set(dx, dy, -dz).normalize();
    this.q.setFromUnitVectors(Arrows.FWD, this.dir);
    this.m.compose(this.pos, this.q, this.one.setScalar(this.scale)); this.mesh.setMatrixAt(this.n++, this.m);
  }
  /** 날아가는 화살: (x0,z0) → (x1,z1), 진행도 p, 들어올림 arc 를 방향 (ly, lz)(유니티 좌표, 높이·깊이)로 포물선 모양만큼 더한다.
   *  (ly, lz) = (1, 0) 이면 하늘 쪽(옛 방식), (cos p, sin p) 이면 카메라 화면 위쪽. 쏘는 높이 h0 → 끝은 땅(0.05). */
  flying(x0: number, z0: number, x1: number, z1: number, p: number, arc: number, h0: number, ly = 1, lz = 0): void {
    const t = Math.min(1, Math.max(0, p)), b = 4 * t * (1 - t), db = 4 * (1 - 2 * t);
    const y = h0 * (1 - t) + ARROW_END_Y * t + arc * ly * b, dy = (ARROW_END_Y - h0) + arc * ly * db;
    const z = z0 + (z1 - z0) * t + arc * lz * b, dz = (z1 - z0) + arc * lz * db;
    this.put(x0 + (x1 - x0) * t, y, z, x1 - x0, dy, dz);
  }
  /** 날아온 화살이 그대로 땅에 박힘 — flying() 의 마지막(t=1) 방향을 그대로 쓴다(날던 모습과 박힌 모습이 끊기지 않게 — 적대검증: 따로 계산하면 착지 순간 25° 꺾임). */
  stickLanded(x0: number, z0: number, x1: number, z1: number, arc: number, h0: number, ly: number, lz: number, tick: number): void {
    this.stick(x1, z1, x1 - x0, (ARROW_END_Y - h0) - 4 * arc * ly, (z1 - z0) - 4 * arc * lz, tick);
  }
  /** 빗나간 화살이 땅에 박힘 — 들어온 방향으로 기울어 꽂힌다. tick = 시뮬 틱(수명은 시뮬 시간). */
  stick(x: number, z: number, dx: number, dy: number, dz: number, tick: number): void {
    const hz = Math.sqrt(dx * dx + dz * dz); if (dy > -0.7 * hz) dy = -0.7 * hz;   // 너무 눕지 않게 — 최소 약 35° 로 꽂힌 모습
    this.stuck.push({ x, z, dx, dy, dz, born: tick });
    if (this.stuck.length > this.maxStuck) this.stuck.splice(0, this.stuck.length - this.maxStuck);   // 가장 오래된 것부터 바로 지움
  }
  /** 박힌 화살 그리기 + 수명 지난 것 지우기. */
  drawStuck(tick: number, lifeTicks: number): void {
    let k = 0; while (k < this.stuck.length && tick - this.stuck[k].born > lifeTicks) k++;
    if (k) this.stuck.splice(0, k);
    for (const s of this.stuck) {
      const len = Math.sqrt(s.dx * s.dx + s.dy * s.dy + s.dz * s.dz) || 1;
      const back = 0.11 * this.scale;   // 화살 중심을 조금 뒤로 → 앞 끝이 땅에 묻힘(크기와 같은 비율)
      this.put(s.x - s.dx / len * back, 0.03 - s.dy / len * back, s.z - s.dz / len * back, s.dx, s.dy, s.dz);
    }
  }
  clearStuck(): void { this.stuck.length = 0; }
  commit(): void { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; }
}

/** 나는 화살의 땅 그림자(제제 피드백 5, 2026-10-11 «그림자를 넣으면 어떨까?» — 떨어질 자리 표시는 «정신없을 것 같다»고 뺌).
 *  화살 길이만 한 길쭉하고 부드러운 그림자를 화살의 땅 위 자리(쏜 자리 → 떨어질 자리 직선)에 화살 방향으로 눕힌다.
 *  높이는 카메라 화면 위쪽으로 더하므로 화면에서 그림자는 화살 바로 아래에 온다 → 화살과 그림자 사이 간격이 «높이»로 읽힌다.
 *  InstancedMesh 하나(그리기 호출 1, ★10). 유니티 좌표로 받아 여기서 z 를 뒤집는다(★8). */
export class ArrowShadows {
  readonly mesh: InstancedMesh;
  private readonly cap: number; private n = 0;
  private m = new Matrix4(); private q = new Quaternion(); private pos = new Vector3(); private dir = new Vector3(); private sc = new Vector3();
  private static readonly FWD = new Vector3(0, 0, 1);
  constructor(capacity = 400) {
    this.cap = capacity;
    const geo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);   // 땅에 눕힘 — 길이 방향 = z
    const mat = new MeshBasicMaterial({ color: 0x000000, map: softEllipse(), transparent: true, opacity: 0.35, depthWrite: false });
    this.mesh = new InstancedMesh(geo, mat, capacity); this.mesh.frustumCulled = false; this.mesh.renderOrder = -1; this.mesh.count = 0;
  }
  get count(): number { return this.n; }
  begin(opacity: number): void { this.n = 0; (this.mesh.material as MeshBasicMaterial).opacity = opacity; }
  /** 땅 위 자리 (x, z), 방향 (dx, dz), 길이 len · 폭 w(유니티 좌표). */
  put(x: number, z: number, dx: number, dz: number, len: number, w: number): void {
    if (this.n >= this.cap || len <= 0 || w <= 0) return;
    const d = Math.hypot(dx, dz);
    this.dir.set(d > 1e-6 ? dx / d : 0, 0, d > 1e-6 ? -dz / d : 1);
    this.q.setFromUnitVectors(ArrowShadows.FWD, this.dir);
    this.m.compose(this.pos.set(x, 0.014, -z), this.q, this.sc.set(w, 1, len)); this.mesh.setMatrixAt(this.n++, this.m);
  }
  commit(): void { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; }
}

/** 가장자리가 부드러운 타원 그림(알파만). DOM 없이 만들어 Node 시험에서도 쓸 수 있다. */
function softEllipse(size = 32): DataTexture {
  const d = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = (i + 0.5) / size * 2 - 1, v = (j + 0.5) / size * 2 - 1, r = Math.sqrt(u * u + v * v);
    const a = r >= 1 ? 0 : 1 - r * r * (3 - 2 * r);   // 가운데 진하고 가장자리로 갈수록 0
    const k = (j * size + i) * 4; d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = Math.round(a * 255);
  }
  const t = new DataTexture(d, size, size); t.needsUpdate = true; return t;
}

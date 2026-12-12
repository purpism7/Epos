// 무대(렌더러·장면·카메라·지면). 표현 층 — 시뮬을 모르고, main.ts 가 매 프레임 상태를 넘겨준다.
import { CanvasTexture, Color, Mesh, MeshBasicMaterial, PerspectiveCamera, Plane, PlaneGeometry, Raycaster, RepeatWrapping, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer } from 'three';
import { applyStageCamera, STAGE_CAMERA, type StageCameraSpec } from './stageCamera.ts';

export type Stage = {
  renderer: WebGLRenderer; scene: Scene; camera: PerspectiveCamera; spec: StageCameraSpec;
  width: number; height: number;
  resize(): void; setTarget(x: number, z: number): void; render(): void;
  /** 전투 공간 크기 바꾸기(시연 장면용 — 지면 격자만 다시 그림, 시뮬의 halfW·halfD 는 규칙이 정본). */
  setArena(halfW: number, halfD: number): void;
  /** 화면 흔들기 변위(월드유닛, 카메라 «자기 Y축» — 화면 위아래로만 흔든다: 배운 원리 1-15). 매 프레임 새로 넣는다(누적 안 됨). */
  setShake(dy: number): void;
  /** 시뮬(유니티) 좌표 → 화면 px. 화면 밖이면 null. */
  project(x: number, z: number, h: number): { x: number; y: number } | null;
  /** 화면 px → 바닥(y=0) 위 시뮬 좌표. 시뮬이 멈춰 있어도 동작(카메라만 씀). */
  pick(px: number, py: number): { x: number; z: number } | null;
};

export function createStage(host: HTMLElement, arena: { halfW: number; halfD: number }, maxPixelRatio = 2): Stage {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace;
  host.appendChild(renderer.domElement);
  renderer.domElement.style.display = 'block';
  const scene = new Scene();
  scene.background = new Color(0x2c3a2a);
  const spec: StageCameraSpec = { ...STAGE_CAMERA };
  const camera = new PerspectiveCamera(spec.fov, 16 / 9, spec.near, spec.far);
  let tx = 0, tz = 0, shakeY = 0;
  const up = new Vector3();
  /** 카메라를 추적점에 맞춘 뒤 흔들기 변위를 카메라 자기 Y축으로 더한다(위치 += 회전 × (0, dy, 0)). */
  function place(): void {
    applyStageCamera(camera, spec, tx, 0, tz);
    if (shakeY !== 0) { up.set(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(shakeY); camera.position.add(up); camera.updateMatrixWorld(true); }
  }

  // 지면: 전투 공간(유니티 좌표 x ±halfW, z ±halfD) — 그림 없이 격자 무늬만.
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5b7a46'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 2; g.strokeRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(0, 0, 64, 64); g.fillRect(64, 64, 64, 64);
  const tex = new CanvasTexture(c); tex.wrapS = tex.wrapT = RepeatWrapping; tex.colorSpace = SRGBColorSpace;
  tex.repeat.set(arena.halfW, arena.halfD);   // 칸 하나 = 2유닛
  const ground = new Mesh(new PlaneGeometry(arena.halfW * 2, arena.halfD * 2), new MeshBasicMaterial({ map: tex }));
  ground.rotation.x = -Math.PI / 2; ground.name = 'ground';
  scene.add(ground);
  const outside = new Mesh(new PlaneGeometry(400, 400), new MeshBasicMaterial({ color: 0x3f5233 }));
  outside.rotation.x = -Math.PI / 2; outside.position.y = -0.01; scene.add(outside);

  function resize() {
    const w = host.clientWidth || window.innerWidth, h = host.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const v = new Vector3(), ray = new Raycaster(), ndc = new Vector2(), floor = new Plane(new Vector3(0, 1, 0), 0), hit = new Vector3();
  const st: Stage = {
    renderer, scene, camera, spec, width: 1, height: 1,
    resize() { resize(); st.width = host.clientWidth || window.innerWidth; st.height = host.clientHeight || window.innerHeight; },
    setTarget(x, z) { tx = x; tz = z; place(); },
    setArena(halfW, halfD) { ground.geometry.dispose(); ground.geometry = new PlaneGeometry(halfW * 2, halfD * 2); tex.repeat.set(halfW, halfD); tex.needsUpdate = true; },
    setShake(dy) { shakeY = dy; place(); },
    render() { place(); renderer.render(scene, camera); },
    project(x, z, h) {
      v.set(x, h, -z).project(camera);
      if (v.z > 1) return null;
      return { x: (v.x + 1) / 2 * st.width, y: (1 - v.y) / 2 * st.height };
    },
    pick(px, py) {
      ndc.set(px / st.width * 2 - 1, -(py / st.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      return ray.ray.intersectPlane(floor, hit) ? { x: hit.x, z: -hit.z } : null;
    },
  };
  st.resize();
  return st;
}

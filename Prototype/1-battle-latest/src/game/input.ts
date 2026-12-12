// 입력 — 키보드·마우스·터치를 «의도»로 모은다. 시뮬 명령으로 바꾸는 일은 main.ts(조립)가 틱 번호를 붙여 한다.
// 포인터 이벤트 하나로 마우스·터치·펜을 통일. 캔버스 위 DOM 버튼은 자기 이벤트를 먹고(pointer-events), 캔버스는 게임 입력만.
// KeyboardEvent.code(자판 위치)를 쓴다 — 한글 입력 상태에서도 KeyQ 는 KeyQ.
export type InputState = {
  move: { x: number; z: number };           // 지휘관 이동 의도(−1..1, 유니티 좌표: z+ = 화면 위쪽)
  pressed: Set<string>;                     // 이번 프레임에 눌린 키(code) — 한 번만 처리
  held: Set<string>;
  pointer: { x: number; y: number; down: boolean; inside: boolean };   // 캔버스 기준 화면 좌표(px)
  clicks: { x: number; y: number; button: number }[];                 // 이번 프레임 클릭(탭)
  wheel: number;
  /** 두 손가락 벌리기·오므리기(터치 — 추측판 2026-11-16): 이번 프레임의 배율(1 = 그대로 · 1보다 크면 벌림 = 가까이) */
  pinch: number;
  drag: { dx: number; dy: number };                                     // 이번 프레임 드래그 이동량(px)
  stick: { active: boolean; ox: number; oy: number; x: number; y: number }; // 가상 조이스틱(터치)
  /** 조이스틱 구역의 넓이(화면 넓이의 비율 — 기본 0.4 · 조작 판은 0.5 = 왼쪽 절반 — 조작 다듬기 2026-11-16) */
  stickZoneW: number;
  stickZone: boolean;                                                   // 왼쪽 40% 를 조이스틱으로 쓸지 — 게임 층이 프레임마다 정함(명령 모드 정지 중엔 끔: 그쪽 땅 탭이 명령이 되게 — 밤 작업 R 스파이크가 찾은 결함)
};

export function createInput(canvas: HTMLElement): { state: InputState; endFrame(): void; dispose(): void } {
  const s: InputState = { move: { x: 0, z: 0 }, pressed: new Set(), held: new Set(), pointer: { x: 0, y: 0, down: false, inside: false }, clicks: [], wheel: 0, pinch: 1, drag: { dx: 0, dy: 0 }, stick: { active: false, ox: 0, oy: 0, x: 0, y: 0 }, stickZoneW: 0.4, stickZone: true };
  let stickId = -1, dragId = -1, downX = 0, downY = 0, lastX = 0, lastY = 0, moved = false;
  // 두 손가락(조이스틱이 아닌 터치 둘): 둘 사이 거리의 변화 = pinch · 그동안은 끌기·탭으로 세지 않는다
  let pinchId = -1, pinchX = 0, pinchY = 0, pinchDist = 0;
  const dist2 = (ax: number, ay: number, bx: number, by: number) => Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
  const rect = () => canvas.getBoundingClientRect();
  const onKeyDown = (e: KeyboardEvent) => { if (e.repeat) return; s.held.add(e.code); s.pressed.add(e.code); if (['Space', 'Tab'].includes(e.code)) e.preventDefault(); };
  const onKeyUp = (e: KeyboardEvent) => { s.held.delete(e.code); };
  const onBlur = () => { s.held.clear(); };
  const onDown = (e: PointerEvent) => {
    const r = rect(), x = e.clientX - r.left, y = e.clientY - r.top;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* 이미 끝난 포인터 등 — 붙잡기 실패해도 입력은 계속 */ }
    if (e.pointerType === 'touch' && s.stickZone && x < r.width * s.stickZoneW && stickId < 0) { stickId = e.pointerId; s.stick = { active: true, ox: x, oy: y, x, y }; return; }   // 왼쪽 40% 터치 = 조이스틱
    if (e.pointerType === 'touch' && dragId >= 0 && pinchId < 0) { pinchId = e.pointerId; pinchX = x; pinchY = y; pinchDist = dist2(x, y, lastX, lastY); moved = true; return; }
    dragId = e.pointerId; downX = lastX = x; downY = lastY = y; moved = false; s.pointer.down = true;
  };
  const onMove = (e: PointerEvent) => {
    const r = rect(), x = e.clientX - r.left, y = e.clientY - r.top;
    s.pointer.x = x; s.pointer.y = y; s.pointer.inside = true;
    if (e.pointerId === stickId) { s.stick.x = x; s.stick.y = y; return; }
    if (pinchId >= 0 && (e.pointerId === pinchId || e.pointerId === dragId)) {
      if (e.pointerId === pinchId) { pinchX = x; pinchY = y; } else { lastX = x; lastY = y; }
      const d = dist2(pinchX, pinchY, lastX, lastY); if (pinchDist > 8 && d > 8) s.pinch *= d / pinchDist; pinchDist = d; return;
    }
    if (e.pointerId === dragId) { s.drag.dx += x - lastX; s.drag.dy += y - lastY; lastX = x; lastY = y; if (Math.abs(x - downX) + Math.abs(y - downY) > 8) moved = true; }
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId === stickId) { stickId = -1; s.stick.active = false; return; }
    if (e.pointerId === pinchId) { pinchId = -1; return; }
    if (e.pointerId === dragId && pinchId >= 0) { dragId = -1; pinchId = -1; s.pointer.down = false; return; }
    if (e.pointerId === dragId) { const r = rect(); if (!moved) s.clicks.push({ x: e.clientX - r.left, y: e.clientY - r.top, button: e.button }); dragId = -1; s.pointer.down = false; }
  };
  const onWheel = (e: WheelEvent) => { s.wheel += Math.sign(e.deltaY); e.preventDefault(); };
  const onLeave = () => { s.pointer.inside = false; };
  window.addEventListener('keydown', onKeyDown); window.addEventListener('keyup', onKeyUp); window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onLeave); canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.style.touchAction = 'none';
  return {
    state: s,
    endFrame() {
      // 이동 의도: 키보드(WASD·화살표) 또는 조이스틱. 유니티 좌표(z+ = 화면 위)로.
      let x = 0, z = 0;
      if (s.held.has('KeyA') || s.held.has('ArrowLeft')) x -= 1; if (s.held.has('KeyD') || s.held.has('ArrowRight')) x += 1;
      if (s.held.has('KeyW') || s.held.has('ArrowUp')) z += 1; if (s.held.has('KeyS') || s.held.has('ArrowDown')) z -= 1;
      if (s.stick.active) { const dx = s.stick.x - s.stick.ox, dy = s.stick.y - s.stick.oy, R = 60; x = Math.max(-1, Math.min(1, dx / R)); z = Math.max(-1, Math.min(1, -dy / R)); }
      const len = Math.hypot(x, z); s.move = len > 1 ? { x: x / len, z: z / len } : { x, z };
    },
    dispose() { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur); },
  };
}

/** 프레임 끝에 «한 번만» 값들을 비운다(main 이 다 쓴 뒤). */
export function clearFrame(s: InputState): void { s.pressed.clear(); s.clicks.length = 0; s.wheel = 0; s.pinch = 1; s.drag.dx = s.drag.dy = 0; }

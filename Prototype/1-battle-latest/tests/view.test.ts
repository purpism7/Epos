// 표현 데이터 연결 검사 — 규칙 표의 모양 이름이 실제 도형 아틀라스에 있는가(없으면 조용히 병사 모양으로 그려져 «구분이 안 됨» 버그가 숨는다 — AI 수정성 시험 T2 지적).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import { SHAPES } from '../src/view/billboards.ts';
import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { Arrows, liftDir, liftHeight } from '../src/view/arrows.ts';
import { Shields } from '../src/view/shields.ts';
import { applyStageCamera, STAGE_CAMERA } from '../src/view/stageCamera.ts';
import { DEFAULT_VIEW } from '../src/game/present.ts';

test('rules.json unitTypes.*.shape 는 모두 SHAPES(도형 아틀라스 칸)에 있다', () => {
  const rules = rulesJson as unknown as Rules;
  const missing = Object.entries(rules.unitTypes).filter(([, u]) => !(u.shape in SHAPES)).map(([k, u]) => `${k}: ${u.shape}`);
  assert.deepEqual(missing, []);
});

test('박힌 화살: 최대 100개 — 넘으면 가장 오래된 것부터 지우고, 수명이 지나면 사라진다(제제 결정 2026-10-11)', async () => {
  const { Arrows } = await import('../src/view/arrows.ts');
  const a = new Arrows(10, 100);
  for (let i = 0; i < 130; i++) a.stick(i, 0, 1, -1, 0, i);   // 틱 i 에 하나씩
  assert.equal(a.stuckCount, 100, '100개 상한');
  a.begin(); a.drawStuck(129, 1000); a.commit(); assert.equal(a.mesh.count, 100);
  a.begin(); a.drawStuck(129 + 40, 100); a.commit();             // 수명 100틱 → 틱 69 이전에 박힌 것은 지움(30~68 → 39개)
  assert.equal(a.stuckCount, 100 - 39, '수명 지난 것 지움(가장 오래된 30~68)');
});

test('화살 궤적(제제 피드백 4 «바람 없는 전장»): 기본값은 카메라 기준 들어올림 · 거리 6·9·13 에서 화면상 뒤로 가지 않는다 · 옛 방식은 뒤로 간다(부메랑) · 박힌 화살은 날던 방향 그대로', () => {
  assert.equal(DEFAULT_VIEW.arrowScreenLift, true, '기본값이 새 방식이어야 한다');
  const W = 1280, H = 720, cam = new PerspectiveCamera(100, W / H, 0.3, 1000);
  const v = new Vector3(), m = new Matrix4(), q = new Quaternion(), dir = new Vector3(), sc = new Vector3();
  const project = (x: number, z: number, h: number) => { v.set(x, h, -z).project(cam); return v.z > 1 ? null : { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H }; };
  const h0 = DEFAULT_VIEW.arrowHeight, pitch = DEFAULT_VIEW.camera.pitch;
  const now = { screenLift: true, liftMul: DEFAULT_VIEW.arrowLiftMul, noBack: DEFAULT_VIEW.arrowNoBack, pitchDeg: pitch, h0 };
  const old = { ...now, screenLift: false };
  // 대표 곡사: 화면 위로 · 아래로 · 가장자리에서 가운데로 옆 사격 · 대각선 · 짧은 사격 · 가까운 줄
  const shots = [[-2, -3, -2, 2], [0, -4, 0, 1], [3, 4, 3, -1], [-9, -1, -5, -1], [8, 2, 4, 2], [-7, 3, -3, 5], [2, -2, 3.5, -1], [4.3, -3.3, 0.2, 2.5], [-5, -5, -5, 3.6]];
  const arrows = new Arrows(4, 4);
  const screenAngle = (px: number, py: number, pz: number, d: Vector3) => {   // 화살 몸통 방향의 화면 각도(머리가 없어 방향 없이 0~180°)
    const a = new Vector3(px, py, pz).project(cam), b = new Vector3(px + d.x * 0.1, py + d.y * 0.1, pz + d.z * 0.1).project(cam);
    return ((Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI) % 180 + 180) % 180;
  };
  const run = (x0: number, z0: number, x1: number, z1: number, o: typeof now) => {
    const len = Math.hypot(x1 - x0, z1 - z0), base = DEFAULT_VIEW.arrowArcLob * Math.min(1, len / 5);
    const arc = liftHeight(project, x0, z0, x1, z1, base, o), [ly, lz] = liftDir(o.screenLift, pitch);
    const S = project(x0, z0, h0), E = project(x1, z1, 0.05);
    if (!S || !E) return null;
    const L = Math.hypot(E.x - S.x, E.y - S.y), ux = (E.x - S.x) / L, uy = (E.y - S.y) / L;
    let best = -Infinity, back = 0, endAng = 0;
    for (let i = 0; i <= 200; i++) {
      arrows.begin(); arrows.flying(x0, z0, x1, z1, i / 200, arc, h0, ly, lz); arrows.commit(); arrows.mesh.getMatrixAt(0, m);
      m.decompose(v, q, sc); const px = v.x, py = v.y, pz = v.z; dir.set(0, 0, 1).applyQuaternion(q);
      if (i === 199) endAng = screenAngle(px, py, pz, dir);
      v.set(px, py, pz).project(cam);
      const s = ((v.x + 1) / 2 * W - S.x) * ux + ((1 - v.y) / 2 * H - S.y) * uy;
      best = Math.max(best, s); back = Math.max(back, best - s);
    }
    arrows.clearStuck(); arrows.begin(); arrows.stickLanded(x0, z0, x1, z1, arc, h0, ly, lz, 0); arrows.drawStuck(0, 999); arrows.commit();
    arrows.mesh.getMatrixAt(0, m); m.decompose(v, q, sc); dir.set(0, 0, 1).applyQuaternion(q);
    const stuckAng = screenAngle(v.x, v.y, v.z, dir), turn = Math.min(Math.abs(stuckAng - endAng), 180 - Math.abs(stuckAng - endAng));
    return { back, turn };
  };
  for (const dist of [13, 9, 6]) {
    applyStageCamera(cam, { ...STAGE_CAMERA, distance: dist }, 0, 0, 0);
    let oldWorst = 0, newWorst = 0;
    for (const [x0, z0, x1, z1] of shots) {
      const a = run(x0, z0, x1, z1, old), b = run(x0, z0, x1, z1, now);
      if (a) oldWorst = Math.max(oldWorst, a.back);
      if (b) newWorst = Math.max(newWorst, b.back);
    }
    if (dist === 13) assert.ok(oldWorst > 8, `옛 방식은 화면에서 뒤로 간다(시험이 증상을 잡는지): ${oldWorst.toFixed(1)}px`);
    assert.ok(newWorst <= 1, `거리 ${dist}: 새 방식은 뒤로 가지 않는다(1px 이하): ${newWorst.toFixed(2)}px`);
  }
  // 박힌 화살: 옆·대각선 사격은 날던 마지막 방향과 화면 각도가 거의 같다(최소 35° 기울기 보정이 걸리지 않는 경우)
  applyStageCamera(cam, STAGE_CAMERA, 0, 0, 0);
  for (const [x0, z0, x1, z1] of [[-2, 0, 2, 0], [-7, 3, -3, 5], [8, 2, 4, 2]]) {
    const r = run(x0, z0, x1, z1, now)!;
    assert.ok(r.turn < 12, `박힐 때 꺾이지 않음: ${r.turn.toFixed(1)}°`);
  }
  // 옆으로 쏜 곡사는 높이를 깎지 않는다(제제 피드백 2 «곡사 각도를 올려서»)
  const side = liftHeight(project, -2, 0, 2, 0, 2.56, now), design = 2.56 * now.liftMul * Math.cos(pitch * Math.PI / 180);
  assert.ok(side >= design * 0.99, `가운데 옆 사격 높이 유지: ${side.toFixed(2)} / ${design.toFixed(2)}`);
});

test('나는 화살 땅 그림자(제제 피드백 5): 기본 켬 · 화살의 땅 위 자리에 화살 방향으로 길쭉하게 눕는다', async () => {
  const { ArrowShadows } = await import('../src/view/arrows.ts');
  assert.equal(DEFAULT_VIEW.arrowShadow, true);
  const s = new ArrowShadows(4), m = new Matrix4(), p = new Vector3(), q = new Quaternion(), sc = new Vector3();
  s.begin(0.35); s.put(2, 3, 1, 0, 0.45, 0.1); s.put(-1, -2, 0, 1, 0.45, 0.1); s.commit();
  assert.equal(s.mesh.count, 2);
  s.mesh.getMatrixAt(0, m); m.decompose(p, q, sc);
  assert.ok(Math.abs(p.x - 2) < 1e-6 && Math.abs(p.z + 3) < 1e-6 && p.y > 0 && p.y < 0.05, '유니티 (2,3) → three (2, 땅, −3)');
  const along = new Vector3(0, 0, 1).applyQuaternion(q);
  assert.ok(Math.abs(Math.abs(along.x) - 1) < 1e-6, '길이 방향 = 화살 방향(+x)');
  assert.ok(Math.abs(sc.z - 0.45) < 1e-6 && Math.abs(sc.x - 0.1) < 1e-6, '길이 0.45 · 폭 0.1');
  for (let i = 0; i < 10; i++) s.put(0, 0, 1, 0, 1, 1);
  assert.equal(s.count, 4, '칸 수를 넘지 않는다');
});

test('화살 크기(제제 피드백 6): 기본 0.6배 — 날아가는 화살·박힌 화살 모두 같은 배율', async () => {
  const { Arrows } = await import('../src/view/arrows.ts');
  assert.equal(DEFAULT_VIEW.arrowScale, 0.6);
  const a = new Arrows(4, 4), m = new Matrix4(), p = new Vector3(), q = new Quaternion(), sc = new Vector3();
  a.scale = DEFAULT_VIEW.arrowScale;
  a.begin(); a.flying(0, 0, 4, 0, 0.5, 1, 0.55); a.stick(4, 0, 1, -1, 0, 0); a.drawStuck(0, 999); a.commit();
  for (const i of [0, 1]) { a.mesh.getMatrixAt(i, m); m.decompose(p, q, sc); assert.ok(Math.abs(sc.x - 0.6) < 1e-6 && Math.abs(sc.z - 0.6) < 1e-6, `칸 ${i} 배율 0.6`); }
});

test('기사 무기 자세(제제 무기 가시화 2026-10-12): 준비 끝 = 젖힌 자세 · 휘두르기 0.5(타격 틱) = 시작·끝 각 한가운데 · 1 = 끝 각 · 회복 끝 = 제자리 · 평타만 각 배율 · 방패 치기는 타격 틱에 가장 멀리', async () => {
  const { weaponTransform, REST } = await import('../src/view/weapons.ts');
  const D = Math.PI / 180, slash = { kind: 'slash' as const, fromDeg: -110, toDeg: 70, raiseDeg: 50 };
  const at = (phase: 'rest' | 'prep' | 'hold' | 'swing' | 'recover', k: number, swing: number, strong = true, arcMul = 1, motion: typeof slash | { kind: 'bash'; fromDeg: number; toDeg: number; thrust: number } = slash) => weaponTransform({ phase, k, swing, motion, strong }, arcMul);
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  assert.ok(near(at('rest', 0, 0).yaw, REST.yaw));
  const prep = at('prep', 1, 0); assert.ok(near(prep.yaw, -110 * D) && near(prep.raise, 50 * D) && prep.twist < 0, '준비 끝: 크게 젖힘 + 몸 틀기');
  assert.deepEqual(at('hold', 0.3, 0), at('hold', 0.9, 0), '멈춤 동안 그대로');
  const mid = at('swing', 0, 0.5); assert.ok(near(mid.yaw, -20 * D) && near(mid.raise, 0) && mid.trailOn, '타격 틱 = 한가운데 · 검 수평 · 자국');
  assert.ok(near(at('swing', 0, 1).yaw, 70 * D));
  const rec = at('recover', 1, 1); assert.ok(near(rec.yaw, REST.yaw) && near(rec.raise, REST.raise) && near(rec.twist, 0), '회복 끝 = 제자리');
  assert.ok(near(at('prep', 1, 0, false, 0.5).yaw, -55 * D), '평타는 각 배율 적용'); assert.ok(near(at('prep', 1, 0, true, 0.5).yaw, -110 * D), '강공격은 배율 무시');
  const bash = { kind: 'bash' as const, fromDeg: 0, toDeg: 0, thrust: 0.45 };
  assert.ok(near(at('swing', 0, 0.5, false, 1, bash).shieldThrust, 0.45) && at('hold', 0, 0, false, 1, bash).shieldThrust < 0, '방패: 당겼다가 타격 틱에 가장 멀리');
  const thrust = { kind: 'thrust' as const, fromDeg: 0, toDeg: 0, raiseDeg: 25, thrust: 0.9 };   // Round 13 장창 찌르기
  const tp = weaponTransform({ phase: 'prep', k: 1, swing: 0, motion: thrust, strong: true }); assert.ok(near(tp.yaw, 0) && near(tp.raise, 25 * D) && (tp.swordThrust ?? 0) < 0, '찌르기 준비 끝: 창을 노린 방향으로 모으고 뒤로 당김');
  assert.ok(near(weaponTransform({ phase: 'swing', k: 0, swing: 0.5, motion: thrust, strong: true }).swordThrust ?? 0, 0.9), '타격 틱 = 가장 멀리 내지름');
  const tr = weaponTransform({ phase: 'recover', k: 1, swing: 1, motion: thrust, strong: true }); assert.ok(near(tr.yaw, REST.yaw) && near(tr.swordThrust ?? 0, 0), '회복 끝 = 제자리');
  assert.ok(!weaponTransform({ phase: 'swing', k: 0, swing: 0.5, motion: thrust, strong: true }).trailOn, '찌르기는 휘두른 자국 없음');
});

test('화면 흔들기(곡선 흔들기 · 값 ⚑ 출발값 — 배운 원리 1-14·1-15): 기본 curve · Explosion 곡선 극값 −1.656@6.5% / +1.306@31.8% · Extreme 첫 튐 ≈ 3.31u(카메라 위쪽) · Duration 뒤 0 · 우선순위 잠금', async () => {
  const { CurveShake, SHAKE_DATA, evalCurve } = await import('../src/view/cameraShake.ts');
  assert.equal(DEFAULT_VIEW.shakeMode, 'curve', '기본값 = 곡선 흔들기(제제 확정)');
  assert.deepEqual(SHAKE_DATA.levels, { light: { force: 0.5, durationSec: 0.2 }, medium: { force: 0.8, durationSec: 0.3 }, strong: { force: 1.5, durationSec: 0.5 }, extreme: { force: 2.0, durationSec: 0.5 } }, '4단계 값(⚑ 출발값 — 바꾸면 이 줄도)');
  let min = Infinity, tMin = 0, max = -Infinity, tMax = 0;
  for (let i = 0; i <= 10000; i++) { const t = i / 10000, v = evalCurve(SHAKE_DATA.explosionCurve, t); if (v < min) { min = v; tMin = t; } if (v > max) { max = v; tMax = t; } }
  assert.ok(Math.abs(min - -1.656) < 0.002 && Math.abs(tMin - 0.065) < 0.002, `곡선 최소 ${min.toFixed(3)} @ ${tMin}`);
  assert.ok(Math.abs(max - 1.306) < 0.002 && Math.abs(tMax - 0.318) < 0.002, `곡선 최대 ${max.toFixed(3)} @ ${tMax}`);
  for (const k of SHAKE_DATA.explosionCurve) assert.ok(Math.abs(evalCurve(SHAKE_DATA.explosionCurve, k.time) - k.value) < 1e-9, '키 위에서는 키 값');
  const sh = new CurveShake();
  assert.equal(sh.trigger('extreme', 10), true);
  assert.ok(sh.sample(10 + 0.0325) > 3.2 && sh.sample(10 + 0.159) < -2.5, '처음 6.5% 는 위로, 31.8% 에서 아래로 되튐');
  assert.equal(sh.trigger('light', 10.1), false, '더 약한 요청은 진행 중인 센 것을 못 끊는다');
  assert.equal(sh.current, 'extreme');
  let peak = 0; for (let i = 0; i < 500; i++) peak = Math.max(peak, sh.sample(10 + i / 1000));   // 0~0.499초(0.5 에 닿으면 끝나므로 그 전까지)
  assert.ok(Math.abs(peak - 3.31) < 0.01, `Extreme 첫 튐(카메라 위쪽 +) ${peak.toFixed(3)}u`);
  assert.equal(sh.sample(10.5), 0, 'Duration(0.5s) 이 지나면 0'); assert.equal(sh.current, null, '끝나면 잠금 풀림');
  assert.equal(sh.trigger('light', 10.5), true); assert.equal(sh.trigger('light', 10.55), true, '같은 단계는 끊고 다시 시작'); assert.equal(sh.trigger('strong', 10.6), true, '더 센 단계는 끊는다');
  assert.equal(sh.current, 'strong');
});

test('보호막 셸(Round 10→11): InstancedMesh 하나 · put 한 수만큼 그림 · 용량 넘으면 조용히 버림 · 반투명·깊이 쓰기 끔(실루엣이 비침) · 가장자리 윤곽 셰이더 · 진영 무관 하늘색', () => {
  const sh = new Shields(4);
  sh.begin(); sh.put(0, 0.5, 0, 0.5, 0.6); sh.put(1, 0.5, 1, 0.5, 0.6, 1.35, 1.6); sh.commit(); assert.equal(sh.count, 2); assert.equal(sh.mesh.count, 2);
  sh.begin(); for (let i = 0; i < 9; i++) sh.put(i, 0.5, 0, 0.5, 0.6); sh.commit(); assert.equal(sh.count, 4, '용량 4 에서 멈춤');
  const mat = sh.mesh.material as { transparent: boolean; depthWrite: boolean };
  assert.ok(mat.transparent && mat.depthWrite === false, '반투명 · 깊이 쓰기 끔');
  assert.ok(sh.material.fragmentShader.includes('rim'), 'Round 11: 가장자리(프레넬) 셰이더 — 균일한 원이 아니라 윤곽이 보이는 셸');
  sh.begin(); sh.commit(); assert.equal(sh.mesh.count, 0, '보호막 없으면 아무것도 안 그림');
});


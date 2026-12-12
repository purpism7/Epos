// 점 그림 전투 한 장면(2026-11-21 시험 — 제제가 «이 그림체로 통 전체를 옮길지»를 정하려고 보는 장면).
// 3대3 한 판: 우리 시뮬(battle.ts)을 60틱/초로 돌리고 점 그림 틀의 그림 엔진(화면 합성 · 글꼴 · 화면 부품)으로 그린다.
// 그리는 순서(점 그림 틀의 약속): 바닥 → 몸 밑 그림자 · 바닥 쪽 고리 → 서 있는 것(발 자리 순서 — 먼 것부터) → 화살 · 숫자 → HUD 층(따로) → 합성.
import '../src/fastpaint.js';
import { painterFor, hex, textWidth } from 'pixelfx';
import { loadFonts } from '../src/fonts.js';
import { cachedTextPainter, dimFrame } from '../src/textcache.js';
import { UI, panel, bar, fill, shade } from '../src/ui.js';
import { GROUND, BLADES, SHADOW, INK, VOID } from '../src/palette.js';
import { camGoal, camStep, clampCam, type CamUnit } from './camera.ts';
import { rnd, noise, BAYER } from '../src/art.js';
import { worldX, worldY } from '../src/iso.js';
import { createScreen, type Frame, type Screen } from './screen.ts';
import { layout, type Layout } from './layout.ts';
import { Battle, type Look } from './battle.ts';
import { makeArtSet, blitArt, markArt, blitSmall, type ArtSet, type Kind, type Pose } from './dummyArt.ts';

const params = new URLSearchParams(location.search);
const SEED = Math.max(1, Math.floor(Number(params.get('seed')) || 1));
/** 틱 공급 배수(자동 캡처용 — 사람이 볼 땐 1). */
const SPEED = Math.max(1, Math.min(16, Math.floor(Number(params.get('speed')) || 1)));
const STEP = 1 / 60, MAX_STEPS = 3 * SPEED;
/** 자동 캡처용: 시간은 손잡이(__pixel.run)로만 간다. */
const HOLD = params.get('hold') === '1';

const ALLY = { lit: hex('#9cc4ff'), mid: hex('#2e4a98'), dark: hex('#1c2656'), hp: hex('#6aa8ff') };
const FOE = { lit: hex('#ff9e7a'), mid: hex('#8c2a24'), dark: hex('#4a1418'), hp: hex('#ff5a4a') };
const team = (t: number) => (t === 0 ? ALLY : FOE);


// ── 바닥: 전장 전체(+ 화면 한 장만큼의 여유)를 «전장 점 좌표»로 한 번 칠해 두고(크기가 바뀔 때만), 매 프레임 카메라 자리만큼 정수로 잘라 복사한다 ──
//   칠하는 법: 2:1 마름모 칸 · 느린 얼룩 두 겹 · 점 · 전장 밖은 한 단 어둡게(경계는 디더) · 풀 덤불
//   전장 점 좌표: (fx, fy) = (round(x · 2s), −round(z · s)) — 전장 한가운데가 (0, 0)
type FieldImg = { buf: Uint32Array; w: number; h: number; x0: number; y0: number };
function paintField(S: Screen, L: Layout, halfW: number, halfD: number): FieldImg {
  const G = GROUND[0], w = Math.ceil((halfW + 1) * 4 * L.s) + S.W, h = Math.ceil((halfD + 1) * 2 * L.s) + S.H;
  const x0 = Math.floor(w / 2), y0 = Math.floor(h / 2), buf = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x - x0, py = y - y0, wx = worldX(px, py), wy = worldY(px, py);
    const n = noise(wx / 80, wy / 80, 11) * 0.6 + noise(wx / 24, wy / 24, 12) * 0.4;
    const fx = px / (2 * L.s), fz = -py / L.s;
    const out = Math.max(Math.abs(fx) - halfW - 0.5, (Math.abs(fz) - halfD - 0.35) * 2);   // 전장 밖으로 얼마나(단위)
    const bay = (BAYER[((py & 3) << 2) | (px & 3)] + 0.5) / 16;
    let lv = 1 + Math.min(2, Math.floor(n * 3.2));
    const grid = ((wx % 16) + 16) % 16 < 1 || ((wy % 16) + 16) % 16 < 1;
    if (grid) lv -= 1;
    if (out > 0) lv = out * 1.2 > bay ? Math.max(0, lv - 2) : lv - 1;
    const r = rnd(px, py, 7);
    if (r < 0.035) lv += 1; else if (r < 0.065) lv -= 1;
    buf[y * w + x] = G[Math.max(0, Math.min(G.length - 1, lv))];
  }
  // 풀 덤불(3점 · 전장 안 — 바람 없음): 바닥 색보다 한 단 초록
  const n = Math.round((halfW * halfD * 4 * L.s * L.s) / 900);
  for (let i = 0; i < n; i++) {
    const x = x0 + Math.round((rnd(i, 1, 5) * 2 - 1) * halfW * 2 * L.s), y = y0 + Math.round((rnd(i, 2, 5) * 2 - 1) * halfD * L.s);
    for (const [u, v, c] of [[0, 0, 1], [1, -1, 2], [2, 0, 1], [1, 0, 0]] as const) {
      const xx = x + u, yy = y + v; if (xx >= 0 && yy >= 0 && xx < w && yy < h) buf[yy * w + xx] = BLADES[0][c];
    }
  }
  return { buf, w, h, x0, y0 };
}
/** 카메라 자리(점 · 정수)만큼 전장 그림을 잘라 화면 바닥으로. */
function copyFloor(S: Screen, L: Layout, F: FieldImg, camX: number, camY: number) {
  const out = S.floor;
  for (let y = 0; y < S.H; y++) {
    const fy = y - L.cy + camY + F.y0, row = y * S.W;
    const fx0 = -L.cx + camX + F.x0;
    if (fy < 0 || fy >= F.h) { out.fill(VOID, row, row + S.W); continue; }
    const a = Math.max(0, -fx0), b = Math.min(S.W, F.w - fx0);
    if (a > 0) out.fill(VOID, row, row + a);
    if (b < S.W) out.fill(VOID, row + Math.max(a, b), row + S.W);
    if (b > a) out.set(F.buf.subarray(fy * F.w + fx0 + a, fy * F.w + fx0 + b), row + a);
  }
}

/** 시뮬 좌표 → 화면 점(정수). cam = 카메라 자리(점 · 정수 — 전장 점 좌표). */
let CAM: [number, number] = [0, 0];
const at = (L: Layout, x: number, z: number): [number, number] => [L.cx + Math.round(x * 2 * L.s) - CAM[0], L.cy - Math.round(z * L.s) + CAM[1]];

/** 2:1 고리(바닥의 원): 반지름 rx(가로) · 가로의 절반이 세로 · a < 1 이면 디더. */
function ellipseRing(f: Frame, cx: number, cy: number, rx: number, c: number, a: number, light = 0) {
  const ry = rx / 2, C = f.color, Lt = f.light;
  for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) {
    if (y < 0 || y >= f.h) continue;
    for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
      if (x < 0 || x >= f.w) continue;
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, d = Math.sqrt(dx * dx + dy * dy);
      if (Math.abs(d - 1) * rx > 0.9) continue;
      if (a < 1 && (BAYER[((y & 3) << 2) | (x & 3)] + 0.5) / 16 > a) continue;
      C[y * f.w + x] = c;
      if (light) Lt[y * f.w + x] = light;
    }
  }
}

async function start() {
  // 확인 화면(기사 셋 — 기준 그림 · 점 그림 · 게임 크기): ?sheet
  if (params.has('sheet')) { (await import('./sheet.ts')).showSheet(); return; }
  await loadFonts();
  const canvas = document.getElementById('screen') as HTMLCanvasElement;
  const S = createScreen(canvas);
  const B = new Battle(SEED);
  const R = B.rules.battle, arts: Record<string, ArtSet> = {};
  const artOf = (kind: Kind, t: number) => (arts[`${kind}${t}`] ??= makeArtSet(kind, t === 0 ? 'ally' : 'enemy'));
  let L = layout(S.W, S.H, S.k, S.dpr, R.halfW, R.halfD);
  let field: FieldImg | null = null;
  // 카메라(시뮬 좌표 · 부드럽게) — 처음엔 목표에 바로 놓는다(싸움이 시작되는 자리에서 시작)
  let cam: [number, number] | null = null, camTick = 0;
  const camUnits = (): CamUnit[] => B.looks.map(Lk => { const u = B.unit(Lk.id); return { id: u.id, x: u.x, z: u.z, team: u.team, alive: u.state !== 'dead', target: u.target }; });
  const refit = () => { S.fit(); L = layout(S.W, S.H, S.k, S.dpr, R.halfW, R.halfD); field = paintField(S, L, R.halfW, R.halfD); if (cam) cam = clampCam(cam, L.view, R); draw(); };
  let press: { i: number; until: number; ok: boolean } | null = null;
  let frameNo = 0;

  const poseOf = (Lk: Look): { pose: Pose; flip: boolean } => {
    const u = B.unit(Lk.id), t = B.tick;
    if (u.state === 'dead') return { pose: 'down', flip: u.facing < 0 };
    if (t < Lk.strikeUntil) return { pose: 'strike', flip: u.facing < 0 };
    const sp = Math.sqrt(Lk.vx * Lk.vx + Lk.vz * Lk.vz), step = Math.floor(Lk.walk / 0.3) % 2;
    if (sp > 0.004) {
      if (Math.abs(Lk.vz) > Math.abs(Lk.vx) * 2.4) return { pose: step ? 'fWalkA' : 'fWalkB', flip: false };
      return { pose: step ? 'walkA' : 'walkB', flip: u.facing < 0 };
    }
    return { pose: 'stand', flip: u.facing < 0 };
  };

  function draw() {
    frameNo++;
    // 카메라: 지난 그림 뒤로 흐른 시뮬 시간만큼 따라간다(멈춘 동안은 안 움직임 · 캡처도 늘 같은 자리)
    const goal = camGoal(camUnits(), L.view, R);
    cam = cam ? camStep(cam, goal, Math.max(0, B.tick - camTick) / 60) : goal; camTick = B.tick;
    CAM = [Math.round(cam[0] * 2 * L.s), Math.round(cam[1] * L.s)];
    S.begin();
    if (field) copyFloor(S, L, field, CAM[0], CAM[1]);
    const f = S.frame, hud = S.hud, p = painterFor(f), t = B.tick;
    const hp = cachedTextPainter(painterFor(hud), hud), fp = cachedTextPainter(p, f);
    // 바닥 쪽: 궁극기 고리(예고 = 디더 · 터짐 = 빛을 더함)
    for (const r of B.rings) {
      const [x, y] = at(L, r.x, r.z), k = (t - r.t0) / Math.max(1, r.t1 - r.t0), T = team(r.team);
      if (r.kind === 'warn') { ellipseRing(f, x, y, 1.8 * 2 * L.s, T.lit, 0.35 + 0.5 * k); ellipseRing(f, x, y, Math.max(2, k * 1.8 * 2 * L.s), T.mid, 0.6); }
      else { const rr = (0.6 + k * 1.6) * 2 * L.s; ellipseRing(f, x, y, rr, k < 0.25 ? hex('#f4f2fa') : T.lit, 1, k < 0.6 ? T.mid : 0); p.glow(x, y, 6 * (1 - k) + 2, T.lit, 0.6 * (1 - k)); }
    }
    // 몸 밑 그림자(디더) → 서 있는 것 · 쓰러진 것(발 자리 순서)
    const order = B.looks.map(Lk => ({ Lk, u: B.unit(Lk.id) })).sort((a, b) => (a.u.state === 'dead' ? -1 : 0) - (b.u.state === 'dead' ? -1 : 0) || b.u.z - a.u.z || a.Lk.id - b.Lk.id);
    for (const { u } of order) { const [x, y] = at(L, u.x, u.z); p.ellipse(x, y, u.state === 'dead' ? 8 : 6, 3, SHADOW, 0.55); }
    for (const { Lk, u } of order) {
      const [x, y] = at(L, u.x, u.z), { pose, flip } = poseOf(Lk);
      const kx = t < Lk.knockUntil ? Lk.knockX * (t < Lk.knockUntil - 2 ? 2 : 1) : 0;
      blitArt(f, artOf(Lk.kind, Lk.team)[pose], x + kx, y, flip, t < Lk.flashUntil && u.state !== 'dead');
    }
    // 화살(곡사 = 포물선 · 직사 = 낮게) + 땅 그림자 점
    for (const a of B.arrows) {
      const k = Math.min(1, (t - a.t0) / (a.t1 - a.t0)), k2 = Math.min(1, k + 0.08);
      const [x, y] = at(L, a.x0 + (a.x1 - a.x0) * k, a.z0 + (a.z1 - a.z0) * k), [x2, y2] = at(L, a.x0 + (a.x1 - a.x0) * k2, a.z0 + (a.z1 - a.z0) * k2);
      const hgt = (q: number) => (a.lob ? 4 * 26 * q * (1 - q) : 0) + 9;
      const sy = y - hgt(k), ey = y2 - hgt(k2), dx = x2 - x, dy = ey - sy, len = Math.sqrt(dx * dx + dy * dy) || 1;
      const ux = dx / len, uy = dy / len;
      p.rect(x, y, 1, 1, SHADOW);
      p.line(Math.round(x - ux * 4), Math.round(sy - uy * 4), Math.round(x), Math.round(sy), hex('#a07a48'));
      p.rect(Math.round(x + ux), Math.round(sy + uy), 1, 1, hex('#e0e6f0'));
    }
    // 피해 숫자(작은 글꼴 · 외곽선): 적이 맞음 = 노랑 · 아군이 맞음 = 붉음
    for (const q of B.pops) {
      const [x, y] = at(L, q.x, q.z), dt = t - q.t0;
      fp.text(q.text, x + 11, y - 15 - Math.min(8, dt * 0.3), q.team === 0 ? hex('#ff8a7a') : hex('#ffd45a'), { font: 'tiny', align: 'left', outline: INK });
    }
    if (B.over) dimFrame(f, INK, 0.5);

    // ── HUD 층(따로 — 밤·빛에 안 묻힘) ──
    // 머리 위: 성향 표식 · 체력띠 · 말풍선
    const boxes: [number, number, number, number, number?][] = [];
    // 가운데 위 알림(방침 바뀜 · 연계)의 자리는 말풍선이 피한다
    if (B.banner && !B.over) { const bw0 = textWidth(B.banner.text, 'big') + 14; boxes.push([Math.round(S.W / 2 - bw0 / 2), L.barH + 3, bw0, 15]); }
    // 1) 인물 몸 · 성향 표식 · 체력띠 자리를 먼저 잡는다(말풍선이 이것들을 가리지 않게 — 인물이 커진 뒤 다시 손봄 2026-11-22)
    const alive = order.filter(o => o.u.state !== 'dead');
    if (!B.over) for (const { Lk, u } of alive) {
      const [x, y] = at(L, u.x, u.z), T = team(Lk.team), hpMax = B.rules.unitTypes[u.type].hp;
      blitSmall(hud, markArt(Lk.mark, Lk.color), x - 3, y - 29);
      bar(hud, x - 7, y - 20, 14, 2, u.hp / hpMax, T.hp, { edge: INK });
      boxes.push([x - 4, y - 30, 9, 9, 1], [x - 8, y - 21, 16, 4, 1], [x - 7, y - 17, 14, 17]);   // 다섯째 값 1 = 표식 · 체력띠(자리가 없을 땐 말풍선이 덮어도 됨)
    }
    // 2) 말풍선(우리 기사만 — battle.ts speakers): 몸 · 표식 · 체력띠 · 다른 말풍선 · 가운데 알림을 피해 빈 자리에(꼬리는 머리 바로 위일 때만)
    if (!B.over) for (const { Lk, u } of [...alive].reverse()) {
      if (!Lk.bubble) continue;
      const [x, y] = at(L, u.x, u.z), T = team(Lk.team);
      if (x < 0 || x >= S.W) continue;   // 화면 밖의 인물은 말풍선도 안 띄움(가장자리 표가 대신)
      const tw = textWidth(Lk.bubble.text, 'mini'), w = tw + 8, h = 13, topY = L.barH + 1;
      // 자리 후보: 머리 위(가운데 · 오른쪽 · 왼쪽)를 한 줄씩 위로 → 머리 옆(오른쪽 · 왼쪽) — 처음 빈 곳. 없으면 이번 그림에선 안 띄움(가리는 것보다 낫다)
      // 가로 후보: 가운데 → 머리 오른쪽 · 왼쪽으로 붙임 → 점점 멀리(꼬리 없이 옆에 뜸)
      const xs = [Math.round(x - w / 2), x - 3, x + 3 - w, x + 10, x - 10 - w, x + 22, x - 22 - w, x + 36, x - 36 - w].map(v => Math.max(1, Math.min(S.W - w - 1, v)));
      let bx = -1, by = -1;
      // 1차 = 모든 것을 피함 · 2차 = 표식 · 체력띠는 덮어도 됨(몸 · 다른 말풍선 · 가운데 알림은 여전히 피함)
      for (const soft of [false, true]) {
        if (bx >= 0) break;
        const free = (px: number, py: number) => px >= 1 && px + w <= S.W - 1 && py >= topY && !boxes.some(o => !(soft && o[4]) && px < o[0] + o[2] && px + w > o[0] && py < o[1] + o[3] && py + h > o[1]);
        for (let yy = Math.max(topY, y - 45); yy >= topY && bx < 0; yy -= h + 1) for (const xx of xs) if (free(xx, yy)) { bx = xx; by = yy; break; }
        for (const yy of [y - 32, y - 18]) for (const xx of xs.slice(3)) if (bx < 0 && free(xx, yy)) { bx = xx; by = yy; }
      }
      if (bx < 0) continue;
      boxes.push([bx, by, w, h]);
      panel(hud, bx, by, w, h, { accent: T.lit, alpha: 0.92, edge: shade(T.mid, 0.2) });
      hp.text(Lk.bubble.text, bx + 4, by + 3, UI.text);
      if (by + h <= y - 30 && x >= bx + 2 && x <= bx + w - 3) { const tx = Math.max(bx + 2, Math.min(bx + w - 3, x)); fill(hud, tx, by + h, 1, 2, shade(T.mid, 0.2)); }
    }
    // 3) 화면 밖 표시(가장자리의 작은 표): 살아 있는 적 = 빨간 화살촉(그쪽을 가리킴) · 쓰러진 아군 = 파란 네모에 ×
    if (!B.over) {
      const yTop = L.barH + 5, yBot = L.btns[0].y - 8;
      for (const { Lk, u } of order) {
        const dead = u.state === 'dead';
        if (Lk.team === 0 ? !dead : dead) continue;
        const [x, y] = at(L, u.x, u.z), cy = y - 8;
        if (x >= 2 && x < S.W - 2 && cy >= yTop && cy <= yBot) continue;
        const ex = Math.max(4, Math.min(S.W - 5, x)), ey = Math.max(yTop, Math.min(yBot, cy));
        if (Lk.team === 0) { fill(hud, ex - 3, ey - 3, 7, 7, INK); fill(hud, ex - 2, ey - 2, 5, 5, ALLY.mid); for (let i = -1; i <= 1; i++) { fill(hud, ex + i, ey + i, 1, 1, INK); fill(hud, ex + i, ey - i, 1, 1, INK); } continue; }
        const dx = x < 2 ? -1 : x >= S.W - 2 ? 1 : 0, dy = dx ? 0 : cy < yTop ? -1 : 1;
        for (let r = 0; r < 4; r++) {   // 화살촉: 바깥쪽이 뾰족(외곽선 INK + 칠 FOE)
          const len = 4 - r;
          if (dx) { const xx = ex + dx * r; fill(hud, xx, ey - len, 1, len * 2 + 1, INK); if (len > 1) fill(hud, xx, ey - len + 1, 1, len * 2 - 1, FOE.hp); }
          else { const yy = ey + dy * r; fill(hud, ex - len, yy, len * 2 + 1, 1, INK); if (len > 1) fill(hud, ex - len + 1, yy, len * 2 - 1, 1, FOE.hp); }
        }
      }
    }
    // 위 띠: 양 팀 체력 · 남은 시간
    panel(hud, 0, 0, S.W, L.barH, { alpha: 0.88 });
    const ratio = (tm: number) => { let a = 0, b = 0; for (const Lk of B.looks) if (Lk.team === tm) { const u = B.unit(Lk.id); a += Math.max(0, u.hp); b += B.rules.unitTypes[u.type].hp; } return b ? a / b : 0; };
    const bw = Math.max(40, Math.min(110, Math.floor(S.W * 0.26)));
    hp.text('아군', 4, 3, ALLY.lit); bar(hud, 24, 5, bw, 4, ratio(0), ALLY.hp, { edge: INK });
    hp.text('적', S.W - 12, 3, FOE.lit); bar(hud, S.W - 16 - bw, 5, bw, 4, ratio(1), FOE.hp, { edge: INK });
    const sec = Math.ceil(B.timeLeftSec());
    hp.text(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, Math.round(S.W / 2), 2, UI.text, { font: 'big', align: 'center' });
    if (B.banner && !B.over) {
      const tw = textWidth(B.banner.text, 'big'), w = tw + 14;
      panel(hud, Math.round(S.W / 2 - w / 2), L.barH + 3, w, 15, { accent: hex('#ffd45a'), alpha: 0.9 });
      hp.text(B.banner.text, Math.round(S.W / 2), L.barH + 6, hex('#ffd45a'), { font: 'big', align: 'center' });
    }
    // 방침 단추 셋(손가락 크기 · 고른 것 = 파랑 · 다시 바꿀 수 있을 때까지 아래 띠가 줄어듦)
    if (!B.over) {
      const cdLeft = Math.max(0, B.tacticReadyAt - t), cdAll = Math.max(1, Math.round((B.rules.arena!.tactics!.cooldownSec ?? 1) * 60));
      L.btns.forEach((b, i) => {
        const on = B.tactic === i, flash = press && press.i === i && frameNo < press.until;
        const edge = flash && !press!.ok ? UI.danger : on ? ALLY.lit : UI.edgeHi;
        panel(hud, b.x, b.y, b.w, b.h, { fill: on ? ALLY.mid : UI.panel, alpha: 0.94, edge, hi: on ? shade(ALLY.lit, 0.4) : undefined, accent: on ? hex('#ffd45a') : undefined });
        hp.text(B.tacticLabels[i] ?? '', b.x + Math.round(b.w / 2), b.y + Math.round((b.h - 10) / 2), on ? UI.text : cdLeft ? UI.faint : UI.dim, { font: 'big', align: 'center' });
        hp.text(String(i + 1), b.x + 4, b.y + 3, UI.faint, { font: 'tiny' });
        if (!on && cdLeft) fill(hud, b.x + 3, b.y + b.h - 3, Math.round(((b.w - 6) * cdLeft) / cdAll), 1, UI.dim);
      });
    } else {
      const r = B.world.result!, win = r.outcome === 'win', lose = r.outcome === 'lose';
      const head = win ? '이김' : lose ? '짐' : '비김 (시간 끝)', w = Math.max(L.again.w + 40, textWidth(head, 'title') + 40), h = 50 + L.again.h;
      const x0 = Math.round(S.W / 2 - w / 2), y0 = L.again.y - 44;
      panel(hud, x0, y0, w, h, { accent: win ? UI.ok : lose ? UI.danger : UI.dim, alpha: 0.94 });
      hp.text(head, Math.round(S.W / 2), y0 + 8, win ? UI.ok : lose ? UI.danger : UI.text, { font: 'title', align: 'center', outline: INK });
      hp.text(`남은 기사  아군 ${r.allyAlive} · 적 ${r.enemyAlive}`, Math.round(S.W / 2), y0 + 26, UI.dim, { align: 'center' });
      const a = L.again;
      panel(hud, a.x, a.y, a.w, a.h, { fill: ALLY.mid, edge: ALLY.lit, hi: shade(ALLY.lit, 0.4), alpha: 0.96 });
      hp.text('다시', a.x + Math.round(a.w / 2), a.y + Math.round((a.h - 10) / 2), UI.text, { font: 'big', align: 'center' });
    }
    S.present();
  }

  const doPress = (i: number) => { const r = B.press(i); press = { i, until: frameNo + 20, ok: r !== 'wait' }; return r; };
  const restart = () => { B.reset(); press = null; cam = null; camTick = 0; draw(); };
  const hit = (b: { x: number; y: number; w: number; h: number }, x: number, y: number) => x >= b.x - 2 && x < b.x + b.w + 2 && y >= b.y - 2 && y < b.y + b.h + 2;
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    const [x, y] = S.toView(e.clientX, e.clientY);
    if (B.over) { if (hit(L.again, x, y)) restart(); return; }
    L.btns.forEach((b, i) => { if (hit(b, x, y)) doPress(i); });
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('keydown', e => {
    if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') doPress(Number(e.code.slice(5)) - 1);
    else if (e.code === 'KeyR' || (B.over && (e.code === 'Enter' || e.code === 'Space'))) restart();
  });
  addEventListener('resize', refit);
  window.visualViewport?.addEventListener('resize', refit);
  refit();

  // 시험·캡처용 손잡이(사람 화면에는 안 보임)
  (window as unknown as { __pixel: unknown }).__pixel = {
    ready: true, battle: B, screen: S, layout: () => L,
    run(n: number) { for (let i = 0; i < n && !B.over; i++) B.stepOnce(); draw(); return B.tick; },
    press: (i: number) => doPress(i), restart, draw,
    fill: () => { const r = canvas.getBoundingClientRect(); return { cw: r.width, ch: r.height, vw: innerWidth, vh: innerHeight, W: S.W, H: S.H, k: S.k, dpr: S.dpr }; },
  };

  let last = performance.now(), acc = 0;
  const tick = (now: number) => {
    acc += HOLD ? 0 : Math.min(0.1, (now - last) / 1000) * SPEED; last = now;
    let steps = 0;
    while (acc >= STEP && steps < MAX_STEPS) { B.stepOnce(); acc -= STEP; steps++; }
    if (steps === MAX_STEPS) acc = Math.min(acc, STEP);
    if (steps) draw();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

start().catch(err => {
  console.error(err);
  const box = document.createElement('pre');
  box.style.cssText = 'color:#e8e4f0;padding:24px;white-space:pre-wrap';
  box.textContent = `시작하지 못했습니다:\n${err?.stack ?? err}`;
  document.body.replaceChildren(box);
});

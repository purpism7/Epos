// 더미 그림의 «글자 칸»(순수 — 색도 화면도 모른다 · Node 시험이 외곽선을 센다). 색으로 바꾸고 화면에 놓는 것은 dummyArt.ts.
// 글자: D·M·L·H = 진영 색(어둠 → 반짝) · n·m·w = 쇠 · O·o = 나무 · S·s = 살 · b = 뿔 · q = 활시위 · e = 눈가리개/눈 · k = 외곽선.
export const ART_W = 24, ART_H = 20;
/** 그림의 발 자리(이 점이 땅 위 유닛 자리에 온다). */
export const FOOT_X = 12, FOOT_Y = 18;

export type Kind = 'spear' | 'sword' | 'bow' | 'brute' | 'archer';
export type Pose = 'stand' | 'walkA' | 'walkB' | 'strike' | 'fStand' | 'fWalkA' | 'fWalkB' | 'down';
export const POSES: readonly Pose[] = ['stand', 'walkA', 'walkB', 'strike', 'fStand', 'fWalkA', 'fWalkB', 'down'];
export type Art = { w: number; h: number; img: Uint32Array };


import { knightRows } from './knightRows.ts';

export class Grid {
  c: string[] = new Array(ART_W * ART_H).fill('.');
  set(x: number, y: number, ch: string) { if (x >= 0 && y >= 0 && x < ART_W && y < ART_H) this.c[y * ART_W + x] = ch; }
  at(x: number, y: number) { return x >= 0 && y >= 0 && x < ART_W && y < ART_H ? this.c[y * ART_W + x] : '.'; }
  /** 부위 하나: 가운데 = 중간, 왼쪽 줄·윗줄 = 밝음, 오른쪽 줄·아랫줄 = 어둠(빛은 왼쪽 위). r = 색 갈래 [어둠, 중간, 밝음]. */
  box(x: number, y: number, w: number, h: number, r: readonly [string, string, string]) {
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const left = u === 0 && w > 1, top = v === 0 && h > 1, right = u === w - 1 && w > 1, bottom = v === h - 1 && h > 2;
      this.set(x + u, y + v, right || bottom ? r[0] : left || top ? r[2] : r[1]);
    }
  }
  line(x0: number, y0: number, x1: number, y1: number, ch: string) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) this.set(Math.round(x0 + ((x1 - x0) * i) / (n || 1)), Math.round(y0 + ((y1 - y0) * i) / (n || 1)), ch);
  }
  /** 외곽선: 비어 있고 여덟 이웃 중 하나라도 채워진 칸 = k. */
  outline() {
    const out = this.c.slice();
    for (let y = 0; y < ART_H; y++) for (let x = 0; x < ART_W; x++) {
      if (this.at(x, y) !== '.') continue;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) { const t = this.at(x + dx, y + dy); if (t !== '.' && t !== 'k') { near = true; break; } }
      if (near) out[y * ART_W + x] = 'k';
    }
    this.c = out;
  }
}

const T: readonly [string, string, string] = ['D', 'M', 'L'];
const METAL: readonly [string, string, string] = ['n', 'm', 'w'];
const WOOD: readonly [string, string, string] = ['O', 'o', 'o'];
const SKIN: readonly [string, string, string] = ['S', 's', 's'];

/** 다리(옆): 서기 = 두 다리 · 걷기 A = 벌림 · 걷기 B = 뒷발 듦. 아래 보기: 두 다리 나란히, 걷기마다 한쪽을 든다. */
function legs(g: Grid, pose: Pose, top: number, short = false) {
  const bot = 17, h = bot - top + 1, boot = (x: number, y: number) => { g.set(x, y, 'n'); g.set(x + 1, y, 'n'); };
  const leg = (x: number, lift = 0) => { g.box(x, top, 2, h - lift, T); boot(x, bot - lift); };
  if (pose === 'walkA') { leg(8); leg(13); }
  else if (pose === 'walkB') { leg(10, 1); leg(12); }
  else if (pose === 'fWalkA') { leg(9, 1); leg(13); }
  else if (pose === 'fWalkB') { leg(9); leg(13, 1); }
  else if (pose === 'fStand') { leg(9); leg(13); }
  else { leg(9); leg(short ? 12 : 12); }
}

const front = (p: Pose) => p === 'fStand' || p === 'fWalkA' || p === 'fWalkB';

/** 기사 몸(아군 셋 · 적 궁수): 몸통 · 팔 · 머리. hood = 두건(활 쓰는 이). */
function knightBody(g: Grid, pose: Pose, hood: boolean) {
  legs(g, pose, 14);
  if (front(pose)) {
    g.box(9, 8, 6, 6, T); g.box(9, 13, 6, 1, WOOD);                 // 몸통 · 허리띠
    g.box(8, 9, 1, 4, T); g.box(15, 9, 1, 4, T);                    // 두 팔
    if (hood) { g.box(9, 2, 6, 6, T); g.box(10, 4, 4, 3, SKIN); g.set(10, 5, 'k'); g.set(13, 5, 'k'); }
    else { g.box(9, 2, 6, 6, METAL); g.box(10, 5, 4, 1, ['e', 'e', 'e']); g.set(11, 1, 'L'); g.set(12, 1, 'L'); }
    return;
  }
  g.box(9, 8, 6, 6, T); g.box(9, 13, 6, 1, WOOD);
  g.box(14, 9, 2, 3, T);                                             // 앞팔(오른쪽 = 바라보는 쪽)
  if (hood) { g.box(9, 2, 6, 6, T); g.box(12, 4, 3, 3, SKIN); g.set(14, 5, 'k'); g.set(9, 1, 'M'); }
  else { g.box(9, 2, 6, 6, METAL); g.set(13, 5, 'e'); g.set(14, 5, 'e'); g.set(10, 1, 'L'); g.set(11, 1, 'L'); }
}

/** 잡몹 몸(적 · 가까이 붙음): 구부정하고 넓다 · 뿔 · 노란 눈 · 짧은 다리. */
function bruteBody(g: Grid, pose: Pose) {
  legs(g, pose, 15, true);
  if (front(pose)) {
    g.box(8, 8, 8, 7, T); g.box(9, 4, 6, 5, T);
    g.set(10, 6, 'e'); g.set(13, 6, 'e'); g.set(8, 3, 'b'); g.set(15, 3, 'b'); g.set(8, 4, 'b'); g.set(15, 4, 'b');
    g.box(7, 9, 1, 4, T); g.box(16, 9, 1, 4, T);
    return;
  }
  g.box(7, 8, 8, 7, T);                                              // 둥근 몸통
  g.box(11, 5, 5, 5, T);                                             // 앞으로 내민 머리
  g.set(14, 7, 'e'); g.set(15, 7, 'e'); g.set(12, 4, 'b'); g.set(12, 3, 'b'); g.set(15, 4, 'b');
  g.box(14, 10, 2, 3, T);
}

function weapon(g: Grid, kind: Kind, pose: Pose) {
  const strike = pose === 'strike';
  if (kind === 'spear') {
    if (strike) { g.line(12, 10, 19, 10, 'o'); g.set(21, 10, 'w'); g.set(22, 10, 'w'); g.set(20, 10, 'm'); g.set(20, 9, 'm'); g.set(20, 11, 'm'); }
    else { const x = 16; g.line(x, 4, x, 17, 'o'); g.set(x, 1, 'w'); g.set(x, 2, 'w'); g.set(x, 3, 'm'); g.set(x - 1, 3, 'm'); g.set(x + 1, 3, 'm'); }
  } else if (kind === 'sword') {
    if (front(pose)) { g.box(7, 8, 2, 5, METAL); g.line(16, 4, 16, 10, 'w'); g.set(16, 11, 'O'); g.set(15, 11, 'O'); g.set(17, 11, 'O'); return; }
    if (strike) { g.box(11, 8, 3, 5, METAL); g.line(16, 9, 21, 9, 'w'); g.set(15, 9, 'O'); g.set(15, 8, 'O'); g.set(15, 10, 'O'); }
    else { g.box(15, 8, 3, 6, METAL); g.set(16, 10, 'H'); g.line(8, 3, 8, 9, 'w'); g.set(8, 10, 'O'); g.set(7, 10, 'O'); g.set(9, 10, 'O'); }
  } else if (kind === 'bow' || kind === 'archer') {
    if (front(pose)) { g.line(16, 6, 16, 13, 'o'); g.set(17, 5, 'o'); g.set(17, 14, 'o'); return; }
    // 활 — 옆: 바라보는 쪽에 반달 · 때리기 = 시위를 당기고 화살
    g.line(17, 7, 17, 12, 'o'); g.set(16, 5, 'o'); g.set(16, 6, 'o'); g.set(16, 13, 'o'); g.set(16, 14, 'o');
    if (strike) { g.line(15, 6, 13, 9, 'q'); g.line(13, 9, 15, 13, 'q'); g.line(13, 9, 21, 9, 'o'); g.set(22, 9, 'w'); }
    else g.line(15, 6, 15, 13, 'q');
  } else if (kind === 'brute') {
    if (front(pose)) { g.line(17, 9, 17, 15, 'o'); g.box(16, 14, 3, 3, WOOD); return; }
    if (strike) { g.line(15, 8, 19, 8, 'o'); g.box(19, 6, 4, 4, WOOD); g.set(20, 6, 'b'); }
    else { g.line(16, 10, 16, 14, 'o'); g.box(15, 14, 3, 3, WOOD); g.set(15, 14, 'b'); }
  }
}

/** 쓰러짐(체력 0 — 사망이 아니라 쓰러짐): 옆으로 누운 몸 + 떨어진 무기. */
function downBody(g: Grid, kind: Kind) {
  const brute = kind === 'brute';
  g.box(3, 13, 5, 4, brute ? T : kind === 'bow' || kind === 'archer' ? T : METAL);   // 머리
  g.box(8, 14, 7, 3, T); g.box(15, 15, 5, 2, T); g.set(20, 15, 'n'); g.set(20, 16, 'n');
  if (brute) { g.set(3, 12, 'b'); g.set(5, 12, 'b'); }
  g.line(4, 18, 19, 18, kind === 'sword' ? 'w' : 'o');
}

export function build(kind: Kind, pose: Pose): Grid {
  const g = new Grid();
  // 기사 셋(2026-11-22): 기준 그림을 보고 적은 글자 줄(knightRows.ts)을 16 × 16 칸으로 놓는다 — 발 = 칸 아래 가운데
  const drawn = knightRows(kind, pose);
  if (drawn) drawn.forEach((r, v) => [...r].forEach((ch, u) => { if (ch !== '.') g.set(u + 4, v + 2, ch); }));
  else if (pose === 'down') downBody(g, kind);
  else {
    // 몸 뒤로 가는 무기(검의 칼날 — 옆 서기)는 몸보다 먼저, 나머지는 몸 위에
    if (kind === 'brute') bruteBody(g, pose); else knightBody(g, pose, kind === 'bow' || kind === 'archer');
    weapon(g, kind, pose);
  }
  g.outline();
  return g;
}

/** 확인용: 한 갈래 한 자세의 글자 칸(시험이 외곽선을 센다). */
export function artRows(kind: Kind, pose: Pose): string[] {
  const g = build(kind, pose), rows: string[] = [];
  for (let y = 0; y < ART_H; y++) rows.push(g.c.slice(y * ART_W, (y + 1) * ART_W).join(''));
  return rows;
}


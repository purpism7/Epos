// 더미 그림(2026-11-21 점 그림 장면 시험 — 본 그림은 아트 담당이 나중에 갈아 끼운다).
// 모두 코드로 만든다: 글자 칸(24 × 20)에 부위를 채우고(빛은 왼쪽 위 — 왼쪽·위 밝게 · 오른쪽·아래 어둡게) → 비어 있는 칸 중 채운 칸에
// 닿은 곳을 외곽선 한 색(INK)으로 둘러 «외곽선 끊김 없음»을 만든 다음 → 색표로 바꾼다. 회전·확대 없음(점 그림 틀 화풍 규칙).
// 갈래: 기사 셋(창 · 검과 방패 · 활 — 아군 파랑) · 적 둘(가까이 붙는 잡몹 · 쏘는 궁수 — 적 빨강).
// 자세: 옆(서기 · 걷기 2 · 때리기) · 아래(서기 · 걷기 2) · 쓰러짐. 왼쪽은 옆을 좌우로 뒤집어 그린다.
import { hex } from 'pixelfx';
import { INK } from '../src/palette.js';

import { KNIGHT_PAL, isDrawnKnight } from './knightRows.ts';
import { ART_W, ART_H, FOOT_X, FOOT_Y, POSES, build, type Grid, type Kind, type Pose, type Art } from './dummyShapes.ts';
export type { Kind, Pose, Art };

/** 진영 색(00_아트-뼈대 2절 — 아군 파랑 · 적 빨강): 어둠 → 중간 → 밝음 → 반짝. */
const TEAM_RAMP = {
  ally: ['#1c2656', '#2e4a98', '#4c7cd6', '#9cc4ff'],
  enemy: ['#4a1418', '#8c2a24', '#cc4a36', '#ff9e7a'],
} as const;
const COMMON: Record<string, string> = {
  n: '#3a3e4e', m: '#7a8296', w: '#c8d0e0',   // 쇠(어둠 · 중간 · 밝음)
  O: '#3e2a18', o: '#7a5430',                 // 나무
  S: '#a0644a', s: '#e0a080',                 // 살
  b: '#d8ccb0',                               // 뿔(잡몹)
  q: '#e8e4d8',                               // 활시위
};
const ACCENT = { ally: '#ffd45a', enemy: '#e8f070' } as const;   // 아군 = 따뜻한 눈가리개 · 적 = 노란 눈

/** 색표(글자 → 색): 진영 갈래 + 공통. */
function paletteFor(team: 'ally' | 'enemy'): Record<string, number> {
  const R = TEAM_RAMP[team], out: Record<string, number> = { D: hex(R[0]), M: hex(R[1]), L: hex(R[2]), H: hex(R[3]), e: hex(ACCENT[team]), k: INK };
  for (const [k, v] of Object.entries(COMMON)) out[k] = hex(v);
  return out;
}

const toArt = (g: Grid, pal: Record<string, number>, dimDown: boolean): Art => {
  const img = new Uint32Array(ART_W * ART_H);
  g.c.forEach((ch, i) => {
    if (ch === '.') return;
    let c = pal[ch] ?? 0;
    if (dimDown && ch !== 'k') c = (((c >>> 1) & 0x7f7f7f) | ((c >>> 2) & 0x3f3f3f) | 0xff000000) >>> 0;   // 쓰러진 몸은 한 단 어둡게(서 있는 것이 먼저 보이게)
    img[i] = c;
  });
  return { w: ART_W, h: ART_H, img };
};

export type ArtSet = Record<Pose, Art>;
/** 갈래 × 진영의 자세 전부(처음 한 번 만든다). */
export function makeArtSet(kind: Kind, team: 'ally' | 'enemy'): ArtSet {
  // 기사 셋은 기준 그림의 색표(아군 파랑은 망토 · 방패 · 목도리로 남음) · 적과 그 밖은 진영 색표
  const pal = isDrawnKnight(kind) ? Object.fromEntries(Object.entries(KNIGHT_PAL).map(([k, v]) => [k, k === 'k' ? INK : hex(v)])) : paletteFor(team), out = {} as ArtSet;
  for (const p of POSES) out[p] = toArt(build(kind, p), pal, p === 'down');
  return out;
}

const PALE = hex('#f4f2fa');
// hex() 는 부호 있는 수를 돌려주고 그림 칸(Uint32Array)은 부호 없는 수라 그대로 견주면 늘 다르다 — 맞은 순간 외곽선까지 하얘지던 것(2026-11-22 고침)
const INK_U = INK >>> 0;
/**
 * 그림을 화면에 놓는다: 발 자리 = (x, y) · flip = 왼쪽을 바라봄(좌우 뒤집기) · white = 맞은 순간(외곽선만 두고 하양 — 점 그림 틀 화풍 «맞으면 한 프레임 하양»).
 * 0 = 비침. 정수 자리만(반 픽셀 없음).
 */
export function blitArt(frame: { w: number; h: number; ox: number; oy: number; color: Uint32Array }, a: Art, x: number, y: number, flip: boolean, white: boolean) {
  const C = frame.color, fw = frame.w, fh = frame.h, x0 = Math.round(x) - FOOT_X - frame.ox, y0 = Math.round(y) - FOOT_Y - frame.oy;
  for (let v = 0; v < a.h; v++) {
    const yy = y0 + v; if (yy < 0 || yy >= fh) continue;
    for (let u = 0; u < a.w; u++) {
      const c = a.img[v * a.w + (flip ? a.w - 1 - u : u)]; if (!c) continue;
      const xx = x0 + u; if (xx < 0 || xx >= fw) continue;
      C[yy * fw + xx] = white && c !== INK_U ? PALE : c;
    }
  }
}

// ── 성향 표식(7 × 7 · 외곽선 k · 칠 = 성향 색): 지금 통의 성향 그림과 같은 뜻(보호 = 방패 · 고수 = 깃발 · 후방 = 뒤 화살 · 결투 = 엇갈린 칼 · 돌파 = 번개 · 회피 = 뒤로 · …)
const MARK_ROWS: Record<string, string[]> = {
  shield: ['kkkkkkk', 'kxxxxxk', 'kxxxxxk', 'kxxxxxk', '.kxxxk.', '..kxk..', '...k...'],
  flag: ['kkkkk..', 'kxxxxk.', 'kxxxxxk', 'kxxxxk.', 'kkkkk..', 'kk.....', 'kk.....'],
  rear: ['...k...', '..kxk..', '.kxxxk.', 'kkxxxkk', '..kxk..', '..kxk..', '..kkk..'],
  swords: ['kk...kk', 'kxk.kxk', '.kxkxk.', '..kxk..', '.kxkxk.', 'kxk.kxk', 'kk...kk'],
  bolt: ['...kkk.', '..kxxk.', '.kxxk..', 'kxxxxxk', '..kxxk.', '.kxxk..', '.kkk...'],
  back: ['..k....', '.kxkkkk', 'kxxxxxk', '.kxkkkk', '..k....', '.......', '.......'],
  anchor: ['..kkk..', '..kxk..', 'kkkxkkk', '..kxk..', 'kxkxkxk', '.kxxxk.', '..kkk..'],
  chase: ['....k..', 'kkkkxk.', 'kxxxxxk', 'kkkkxk.', '....k..', '.......', '.......'],
  hourglass: ['kkkkkkk', '.kxxxk.', '..kxk..', '..kxk..', '.kxxxk.', 'kxxxxxk', 'kkkkkkk'],
  burst: ['k..k..k', '.kxkxk.', '.kxxxk.', 'kxxxxxk', '.kxxxk.', '.kxkxk.', 'k..k..k'],
  star: ['...k...', '..kxk..', 'kkxxxkk', '.kxxxk.', '..kxk..', '.kk.kk.', '.......'],
};
const marks = new Map<string, Art>();
/** 성향 표식 그림(이름 = arenaText.json 성향 icon) · color = 성향 색. 없는 이름은 별. */
export function markArt(name: string, color: string): Art {
  const key = `${name}|${color}`; let a = marks.get(key);
  if (!a) {
    const rows = MARK_ROWS[name] ?? MARK_ROWS.star, w = 7, h = 7, img = new Uint32Array(w * h), c = hex(color);
    rows.forEach((r, v) => [...r].forEach((ch, u) => { if (ch === 'k') img[v * w + u] = INK; else if (ch === 'x') img[v * w + u] = c; }));
    marks.set(key, (a = { w, h, img }));
  }
  return a;
}
/** 표식처럼 작은 그림을 왼쪽 위 (x, y) 에. */
export function blitSmall(frame: { w: number; h: number; ox: number; oy: number; color: Uint32Array }, a: Art, x: number, y: number) {
  const C = frame.color, fw = frame.w, fh = frame.h, x0 = Math.round(x) - frame.ox, y0 = Math.round(y) - frame.oy;
  for (let v = 0; v < a.h; v++) { const yy = y0 + v; if (yy < 0 || yy >= fh) continue; for (let u = 0; u < a.w; u++) { const c = a.img[v * a.w + u], xx = x0 + u; if (c && xx >= 0 && xx < fw) C[yy * fw + xx] = c; } }
}

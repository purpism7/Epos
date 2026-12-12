// 기사 셋의 점 그림(2026-11-22 — 기준 그림을 보고 점 하나하나를 글자 줄로 적음 · 기록 = pixel/docs/그림-기록.md).
// 순수 데이터(색도 화면도 모른다): 한 칸 = 16 × 16(때리기만 오른쪽으로 더 나감) · 글자 = 색표 KNIGHT_PAL 의 열쇠 · '.' = 비침.
// 외곽선은 적지 않아도 된다(dummyShapes 의 outline() 이 칠한 칸 둘레를 INK 로 두름) — 안쪽의 나눔선만 'k' 로 적는다.
// 빛은 왼쪽 위: 왼쪽 · 윗면 = 밝은 글자(a · b · h …), 오른쪽 · 아래 = 어두운 글자(d · N · H …).
// 한 자세 = 겹(layer) 몇 장을 차례로 덮음: 몸 → 다리 → 무기 → 방패. '.' 는 아래 겹을 그대로 둔다.
import type { Kind, Pose } from './dummyShapes.ts';

/** 기사 색표(글자 → 색). 아군 표시 파랑(b · B · N)은 세 기사 모두 몸에 남긴다(망토 · 방패 · 목도리). */
export const KNIGHT_PAL: Record<string, string> = {
  k: '#141019',                                  // 외곽선 · 나눔선(INK)
  s: '#f0c098', S: '#c08868',                    // 살
  N: '#182c78', B: '#2a4cc0', b: '#4a7af0',      // 파랑(어둠 · 중간 · 밝음) — 눈도 N
  a: '#e6ecf2', m: '#a9b4c2', d: '#6b7688',      // 은갑옷
  w: '#f4f7fa', p: '#33448c',                    // 날 · 창대
  h: '#f0cf78', H: '#b98a3a',                    // 금발(창)
  r: '#e0483a', R: '#9a2a2a',                    // 빨간 머리(검)
  g: '#4e7a3e', G: '#2e5430', j: '#1c3420',      // 짙은 초록 두건·망토(활)
  l: '#a8784a', L: '#6e4a2c',                    // 가죽
  o: '#9a6a38', O: '#5a3a1c',                    // 나무(활 · 손잡이 · 화살통)
  q: '#e8e4d8',                                  // 활시위 · 깃
};

type Layer = { rows: string[]; dx?: number; dy?: number };
const L = (rows: string[], dx = 0, dy = 0): Layer => ({ rows, dx, dy });

// ── 다리(옆 — 오른쪽을 봄): X 밝음 · Y 어둠 · Z 신(기사마다 글자를 바꿔 끼움) ──
const SIDE_LEGS: Record<'stand' | 'walkA' | 'walkB', string[]> = {
  stand: ['....XY.XY.......', '....XY.XY.......', '....XY.XY.......', '....ZZ.ZZ.......'],
  walkA: ['....XY.XY.......', '...XY...XY......', '..XY.....XY.....', '..ZZ.....ZZ.....'],
  walkB: ['.....XY.XY......', '....XY..XY......', '...ZZ...XY......', '........ZZ......'],
};
const legs = (pose: 'stand' | 'walkA' | 'walkB', X: string, Y: string, Z: string) =>
  L(SIDE_LEGS[pose].map(r => r.replace(/X/g, X).replace(/Y/g, Y).replace(/Z/g, Z)), 0, 12);

type Set = { front: Layer[]; side: Layer[]; strike: Layer[]; legs: [string, string, string]; down: Layer[] };

// ── 창 기사(포치 자리): 금발 · 은갑옷 · 파란 망토 · 가운데 파란 천 · 긴 창 ──
const SPEAR: Set = {
  // 아래(앞) 보기 = 팀장 본보기(2026-11-22 dot-spear-rows)를 풀어 적고 다듬음
  front: [L([
    '.w....kkkkk.....',
    'kwk..khhhhhk....',
    'kwk..khhhhHk....',
    '.k...ksNsNsk....',
    '.p..kkkssskkk...',
    '.p.kbbkaaakbbk..',
    '.pkbbaaamaaaBbk.',
    'aakbBkaamadkBBk.',
    '.pkbBkammmdkBBk.',
    '.pkbBkbbbBBkBNk.',
    '.pkBBkabbBdkBNk.',
    '.pkBBkabBBdkNNk.',
    '.pkBNkakBkdkNNk.',
    '.pkBNkakkkdkNNk.',
    '.p.kkkak.kdkkk..',
    '.w..kkkk.kkkk...',
  ])],
  side: [L([
    '...........w....',
    '....hhhh..mwm...',
    '...hhhhhh..p....',
    '...hhhhsss.p....',
    '...HhhsNs..p....',
    '..bbHsss...p....',
    '.bbkaaaaa..p....',
    '.bBkaamaaaaa....',
    '.bBkammadd.p....',
    '.bBkbbbBBd.p....',
    '.bBkabbBBd.p....',
    '.BNkabBBNd.p....',
    '.BNN.......p....',
    '..NN.......p....',
    '...........p....',
    '...........w....',
  ])],
  strike: [L([
    '................',
    '....hhhh........',
    '...hhhhhh.......',
    '...hhhhsss......',
    '...HhhsNs.......',
    '..bbHsss........',
    '.bbkaaaaa......m.',
    '.bBkaamaaaappppwww',
    '.bBkammadd.....m.',
    '.bBkbbbBBd......',
    '.bBkabbBBd......',
    '.BNkabBBNd......',
    '.BNN............',
    '..NN............',
  ])],
  legs: ['a', 'd', 'd'],
  down: [L([
    '..hhh...........',
    '.hhhsabbbBBNN...',
    '.Hhssaammaddad..',
    '..k.kbbBBN.mm.dd',
  ], 0, 11), L(['.wppppppppppppw.'], 0, 15)],
};

// ── 검과 방패 기사(라디아 자리): 짧은 빨간 머리 · 은갑옷에 파란 테 · 짧은 파란 망토 · 한 손 검 · 큰 둥근 파란 방패 ──
const SWORD_SHIELD_FRONT = L([
  '.kBBBk.',
  'kBbbbNk',
  'kbbwbNk',
  'kBbbbNk',
  'kBbbNNk',
  '.kNNNk.',
], 9, 6);
const SWORD: Set = {
  front: [L([
    '..w.............',
    '..w...rrrr......',
    '..w..rrrrrR.....',
    '..w..rrrrRR.....',
    '..m..rsNsNR.....',
    '.OOO..ssss......',
    '..aa.bBaaBb.....',
    '...abbaamaBb....',
    '....baammadB....',
    '....kbBaaBdk....',
    '....kaBBBadk....',
    '....kabbBadk....',
    '.....aa..dd.....',
    '.....Ba..Bd.....',
    '.....aa..dd.....',
    '.....mm..mm.....',
  ]), SWORD_SHIELD_FRONT],
  side: [L([
    '...w............',
    '...w.rrrr.......',
    '...wrrrrrr......',
    '...wrrrrss......',
    '...mRrsNs.......',
    '..OOORss........',
    '..bbaaaa........',
    '..bkaama........',
    '..bkamma........',
    '..BkbBad........',
    '...kaBBd........',
    '...kabBd........',
  ]), L([
    '.kBk.',
    'kBbBk',
    'kbwBk',
    'kbbNk',
    'kBbNk',
    '.kNk.',
  ], 7, 6)],
  strike: [L([
    '................',
    '.....rrrr.......',
    '....rrrrrr......',
    '....rrrrss......',
    '....RrsNs.......',
    '....Rsss........',
    '..bbaaaa..O.....',
    '..bkaamaaaOwwwwwm',
    '..bkamma..O.....',
    '..BkbBad........',
    '...kaBBd........',
    '...kabBd........',
  ]), L([
    '.kBk.',
    'kBbBk',
    'kbwBk',
    'kbbNk',
    '.kNk.',
  ], 3, 7)],
  legs: ['a', 'B', 'm'],
  down: [L([
    '..rrr....kBBBk..',
    '.rrrsaBaakBbwNk.',
    '.Rrssaammadk.ad.',
    '..k..bbB.mm..mm.',
  ], 0, 11), L(['...Owwwwwm......'], 0, 15)],
};

// ── 활 기사(노르테 자리): 짙은 초록 두건과 망토 · 파란 목도리와 파란 앞천 · 갈색 가죽 · 긴 나무 활 · 등의 화살통 ──
const BOW: Set = {
  front: [L([
    '..q...gggg......',
    '..qo.ggGGgg..o..',
    '..oo.gGsssGg..o.',
    '...o.gsNsNsG..o.',
    '.....gssssGG..oq',
    '....gbbbbbbG..oq',
    '...gGlbbbblGG.oq',
    '...glllbbllLGlo.',
    '...gllLOOLLLG.oq',
    '...gGlbbbbLGG.oq',
    '...gG.bbbB.GG.o.',
    '...GG.lbbL.Gj.o.',
    '...Gj.lL.LL.j.o.',
    '....j.lL.LL..o..',
    '......oO.oO..o..',
    '......oO.oO.....',
  ])],
  side: [L([
    '....gggg........',
    '..qgggggG.......',
    '..ogggGss..o....',
    '..ogGgsNs...o...',
    '..ogGGsss...qo..',
    '..ogbbbb....q.o.',
    '.gGkbblll...q.o.',
    '.gGkllllLlllq.o.',
    '.gGklOOOL...q.o.',
    '.gGkbbbL....q.o.',
    '.gjjbbbB....q.o.',
    '..jjlbbL....qo..',
    '..jj........o...',
    '...........o....',
  ])],
  strike: [L([
    '....gggg........',
    '..qgggggG.......',
    '..ogggGss..o....',
    '..ogGgsNs.q.o...',
    '..ogGGsss.q..o..',
    '..ogbbbb.q....o.',
    '.gGkbblll.q...o.',
    '.gGkllllLqoooooow',
    '.gGklOOOL.q...o.',
    '.gGkbbbL...q..o.',
    '.gjjbbbB...q..o.',
    '..jjlbbL....qo..',
    '..jj........o...',
    '...........o....',
  ])],
  legs: ['l', 'L', 'O'],
  down: [L([
    '..ggg...........',
    '.gggsbbllLLlL...',
    '.Gjssbbbbllol..O',
    '..jj.ggGj.OO..O.',
  ], 0, 11), L(['..oooooooooooo..'], 0, 15)],
};

const SETS: Partial<Record<Kind, Set>> = { spear: SPEAR, sword: SWORD, bow: BOW };
/** 이 갈래가 글자 줄로 적힌 기사인가(아니면 도형 조합 더미). */
export const isDrawnKnight = (k: Kind) => !!SETS[k];

/** 아래 보기 걷기: 서기 그림에서 한쪽 다리(왼쪽 = 4~7열 / 오른쪽 = 8~11열)의 11~15줄을 한 칸 올린다(발을 듦). */
function lift(rows: string[], left: boolean): string[] {
  const out = rows.map(r => r.padEnd(16, '.').split(''));
  const c0 = left ? 4 : 8, c1 = left ? 7 : 11;
  for (let y = 11; y < 16; y++) for (let x = c0; x <= c1; x++) out[y][x] = y + 1 < 16 ? rows[y + 1]?.[x] ?? '.' : '.';
  return out.map(r => r.join(''));
}
/** 겹을 하나의 줄 묶음(최대 20 × 16)으로. */
function flatten(layers: Layer[]): string[] {
  const W = 20, H = 16, out = Array.from({ length: H }, () => new Array<string>(W).fill('.'));
  for (const ly of layers) ly.rows.forEach((r, v) => [...r].forEach((ch, u) => {
    const x = u + (ly.dx ?? 0), y = v + (ly.dy ?? 0);
    if (ch !== '.' && x >= 0 && y >= 0 && x < W && y < H) out[y][x] = ch;
  }));
  return out.map(r => r.join(''));
}

/** 갈래 · 자세의 글자 줄(16줄 · 가로 ≤ 20). 기사가 아니면 null. */
export function knightRows(kind: Kind, pose: Pose): string[] | null {
  const S = SETS[kind]; if (!S) return null;
  const [X, Y, Z] = S.legs;
  switch (pose) {
    case 'stand': return flatten([...S.side, legs('stand', X, Y, Z)]);
    case 'walkA': return flatten([...S.side, legs('walkA', X, Y, Z)]);
    case 'walkB': return flatten([...S.side, legs('walkB', X, Y, Z)]);
    case 'strike': return flatten([...S.strike, legs('stand', X, Y, Z)]);
    case 'fStand': return flatten(S.front);
    case 'fWalkA': return lift(flatten(S.front), true);
    case 'fWalkB': return lift(flatten(S.front), false);
    case 'down': return flatten(S.down);
  }
}

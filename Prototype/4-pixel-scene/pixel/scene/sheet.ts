// 확인 화면 `?sheet`(2026-11-22): 기사마다 «기준 그림(줄인 것) · 점 그림(키운 것 — 자세 전부) · 게임 크기(어두운 바닥 위)»를 나란히.
// 기준 그림은 개발 서버에서만 주소로 불러온다(pixel/ref/ — 빌드에 묶지 않음 · 실행본에서는 «기준 그림 없음»으로 나온다).
import { hex } from 'pixelfx';
import { GROUND } from '../src/palette.js';
import { makeArtSet, type Art, type Kind, type Pose } from './dummyArt.ts';

const KNIGHTS: { kind: Kind; name: string; ref: string; note: string }[] = [
  { kind: 'spear', name: '창 기사 (포치 자리)', ref: 'knight-spear', note: '금발 · 은갑옷 · 파란 망토 · 가운데 파란 천 · 긴 창' },
  { kind: 'sword', name: '검과 방패 기사 (라디아 자리)', ref: 'knight-sword', note: '짧은 빨간 머리 · 은갑옷에 파란 테 · 짧은 파란 망토 · 한 손 검 · 둥근 파란 방패' },
  { kind: 'bow', name: '활 기사 (노르테 자리)', ref: 'knight-bow', note: '짙은 초록 두건·망토 · 파란 목도리·앞천 · 갈색 가죽 · 긴 나무 활 · 화살통' },
];
const POSE_NAMES: [Pose, string][] = [['stand', '옆 서기'], ['walkA', '옆 걷기 1'], ['walkB', '옆 걷기 2'], ['strike', '때리기'], ['fStand', '아래 서기'], ['fWalkA', '아래 걷기 1'], ['fWalkB', '아래 걷기 2'], ['down', '쓰러짐']];

/** 그림 하나를 캔버스로(배경 bg · 한 점 = scale CSS px · white = 맞기 하양). */
function canvasOf(a: Art, scale: number, bg: number | null, white = false): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = a.w; c.height = a.h;
  c.style.cssText = `width:${a.w * scale}px;height:${a.h * scale}px;image-rendering:pixelated;display:block;position:static`;
  const img = new ImageData(a.w, a.h), out = new Uint32Array(img.data.buffer), pale = hex('#f4f2fa'), ink = hex('#141019') >>> 0;
  for (let i = 0; i < out.length; i++) { const v = a.img[i]; out[i] = v ? (white && v !== ink ? pale : v) : bg ?? 0; }
  c.getContext('2d')!.putImageData(img, 0, 0);
  return c;
}

export function showSheet() {
  document.body.style.cssText = 'margin:0;background:#1b1a22;color:#e8e4f0;font:14px/1.5 sans-serif;overflow:auto;height:auto';
  document.documentElement.style.overflow = 'auto';
  const root = document.createElement('div'); root.style.cssText = 'padding:16px;display:flex;flex-direction:column;gap:20px';
  root.innerHTML = '<h2 style="margin:0">기사 셋 — 기준 그림 · 점 그림 · 게임 크기</h2><div style="color:#9a94b0">점 그림 = 한 점 6px · 게임 크기 = 핸드폰 794×312(기기 비율 2)에서 보이는 크기(한 점 = 2 CSS px) · 맨 끝 = 맞은 순간(하양)</div>';
  const floor = GROUND[0][2];
  for (const K of KNIGHTS) {
    const set = makeArtSet(K.kind, 'ally'), row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:16px;align-items:flex-end;flex-wrap:wrap;border-top:1px solid #3a3450;padding-top:12px';
    const ref = document.createElement('div');
    ref.innerHTML = `<div style="width:120px;height:180px;background:#2a2834;display:flex;align-items:center;justify-content:center;color:#5e5874;font-size:12px">기준 그림 없음</div><div style="font-size:12px;color:#9a94b0">기준 그림</div>`;
    const im = new Image(); im.src = `./ref/${K.ref}.png`; im.style.cssText = 'width:120px;height:180px;object-fit:contain;display:block;background:#2a2834';
    im.onload = () => ref.firstElementChild!.replaceWith(im);
    row.append(ref);
    const big = document.createElement('div'); big.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap';
    for (const [p, label] of POSE_NAMES) {
      const cell = document.createElement('div'); cell.append(canvasOf(set[p], 6, hex('#3c3e46')));
      const t = document.createElement('div'); t.textContent = label; t.style.cssText = 'font-size:11px;color:#9a94b0;text-align:center'; cell.append(t); big.append(cell);
    }
    row.append(big);
    const game = document.createElement('div'); game.style.cssText = `display:flex;gap:2px;padding:8px;background:#${(floor & 0xffffff).toString(16).padStart(6, '0').replace(/(..)(..)(..)/, '$3$2$1')}`;
    for (const p of ['stand', 'walkA', 'strike', 'fStand', 'down'] as Pose[]) game.append(canvasOf(set[p], 2, floor));
    game.append(canvasOf(set.stand, 2, floor, true));
    const g = document.createElement('div'); g.append(game);
    const t = document.createElement('div'); t.innerHTML = `<b>${K.name}</b><br><span style="font-size:12px;color:#9a94b0">${K.note}</span>`; g.append(t);
    row.append(g);
    root.append(row);
  }
  document.body.replaceChildren(root);
  (window as unknown as { __pixel: unknown }).__pixel = { ready: true, sheet: true };
}

// The demo's HUD, built from ui.js's pieces, drawn on the display's own HUD layer (frame.hud): it isn't darkened at
// night and glows don't shine through it. The rules (docs/STYLE.md, "UI"): see-through dark panels with a 1 px edge
// and cut corners, 8 px icons with an INK outline, key caps for every key the player needs, numbers in the "big"
// font, words in "mini", banners in "title", all with an INK outline when they sit on the world.

import { painterFor, hex, textWidth } from "pixelfx";
import { VIEW_W, VIEW_H } from "./config.js";
import { cachedTextPainter } from "./textcache.js";
import { UI, panel, bar, icon, hints, hintsWidth, promptPanel, keycap, fill } from "./ui.js";
import { sceneX, sceneY } from "./iso.js";
import { INK } from "./palette.js";

const KILL = hex("#ff4a3a");
const KEYS = [["WASD", "이동"], ["LMB", "쏘기"], ["RMB", "수류탄"], ["SPACE", "구르기"], ["1", "무기"], ["N", "밤/낮"], ["R", "다시 내려오기"], ["H", "도움말"]];
const HELP = [
  "점 그림 틀 스타일 템플릿 데모",
  "",
  "640x360 화면을 정수배로 키운다 (픽셀 그대로)",
  "바닥은 2:1 쿼터뷰, 한 칸 = 화면 32x16 마름모",
  "빛은 왼쪽 위에서, 그림자는 오른쪽 아래로",
  "어둠 속 빛은 칠하지 않고 더한다 (N: 밤)",
  "보이지 않는 곳은 반쯤 어둡게, 경계는 디더",
  "총만 돌린다 (RotSprite), 나머지는 그려서",
  "",
  "?sprites  스프라이트 시트",
  "?fx       이펙트 접촉 시트",
  "?style    팔레트와 UI 부품",
  "?nosight  시야 끄고 비교",
];

/** A little map, iso like the world (each cell 2 x 1 px), made again twice a second. */
let mini = null, miniAt = -9;
function miniMap(frame, world, x, y, t, player) {
  const N = world.N, W = N * 2, H = N;
  if (!mini || t - miniAt > 0.5) {
    mini = new Uint32Array(W * H);
    for (let v = 0; v < H; v++)
      for (let u = 0; u < W; u++) {
        const sx = u - N + 0.5, sy = v + 0.5, i = Math.floor(sx / 2 + sy), j = Math.floor(sy - sx / 2);
        mini[v * W + u] = i < 0 || j < 0 || i >= N || j >= N ? 0 : world.miniColor(i, j);
      }
    miniAt = t;
  }
  panel(frame, x - 3, y - 3, W + 6, H + 6, { alpha: 0.7 });
  const C = frame.color, fw = frame.w;
  for (let v = 0; v < H; v++)
    for (let u = 0; u < W; u++) {
      const c = mini[v * W + u], X = x + u - frame.ox, Y = y + v - frame.oy;
      if (c) C[Y * fw + X] = c;
    }
  // you: a blinking dot (scene px / 16 = minimap px)
  const px = Math.round(x + sceneX(player.x, player.y) / 16 + N), py = Math.round(y + sceneY(player.x, player.y) / 16);
  if (Math.floor(t * 4) % 2 === 0) fill(frame, px - 1, py - 1, 3, 3, INK);
  fill(frame, px, py, 1, 1, UI.ok);
}

/** The cross-hair at view (mx, my): white arms, INK outline; it answers hits (a white X) and kills (a bigger red one). */
function crosshair(p, frame, cx, cy, s) {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let r = 2; r <= 4; r++) fill(frame, cx + dx * r - 1, cy + dy * r - 1, 3, 3, INK);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let r = 2; r <= 4; r++) fill(frame, cx + dx * r, cy + dy * r, 1, 1, UI.text);
  const k = (s.time - s.killT) / 0.2, h = (s.time - s.hitT) / 0.12;
  let c, r0, r1;
  if (k >= 0 && k < 1) (c = KILL), (r0 = 4 + Math.round(k * 2)), (r1 = r0 + 3);
  else if (h >= 0 && h < 1) (c = UI.text), (r0 = 3), (r1 = 5);
  else return;
  const arms = [];
  for (let r = r0; r <= r1; r++) for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) arms.push([cx + sx * r, cy + sy * r]);
  for (const [x, y] of arms) fill(frame, x - 1, y - 1, 3, 3, INK);
  for (const [x, y] of arms) fill(frame, x, y, 1, 1, c);
}

/**
 * The HUD for state s ({ time, night, hp, ammo, money, weapon, weapons, fps, banner, toast, prompt, help, hitT,
 * killT }) over the view whose top left is scene (ox, oy).
 */
export function drawHud(frame0, s, world, player, ox, oy, mouse) {
  const frame = frame0.hud ?? frame0, p = cachedTextPainter(painterFor(frame), frame);
  const X = (x) => ox + x, Y = (y) => oy + y;

  // top left: health, ammo, money
  panel(frame, X(6), Y(6), 118, 44);
  icon(frame, "heart", X(12), Y(12));
  bar(frame, X(23), Y(13), 60, 5, s.hp / 100, UI.hp, { ticks: 4 });
  p.text(`${Math.round(s.hp)}`, X(88), Y(10), UI.text, { font: "big" });
  icon(frame, "bullet", X(14), Y(24));
  p.text(`${s.ammo}`, X(23), Y(23), UI.text, { font: "big" });
  p.text(s.weapons[s.weapon].name, X(54), Y(25), UI.dim);
  icon(frame, "coin", X(12), Y(36));
  p.text(`$${s.money}`, X(23), Y(35), UI.money, { font: "big" });

  // top middle: the day, a bar from sun to moon
  const night = s.night, mid = VIEW_W / 2;
  panel(frame, X(mid - 70), Y(6), 140, 27);
  icon(frame, "sun", X(mid - 64), Y(10));
  icon(frame, "moon", X(mid + 57), Y(10));
  bar(frame, X(mid - 52), Y(12), 104, 4, night, night > 0.5 ? UI.nightBar : UI.dayBar);
  p.text(night > 0.5 ? "밤" : night > 0.05 ? "해 질 녘" : "낮", X(mid), Y(20), night > 0.5 ? UI.night : UI.day, { align: "center" });

  // top right: the little map
  miniMap(frame, world, X(VIEW_W - world.N * 2 - 10), Y(10), s.time, player);

  // bottom right: the weapon slots, each as wide as its name
  const widths = s.weapons.map((w) => textWidth(w.name) + 16);
  let sx = VIEW_W - 8 - widths.reduce((a, b) => a + b + 2, -2);
  s.weapons.forEach((w, i) => {
    const on = i === s.weapon, x = X(sx), y = Y(VIEW_H - 46);
    panel(frame, x, y, widths[i], 18, { alpha: on ? 0.92 : 0.6, edge: on ? UI.pick : UI.edge, hi: on ? UI.pick : undefined });
    p.text(`${i + 1}`, x + 4, y + 6, on ? UI.pick : UI.faint, { font: "tiny" });
    p.text(w.name, x + 11, y + 5, on ? UI.text : UI.dim);
    sx += widths[i] + 2;
  });

  // bottom: every key there is, as key caps
  const kx = Math.round((VIEW_W - hintsWidth(KEYS)) / 2);
  panel(frame, X(kx - 6), Y(VIEW_H - 22), hintsWidth(KEYS) + 12, 16, { alpha: 0.7 });
  hints(frame, p, X(kx), Y(VIEW_H - 19), KEYS);

  // a prompt by something you can use, and a toast for a moment
  if (s.prompt) promptPanel(frame, p, X(mid), Y(VIEW_H - 72), s.prompt, UI.text, UI.warn);
  if (s.toast && s.time - s.toast.t < 2.5) promptPanel(frame, p, X(mid), Y(64), s.toast.text, s.toast.c ?? UI.text, s.toast.c);

  // the opening banner: the big title font, faded in and out by dithering
  const bt = s.time - (s.banner ?? -9);
  if (bt >= 0 && bt < 4) {
    const a = Math.min(1, bt / 0.4, (4 - bt) / 0.8);
    p.text("PIXEL ART TEMPLATE", X(mid), Y(108), UI.text, { font: "title", outline: INK, align: "center", a });
    p.text("픽셀 쿼터뷰 스타일 · 640x360 · 2:1", X(mid), Y(126), UI.day, { outline: INK, align: "center", a });
  }

  if (s.help) {
    const w = 236, h = HELP.length * 11 + 16, x = X(mid - w / 2), y = Y(52);
    panel(frame, x, y, w, h, { alpha: 0.92, accent: UI.pick });
    HELP.forEach((line, i) => p.text(line, x + 10, y + 9 + i * 11, i === 0 ? UI.pick : UI.text));
    keycap(frame, p, x + w - 22, y + 6, "H");
  }
  if (s.fps) p.text(`${s.fps} FPS`, X(VIEW_W - 6), Y(VIEW_H - 64), UI.dim, { align: "right", outline: INK });
  crosshair(p, frame, X(Math.round(mouse.x)), Y(Math.round(mouse.y)), s);
}

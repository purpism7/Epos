import { painterFor, hex, INK } from "pixelfx";
import { cachedTextPainter } from "../textcache.js";
import { UI, panel, bar, icon, keycap, hints, promptPanel, fill } from "../ui.js";
import * as PAL from "../palette.js";
import { TROOPER_PAL, WEAPON_PAL } from "../sprites.js";

const BG = hex("#1d211b");
const ICONS = ["heart", "bio", "coin", "bag", "bullet", "rocket", "sun", "moon", "lander", "bug", "hat", "helmet", "drop", "star", "pin", "check", "cross", "lock", "pointer"];
const pick = (pal, keys) => keys.map((k) => hex(pal[k]));

/**
 * The style at a glance, opened with ?style: every colour ramp (left) and every UI piece and font (right). Keep it
 * up to date when you add a ramp or a widget: it's the page to show an artist, or to check a new colour against.
 */
export function drawStyleSheet(display) {
  display.begin(0, 0);
  display.floor.fill(BG);
  const frame = display.frame, p = cachedTextPainter(painterFor(frame), frame);

  // ---- ramps, dark to light, 9 px swatches
  const ramps = [
    ["GROUND 들판", PAL.GROUND[0]], ["GROUND 숲", PAL.GROUND[1]], ["GROUND 모래", PAL.GROUND[2]],
    ["GRASS FLOOR", PAL.GRASS_FLOOR[0]], ["BLADES", PAL.BLADES[0]], ["BLADES 숲", PAL.BLADES[1]], ["BLADES 모래", PAL.BLADES[2]],
    ["WATER", PAL.WATER], ["ROCK", PAL.ROCK], ["SANDSTONE", PAL.SANDSTONE], ["CONCRETE", PAL.CONCRETE],
    ["BARK", PAL.BARK], ["LEAF", PAL.LEAF], ["SNAG", PAL.SNAG],
    ["SOIL 면", [PAL.SOIL[0].O, PAL.SOIL[0].R, PAL.SOIL[0].Rs, PAL.SOIL[0].L, PAL.SOIL[0].T, PAL.SOIL[0].T2]],
    ["SOIL 모래", [PAL.SOIL[2].O, PAL.SOIL[2].R, PAL.SOIL[2].L, PAL.SOIL[2].T, PAL.SOIL[2].T2]],
    ["METAL", PAL.METAL], ["OLIVE", PAL.OLIVE], ["FIRE", PAL.FIRE], ["DUST", PAL.DUST], ["GOO", PAL.GOO], ["VEIN", PAL.VEIN],
    ["TROOPER", pick(TROOPER_PAL, ["k", "o", "q", "p", "d", "A", "a", "v", "V", "c"])],
    ["GUN", pick(WEAPON_PAL, ["k", "s", "g", "G", "m", "M", "o", "w", "W", "c", "C"])],
    ["UI", [UI.panel, UI.edge, UI.edgeHi, UI.faint, UI.dim, UI.text, UI.hp, UI.warn, UI.money, UI.ok, UI.xp, UI.night]],
  ];
  p.text("팔레트 (어두운 → 밝은)", 8, 6, UI.text, { outline: INK });
  ramps.forEach(([name, list], r) => {
    const y = 20 + r * 13;
    p.text(name, 8, y + 1, UI.dim, { outline: INK });
    list.forEach((c, k) => {
      fill(frame, 78 + k * 11, y, 10, 10, INK);
      fill(frame, 79 + k * 11, y + 1, 8, 8, c);
    });
  });

  // ---- UI pieces
  const X = 236;
  p.text("글꼴", X, 6, UI.text, { outline: INK });
  panel(frame, X, 18, 396, 70);
  p.text("TINY 3X5 - 0123456789 ABC", X + 8, 24, UI.text, { font: "tiny" });
  p.text("mini 갈무리7 · 라벨, 설명, 안내 ABC 123", X + 8, 34, UI.text);
  p.text("big 갈무리9 · 숫자와 제목 1250", X + 8, 46, UI.money, { font: "big" });
  p.text("title 갈무리11 · 배너", X + 8, 61, UI.text, { font: "title", outline: INK });

  p.text("패널 · 게이지 · 아이콘", X, 96, UI.text, { outline: INK });
  panel(frame, X, 108, 190, 62);
  icon(frame, "heart", X + 8, 116);
  bar(frame, X + 20, 117, 80, 5, 0.7, UI.hp, { ticks: 4 });
  icon(frame, "coin", X + 8, 128);
  p.text("$1250", X + 20, 127, UI.money, { font: "big" });
  bar(frame, X + 20, 144, 80, 4, 0.35, UI.dayBar);
  bar(frame, X + 20, 154, 80, 4, 0.8, UI.nightBar);
  icon(frame, "sun", X + 8, 142);
  icon(frame, "moon", X + 8, 152);
  panel(frame, X + 110, 116, 70, 46, { accent: UI.pick, alpha: 0.92 });
  p.text("accent", X + 118, 122, UI.pick);
  p.text("alpha 0.92", X + 118, 134, UI.dim);
  p.text("cut corners", X + 118, 146, UI.dim);
  ICONS.forEach((name, i) => icon(frame, name, X + 200 + (i % 10) * 19, 112 + Math.floor(i / 10) * 18));

  p.text("키 캡 · 안내", X, 178, UI.text, { outline: INK });
  let kx = X;
  for (const k of ["E", "F", "TAB", "SPACE", "ESC", "1", "LMB", "RMB"]) kx += keycap(frame, p, kx, 192, k) + 4;
  hints(frame, p, X, 210, [["WASD", "이동"], ["LMB", "쏘기"], ["H", "도움말"]]);
  promptPanel(frame, p, X + 90, 230, "F  상자 열기", UI.text, UI.warn);
  promptPanel(frame, p, X + 270, 230, "HOLD F  길게 눌러 발사", UI.text, UI.pick);
  promptPanel(frame, p, X + 150, 254, "밤이 옵니다 - 빛이 있는 곳만 보입니다", UI.night, UI.night);

  // ---- light: glow is added, never painted (shown on a dark panel)
  p.text("빛은 더한다 (glow) · 밤은 곱한다 (display.night)", X, 280, UI.text, { outline: INK });
  panel(frame, X, 292, 396, 60, { fill: hex("#08070c"), alpha: 1 });
  const g = painterFor(frame);
  [[PAL.LAMP_GLOW, 10, 0.5], [PAL.FIRE[1], 12, 0.4], [hex("#4ac8ff"), 8, 0.6], [hex("#c8f060"), 10, 0.4], [hex("#b45ad8"), 10, 0.3]].forEach(([c, r, k], i) => {
    const x = X + 40 + i * 76;
    g.glow(x, 322, r * 2, c, k);
    g.px(x, 322, hex("#ffffff"));
    p.text(`r${r * 2} k${k}`, x, 340, UI.dim, { align: "center" });
  });
  display.present();
}

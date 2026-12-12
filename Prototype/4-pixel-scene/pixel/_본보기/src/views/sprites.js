import { painterFor, hex, INK } from "pixelfx";
import { TROOPER, TROOPER_DIRS, TROOPER_PAL, WEAPON_PAL } from "../sprites.js";
import { WEAPONS, SHOVEL_TOOL } from "../gun.js";
import { drawArmed, drawHeld } from "../trooper.js";
import { createBug, drawBug, SPECIES, KINDS } from "../bugs.js";
import { worldX, worldY } from "../iso.js";
import { cachedTextPainter } from "../textcache.js";

const BG = hex("#2e342a"), LABEL = hex("#c8c2d6"), DIM = hex("#8e88a0"), MARK = hex("#ff4a3a"), MARK2 = hex("#4ac8ff");
const NAMES = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"];

/**
 * Art check, opened with ?sprites. Left: per direction, the walk frames at 2x, then at game size the trooper holding
 * the rifle aimed that way. Right: every bug species whole, facing both ways, with its parts; then each gun at 2x
 * (grip red, support hand blue) and in both hands through 8 angles. Look here after drawing anything new.
 */
export function drawSpriteSheet(display) {
  display.begin(0, 0);
  display.floor.fill(BG);
  const frame = display.frame, p = painterFor(frame), q = cachedTextPainter(p, frame);

  NAMES.forEach((name, i) => {
    const [view, mirror] = TROOPER_DIRS[i], v = TROOPER[view], flip = mirror ?? false, top = 6 + i * 44;
    const a = (i * Math.PI) / 4;
    q.text(name, 8, top + 13, LABEL, { outline: INK });
    v.frames.forEach((rows, k) => p.sprite(rows, TROOPER_PAL, 30 + k * 36, top, { flip, scale: 2 }));
    drawArmed(p, view, flip, v.frames[0], 204, top + 30, WEAPONS[0], Math.cos(a), Math.sin(a));
  });

  // species: two columns, each bug facing right and left, its parts named over it (the big ones get a row of their own)
  let y = 30, col = 0;
  for (const species of KINDS) {
    const sp = SPECIES[species];
    if (sp.big && col) (col = 0), (y += 34);
    if (sp.big && y < 200) y = 200;
    const x0 = 244 + col * 200, feet = y + (sp.big ? 10 : 0);
    q.text(species.toUpperCase(), x0, feet - (sp.big ? 34 : 24), LABEL, { outline: INK, font: "tiny" });
    q.text(Object.entries(sp.parts).map(([k, n]) => `${k} ${n}`).join(" ").toUpperCase() || "-", x0, feet - (sp.big ? 26 : 16), DIM, { outline: INK, font: "tiny" });
    for (const [dx, facing] of [[100, 1], [150, -1]]) {
      const bug = createBug(species, 0, 0), sx = x0 + dx, sy = feet;
      drawBug({ ...bug, x: worldX(sx, sy), y: worldY(sx, sy), anim: 1, facing }, p);
    }
    col = (col + 1) % 2;
    if (!col) y += 34;
  }

  [...WEAPONS, SHOVEL_TOOL].forEach((wpn, i) => {
    const top = 252 + i * 22, [gx, gy] = wpn.grip, [ux, uy] = wpn.support;
    q.text(wpn.name, 244, top, LABEL, { outline: INK });
    p.sprite(wpn.rows, WEAPON_PAL, 290, top - 2, { scale: 2 });
    p.rect(290 + gx * 2, top - 2 + gy * 2, 2, 2, MARK);
    p.rect(290 + ux * 2, top - 2 + uy * 2, 2, 2, MARK2);
    for (let k = 0; k < 8; k++) drawHeld(p, wpn, 350 + k * 36, top + 4, (k * Math.PI) / 4);
  });
  display.present();
}

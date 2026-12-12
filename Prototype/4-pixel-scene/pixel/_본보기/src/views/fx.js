import { painterFor, createFx, hex, INK } from "pixelfx";
import { TROOPER, TROOPER_PAL, actorOf, BODIES } from "../sprites.js";
import { SPECIES } from "../bugs.js";
import * as blast from "../fx16/grenade-blast.js";
import * as splat from "../fx16/bug-splat.js";
import { cachedTextPainter } from "../textcache.js";

const GROUND = hex("#2e342a"), LABEL = hex("#c8c2d6");

/**
 * Art check for effects, opened with ?fx: a contact sheet per effect (the same effect stepped to evenly spaced
 * moments), at game size on game ground, with a 16 x 16 body at the left of each row for scale. pixelfx's own
 * respawn beam is here too, playing our trooper as its actor. Add a row when you write a new effect.
 */
export async function drawFxSheet(display) {
  const beam = await import("pixelfx/fx/spawn/respawn-beam.js");
  const ROWS = [
    { mod: blast, y: 96, n: 6, dx: 100, ref: "trooper" },
    { mod: splat, y: 176, n: 9, dx: 66, ref: "bug" },
    { mod: beam, y: 330, n: 6, dx: 100, ref: "trooper", opts: { actor: actorOf(TROOPER.S.frames[0], TROOPER_PAL), light: 0.6 } },
  ];
  display.begin(0, 0);
  display.floor.fill(GROUND);
  const frame = display.frame;
  for (const row of ROWS) {
    const D = row.mod.meta.duration;
    let p = painterFor(frame);
    if (row.ref === "trooper") p.sprite(TROOPER.S.frames[0], TROOPER_PAL, 8, row.y - 16);
    else p.sprite(BODIES.ant, SPECIES.ant.pal, 8, row.y - 15);
    for (let k = 0; k < row.n; k++) {
      const t = (k * D) / row.n + 0.02, x = 60 + k * row.dx;
      const fx = createFx(row.mod, { x, y: row.y, ...row.opts });
      for (let s = 0, n = Math.round(t * 60); s < n; s++) fx.update(1 / 60);
      fx.draw(frame, "back");
      fx.draw(frame, "front");
      cachedTextPainter(painterFor(frame), frame).text(`${t.toFixed(2)}S`, x, row.y + 14, LABEL, { outline: INK, align: "center", font: "tiny" });
    }
    p = cachedTextPainter(painterFor(frame), frame);
    p.text(row.mod.meta.name.toUpperCase(), 8, row.y - (row.mod === beam ? 70 : 52), LABEL, { outline: INK });
  }
  display.present();
}

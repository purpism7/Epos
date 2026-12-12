// A grenade blast at the game's 16 x 16 scale, seen from above at 2:1. A two-frame white flash, a small fireball
// whose puffs cool into grey smoke that drifts up and thins, a shock ring flat on the floor out to the blast
// radius (so you can read what it hit), sparks and grit thrown low, and the floor glowing hot where it went off.
// The particle recipe follows pixelfx's small-explosion, itself adapted from Sprite Fusion's open-source
// explosion (https://www.spritefusion.com/pixel-art-vfx/explosion), MIT License, Copyright (c) 2026 Hugo Duprez.
import { Particles, Lights, P, PF, Rng, fit, band, clamp, ease, rand, TAU, WHITE, hex, rgb } from "pixelfx";

export const meta = {
  name: "Grenade blast (16)",
  desc: "A small iso blast: white flash, fireball cooling to smoke, a flat shock ring out to the blast radius, sparks, grit and a hot floor.",
  tags: ["explosion", "grenade", "iso", "one-shot"],
  size: [120, 100],
  origin: [60, 72],
  duration: 1.8,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: ["#4a1712", "#c9281f", "#f2561d", "#ff8a2a", "#ffc23d", "#ffe26b", "#fff3a6", "#ffffff"],
    radius: 51, // x-radius of the floor ring in screen px (its y-radius is half)
    seed: 3,
  },
};

const WARM = rgb(255, 176, 96), SOOT = hex("#15110f");
const DIRT = ["#2b2620", "#4a4034", "#6e604c", "#94826a"].map(hex);
const RING_TIME = 0.24;

/** The floor where it went off: white-hot, cooling down the fire ramp to soot, then gone (the map keeps a scorch). */
function hotFloor(p, F, t) {
  const fade = 1 - clamp((t - 0.7) / 0.5), heat = [...F].reverse(), rx = 10 * Math.min(1, t / 0.06), ry = rx / 2;
  if (fade <= 0 || rx <= 0) return;
  for (let y = Math.floor(-ry); y <= Math.ceil(ry); y++)
    for (let x = Math.floor(-rx); x <= Math.ceil(rx); x++) {
      const dx = (x + 0.5) / rx, dy = (y + 0.5) / ry, d = Math.sqrt(dx * dx + dy * dy);
      if (d > 1) continue;
      const T = Math.pow(clamp(1 - t / 0.6), 1.3) * (1.2 - d) - rand(x * 31 + y, 9) * 0.3;
      if (T > 0.05) {
        const c = heat[Math.min(heat.length - 1, Math.floor((1 - Math.min(1, T)) * (heat.length - 1)))];
        p.dot(x, y, c, fade);
        if (((x + y) & 3) === 0) p.glow(x + 0.5, y + 0.5, 4, c, 0.12 * T * fade);
      } else if (t < 0.25) p.dot(x, y, SOOT, (1 - d) * fade); // only while hot: after that the map's own scorch shows
    }
}

export function create(o) {
  const F = fit(o.palette, 8), R = new Rng(o.seed), RX = o.radius, Y = -5;
  const ps = new Particles({ rng: R, ground: () => 0, sparks: [F[7], F[6], F[4], F[3]] });
  const lights = new Lights();
  lights.add(0, Y, 24, WARM, 0.32, 0.5);
  lights.add(0, Y, 10, WHITE, 0.35, 0.08);

  // the fireball: a hot core that holds for a moment, puffs bursting out (about half go to smoke), a few climbing
  for (let i = 0; i < 3; i++) ps.spawn(P.FIRE, R.range(-1.5, 1.5), Y + R.range(-1, 1), R.range(-6, 6), R.range(-12, -4), R.range(0.3, 0.4), 0, R.range(3.6, 4.6), 0, PF.SMOKES);
  for (let i = 0; i < 9; i++) {
    const a = R.range(0, TAU), d = R.range(0, 4), sp = R.range(15, 55);
    ps.spawn(P.FIRE, Math.cos(a) * d, Y + Math.sin(a) * d * 0.6, Math.cos(a) * sp, Math.sin(a) * sp * 0.5 - 18, R.range(0.25, 0.5), 0, R.range(2.6, 4.2), 0, R.chance(0.55) ? PF.SMOKES : 0);
  }
  for (let i = 0; i < 3; i++) ps.spawn(P.FIRE, R.range(-2, 2), Y - 1, R.range(-5, 5), R.range(-65, -40), R.range(0.35, 0.55), 0, R.range(2.4, 3.2), R.range(0, 0.04), PF.SMOKES);
  // smoke hanging over it, rising and thinning
  for (let i = 0; i < 5; i++) {
    const a = R.range(0, TAU), d = R.range(1, 6);
    ps.spawn(P.SMOKE, Math.cos(a) * d, Y + Math.sin(a) * d * 0.5, Math.cos(a) * R.range(6, 20), -R.range(8, 22), R.range(0.9, 1.3), 0, R.range(2.4, 3.6), R.range(0.08, 0.25));
  }
  // sparks out and up, bouncing on the floor; grit thrown up that rains back; dust rolling out along the floor
  for (let i = 0; i < 16; i++) {
    const a = R.range(0, TAU), sp = R.range(70, 170);
    ps.spawn(P.SPARK, 0, Y, Math.cos(a) * sp, Math.sin(a) * sp * 0.5 - 45, R.range(0.12, 0.3));
  }
  for (let i = 0; i < 12; i++) {
    const a = -Math.PI / 2 + R.range(-1.2, 1.2), sp = R.range(45, 115);
    ps.spawn(P.GRIT, R.range(-3, 3), -1, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.5, 0.9), R.pick(DIRT), R.chance(0.3) ? 2 : 1);
  }
  for (let i = 0; i < 6; i++) {
    const s = R.sign();
    ps.spawn(P.DUST, s * R.range(2, 7), -R.range(0, 2), s * R.range(30, 65), -R.range(0, 5), R.range(0.4, 0.7), DIRT[2], R.range(2, 3.2));
  }
  for (let i = 0; i < 4; i++) ps.spawn(P.EMBER, R.range(-3, 3), Y, R.range(-25, 25), R.range(-40, -15), R.range(0.6, 1), F[4]);

  let t = 0;
  // the shock ring, flat on the floor: far half behind bodies, near half in front
  const ring = (p, near) => {
    const k = t / RING_TIME;
    if (k >= 1) return;
    const r = 4 + (RX - 4) * ease.outCubic(k);
    band(p, 0, 0, r, 0.5, Math.max(0.8, 2.4 * (1 - k)), 1.1 - k, [DIRT[1], DIRT[3], F[4], F[6]], (g) => Math.sin(g) >= 0 === near, k < 0.2);
  };

  return {
    update(dt) {
      t += dt;
      ps.update(dt);
      lights.update(dt);
    },
    drawBack(p) {
      hotFloor(p, F, t);
      ring(p, false);
      ps.draw(p, "back");
    },
    draw(p) {
      ring(p, true);
      ps.draw(p, "front");
      if (t < 0.1) {
        const k = t / 0.1;
        p.circle(0, Y, 6.5 - k * 2, F[5]);
        p.circle(0, Y, 5 - k * 2, t < 0.05 ? WHITE : F[6]);
      }
      lights.draw(p);
    },
  };
}

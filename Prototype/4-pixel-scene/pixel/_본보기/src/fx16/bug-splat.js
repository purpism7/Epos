// A bug bursting at the game's 16 x 16 scale: a pale pop, goo flung out in a low crown of droplets that land as
// specks spread over the floor (2:1, so some in front, some behind), a few shell chips that tumble, and a small
// puddle that steams and soaks in. The map keeps a stain afterwards. Recolor with palette and shell.
import { Particles, Bits, Lights, P, B, Rng, fit, clamp, TAU, WHITE } from "pixelfx";

export const meta = {
  name: "Bug splat (16)",
  desc: "A small death splat: pale pop, a crown of goo droplets that land as specks, tumbling chips, a steaming puddle.",
  tags: ["death", "goo", "iso", "one-shot"],
  size: [64, 48],
  origin: [32, 34],
  duration: 1.1,
  loop: false,
  fps: 30,
  bg: "ground",
  options: {
    palette: ["#14200c", "#2a4614", "#4c7a1c", "#84b62a", "#c4e44e", "#efffa8"],
    shell: ["#120c10", "#3e1f24", "#6e2f2c", "#9c4634", "#d07448"],
    seed: 5,
  },
};

const GOO_GRAVITY = 420; // px/s², for droplets this size

export function create(o) {
  const G = fit(o.palette, 6), R = new Rng(o.seed), Y = -4;
  const lights = new Lights(), chips = new Bits({ ground: () => 0 }), ps = new Particles({ rng: R });
  lights.add(0, Y, 9, G[4], 0.25, 0.25);
  // droplets: x across, depth along the floor (toward the camera is +), h above the floor
  const drops = [];
  for (let i = 0; i < 14; i++) {
    const a = R.range(0, TAU), sp = R.range(14, 46);
    drops.push({ x: R.range(-1.5, 1.5), depth: 0, vx: Math.cos(a) * sp, vd: Math.sin(a) * sp * 0.5, h: 4, vh: R.range(30, 85), c: R.pick([G[2], G[3], G[3], G[4]]), landed: -1 });
  }
  for (let i = 0; i < 3; i++)
    chips.add({ kind: B.CHUNK, x: R.range(-2, 2), y: Y, vx: R.range(-40, 40), vy: -R.range(90, 150), g: 0.8, drag: 0.5, bounce: 0.3, life: R.range(0.8, 1), a: R.range(0, TAU), va: R.range(-14, 14), s: 1, ramp: o.shell });
  for (let i = 0; i < 2; i++) ps.spawn(P.VAPOUR, R.range(-2, 2), -1, R.range(-4, 4), -R.range(10, 18), R.range(0.4, 0.6), G[5], R.range(1.4, 2), R.range(0.15, 0.3));

  let t = 0;
  return {
    update(dt) {
      t += dt;
      for (const d of drops) {
        if (d.landed >= 0) continue;
        d.vh -= GOO_GRAVITY * dt;
        d.h += d.vh * dt;
        d.x += d.vx * dt;
        d.depth += d.vd * dt;
        if (d.h <= 0) (d.h = 0), (d.landed = t);
      }
      chips.update(dt);
      ps.update(dt);
      lights.update(dt);
    },
    drawBack(p) {
      // the puddle: a flat 2:1 pool that spreads fast, lit on its far edge, then dithers away
      const rx = 6 * Math.min(1, t / 0.12), fade = 1 - clamp((t - 0.6) / 0.45);
      if (rx > 0 && fade > 0) p.ellipse(0, 0.5, rx, rx / 2, (d, ang) => (d > 0.75 ? G[1] : Math.sin(ang) < -0.3 && d > 0.3 ? G[4] : G[2]), fade);
      for (const d of drops) if (d.landed >= 0) p.dot(d.x, d.depth, d.c, 1 - clamp((t - d.landed) / 0.5));
      ps.draw(p, "back");
    },
    draw(p) {
      if (t < 0.05) {
        p.circle(0, Y, 3, G[5]);
        p.px(0, Y, WHITE);
      }
      for (const d of drops) {
        if (d.landed >= 0) continue;
        p.px(d.x, d.depth - d.h, d.c);
        if (d.vh > 0) p.px(d.x, d.depth - d.h + 1, G[1]);
      }
      chips.draw(p);
      lights.draw(p);
    },
  };
}

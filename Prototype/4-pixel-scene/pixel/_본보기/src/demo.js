// The demo scene: everything in this template working together, in the order the look depends on. Read draw() to see
// how a frame is put together (docs/STYLE.md, "그리는 순서"). Replace the parts with your own game; keep the order.

import { painterFor } from "pixelfx";
import { VIEW_W, VIEW_H } from "./config.js";
import { sceneX, sceneY, worldX, worldY } from "./iso.js";
import { createWorld } from "./world.js";
import { createTrooper, updateTrooper, drawTrooper, muzzleOf } from "./trooper.js";
import { TROOPER, actorOf } from "./sprites.js";
import { WEAPONS } from "./gun.js";
import { SPECIES, createBug, updateBug, drawBug } from "./bugs.js";
import { drawProp } from "./props.js";
import { createCombat, updateCombat, spark, ejectCasing, fireBullet, fireBeam, throwGrenade, drawShots, drawSparks, drawGrenade, GUN_Z } from "./sparks.js";
import { createFxLayer, actorAlphaOf } from "./fx.js";
import { updateSight, shadeUnseen, seen, litAt } from "./sight.js";
import { drawHud } from "./hud.js";
import { UI } from "./ui.js";
import { SHADOW, GOO } from "./palette.js";

const FX_LIMIT = 40; // live effects at most (a pixelfx effect costs ~0.2 ms; off screen ones aren't drawn)
const GRENADE_RANGE = 150, GRENADE_CD = 0.9;
const NIGHT_EASE = 0.6; // how fast night falls or lifts, per s
const LAMP_R = 120; // a light tower's reach (world px)

export function createDemo(input, seed = 7) {
  const world = createWorld(seed);
  const trooper = createTrooper(world.start.x, world.start.y);
  const fx = createFxLayer(FX_LIMIT);
  const cb = createCombat();
  const cam = { x: sceneX(trooper.x, trooper.y), y: sceneY(trooper.x, trooper.y), shake: 0, kx: 0, ky: 0 };
  const s = { time: 0, night: 0, nightTarget: 0, weapon: 0, weapons: WEAPONS, lastWeapon: 0, fireCd: 0, nadeCd: 0, hp: 100, ammo: 240, money: 1250, hitT: -9, killT: -9, stop: 0, banner: 1.2, toast: null, prompt: null, help: false, fps: 0, showFps: false, flashT: -9, beam: null, sight: {} };
  const at = (dx, dy) => [world.start.x + dx, world.start.y + dy];

  // props round the start: two light towers, a tent, a gun on sandbags, crates
  const props = [
    { kind: "prop", type: "tower", x: at(-34, -10)[0], y: at(-34, -10)[1] },
    { kind: "prop", type: "tower", x: at(70, -60)[0], y: at(70, -60)[1] },
    { kind: "prop", type: "tent", x: at(-20, 30)[0], y: at(-20, 30)[1] },
    { kind: "prop", type: "turret", x: at(30, -34)[0], y: at(30, -34)[1], dir: [1, -0.4], shot: -9, cd: 1 },
    { kind: "prop", type: "crate", x: at(18, 26)[0], y: at(18, 26)[1], h: 0.3 },
    { kind: "prop", type: "crate", x: at(28, 22)[0], y: at(28, 22)[1], h: -0.2 },
  ];
  // bugs, scattered in rings round the start
  const bugs = [];
  const place = (species, n, r0, r1) => {
    for (let k = 0; k < n; k++) {
      const spot = world.openNear(world.start.x, world.start.y, r0, r1);
      if (spot) bugs.push(createBug(species, ...spot));
    }
  };
  place("ant", 8, 70, 260);
  place("rhino", 2, 90, 240);
  place("hopper", 4, 80, 300);
  place("mantis", 2, 120, 300);
  place("weaver", 2, 120, 320);
  place("firefly", 6, 60, 260);
  place("bombbeetle", 2, 100, 280);
  place("caterpillar", 2, 80, 240);
  place("queen", 1, 220, 320);
  place("nest", 1, 260, 340);

  /** Bring the trooper in with pixelfx's respawn beam: a library effect playing our own sprite as its actor. */
  function dropIn() {
    trooper.state = "dropping";
    trooper.beam = fx.spawn("spawn/respawn-beam", { x: Math.round(sceneX(trooper.x, trooper.y)), y: Math.round(sceneY(trooper.x, trooper.y)), actor: actorOf(TROOPER.S.frames[0], trooper.palette), light: 0.6, seed: 3 }, true);
  }
  dropIn();

  const toast = (text, c) => (s.toast = { text, c, t: s.time });
  const hitStop = (k) => (s.stop = Math.max(s.stop, k));

  /** Bug b takes `dmg` from world direction (dx, dy): a white flash and a jolt; at 0 it bursts. */
  function hurtBug(b, dmg, dx = 0, dy = 0) {
    b.hp -= dmg;
    b.flash = 0.08;
    const sx = sceneX(dx, dy), sy = sceneY(dx, dy), n = Math.hypot(sx, sy) || 1;
    b.jolt = [Math.round((sx / n) * 1.5), Math.round((sy / n) * 1)];
    s.hitT = s.time;
    if (b.hp > 0) return;
    const sp = SPECIES[b.species], x = Math.round(sceneX(b.x, b.y)), y = Math.round(sceneY(b.x, b.y));
    fx.spawn("fx16/bug-splat", { x, y, shell: ["k", "d", "c", "C", "h"].map((k) => sp.pal[k] ?? "#000000"), seed: (Math.random() * 1e6) | 0 });
    world.stain(b.x, b.y, b.big ? 12 : 6, GOO[2]);
    spark(cb, "pop", x, y, 0, 0, b.big ? 2 : 1);
    bugs.splice(bugs.indexOf(b), 1);
    s.killT = s.time;
    s.money += 5;
    hitStop(b.big ? 0.09 : 0.045);
    cam.shake = Math.max(cam.shake, b.big ? 3 : 1);
  }

  /** A grenade going off at world (x, y): the blast effect, a crater in the soil, scorch, fire in the grass, hurt. */
  function blast(x, y) {
    fx.spawn("fx16/grenade-blast", { x: Math.round(sceneX(x, y)), y: Math.round(sceneY(x, y)), seed: (Math.random() * 1e6) | 0 });
    world.carve(x, y, 16, 14);
    world.scorch(x, y, 12);
    for (const [dx, dy] of [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]]) world.ignite(x + dx, y + dy);
    for (const b of [...bugs]) {
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < 44 && !SPECIES[b.species].still) hurtBug(b, 40 * (1 - d / 60), b.x - x, b.y - y);
    }
    cam.shake = Math.max(cam.shake, 4);
    hitStop(0.06);
  }

  /** A bullet step: rock or soil stops it (a ricochet, a chip of soil, dust); a bug takes the hit. */
  function bulletHit(b) {
    if (world.solid(b.x, b.y, b.z)) {
      const x = sceneX(b.x, b.y), y = sceneY(b.x, b.y, b.z), sx = sceneX(b.vx, b.vy), sy = sceneY(b.vx, b.vy), n = Math.hypot(sx, sy) || 1;
      if (world.soilAt(b.x, b.y) > b.z) (world.carve(b.x, b.y, 3, 3), spark(cb, "dust", x, y));
      else spark(cb, "ricochet", x, y, sx / n, sy / n);
      return true;
    }
    for (const g of bugs) {
      if (SPECIES[g.species].still && !g.big) continue;
      if (Math.hypot(g.x - b.x, g.y - b.y) < g.r + 1) return hurtBug(g, b.damage, b.vx, b.vy), true;
    }
    return false;
  }

  /** Fire the weapon in hand toward scene point (cx, cy). */
  function shoot(cx, cy) {
    const wpn = WEAPONS[s.weapon], [mx, my] = muzzleOf(trooper, wpn);
    // the muzzle and the aim, brought down to the floor point under them (they're GUN_Z up)
    const x0 = worldX(mx, my + GUN_Z), y0 = worldY(mx, my + GUN_Z), x1 = worldX(cx, cy + GUN_Z), y1 = worldY(cx, cy + GUN_Z);
    const base = Math.atan2(y1 - y0, x1 - x0);
    if (wpn.beam) {
      // a laser: step along until it meets rock or a bug
      let x = x0, y = y0, hitBug = null;
      for (let d = 0; d < wpn.range && !hitBug; d += 2) {
        x = x0 + Math.cos(base) * d;
        y = y0 + Math.sin(base) * d;
        if (world.solid(x, y, GUN_Z)) break;
        hitBug = bugs.find((g) => !SPECIES[g.species].still && Math.hypot(g.x - x, g.y - y) < g.r + 1);
      }
      fireBeam(cb, x0, y0, x, y, wpn.color);
      if (hitBug) hurtBug(hitBug, wpn.damage, Math.cos(base), Math.sin(base));
    } else
      for (let k = 0; k < wpn.pellets; k++) {
        const a = base + (Math.random() * 2 - 1) * wpn.spread;
        fireBullet(cb, x0, y0, Math.cos(a) * wpn.speed * (0.9 + Math.random() * 0.2), Math.sin(a) * wpn.speed * (0.9 + Math.random() * 0.2), wpn.life, wpn.damage);
      }
    spark(cb, "muzzle", mx, my, trooper.dirX, trooper.dirY, wpn.flash);
    if (wpn.casing) {
      const [ex, ey] = muzzleOf(trooper, { ...wpn, muzzle: wpn.eject });
      ejectCasing(cb, ex, ey, trooper.dirX, trooper.dirY, sceneY(trooper.x, trooper.y), wpn.casing);
    }
    trooper.kick = wpn.kick;
    cam.kx -= trooper.dirX * wpn.camKick;
    cam.ky -= trooper.dirY * wpn.camKick;
    cam.shake = Math.max(cam.shake, wpn.shake);
    s.flashT = s.time;
    s.ammo = Math.max(0, s.ammo - 1);
  }

  function update(dt) {
    s.time += dt;
    if (s.stop > 0) return void (s.stop -= dt); // hit-stop: the world holds still for a few frames
    // keys that aren't the trooper's
    if (input.take("KeyN")) (s.nightTarget = s.nightTarget ? 0 : 1), toast(s.nightTarget ? "밤이 옵니다 - 빛이 있는 곳만 보입니다" : "날이 밝습니다", s.nightTarget ? UI.night : UI.day);
    if (input.take("KeyH")) s.help = !s.help;
    if (input.take("F3")) s.showFps = !s.showFps;
    for (let k = 0; k < WEAPONS.length; k++) if (input.take(`Digit${k + 1}`)) (s.lastWeapon = s.weapon), (s.weapon = k);
    if (input.take("KeyQ")) [s.weapon, s.lastWeapon] = [s.lastWeapon, s.weapon];
    if (input.take("WheelDown")) s.weapon = (s.weapon + 1) % WEAPONS.length;
    if (input.take("WheelUp")) s.weapon = (s.weapon + WEAPONS.length - 1) % WEAPONS.length;
    s.night += Math.sign(s.nightTarget - s.night) * Math.min(Math.abs(s.nightTarget - s.night), NIGHT_EASE * dt);

    // the trooper
    const cx = cam.view.ox + input.mouse.x, cy = cam.view.oy + input.mouse.y;
    if (trooper.state === "dropping") {
      const b = trooper.beam;
      if (b.done() || actorAlphaOf(b.mod, b.t, b.options) >= 1) (trooper.state = "alive"), (trooper.beam = null);
    } else {
      const [mx, my] = input.move();
      updateTrooper(trooper, dt, mx, my, cx, cy, input.take("Space"), world.blocked);
      if (trooper.moving && world.grass(trooper.x, trooper.y)) world.rustle(trooper.x, trooper.y, s.time);
      if (input.take("KeyR")) dropIn();
      s.fireCd -= dt;
      s.nadeCd -= dt;
      const wpn = WEAPONS[s.weapon];
      if (input.mouse.fire && s.fireCd <= 0 && !trooper.roll) (shoot(cx, cy), (s.fireCd = 1 / wpn.rate));
      if (input.take("Mouse2") && s.nadeCd <= 0) {
        // over whatever's in the way, onto the floor under the cursor (no further than GRENADE_RANGE)
        let tx = worldX(cx, cy), ty = worldY(cx, cy);
        const d = Math.hypot(tx - trooper.x, ty - trooper.y);
        if (d > GRENADE_RANGE) (tx = trooper.x + ((tx - trooper.x) * GRENADE_RANGE) / d), (ty = trooper.y + ((ty - trooper.y) * GRENADE_RANGE) / d);
        throwGrenade(cb, trooper.x, trooper.y, tx, ty, blast);
        s.nadeCd = GRENADE_CD;
      }
    }
    // a crate close by: a prompt, F opens it
    const crate = props.find((e) => e.type === "crate" && !e.open && Math.hypot(e.x - trooper.x, e.y - trooper.y) < 22);
    s.prompt = crate ? "F  상자 열기" : null;
    if (crate && input.take("KeyF")) {
      crate.open = true;
      crate.type = "gone";
      spark(cb, "pop", Math.round(sceneX(crate.x, crate.y)), Math.round(sceneY(crate.x, crate.y)) - 4);
      s.money += 100;
      s.ammo += 60;
      toast("+$100 · 총알 +60", UI.money);
    }

    // the turret shoots at the nearest bug within reach
    for (const t of props) {
      if (t.type !== "turret") continue;
      t.cd -= dt;
      const foe = bugs.filter((b) => !SPECIES[b.species].still && Math.hypot(b.x - t.x, b.y - t.y) < 110).sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y))[0];
      if (!foe) continue;
      const dx = foe.x - t.x, dy = foe.y - t.y, d = Math.hypot(dx, dy);
      t.dir = [dx / d, dy / d];
      if (t.cd > 0) continue;
      t.cd = 0.5;
      t.shot = s.time;
      fireBullet(cb, t.x + t.dir[0] * 8, t.y + t.dir[1] * 8, t.dir[0] * 380, t.dir[1] * 380, 0.5, 5);
    }

    for (const b of bugs) {
      updateBug(b, dt, world.blocked);
      if (!b.flying && world.grass(b.x, b.y) && b.goal) world.rustle(b.x, b.y, s.time);
    }
    updateCombat(cb, dt, bulletHit);
    world.updateFire(dt);
    fx.update(dt);

    // the camera: follows, leans toward the aim, springs back from kicks, shakes
    const tx = sceneX(trooper.x, trooper.y) + (input.mouse.x - VIEW_W / 2) * 0.18, ty = sceneY(trooper.x, trooper.y) - 8 + (input.mouse.y - VIEW_H / 2) * 0.18;
    cam.x += (tx - cam.x) * Math.min(1, dt * 8);
    cam.y += (ty - cam.y) * Math.min(1, dt * 8);
    cam.kx -= cam.kx * Math.min(1, dt * 14);
    cam.ky -= cam.ky * Math.min(1, dt * 14);
    cam.shake = Math.max(0, cam.shake - dt * 12);
  }
  cam.view = { ox: Math.round(cam.x - VIEW_W / 2), oy: Math.round(cam.y - VIEW_H / 2) };

  const SHADOW_A = 0.55;
  const shadow = (p, x, y, r) => p.ellipse(Math.round(sceneX(x, y)) + 0.5, Math.round(sceneY(x, y)) - 0.5, r, r * 0.4 + 0.6, SHADOW, SHADOW_A);
  const bodies = [];

  /** One frame, in the order the look depends on. */
  function draw(display, frameDt) {
    s.fps += (1 / Math.max(frameDt, 1e-3) - s.fps) * 0.05;
    const sh = cam.shake > 0.3 ? cam.shake : 0;
    const ox = Math.round(cam.x - VIEW_W / 2 + (Math.random() * 2 - 1) * sh + cam.kx), oy = Math.round(cam.y - VIEW_H / 2 + (Math.random() * 2 - 1) * sh + cam.ky);
    cam.view.ox = ox;
    cam.view.oy = oy;
    const frame = display.frame, t = s.time;

    // 1. the floor (painted tiles, copied), and what changes on it: water glints, glowing ore
    display.begin(ox, oy);
    world.copyView(display.floor, ox, oy);
    world.prepare(ox, oy);
    let p = painterFor(frame);
    world.drawWater(p, ox, oy, t);
    world.drawVeins(p, ox, oy, t);

    // 2. what the trooper sees: lights reveal what they shine on
    const lights = props.filter((e) => e.type === "tower").map((e) => ({ x: e.x, y: e.y, r: s.night > 0.05 ? LAMP_R : 0 })).filter((L) => L.r > 0);
    for (const f of world.fires()) lights.push({ x: f.x, y: f.y, r: 40, k: 0.8 });
    updateSight(s.sight, world, trooper, lights, s.night, frameDt);
    const shown = bugs.filter((b) => seen(s.sight, world, trooper, b));

    // 3. soft shadows on the floor, effects that sit behind bodies, then the floor out of sight goes dim
    for (const b of shown) if (!SPECIES[b.species].still) shadow(p, b.x, b.y, b.big ? 11 : b.flying ? 3 : 6);
    if (trooper.state === "alive") shadow(p, trooper.x, trooper.y, 5);
    for (const g of cb.grenades) shadow(p, g.x, g.y, 2);
    fx.draw(frame, "back");
    shadeUnseen(s.sight, display, ox, oy);

    // 4. everything that stands up, far to near (sorted on x + y: the iso depth)
    p = painterFor(frame);
    bodies.length = 0;
    bodies.push(...shown, ...props.filter((e) => e.type !== "gone"), ...cb.grenades);
    if (trooper.state === "alive") bodies.push(trooper);
    world.bodiesInView(ox, oy, bodies);
    bodies.sort((a, b) => a.x + a.y - (b.x + b.y));
    const wpn = WEAPONS[s.weapon];
    for (const e of bodies) {
      if (e.kind === "rock" || e.kind === "soil" || e.kind === "tuft") world.drawBody(frame, p, e, t, litAt(s.sight, e.x, e.y));
      else if (e.kind === "bug") drawBug(e, p);
      else if (e.kind === "trooper") drawTrooper(e, p, wpn);
      else if (e.kind === "prop") drawProp(e, p, t, s.night);
      else if (e.kind === "grenade") drawGrenade(e, p);
    }

    // 5. over everything: effects in front, shots, sparks
    fx.draw(frame, "front");
    p = painterFor(frame);
    drawShots(cb, p);
    drawSparks(cb, p);

    // 6. the HUD (its own layer), then night and its lamps, then onto the canvas
    drawHud(frame, { ...s, fps: s.showFps ? Math.round(s.fps) : 0 }, world, trooper, ox, oy, input.mouse);
    display.night = s.night;
    const lamps = lights.map((L) => ({ x: sceneX(L.x, L.y) - ox, y: sceneY(L.x, L.y) - oy, rx: L.r * Math.SQRT2, ry: (L.r * Math.SQRT2) / 2, k: L.k ?? 1 }));
    if (s.night > 0.05 && trooper.state === "alive") {
      // a torch on the gun: a pool of light ahead of the trooper; and a muzzle flash lights the ground for a moment
      const fx0 = sceneX(trooper.x, trooper.y) - ox + trooper.dirX * 40, fy0 = sceneY(trooper.x, trooper.y) - oy + trooper.dirY * 20;
      lamps.push({ x: fx0, y: fy0, rx: 54, ry: 30, k: 0.55 });
      if (t - s.flashT < 0.09) lamps.push({ x: fx0 - trooper.dirX * 28, y: fy0 - trooper.dirY * 12, rx: 90, ry: 45, k: 1 });
    }
    display.lamps = lamps;
    display.present();
  }

  return { update, draw, world, trooper, bugs, state: s };
}

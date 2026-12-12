import { createFx, actorAlphaOf } from "pixelfx";

const modules = new Map();

/** Whether an effect's canvas (meta.size around meta.origin, either way round if flipped) meets the frame. */
function onScreen(fx, f) {
  const { size, origin } = fx.meta;
  if (!size || !origin) return true;
  const { x = 0, y = 0 } = fx.options, reach = Math.max(origin[0], size[0] - origin[0]);
  return x + reach >= f.ox && x - reach <= f.ox + f.w && y + size[1] - origin[1] >= f.oy && y - origin[1] <= f.oy + f.h;
}

/**
 * Load effect modules before they're needed: pixelfx's own ("explosions/small-explosion", from the library) or
 * ours at the game's 16 x 16 scale ("fx16/grenade-blast", from src/fx16, written to pixelfx's effect contract).
 */
export async function loadEffects(ids) {
  await Promise.all(ids.map(async (id) => modules.set(id, await import(id.startsWith("fx16/") ? `./${id}.js` : `pixelfx/fx/${id}.js`))));
}

/**
 * Live effects, placed in scene space (the frame's ox, oy is the camera). Past the limit the oldest unpinned
 * effect is dropped. pixelfx's library draws at a 24 x 38 character scale, too big next to 16 x 16 sprites, so
 * gameplay effects live in src/fx16 at our scale; tiny ones (muzzle, hits, roll dust) are in weapons.js.
 */
export function createFxLayer(limit) {
  const live = [];
  return {
    /** Start an effect; pinned ones (gameplay waits on them) are never dropped for the limit. */
    spawn(id, opts, pinned = false) {
      const mod = modules.get(id);
      if (!mod) throw new Error(`pixelfx effect not loaded: ${id}`);
      if (live.length >= limit) {
        const old = live.findIndex((fx) => !fx.pinned);
        if (old >= 0) live.splice(old, 1);
      }
      const fx = createFx(mod, opts);
      fx.mod = mod;
      fx.pinned = pinned;
      live.push(fx);
      return fx;
    },
    update(dt) {
      for (const fx of live) fx.update(dt);
      for (let i = live.length - 1; i >= 0; i--) if (live[i].done()) live.splice(i, 1);
    },
    /** Draw one layer ("back" or "front"), skipping effects whose canvas is off screen. */
    draw(frame, layer) {
      for (const fx of live) if (onScreen(fx, frame)) fx.draw(frame, layer);
    },
    get count() {
      return live.length;
    },
  };
}

export { actorAlphaOf };

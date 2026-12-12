// Every colour ramp the art uses, in one place, dark to light. The rules they follow (docs/STYLE.md, "색"):
//   - the world is dark and quiet: floors 0x1d..0x52 in value, little saturation, so what moves can stand out;
//   - what moves and what you aim at is brighter and warmer (armour, an orange visor, bug shells, the HUD);
//   - shadows go cooler (toward blue-violet), lights warmer (toward yellow), never toward plain black or white;
//   - light itself is never painted: it's added on top (painter.glow, display.lamps), so night can take it away.
// A ramp is 4-6 steps; a sprite picks 3-4 of them (outline, shade, mid, lit) plus one accent.

import { hex } from "pixelfx";

const P = (list) => list.map(hex);

/** The ink every outline uses (sprites, props, icons): near black, a touch violet. */
export const INK = hex("#141019");
/** Soft shadows on the floor under bodies (drawn at ~55% with a Bayer dither). */
export const SHADOW = hex("#0c0a10");
/** The void past the map's edge. */
export const VOID = hex("#0b0a0f");

// ---- floors, by land (index = biome): six steps of slow noise
export const BIOMES = ["들판", "고사리 숲", "모래땅"];
export const GROUND = [
  P(["#1d211b", "#262b23", "#2e342a", "#373f32", "#424b3b", "#525c49"]), // the wilds: dark loam
  P(["#131a14", "#18211a", "#1e2a1f", "#253325", "#2d3d2c", "#384a35"]), // fern woods: moss
  P(["#2b2318", "#372d1f", "#443828", "#514331", "#5f4f3a", "#6f5d45"]), // the flats: sand
];
/** Floor under tall grass: a shade darker and greener than the land round it. */
export const GRASS_FLOOR = [
  P(["#18241a", "#1e2d1f", "#243625", "#2b3f2a"]),
  P(["#0f1d14", "#132418", "#182c1d", "#1e3522"]),
  P(["#2a2a18", "#33321d", "#3c3a22", "#464327"]),
];
/** Tall grass by land: blades (root .. tip). */
export const BLADES = [
  P(["#1f3a22", "#2f5a2c", "#4f8a3e", "#7fb85a"]),
  P(["#103020", "#1a4a2c", "#2a6a3a", "#468e4c"]),
  P(["#4a3a1c", "#6e5a2a", "#9a8040", "#c4a85a"]),
];
/** Water: deep .. the glint, lighter where it meets the bank. */
export const WATER = P(["#0c1418", "#10202a", "#163038", "#20434c", "#3a6a72"]);

// ---- solid things (blocks are lit from the left: top lightest, left face mid, right face dark)
export const ROCK = P(["#121117", "#24232c", "#363542", "#4b4a5a", "#666678", "#85859a"]);
export const SANDSTONE = P(["#1a120c", "#3a2a1c", "#54402a", "#6e5638", "#8a6e48", "#a88a5c"]);
export const CONCRETE = P(["#141418", "#34343b", "#4c4c54", "#64646d", "#7c7c86", "#9696a0"]);
export const MOSS = hex("#2a4426");
export const BARK = P(["#140f0b", "#2a2116", "#3e3220", "#56462c"]);
export const LEAF = P(["#0c1f10", "#163418", "#214a20", "#33662c", "#4f8a3c"]);
export const SNAG = P(["#141210", "#2e2a24", "#4a443a", "#6a6254"]);
/** Shade cast on the floor beside something solid (down and to the right of it, away from the light). */
export const FLOOR_SHADE = hex("#0e100d");

/**
 * Soil, by land: faces (R dark right, L lit left, Rs/Ls the strata), O the foot in shade, T/T2 the top (T2 at the
 * back), X speckle, l... loose dirt (paler), skin the grass on tops nobody has dug (null: none).
 */
export const SOIL = [
  { O: "#1a120c", R: "#2e2117", Rs: "#251a11", L: "#4a3626", Ls: "#3d2c1e", T: "#5e4632", T2: "#76593e", X: "#3a2a1c", skin: ["#3f6a34", "#56883e"] },
  { O: "#110c07", R: "#1e160f", Rs: "#18110b", L: "#352719", Ls: "#2b1f13", T: "#45331f", T2: "#5a4430", X: "#2a1e12", skin: ["#2a5a32", "#3a7040"] },
  { O: "#3a2c1e", R: "#5a4632", Rs: "#4e3c2a", L: "#8a6e4a", Ls: "#7a6040", T: "#a8895c", T2: "#c4a674", X: "#94784e", skin: null },
].map((pal) => Object.fromEntries(Object.entries(pal).map(([k, v]) => [k, v === null ? null : Array.isArray(v) ? v.map(hex) : hex(v)])));
/** The see-through shadow soil throws on bare floor (alpha 0x5a: a pixel under 0xff alpha only lands on empty floor). */
export const SOIL_SHADOW = 0x5a100a08;
/** Glowing ore through the cracks (dark .. hot). */
export const VEIN = P(["#2a1438", "#6a2a8a", "#b45ad8", "#f0c8ff"]);

// ---- what people built: metal, canvas, and light
export const METAL = P(["#2a2e3a", "#454b5c", "#6a7286", "#9aa3b6", "#d0d6e2"]);
export const OLIVE = P(["#2c3424", "#4a5a36", "#6e8450", "#9db36f"]);
export const LAMP = hex("#fff0a0"), LAMP_GLOW = hex("#ffe090");

// ---- heat and light (added, never painted over)
export const FIRE = P(["#a0281a", "#e0661e", "#ffb040", "#fff0a0"]);
export const SOOT = hex("#110f0d");
export const TRACER = hex("#ffb347"), CORE = hex("#fff3c4"), GLOW = hex("#ff9a3a"), EMBER = hex("#d8641e");
export const DUST = P(["#2b2620", "#4a4034", "#6e604c", "#94826a"]);
/** Goo for bug blood (dark .. pop). */
export const GOO = P(["#14200c", "#2a4614", "#4c7a1c", "#84b62a", "#c4e44e", "#efffa8"]);

// 16 x 16 sprites as strings, one character per pixel ("." is empty), drawn with pixelfx's painter.sprite and a
// palette that maps each character to a colour. Feet are on the bottom rows, centred between columns 7 and 8.
// How to draw one well (docs/STYLE.md, "스프라이트"): a 1 px outline in k, light from the top left (lit / mid /
// shade), one bright accent (the visor), the far side darker, and directions drawn, never rotated.

import { hex } from "pixelfx";

export const TROOPER_PAL = {
  k: "#141019", // outline
  a: "#d5dbe3", // armor, lit
  A: "#9aa3b2", // armor
  d: "#5f6778", // armor, shade
  v: "#ff9b38", // visor
  V: "#ffe0a0", // visor glint
  c: "#e0503a", // squad stripe
  b: "#3c4252", // belt and pack
  B: "#59607a", // pack, lit
  p: "#454d60", // legs
  q: "#353c4c", // far leg
  o: "#262a35", // boots
};

/** The same trooper in other colours: only the armour, stripe and legs change, the outline and visor stay. */
export const PLAYER_PALETTES = [
  { a: "#b9f5c1", A: "#65bc7b", d: "#356747", c: "#7aff8a", p: "#385a43", q: "#263d30" },
  { a: "#b6e5ff", A: "#559fda", d: "#30567e", c: "#6ac8ff", p: "#344e70", q: "#26364e" },
  { a: "#ffe0aa", A: "#de9a47", d: "#80552c", c: "#ffb84a", p: "#6c4a33", q: "#493324" },
  { a: "#eac5ff", A: "#b782da", d: "#674482", c: "#e07aff", p: "#583d70", q: "#3c2a4e" },
].map((colors) => ({ ...TROOPER_PAL, ...colors }));

// The helmet's crown (rows 0-3) looks the same from every side.
const CROWN = [
  "................",
  ".....kkkkkk.....",
  "....kaaaaaAk....",
  "...kaaaaaaAAk...",
];

// Rows 4-11 from each side. All face right; the left-facing directions mirror them. The arms end at the forearm
// (shaded, reaching forward): the hands are drawn on the gun, wherever it points (drawArmed in trooper.js).
const UPPER = {
  // front: visor, chest, arms reaching forward
  S: [
    "...kAvvvvvVAk...",
    "...kdvvvvvvdk...",
    "....kddddddk....",
    "...kcaAAAAadk...",
    "..kAkaAAAAakAk..",
    "..kdkdAAAAdkdk..",
    "..kkkbbbbbbkkk..",
    "....kddddddk....",
  ],
  // front three-quarters: visor turned right and jutting out, pack showing on the left
  SE: [
    "...kAAkvvvvvVk..",
    "...kdAkvvvvvvk..",
    "....kddddddkk...",
    "..kbkaAAAAAak...",
    "..kbkaAAAAkAdk..",
    "..kkkdAAAAkddk..",
    "....kbbbbbbkk...",
    "....kddddddk....",
  ],
  // profile: visor at the front, pack at the back, the near arm reaching forward
  E: [
    "...kAaaakvvvVk..",
    "...kdAAAkvvvvk..",
    "....kdddddddk...",
    "..kbbkAAAAk.....",
    "..kbBkaAAAAk....",
    "..kbbkdAAddk....",
    "..kkkkbbbbkk....",
    "....kddddk......",
  ],
  // back three-quarters: pack, the right arm, a sliver of visor on the right
  NE: [
    "...kaaaaaaAkvk..",
    "...kdAAAAAAkvk..",
    "....kddddddkk...",
    "...kdakkkkAak...",
    "..kAkkbBBbkAdk..",
    "..kdkkbbbbkddk..",
    "..kkkkbbbbkkk...",
    "....kddddddk....",
  ],
  // back: pack, elbows out
  N: [
    "...kaaaaaaAAk...",
    "...kdAAAAAAdk...",
    "....kddddddk....",
    "...kdakkkkack...",
    "..kAkkbBBbkkAk..",
    "..kdkkbbbbkkdk..",
    "..kkkkbbbbkkkk..",
    "....kddddddk....",
  ],
};

// Rows 12-15: standing, then a step with each leg.
const LEGS = {
  // from the front or the back, one leg lifts and then the other
  front: {
    stand: ["....kppkkppk....", "....kppkkppk....", "....kookkook....", "....kkkkkkkk...."],
    left: ["....kppkkppk....", "....kookkppk....", ".....kk.kook....", "........kkkk...."],
    right: ["....kppkkppk....", "....kppkkook....", "....kook.kk.....", "....kkkk........"],
  },
  // three-quarters: the same with the toes turned right
  quarter: {
    stand: ["....kppkkppk....", "....kppkkppk....", "....kookkoook...", "....kkkkkkkkk..."],
    left: ["....kppkkppk....", "....kookkppk....", ".....kk.koook...", "........kkkkk..."],
    right: ["....kppkkppk....", "....kppkkoook...", "....kook.kkk....", "....kkkk........"],
  },
  // from the side: legs together, then a stride with the near leg in front, then the far one
  side: {
    stand: ["....kppppk......", "....kppppk......", "....koooook.....", "....kkkkkkk....."],
    left: ["....kppppk......", "...kqqkkppk.....", "..kook..koook...", "..kkk...kkkkk..."],
    right: ["....kppppk......", "...kppkkqqk.....", "..kook..koook...", "..kkk...kkkkk..."],
  },
};

const walk = (upper, legs) => [legs.stand, legs.left, legs.stand, legs.right].map((l) => CROWN.concat(upper, l));

/**
 * The trooper from five sides, all facing right. Each view has four walk frames (the first is standing) and
 * whether the gun goes behind the body (aiming away from the camera).
 */
export const TROOPER = {
  E: { frames: walk(UPPER.E, LEGS.side), gunBehind: false },
  SE: { frames: walk(UPPER.SE, LEGS.quarter), gunBehind: false },
  S: { frames: walk(UPPER.S, LEGS.front), gunBehind: false },
  NE: { frames: walk(UPPER.NE, LEGS.front), gunBehind: true },
  N: { frames: walk(UPPER.N, LEGS.front), gunBehind: true },
};

/** Gloves, drawn on the gun: lit, mid, shade. */
export const HAND_PAL = ["#d5dbe3", "#9aa3b2", "#5f6778"];

/**
 * The eight screen directions, clockwise from right (E, SE, S, SW, W, NW, N, NE): the view to draw and
 * whether to mirror it. null: S and N mirror by which side of the body the cursor is on.
 */
export const TROOPER_DIRS = [
  ["E", false],
  ["SE", false],
  ["S", null],
  ["SE", true],
  ["E", true],
  ["NE", true],
  ["N", null],
  ["NE", false],
];

/**
 * Rolling: the trooper curled into a ball that turns once over the frames, rolling right (mirror it for left).
 * Built in code so the ball stays round: the helmet, visor, front, legs and pack go round while the light
 * stays top-left.
 */
function rollFrames(n) {
  const cx = 8, cy = 10.5, R = 5.6, frames = [];
  const darker = { a: "A", A: "d", B: "b", p: "q", V: "v" }, lighter = { A: "a", d: "A", b: "B", q: "p", v: "V" };
  for (let f = 0; f < n; f++) {
    const head = -Math.PI / 2 + (f * 2 * Math.PI) / n, rows = [];
    for (let y = 0; y < 16; y++) {
      let row = "";
      for (let x = 0; x < 16; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
        if (d > R) row += ".";
        else if (d > R - 0.9) row += "k";
        else {
          const turn = Math.atan2(dy, dx) - head, phi = Math.atan2(Math.sin(turn), Math.cos(turn));
          const rim = d > R - 2.6, light = (dx + dy) / R;
          let c;
          if (d < 1.6) c = "d";
          else if (Math.abs(phi) < 1) c = rim ? (phi > 0.4 ? "v" : "a") : "A"; // helmet, visor on its leading side
          else if (phi >= 1 && phi < 2.1) c = rim ? "d" : "b"; // chest and arms, dark so the helmet reads as it turns
          else if (phi <= -1 && phi > -2.1) c = rim ? "B" : "b"; // pack
          else c = rim && Math.abs(phi) > 2.6 ? "o" : "p"; // legs and boots
          if (rim && light > 0.7) c = darker[c] ?? c;
          else if (rim && light < -0.7) c = lighter[c] ?? c;
          row += c;
        }
      }
      rows.push(row);
    }
    frames.push(rows);
  }
  return frames;
}
export const TROOPER_ROLL = rollFrames(6);

// ---- guns: drawn apart from the body and turned toward the cursor at run time (drawWeapon in gun.js). All point
// right; each has a grip pixel (where the hand holds it), a support pixel (the other hand) and a muzzle pixel.
export const WEAPON_PAL = {
  k: "#141019", // outline
  g: "#3a3f4d", // gunmetal
  G: "#6c7487", // gunmetal, lit
  m: "#9aa3b2", // bare metal
  s: "#22252f", // grip and stock
  o: "#ff9b38", // magazine, matching the visor
  w: "#5a4030", // wood
  W: "#80603f", // wood, lit
  M: "#d0d6e2", // bright steel (the spade)
  c: "#4ac8ff", // an energy weapon's charge
  C: "#d8f8ff", // ... at its brightest
};
export const RIFLE = [
  "......kkk......",
  ".kkkkkGGGkkkkk.",
  "kssskgggggggmmk",
  "kssskgggggkkkk.",
  ".kkkkskook.....",
  ".....kkook.....",
  ".......kk......",
];
export const SMG = [
  "...kkk.....",
  "kkkkGGkkkk.",
  "kgggggggmmk",
  "kkggggkkkk.",
  "..kskok....",
  "..kkkok....",
  "....kkk....",
];
export const SHOTGUN = [
  ".....kkkkkkkkkk.",
  "kkkkkgGGGmmmmmmk",
  "kWWwkggggkkkkkk.",
  "kwwwwkgsgkWWWWk.",
  ".kkkkkksk.kkkk..",
  ".......kk.......",
];
/** The laser rifle: a long cell-fed body, a glass emitter at the muzzle. */
export const LASER = [
  "......kkkk......",
  ".kkkkkGGGGkkkkk.",
  "kssskggggggcCCck",
  "kssskgggggkkkkk.",
  ".kkkkskcck......",
  ".....kkcck......",
];
/** The shovel: a long wooden haft and a steel spade, held like a gun. */
export const SHOVEL = [
  "..............kkk..",
  ".kkkkkkkkkkkkkkmMk.",
  "kWwwwwwwwwwwwwkmMMk",
  ".kkkkkkkkkkkkkkmmk.",
  "..............kkk..",
];

export const GRENADE = [".kk.", "kgGk", "kggk", ".kk."];
export const GRENADE_PAL = { k: "#141019", g: "#55663f", G: "#9db36f" };

/**
 * A sprite as a pixelfx actor: its silhouette and its own colors in local space with the feet at (0, 0).
 * pixelfx effects that act on a body (respawn, freeze, burn...) take it instead of their stock 24 x 38 character.
 */
export function actorOf(rows, pal) {
  const w = rows[0].length, h = rows.length, data = new Uint8Array(w * h), pixels = new Uint32Array(w * h);
  let top = h;
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === "." || pal[ch] === undefined) return;
      data[y * w + x] = 1;
      pixels[y * w + x] = hex(pal[ch]);
      top = Math.min(top, y);
    }),
  );
  const x = -Math.floor(w / 2), y = -h;
  return { mask: { w, h, data }, pixels, x, y, w, h, k: 1, head: [0, y + top], chest: [0, y + Math.round((top + h) / 2)] };
}

// ---- bug bodies

// a segment's second color set (a fifth number of 1 in its entry): shade, body, lit
const SET2 = { d: "q", c: "o", C: "O" };

/**
 * A bug body built from overlapping ellipses, facing right, so a species is a few numbers instead of hand-placed
 * pixels: segs are [cx, cy, rx, ry] in sprite pixels, back to front; eyes are pixels. Every segment gets an
 * outline, a lit top, a shaded belly, a darker seam where it overlaps the one behind it, and the biggest one a
 * shine. Characters: k outline, d shade, c body, C lit, h shine, e eye (bodyPal in bugs.js). A segment with a
 * fifth number of 1 uses a second set (q shade, o body, O lit), for a body of two colors; paint is [x, y, char]
 * pixels laid over the body afterward, for spots and stripes. Legs, jaws, horns and wings are drawn on top in
 * code (bugs.js), so they can move.
 */
export function bugBody(size, segs, eyes = [], paint = []) {
  const own = (x, y) => {
    let k = -1;
    segs.forEach(([cx, cy, rx, ry], i) => {
      const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry;
      if (u * u + v * v <= 1) k = i;
    });
    return k;
  };
  const grid = Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => own(x, y)));
  const at = (x, y) => (x < 0 || y < 0 || x >= size || y >= size ? -1 : grid[y][x]);
  let big = 0;
  segs.forEach((s, i) => s[2] * s[3] > segs[big][2] * segs[big][3] && (big = i));
  const [bx, by, brx, bry] = segs[big], shine = [Math.floor(bx - brx * 0.35), Math.floor(by - bry * 0.55)];
  return grid.map((row, y) =>
    row
      .map((k, x) => {
        const nb = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)];
        if (k < 0) return nb.some((n) => n >= 0) ? "k" : ".";
        const dab = paint.find(([px, py]) => px === x && py === y);
        if (dab) return dab[2];
        if (eyes.some(([ex, ey]) => ex === x && ey === y)) return "e";
        if (x === shine[0] && y === shine[1] && k === big) return "h";
        const [cx, cy, rx, ry, set] = segs[k], u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry;
        const ch = nb.some((n) => n >= 0 && n < k) ? "d" : v > 0.45 ? "d" : v < -0.35 && u < 0.5 ? "C" : "c"; // seam over the segment behind
        return set ? SET2[ch] : ch;
      })
      .join(""),
  );
}

/** Grains in a body: `n` pixels of char `ch` scattered over a size x size area, the same ones every time. */
const grains = (size, n, ch, seed) => Array.from({ length: n }, (_, i) => [Math.floor((((Math.sin(i * 12.9898 + seed) * 43758.5453) % 1) + 1) % 1 * size), Math.floor((((Math.sin(i * 78.233 + seed * 3) * 12345.678) % 1) + 1) % 1 * size), ch]);

/** Real insects, grown huge: bodies from segments (bugBody). 16 x 16 unless noted; feet at the bottom middle. */
export const BODIES = {
  /** Worker ant: big gaster, a pinched waist, a narrow thorax, a round head. */
  ant: bugBody(16, [[4.2, 9.6, 3.3, 2.5], [7.9, 10.4, 0.9, 1.0], [9.9, 9.7, 1.8, 1.3], [12.9, 9.1, 1.9, 1.8]], [[13, 8]]),
  /** Rhinoceros beetle: a glossy dome of wing cases, the plate behind the head, a small head under the horn. */
  rhino: bugBody(16, [[6.2, 9.4, 5.0, 3.3], [11.6, 9.2, 2.2, 2.3], [13.9, 10.6, 1.4, 1.3]], [[14, 10]], [[11, 7, "C"], [12, 7, "h"]]),
  /** Grasshopper: a long body, a saddle behind the head, a blunt head. */
  hopper: bugBody(16, [[5, 9.5, 4.3, 2.0], [10, 9, 2.3, 2.3], [12.7, 8.4, 1.7, 1.9]], [[13, 8]]),
  /** Mantis: a long thin abdomen, the neck held up, a triangle head. */
  mantis: bugBody(16, [[4.5, 10.2, 3.7, 1.8], [8.8, 9.4, 1.9, 1.4], [10.6, 7.8, 1.3, 1.7], [12.2, 6.3, 1.7, 1.4]], [[13, 6]]),
  /** Garden spider: dark legs and body, a fat yellow abdomen striped across. */
  spider: bugBody(16, [[5, 8.8, 3.7, 3.3, 1], [10.2, 10.2, 2.5, 2.0]], [[12, 9], [11, 9]], [[3, 6, "d"], [4, 6, "d"], [5, 6, "d"], [2, 8, "d"], [3, 8, "d"], [4, 8, "d"], [5, 8, "d"], [6, 8, "d"], [2, 10, "d"], [3, 10, "d"], [4, 10, "d"], [5, 10, "d"], [6, 10, "d"], [7, 9, "q"], [7, 7, "q"]]),
  /** Firefly: soft black wing cases, an orange-red shield, a small dark head (the light is at the tail). */
  firefly: bugBody(16, [[5.6, 8.4, 4.0, 1.9], [10.4, 8.2, 1.7, 1.6, 1], [12.4, 8.8, 1.1, 1.0]], [], [[10, 7, "d"]]),
  /** Bombardier beetle: black wing cases with yellow marks, an orange head and shield. */
  bombbeetle: bugBody(16, [[5.8, 10, 4.9, 2.7], [11.1, 9.8, 1.7, 1.7, 1], [13.3, 10.1, 1.6, 1.4, 1]], [[14, 9]], [[3, 9, "y"], [4, 9, "y"], [3, 10, "y"], [7, 9, "y"], [8, 9, "y"], [8, 10, "y"], [5, 11, "y"]]),
  /** Stinging caterpillar: green rings low to the ground, a brown saddle, a dark head. */
  caterpillar: bugBody(16, [[2.4, 12.6, 1.5, 1.5], [4.6, 12.3, 1.7, 1.8], [6.9, 12.2, 1.8, 1.9], [9.2, 12.2, 1.8, 1.9], [11.4, 12.3, 1.7, 1.8], [13.5, 12.6, 1.4, 1.5, 1]], [[14, 12]], [[6, 11, "o"], [7, 11, "o"], [8, 11, "o"], [9, 11, "o"], [7, 10, "q"], [8, 10, "q"], [2, 11, "y"], [4, 10, "y"], [11, 10, "y"]]),
  /** Queen ant (32 x 32): a gaster as big as a worker, the stubs where her wings broke off. */
  queen: bugBody(32, [[10, 20, 8.5, 6.2], [19.2, 20.6, 1.3, 1.6], [22.2, 19.4, 3.2, 2.6], [27.4, 18.8, 3.1, 2.9]], [[28, 17], [29, 17]], [[22, 16, "h"], [21, 16, "C"]]),
};

/** An anthill (32 x 32): a dome of dug-up earth with a crater on top and holes the colony comes out of. */
BODIES.nest = bugBody(32, [[16, 27, 14.5, 4.2], [16, 21.5, 10.5, 7.2], [16, 15.6, 4.6, 2.6]], [], [
  ...[13, 14, 15, 16, 17, 18].map((x) => [x, 14, "O"]), // the crater: a pale rim round a dark mouth
  ...[14, 15, 16, 17].map((x) => [x, 15, "e"]),
  ...[15, 16].map((x) => [x, 16, "e"]),
  [12, 15, "O"], [19, 15, "O"],
  [9, 24, "e"], [10, 24, "e"], [21, 21, "e"], [22, 21, "e"], [12, 28, "e"], [13, 28, "e"], [22, 27, "e"],
  ...grains(32, 70, "O", 7),
  ...grains(32, 40, "q", 11),
]);

// The pixel standard. Every sprite is built on a 16 x 16 cell, the screen is 640 x 360 pixels shown at a
// whole-number scale, and the floor is a 2:1 isometric grid: one 16 x 16 world cell is a 32 x 16 diamond.
// (docs/STYLE.md has the reasons and the rest of the rules.)

export const VIEW_W = 640;
export const VIEW_H = 360;
export const CELL = 16;
export const STEP = 1 / 60;

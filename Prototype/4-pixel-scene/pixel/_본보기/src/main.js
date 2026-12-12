import "./fastpaint.js"; // quicker painter paths for plain drawing: first, before anything draws
import { STEP } from "./config.js";
import { createDisplay } from "./display.js";
import { createInput } from "./input.js";
import { loadEffects } from "./fx.js";
import { loadFonts } from "./fonts.js";
import { EFFECTS } from "./effects.js";
import { createDemo } from "./demo.js";
import { drawSpriteSheet } from "./views/sprites.js";
import { drawFxSheet } from "./views/fx.js";
import { drawStyleSheet } from "./views/style.js";

// Fixed 60 Hz simulation, drawn after each frame's steps: a screen that refreshes faster than 60 times a second would
// only be shown the same picture again, so a frame with no step isn't drawn. A machine that can't keep up runs a little
// slower rather than piling steps up (at most MAX_STEPS a frame).
const MAX_STEPS = 3;

function start() {
  const canvas = document.getElementById("screen");
  const display = createDisplay(canvas);
  // art checks: ?sprites (bodies, bugs, guns turned), ?fx (our effects stepped through), ?style (palette and UI kit)
  const view = new URLSearchParams(location.search);
  if (view.has("sprites") || view.has("fx") || view.has("style")) {
    canvas.style.cursor = "default";
    if (view.has("fx")) drawFxSheet(display);
    else if (view.has("style")) drawStyleSheet(display);
    else drawSpriteSheet(display);
    return;
  }
  const input = createInput(canvas);
  const demo = createDemo(input, Number(view.get("seed")) || 7);
  // for poking at it from the console: pixelart.run(2) steps the world 2 s and draws (handy when the tab is hidden);
  // pixelart.zoom(x, y, w) shows the view's pixels from (x, y), w across, filling the window (pixelart.zoom() to close)
  window.pixelart = {
    demo,
    display,
    input,
    run(sec) {
      for (let i = 0; i < sec * 60; i++) demo.update(STEP);
      demo.draw(display, STEP);
    },
    zoom(x, y, w) {
      let o = document.getElementById("zoom");
      if (x === undefined) return void o?.remove();
      if (!o) (o = document.createElement("canvas")), (o.id = "zoom"), (o.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;image-rendering:pixelated;background:#000"), document.body.append(o);
      const h = Math.round((w * innerHeight) / innerWidth);
      (o.width = w), (o.height = h);
      o.getContext("2d").drawImage(canvas, x, y, w, h, 0, 0, w, h);
    },
  };

  let last = performance.now(), acc = 0, sinceDraw = 0;
  const tick = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    sinceDraw += dt;
    let steps = 0;
    while (acc >= STEP && steps < MAX_STEPS) {
      demo.update(STEP);
      acc -= STEP;
      steps++;
    }
    if (steps === MAX_STEPS) acc = Math.min(acc, STEP); // behind: drop the rest instead of catching up
    if (steps) input.endFrame(), demo.draw(display, sinceDraw), (sinceDraw = 0);
    requestAnimationFrame(tick);
  };
  demo.draw(display, 1 / 60);
  requestAnimationFrame(tick);
}

try {
  await Promise.all([loadEffects(EFFECTS), loadFonts()]);
  start();
} catch (err) {
  console.error(err);
  const box = document.createElement("pre");
  box.style.cssText = "color:#e8e4f0;padding:24px;white-space:pre-wrap";
  box.textContent = `failed to start:\n${err?.stack ?? err}`;
  document.body.replaceChildren(box);
}

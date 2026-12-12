import { VIEW_W, VIEW_H } from "./config.js";

/** Keys the page shouldn't act on itself (scrolling, tabbing out) while the game has them. */
const GAME_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "KeyF", "KeyG", "KeyR", "KeyN", "KeyH", "Tab", "Space", "Escape", "Digit1", "Digit2", "Digit3", "Digit4", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "F3"]);

/**
 * Keyboard and mouse. The mouse is in view pixels (0..VIEW_W, 0..VIEW_H) whatever the canvas scale.
 * down(code): held now. take(code): pressed since last frame, once ("Mouse0" left, "Mouse2" right, "WheelUp"/"WheelDown").
 */
export function createInput(canvas) {
  const held = new Set();
  const presses = new Set();
  // fire: the left button held; alt: the right button held
  const mouse = { x: VIEW_W / 2, y: VIEW_H / 2, fire: false, alt: false };
  let btn = 0; // the buttons down (PointerEvent.buttons: 1 left, 2 right), once a press has begun on the canvas

  const track = (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = Math.max(0, Math.min(VIEW_W - 1, ((e.clientX - r.left) / r.width) * VIEW_W));
    mouse.y = Math.max(0, Math.min(VIEW_H - 1, ((e.clientY - r.top) / r.height) * VIEW_H));
  };
  addEventListener("keydown", (e) => {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (!e.repeat) presses.add(e.code);
    held.add(e.code);
  });
  addEventListener("keyup", (e) => held.delete(e.code));
  addEventListener("blur", () => {
    held.clear();
    btn = 0;
    mouse.fire = mouse.alt = false;
  });
  // The buttons, read from every pointer event: a second button pressed or let go while another is held comes as a
  // pointermove (a "chord"), never as its own pointerdown/up, so reading only those leaves buttons stuck.
  const buttons = (e, begin = false) => {
    if (!btn && !begin) return; // a press that began off the canvas isn't the game's
    const b = e.buttons & 3, pressed = b & ~btn;
    if (pressed & 1) presses.add("Mouse0");
    if (pressed & 2) presses.add("Mouse2");
    btn = b;
    mouse.fire = !!(b & 1);
    mouse.alt = !!(b & 2);
  };
  addEventListener("pointermove", (e) => (track(e), buttons(e)));
  canvas.addEventListener("pointerdown", (e) => (track(e), buttons(e, true)));
  addEventListener("pointerup", (e) => buttons(e));
  addEventListener("pointercancel", () => ((btn = 0), (mouse.fire = mouse.alt = false)));
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (e.deltaY) presses.add(e.deltaY > 0 ? "WheelDown" : "WheelUp");
    },
    { passive: false },
  );

  return {
    mouse,
    down: (code) => held.has(code),
    take: (code) => presses.delete(code),
    /** WASD or arrows as a direction on screen: [-1..1, -1..1]. */
    move() {
      const right = held.has("KeyD") || held.has("ArrowRight"), left = held.has("KeyA") || held.has("ArrowLeft");
      const down = held.has("KeyS") || held.has("ArrowDown"), up = held.has("KeyW") || held.has("ArrowUp");
      return [right - left, down - up];
    },
    /** Drop presses nobody took. Call after a frame that ran at least one update. */
    endFrame: () => presses.clear(),
  };
}

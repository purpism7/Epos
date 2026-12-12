// One self-contained HTML file, dist/Game.html, that opens straight from disk (double-click it, or send it to someone):
// no server, no other files. Every module goes in as a data: URL behind an import map (relative imports are rewritten
// to bare names the map knows), and the Galmuri fonts go in as data: URLs too.
//
//   node tools/bundle.mjs            (or: npm run bundle)
//
// What it takes in: everything under src/ (the views too: ?sprites, ?fx, ?style), pixelfx's core, and the library
// effects src/effects.js lists, plus anything a module imports by a plain string. fonts.js finds the fonts in
// PIXEL_FONTS by itself; fx.js's run-time import of our own effects is rewritten to the names in the import map.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...p) => path.join(root, ...p);
const rel = (p) => path.relative(root, p).split(path.sep).join("/");
const CORE = at("ThirdParty/pixelfx/src/core/index.js"), FX = at("ThirdParty/pixelfx/src/fx");
const nameOf = (file) => "pq/" + rel(file); // the bare name a module goes by in the import map
const TITLE = (fs.readFileSync(at("index.html"), "utf8").match(/<title>([^<]*)<\/title>/) ?? [])[1] ?? "Game";

/** Where an import specifier written in `file` points: a file on disk, or null for anything that isn't ours. */
function resolve(file, spec) {
  if (spec.startsWith("./") || spec.startsWith("../")) return path.resolve(path.dirname(file), spec);
  if (spec === "pixelfx") return CORE;
  if (spec.startsWith("pixelfx/fx/")) return path.join(FX, spec.slice("pixelfx/fx/".length));
  return null;
}
// import x from "...", export * from "...", import "...", import("...") with a plain string
const SPEC = /(\b(?:from|import)\s*\(?\s*)(["'])([^"'\n]+)\2/g;

// ---- the modules: src/ and pixelfx's core, the library effects, and whatever they import in turn
const files = new Set(), queue = [];
const add = (file) => {
  if (files.has(file)) return;
  if (!fs.existsSync(file)) throw new Error(`missing module: ${rel(file)}`);
  files.add(file);
  queue.push(file);
};
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".js")) add(p);
  }
};
walk(at("src"));
walk(path.dirname(CORE));
const effects = JSON.parse(fs.readFileSync(at("src/effects.js"), "utf8").match(/export const EFFECTS = (\[[^\]]*\])/)[1]);
const libFx = effects.filter((id) => !id.startsWith("fx16/"));
for (const id of libFx) add(path.join(FX, id + ".js"));
while (queue.length) {
  const file = queue.shift(), src = fs.readFileSync(file, "utf8");
  for (const m of src.matchAll(SPEC)) {
    const target = resolve(file, m[3]);
    if (target) add(target);
  }
}

// ---- each module's source, its imports renamed, as a data: URL
const dataUrl = (type, buf) => `data:${type};base64,${Buffer.from(buf).toString("base64")}`;
const imports = {};
for (const file of files) {
  let src = fs.readFileSync(file, "utf8").replace(SPEC, (all, pre, q, spec) => {
    const target = resolve(file, spec);
    return target ? `${pre}${q}${nameOf(target)}${q}` : all;
  });
  if (rel(file) === "src/fx.js") src = patch(src, "`./${id}.js`", "`pq/src/${id}.js`");
  imports[nameOf(file)] = dataUrl("text/javascript", src);
}
imports.pixelfx = imports[nameOf(CORE)];
for (const id of libFx) imports[`pixelfx/fx/${id}.js`] = imports[nameOf(path.join(FX, id + ".js"))];

function patch(src, from, to) {
  if (!src.includes(from)) throw new Error(`bundle: can't find ${from} to rewrite - has the code moved?`);
  return src.replace(from, () => to);
}

// ---- the fonts
const fonts = {};
for (const f of fs.readdirSync(at("assets/fonts"))) if (f.endsWith(".woff2")) fonts[f.replace(/\.woff2$/, "")] = dataUrl("font/woff2", fs.readFileSync(at("assets/fonts", f)));

// ---- the page: index.html's own style, with the map, the fonts and the entry point in place of the files
const html = fs.readFileSync(at("index.html"), "utf8");
const style = html.match(/<style>[\s\S]*?<\/style>/)[0];
const ofl = fs.readFileSync(at("assets/fonts/OFL.txt"), "utf8");
const page = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${TITLE}</title>
  <link rel="icon" href="data:,">
  <!-- Built ${new Date().toISOString().slice(0, 10)} by tools/bundle.mjs: ${files.size} modules and ${Object.keys(fonts).length} fonts in one file.
       Fonts: Galmuri by Lee Minseo (quiple), SIL Open Font License 1.1 - the license is in full at the end. pixelfx: MIT. -->
  ${style}
  <script type="importmap">${JSON.stringify({ imports })}</script>
  <script>globalThis.PIXEL_FONTS = ${JSON.stringify(fonts)};</script>
</head>
<body>
  <canvas id="screen"></canvas>
  <script type="module">import "${nameOf(at("src/main.js"))}";</script>
  <script type="text/plain" id="font-license">
${ofl}</script>
</body>
</html>
`;
fs.mkdirSync(at("dist"), { recursive: true });
fs.writeFileSync(at("dist/Game.html"), page);
console.log(`dist/Game.html: ${files.size} modules, ${Object.keys(fonts).length} fonts, ${(page.length / 1024 / 1024).toFixed(2)} MB`);

#!/usr/bin/env node
// Dev server for the project folder. Browsers won't load ES modules from file://, so the page needs http.
//
//   node tools/serve.mjs [port]      then open http://127.0.0.1:5180
//
// Serves the game's files only (index.html, src/, assets/, pixelfx's src/, dist/), on this computer only.

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PORT = Number(process.argv.slice(2).find((arg) => /^\d+$/.test(arg)) || process.env.PORT) || 5180;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
};

function notFound(res) {
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("not found");
}

createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (path.endsWith("/")) path += "index.html";
    if (path.split("/").some((part) => part.startsWith("."))) return notFound(res);
    if (!(path === "/index.html" || path.startsWith("/src/") || path.startsWith("/assets/") || path.startsWith("/dist/") || path.startsWith("/ThirdParty/pixelfx/src/"))) return notFound(res);
    const file = resolve(ROOT, "." + path);
    if (!file.startsWith(ROOT + sep) || !(await stat(file)).isFile()) return notFound(res);
    res.writeHead(200, { "Content-Type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream", "Cache-Control": "no-store" });
    res.end(await readFile(file));
  } catch {
    notFound(res);
  }
}).listen(PORT, "127.0.0.1", () => {
  console.log(`http://127.0.0.1:${PORT}/`);
  console.log(`  ?sprites  스프라이트 시트   ?fx  이펙트 시트   ?style  팔레트와 UI   ?nosight  시야 끄기`);
});

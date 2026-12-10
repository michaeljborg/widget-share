// Local live preview for the Scriptable widget and compose form.
// Usage: npm run preview   →   http://localhost:4321
import { watch } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const port = Number(process.env.PORT) || 4321;
const served = ["preview", "scriptable", "public"];
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const clients = new Set();

createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/events") {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
    res.write(": connected\n\n");
    clients.add(res);
    req.on("close", () => clients.delete(res));
    return;
  }
  // URL paths always use "/", so normalize them the POSIX way on every OS.
  const pages = { "/": "preview/index.html", "/demo": "preview/demo.html" };
  const path = pages[url.pathname] ?? posix.normalize(url.pathname).replace(/^\/+/, "");
  if (!served.some((dir) => path.startsWith(dir + "/"))) {
    res.writeHead(404).end("Not found");
    return;
  }
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(port, () => console.log(`Preview running at http://localhost:${port}`));

// Tell open pages which files changed. Changes that arrive close together
// are sent together, so none are lost.
const pending = new Map();
let timer;
for (const dir of served) {
  watch(join(root, dir), (event, file) => {
    if (!file) return;
    pending.set(`${dir}/${file}`, { dir, file });
    clearTimeout(timer);
    timer = setTimeout(() => {
      for (const change of pending.values()) {
        for (const res of clients) res.write(`data: ${JSON.stringify(change)}\n\n`);
        console.log(`changed: ${change.dir}/${change.file}`);
      }
      pending.clear();
    }, 80);
  });
}

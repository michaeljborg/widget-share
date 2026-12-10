// Records the two-phone demo (preview/demo.html?autoplay) as docs/demo.gif
// for the README. Needs Google Chrome installed.
// Usage: npm run demo:record [-- --width 800 --fps 12 --out docs/demo.gif]
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import gifenc from "gifenc";
import { chromium } from "playwright-core";
import pngjs from "pngjs";

const { applyPalette, GIFEncoder, quantize } = gifenc;
const { PNG } = pngjs;

const root = fileURLToPath(new URL("..", import.meta.url));
const { values: opts } = parseArgs({
  options: {
    width: { type: "string", default: "800" },
    fps: { type: "string", default: "12" },
    out: { type: "string", default: "docs/demo.gif" },
  },
});
const width = Number(opts.width);
let height = width;
const frameMs = 1000 / Number(opts.fps);
const port = 4300 + Math.floor(Math.random() * 600);

// 1. Start the preview server and open the demo.
const server = spawn(process.execPath, [join(root, "preview/server.js")], {
  env: { ...process.env, PORT: String(port) },
  stdio: ["ignore", "pipe", "inherit"],
});
await new Promise((resolve) => server.stdout.once("data", resolve));

const browser = await chromium.launch({ channel: "chrome" });
let frames = [];
try {
  const page = await browser.newPage({ viewport: { width, height: width }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(`http://localhost:${port}/demo?autoplay`);
  await page.waitForSelector("body[data-ready]");
  // Match the window to the stage's shape, so it fills the picture.
  const shape = await page.evaluate(() => {
    const stage = document.getElementById("stage");
    return { width: stage.offsetWidth, height: stage.offsetHeight };
  });
  height = Math.round((width * shape.height) / shape.width / 2) * 2;
  await page.setViewportSize({ width, height });

  // 2. Take screenshots until the walkthrough has played once.
  console.log("Recording…");
  const start = Date.now();
  let next = start;
  while (!(await page.evaluate(() => document.body.dataset.loops))) {
    const png = await page.screenshot();
    frames.push({ png, at: Date.now() - start });
    next += frameMs;
    const wait = next - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    if (Date.now() - start > 120000) throw new Error("The demo didn't finish within 2 minutes");
  }
  frames.push({ png: await page.screenshot(), at: Date.now() - start });
} finally {
  await browser.close();
  server.kill();
}

// 3. Encode. Each frame only stores the pixels that differ noticeably from
// what the GIF already shows (the rest are transparent, so the frame before
// shows through), with a palette made from those pixels. Comparing with what
// is shown, not the previous screenshot, also repaints pixels a past
// palette got slightly wrong, which would otherwise leave faint ghosts.
const TOLERANCE = 9; // summed RGB difference that counts as a change
console.log(`Encoding ${frames.length} frames…`);
const gif = GIFEncoder();
let shown = null; // RGBA of what the GIF shows so far
for (let i = 0; i < frames.length; i++) {
  const { data } = PNG.sync.read(frames[i].png);
  const delay = Math.max(20, Math.round(((frames[i + 1]?.at ?? frames[i].at + 2000) - frames[i].at) / 10) * 10);
  const changed = [];
  for (let p = 0; p < data.length; p += 4) {
    if (
      !shown ||
      Math.abs(data[p] - shown[p]) + Math.abs(data[p + 1] - shown[p + 1]) + Math.abs(data[p + 2] - shown[p + 2]) > TOLERANCE
    )
      changed.push(p);
  }
  if (!changed.length) {
    const opts = { palette: [[0, 0, 0]], delay, transparent: true, transparentIndex: 0, dispose: 1 };
    gif.writeFrame(new Uint8Array(width * height), width, height, opts);
    continue;
  }
  const pixels = new Uint8Array(changed.length * 4);
  changed.forEach((p, j) => pixels.set(data.subarray(p, p + 4), j * 4));
  const palette = quantize(pixels, 255);
  const mapped = applyPalette(pixels, palette);
  const index = new Uint8Array(width * height).fill(255);
  shown ??= new Uint8Array(data.length);
  changed.forEach((p, j) => {
    index[p / 4] = mapped[j];
    shown.set(palette[mapped[j]], p);
  });
  while (palette.length < 256) palette.push([0, 0, 0]);
  gif.writeFrame(index, width, height, { palette, delay, transparent: true, transparentIndex: 255, dispose: 1 });
}
gif.finish();

const out = resolve(root, opts.out);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, gif.bytes());
console.log(`Wrote ${opts.out}: ${(gif.bytes().length / 1e6).toFixed(1)} MB, ${(frames.at(-1).at / 1000).toFixed(0)} s`);

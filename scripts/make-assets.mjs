/**
 * Generate every visual and audio asset of Goban Studio from code.
 *
 *   node scripts/make-assets.mjs            # everything
 *   node scripts/make-assets.mjs brand      # one group: wood | sounds | brand
 *
 * Output (src/web/assets):
 *   wood.webp                                    the board's wood, 2048² (the stones are drawn by the app)
 *   sounds/*.wav                                 16-bit mono 44.1 kHz
 *   brand.svg                                    the mark
 * and assets/icon.svg, icon.png and icon.ico (the app icon).
 *
 * Every random choice comes from a fixed seed, so a re-run writes identical
 * files. Pixels, PNGs and WAVs are produced in plain Node; Chromium (via
 * Playwright, which must be installed) is used only to render the raster
 * app icon from its SVG (scripts/assets/brand.mjs) and to encode the wood.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { encodePNG, encodeWAV } from "./assets/lib.mjs";
import { woodPixels } from "./assets/wood.mjs";
import * as Snd from "./assets/sounds.mjs";
import { brandSVG, iconHTML, iconSVG } from "./assets/brand.mjs";


const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "src/web/assets");
const only = new Set(process.argv.slice(2));
const want = (g) => only.size === 0 || only.has(g);

function write(rel, buf) {
  const file = path.join(out, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  return file;
}

let browser = null;
async function page() {
  if (!browser) {
    const require = createRequire(import.meta.url);
    let pw;
    try {
      pw = require("playwright");
    } catch (_) {
      throw new Error("make-assets needs Playwright with Chromium (npm i -g playwright && npx playwright install chromium)");
    }
    browser = await pw.chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ["--disable-gpu", "--force-color-profile=srgb"] });
  }
  const p = await browser.newPage();
  const files = new Map();
  await p.route("http://assets.invalid/**", (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/") return route.fulfill({ status: 200, contentType: "text/html", body: p.__html || "<!doctype html><body></body>" });
    const f = files.get(u.pathname);
    if (!f) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, contentType: f.type, body: f.body });
  });
  p.serve = (pathname, body, type = "application/octet-stream") => files.set(pathname, { body, type });
  return p;
}

const report = [];
function note(rel, extra = "") {
  const size = fs.statSync(path.join(out, rel)).size;
  report.push([rel, size]);
  console.log(`  ${rel.padEnd(30)} ${(size / 1024).toFixed(1).padStart(8)} KB ${extra}`);
}

if (want("wood")) {
  console.log("wood");
  const n = 2048;
  const { data, mean } = woodPixels(n);
  const p = await page();
  p.serve("/wood.png", encodePNG(n, n, data), "image/png");
  await p.goto("http://assets.invalid/");
  const b64 = await p.evaluate(async () => {
    const img = new Image();
    img.src = "/wood.png";
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    c.getContext("2d").drawImage(img, 0, 0);
    return c.toDataURL("image/webp", 0.95).split(",")[1];
  });
  await p.close();
  write("wood.webp", Buffer.from(b64, "base64"));
  note("wood.webp", `mean #${mean.map((v) => v.toString(16).padStart(2, "0")).join("")} (theme.js base)`);
}

if (want("sounds")) {
  console.log("sounds");
  const emit = (name, samples, target, seed) => {
    const n = Snd.normalise(samples, target);
    write(`sounds/${name}.wav`, encodeWAV(n.samples, Snd.RATE, seed));
    note(`sounds/${name}.wav`, `${(n.samples.length / Snd.RATE).toFixed(2)} s  ${n.lufs.toFixed(1)} LU  peak ${n.peakDb.toFixed(1)} dBFS`);
  };
  Snd.PLACE_VARIANTS.forEach((v, i) => emit(`place-wood-${i}`, Snd.placeWood(500 + i, v), Snd.LOUDNESS.place, 1 + i));
  emit("capture-1", Snd.capture(701, 1), Snd.LOUDNESS.capture, 21);
  emit("capture-2", Snd.capture(702, 3), Snd.LOUDNESS.capture, 22);
  emit("capture-3", Snd.capture(703, 7), Snd.LOUDNESS.capture, 23);
  emit("pass", Snd.passSound(801), Snd.LOUDNESS.pass, 31);
  emit("correct", Snd.correct(), Snd.LOUDNESS.correct, 32);
  emit("wrong", Snd.wrong(), Snd.LOUDNESS.wrong, 33);
  emit("lose", Snd.lose(), Snd.LOUDNESS.lose, 34);
  emit("game-end", Snd.gameEnd(), Snd.LOUDNESS.end, 35);
}

/** The icon as a Windows .ico, for the program itself (build.zig): plain bitmaps at the sizes Windows asks for at 100–200 %, and 256 as a PNG. */
async function ico(p, png) {
  const images = await p.evaluate(async (b64) => {
    const img = new Image();
    img.src = "data:image/png;base64," + b64;
    await img.decode();
    return [16, 20, 24, 32, 40, 48, 64, 256].map((n) => {
      const c = Object.assign(document.createElement("canvas"), { width: n, height: n });
      const x = c.getContext("2d");
      x.imageSmoothingQuality = "high";
      x.drawImage(img, 0, 0, n, n);
      return { n, data: n === 256 ? c.toDataURL("image/png").split(",")[1] : Array.from(x.getImageData(0, 0, n, n).data) };
    });
  }, png);
  const blobs = images.map(({ n, data }) => {
    if (typeof data === "string") return Buffer.from(data, "base64");
    const mask = Math.ceil(n / 32) * 4 * n; // (all clear: the alpha channel says what shows)
    const b = Buffer.alloc(40 + n * n * 4 + mask);
    b.writeUInt32LE(40, 0);
    b.writeInt32LE(n, 4);
    b.writeInt32LE(n * 2, 8);
    b.writeUInt16LE(1, 12);
    b.writeUInt16LE(32, 14);
    for (let y = 0; y < n; y++)
      for (let i = 0; i < n; i++) {
        const from = (y * n + i) * 4;
        b.set([data[from + 2], data[from + 1], data[from], data[from + 3]], 40 + ((n - 1 - y) * n + i) * 4);
      }
    return b;
  });
  const head = Buffer.alloc(6 + 16 * blobs.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(blobs.length, 4);
  let at = head.length;
  blobs.forEach((b, i) => {
    const e = 6 + 16 * i;
    head[e] = head[e + 1] = images[i].n % 256;
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(b.length, e + 8);
    head.writeUInt32LE(at, e + 12);
    at += b.length;
  });
  return Buffer.concat([head, ...blobs]);
}

if (want("brand")) {
  console.log("brand");
  write("brand.svg", brandSVG());
  note("brand.svg");
  fs.writeFileSync(path.join(root, "assets/icon.svg"), iconSVG());
  const p = await page();
  p.__html = iconHTML();
  await p.goto("http://assets.invalid/");
  const b64 = await p.evaluate(() => window.done);
  fs.writeFileSync(path.join(root, "assets/icon.png"), Buffer.from(b64, "base64"));
  console.log(`  ../../assets/icon.png ${(fs.statSync(path.join(root, "assets/icon.png")).size / 1024).toFixed(1)} KB, icon.svg`);
  fs.writeFileSync(path.join(root, "assets/icon.ico"), await ico(p, b64));
  await p.close();
}

if (browser) await browser.close();

// Totals across the whole folder (not just what this run wrote).
let total = 0;
const hashes = crypto.createHash("sha256");
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f);
    else {
      total += fs.statSync(f).size;
      hashes.update(e.name).update(fs.readFileSync(f));
    }
  }
};
walk(out);
console.log(`total src/web/assets: ${(total / 1024 / 1024).toFixed(2)} MB  (sha256 ${hashes.digest("hex").slice(0, 16)})`);
if (total > 6 * 1024 * 1024) {
  console.error("asset budget exceeded (6 MB)");
  process.exitCode = 1;
}

import sharp from "sharp";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const input = path.join(root, "public", "portrait.jpg");
const output = path.join(root, "data", "portrait-grid.json");
const gridWidth = 120;
const gridHeight = 90;

const source = await readFile(input);
const oriented = await sharp(source).rotate().toBuffer();
const metadata = await sharp(oriented).metadata();
if (!metadata.width || !metadata.height) throw new Error("Could not read portrait dimensions.");

const targetAspect = 4 / 5;
let left = 0;
let top = 0;
let width = metadata.width;
let height = metadata.height;
if (width / height > targetAspect) {
  width = Math.round(height * targetAspect);
  left = Math.round((metadata.width - width) / 2);
} else {
  height = Math.round(width / targetAspect);
  // A top-biased crop keeps faces high in frame and removes more torso.
  top = Math.round((metadata.height - height) * 0.08);
}

const raw = await sharp(oriented)
  .extract({ left, top, width, height })
  .flatten({ background: { r: 0, g: 0, b: 0 } })
  .resize(gridWidth, gridHeight, { fit: "fill", kernel: "lanczos3" })
  .greyscale()
  .raw()
  .toBuffer();

const histogram = new Uint32Array(256);
for (const value of raw) histogram[value]++;

function percentile(percent) {
  const target = Math.floor(raw.length * percent);
  let count = 0;
  for (let value = 0; value < histogram.length; value++) {
    count += histogram[value];
    if (count > target) return value;
  }
  return 255;
}

const low = percentile(0.01);
const high = Math.max(low + 1, percentile(0.99));
const pixels = new Uint8Array(raw.length);
for (let y = 0; y < gridHeight; y++) {
  for (let x = 0; x < gridWidth; x++) {
    const index = y * gridWidth + x;
    const normalized = Math.max(0, Math.min(1, (raw[index] - low) / (high - low)));
    const gamma = Math.pow(normalized, 0.92) * 255;
    const horizontal = x > 0 && x < gridWidth - 1 ? Math.abs(raw[index + 1] - raw[index - 1]) : 0;
    const vertical = y > 0 && y < gridHeight - 1 ? Math.abs(raw[index + gridWidth] - raw[index - gridWidth]) : 0;
    const edgeBoost = ((horizontal + vertical) / 510) * 26;
    const enhanced = Math.max(0, Math.min(255, Math.round(gamma + edgeBoost)));
    pixels[index] = enhanced < 7 ? 0 : enhanced;
  }
}

const payload = {
  version: 1,
  width: gridWidth,
  height: gridHeight,
  pixels: Buffer.from(pixels).toString("base64"),
};
await writeFile(output, `${JSON.stringify(payload)}\n`, "utf8");

const binaryFallback = path.join(root, "public", "portrait-binary.svg");
const rows = [];
for (let y = 0; y < gridHeight; y++) {
  const glyphs = [];
  for (let x = 0; x < gridWidth; x++) {
    const index = y * gridWidth + x;
    const brightness = pixels[index];
    if (brightness < 10) continue;
    const noise = (((index * 9301 + 49297) % 233) / 232 - 0.5) * 12;
    const bit = brightness + noise >= 128 ? "1" : "0";
    const opacity = brightness > 170 ? 0.98 : brightness > 78 ? 0.58 : 0.22;
    glyphs.push(`<tspan x="${x * 6}" y="${y * 10 + 8.2}" fill-opacity="${opacity}">${bit}</tspan>`);
  }
  rows.push(`<text>${glyphs.join("")}</text>`);
}
const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 900" role="img" aria-label="Binary portrait"><rect width="720" height="900" fill="#000"/><g fill="#fff" font-family="monospace" font-size="10">${rows.join("")}</g></svg>`;
await writeFile(binaryFallback, fallbackSvg, "utf8");
console.log(`Baked ${gridWidth}×${gridHeight} portrait grid and binary fallback.`);

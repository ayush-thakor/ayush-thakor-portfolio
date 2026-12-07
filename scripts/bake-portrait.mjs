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

// Remove a light backdrop connected to the image edges, but keep bright facial
// details because only pixels reachable from the border are considered.
const photo = await sharp(oriented).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const photoWidth = photo.info.width;
const photoHeight = photo.info.height;
const photoPixels = photo.data;
const pixelCount = photoWidth * photoHeight;
const backdrop = new Uint8Array(pixelCount);
const queue = new Uint32Array(pixelCount);
let queueEnd = 0;

function isLightBackdrop(index) {
  const offset = index * 4;
  const red = photoPixels[offset];
  const green = photoPixels[offset + 1];
  const blue = photoPixels[offset + 2];
  return Math.min(red, green, blue) >= 190 && Math.max(red, green, blue) - Math.min(red, green, blue) <= 48;
}

function addBackdrop(index) {
  if (backdrop[index] || !isLightBackdrop(index)) return;
  backdrop[index] = 1;
  queue[queueEnd++] = index;
}

for (let x = 0; x < photoWidth; x++) {
  addBackdrop(x);
  addBackdrop((photoHeight - 1) * photoWidth + x);
}
for (let y = 0; y < photoHeight; y++) {
  addBackdrop(y * photoWidth);
  addBackdrop(y * photoWidth + photoWidth - 1);
}

for (let head = 0; head < queueEnd; head++) {
  const index = queue[head];
  const x = index % photoWidth;
  if (x > 0) addBackdrop(index - 1);
  if (x < photoWidth - 1) addBackdrop(index + 1);
  if (index >= photoWidth) addBackdrop(index - photoWidth);
  if (index + photoWidth < pixelCount) addBackdrop(index + photoWidth);
}

// Clear one antialiased edge pixel where it is still pale and neutral, so the
// downscaled portrait does not keep a white fringe around the hair and ears.
const removeBackdrop = backdrop.slice();
for (let index = 0; index < pixelCount; index++) {
  if (!backdrop[index]) continue;
  const x = index % photoWidth;
  const y = Math.floor(index / photoWidth);
  for (let offsetY = -1; offsetY <= 1; offsetY++) {
    const nextY = y + offsetY;
    if (nextY < 0 || nextY >= photoHeight) continue;
    for (let offsetX = -1; offsetX <= 1; offsetX++) {
      const nextX = x + offsetX;
      if (nextX < 0 || nextX >= photoWidth) continue;
      const neighbor = nextY * photoWidth + nextX;
      if (backdrop[neighbor]) continue;
      const pixel = neighbor * 4;
      const red = photoPixels[pixel];
      const green = photoPixels[pixel + 1];
      const blue = photoPixels[pixel + 2];
      const brightness = (red + green + blue) / 3;
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (brightness >= 165 && spread <= 65) removeBackdrop[neighbor] = 1;
    }
  }
}
for (let index = 0; index < pixelCount; index++) {
  if (removeBackdrop[index]) photoPixels[index * 4 + 3] = 0;
}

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

const raw = await sharp(photoPixels, {
  raw: { width: photoWidth, height: photoHeight, channels: 4 },
})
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

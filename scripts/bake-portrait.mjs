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

const rgba = await sharp(photoPixels, {
  raw: { width: photoWidth, height: photoHeight, channels: 4 },
})
  .extract({ left, top, width, height })
  .resize(gridWidth, gridHeight, { fit: "fill", kernel: "lanczos3" })
  .ensureAlpha()
  .raw()
  .toBuffer();
const raw = new Uint8Array(gridWidth * gridHeight);
const mask = new Uint8Array(gridWidth * gridHeight);
let foregroundCount = 0;
for (let index = 0; index < raw.length; index++) {
  const offset = index * 4;
  const alpha = rgba[offset + 3];
  mask[index] = alpha;
  if (alpha >= 128) foregroundCount++;
  raw[index] = alpha === 0
    ? 0
    : Math.round(rgba[offset] * 0.2126 + rgba[offset + 1] * 0.7152 + rgba[offset + 2] * 0.0722);
}

// Restore small facial details (brows, eyes, nose and lips) after the grid
// resize with a restrained unsharp mask.
const sharpened = new Uint8Array(raw.length);
for (let y = 0; y < gridHeight; y++) {
  for (let x = 0; x < gridWidth; x++) {
    const index = y * gridWidth + x;
    const center = raw[index];
    const left = raw[y * gridWidth + Math.max(0, x - 1)];
    const right = raw[y * gridWidth + Math.min(gridWidth - 1, x + 1)];
    const up = raw[Math.max(0, y - 1) * gridWidth + x];
    const down = raw[Math.min(gridHeight - 1, y + 1) * gridWidth + x];
    const topLeft = raw[Math.max(0, y - 1) * gridWidth + Math.max(0, x - 1)];
    const topRight = raw[Math.max(0, y - 1) * gridWidth + Math.min(gridWidth - 1, x + 1)];
    const bottomLeft = raw[Math.min(gridHeight - 1, y + 1) * gridWidth + Math.max(0, x - 1)];
    const bottomRight = raw[Math.min(gridHeight - 1, y + 1) * gridWidth + Math.min(gridWidth - 1, x + 1)];
    const blur = (topLeft + 2 * up + topRight + 2 * left + 4 * center + 2 * right + bottomLeft + 2 * down + bottomRight) / 16;
    sharpened[index] = Math.max(0, Math.min(255, Math.round(center + (center - blur) * 1.2)));
  }
}

const histogram = new Uint32Array(256);
for (let index = 0; index < sharpened.length; index++) {
  if (mask[index] >= 128) histogram[sharpened[index]]++;
}

function percentile(percent) {
  const target = Math.floor(foregroundCount * percent);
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
    const normalized = Math.max(0, Math.min(1, (sharpened[index] - low) / (high - low)));
    const gamma = Math.pow(normalized, 0.88) * 255;
    const horizontal = x > 0 && x < gridWidth - 1 ? Math.abs(sharpened[index + 1] - sharpened[index - 1]) : 0;
    const vertical = y > 0 && y < gridHeight - 1 ? Math.abs(sharpened[index + gridWidth] - sharpened[index - gridWidth]) : 0;
    const edgeBoost = ((horizontal + vertical) / 510) * 42;
    const enhanced = Math.max(0, Math.min(255, Math.round(gamma + edgeBoost)));
    pixels[index] = mask[index] === 0 || enhanced < 7 ? 0 : enhanced;
  }
}

const payload = {
  version: 1,
  width: gridWidth,
  height: gridHeight,
  pixels: Buffer.from(pixels).toString("base64"),
  mask: Buffer.from(mask).toString("base64"),
};
await writeFile(output, `${JSON.stringify(payload)}\n`, "utf8");

const darkFallback = path.join(root, "public", "portrait-binary.svg");
const lightFallback = path.join(root, "public", "portrait-binary-light.svg");
const darkRows = [];
const lightRows = [];
for (let y = 0; y < gridHeight; y++) {
  const darkGlyphs = [];
  const lightGlyphs = [];
  for (let x = 0; x < gridWidth; x++) {
    const index = y * gridWidth + x;
    const coverage = mask[index] / 255;
    if (coverage < 0.02) continue;
    const brightness = pixels[index];
    const noise = (((index * 9301 + 49297) % 233) / 232 - 0.5) * 12;
    const bit = brightness + noise >= 128 ? "1" : "0";
    const tone = brightness > 170 ? 0.98 : brightness > 78 ? 0.58 : brightness > 10 ? 0.22 : 0.02;
    const darkOpacity = tone * coverage;
    const lightOpacity = (1 - tone) * coverage;
    const coordinates = `x="${x * 6}" y="${y * 10 + 8.2}"`;
    if (brightness >= 10 && darkOpacity >= 0.05) {
      darkGlyphs.push(`<tspan ${coordinates} fill-opacity="${darkOpacity}">${bit}</tspan>`);
    }
    if (lightOpacity >= 0.05) {
      lightGlyphs.push(`<tspan ${coordinates} fill-opacity="${lightOpacity}">${bit}</tspan>`);
    }
  }
  darkRows.push(`<text>${darkGlyphs.join("")}</text>`);
  lightRows.push(`<text>${lightGlyphs.join("")}</text>`);
}
const darkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 900" role="img" aria-label="Binary portrait"><rect width="720" height="900" fill="#000"/><g fill="#fff" font-family="monospace" font-size="10" font-weight="600">${darkRows.join("")}</g></svg>`;
const lightSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 900" role="img" aria-label="Binary portrait"><rect width="720" height="900" fill="#fff"/><g fill="#000" font-family="monospace" font-size="10" font-weight="600">${lightRows.join("")}</g></svg>`;
await Promise.all([
  writeFile(darkFallback, darkSvg, "utf8"),
  writeFile(lightFallback, lightSvg, "utf8"),
]);
console.log(`Baked ${gridWidth}×${gridHeight} portrait grids and theme-specific binary fallbacks.`);

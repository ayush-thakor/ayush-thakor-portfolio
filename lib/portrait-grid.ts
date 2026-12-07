export type PortraitMode = "tone" | "threshold" | "dither";

export interface EncodedPortraitGrid {
  version: 1;
  width: number;
  height: number;
  pixels: string;
  mask: string;
}

export interface PortraitGrid {
  width: number;
  height: number;
  pixels: Uint8Array;
  mask?: Uint8Array;
}

export interface PortraitSettings {
  density: number;
  contrast: number;
  invert: boolean;
  mode: PortraitMode;
}

export interface PortraitWorkerRequest {
  requestId: number;
  file: Blob;
  columns: number;
  rows: number;
}

export interface PortraitWorkerResponse {
  requestId: number;
  width?: number;
  height?: number;
  pixels?: Uint8Array;
  error?: string;
}

export function decodePortraitGrid(encoded: EncodedPortraitGrid): PortraitGrid {
  const binary = atob(encoded.pixels);
  const pixels = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) pixels[i] = binary.charCodeAt(i);
  const maskBinary = atob(encoded.mask);
  const mask = new Uint8Array(maskBinary.length);
  for (let i = 0; i < maskBinary.length; i++) mask[i] = maskBinary.charCodeAt(i);
  return { width: encoded.width, height: encoded.height, pixels, mask };
}

export function resizePortraitGrid(grid: PortraitGrid, width: number, height: number): PortraitGrid {
  if (grid.width === width && grid.height === height) return grid;
  const pixels = new Uint8Array(width * height);
  const mask = grid.mask ? new Uint8Array(width * height) : undefined;
  for (let y = 0; y < height; y++) {
    const sourceY = Math.min(grid.height - 1, Math.floor((y * grid.height) / height));
    for (let x = 0; x < width; x++) {
      const sourceX = Math.min(grid.width - 1, Math.floor((x * grid.width) / width));
      const destinationIndex = y * width + x;
      const sourceIndex = sourceY * grid.width + sourceX;
      pixels[destinationIndex] = grid.pixels[sourceIndex];
      if (mask && grid.mask) mask[destinationIndex] = grid.mask[sourceIndex];
    }
  }
  return { width, height, pixels, mask };
}

const bayer4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

export function displayIntensity(
  value: number,
  x: number,
  y: number,
  settings: PortraitSettings,
  cell: number,
): number {
  let adjusted = Math.max(0, Math.min(255, (value - 128) * settings.contrast + 128));
  const noise = (((cell * 1103515245 + 12345) >>> 16) % 13) - 6;
  adjusted = Math.max(0, Math.min(255, adjusted + noise));

  if (settings.mode === "threshold") adjusted = adjusted >= 128 ? 255 : 0;
  if (settings.mode === "dither") {
    const threshold = (bayer4[(y & 3) * 4 + (x & 3)] + 0.5) * 16;
    adjusted = adjusted >= threshold ? 255 : 0;
  }

  if (settings.invert && value >= 12) adjusted = 255 - adjusted;
  return adjusted;
}

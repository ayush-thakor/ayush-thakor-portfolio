import type { PortraitWorkerRequest, PortraitWorkerResponse } from "@/lib/portrait-grid";

type WorkerScope = {
  onmessage: ((event: MessageEvent<PortraitWorkerRequest>) => void) | null;
  postMessage(message: PortraitWorkerResponse, transfer: Transferable[]): void;
};

const worker = self as unknown as WorkerScope;

function percentile(histogram: Uint32Array, total: number, fraction: number): number {
  const target = Math.floor(total * fraction);
  let count = 0;
  for (let value = 0; value < histogram.length; value++) {
    count += histogram[value];
    if (count > target) return value;
  }
  return 255;
}

worker.onmessage = async (event) => {
  const { requestId, file, columns, rows } = event.data;
  let bitmap: ImageBitmap | undefined;
  try {
    if (typeof OffscreenCanvas === "undefined") {
      throw new Error("This browser cannot process photos locally. Try a recent browser.");
    }
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const targetAspect = 4 / 5;
    let sx = 0;
    let sy = 0;
    let sw = bitmap.width;
    let sh = bitmap.height;
    if (sw / sh > targetAspect) {
      sw = sh * targetAspect;
      sx = (bitmap.width - sw) / 2;
    } else {
      sh = sw / targetAspect;
      sy = Math.round((bitmap.height - sh) * 0.02);
    }

    const surface = new OffscreenCanvas(columns, rows);
    const context = surface.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("This browser cannot process photos locally. Try a recent browser.");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.fillStyle = "#000";
    context.fillRect(0, 0, columns, rows);
    context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, columns, rows);
    const rgba = context.getImageData(0, 0, columns, rows).data;
    const gray = new Uint8Array(columns * rows);
    const histogram = new Uint32Array(256);
    for (let i = 0, pixel = 0; i < rgba.length; i += 4, pixel++) {
      const alpha = rgba[i + 3] / 255;
      const luminance = Math.round((rgba[i] * 0.2126 + rgba[i + 1] * 0.7152 + rgba[i + 2] * 0.0722) * alpha);
      gray[pixel] = luminance;
      histogram[luminance]++;
    }

    const low = percentile(histogram, gray.length, 0.01);
    const high = Math.max(low + 1, percentile(histogram, gray.length, 0.99));
    const pixels = new Uint8Array(gray.length);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const index = y * columns + x;
        const normalized = Math.max(0, Math.min(1, (gray[index] - low) / (high - low)));
        const gamma = Math.pow(normalized, 0.92) * 255;
        const horizontal = x > 0 && x < columns - 1 ? Math.abs(gray[index + 1] - gray[index - 1]) : 0;
        const vertical = y > 0 && y < rows - 1 ? Math.abs(gray[index + columns] - gray[index - columns]) : 0;
        const edgeBoost = ((horizontal + vertical) / 510) * 26;
        const enhanced = Math.max(0, Math.min(255, Math.round(gamma + edgeBoost)));
        pixels[index] = enhanced < 7 ? 0 : enhanced;
      }
    }

    const response: PortraitWorkerResponse = { requestId, width: columns, height: rows, pixels };
    worker.postMessage(response, [pixels.buffer]);
    surface.width = 0;
    surface.height = 0;
  } catch (error) {
    const response: PortraitWorkerResponse = {
      requestId,
      error: error instanceof Error ? error.message : "That photo could not be decoded. Try a JPG, PNG, WebP, or AVIF.",
    };
    worker.postMessage(response, []);
  } finally {
    bitmap?.close();
  }
};

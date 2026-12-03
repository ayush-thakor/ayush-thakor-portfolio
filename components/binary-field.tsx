"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  decodePortraitGrid,
  displayIntensity,
  resizePortraitGrid,
  type EncodedPortraitGrid,
  type PortraitGrid,
  type PortraitSettings,
  type PortraitWorkerRequest,
  type PortraitWorkerResponse,
} from "@/lib/portrait-grid";

type BinaryFieldProps = {
  calm: boolean;
  flood: number;
  recruiter: boolean;
  compileSignal: number;
  onReady: (ready: boolean) => void;
};

type FieldPoint = {
  x: number;
  y: number;
  density: number;
  tier: number;
  bit: number;
  phase: number;
};

type PortraitLayer = {
  width: number;
  height: number;
  count: number;
  brightness: Uint8Array;
  bits: Uint8Array;
  lensActive: Uint8Array;
  lastIdleSecond: Int32Array;
  startX: Float32Array;
  startY: Float32Array;
  targetX: Float32Array;
  targetY: Float32Array;
  delay: Float32Array;
  curve: Float32Array;
  fade: Float32Array;
};

type GlyphAtlas = {
  canvas: HTMLCanvasElement;
  cell: number;
  sourceInset: number;
  sourceSize: number;
};

type RipplingPoint = { x: number; y: number; time: number };
type ReplayVariant = "converge" | "scan";

const acceptedMime = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
const defaultSettings: PortraitSettings = {
  density: 100,
  contrast: 1,
  invert: false,
  mode: "tone",
};

function seeded(index: number, salt: number): number {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function makeGlyphAtlas(): GlyphAtlas {
  const cell = 32;
  const sourceInset = 4;
  const sourceSize = cell - sourceInset * 2;
  const canvas = document.createElement("canvas");
  canvas.width = cell * 12;
  canvas.height = cell;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas text is not available in this browser.");

  const colors = ["#fff", "#a1a1a1", "#777", "#000", "#555", "#888"];
  const family = getComputedStyle(document.body).fontFamily;
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (let theme = 0; theme < 2; theme++) {
    for (let tier = 0; tier < 3; tier++) {
      for (let bit = 0; bit < 2; bit++) {
        const slot = theme * 6 + tier * 2 + bit;
        const x = slot * cell + cell / 2;
        context.save();
        context.font = `${tier === 0 ? 700 : 500} 20px ${family}`;
        context.fillStyle = colors[theme * 3 + tier];
        context.shadowBlur = tier === 2 ? 6 : 0;
        context.shadowColor = colors[theme * 3 + tier];
        context.fillText(String(bit), x, cell / 2 + 1);
        context.restore();
      }
    }
  }
  return { canvas, cell, sourceInset, sourceSize };
}

function makePortraitLayer(grid: PortraitGrid, width: number, height: number): PortraitLayer {
  const mobile = matchMedia("(max-width: 700px), (pointer: coarse)").matches;
  const columns = mobile ? 64 : 120;
  const rows = Math.round(columns * 0.75);
  const sampled = resizePortraitGrid(grid, columns, rows);
  const targetWidth = width * (mobile ? 0.96 : 0.44);
  const targetHeight = height * (mobile ? 0.94 : 0.82);
  const fontSize = Math.max(4, Math.min(targetWidth / (columns * 0.62), targetHeight / rows));
  const cellWidth = fontSize * 0.62;
  const totalWidth = cellWidth * columns;
  const totalHeight = fontSize * rows;
  const left = mobile
    ? (width - totalWidth) / 2
    : width * 0.53 + (width * 0.45 - totalWidth) / 2;
  const top = (height - totalHeight) / 2;
  const count = columns * rows;

  const layer: PortraitLayer = {
    width: columns,
    height: rows,
    count,
    brightness: sampled.pixels,
    bits: new Uint8Array(count),
    lensActive: new Uint8Array(count),
    lastIdleSecond: new Int32Array(count),
    startX: new Float32Array(count),
    startY: new Float32Array(count),
    targetX: new Float32Array(count),
    targetY: new Float32Array(count),
    delay: new Float32Array(count),
    curve: new Float32Array(count),
    fade: new Float32Array(count),
  };
  layer.lastIdleSecond.fill(-1);

  for (let i = 0; i < count; i++) {
    const col = i % columns;
    const row = Math.floor(i / columns);
    const u = ((col + 0.5) / columns) * 2 - 1;
    const v = ((row + 0.5) / rows) * 2 - 1;
    const radius = Math.sqrt(u * u + v * v);
    const feather = Math.max(0, Math.min(1, (1 - radius) / 0.28));
    const fade = radius <= 0.72 ? 1 : feather * feather * (3 - 2 * feather);
    const x = left + (col + 0.5) * cellWidth;
    const y = top + (row + 0.5) * fontSize;
    const seed = seeded(i, 1);
    const noise = (seeded(i, 2) - 0.5) * 12;
    layer.bits[i] = sampled.pixels[i] + noise >= 128 ? 1 : 0;
    layer.startX[i] = width * (0.86 + seed * 0.3);
    layer.startY[i] = seeded(i, 3) * height;
    layer.targetX[i] = x;
    layer.targetY[i] = y;
    layer.delay[i] = seeded(i, 4);
    layer.curve[i] = (seeded(i, 5) - 0.5) * Math.min(88, height * 0.24);
    layer.fade[i] = fade;
  }
  return layer;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export default function BinaryField({
  calm,
  flood,
  recruiter,
  compileSignal,
  onReady,
}: BinaryFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const mouse = useRef({ x: -1000, y: -1000 });
  const ripples = useRef<RipplingPoint[]>([]);
  const workerRef = useRef<Worker | null>(null);
  const pendingRequestRef = useRef(0);
  const requestCounterRef = useRef(0);
  const currentGridRef = useRef<PortraitGrid | null>(null);
  const defaultGridRef = useRef<PortraitGrid | null>(null);
  const layerRef = useRef<PortraitLayer | null>(null);
  const installGridRef = useRef<((grid: PortraitGrid, animate?: boolean) => void) | null>(null);
  const drawNowRef = useRef<(() => void) | null>(null);
  const buildPaperRef = useRef<(() => void) | null>(null);
  const processFileRef = useRef<((file: File) => void) | null>(null);
  const workerMessageRef = useRef<((event: MessageEvent<PortraitWorkerResponse>) => void) | null>(null);
  const workerErrorRef = useRef<((event: ErrorEvent) => void) | null>(null);
  const settingsRef = useRef<PortraitSettings>(defaultSettings);
  const modeRef = useRef({ calm, recruiter });
  const lastCompileSignalRef = useRef(0);
  const variantRef = useRef<ReplayVariant>("converge");
  const lastReplayRef = useRef<ReplayVariant>("converge");
  const animationStartRef = useRef(0);
  const [settings, setSettings] = useState<PortraitSettings>(defaultSettings);
  const [status, setStatus] = useState("Loading binary portrait…");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  const processFile = useCallback((file: File) => {
    const name = file.name.toLowerCase();
    if (name.endsWith(".heic") || name.endsWith(".heif") || file.type === "image/heic" || file.type === "image/heif") {
      setError("HEIC photos are not supported yet. Please convert the photo to JPG and try again.");
      return;
    }
    const allowedByExtension = /\.(jpe?g|png|webp|avif)$/i.test(name);
    if (!acceptedMime.has(file.type) && !(file.type === "" && allowedByExtension)) {
      setError("Choose a JPG, PNG, WebP, or AVIF photo.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError("That photo is over 15 MB. Choose a smaller image.");
      return;
    }
    if (!file.size) {
      setError("That photo is empty. Choose another image.");
      return;
    }

    setError("");
    setStatus("Compiling your photo on this device…");
    const worker = workerRef.current ?? new Worker(new URL("./portrait.worker.ts", import.meta.url), { type: "module" });
    workerRef.current = worker;
    if (!worker.onmessage) {
      worker.onmessage = (event: MessageEvent<PortraitWorkerResponse>) => workerMessageRef.current?.(event);
      worker.onerror = (event: ErrorEvent) => workerErrorRef.current?.(event);
    }
    const columns = matchMedia("(max-width: 700px), (pointer: coarse)").matches ? 64 : 120;
    const requestId = ++requestCounterRef.current;
    pendingRequestRef.current = requestId;
    const message: PortraitWorkerRequest = {
      requestId,
      file,
      columns,
      rows: Math.round(columns * 0.75),
    };
    worker.postMessage(message);
  }, []);

  useEffect(() => {
    settingsRef.current = settings;
    modeRef.current = { calm, recruiter };
    processFileRef.current = processFile;
  }, [calm, processFile, recruiter, settings]);

  const replay = useCallback(() => {
    if (!currentGridRef.current) return;
    variantRef.current = lastReplayRef.current === "converge" ? "scan" : "converge";
    lastReplayRef.current = variantRef.current;
    animationStartRef.current = performance.now();
    drawNowRef.current?.();
  }, []);

  const downloadPng = useCallback(() => {
    const layer = layerRef.current;
    const atlas = canvasRef.current?.dataset.atlasReady === "true";
    const canvas = canvasRef.current;
    if (!layer || !atlas || !canvas) return;
    const glyphAtlas = (canvas as HTMLCanvasElement & { __glyphAtlas?: GlyphAtlas }).__glyphAtlas;
    if (!glyphAtlas) return;

    const fontSize = 24;
    const cellWidth = fontSize * 0.62;
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = Math.ceil(layer.width * cellWidth);
    exportCanvas.height = layer.height * fontSize;
    const context = exportCanvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#000";
    context.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    const currentSettings = settingsRef.current;
    for (let i = 0; i < layer.count; i++) {
      if (layer.brightness[i] < 12) continue;
      const col = i % layer.width;
      const row = Math.floor(i / layer.width);
      const intensity = displayIntensity(layer.brightness[i], col, row, { ...currentSettings, invert: false }, i);
      if (intensity < 20 || seeded(i, 6) > currentSettings.density / 100) continue;
      const tier = intensity > 170 ? 0 : intensity > 78 ? 1 : 2;
      const bit = intensity + (seeded(i, 7) - 0.5) * 12 >= 128 ? 1 : 0;
      const sourceX = tier * 2 + bit;
      const x = (col + 0.5) * cellWidth;
      const y = (row + 0.5) * fontSize;
      const opacity = (0.18 + (intensity / 255) * 0.82) * layer.fade[i];
      context.globalAlpha = opacity;
      context.drawImage(
        glyphAtlas.canvas,
        sourceX * glyphAtlas.cell + glyphAtlas.sourceInset,
        glyphAtlas.sourceInset,
        glyphAtlas.sourceSize,
        glyphAtlas.sourceSize,
        x - cellWidth / 2,
        y - fontSize / 2,
        cellWidth,
        fontSize,
      );
    }
    context.globalAlpha = 1;
    exportCanvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "ayush-binary-portrait.png";
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    let width = 0;
    let height = 0;
    let frame = 0;
    let raf = 0;
    let tabVisible = !document.hidden;
    let inViewport = true;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarse = matchMedia("(pointer: coarse)").matches;
    const cell = coarse ? 43 : 58;
    let slowFrames = 0;
    let autoReduced = false;
    const points: FieldPoint[] = [];
    const paper = document.createElement("canvas");
    let paperContext = paper.getContext("2d");
    let atlas: GlyphAtlas | null = null;

    const buildPaper = () => {
      paper.width = Math.max(1, Math.ceil(width * Math.min(devicePixelRatio || 1, 2)));
      paper.height = Math.max(1, Math.ceil(height * Math.min(devicePixelRatio || 1, 2)));
      paperContext = paper.getContext("2d");
      if (!paperContext || !settingsRef.current.invert) return;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      paperContext.setTransform(dpr, 0, 0, dpr, 0, 0);
      const mobile = matchMedia("(max-width: 700px), (pointer: coarse)").matches;
      const cx = mobile ? width / 2 : width * 0.755;
      const cy = height / 2;
      const rx = mobile ? width * 0.48 : width * 0.255;
      const ry = mobile ? height * 0.55 : height * 0.53;
      paperContext.save();
      paperContext.translate(cx, cy);
      paperContext.scale(rx, ry);
      const gradient = paperContext.createRadialGradient(0, 0, 0, 0, 0, 1);
      gradient.addColorStop(0, "rgba(255,255,255,1)");
      gradient.addColorStop(0.62, "rgba(255,255,255,0.96)");
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      paperContext.fillStyle = gradient;
      paperContext.fillRect(-1, -1, 2, 2);
      paperContext.restore();
    };
    buildPaperRef.current = buildPaper;

    const rebuildPortrait = (grid: PortraitGrid, animate = true) => {
      currentGridRef.current = grid;
      if (width > 0 && height > 0) layerRef.current = makePortraitLayer(grid, width, height);
      if (animate) animationStartRef.current = performance.now();
      else animationStartRef.current = -3500;
      drawNowRef.current?.();
    };
    installGridRef.current = rebuildPortrait;

    const drawGlyph = (
      bit: number,
      tier: number,
      x: number,
      y: number,
      fontSize: number,
      alpha: number,
      invert: boolean,
    ) => {
      if (!atlas || alpha <= 0) return;
      const slot = (invert ? 6 : 0) + tier * 2 + bit;
      const cellWidth = fontSize * 0.62;
      context.globalAlpha = alpha;
      context.drawImage(
        atlas.canvas,
        slot * atlas.cell + atlas.sourceInset,
        atlas.sourceInset,
        atlas.sourceSize,
        atlas.sourceSize,
        x - cellWidth / 2,
        y - fontSize / 2,
        cellWidth,
        fontSize,
      );
    };

    const drawFrame = () => {
      if (!width || !height || !atlas) return;
      const startedAt = performance.now();
      const now = startedAt;
      context.clearRect(0, 0, width, height);
      frame++;
      if (settingsRef.current.invert && paperContext) context.drawImage(paper, 0, 0, width, height);

      for (const point of points) {
        const parallax = point.tier === 0 ? 0.008 : point.tier === 1 ? 0.018 : 0.03;
        const drift = modeRef.current.calm || reduced ? 0 : Math.sin(frame * 0.004 + point.phase) * 5;
        const x = point.x + mouse.current.x * parallax;
        const y = point.y + mouse.current.y * parallax + drift;
        const lens = !modeRef.current.calm && !coarse && Math.hypot(x - mouse.current.x, y - mouse.current.y) < 150;
        if (
          !modeRef.current.calm &&
          !reduced &&
          frame % (point.tier === 0 ? 62 : point.tier === 1 ? 46 : 32) === 0 &&
          Math.random() < 0.22
        )
          point.bit = 1 - point.bit;
        for (let rippleIndex = 0; rippleIndex < ripples.current.length; rippleIndex++) {
          const ripple = ripples.current[rippleIndex];
          if (Math.abs(Math.hypot(x - ripple.x, y - ripple.y) - (now - ripple.time) * 0.23) < 8) {
            point.bit = 1 - point.bit;
          }
        }
        const alpha = lens ? 0.96 : point.tier === 0 ? 0.9 : point.tier === 1 ? 0.34 : 0.15;
        const size = [20, 14, 11][point.tier] * (lens ? 1.35 : 1);
        drawGlyph(point.bit, point.tier, x, y, size, alpha, settingsRef.current.invert);
        if (point.tier === 0 && point.density > 0.78) {
          drawGlyph(point.bit, point.tier, x + 3, y - 2, size, 0.18, settingsRef.current.invert);
        }
      }

      const layer = layerRef.current;
      if (layer) {
        const settingsNow = settingsRef.current;
        const staticView = reduced || modeRef.current.calm || modeRef.current.recruiter;
        const elapsed = Math.max(0, now - animationStartRef.current);
        const pulseOffset = (elapsed - 3200) / 300;
        const pulse = staticView ? 1 : 1 + 0.14 * Math.exp(-pulseOffset * pulseOffset);
        const scanY = Math.min(height, (elapsed / 3000) * height);
        const second = Math.floor(now / 1000);

        for (let i = 0; i < layer.count; i++) {
          if (autoReduced && i % 4 === 0) continue;
          const raw = layer.brightness[i];
          if (raw < 12) continue;
          const col = i % layer.width;
          const row = Math.floor(i / layer.width);
          const densityGate = seeded(i, 6);
          if (densityGate > settingsNow.density / 100) continue;
          const intensity = displayIntensity(raw, col, row, settingsNow, i);
          if (intensity < 16 || layer.fade[i] < 0.015) continue;
          const finalBit = intensity + (seeded(i, 7) - 0.5) * 12 >= 128 ? 1 : 0;

          let x = layer.targetX[i];
          let y = layer.targetY[i];
          let travel = 1;
          let scanActive = false;
          if (!staticView && variantRef.current === "scan") {
            const scanned = y <= scanY;
            scanActive = Math.abs(y - scanY) < Math.max(5, height * 0.012);
            if (!scanned && !scanActive) {
              x = layer.startX[i];
              y = layer.startY[i];
              travel = 0.16;
            } else if (scanActive) {
              travel = 1.35;
            } else {
              layer.bits[i] = finalBit;
            }
          } else if (!staticView && elapsed < 2600) {
            const delay = layer.delay[i] * 0.18;
            const progress = clamp(elapsed / 2600 - delay, 0, 1);
            const eased = progress * progress * (3 - 2 * progress);
            const arc = Math.sin(progress * Math.PI);
            x = layer.startX[i] + (layer.targetX[i] - layer.startX[i]) * eased;
            y = layer.startY[i] + (layer.targetY[i] - layer.startY[i]) * eased + arc * layer.curve[i] * 0.18;
            travel = 0.22 + eased * 0.78;
          }

          const lens = !coarse && Math.hypot(x - mouse.current.x, y - mouse.current.y) < 135;
          if (lens && !layer.lensActive[i]) layer.bits[i] = 1 - layer.bits[i];
          layer.lensActive[i] = lens ? 1 : 0;

          let bit = layer.bits[i];
          const locking = !staticView && variantRef.current === "converge" && elapsed >= 2600;
          if (!staticView && (locking || scanActive)) {
            const settled = locking && elapsed > 3100 + layer.delay[i] * 380;
            bit = settled ? finalBit : (Math.floor(now / (scanActive ? 34 : 42) + layer.delay[i] * 9) & 1);
            if (settled) layer.bits[i] = finalBit;
          } else if (!staticView && elapsed >= 3500 && layer.lastIdleSecond[i] !== second) {
            layer.lastIdleSecond[i] = second;
            if (Math.random() < 0.02) layer.bits[i] = 1 - layer.bits[i];
            bit = layer.bits[i];
          }

          const brightness = intensity / 255;
          const tier = intensity > 170 ? 0 : intensity > 78 ? 1 : 2;
          const size = (6 + brightness * 7) * (lens ? 1.48 : 1) * (scanActive ? 1.12 : 1);
          const lockRamp = locking ? clamp((elapsed - 2600) / 800, 0, 1) : 1;
          const alpha = clamp((0.16 + brightness * 0.84) * layer.fade[i] * travel * pulse * lockRamp, 0, 1);
          drawGlyph(bit, tier, x, y, size, alpha, settingsNow.invert);
        }
      }

      context.globalAlpha = 1;
      context.shadowBlur = 0;
      for (let i = ripples.current.length - 1; i >= 0; i--) {
        if (now - ripples.current[i].time > 950) ripples.current.splice(i, 1);
      }

      const frameCost = performance.now() - startedAt;
      if (frameCost > 20) slowFrames++;
      else slowFrames = Math.max(0, slowFrames - 1);
      if (slowFrames >= 3 && !autoReduced) {
        autoReduced = true;
        slowFrames = 0;
      }
      if (tabVisible && inViewport && !modeRef.current.calm && !modeRef.current.recruiter && !reduced) {
        raf = requestAnimationFrame(drawFrame);
      }
    };
    drawNowRef.current = () => {
      cancelAnimationFrame(raf);
      drawFrame();
    };

    const resize = () => {
      const box = canvas.getBoundingClientRect();
      const dpr = Math.min(devicePixelRatio || 1, 2);
      width = box.width;
      height = box.height;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      points.length = 0;
      const cols = Math.ceil(width / cell);
      const rows = Math.ceil(height / cell);
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const density = coarse
            ? Math.pow(1 - row / Math.max(rows - 1, 1), 1.2)
            : Math.pow(col / Math.max(cols - 1, 1), 1.55);
          if (Math.random() > density * 0.88 + 0.045) continue;
          points.push({
            x: col * cell + (Math.random() - 0.5) * cell * 0.44,
            y: row * cell + (Math.random() - 0.5) * cell * 0.44,
            density,
            tier: Math.random() < 0.19 ? 2 : Math.random() < 0.48 ? 1 : 0,
            bit: Math.random() < 0.5 ? 0 : 1,
            phase: Math.random() * 180,
          });
        }
      }
      buildPaper();
      if (currentGridRef.current) layerRef.current = makePortraitLayer(currentGridRef.current, width, height);
      drawNowRef.current?.();
    };

    const onMove = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      mouse.current.x = event.clientX - box.left;
      mouse.current.y = event.clientY - box.top;
    };
    const onClick = (event: MouseEvent) => {
      const box = canvas.getBoundingClientRect();
      ripples.current.push({ x: event.clientX - box.left, y: event.clientY - box.top, time: performance.now() });
      if (modeRef.current.calm || reduced) drawNowRef.current?.();
    };
    const onLeave = () => {
      mouse.current.x = -1000;
      mouse.current.y = -1000;
    };
    const onVisibility = () => {
      tabVisible = !document.hidden;
      cancelAnimationFrame(raf);
      if (tabVisible && inViewport) drawNowRef.current?.();
    };
    const observer = new IntersectionObserver(([entry]) => {
      inViewport = entry.isIntersecting;
      cancelAnimationFrame(raf);
      if (inViewport) {
        if (currentGridRef.current) {
          layerRef.current = makePortraitLayer(currentGridRef.current, width, height);
          if (!modeRef.current.calm && !modeRef.current.recruiter && !reduced) {
            animationStartRef.current = performance.now();
          }
        }
        drawNowRef.current?.();
      } else if (layerRef.current) {
        layerRef.current = null;
        drawNowRef.current?.();
      }
    });
    observer.observe(canvas);
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    canvas.addEventListener("pointermove", onMove, { passive: true });
    canvas.addEventListener("pointerleave", onLeave, { passive: true });
    canvas.addEventListener("click", onClick);
    document.addEventListener("visibilitychange", onVisibility);
    const hero = canvas.closest<HTMLElement>(".hero");
    const onDragOver = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) {
        event.preventDefault();
        setDragging(true);
      }
    };
    const onDragLeave = (event: DragEvent) => {
      if (event.target === hero) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault();
      setDragging(false);
      processFileRef.current?.(event.dataTransfer.files[0]);
    };
    hero?.addEventListener("dragover", onDragOver);
    hero?.addEventListener("dragleave", onDragLeave);
    hero?.addEventListener("drop", onDrop);
    const onPaste = (event: ClipboardEvent) => {
      const imageItem = Array.from(event.clipboardData?.items ?? []).find((item) => item.type.startsWith("image/"));
      const file = imageItem?.getAsFile();
      if (file) {
        event.preventDefault();
        processFileRef.current?.(file);
      }
    };
    window.addEventListener("paste", onPaste);

    const onWorkerMessage = (event: MessageEvent<PortraitWorkerResponse>) => {
      const result = event.data;
      if (result.requestId !== pendingRequestRef.current) return;
      if (result.error || !result.pixels || !result.width || !result.height) {
        setError(result.error || "That photo could not be compiled. Try another image.");
        setStatus("");
        return;
      }
      const grid = { width: result.width, height: result.height, pixels: result.pixels };
      installGridRef.current?.(grid);
      onReady(true);
      setError("");
      setStatus("Portrait ready");
    };
    workerMessageRef.current = onWorkerMessage;
    workerErrorRef.current = (event) => {
      setError(event.message || "Photo processing stopped. Try another image.");
      setStatus("");
    };

    let mounted = true;
    const initialize = async () => {
      try {
        await document.fonts.ready;
        if (!mounted) return;
        atlas = makeGlyphAtlas();
        (canvas as HTMLCanvasElement & { __glyphAtlas?: GlyphAtlas }).__glyphAtlas = atlas;
        canvas.dataset.atlasReady = "true";
        resize();
        const { default: encoded } = (await import("@/data/portrait-grid.json")) as {
          default: EncodedPortraitGrid;
        };
        if (!mounted) return;
        const grid = decodePortraitGrid(encoded);
        defaultGridRef.current = grid;
        installGridRef.current?.(grid);
        onReady(true);
        setStatus("Portrait ready");
      } catch (loadError) {
        if (!mounted) return;
        setError(loadError instanceof Error ? loadError.message : "Portrait could not be loaded.");
        setStatus("");
      }
    };
    void initialize();

    return () => {
      mounted = false;
      cancelAnimationFrame(raf);
      observer.disconnect();
      resizeObserver.disconnect();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("click", onClick);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("paste", onPaste);
      hero?.removeEventListener("dragover", onDragOver);
      hero?.removeEventListener("dragleave", onDragLeave);
      hero?.removeEventListener("drop", onDrop);
      workerRef.current?.terminate();
      workerRef.current = null;
      delete (canvas as HTMLCanvasElement & { __glyphAtlas?: GlyphAtlas }).__glyphAtlas;
      delete canvas.dataset.atlasReady;
      drawNowRef.current = null;
      buildPaperRef.current = null;
      installGridRef.current = null;
      layerRef.current = null;
    };
  }, [onReady]);

  useEffect(() => {
    buildPaperRef.current?.();
    drawNowRef.current?.();
  }, [calm, recruiter, settings]);

  useEffect(() => {
    if (lastCompileSignalRef.current !== compileSignal) {
      lastCompileSignalRef.current = compileSignal;
      uploadRef.current?.click();
    }
  }, [compileSignal]);

  const resetToDefault = () => {
    const grid = defaultGridRef.current;
    if (!grid) return;
    setSettings(defaultSettings);
    installGridRef.current?.(grid);
    setError("");
    setStatus("Portrait ready");
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        className={`binary-field ${flood % 2 ? "is-flooded" : ""}`}
        aria-hidden="true"
      />
      <div className={`binary-portrait-tools ${dragging ? "is-dragging" : ""}`}>
        <div className="portrait-actions">
          <button className="portrait-action" type="button" onClick={() => uploadRef.current?.click()}>
            Upload photo
          </button>
          <button className="portrait-action portrait-camera" type="button" onClick={() => cameraRef.current?.click()}>
            Camera
          </button>
          <details className="portrait-settings">
            <summary>[ settings ]</summary>
            <div className="portrait-settings-panel">
              <label>
                <span>Density</span>
                <input
                  type="range"
                  min="35"
                  max="100"
                  value={settings.density}
                  onChange={(event) => setSettings((current) => ({ ...current, density: Number(event.target.value) }))}
                />
                <output>{settings.density}%</output>
              </label>
              <label>
                <span>Contrast</span>
                <input
                  type="range"
                  min="0.6"
                  max="1.8"
                  step="0.1"
                  value={settings.contrast}
                  onChange={(event) => setSettings((current) => ({ ...current, contrast: Number(event.target.value) }))}
                />
                <output>{settings.contrast.toFixed(1)}×</output>
              </label>
              <label className="portrait-toggle">
                <span>Invert</span>
                <input
                  type="checkbox"
                  checked={settings.invert}
                  onChange={(event) => setSettings((current) => ({ ...current, invert: event.target.checked }))}
                />
              </label>
              <label className="portrait-mode-label">
                <span>Mode</span>
                <select
                  value={settings.mode}
                  onChange={(event) =>
                    setSettings((current) => ({ ...current, mode: event.target.value as PortraitSettings["mode"] }))
                  }
                >
                  <option value="tone">Tone</option>
                  <option value="threshold">Threshold</option>
                  <option value="dither">Dither</option>
                </select>
              </label>
              <div className="portrait-setting-actions">
                <button type="button" onClick={replay}>Replay</button>
                <button type="button" onClick={downloadPng}>Download PNG</button>
                <button type="button" onClick={resetToDefault}>Reset to my photo</button>
              </div>
              <small>Visitor photos stay on this device. Drag, paste, or upload a JPG, PNG, WebP, or AVIF.</small>
            </div>
          </details>
        </div>
        <span className="portrait-live" role="status" aria-live="polite">{status}</span>
        {error && <p className="portrait-error" role="alert">{error}</p>}
        {dragging && <span className="portrait-drop-hint">DROP PHOTO TO COMPILE</span>}
        <input
          ref={uploadRef}
          className="portrait-file-input"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif,.jpg,.jpeg,.png,.webp,.avif"
          aria-label="Upload photo to compile"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) processFile(file);
            event.currentTarget.value = "";
          }}
        />
        <input
          ref={cameraRef}
          className="portrait-file-input"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          capture="user"
          aria-label="Take a portrait photo"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) processFile(file);
            event.currentTarget.value = "";
          }}
        />
      </div>
    </>
  );
}

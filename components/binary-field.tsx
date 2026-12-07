"use client";

import { useEffect, useRef, useState } from "react";
import {
  decodePortraitGrid,
  resizePortraitGrid,
  type EncodedPortraitGrid,
  type PortraitGrid,
} from "@/lib/portrait-grid";

type BinaryFieldProps = {
  calm: boolean;
  flood: number;
  recruiter: boolean;
  inverted: boolean;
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
  glyphSize: number;
  rectX: number;
  rectY: number;
  rectWidth: number;
  rectHeight: number;
  brightness: Uint8Array;
  mask: Uint8Array;
  baseBits: Uint8Array;
  bits: Uint8Array;
  startX: Float32Array;
  startY: Float32Array;
  targetX: Float32Array;
  targetY: Float32Array;
  delay: Float32Array;
  curve: Float32Array;
};

type GlyphAtlas = {
  canvas: HTMLCanvasElement;
  cell: number;
  sourceInsetX: number;
  sourceInsetY: number;
  sourceWidth: number;
  sourceHeight: number;
};

type RipplingPoint = { x: number; y: number; time: number };

function seeded(index: number, salt: number): number {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function makeGlyphAtlas(): GlyphAtlas {
  const cell = 32;
  const sourceInsetX = 10;
  const sourceInsetY = 8;
  const sourceWidth = 12;
  const sourceHeight = 16;
  const canvas = document.createElement("canvas");
  canvas.width = cell * 4;
  canvas.height = cell;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas text is not available in this browser.");

  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "600 20px monospace";
  for (let color = 0; color < 2; color++) {
    context.fillStyle = color === 0 ? "#fff" : "#000";
    for (let bit = 0; bit < 2; bit++) {
      const x = (color * 2 + bit) * cell + cell / 2;
      context.fillText(String(bit), x, cell / 2 + 1);
    }
  }
  return { canvas, cell, sourceInsetX, sourceInsetY, sourceWidth, sourceHeight };
}

function makePortraitLayer(grid: PortraitGrid, width: number, height: number): PortraitLayer {
  const mobile = matchMedia("(max-width: 700px)").matches;
  const columns = mobile ? 64 : 120;
  const rows = Math.round(columns * 0.75);
  const sampled = resizePortraitGrid(grid, columns, rows);
  const leftPadding = Math.max(20, Math.min(138, width * 0.09));
  const textWidth = Math.min(620, width * 0.48);
  const rightPadding = leftPadding;
  const gap = 28;
  const availableWidth = Math.max(1, width - rightPadding - leftPadding - textWidth - gap);
  const targetWidth = mobile ? width * 0.96 : Math.min(width * 0.45, availableWidth);
  const targetHeight = height * (mobile ? 0.94 : 0.92);
  const fontSize = Math.min(targetWidth / (columns * 0.6), targetHeight / rows);
  const cellWidth = fontSize * 0.6;
  const totalWidth = cellWidth * columns;
  const totalHeight = fontSize * rows;
  const left = mobile ? (width - totalWidth) / 2 : leftPadding + textWidth + gap;
  const top = (height - totalHeight) / 2;
  const count = columns * rows;

  const layer: PortraitLayer = {
    width: columns,
    height: rows,
    count,
    glyphSize: fontSize,
    rectX: left,
    rectY: top,
    rectWidth: totalWidth,
    rectHeight: totalHeight,
    brightness: sampled.pixels,
    mask: sampled.mask ?? new Uint8Array(count).fill(255),
    baseBits: new Uint8Array(count),
    bits: new Uint8Array(count),
    startX: new Float32Array(count),
    startY: new Float32Array(count),
    targetX: new Float32Array(count),
    targetY: new Float32Array(count),
    delay: new Float32Array(count),
    curve: new Float32Array(count),
  };
  for (let i = 0; i < count; i++) {
    const col = i % columns;
    const row = Math.floor(i / columns);
    const x = left + (col + 0.5) * cellWidth;
    const y = top + (row + 0.5) * fontSize;
    const seed = seeded(i, 1);
    const noise = (((i * 9301 + 49297) % 233) / 232 - 0.5) * 12;
    const bit = sampled.pixels[i] + noise >= 128 ? 1 : 0;
    layer.baseBits[i] = bit;
    layer.bits[i] = bit;
    layer.startX[i] = width * (0.86 + seed * 0.3);
    layer.startY[i] = seeded(i, 3) * height;
    layer.targetX[i] = x;
    layer.targetY[i] = y;
    layer.delay[i] = seeded(i, 4);
    layer.curve[i] = (seeded(i, 5) - 0.5) * Math.min(88, height * 0.24);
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
  inverted,
  onReady,
}: BinaryFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouse = useRef({ x: -1000, y: -1000 });
  const ripples = useRef<RipplingPoint[]>([]);
  const currentGridRef = useRef<PortraitGrid | null>(null);
  const layerRef = useRef<PortraitLayer | null>(null);
  const installGridRef = useRef<((grid: PortraitGrid, animate?: boolean) => void) | null>(null);
  const drawNowRef = useRef<(() => void) | null>(null);
  const modeRef = useRef({ calm, recruiter, inverted });
  const animationStartRef = useRef(0);
  const [status, setStatus] = useState("Loading binary portrait…");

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
    let atlas: GlyphAtlas | null = null;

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
      x: number,
      y: number,
      fontSize: number,
      alpha: number,
      inverted: boolean,
    ) => {
      if (!atlas || alpha <= 0) return;
      const cellWidth = fontSize * 0.6;
      context.globalAlpha = alpha;
      context.drawImage(
        atlas.canvas,
        (bit + (inverted ? 2 : 0)) * atlas.cell + atlas.sourceInsetX,
        atlas.sourceInsetY,
        atlas.sourceWidth,
        atlas.sourceHeight,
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
      for (let pointIndex = 0; pointIndex < points.length; pointIndex++) {
        if (autoReduced && pointIndex % 4 === 0) continue;
        const point = points[pointIndex];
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
        drawGlyph(point.bit, x, y, size, alpha, modeRef.current.inverted);
        if (point.tier === 0 && point.density > 0.78) {
          drawGlyph(point.bit, x + 3, y - 2, size, 0.18, modeRef.current.inverted);
        }
      }

      const layer = layerRef.current;
      if (layer) {
        context.globalAlpha = 1;
        context.fillStyle = modeRef.current.inverted ? "#fff" : "#000";
        context.fillRect(layer.rectX, layer.rectY, layer.rectWidth, layer.rectHeight);
        const staticView = reduced || modeRef.current.calm || modeRef.current.recruiter;
        const elapsed = Math.max(0, now - animationStartRef.current);
        const pulseOffset = (elapsed - 3200) / 300;
        const pulse = staticView ? 1 : 1 + 0.14 * Math.exp(-pulseOffset * pulseOffset);
        for (let i = 0; i < layer.count; i++) {
          const raw = layer.brightness[i];
          const coverage = layer.mask[i] / 255;
          if (!coverage || (!modeRef.current.inverted && raw < 10)) continue;
          const finalBit = layer.baseBits[i];

          let x = layer.targetX[i];
          let y = layer.targetY[i];
          let travel = 1;
          if (!staticView && elapsed < 2600) {
            const delay = layer.delay[i] * 0.18;
            const progress = clamp(elapsed / 2600 - delay, 0, 1);
            const eased = progress * progress * (3 - 2 * progress);
            const arc = Math.sin(progress * Math.PI);
            x = layer.startX[i] + (layer.targetX[i] - layer.startX[i]) * eased;
            y = layer.startY[i] + (layer.targetY[i] - layer.startY[i]) * eased + arc * layer.curve[i] * 0.18;
            travel = 0.22 + eased * 0.78;
          }

          const lens = !coarse && Math.hypot(x - mouse.current.x, y - mouse.current.y) < 135;

          let bit = layer.bits[i];
          const locking = !staticView && elapsed >= 2600 && elapsed < 3500;
          if (locking) {
            const settled = elapsed > 3100 + layer.delay[i] * 380;
            bit = settled ? finalBit : (Math.floor(now / 42 + layer.delay[i] * 9) & 1);
            if (settled) layer.bits[i] = finalBit;
          } else if (!staticView && elapsed >= 3500) {
            layer.bits[i] = finalBit;
            bit = finalBit;
          } else if (staticView) {
            layer.bits[i] = finalBit;
            bit = finalBit;
          }

          const tone = raw > 170 ? 0.98 : raw > 78 ? 0.58 : raw > 10 ? 0.22 : 0.02;
          const opacity = (modeRef.current.inverted ? 1 - tone : tone) * coverage;
          const size = layer.glyphSize * (lens ? 1.18 : 1);
          const lockRamp = locking ? clamp((elapsed - 2600) / 800, 0, 1) : 1;
          const alpha = clamp(opacity * travel * pulse * lockRamp, 0, 1);
          drawGlyph(bit, x, y, size, alpha, modeRef.current.inverted);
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
        installGridRef.current?.(grid);
        onReady(true);
        setStatus("Portrait ready");
      } catch (loadError) {
        if (!mounted) return;
        setStatus(loadError instanceof Error ? loadError.message : "Portrait could not be loaded.");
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
      delete (canvas as HTMLCanvasElement & { __glyphAtlas?: GlyphAtlas }).__glyphAtlas;
      delete canvas.dataset.atlasReady;
      drawNowRef.current = null;
      installGridRef.current = null;
      layerRef.current = null;
    };
  }, [onReady]);

  useEffect(() => {
    modeRef.current = { calm, recruiter, inverted };
    drawNowRef.current?.();
  }, [calm, recruiter, inverted]);

  return (
    <>
      <div className="binary-portrait" aria-hidden="true">
        <canvas
          ref={canvasRef}
          className={`binary-field ${flood % 2 ? "is-flooded" : ""}`}
        />
      </div>
      <span className="portrait-live" role="status" aria-live="polite">{status}</span>
    </>
  );
}

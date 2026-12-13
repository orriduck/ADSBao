import { useEffect, useRef } from "react";
import {
  drawTemplate,
  ensureTemplateFonts,
  TPL_FONT,
  TPL_YELLOW,
  type AircraftLabels,
  type PlaneDirection,
  type PlaneHunterTemplate,
  type TemplateRotation,
} from "./planeHunterCanvas";

export function PlaneHunterCompass({ direction }: { direction: PlaneDirection }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (w <= 0 || h <= 0) return;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const cx = W / 2;
    const font = (px: number, weight = 500) => `${weight} ${px}px ${TPL_FONT}`;
    ctx.clearRect(0, 0, W, H);

    if (!direction.available) return;

    const SPAN = 55;
    const pxPerDeg = W / 2 / SPAN;
    const heading = direction.heading;
    const baseline = H * 0.84;

    ctx.textAlign = "center";
    const startDeg = Math.ceil((heading - SPAN) / 2) * 2;
    for (let d = startDeg; d <= heading + SPAN; d += 2) {
      const norm = ((d % 360) + 360) % 360;
      const x = cx + (d - heading) * pxPerDeg;
      const edgeFade = Math.max(0, 1 - Math.abs(x - cx) / (W * 0.48));
      const major = norm % 30 === 0;
      const cardinal = norm % 90 === 0;
      const tickH = major ? H * 0.16 : H * 0.075;
      ctx.strokeStyle = major
        ? `rgba(255,255,255,${(0.74 * edgeFade).toFixed(2)})`
        : `rgba(255,255,255,${(0.28 * edgeFade).toFixed(2)})`;
      ctx.lineWidth = Math.max(1, dpr);
      ctx.beginPath();
      ctx.moveTo(x, baseline);
      ctx.lineTo(x, baseline - tickH);
      ctx.stroke();
      if (major) {
        const label = cardinal ? ["N", "E", "S", "W"][norm / 90] : String(norm);
        ctx.fillStyle = cardinal
          ? `rgba(255,255,255,${(0.95 * edgeFade).toFixed(2)})`
          : `rgba(255,255,255,${(0.56 * edgeFade).toFixed(2)})`;
        ctx.font = font(cardinal ? H * 0.19 : H * 0.14, cardinal ? 700 : 500);
        ctx.textBaseline = "alphabetic";
        ctx.fillText(label, x, baseline - tickH - H * 0.05);
      }
    }

    // Center camera pointer
    ctx.fillStyle = "rgba(255,255,255,0.68)";
    ctx.beginPath();
    ctx.moveTo(cx, baseline + H * 0.03);
    ctx.lineTo(cx - H * 0.055, baseline + H * 0.14);
    ctx.lineTo(cx + H * 0.055, baseline + H * 0.14);
    ctx.closePath();
    ctx.fill();

    // Aircraft target marker
    const clamped = Math.abs(direction.relative) > SPAN;
    const mx = Math.max(
      H * 0.18,
      Math.min(W - H * 0.18, cx + direction.relative * pxPerDeg),
    );
    const my = H * 0.44;
    ctx.strokeStyle = TPL_YELLOW;
    ctx.lineWidth = Math.max(2, dpr * 1.3);
    ctx.beginPath();
    ctx.moveTo(mx, my + H * 0.11);
    ctx.lineTo(mx, baseline - H * 0.02);
    ctx.stroke();
    ctx.fillStyle = TPL_YELLOW;
    ctx.beginPath();
    ctx.arc(mx, my, H * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111113";
    ctx.font = font(H * 0.145, 700);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("✈", mx, my + H * 0.005);

    const angle = Math.round(Math.abs(direction.relative));
    const label = direction.aligned
      ? "AHEAD"
      : `${direction.relative > 0 ? "R" : "L"} ${angle}°${clamped ? " ›" : ""}`;
    ctx.fillStyle = TPL_YELLOW;
    ctx.font = font(H * 0.165, 700);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(label, cx, H * 0.21);
  }, [direction]);

  return <canvas ref={canvasRef} aria-hidden="true" className="h-full w-full" />;
}

export function PlaneHunterLiveTemplate({
  template,
  labels,
  templateRotation,
}: {
  template: PlaneHunterTemplate;
  labels: AircraftLabels;
  templateRotation: TemplateRotation;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return undefined;
    let raf = 0;
    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      if (w <= 0 || h <= 0) return;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (template === "none") return;
      drawTemplate(ctx, template, labels, canvas.width, canvas.height, templateRotation);
    };
    void ensureTemplateFonts().then(draw);
    draw();
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(draw);
    });
    observer.observe(parent);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(raf);
    };
  }, [template, labels, templateRotation]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}

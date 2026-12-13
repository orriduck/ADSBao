import { useEffect, type RefObject } from "react";

// Animated twilight-sky mock viewfinder for desktop & iOS Simulator debugging.
export function MockCameraFeed({
  canvasRef,
  zoom,
  lensId,
}: {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  zoom: number;
  lensId: string;
}) {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let raf = 0;
    const start = performance.now();

    const render = (now: number) => {
      const parent = canvas.parentElement;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = parent?.clientWidth || window.innerWidth;
      const h = parent?.clientHeight || window.innerHeight;
      const targetW = Math.max(2, Math.round(w * dpr));
      const targetH = Math.max(2, Math.round(h * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const t = (now - start) / 1000;
      const teleBoost = lensId === "mock-tele" ? 1.55 : 1;
      const scale = Math.max(1, zoom) * teleBoost;

      // Golden-hour aviation sky gradient
      const sky = ctx.createLinearGradient(0, 0, 0, targetH);
      sky.addColorStop(0, "#1c2d49");
      sky.addColorStop(0.42, "#3f6088");
      sky.addColorStop(0.72, "#9f877b");
      sky.addColorStop(0.9, "#d99e6c");
      sky.addColorStop(1, "#2a2730");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, targetW, targetH);

      // Soft sun glow near horizon
      const sunX = targetW * 0.72;
      const sunY = targetH * 0.76;
      const sun = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, targetW * 0.45);
      sun.addColorStop(0, "rgba(255, 224, 166, 0.55)");
      sun.addColorStop(0.45, "rgba(244, 173, 108, 0.22)");
      sun.addColorStop(1, "rgba(244, 173, 108, 0)");
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, targetW, targetH);

      // Drifting cloud bands
      ctx.save();
      ctx.translate(targetW / 2, targetH / 2);
      ctx.scale(scale, scale);
      ctx.translate(-targetW / 2, -targetH / 2);

      for (let i = 0; i < 4; i += 1) {
        const drift = ((t * (12 + i * 5) + i * 240) % (targetW + 400)) - 200;
        const cy = targetH * (0.28 + i * 0.12);
        const cg = ctx.createRadialGradient(drift, cy, 10, drift, cy, targetW * 0.24);
        cg.addColorStop(0, "rgba(255, 240, 226, 0.2)");
        cg.addColorStop(1, "rgba(255, 240, 226, 0)");
        ctx.fillStyle = cg;
        ctx.fillRect(0, cy - targetH * 0.14, targetW, targetH * 0.28);
      }

      // Approaching airliner silhouette + contrail + subtle landing lights
      const px = targetW * (0.5 + Math.sin(t * 0.35) * 0.08);
      const py = targetH * (0.47 + Math.cos(t * 0.45) * 0.02);
      const planeSize = Math.min(targetW, targetH) * 0.085;

      // Subtle contrail
      const trail = ctx.createLinearGradient(px - planeSize * 4.5, py + planeSize * 0.35, px, py);
      trail.addColorStop(0, "rgba(255, 255, 255, 0)");
      trail.addColorStop(1, "rgba(255, 245, 235, 0.34)");
      ctx.strokeStyle = trail;
      ctx.lineWidth = Math.max(2, planeSize * 0.07);
      ctx.beginPath();
      ctx.moveTo(px - planeSize * 4.5, py + planeSize * 0.35);
      ctx.lineTo(px - planeSize * 0.4, py + planeSize * 0.04);
      ctx.stroke();

      // Airliner body
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-0.08);
      ctx.fillStyle = "rgba(24, 28, 36, 0.9)";
      // Fuselage
      ctx.beginPath();
      ctx.ellipse(0, 0, planeSize * 0.95, planeSize * 0.11, 0, 0, Math.PI * 2);
      ctx.fill();
      // Swept wings
      ctx.beginPath();
      ctx.moveTo(planeSize * 0.18, 0);
      ctx.lineTo(-planeSize * 0.34, -planeSize * 0.52);
      ctx.lineTo(-planeSize * 0.5, -planeSize * 0.48);
      ctx.lineTo(-planeSize * 0.14, 0);
      ctx.lineTo(-planeSize * 0.48, planeSize * 0.46);
      ctx.lineTo(-planeSize * 0.3, planeSize * 0.5);
      ctx.closePath();
      ctx.fill();
      // Tail fin
      ctx.beginPath();
      ctx.moveTo(-planeSize * 0.65, -planeSize * 0.04);
      ctx.lineTo(-planeSize * 0.96, -planeSize * 0.34);
      ctx.lineTo(-planeSize * 0.84, -planeSize * 0.02);
      ctx.closePath();
      ctx.fill();
      // Warm landing light glint
      const glint = ctx.createRadialGradient(
        planeSize * 0.22,
        planeSize * 0.04,
        0,
        planeSize * 0.22,
        planeSize * 0.04,
        planeSize * 0.36,
      );
      glint.addColorStop(0, "rgba(255, 250, 224, 0.92)");
      glint.addColorStop(1, "rgba(255, 250, 224, 0)");
      ctx.fillStyle = glint;
      ctx.beginPath();
      ctx.arc(planeSize * 0.22, planeSize * 0.04, planeSize * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Distant dark horizon ridge
      ctx.fillStyle = "rgba(18, 20, 28, 0.88)";
      ctx.beginPath();
      ctx.moveTo(0, targetH);
      ctx.lineTo(0, targetH * 0.88);
      ctx.quadraticCurveTo(targetW * 0.35, targetH * 0.84, targetW * 0.65, targetH * 0.87);
      ctx.quadraticCurveTo(targetW * 0.85, targetH * 0.89, targetW, targetH * 0.85);
      ctx.lineTo(targetW, targetH);
      ctx.closePath();
      ctx.fill();

      ctx.restore();

      // Subtle Apple Camera focus brackets in center
      const box = Math.min(targetW, targetH) * 0.16;
      const bx = (targetW - box) / 2;
      const by = (targetH - box) / 2 - targetH * 0.03;
      const arm = box * 0.18;
      ctx.strokeStyle = "rgba(255, 214, 10, 0.58)";
      ctx.lineWidth = Math.max(1.5, dpr * 1.2);
      ctx.beginPath();
      ctx.moveTo(bx, by + arm); ctx.lineTo(bx, by); ctx.lineTo(bx + arm, by);
      ctx.moveTo(bx + box - arm, by); ctx.lineTo(bx + box, by); ctx.lineTo(bx + box, by + arm);
      ctx.moveTo(bx, by + box - arm); ctx.lineTo(bx, by + box); ctx.lineTo(bx + arm, by + box);
      ctx.moveTo(bx + box - arm, by + box); ctx.lineTo(bx + box, by + box); ctx.lineTo(bx + box, by + box - arm);
      ctx.stroke();

      raf = window.requestAnimationFrame(render);
    };

    raf = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(raf);
  }, [canvasRef, lensId, zoom]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Mock camera viewfinder"
      className="media-photo-color absolute inset-0 h-full w-full object-cover"
    />
  );
}

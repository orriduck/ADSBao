import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "@/components/effects/usePrefersReducedMotion";

type PatternWavesCanvasProps = {
  active?: boolean;
  className?: string;
};

const VERTEX_SHADER = `
attribute vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

// Lit halftone silk-wave fragment shader inspired by React Bits Pattern Waves:
// computes a multi-octave cloth heightfield, analytic surface normals, soft
// directional key + rim light, and renders an anti-aliased halftone dot lattice
// whose radius and brightness ripple fluidly like draped silk.
const FRAGMENT_SHADER = `
precision highp float;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_dark;

float waveHeight(vec2 p, float t) {
  vec2 q = p;
  q.x += 0.28 * sin(p.y * 1.45 - t * 0.72);
  q.y += 0.24 * cos(p.x * 1.25 + t * 0.64);

  float h = 0.0;
  h += 0.44 * sin(q.x * 2.15 + q.y * 1.35 - t * 1.15);
  h += 0.30 * sin(q.x * 1.45 - q.y * 2.45 + t * 0.88);
  h += 0.18 * cos(q.x * 3.35 + q.y * 2.10 - t * 1.42);
  h += 0.10 * sin(q.x * 4.80 - q.y * 3.10 + t * 1.75);
  return h;
}

void main() {
  vec2 fragCoord = gl_FragCoord.xy;
  vec2 uv = fragCoord / max(u_resolution, vec2(1.0));
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);

  // Normalized coordinates centered on canvas for wave field
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0) * 2.6;

  // Analytic finite-difference surface normal for smooth silk shading
  float eps = 0.035;
  float hC = waveHeight(p, u_time);
  float hX = waveHeight(p + vec2(eps, 0.0), u_time);
  float hY = waveHeight(p + vec2(0.0, eps), u_time);
  vec3 normal = normalize(vec3(-(hX - hC) / eps * 0.55, -(hY - hC) / eps * 0.55, 1.0));

  // Soft studio key light + subtle opposing rim light
  vec3 keyDir = normalize(vec3(-0.45, 0.62, 0.82));
  vec3 rimDir = normalize(vec3(0.55, -0.42, 0.68));
  float diff = clamp(dot(normal, keyDir), 0.0, 1.0);
  float rim = pow(clamp(dot(normal, rimDir), 0.0, 1.0), 2.4) * 0.45;
  float crest = smoothstep(-0.65, 0.85, hC);
  float specular = pow(clamp(dot(normal, normalize(keyDir + vec3(0.0, 0.0, 1.0))), 0.0, 1.0), 6.0);

  float lit = clamp(0.16 + diff * 0.52 + crest * 0.24 + rim + specular * 0.36, 0.0, 1.0);

  // Halftone lattice cell warped gently by the silk wave displacement
  float cellPx = clamp(min(u_resolution.x, u_resolution.y) / 62.0, 9.0, 14.0);
  vec2 warp = vec2(normal.x, normal.y) * (cellPx * 1.15);
  vec2 cellCoord = (fragCoord + warp) / cellPx;
  vec2 cellFract = fract(cellCoord) - 0.5;
  float dist = length(cellFract);

  // Dot radius breathes with the lit silk wave surface
  float radius = mix(0.11, 0.45, smoothstep(0.12, 0.94, lit));
  float aa = max(1.1 / cellPx, 0.045);
  float dotMask = 1.0 - smoothstep(radius - aa, radius + aa, dist);

  // Subtle center breathing vignette so status label reads cleanly
  float radial = length((uv - 0.5) * vec2(1.15, 1.0));
  float centerEase = mix(0.76, 1.0, smoothstep(0.08, 0.52, radial));
  float edgeFade = 1.0 - smoothstep(0.55, 0.98, radial) * 0.28;

  // Theme-adaptive pure neutral monochrome palette
  vec3 bgDark = vec3(0.032, 0.035, 0.042);
  vec3 dotDark = mix(vec3(0.32, 0.34, 0.38), vec3(0.92, 0.94, 0.98), pow(lit, 1.25));
  float alphaDark = mix(0.12, 0.68, smoothstep(0.14, 0.92, lit)) * centerEase * edgeFade;
  vec3 colDark = mix(bgDark, dotDark, dotMask * alphaDark);

  vec3 bgLight = vec3(0.953, 0.957, 0.965);
  vec3 dotLight = mix(vec3(0.56, 0.58, 0.62), vec3(0.11, 0.13, 0.16), pow(lit, 1.15));
  float alphaLight = mix(0.09, 0.42, smoothstep(0.14, 0.92, lit)) * centerEase * edgeFade;
  vec3 colLight = mix(bgLight, dotLight, dotMask * alphaLight);

  vec3 finalColor = mix(colLight, colDark, u_dark);
  gl_FragColor = vec4(finalColor, 0.94);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function isDarkTheme(): boolean {
  if (typeof document === "undefined") return true;
  return document.documentElement.getAttribute("data-theme") === "dark";
}

export default function PatternWavesCanvas({
  active = true,
  className = "",
}: PatternWavesCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prefersReducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    if (!active) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const gl = canvas.getContext("webgl", {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
      preserveDrawingBuffer: false,
    });
    if (!gl) return undefined;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return undefined;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return undefined;
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return undefined;
    }

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const posLoc = gl.getAttribLocation(program, "a_position");
    const resLoc = gl.getUniformLocation(program, "u_resolution");
    const timeLoc = gl.getUniformLocation(program, "u_time");
    const darkLoc = gl.getUniformLocation(program, "u_dark");

    gl.useProgram(program);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    let width = 0;
    let height = 0;
    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.max(1, Math.round(rect.width * dpr));
      const nextH = Math.max(1, Math.round(rect.height * dpr));
      if (nextW !== width || nextH !== height) {
        width = nextW;
        height = nextH;
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
    };

    syncSize();
    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => syncSize())
        : null;
    resizeObserver?.observe(canvas);

    let rafId = 0;
    const startTime = performance.now();

    const drawFrame = (now: number) => {
      syncSize();
      const elapsedSec = prefersReducedMotion
        ? 1.4
        : (now - startTime) * 0.001;
      gl.uniform2f(resLoc, width, height);
      gl.uniform1f(timeLoc, elapsedSec);
      gl.uniform1f(darkLoc, isDarkTheme() ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [active, prefersReducedMotion]);

  return (
    <div
      aria-hidden="true"
      className={`pattern-waves-stage ${className}`.trim()}
    >
      <canvas ref={canvasRef} className="pattern-waves-stage__canvas" />
    </div>
  );
}

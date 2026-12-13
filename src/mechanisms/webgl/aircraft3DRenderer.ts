import {
  createHelicopterRotorDiscMesh,
  createHelicopterRotorMesh,
  getHelicopterRotorMounts,
  type Aircraft3DMeshData,
} from "@/mechanisms/webgl/aircraft3DMeshStore";
import type { HelicopterRotorMask } from "@/mechanisms/webgl/aircraft3DRotorMask";
import {
  AIRCRAFT_SHADOW_BLUR_PX,
  resolveAircraftCastShadow,
  resolveAircraftShadow,
  type AircraftModelLook,
  type AircraftModelTone,
  type Rgba,
} from "@/models/aircraft/aircraftModelLook";
import type { SunPosition } from "@/models/airport/sunPositionModel";
import { resolveRotorSpinRad } from "@/mechanisms/canvas/aircraftRotorSpin";
import {
  HEADLIGHT_GEOMETRY,
  drawHeadlight,
  getHeadlightSprite,
  resolveHeadlightAlpha,
  resolveHeadlightMode,
} from "@/mechanisms/canvas/aircraftHeadlight";
import {
  resolveAircraftBeaconIntensity,
  resolveAircraftStrobeIntensity,
  resolveContrailSpec,
} from "@/mechanisms/canvas/aircraftBeaconCadence";

export type Aircraft3DRenderItem = {
  id?: string;
  iconName: string;
  mesh: Aircraft3DMeshData;
  x: number;
  y: number;
  sizePx: number;
  headingDeg: number;
  bankDeg: number;
  pitchDeg: number;
  tone: AircraftModelTone;
  opacity: number;
  onGround: boolean;
  altitudeFt: number;
  selected: boolean;
  /** Helicopter rotor turns; false keeps it parked (ground, reduced motion). */
  spinning: boolean;
};

type GpuMeshBuffers = {
  posBuf: WebGLBuffer;
  normBuf: WebGLBuffer;
  spreadBuf: WebGLBuffer | null;
  idxBuf: WebGLBuffer;
  indexCount: number;
  indexType: number;
};

const VERTEX_SHADER_SRC = `
precision highp float;

attribute vec3 a_position;
attribute vec3 a_normal;
attribute vec2 a_spread;

uniform vec2 u_viewport;
uniform vec2 u_center;
uniform float u_scale;
uniform mat3 u_rot;
uniform vec3 u_localOffset;
uniform float u_rotorSpin;
uniform float u_extrude;
uniform float u_depthBias;

varying vec3 v_normal;
varying vec2 v_local;
varying float v_localZ;
varying vec2 v_screen;
varying vec2 v_rotor;

void main() {
  vec3 p = a_position;
  v_rotor = a_position.xy;
  v_localZ = a_position.z;
  vec3 n = a_normal;

  // Spin helicopter rotor mesh around local Z before mounting on hub
  if (abs(u_rotorSpin) > 0.0001) {
    float cs = cos(u_rotorSpin);
    float sn = sin(u_rotorSpin);
    p = vec3(p.x * cs - p.y * sn, p.x * sn + p.y * cs, p.z);
    n = vec3(n.x * cs - n.y * sn, n.x * sn + n.y * cs, n.z);
  }

  // The penumbra pass pushes the silhouette outwards in the airframe plane
  p.xy += a_spread * u_extrude;
  v_local = p.xy;
  p += u_localOffset;

  // Apply 6-DOF attitude rotation (pitch -> bank -> heading)
  vec3 rp = u_rot * p;
  vec3 rn = normalize(u_rot * n);

  // 27-degree isometric studio tilt so vertical tail fin, fuselage ridge,
  // turn bank, and pitch read clearly in 3D from above
  const float tilt = 0.48;
  float ct = cos(tilt);
  float st = sin(tilt);
  vec3 tilted = vec3(rp.x, rp.y * ct + rp.z * st, -rp.y * st + rp.z * ct);
  vec3 tiltedN = normalize(vec3(rn.x, rn.y * ct + rn.z * st, -rn.y * st + rn.z * ct));

  // Project onto 2D viewport pixel space (Y flipped for canvas top-down origin)
  vec2 pixelPos = u_center + vec2(tilted.x, -tilted.y) * u_scale;
  vec2 clip = (pixelPos / max(u_viewport, vec2(1.0))) * 2.0 - 1.0;
  clip.y = -clip.y;

  // Depth buffer mapping (shadow passes sit behind the body)
  float depth = clamp(0.5 - tilted.z * 0.35 + u_depthBias, 0.02, 0.98);
  gl_Position = vec4(clip, depth, 1.0);
  v_normal = tiltedN;
  v_screen = tilted.xy;
}
`;

// Matte white scale-model shading with one sun-turned key light. Mirrors
// shadeForNormal() in aircraftModelLook.ts, plus a screen-space falloff so
// flat wings still carry a gradient from the lit to the shaded side.
const FRAGMENT_SHADER_SRC = `
precision highp float;

uniform vec4 u_color;
uniform float u_flat;
uniform float u_sweep;
uniform float u_sweepDir;
uniform float u_rotorRadius;
uniform vec3 u_lightDir;
uniform vec4 u_shade;
uniform vec2 u_tone;
uniform float u_isDark;
uniform float u_useMask;
uniform float u_maskThreshold;
uniform vec3 u_maskRect;
uniform sampler2D u_mask;

varying vec3 v_normal;
varying vec2 v_local;
varying float v_localZ;
varying vec2 v_screen;
varying vec2 v_rotor;

void main() {
  if (u_useMask > 0.5) {
    vec2 uv = (v_local - u_maskRect.xy) / u_maskRect.z;
    if (texture2D(u_mask, uv).r < u_maskThreshold) discard;
  }
  // Premultiplied output: the canvas composites alpha exactly once
  if (u_flat > 0.5) {
    float a = u_color.a;
    if (u_sweep > 0.5) {
      // Spinning rotor, in the rotor's own frame so the pattern turns with it.
      // Mirrors rotorSweepAlpha() in aircraftRotorSpin.ts.
      float r = length(v_rotor) / max(u_rotorRadius, 0.001);
      float f = fract(-u_sweepDir * atan(v_rotor.y, v_rotor.x) / 3.14159265);
      float trail = pow(1.0 - f, 2.5);
      float body = (0.18 + 0.82 * trail) * smoothstep(0.12, 0.55, r);
      float rim = smoothstep(0.84, 0.93, r) * (1.0 - smoothstep(0.96, 1.0, r)) * 0.5;
      a *= clamp(body + rim, 0.0, 1.0);
    }
    gl_FragColor = vec4(u_color.rgb * a, a);
    return;
  }

  vec3 n = normalize(v_normal);
  float ndl = dot(n, u_lightDir);
  float diffuse = clamp((ndl + u_shade.z) / (1.0 + u_shade.z), 0.0, 1.0);
  vec3 halfVec = normalize(u_lightDir + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(n, halfVec), 0.0), 18.0) * u_shade.w;
  float falloff = dot(v_screen, normalize(u_lightDir.xy)) * 2.0 * u_tone.x;
  float shade = clamp(u_shade.x + u_shade.y * diffuse + spec + falloff, u_tone.y, 1.16);

  // Camera-locked readability rim decoupled from sun azimuth:
  // - Dark map: crisp cool-silver Fresnel edge light keeps shadowed wings legible.
  // - Light map: crisp micro-darkened bevel edge separates satin airframe from light terrain/clouds.
  float rim = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.2);
  if (u_isDark > 0.5) {
    shade = min(1.18, shade + 0.24 * rim);
  } else {
    shade *= (1.0 - 0.28 * rim);
  }

  // Monochrome miniature micro-structure (neutral grayscale only, zero draw-call cost):
  float ax = abs(v_local.x);
  // 1. Cockpit windshield visor on forward dorsal nose
  float cockpitMask =
    smoothstep(0.22, 0.26, v_local.y) *
    (1.0 - smoothstep(0.34, 0.385, v_local.y)) *
    (1.0 - smoothstep(0.048, 0.08, ax)) *
    smoothstep(0.01, 0.032, v_localZ);
  shade *= mix(1.0, u_isDark > 0.5 ? 0.48 : 0.42, cockpitMask);

  // 2. Wing-to-fuselage root ambient occlusion crease
  float rootMask =
    smoothstep(0.045, 0.072, ax) *
    (1.0 - smoothstep(0.115, 0.155, ax)) *
    smoothstep(-0.16, -0.08, v_local.y) *
    (1.0 - smoothstep(0.08, 0.16, v_local.y)) *
    (1.0 - smoothstep(0.02, 0.05, v_localZ));
  shade *= mix(1.0, 0.90, rootMask);

  // 3. Vertical tail fin subtle tonal separation
  float tailMask =
    (1.0 - smoothstep(-0.24, -0.18, v_local.y)) *
    (1.0 - smoothstep(0.025, 0.055, ax)) *
    smoothstep(0.045, 0.085, v_localZ);
  shade *= mix(1.0, u_isDark > 0.5 ? 0.88 : 0.82, tailMask);

  gl_FragColor = vec4(min(u_color.rgb * shade, vec3(1.0)) * u_color.a, u_color.a);
}
`;

const SHADOW_DEPTH_BIAS = 0.18;
const PARKED_ROTOR_RAD = 0.35;

/**
 * Computes column-major 3x3 rotation matrix: Rz(-heading) * Ry(bank) * Rx(pitch).
 * Airframe local axes: +Y = Nose (North at heading 0°), +X = Right Wing, +Z = Up.
 */
function buildAttitudeMatrix3(
  headingDeg: number,
  bankDeg: number,
  pitchDeg: number,
): Float32Array {
  const h = (-headingDeg * Math.PI) / 180;
  const r = (bankDeg * Math.PI) / 180;
  const p = (pitchDeg * Math.PI) / 180;

  const ch = Math.cos(h);
  const sh = Math.sin(h);
  const cr = Math.cos(r);
  const sr = Math.sin(r);
  const cp = Math.cos(p);
  const sp = Math.sin(p);

  // R = Rz(h) * Ry(r) * Rx(p)
  const m00 = ch * cr;
  const m01 = ch * sr * sp - sh * cp;
  const m02 = ch * sr * cp + sh * sp;

  const m10 = sh * cr;
  const m11 = sh * sr * sp + ch * cp;
  const m12 = sh * sr * cp - ch * sp;

  const m20 = -sr;
  const m21 = cr * sp;
  const m22 = cr * cp;

  // WebGL expects column-major order
  return new Float32Array([m00, m10, m20, m01, m11, m21, m02, m12, m22]);
}

const AIRCRAFT_3D_TILT_RAD = 0.48;
const AIRCRAFT_3D_TILT_COS = Math.cos(AIRCRAFT_3D_TILT_RAD);
const AIRCRAFT_3D_TILT_SIN = Math.sin(AIRCRAFT_3D_TILT_RAD);

function project3DLocalPoint(
  pt: [number, number, number],
  rot: Float32Array,
  centerX: number,
  centerY: number,
  scale: number,
): [number, number] {
  const rx = rot[0] * pt[0] + rot[3] * pt[1] + rot[6] * pt[2];
  const ry = rot[1] * pt[0] + rot[4] * pt[1] + rot[7] * pt[2];
  const rz = rot[2] * pt[0] + rot[5] * pt[1] + rot[8] * pt[2];
  const ty = ry * AIRCRAFT_3D_TILT_COS + rz * AIRCRAFT_3D_TILT_SIN;
  return [centerX + rx * scale, centerY - ty * scale];
}

function drawNavLightDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  coreColor: string,
  haloRgb: string,
  scaleFactor: number,
  isDark: boolean,
  alpha: number,
) {
  ctx.globalAlpha = 1;
  const haloR = (isDark ? 4.4 : 2.8) * scaleFactor;
  const grad = ctx.createRadialGradient(x, y, 0, x, y, haloR);
  grad.addColorStop(0, `rgba(${haloRgb}, ${(isDark ? 0.92 : 0.52) * alpha})`);
  grad.addColorStop(0.42, `rgba(${haloRgb}, ${(isDark ? 0.36 : 0.16) * alpha})`);
  grad.addColorStop(1, `rgba(${haloRgb}, 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, haloR, 0, Math.PI * 2);
  ctx.fill();

  const coreR = (isDark ? 1.35 : 1.25) * scaleFactor;
  ctx.fillStyle = coreColor;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(x, y, coreR, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Draws 3D-projected wingtip navigation lights (port red / starboard green)
 * and forward landing/taxi headlight beam onto the 2D overlay canvas in exact
 * lockstep with the WebGL 3D airframe attitude and tilt.
 */
export function drawAircraft3DLights(
  ctx: CanvasRenderingContext2D,
  item: Aircraft3DRenderItem,
  layerX: number,
  layerY: number,
  look: AircraftModelLook,
  speedKt = 0,
  nowMs = 0,
  reducedMotion = false,
  isHelicopter = false,
) {
  const isDark = look.dark;
  const navLightAlpha = look.navLightAlpha;
  const anchors = item.mesh.anchors;
  if (!anchors || item.opacity <= 0.05) return;

  const rot = buildAttitudeMatrix3(
    item.headingDeg,
    item.bankDeg,
    item.pitchDeg,
  );
  const scaleFactor = Math.max(0.75, Math.min(1.4, item.sizePx / 30));

  ctx.save();

  // 0. Restrained monochrome dual-engine contrails for high-altitude cruise jets
  const contrail = resolveContrailSpec({
    altitudeFt: item.altitudeFt,
    speedKt,
    onGround: item.onGround,
    isHelicopter,
    sizePx: item.sizePx,
    isDark,
    opacity: item.opacity,
    reducedMotion,
  });
  if (contrail) {
    const hRad = (item.headingDeg * Math.PI) / 180;
    const backX = -Math.sin(hRad);
    const backY = Math.cos(hRad);
    const rightX = Math.cos(hRad);
    const rightY = Math.sin(hRad);
    const startOffset = item.sizePx * 0.22;
    const plumeRgb = isDark ? "235, 240, 248" : "255, 255, 255";
    ctx.lineCap = "round";
    ctx.lineWidth = contrail.widthPx;
    for (const side of [-1, 1] as const) {
      const sx = layerX + backX * startOffset + rightX * contrail.wingSpreadPx * side;
      const sy = layerY + backY * startOffset + rightY * contrail.wingSpreadPx * side;
      const ex = sx + backX * contrail.lengthPx;
      const ey = sy + backY * contrail.lengthPx;
      const grad = ctx.createLinearGradient(sx, sy, ex, ey);
      grad.addColorStop(0, `rgba(${plumeRgb}, ${contrail.alpha})`);
      grad.addColorStop(0.55, `rgba(${plumeRgb}, ${contrail.alpha * 0.45})`);
      grad.addColorStop(1, `rgba(${plumeRgb}, 0)`);
      ctx.strokeStyle = grad;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
  }

  if (isDark) {
    ctx.globalCompositeOperation = "lighter";
  }

  // 1. Landing / taxi light: a feathered pool ahead of the nose.
  const headlightMode = resolveHeadlightMode({
    onGround: item.onGround,
    altitudeFt: item.altitudeFt,
    speedKt,
  });
  const headlightSprite = headlightMode ? getHeadlightSprite(isDark) : null;
  if (headlightMode && headlightSprite) {
    const nose = anchors.noseTip;
    const { reach, halfExtent } = HEADLIGHT_GEOMETRY[headlightMode];
    const z = nose[2] - 0.04;
    const project = (dx: number, dy: number) =>
      project3DLocalPoint(
        [nose[0] + dx, nose[1] + dy, z],
        rot,
        layerX,
        layerY,
        item.sizePx,
      );
    const apex = project(0, 0);
    const tip = project(0, reach);
    const edge = project(halfExtent, 0);
    drawHeadlight(
      ctx,
      headlightSprite,
      apex,
      tip,
      [edge[0] - apex[0], edge[1] - apex[1]],
      resolveHeadlightAlpha(headlightMode, isDark, item.opacity),
    );

    const [nx, ny] = project3DLocalPoint(nose, rot, layerX, layerY, item.sizePx);
    drawNavLightDot(
      ctx,
      nx,
      ny,
      isDark ? "#fff9e6" : "#f5b544",
      isDark ? "255, 248, 220" : "245, 180, 48",
      scaleFactor * 0.7,
      isDark,
      item.opacity * (headlightMode === "landing" ? 0.7 : 0.55),
    );
  }

  // 2. Wingtip navigation lights: Port (left, -X) = Red, Starboard (right, +X) = Green
  const [px, py] = project3DLocalPoint(
    anchors.portTip,
    rot,
    layerX,
    layerY,
    item.sizePx,
  );
  const [sx, sy] = project3DLocalPoint(
    anchors.starboardTip,
    rot,
    layerX,
    layerY,
    item.sizePx,
  );

  drawNavLightDot(
    ctx,
    px,
    py,
    isDark ? "#ff5247" : "#e53935",
    "255, 59, 48",
    scaleFactor,
    isDark,
    item.opacity * navLightAlpha,
  );
  drawNavLightDot(
    ctx,
    sx,
    sy,
    isDark ? "#40e068" : "#18a34a",
    "48, 209, 88",
    scaleFactor,
    isDark,
    item.opacity * navLightAlpha,
  );

  // 3. Dorsal red anti-collision beacon (pulsing ~1.08s cadence)
  const acId = item.id || item.iconName;
  const beaconIntensity = resolveAircraftBeaconIntensity({
    id: acId,
    nowMs,
    onGround: item.onGround,
    speedKt,
    reducedMotion,
  });
  if (beaconIntensity > 0.04) {
    const [bx, by] = project3DLocalPoint(
      [0, 0.02, 0.075],
      rot,
      layerX,
      layerY,
      item.sizePx,
    );
    const beaconAlpha =
      item.opacity * beaconIntensity * (isDark ? 0.85 : 0.42);
    drawNavLightDot(
      ctx,
      bx,
      by,
      isDark ? "#ff453a" : "#dc2626",
      "255, 59, 48",
      scaleFactor * (0.85 + 0.35 * beaconIntensity),
      isDark,
      beaconAlpha,
    );
  }

  // 4. Airborne wingtip white strobe (Airbus double-flash / Boeing single-flash)
  const strobeIntensity = resolveAircraftStrobeIntensity({
    id: acId,
    nowMs,
    onGround: item.onGround,
    reducedMotion,
  });
  if (strobeIntensity > 0.05) {
    const strobeAlpha =
      item.opacity * strobeIntensity * (isDark ? 0.92 : 0.48);
    const strobeScale = scaleFactor * (0.95 + 0.55 * strobeIntensity);
    drawNavLightDot(
      ctx,
      px,
      py,
      "#ffffff",
      "255, 255, 255",
      strobeScale,
      isDark,
      strobeAlpha,
    );
    drawNavLightDot(
      ctx,
      sx,
      sy,
      "#ffffff",
      "255, 255, 255",
      strobeScale,
      isDark,
      strobeAlpha,
    );
  }

  ctx.restore();
}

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

type UniformName =
  | "u_viewport"
  | "u_center"
  | "u_scale"
  | "u_rot"
  | "u_localOffset"
  | "u_rotorSpin"
  | "u_extrude"
  | "u_depthBias"
  | "u_color"
  | "u_flat"
  | "u_lightDir"
  | "u_shade"
  | "u_tone"
  | "u_isDark"
  | "u_useMask"
  | "u_maskThreshold"
  | "u_maskRect"
  | "u_mask"
  | "u_sweep"
  | "u_sweepDir"
  | "u_rotorRadius";

const UNIFORM_NAMES: UniformName[] = [
  "u_viewport",
  "u_center",
  "u_scale",
  "u_rot",
  "u_localOffset",
  "u_rotorSpin",
  "u_extrude",
  "u_depthBias",
  "u_color",
  "u_flat",
  "u_lightDir",
  "u_shade",
  "u_tone",
  "u_isDark",
  "u_useMask",
  "u_maskThreshold",
  "u_maskRect",
  "u_mask",
  "u_sweep",
  "u_sweepDir",
  "u_rotorRadius",
];

// The penumbra pass samples the softened mask with a low threshold so it
// survives just outside the airframe but not along cut-away blades.
const MASK_BODY_THRESHOLD = 0.5;
const MASK_SPREAD_THRESHOLD = 0.04;

const SHADOW_BLACK: Rgba = [0, 0, 0, 1];
const MIN_SHADOW_ALPHA = 0.004;
// Penumbra rings as shares of the shadow's own alpha; the core is solved so
// the overlap of all passes still reads at that alpha.
const OUTER_RING_SHARE = 0.3;
const INNER_RING_SHARE = 0.35;

export class Aircraft3DRenderer {
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private buffers = new WeakMap<Aircraft3DMeshData, GpuMeshBuffers>();
  private maskTextures = new WeakMap<HelicopterRotorMask, WebGLTexture>();
  private rotorMeshes = new Map<string, Aircraft3DMeshData>();
  private posLoc = -1;
  private normLoc = -1;
  private spreadLoc = -1;
  private u = {} as Record<UniformName, WebGLUniformLocation | null>;
  private stencilRef = 0;

  constructor(canvas: HTMLCanvasElement) {
    const attrs: WebGLContextAttributes = {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      stencil: true,
    };
    const gl: WebGLRenderingContext | null =
      canvas.getContext("webgl2", {
        ...attrs,
        powerPreference: "high-performance",
      }) || canvas.getContext("webgl", attrs);
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }

    this.gl = gl;
    this.program = program;
    this.posLoc = gl.getAttribLocation(program, "a_position");
    this.normLoc = gl.getAttribLocation(program, "a_normal");
    this.spreadLoc = gl.getAttribLocation(program, "a_spread");
    for (const name of UNIFORM_NAMES) {
      this.u[name] = gl.getUniformLocation(program, name);
    }
  }

  get available(): boolean {
    return Boolean(this.gl && this.program);
  }

  private getGpuBuffers(mesh: Aircraft3DMeshData): GpuMeshBuffers | null {
    const gl = this.gl;
    if (!gl) return null;
    const cached = this.buffers.get(mesh);
    if (cached) return cached;

    const posBuf = gl.createBuffer();
    const normBuf = gl.createBuffer();
    const spreadBuf = mesh.spread ? gl.createBuffer() : null;
    const idxBuf = gl.createBuffer();
    if (!posBuf || !normBuf || !idxBuf || (mesh.spread && !spreadBuf)) return null;

    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);

    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);

    if (spreadBuf && mesh.spread) {
      gl.bindBuffer(gl.ARRAY_BUFFER, spreadBuf);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.spread, gl.STATIC_DRAW);
    }

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    const entry: GpuMeshBuffers = {
      posBuf,
      normBuf,
      spreadBuf,
      idxBuf,
      indexCount: mesh.indices.length,
      indexType:
        mesh.indexType === "uint32" ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    };
    this.buffers.set(mesh, entry);
    return entry;
  }

  private getMaskTexture(mask: HelicopterRotorMask): WebGLTexture | null {
    const gl = this.gl;
    if (!gl) return null;
    const cached = this.maskTextures.get(mask);
    if (cached) return cached;
    const tex = gl.createTexture();
    if (!tex) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.LUMINANCE,
      mask.size,
      mask.size,
      0,
      gl.LUMINANCE,
      gl.UNSIGNED_BYTE,
      mask.data,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.maskTextures.set(mask, tex);
    return tex;
  }

  private rotorMesh(key: string, create: () => Aircraft3DMeshData) {
    let mesh = this.rotorMeshes.get(key);
    if (!mesh) {
      mesh = create();
      this.rotorMeshes.set(key, mesh);
    }
    return mesh;
  }

  /** Bind a mesh's vertex streams; returns its draw parameters. */
  private bindMesh(mesh: Aircraft3DMeshData): GpuMeshBuffers | null {
    const gl = this.gl;
    if (!gl) return null;
    const gpu = this.getGpuBuffers(mesh);
    if (!gpu) return null;

    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.posBuf);
    gl.enableVertexAttribArray(this.posLoc);
    gl.vertexAttribPointer(this.posLoc, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.normBuf);
    gl.enableVertexAttribArray(this.normLoc);
    gl.vertexAttribPointer(this.normLoc, 3, gl.FLOAT, false, 0, 0);

    if (this.spreadLoc >= 0) {
      if (gpu.spreadBuf) {
        gl.bindBuffer(gl.ARRAY_BUFFER, gpu.spreadBuf);
        gl.enableVertexAttribArray(this.spreadLoc);
        gl.vertexAttribPointer(this.spreadLoc, 2, gl.FLOAT, false, 0, 0);
      } else {
        gl.disableVertexAttribArray(this.spreadLoc);
        gl.vertexAttrib2f(this.spreadLoc, 0, 0);
      }
    }

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gpu.idxBuf);
    return gpu;
  }

  private draw(gpu: GpuMeshBuffers) {
    this.gl?.drawElements(this.gl.TRIANGLES, gpu.indexCount, gpu.indexType, 0);
  }

  // A fresh stencil value per translucent pass: every pixel is blended once,
  // so overlapping caps and walls of one mesh never darken a shadow or rotor disc.
  private beginFlatPass(color: Rgba, alpha: number, depthBias: number) {
    const gl = this.gl;
    if (!gl) return;
    if (this.stencilRef >= 255) {
      gl.clear(gl.STENCIL_BUFFER_BIT);
      this.stencilRef = 0;
    }
    this.stencilRef += 1;
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.NOTEQUAL, this.stencilRef, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.depthMask(false);
    gl.uniform1f(this.u.u_flat, 1);
    gl.uniform1f(this.u.u_depthBias, depthBias);
    gl.uniform4f(this.u.u_color, color[0], color[1], color[2], color[3] * alpha);
  }

  private endFlatPass() {
    const gl = this.gl;
    if (!gl) return;
    gl.disable(gl.STENCIL_TEST);
    gl.depthMask(true);
    gl.uniform1f(this.u.u_flat, 0);
    gl.uniform1f(this.u.u_depthBias, 0);
  }

  clear() {
    const gl = this.gl;
    if (!gl) return;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    this.stencilRef = 0;
  }

  render(
    items: Aircraft3DRenderItem[],
    viewportWidthCss: number,
    viewportHeightCss: number,
    nowMs: number,
    look: AircraftModelLook,
    sun: SunPosition | null,
  ) {
    const gl = this.gl;
    if (!gl || !this.program) return;

    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    this.clear();

    if (!items.length) return;

    const u = this.u;
    gl.useProgram(this.program);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform2f(u.u_viewport, viewportWidthCss, viewportHeightCss);
    gl.uniform3f(u.u_lightDir, look.lightDir[0], look.lightDir[1], look.lightDir[2]);
    gl.uniform4f(u.u_shade, look.ambient, look.key, look.wrap, look.spec);
    gl.uniform2f(u.u_tone, look.gradient, look.floor);
    gl.uniform1f(u.u_isDark, look.dark ? 1 : 0);
    gl.uniform3f(u.u_localOffset, 0, 0, 0);
    gl.uniform1f(u.u_rotorSpin, 0);
    gl.uniform1f(u.u_extrude, 0);
    gl.uniform1f(u.u_depthBias, 0);
    gl.uniform1f(u.u_flat, 0);
    gl.uniform1f(u.u_sweep, 0);
    gl.uniform1f(u.u_maskThreshold, MASK_BODY_THRESHOLD);
    gl.uniform1i(u.u_mask, 0);
    gl.activeTexture(gl.TEXTURE0);

    const spinTimeRad = resolveRotorSpinRad(nowMs);

    for (const item of items) {
      const gpu = this.bindMesh(item.mesh);
      if (!gpu) continue;
      const rot = buildAttitudeMatrix3(
        item.headingDeg,
        item.bankDeg,
        item.pitchDeg,
      );
      gl.uniformMatrix3fv(u.u_rot, false, rot);

      const mask = item.mesh.rotorMask;
      const maskTex = mask ? this.getMaskTexture(mask) : null;
      if (mask && maskTex) {
        gl.bindTexture(gl.TEXTURE_2D, maskTex);
        gl.uniform1f(u.u_useMask, 1);
        gl.uniform3f(u.u_maskRect, mask.minX, mask.minY, mask.span);
      } else {
        gl.uniform1f(u.u_useMask, 0);
      }

      // 1. Cast shadow, thrown away from the sun. Soft edges are flat rings
      // of the silhouette pushed outwards (no blur); higher planes get wider
      // rings, and a selected plane floats higher with a deeper penumbra.
      const shadow = resolveAircraftShadow(look, item.selected);
      const cast = resolveAircraftCastShadow(sun, item.altitudeFt, item.onGround, shadow.lift);
      const alpha = shadow.alpha * cast.alpha;
      if (alpha >= MIN_SHADOW_ALPHA) {
        gl.uniform2f(u.u_center, item.x + cast.x, item.y + cast.y);
        gl.uniform1f(u.u_scale, item.sizePx * (item.onGround ? 1 : 0.96));
        const penumbraPx = AIRCRAFT_SHADOW_BLUR_PX[cast.blur] + shadow.spreadPx;
        const outer =
          cast.blur > 0 || shadow.spreadPx > 0
            ? alpha * OUTER_RING_SHARE + shadow.spreadAlpha * cast.alpha
            : 0;
        const inner = cast.blur >= 2 ? alpha * INNER_RING_SHARE : 0;
        const core = Math.max(
          alpha * OUTER_RING_SHARE,
          1 - (1 - alpha) / ((1 - outer) * (1 - inner)),
        );
        const sizeNorm = Math.max(1, item.sizePx);
        if (outer > 0) {
          gl.uniform1f(u.u_maskThreshold, MASK_SPREAD_THRESHOLD);
          gl.uniform1f(u.u_extrude, penumbraPx / sizeNorm);
          this.beginFlatPass(SHADOW_BLACK, outer * item.opacity, SHADOW_DEPTH_BIAS);
          this.draw(gpu);
          this.endFlatPass();
          if (inner > 0) {
            gl.uniform1f(u.u_extrude, penumbraPx / 2 / sizeNorm);
            this.beginFlatPass(SHADOW_BLACK, inner * item.opacity, SHADOW_DEPTH_BIAS);
            this.draw(gpu);
            this.endFlatPass();
          }
          gl.uniform1f(u.u_extrude, 0);
          gl.uniform1f(u.u_maskThreshold, MASK_BODY_THRESHOLD);
        }
        this.beginFlatPass(SHADOW_BLACK, core * item.opacity, SHADOW_DEPTH_BIAS);
        this.draw(gpu);
        this.endFlatPass();
      }

      // 2. Painted airframe (selection emphasizes the body itself, never the shadow)
      const bodyScale = item.sizePx * (item.selected ? look.selectedScale : 1);
      gl.uniform2f(u.u_center, item.x, item.y);
      gl.uniform1f(u.u_scale, bodyScale);
      const albedo = item.selected ? look.selectedAlbedo : look.albedo[item.tone];
      gl.uniform4f(u.u_color, albedo[0], albedo[1], albedo[2], item.opacity);
      this.draw(gpu);

      // 3. Helicopter rotor, mounted in the local 3D frame
      const rotorMounts = mask?.mounts ?? getHelicopterRotorMounts(item.iconName);
      if (rotorMounts) {
        gl.uniform1f(u.u_useMask, 0);
        for (const mount of rotorMounts) {
          gl.uniform3f(u.u_localOffset, mount.x, mount.y, mount.z);
          if (item.spinning) {
            // Turning rotor: a swept disc whose blurred blades visibly rotate
            const disc = this.bindMesh(
              this.rotorMesh(`disc:${mount.radius.toFixed(3)}`, () =>
                createHelicopterRotorDiscMesh(mount.radius),
              ),
            );
            if (disc) {
              gl.uniform1f(u.u_rotorSpin, spinTimeRad * mount.direction);
              gl.uniform1f(u.u_sweep, 1);
              gl.uniform1f(u.u_sweepDir, mount.direction);
              gl.uniform1f(u.u_rotorRadius, mount.radius);
              this.beginFlatPass(look.rotorDisc, item.opacity, 0);
              this.draw(disc);
              this.endFlatPass();
              gl.uniform1f(u.u_sweep, 0);
              gl.uniform1f(u.u_rotorSpin, 0);
            }
          } else {
            // Parked rotor: still blades
            const blades = this.bindMesh(
              this.rotorMesh(`${mount.blades}:${mount.radius.toFixed(3)}`, () =>
                createHelicopterRotorMesh(mount.blades, mount.radius),
              ),
            );
            if (blades) {
              gl.uniform1f(u.u_rotorSpin, PARKED_ROTOR_RAD);
              this.beginFlatPass(look.rotorBlade, item.opacity, 0);
              this.draw(blades);
              this.endFlatPass();
              gl.uniform1f(u.u_rotorSpin, 0);
            }
          }
        }
        gl.uniform3f(u.u_localOffset, 0, 0, 0);
      }
    }
  }

  dispose() {
    if (this.gl && this.program) {
      this.gl.deleteProgram(this.program);
    }
    this.program = null;
    this.gl = null;
  }
}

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

  // 27-degree isometric studio tilt for projection only. Keep v_normal and
  // v_screen in true world map space (+X East, +Y North, +Z Up) so sunlight,
  // shadow side, and ground cast shadow align 100% with real sun azimuth/elevation.
  const float tilt = 0.48;
  float ct = cos(tilt);
  float st = sin(tilt);
  vec3 tilted = vec3(rp.x, rp.y * ct + rp.z * st, -rp.y * st + rp.z * ct);

  // Project onto 2D viewport pixel space (Y flipped for canvas top-down origin)
  vec2 pixelPos = u_center + vec2(tilted.x, -tilted.y) * u_scale;
  vec2 clip = (pixelPos / max(u_viewport, vec2(1.0))) * 2.0 - 1.0;
  clip.y = -clip.y;

  // Depth buffer mapping (shadow passes sit behind the body)
  float depth = clamp(0.5 - tilted.z * 0.35 + u_depthBias, 0.02, 0.98);
  gl_Position = vec4(clip, depth, 1.0);
  v_normal = rn;
  v_screen = rp.xy;
}
`;

// Physically grounded aerial sunlight + sky-dome shading aligned with the real
// sun azimuth/elevation, with analytical fuselage/tail self-shadowing onto wings.
const FRAGMENT_SHADER_SRC = `
precision highp float;

uniform vec4 u_color;
uniform float u_flat;
uniform float u_sweep;
uniform float u_sweepDir;
uniform float u_rotorRadius;
uniform vec3 u_lightDir;
uniform vec3 u_localLightDir;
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

// World-space view vector for the 0.48 rad X-tilt aerial camera (looking from slightly South down onto the map)
const vec3 WORLD_VIEW_DIR = vec3(0.0, -0.461779, 0.886995);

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
  vec3 halfVec = normalize(u_lightDir + WORLD_VIEW_DIR);
  float specPow = u_isDark > 0.5 ? 18.0 : 32.0;
  float spec = pow(max(dot(n, halfVec), 0.0), specPow) * u_shade.w;
  float falloff = dot(v_screen, normalize(u_lightDir.xy + vec2(1e-5, 0.0))) * 2.0 * u_tone.x;

  // Analytical ray-traced self-shadowing in local airframe coordinates
  // (matches physical Cycles reference: fuselage casts shadow onto leeward wing,
  // vertical tail fin casts shadow onto leeward horizontal stabilizer).
  float selfShadow = 1.0;
  if (u_isDark <= 0.5 && u_localLightDir.z > 0.08 && abs(u_localLightDir.x) > 0.05) {
    if (v_local.x * u_localLightDir.x < 0.0) {
      float t = -v_local.x / u_localLightDir.x;
      float yHit = v_local.y + t * u_localLightDir.y;
      float zHit = v_localZ + t * u_localLightDir.z;

      // 1. Fuselage cylinder shadow across leeward wing root (GLB fuse crown Z ≈ 0.072)
      float wingZone = smoothstep(0.036, 0.058, abs(v_local.x)) * (1.0 - smoothstep(0.022, 0.044, v_localZ));
      float inFuseY = smoothstep(-0.48, -0.38, yHit) * (1.0 - smoothstep(0.36, 0.46, yHit));
      float inFuseZ = 1.0 - smoothstep(0.054, 0.082, zHit);
      float fuseShadow = wingZone * inFuseY * inFuseZ;

      // 2. Vertical tail fin shadow across leeward horizontal stabilizer (GLB tail Z ≈ 0.140)
      float aftZone = smoothstep(0.012, 0.026, abs(v_local.x)) * (1.0 - smoothstep(0.036, 0.062, v_localZ));
      float tailTop = mix(0.142, 0.068, clamp((yHit + 0.46) / 0.22, 0.0, 1.0));
      float inTailY = smoothstep(-0.49, -0.44, yHit) * (1.0 - smoothstep(-0.26, -0.21, yHit));
      float inTailZ = 1.0 - smoothstep(tailTop - 0.014, tailTop + 0.014, zHit);
      float tailShadow = aftZone * inTailY * inTailZ;

      selfShadow = 1.0 - 0.72 * clamp(max(fuseShadow, tailShadow), 0.0, 1.0);
    }
  }

  // Monochrome miniature micro-structure (neutral grayscale only, zero draw-call cost):
  float ax = abs(v_local.x);
  // 1. Cockpit windshield visor on forward dorsal nose
  float cockpitMask =
    smoothstep(0.22, 0.26, v_local.y) *
    (1.0 - smoothstep(0.34, 0.385, v_local.y)) *
    (1.0 - smoothstep(0.048, 0.08, ax)) *
    smoothstep(0.01, 0.032, v_localZ);

  // 2. Twin-engine / inner wing-root metallic shadow recess
  float rootMask =
    smoothstep(0.048, 0.078, ax) *
    (1.0 - smoothstep(0.18, 0.23, ax)) *
    smoothstep(-0.14, -0.05, v_local.y) *
    (1.0 - smoothstep(0.09, 0.17, v_local.y)) *
    (1.0 - smoothstep(0.018, 0.042, v_localZ));

  // 3. Anodized graphite-slate vertical tail fin (monochrome airline tail anchor:
  //    keeps small daylight aircraft legible over flat plains and distinguishes nose vs tail)
  float tailFinMask =
    (1.0 - smoothstep(-0.22, -0.17, v_local.y)) *
    (1.0 - smoothstep(0.024, 0.048, ax)) *
    smoothstep(0.034, 0.062, v_localZ);

  // 4. Subtle brushed-titanium wingtip tonal anchor for crisp wing geometry over bright plains
  float wingtipMask =
    smoothstep(0.35, 0.44, ax) *
    (1.0 - smoothstep(0.025, 0.05, v_localZ));

  vec3 litRgb;
  if (u_isDark > 0.5) {
    float shade = clamp(u_shade.x + u_shade.y * diffuse + spec + falloff, u_tone.y, 1.16);
    float rim = pow(1.0 - clamp(dot(n, WORLD_VIEW_DIR), 0.0, 1.0), 2.2);
    shade = min(1.18, shade + 0.24 * rim);
    shade *= mix(1.0, 0.48, cockpitMask);
    shade *= mix(1.0, 0.90, rootMask);
    litRgb = u_color.rgb * shade;
  } else {
    // Atmospheric aerial daylight shading: light/deep neutral-gray airframe
    // refracted through Rayleigh sky scatter so sunlit surfaces read crisp pale
    // ice-blue silver (catching luminous white specular ridges) while shaded
    // flanks and self-shadowed wing roots shift into deep atmospheric steel-blue.
    float horizDiffuse = clamp((max(u_lightDir.z, 0.30) + u_shade.z) / (1.0 + u_shade.z), 0.35, 1.0);
    float sunGain = (0.82 / horizDiffuse);
    float directSun = diffuse * selfShadow;
    float skyHemi = mix(0.56, 1.0, clamp(n.z * 0.5 + 0.5, 0.0, 1.0));
    vec3 skyFill = vec3(0.24, 0.42, 0.68) * (u_shade.x * skyHemi);
    vec3 sunLight = vec3(0.95, 1.00, 1.07) * (sunGain * directSun + falloff * 0.50);
    vec3 specGlint = vec3(1.0, 1.0, 1.0) * (spec * selfShadow);
    vec3 totalLight = max(
      skyFill + sunLight + specGlint,
      vec3(u_tone.y * 0.56, u_tone.y * 0.76, u_tone.y * 1.08)
    );
    totalLight *= mix(1.0, 0.16, cockpitMask);
    totalLight *= mix(1.0, 0.66, rootMask);
    totalLight *= mix(1.0, 0.42, tailFinMask);
    totalLight *= mix(1.0, 0.80, wingtipMask);
    litRgb = u_color.rgb * totalLight;
  }

  gl_FragColor = vec4(min(litRgb, vec3(1.0)) * u_color.a, u_color.a);
}
`;

const SHADOW_DEPTH_BIAS = 0.18;
const DAY_SHADOW_COLOR: Rgba = [0.09, 0.16, 0.28, 1];
const PARKED_ROTOR_RAD = 0.35;

const LIGHT_SCRATCH_ROT = new Float32Array(9);
const RENDER_SCRATCH_ROT = new Float32Array(9);
const BEACON_LOCAL_ANCHOR: [number, number, number] = [0, 0.02, 0.075];

/**
 * Writes column-major 3x3 rotation matrix: Rz(-heading) * Ry(bank) * Rx(pitch)
 * into a pre-allocated Float32Array(9) to eliminate per-aircraft GC churn.
 * Airframe local axes: +Y = Nose (North at heading 0°), +X = Right Wing, +Z = Up.
 */
function fillAttitudeMatrix3(
  out: Float32Array,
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

  // R = Rz(h) * Ry(r) * Rx(p) in WebGL column-major order
  out[0] = ch * cr;
  out[1] = sh * cr;
  out[2] = -sr;
  out[3] = ch * sr * sp - sh * cp;
  out[4] = sh * sr * sp + ch * cp;
  out[5] = cr * sp;
  out[6] = ch * sr * cp + sh * sp;
  out[7] = sh * sr * cp - ch * sp;
  out[8] = cr * cp;
  return out;
}

const AIRCRAFT_3D_TILT_RAD = 0.48;
const AIRCRAFT_3D_TILT_COS = Math.cos(AIRCRAFT_3D_TILT_RAD);
const AIRCRAFT_3D_TILT_SIN = Math.sin(AIRCRAFT_3D_TILT_RAD);

function project3DLocalInto(
  out: [number, number],
  px: number,
  py: number,
  pz: number,
  rot: Float32Array,
  centerX: number,
  centerY: number,
  scale: number,
): [number, number] {
  const rx = rot[0] * px + rot[3] * py + rot[6] * pz;
  const ry = rot[1] * px + rot[4] * py + rot[7] * pz;
  const rz = rot[2] * px + rot[5] * py + rot[8] * pz;
  const ty = ry * AIRCRAFT_3D_TILT_COS + rz * AIRCRAFT_3D_TILT_SIN;
  out[0] = centerX + rx * scale;
  out[1] = centerY - ty * scale;
  return out;
}

const LIGHT_SPRITE_PX = 32;
const navLightSpriteCache = new Map<string, HTMLCanvasElement | null>();

function getNavLightSprite(
  coreColor: string,
  haloRgb: string,
  isDark: boolean,
): HTMLCanvasElement | null {
  const key = `${isDark ? 1 : 0}|${coreColor}|${haloRgb}`;
  const cached = navLightSpriteCache.get(key);
  if (cached !== undefined) return cached;
  if (typeof document === "undefined") {
    navLightSpriteCache.set(key, null);
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = LIGHT_SPRITE_PX;
  canvas.height = LIGHT_SPRITE_PX;
  const gctx = canvas.getContext("2d");
  if (!gctx) {
    navLightSpriteCache.set(key, null);
    return null;
  }
  const half = LIGHT_SPRITE_PX / 2;
  const grad = gctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `rgba(${haloRgb}, ${isDark ? 0.92 : 0.52})`);
  grad.addColorStop(0.42, `rgba(${haloRgb}, ${isDark ? 0.36 : 0.16})`);
  grad.addColorStop(1, `rgba(${haloRgb}, 0)`);
  gctx.fillStyle = grad;
  gctx.beginPath();
  gctx.arc(half, half, half, 0, Math.PI * 2);
  gctx.fill();

  const coreR = half * (isDark ? 1.35 / 4.4 : 1.25 / 2.8);
  gctx.fillStyle = coreColor;
  gctx.beginPath();
  gctx.arc(half, half, coreR, 0, Math.PI * 2);
  gctx.fill();

  navLightSpriteCache.set(key, canvas);
  return canvas;
}

const CONTRAIL_SPRITE_W = 64;
const CONTRAIL_SPRITE_H = 16;
const contrailSpriteCache = new Map<boolean, HTMLCanvasElement | null>();

function getContrailSprite(isDark: boolean): HTMLCanvasElement | null {
  const cached = contrailSpriteCache.get(isDark);
  if (cached !== undefined) return cached;
  if (typeof document === "undefined") {
    contrailSpriteCache.set(isDark, null);
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = CONTRAIL_SPRITE_W;
  canvas.height = CONTRAIL_SPRITE_H;
  const gctx = canvas.getContext("2d");
  if (!gctx) {
    contrailSpriteCache.set(isDark, null);
    return null;
  }
  const rgb = isDark ? "235, 240, 248" : "255, 255, 255";
  const cy = CONTRAIL_SPRITE_H / 2;
  const grad = gctx.createLinearGradient(0, cy, CONTRAIL_SPRITE_W, cy);
  grad.addColorStop(0, `rgba(${rgb}, 1)`);
  grad.addColorStop(0.55, `rgba(${rgb}, 0.45)`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);
  gctx.strokeStyle = grad;
  gctx.lineCap = "round";
  gctx.lineWidth = CONTRAIL_SPRITE_H * 0.55;
  gctx.beginPath();
  gctx.moveTo(CONTRAIL_SPRITE_H * 0.35, cy);
  gctx.lineTo(CONTRAIL_SPRITE_W - 2, cy);
  gctx.stroke();

  contrailSpriteCache.set(isDark, canvas);
  return canvas;
}

const SCRATCH_APEX: [number, number] = [0, 0];
const SCRATCH_TIP: [number, number] = [0, 0];
const SCRATCH_EDGE: [number, number] = [0, 0];
const SCRATCH_NOSE: [number, number] = [0, 0];
const SCRATCH_PORT: [number, number] = [0, 0];
const SCRATCH_STARBOARD: [number, number] = [0, 0];
const SCRATCH_BEACON: [number, number] = [0, 0];
const SCRATCH_EDGE_VEC: [number, number] = [0, 0];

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
  if (alpha <= 0.01) return;
  const haloR = (isDark ? 4.4 : 2.8) * scaleFactor;
  const sprite = getNavLightSprite(coreColor, haloRgb, isDark);
  if (sprite) {
    ctx.globalAlpha = alpha;
    const size = haloR * 2;
    ctx.drawImage(sprite, x - haloR, y - haloR, size, size);
    return;
  }
  ctx.globalAlpha = 1;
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

  const rot = fillAttitudeMatrix3(
    LIGHT_SCRATCH_ROT,
    item.headingDeg,
    item.bankDeg,
    item.pitchDeg,
  );
  const scaleFactor = Math.max(0.75, Math.min(1.4, item.sizePx / 30));
  const prevAlpha = ctx.globalAlpha;
  const prevComposite = ctx.globalCompositeOperation;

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
    const plumeSprite = getContrailSprite(isDark);
    if (plumeSprite) {
      const backAngle = Math.atan2(backY, backX);
      const plumeHeight = Math.max(2.2, contrail.widthPx * 1.9);
      ctx.globalAlpha = contrail.alpha;
      for (let s = -1; s <= 1; s += 2) {
        const sx = layerX + backX * startOffset + rightX * contrail.wingSpreadPx * s;
        const sy = layerY + backY * startOffset + rightY * contrail.wingSpreadPx * s;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(backAngle);
        ctx.drawImage(
          plumeSprite,
          0,
          -plumeHeight * 0.5,
          contrail.lengthPx,
          plumeHeight,
        );
        ctx.restore();
      }
    } else {
      const plumeRgb = isDark ? "235, 240, 248" : "255, 255, 255";
      ctx.lineCap = "round";
      ctx.lineWidth = contrail.widthPx;
      for (let s = -1; s <= 1; s += 2) {
        const sx = layerX + backX * startOffset + rightX * contrail.wingSpreadPx * s;
        const sy = layerY + backY * startOffset + rightY * contrail.wingSpreadPx * s;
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
    project3DLocalInto(SCRATCH_APEX, nose[0], nose[1], z, rot, layerX, layerY, item.sizePx);
    project3DLocalInto(SCRATCH_TIP, nose[0], nose[1] + reach, z, rot, layerX, layerY, item.sizePx);
    project3DLocalInto(SCRATCH_EDGE, nose[0] + halfExtent, nose[1], z, rot, layerX, layerY, item.sizePx);
    SCRATCH_EDGE_VEC[0] = SCRATCH_EDGE[0] - SCRATCH_APEX[0];
    SCRATCH_EDGE_VEC[1] = SCRATCH_EDGE[1] - SCRATCH_APEX[1];
    drawHeadlight(
      ctx,
      headlightSprite,
      SCRATCH_APEX,
      SCRATCH_TIP,
      SCRATCH_EDGE_VEC,
      resolveHeadlightAlpha(headlightMode, isDark, item.opacity),
    );

    project3DLocalInto(SCRATCH_NOSE, nose[0], nose[1], nose[2], rot, layerX, layerY, item.sizePx);
    drawNavLightDot(
      ctx,
      SCRATCH_NOSE[0],
      SCRATCH_NOSE[1],
      isDark ? "#fff9e6" : "#f5b544",
      isDark ? "255, 248, 220" : "245, 180, 48",
      scaleFactor * 0.7,
      isDark,
      item.opacity * (headlightMode === "landing" ? 0.7 : 0.55),
    );
  }

  // 2. Wingtip navigation lights: Port (left, -X) = Red, Starboard (right, +X) = Green
  project3DLocalInto(
    SCRATCH_PORT,
    anchors.portTip[0],
    anchors.portTip[1],
    anchors.portTip[2],
    rot,
    layerX,
    layerY,
    item.sizePx,
  );
  project3DLocalInto(
    SCRATCH_STARBOARD,
    anchors.starboardTip[0],
    anchors.starboardTip[1],
    anchors.starboardTip[2],
    rot,
    layerX,
    layerY,
    item.sizePx,
  );

  drawNavLightDot(
    ctx,
    SCRATCH_PORT[0],
    SCRATCH_PORT[1],
    isDark ? "#ff5247" : "#e53935",
    "255, 59, 48",
    scaleFactor,
    isDark,
    item.opacity * navLightAlpha,
  );
  drawNavLightDot(
    ctx,
    SCRATCH_STARBOARD[0],
    SCRATCH_STARBOARD[1],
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
    project3DLocalInto(
      SCRATCH_BEACON,
      BEACON_LOCAL_ANCHOR[0],
      BEACON_LOCAL_ANCHOR[1],
      BEACON_LOCAL_ANCHOR[2],
      rot,
      layerX,
      layerY,
      item.sizePx,
    );
    const beaconAlpha =
      item.opacity * beaconIntensity * (isDark ? 0.85 : 0.42);
    drawNavLightDot(
      ctx,
      SCRATCH_BEACON[0],
      SCRATCH_BEACON[1],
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
      SCRATCH_PORT[0],
      SCRATCH_PORT[1],
      "#ffffff",
      "255, 255, 255",
      strobeScale,
      isDark,
      strobeAlpha,
    );
    drawNavLightDot(
      ctx,
      SCRATCH_STARBOARD[0],
      SCRATCH_STARBOARD[1],
      "#ffffff",
      "255, 255, 255",
      strobeScale,
      isDark,
      strobeAlpha,
    );
  }

  ctx.globalCompositeOperation = prevComposite;
  ctx.globalAlpha = prevAlpha;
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
  | "u_localLightDir"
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
  "u_localLightDir",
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
// Penumbra ring share of the shadow's own alpha; core is solved so the overlap
// of outer + core reads cleanly at the target alpha with at most 2 passes.
const OUTER_RING_SHARE = 0.34;

export class Aircraft3DRenderer {
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private buffers = new WeakMap<Aircraft3DMeshData, GpuMeshBuffers>();
  private ownedBuffers: WebGLBuffer[] = [];
  private maskTextures = new WeakMap<HelicopterRotorMask, WebGLTexture>();
  private ownedTextures: WebGLTexture[] = [];
  private rotorMeshes = new Map<string, Aircraft3DMeshData>();
  private meshGroups = new Map<Aircraft3DMeshData, Aircraft3DRenderItem[]>();
  private selectedItems: Aircraft3DRenderItem[] = [];
  private posLoc = -1;
  private normLoc = -1;
  private spreadLoc = -1;
  private u = {} as Record<UniformName, WebGLUniformLocation | null>;
  private stencilRef = 0;
  private boundMesh: Aircraft3DMeshData | null = null;
  private boundGpu: GpuMeshBuffers | null = null;
  private flatPassActive = false;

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
    this.ownedBuffers.push(posBuf, normBuf, idxBuf);
    if (spreadBuf) this.ownedBuffers.push(spreadBuf);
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
    this.ownedTextures.push(tex);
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

  /** Bind a mesh's vertex streams only when switching meshes. */
  private bindMesh(mesh: Aircraft3DMeshData): GpuMeshBuffers | null {
    if (this.boundMesh === mesh && this.boundGpu) {
      return this.boundGpu;
    }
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
    this.boundMesh = mesh;
    this.boundGpu = gpu;
    return gpu;
  }

  private draw(gpu: GpuMeshBuffers) {
    this.gl?.drawElements(this.gl.TRIANGLES, gpu.indexCount, gpu.indexType, 0);
  }

  // A fresh stencil value per translucent pass: every pixel is blended once,
  // so overlapping caps and walls of one mesh never darken a shadow or rotor disc.
  // Keeps STENCIL_TEST / depthMask state sticky across consecutive flat passes.
  private beginFlatPass(color: Rgba, alpha: number, depthBias: number) {
    const gl = this.gl;
    if (!gl) return;
    if (this.stencilRef >= 255) {
      gl.clear(gl.STENCIL_BUFFER_BIT);
      this.stencilRef = 0;
    }
    this.stencilRef += 1;
    if (!this.flatPassActive) {
      gl.enable(gl.STENCIL_TEST);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      gl.depthMask(false);
      gl.uniform1f(this.u.u_flat, 1);
      this.flatPassActive = true;
    }
    gl.stencilFunc(gl.NOTEQUAL, this.stencilRef, 0xff);
    gl.uniform1f(this.u.u_depthBias, depthBias);
    gl.uniform4f(this.u.u_color, color[0], color[1], color[2], color[3] * alpha);
  }

  private endFlatPass() {
    const gl = this.gl;
    if (!gl || !this.flatPassActive) return;
    gl.disable(gl.STENCIL_TEST);
    gl.depthMask(true);
    gl.uniform1f(this.u.u_flat, 0);
    gl.uniform1f(this.u.u_depthBias, 0);
    this.flatPassActive = false;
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
    interacting = false,
  ) {
    const gl = this.gl;
    if (!gl || !this.program) return;

    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    this.clear();

    if (!items.length) return;

    const u = this.u;
    this.boundMesh = null;
    this.boundGpu = null;
    this.flatPassActive = false;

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
    gl.uniform1f(u.u_useMask, 0);
    gl.activeTexture(gl.TEXTURE0);

    const spinTimeRad = resolveRotorSpinRad(nowMs);
    const shadowColor = look.dark ? SHADOW_BLACK : DAY_SHADOW_COLOR;
    let boundMaskTex: WebGLTexture | null = null;
    let maskEnabled = false;

    // Group unselected aircraft by mesh so bindMesh() runs once per aircraft type
    // instead of once per plane; draw selected/focal aircraft last on top.
    this.meshGroups.clear();
    this.selectedItems.length = 0;
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (it.selected) {
        this.selectedItems.push(it);
        continue;
      }
      let group = this.meshGroups.get(it.mesh);
      if (!group) {
        group = [];
        this.meshGroups.set(it.mesh, group);
      }
      group.push(it);
    }

    const renderItem = (item: Aircraft3DRenderItem) => {
      const gpu = this.bindMesh(item.mesh);
      if (!gpu) return;
      const rot = fillAttitudeMatrix3(
        RENDER_SCRATCH_ROT,
        item.headingDeg,
        item.bankDeg,
        item.pitchDeg,
      );
      gl.uniformMatrix3fv(u.u_rot, false, rot);
      // Transform world sun direction into local airframe space via transpose(rot)
      // (rot is column-major orthonormal, so columns are local X/Y/Z axes in world space).
      const lx =
        rot[0] * look.lightDir[0] +
        rot[1] * look.lightDir[1] +
        rot[2] * look.lightDir[2];
      const ly =
        rot[3] * look.lightDir[0] +
        rot[4] * look.lightDir[1] +
        rot[5] * look.lightDir[2];
      const lz =
        rot[6] * look.lightDir[0] +
        rot[7] * look.lightDir[1] +
        rot[8] * look.lightDir[2];
      gl.uniform3f(u.u_localLightDir, lx, ly, lz);

      const mask = item.mesh.rotorMask;
      const maskTex = mask ? this.getMaskTexture(mask) : null;
      if (mask && maskTex) {
        if (boundMaskTex !== maskTex) {
          gl.bindTexture(gl.TEXTURE_2D, maskTex);
          boundMaskTex = maskTex;
        }
        if (!maskEnabled) {
          gl.uniform1f(u.u_useMask, 1);
          maskEnabled = true;
        }
        gl.uniform3f(u.u_maskRect, mask.minX, mask.minY, mask.span);
      } else if (maskEnabled) {
        gl.uniform1f(u.u_useMask, 0);
        maskEnabled = false;
      }

      // 1. Cast shadow, thrown away from the sun. Uses at most 2 passes (soft
      // penumbra + core) when idle and 1 clean pass during active pan/zoom.
      const shadow = resolveAircraftShadow(look, item.selected);
      const cast = resolveAircraftCastShadow(sun, item.altitudeFt, item.onGround, shadow.lift);
      const alpha = shadow.alpha * cast.alpha;
      if (alpha >= MIN_SHADOW_ALPHA) {
        gl.uniform2f(u.u_center, item.x + cast.x, item.y + cast.y);
        gl.uniform1f(u.u_scale, item.sizePx * (item.onGround ? 1 : 0.96));
        const penumbraPx = AIRCRAFT_SHADOW_BLUR_PX[cast.blur] + shadow.spreadPx;
        const usePenumbra = !interacting && (cast.blur > 0 || shadow.spreadPx > 0);
        const outer = usePenumbra
          ? alpha * OUTER_RING_SHARE + shadow.spreadAlpha * cast.alpha
          : 0;
        const core = outer > 0
          ? Math.max(alpha * OUTER_RING_SHARE, 1 - (1 - alpha) / (1 - outer))
          : alpha;
        if (outer > 0) {
          const sizeNorm = Math.max(1, item.sizePx);
          gl.uniform1f(u.u_maskThreshold, MASK_SPREAD_THRESHOLD);
          gl.uniform1f(u.u_extrude, penumbraPx / sizeNorm);
          this.beginFlatPass(shadowColor, outer * item.opacity, SHADOW_DEPTH_BIAS);
          this.draw(gpu);
          gl.uniform1f(u.u_extrude, 0);
          gl.uniform1f(u.u_maskThreshold, MASK_BODY_THRESHOLD);
        }
        this.beginFlatPass(shadowColor, core * item.opacity, SHADOW_DEPTH_BIAS);
        this.draw(gpu);
        this.endFlatPass();
      }

      // 2. Painted airframe (pure physical sunlight/skylight + self-shadow, zero outline)
      const bodyScale = item.sizePx * (item.selected ? look.selectedScale : 1);
      gl.uniform2f(u.u_center, item.x, item.y);
      gl.uniform1f(u.u_scale, bodyScale);
      const albedo = item.selected ? look.selectedAlbedo : look.albedo[item.tone];
      gl.uniform4f(u.u_color, albedo[0], albedo[1], albedo[2], item.opacity);
      this.draw(gpu);

      // 3. Helicopter rotor, mounted in the local 3D frame
      const rotorMounts = mask?.mounts ?? getHelicopterRotorMounts(item.iconName);
      if (rotorMounts) {
        if (maskEnabled) {
          gl.uniform1f(u.u_useMask, 0);
          maskEnabled = false;
        }
        for (const mount of rotorMounts) {
          gl.uniform3f(u.u_localOffset, mount.x, mount.y, mount.z);
          if (item.spinning) {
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
    };

    for (const group of this.meshGroups.values()) {
      for (let i = 0; i < group.length; i += 1) {
        renderItem(group[i]);
      }
    }
    for (let i = 0; i < this.selectedItems.length; i += 1) {
      renderItem(this.selectedItems[i]);
    }
    this.meshGroups.clear();
    this.selectedItems.length = 0;
  }

  dispose() {
    const gl = this.gl;
    if (gl) {
      for (let i = 0; i < this.ownedBuffers.length; i += 1) {
        gl.deleteBuffer(this.ownedBuffers[i]);
      }
      for (let i = 0; i < this.ownedTextures.length; i += 1) {
        gl.deleteTexture(this.ownedTextures[i]);
      }
      if (this.program) {
        gl.deleteProgram(this.program);
      }
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
    this.ownedBuffers.length = 0;
    this.ownedTextures.length = 0;
    this.rotorMeshes.clear();
    this.meshGroups.clear();
    this.selectedItems.length = 0;
    this.boundMesh = null;
    this.boundGpu = null;
    this.program = null;
    this.gl = null;
  }
}

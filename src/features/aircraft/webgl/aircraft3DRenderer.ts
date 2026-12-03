import {
  createHelicopterRotorMesh,
  getHelicopterRotorMounts,
  type Aircraft3DMeshData,
} from "./aircraft3DMeshStore";

export type Aircraft3DRenderItem = {
  iconName: string;
  mesh: Aircraft3DMeshData;
  x: number;
  y: number;
  sizePx: number;
  headingDeg: number;
  bankDeg: number;
  pitchDeg: number;
  color: string;
  opacity: number;
  onGround: boolean;
  altitudeFt: number;
  selected: boolean;
};

type GpuMeshBuffers = {
  posBuf: WebGLBuffer;
  normBuf: WebGLBuffer;
  idxBuf: WebGLBuffer;
  indexCount: number;
  indexType: number;
};

const VERTEX_SHADER_SRC = `
precision highp float;

attribute vec3 a_position;
attribute vec3 a_normal;

uniform vec2 u_viewport;
uniform vec2 u_center;
uniform float u_scale;
uniform mat3 u_rot;
uniform vec3 u_localOffset;
uniform float u_rotorSpin;
uniform float u_isShadow;

varying vec3 v_normal;

void main() {
  vec3 p = a_position;
  vec3 n = a_normal;

  // Spin helicopter rotor mesh around local Z before mounting on hub
  if (abs(u_rotorSpin) > 0.0001) {
    float cs = cos(u_rotorSpin);
    float sn = sin(u_rotorSpin);
    p = vec3(p.x * cs - p.y * sn, p.x * sn + p.y * cs, p.z);
    n = vec3(n.x * cs - n.y * sn, n.x * sn + n.y * cs, n.z);
  }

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

  // Depth buffer mapping (keep shadow slightly behind aircraft body)
  float depth = clamp(0.5 - tilted.z * 0.35 + u_isShadow * 0.18, 0.02, 0.98);
  gl_Position = vec4(clip, depth, 1.0);
  v_normal = tiltedN;
}
`;

const FRAGMENT_SHADER_SRC = `
precision highp float;

uniform vec4 u_color;
uniform float u_isShadow;
uniform float u_isRotor;
uniform float u_selected;

varying vec3 v_normal;

void main() {
  if (u_isShadow > 0.5) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, u_color.a);
    return;
  }

  vec3 n = normalize(v_normal);
  vec3 keyDir = normalize(vec3(-0.46, 0.52, 0.72));
  vec3 rimDir = normalize(vec3(0.55, -0.38, 0.74));
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 halfVec = normalize(keyDir + viewDir);

  float key = max(dot(n, keyDir), 0.0);
  float spec = pow(max(dot(n, halfVec), 0.0), 18.0) * 0.28;
  float rim = pow(max(dot(n, rimDir), 0.0), 3.0) * 0.22;
  float hemi = 0.34 + 0.66 * clamp(n.z * 0.5 + 0.5, 0.0, 1.0);

  float shade = clamp(hemi * 0.56 + key * 0.62 + rim + u_selected * 0.12, 0.22, 1.22);
  vec3 lit = clamp(u_color.rgb * shade + vec3(spec), 0.0, 1.0);
  float alpha = u_isRotor > 0.5 ? u_color.a * 0.78 : u_color.a;
  gl_FragColor = vec4(lit, alpha);
}
`;

const colorParseCache = new Map<string, [number, number, number]>();

function parseCssColorRgb(cssColor: string): [number, number, number] {
  const key = String(cssColor || "").trim();
  const cached = colorParseCache.get(key);
  if (cached) return cached;

  let rgb: [number, number, number] = [0.95, 0.96, 0.98];
  if (typeof document !== "undefined") {
    const ctx = document.createElement("canvas").getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#f2f4f7";
      ctx.fillStyle = key;
      const resolved = ctx.fillStyle;
      if (resolved.startsWith("#") && resolved.length === 7) {
        rgb = [
          parseInt(resolved.slice(1, 3), 16) / 255,
          parseInt(resolved.slice(3, 5), 16) / 255,
          parseInt(resolved.slice(5, 7), 16) / 255,
        ];
      } else {
        const match = resolved.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (match) {
          rgb = [
            Number(match[1]) / 255,
            Number(match[2]) / 255,
            Number(match[3]) / 255,
          ];
        }
      }
    }
  }
  colorParseCache.set(key, rgb);
  return rgb;
}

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

export class Aircraft3DRenderer {
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private buffers = new WeakMap<Aircraft3DMeshData, GpuMeshBuffers>();
  private rotorMeshes = new Map<string, Aircraft3DMeshData>();
  private posLoc = -1;
  private normLoc = -1;
  private uViewport: WebGLUniformLocation | null = null;
  private uCenter: WebGLUniformLocation | null = null;
  private uScale: WebGLUniformLocation | null = null;
  private uRot: WebGLUniformLocation | null = null;
  private uLocalOffset: WebGLUniformLocation | null = null;
  private uRotorSpin: WebGLUniformLocation | null = null;
  private uIsShadow: WebGLUniformLocation | null = null;
  private uIsRotor: WebGLUniformLocation | null = null;
  private uSelected: WebGLUniformLocation | null = null;
  private uColor: WebGLUniformLocation | null = null;

  constructor(canvas: HTMLCanvasElement) {
    const gl =
      canvas.getContext("webgl2", {
        alpha: true,
        antialias: true,
        premultipliedAlpha: false,
        powerPreference: "high-performance",
      }) ||
      canvas.getContext("webgl", {
        alpha: true,
        antialias: true,
        premultipliedAlpha: false,
      });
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
    this.uViewport = gl.getUniformLocation(program, "u_viewport");
    this.uCenter = gl.getUniformLocation(program, "u_center");
    this.uScale = gl.getUniformLocation(program, "u_scale");
    this.uRot = gl.getUniformLocation(program, "u_rot");
    this.uLocalOffset = gl.getUniformLocation(program, "u_localOffset");
    this.uRotorSpin = gl.getUniformLocation(program, "u_rotorSpin");
    this.uIsShadow = gl.getUniformLocation(program, "u_isShadow");
    this.uIsRotor = gl.getUniformLocation(program, "u_isRotor");
    this.uSelected = gl.getUniformLocation(program, "u_selected");
    this.uColor = gl.getUniformLocation(program, "u_color");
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
    const idxBuf = gl.createBuffer();
    if (!posBuf || !normBuf || !idxBuf) return null;

    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);

    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    const entry: GpuMeshBuffers = {
      posBuf,
      normBuf,
      idxBuf,
      indexCount: mesh.indices.length,
      indexType:
        mesh.indexType === "uint32" ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    };
    this.buffers.set(mesh, entry);
    return entry;
  }

  private getRotorMesh(blades: number, radius: number): Aircraft3DMeshData {
    const key = `${blades}:${radius.toFixed(2)}`;
    let mesh = this.rotorMeshes.get(key);
    if (!mesh) {
      mesh = createHelicopterRotorMesh(blades, radius);
      this.rotorMeshes.set(key, mesh);
    }
    return mesh;
  }

  private drawMesh(mesh: Aircraft3DMeshData) {
    const gl = this.gl;
    if (!gl) return;
    const gpu = this.getGpuBuffers(mesh);
    if (!gpu) return;

    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.posBuf);
    gl.enableVertexAttribArray(this.posLoc);
    gl.vertexAttribPointer(this.posLoc, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.normBuf);
    gl.enableVertexAttribArray(this.normLoc);
    gl.vertexAttribPointer(this.normLoc, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gpu.idxBuf);
    gl.drawElements(gl.TRIANGLES, gpu.indexCount, gpu.indexType, 0);
  }

  clear() {
    const gl = this.gl;
    if (!gl) return;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  render(
    items: Aircraft3DRenderItem[],
    viewportWidthCss: number,
    viewportHeightCss: number,
    nowMs: number,
  ) {
    const gl = this.gl;
    if (!gl || !this.program) return;

    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (!items.length) return;

    gl.useProgram(this.program);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform2f(this.uViewport, viewportWidthCss, viewportHeightCss);

    const spinTimeRad = (nowMs * 0.001) * 14.5; // ~140 visual RPM (smooth & legible at 60fps)

    for (const item of items) {
      const rot = buildAttitudeMatrix3(
        item.headingDeg,
        item.bankDeg,
        item.pitchDeg,
      );
      const [r, g, b] = parseCssColorRgb(item.color);

      // 1. Subtle ground shadow for airborne aircraft
      if (!item.onGround) {
        const altNorm = Math.min(1, Math.max(0.15, item.altitudeFt / 35000));
        const shadowOffsetX = 2.5 + altNorm * 5.0;
        const shadowOffsetY = 3.5 + altNorm * 6.5;
        gl.depthMask(false);
        gl.uniform2f(this.uCenter, item.x + shadowOffsetX, item.y + shadowOffsetY);
        gl.uniform1f(this.uScale, item.sizePx * 0.96);
        gl.uniformMatrix3fv(this.uRot, false, rot);
        gl.uniform3f(this.uLocalOffset, 0, 0, 0);
        gl.uniform1f(this.uRotorSpin, 0);
        gl.uniform1f(this.uIsShadow, 1);
        gl.uniform1f(this.uIsRotor, 0);
        gl.uniform1f(this.uSelected, 0);
        gl.uniform4f(this.uColor, 0, 0, 0, 0.24 * item.opacity);
        this.drawMesh(item.mesh);
        gl.depthMask(true);
      }

      // 2. Lit 3D airframe
      gl.uniform2f(this.uCenter, item.x, item.y);
      gl.uniform1f(this.uScale, item.sizePx);
      gl.uniformMatrix3fv(this.uRot, false, rot);
      gl.uniform3f(this.uLocalOffset, 0, 0, 0);
      gl.uniform1f(this.uRotorSpin, 0);
      gl.uniform1f(this.uIsShadow, 0);
      gl.uniform1f(this.uIsRotor, 0);
      gl.uniform1f(this.uSelected, item.selected ? 1 : 0);
      gl.uniform4f(this.uColor, r, g, b, item.opacity);
      this.drawMesh(item.mesh);

      // 3. Spinning 3D rotor assembly for helicopters (mounted in local 3D frame)
      const rotorMounts = getHelicopterRotorMounts(item.iconName);
      if (rotorMounts) {
        gl.uniform1f(this.uIsRotor, 1);
        for (const mount of rotorMounts) {
          const rotorMesh = this.getRotorMesh(mount.blades, mount.radius);
          const spin = item.onGround ? 0.35 : spinTimeRad * mount.direction;
          gl.uniform3f(this.uLocalOffset, mount.x, mount.y, mount.z);
          gl.uniform1f(this.uRotorSpin, spin);
          this.drawMesh(rotorMesh);
        }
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

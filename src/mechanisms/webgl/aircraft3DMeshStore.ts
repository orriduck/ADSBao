import {
  buildHelicopterRotorMask,
  type HelicopterRotorMask,
} from "@/mechanisms/webgl/aircraft3DRotorMask";

type Aircraft3DLightAnchors = {
  portTip: [number, number, number];
  starboardTip: [number, number, number];
  noseTip: [number, number, number];
};

export type Aircraft3DMeshData = {
  positions: Float32Array;
  normals: Float32Array;
  /** Per-vertex outward direction in the model's XY plane (shadow penumbra). */
  spread?: Float32Array;
  indices: Uint16Array | Uint32Array;
  indexType: "uint16" | "uint32";
  anchors?: Aircraft3DLightAnchors;
  /** Helicopters: airframe footprint without the baked rotor, plus real hubs. */
  rotorMask?: HelicopterRotorMask;
};

export type RotorMount = {
  x: number;
  y: number;
  z: number;
  radius: number;
  blades: number;
  direction: 1 | -1;
};

const TWO_BLADE_HELIS = new Set(["r44", "uh1", "gyro"]);
const FOUR_BLADE_HELIS = new Set([
  "as32",
  "as65",
  "ec20",
  "ec35",
  "ec45",
  "gazl",
  "h60",
  "h64",
  "lynx",
  "mi24",
  "nh90",
  "s61",
  "tigr",
]);

export function getHelicopterRotorMounts(iconName: string): RotorMount[] | null {
  const key = String(iconName || "").trim().toLowerCase();
  if (!key) return null;
  if (key === "h47") {
    return [
      { x: 0, y: 0.27, z: 0.105, radius: 0.34, blades: 3, direction: 1 },
      { x: 0, y: -0.27, z: 0.115, radius: 0.34, blades: 3, direction: -1 },
    ];
  }
  if (key === "v22") {
    return [
      { x: -0.34, y: 0.04, z: 0.09, radius: 0.25, blades: 3, direction: 1 },
      { x: 0.34, y: 0.04, z: 0.09, radius: 0.25, blades: 3, direction: -1 },
    ];
  }
  if (TWO_BLADE_HELIS.has(key)) {
    return [{ x: 0, y: 0.04, z: 0.11, radius: 0.48, blades: 2, direction: 1 }];
  }
  if (FOUR_BLADE_HELIS.has(key)) {
    return [{ x: 0, y: 0.04, z: 0.11, radius: 0.46, blades: 4, direction: 1 }];
  }
  return null;
}

/**
 * Generates a lightweight 3D helicopter main rotor hub + blades mesh centered
 * at (0, 0, 0) in the XY plane so it can be rotated around Z at any RPM.
 */
export function createHelicopterRotorMesh(
  blades: number,
  radius: number,
): Aircraft3DMeshData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    n: [number, number, number],
  ) => {
    const base = positions.length / 3;
    positions.push(...p0, ...p1, ...p2, ...p3);
    normals.push(...n, ...n, ...n, ...n);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  // Rotor mast + hub cap
  const hubR = 0.042;
  const hubH = 0.022;
  const segs = 8;
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    const base = positions.length / 3;
    positions.push(0, 0, hubH, hubR * c0, hubR * s0, hubH, hubR * c1, hubR * s1, hubH);
    normals.push(0, 0, 1, 0, 0, 1, 0, 0, 1);
    indices.push(base, base + 1, base + 2);
  }

  // Individual swept rotor blades
  const halfW = blades >= 4 ? 0.034 : 0.04;
  const thick = 0.01;
  for (let b = 0; b < blades; b += 1) {
    const angle = (b / blades) * Math.PI * 2;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const tx = -sa * halfW;
    const ty = ca * halfW;
    const r0 = hubR * 0.7;
    const r1 = radius;

    const x0 = ca * r0;
    const y0 = sa * r0;
    const x1 = ca * r1;
    const y1 = sa * r1;

    // Top surface of blade
    pushQuad(
      [x0 - tx, y0 - ty, thick],
      [x1 - tx * 0.75, y1 - ty * 0.75, thick],
      [x1 + tx * 0.75, y1 + ty * 0.75, thick],
      [x0 + tx, y0 + ty, thick],
      [0, 0, 1],
    );
    // Bottom surface of blade
    pushQuad(
      [x0 + tx, y0 + ty, 0],
      [x1 + tx * 0.75, y1 + ty * 0.75, 0],
      [x1 - tx * 0.75, y1 - ty * 0.75, 0],
      [x0 - tx, y0 - ty, 0],
      [0, 0, -1],
    );
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
    indexType: "uint16",
  };
}

/** Flat disc swept by a spinning rotor, slightly below the blades. */
export function createHelicopterRotorDiscMesh(
  radius: number,
  segments = 28,
): Aircraft3DMeshData {
  const positions: number[] = [0, 0, 0.004];
  const normals: number[] = [0, 0, 1];
  const indices: number[] = [];
  for (let i = 0; i < segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    positions.push(Math.cos(a) * radius, Math.sin(a) * radius, 0.004);
    normals.push(0, 0, 1);
    indices.push(0, i + 1, ((i + 1) % segments) + 1);
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
    indexType: "uint16",
  };
}

/**
 * Outward direction of every vertex in the model's XY plane: the summed XY
 * part of the normals of all faces meeting at that position. Side walls point
 * outwards, caps contribute nothing, so silhouette vertices get a clean
 * outward vector (corners get the bisector) and interior ones stay near zero.
 */
export function computeSpreadDirections(
  positions: Float32Array,
  normals: Float32Array,
): Float32Array {
  const count = positions.length / 3;
  const sums = new Map<string, [number, number]>();
  const keys: string[] = new Array(count);
  for (let i = 0; i < count; i += 1) {
    const key = `${positions[i * 3].toFixed(4)},${positions[i * 3 + 1].toFixed(4)},${positions[i * 3 + 2].toFixed(4)}`;
    keys[i] = key;
    const sum = sums.get(key) || [0, 0];
    sum[0] += normals[i * 3];
    sum[1] += normals[i * 3 + 1];
    sums.set(key, sum);
  }
  const spread = new Float32Array(count * 2);
  for (let i = 0; i < count; i += 1) {
    const [x, y] = sums.get(keys[i]) as [number, number];
    const len = Math.hypot(x, y);
    if (len < 1e-3) continue;
    spread[i * 2] = x / len;
    spread[i * 2 + 1] = y / len;
  }
  return spread;
}

function computeLightAnchors(
  positions: Float32Array,
): Aircraft3DLightAnchors {
  let minX = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
    return {
      portTip: [-0.46, -0.06, 0.02],
      starboardTip: [0.46, -0.06, 0.02],
      noseTip: [0, 0.48, 0],
    };
  }

  const eps = 0.025;
  let pX = 0;
  let pY = 0;
  let pZ = 0;
  let pN = 0;
  let sX = 0;
  let sY = 0;
  let sZ = 0;
  let sN = 0;
  let nY = 0;
  let nZ = 0;
  let nN = 0;

  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    if (x <= minX + eps) {
      pX += x;
      pY += y;
      pZ += z;
      pN += 1;
    }
    if (x >= maxX - eps) {
      sX += x;
      sY += y;
      sZ += z;
      sN += 1;
    }
    if (y >= maxY - eps) {
      nY += y;
      nZ += z;
      nN += 1;
    }
  }

  const portTip: [number, number, number] =
    pN > 0 ? [pX / pN, pY / pN, pZ / pN] : [minX, 0, 0.02];
  const starboardTip: [number, number, number] =
    sN > 0 ? [sX / sN, sY / sN, sZ / sN] : [maxX, 0, 0.02];
  const noseTip: [number, number, number] =
    nN > 0 ? [0, nY / nN, nZ / nN] : [0, maxY, 0];

  // Helicopters with baked asymmetric rotor blades in their GLB silhouette:
  // place nav lights symmetrically on the fuselage sides instead of blade tips.
  if (Math.abs(portTip[1] - starboardTip[1]) > 0.15) {
    return {
      portTip: [-0.14, 0.08, 0.04],
      starboardTip: [0.14, 0.08, 0.04],
      noseTip,
    };
  }

  return { portTip, starboardTip, noseTip };
}

/**
 * Minimal zero-dependency GLB 2.0 binary mesh parser extracting POSITION,
 * NORMAL, and triangle indices from the first primitive.
 */
export function parseGlbMesh(buffer: ArrayBuffer): Aircraft3DMeshData | null {
  if (buffer.byteLength < 20) return null;
  const view = new DataView(buffer);
  // Magic "glTF" (0x46546C67)
  if (view.getUint32(0, true) !== 0x46546c67) return null;

  let offset = 12;
  let gltfJson: any = null;
  let binByteOffset = 0;

  while (offset + 8 <= buffer.byteLength) {
    const chunkLen = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;
    if (chunkType === 0x4e4f534a) {
      // JSON chunk
      const jsonBytes = new Uint8Array(buffer, dataStart, chunkLen);
      gltfJson = JSON.parse(new TextDecoder().decode(jsonBytes));
    } else if (chunkType === 0x004e4942) {
      // BIN chunk
      binByteOffset = dataStart;
    }
    offset = dataStart + chunkLen;
  }

  if (!gltfJson || !binByteOffset) return null;
  const primitive = gltfJson.meshes?.[0]?.primitives?.[0];
  if (!primitive) return null;

  const accessors = gltfJson.accessors || [];
  const bufferViews = gltfJson.bufferViews || [];

  const readFloat32Accessor = (accessorIndex: number): Float32Array | null => {
    const acc = accessors[accessorIndex];
    if (!acc) return null;
    const bv = bufferViews[acc.bufferView];
    if (!bv) return null;
    const componentCount = acc.type === "VEC3" ? 3 : acc.type === "VEC2" ? 2 : 1;
    const start = binByteOffset + (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const count = acc.count * componentCount;
    return new Float32Array(buffer.slice(start, start + count * 4));
  };

  const posIdx = primitive.attributes?.POSITION;
  const normIdx = primitive.attributes?.NORMAL;
  if (posIdx == null || normIdx == null) return null;

  const positions = readFloat32Accessor(posIdx);
  const normals = readFloat32Accessor(normIdx);
  if (!positions || !normals) return null;

  const idxAccessor = accessors[primitive.indices];
  if (!idxAccessor) return null;
  const idxBv = bufferViews[idxAccessor.bufferView];
  if (!idxBv) return null;
  const idxStart =
    binByteOffset + (idxBv.byteOffset || 0) + (idxAccessor.byteOffset || 0);

  const anchors = computeLightAnchors(positions);
  const spread = computeSpreadDirections(positions, normals);

  // componentType 5123 = UNSIGNED_SHORT, 5125 = UNSIGNED_INT
  if (idxAccessor.componentType === 5125) {
    const indices = new Uint32Array(
      buffer.slice(idxStart, idxStart + idxAccessor.count * 4),
    );
    return { positions, normals, spread, indices, indexType: "uint32", anchors };
  }
  const indices = new Uint16Array(
    buffer.slice(idxStart, idxStart + idxAccessor.count * 2),
  );
  return { positions, normals, spread, indices, indexType: "uint16", anchors };
}

const meshCache = new Map<string, Aircraft3DMeshData | null>();
const inflightRequests = new Map<string, Promise<void>>();
let onMeshReadyCallback: (() => void) | null = null;

export function setAircraft3DMeshReadyCallback(cb: (() => void) | null) {
  onMeshReadyCallback = cb;
}

export function getAircraft3DMesh(iconName: string): Aircraft3DMeshData | null {
  const key = String(iconName || "").trim().toLowerCase();
  if (!key) return null;

  if (meshCache.has(key)) {
    return meshCache.get(key) || null;
  }

  if (!inflightRequests.has(key) && typeof fetch === "function") {
    const req = fetch(`/models/aircraft/${encodeURIComponent(key)}.glb`)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => {
        const parsed = buf ? parseGlbMesh(buf) : null;
        const mounts = getHelicopterRotorMounts(key);
        if (parsed && mounts) {
          parsed.rotorMask = buildHelicopterRotorMask(
            parsed.positions,
            parsed.indices,
            mounts,
          );
        }
        meshCache.set(key, parsed);
        if (parsed) onMeshReadyCallback?.();
      })
      .catch(() => {
        meshCache.set(key, null);
      })
      .finally(() => {
        inflightRequests.delete(key);
      });
    inflightRequests.set(key, req);
  }

  return null;
}

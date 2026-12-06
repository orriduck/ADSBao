// Helicopter GLBs are extruded from silhouettes that include a frozen main
// rotor. To show a spinning rotor instead, each helicopter gets a top-down
// "keep" mask: the airframe footprint minus the baked blades. The body shader
// discards fragments the mask rejects, and the blade pixels also locate the
// real hub and rotor radius for the spinning rotor mesh.

import { boxBlur } from "@/utils/boxBlur";
import type { RotorMount } from "@/mechanisms/webgl/aircraft3DMeshStore";

export interface HelicopterRotorMask {
  size: number;
  /** Model-space origin (x, y) of texel (0, 0) and the square's side length. */
  minX: number;
  minY: number;
  span: number;
  /** Row-major, y up; softened so a low threshold acts as a small dilation. */
  data: Uint8Array;
  mounts: RotorMount[];
}

const OPEN_RADIUS = 0.034;
const BOOM_HALF_WIDTH = 0.028;
const TAIL_ZONE = 0.25;
const TAIL_AXIS_HALF_WIDTH = 0.05;
const MIN_BLADE_EXTENT = 0.1;
const SOFTEN_RADIUS_PX = 3;
const MIN_RADIUS_SHARE = 0.8;
const MAX_RADIUS = 0.5;

function rasterize(
  positions: Float32Array,
  indices: ArrayLike<number>,
  size: number,
  minX: number,
  minY: number,
  span: number,
) {
  const grid = new Uint8Array(size * size);
  const px = (x: number) => ((x - minX) / span) * size;
  const py = (y: number) => ((y - minY) / span) * size;
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = indices[t] * 3;
    const b = indices[t + 1] * 3;
    const c = indices[t + 2] * 3;
    const ax = px(positions[a]);
    const ay = py(positions[a + 1]);
    const bx = px(positions[b]);
    const by = py(positions[b + 1]);
    const cx = px(positions[c]);
    const cy = py(positions[c + 1]);
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const x1 = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const y1 = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const sx = x + 0.5;
        const sy = y + 0.5;
        const w0 = (bx - ax) * (sy - ay) - (by - ay) * (sx - ax);
        const w1 = (cx - bx) * (sy - by) - (cy - by) * (sx - bx);
        const w2 = (ax - cx) * (sy - cy) - (ay - cy) * (sx - cx);
        if (area > 0 ? w0 >= 0 && w1 >= 0 && w2 >= 0 : w0 <= 0 && w1 <= 0 && w2 <= 0) {
          grid[y * size + x] = 1;
        }
      }
    }
  }
  return grid;
}

function morph(src: Uint8Array, size: number, radiusPx: number, erode: boolean) {
  const out = new Uint8Array(size * size);
  const r = Math.max(1, Math.round(radiusPx));
  const offsets: number[][] = [];
  for (let dy = -r; dy <= r; dy += 1) {
    for (let dx = -r; dx <= r; dx += 1) {
      if (dx * dx + dy * dy <= r * r) offsets.push([dx, dy]);
    }
  }
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let v = erode ? 1 : 0;
      for (const [dx, dy] of offsets) {
        const nx = x + dx;
        const ny = y + dy;
        const s = nx >= 0 && ny >= 0 && nx < size && ny < size ? src[ny * size + nx] : 0;
        if (erode ? !s : s) {
          v = erode ? 0 : 1;
          break;
        }
      }
      out[y * size + x] = v;
    }
  }
  return out;
}

function soften(src: Uint8Array, size: number, r: number) {
  const blurred = boxBlur(src, size, size, r, "zero");
  const out = new Uint8Array(size * size);
  // Max with the hard mask keeps the airframe interior fully opaque.
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Math.round(Math.max(src[i], blurred[i]) * 255);
  }
  return out;
}

interface BladeComponent {
  cx: number;
  cy: number;
  /** Unit direction of the blade's long axis. */
  dx: number;
  dy: number;
  points: [number, number][];
}

function describeBlade(
  members: number[],
  cx: number,
  cy: number,
  size: number,
  toX: (g: number) => number,
  toY: (g: number) => number,
): BladeComponent {
  const points = members.map(
    (p) => [toX(p % size), toY((p / size) | 0)] as [number, number],
  );
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const [x, y] of points) {
    sxx += (x - cx) ** 2;
    syy += (y - cy) ** 2;
    sxy += (x - cx) * (y - cy);
  }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { cx, cy, dx: Math.cos(angle), dy: Math.sin(angle), points };
}

function solveHub(blades: BladeComponent[]): [number, number] {
  let a = 0;
  let b = 0;
  let d = 0;
  let ex = 0;
  let ey = 0;
  let mx = 0;
  let my = 0;
  let n = 0;
  for (const blade of blades) {
    const w = blade.points.length;
    const pxx = 1 - blade.dx * blade.dx;
    const pxy = -blade.dx * blade.dy;
    const pyy = 1 - blade.dy * blade.dy;
    a += w * pxx;
    b += w * pxy;
    d += w * pyy;
    ex += w * (pxx * blade.cx + pxy * blade.cy);
    ey += w * (pxy * blade.cx + pyy * blade.cy);
    mx += w * blade.cx;
    my += w * blade.cy;
    n += w;
  }
  const det = a * d - b * b;
  if (det < 0.05 * n * n) return [mx / n, my / n];
  return [(d * ex - b * ey) / det, (a * ey - b * ex) / det];
}

export function buildHelicopterRotorMask(
  positions: Float32Array,
  indices: ArrayLike<number>,
  mounts: RotorMount[],
  size = 96,
): HelicopterRotorMask {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 2 < positions.length; i += 3) {
    minX = Math.min(minX, positions[i]);
    maxX = Math.max(maxX, positions[i]);
    minY = Math.min(minY, positions[i + 1]);
    maxY = Math.max(maxY, positions[i + 1]);
  }
  const span = Math.max(maxX - minX, maxY - minY, 1e-6) * 1.1;
  const ox = (minX + maxX) / 2 - span / 2;
  const oy = (minY + maxY) / 2 - span / 2;
  const silhouette = rasterize(positions, indices, size, ox, oy, span);
  return buildRotorMaskFromSilhouette(silhouette, size, ox, oy, span, mounts, minY, maxY);
}

/**
 * Same mask from a ready top-down silhouette grid (row-major, y up) covering
 * the model-space square at (minX, minY) with side `span`. The 2D fallback
 * feeds it the rasterised SVG.
 */
export function buildHelicopterRotorMaskFromSilhouette(
  silhouette: Uint8Array,
  size: number,
  minX: number,
  minY: number,
  span: number,
  mounts: RotorMount[],
): HelicopterRotorMask {
  let top = -1;
  let bottom = size;
  for (let i = 0; i < silhouette.length; i += 1) {
    if (!silhouette[i]) continue;
    const gy = (i / size) | 0;
    bottom = Math.min(bottom, gy);
    top = Math.max(top, gy);
  }
  const texel = span / size;
  return buildRotorMaskFromSilhouette(
    silhouette,
    size,
    minX,
    minY,
    span,
    mounts,
    minY + bottom * texel,
    minY + (top + 1) * texel,
  );
}

function buildRotorMaskFromSilhouette(
  silhouette: Uint8Array,
  size: number,
  ox: number,
  oy: number,
  span: number,
  mounts: RotorMount[],
  minY: number,
  maxY: number,
): HelicopterRotorMask {
  const texel = span / size;
  const toX = (gx: number) => ox + (gx + 0.5) * texel;
  const toY = (gy: number) => oy + (gy + 0.5) * texel;

  const openPx = OPEN_RADIUS / texel;
  const opened = morph(morph(silhouette, size, openPx, true), size, openPx, false);

  const keep = new Uint8Array(size * size);
  for (let i = 0; i < keep.length; i += 1) {
    const gx = i % size;
    keep[i] =
      silhouette[i] && (opened[i] || Math.abs(toX(gx)) < BOOM_HALF_WIDTH) ? 1 : 0;
  }

  // Thin parts the opening removed: blades, plus the tail stabiliser and small
  // fuselage details, which go back into the keep mask.
  const label = new Int32Array(size * size).fill(-1);
  const blades: BladeComponent[] = [];
  const tailLimit = minY + (maxY - minY) * TAIL_ZONE;
  for (let start = 0; start < keep.length; start += 1) {
    if (!silhouette[start] || keep[start] || label[start] >= 0) continue;
    const stack = [start];
    const members: number[] = [];
    label[start] = start;
    while (stack.length) {
      const p = stack.pop() as number;
      members.push(p);
      const x = p % size;
      const y = (p / size) | 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          const q = ny * size + nx;
          if (silhouette[q] && !keep[q] && label[q] < 0) {
            label[q] = start;
            stack.push(q);
          }
        }
      }
    }
    let cx = 0;
    let cy = 0;
    for (const p of members) {
      cx += toX(p % size);
      cy += toY((p / size) | 0);
    }
    cx /= members.length;
    cy /= members.length;
    let extent = 0;
    for (const p of members) {
      extent = Math.max(extent, Math.hypot(toX(p % size) - cx, toY((p / size) | 0) - cy));
    }
    const isTail = cy < tailLimit && Math.abs(cx) < TAIL_AXIS_HALF_WIDTH;
    if (isTail || extent < MIN_BLADE_EXTENT) {
      for (const p of members) keep[p] = 1;
    } else {
      blades.push(describeBlade(members, cx, cy, size, toX, toY));
    }
  }

  // Each blade belongs to its nearest declared mount. The hub is the point
  // closest to all of that rotor's blade axes (blades hidden under the
  // fuselage then do not bias it); collinear blades fall back to the centroid.
  const refined = mounts.map((mount) => {
    const own = blades.filter((blade) => {
      let best = mount;
      let bestD = Infinity;
      for (const m of mounts) {
        const d = (blade.cx - m.x) ** 2 + (blade.cy - m.y) ** 2;
        if (d < bestD) {
          bestD = d;
          best = m;
        }
      }
      return best === mount;
    });
    const total = own.reduce((n, b) => n + b.points.length, 0);
    if (total < 6) return mount;
    const hub = solveHub(own);
    const dists = own
      .flatMap((b) => b.points.map(([x, y]) => Math.hypot(x - hub[0], y - hub[1])))
      .sort((a, b) => a - b);
    const radius = Math.min(
      MAX_RADIUS,
      Math.max(mount.radius * MIN_RADIUS_SHARE, dists[Math.floor(dists.length * 0.97)] + texel),
    );
    // A rotor declared on the centre line stays there; airframes are symmetric.
    const x = Math.abs(mount.x) < 1e-6 ? 0 : hub[0];
    return { ...mount, x, y: hub[1], radius };
  });

  return {
    size,
    minX: ox,
    minY: oy,
    span,
    data: soften(keep, size, SOFTEN_RADIUS_PX),
    mounts: refined,
  };
}

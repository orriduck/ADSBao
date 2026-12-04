import assert from "node:assert/strict";
import test from "node:test";

import type { RotorMount } from "./aircraft3DMeshStore";
import {
  buildHelicopterRotorMask,
  buildHelicopterRotorMaskFromSilhouette,
} from "./aircraft3DRotorMask";

// Flat quads (two triangles each) in the XY plane.
function quads(rects: [number, number, number, number][]) {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const [x0, y0, x1, y1] of rects) {
    const b = positions.length / 3;
    positions.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y1, 0);
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return { positions: new Float32Array(positions), indices: new Uint16Array(indices) };
}

function bladeQuad(cx: number, cy: number, angle: number, len: number, halfW: number) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const nx = -dy * halfW;
  const ny = dx * halfW;
  const ex = cx + dx * len;
  const ey = cy + dy * len;
  return [cx + nx, cy + ny, cx - nx, cy - ny, ex - nx, ey - ny, ex + nx, ey + ny];
}

// Fuselage 0.14 wide, tail boom, stabiliser, and a 4-blade rotor at (0, 0.12).
function helicopter() {
  const body = quads([
    [-0.07, -0.05, 0.07, 0.35],
    [-0.015, -0.45, 0.015, -0.05],
    [-0.1, -0.44, 0.1, -0.41],
  ]);
  const positions = Array.from(body.positions);
  const indices = Array.from(body.indices);
  for (let i = 0; i < 4; i += 1) {
    const b = positions.length / 3;
    const q = bladeQuad(0, 0.12, Math.PI / 4 + (i * Math.PI) / 2, 0.45, 0.022);
    for (let k = 0; k < 4; k += 1) positions.push(q[k * 2], q[k * 2 + 1], 0);
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return { positions: new Float32Array(positions), indices: new Uint16Array(indices) };
}

const declared: RotorMount[] = [{ x: 0, y: 0.04, z: 0.11, radius: 0.46, blades: 4, direction: 1 }];

function sample(mask: ReturnType<typeof buildHelicopterRotorMask>, x: number, y: number) {
  const gx = Math.floor(((x - mask.minX) / mask.span) * mask.size);
  const gy = Math.floor(((y - mask.minY) / mask.span) * mask.size);
  return mask.data[gy * mask.size + gx];
}

test("the baked rotor is cut away while the airframe stays", () => {
  const { positions, indices } = helicopter();
  const mask = buildHelicopterRotorMask(positions, indices, declared);
  assert.equal(sample(mask, 0, 0.2), 255, "fuselage");
  assert.equal(sample(mask, 0, -0.3), 255, "tail boom");
  assert.equal(sample(mask, 0.08, -0.425), 255, "stabiliser");
  const tip = 0.12 + Math.sin(Math.PI / 4) * 0.38;
  assert.ok(sample(mask, Math.cos(Math.PI / 4) * 0.38, tip) < 64, "blade tip");
});

test("the hub and radius come from the baked blades", () => {
  const { positions, indices } = helicopter();
  const [mount] = buildHelicopterRotorMask(positions, indices, declared).mounts;
  assert.equal(mount.x, 0);
  assert.ok(Math.abs(mount.y - 0.12) < 0.03, `hub y ${mount.y}`);
  assert.ok(mount.radius > 0.4 && mount.radius <= 0.5, `radius ${mount.radius}`);
  assert.equal(mount.blades, 4);
});

test("a mesh without blades keeps its declared mount", () => {
  const { positions, indices } = quads([[-0.07, -0.3, 0.07, 0.3]]);
  const mask = buildHelicopterRotorMask(positions, indices, declared);
  assert.deepEqual(mask.mounts, declared);
});

test("a raster silhouette (the 2D fallback's SVG) gets the same cut", () => {
  const size = 96;
  const grid = new Uint8Array(size * size);
  const inRect = (x: number, y: number, [x0, y0, x1, y1]: number[]) =>
    x >= x0 && x <= x1 && y >= y0 && y <= y1;
  for (let gy = 0; gy < size; gy += 1) {
    for (let gx = 0; gx < size; gx += 1) {
      const x = -0.5 + (gx + 0.5) / size;
      const y = -0.5 + (gy + 0.5) / size;
      const body =
        inRect(x, y, [-0.07, -0.05, 0.07, 0.35]) ||
        inRect(x, y, [-0.015, -0.45, 0.015, -0.05]) ||
        inRect(x, y, [-0.1, -0.44, 0.1, -0.41]);
      // Two blades through the hub at (0, 0.12), on the diagonals.
      const u = (x + (y - 0.12)) / Math.SQRT2;
      const v = (x - (y - 0.12)) / Math.SQRT2;
      const blade =
        (Math.abs(u) <= 0.022 && Math.abs(v) <= 0.45) ||
        (Math.abs(v) <= 0.022 && Math.abs(u) <= 0.45);
      grid[gy * size + gx] = body || blade ? 1 : 0;
    }
  }
  const mask = buildHelicopterRotorMaskFromSilhouette(grid, size, -0.5, -0.5, 1, declared);
  assert.equal(sample(mask, 0, 0.2), 255, "fuselage");
  assert.equal(sample(mask, 0, -0.3), 255, "tail boom");
  assert.ok(sample(mask, 0.27, 0.39) < 64, "blade tip");
  const [mount] = mask.mounts;
  assert.ok(Math.abs(mount.y - 0.12) < 0.03, `hub y ${mount.y}`);
  assert.ok(mount.radius > 0.4 && mount.radius <= 0.5, `radius ${mount.radius}`);
});

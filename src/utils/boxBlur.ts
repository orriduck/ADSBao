/**
 * Separable box blur over a row-major grid. `clamp` repeats the edge pixels;
 * `zero` treats everything outside the grid as empty.
 */
export function boxBlur(
  src: ArrayLike<number>,
  width: number,
  height: number,
  radius: number,
  edges: "clamp" | "zero" = "clamp",
): Float32Array {
  const n = radius * 2 + 1;
  const pass = (input: ArrayLike<number>, horizontal: boolean) => {
    const out = new Float32Array(width * height);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let sum = 0;
        for (let k = -radius; k <= radius; k += 1) {
          let xx = horizontal ? x + k : x;
          let yy = horizontal ? y : y + k;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height) {
            if (edges === "zero") continue;
            xx = Math.min(width - 1, Math.max(0, xx));
            yy = Math.min(height - 1, Math.max(0, yy));
          }
          sum += input[yy * width + xx];
        }
        out[y * width + x] = sum / n;
      }
    }
    return out;
  };
  return pass(pass(src, true), false);
}

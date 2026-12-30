import Delaunator from "delaunator";
import { lift, type Relief } from "./beds";

export type Grid = { width: number; height: number; west: number; north: number; dx: number; dy: number; epsg: number };
export type GroundPoint = { x: number; y: number; z: number; manual?: boolean };
export type Sample = { w: number; h: number; z: Float32Array; rgb?: Uint8ClampedArray };
export function pixel(g: Grid, col: number, row: number) {
  return { x: g.west + (col + 0.5) * g.dx, y: g.north - (row + 0.5) * g.dy };
}
function quantile(sorted: number[], q: number) {
  return sorted[Math.floor((sorted.length - 1) * q)];
}

// RGB only screens candidates. Use the same low DSM percentile for both paths.
export function detect(g: Grid, { w, h, z, rgb }: Sample) {
  const cell = Math.max(3, Math.max(g.width * g.dx, g.height * g.dy) / 85);
  const nx = Math.min(w, Math.max(1, Math.ceil((g.width * g.dx) / cell)));
  const ny = Math.min(h, Math.max(1, Math.ceil((g.height * g.dy) / cell)));
  const cells = new Map<number, GroundPoint>();
  const bare = (i: number) => {
    if (!Number.isFinite(z[i])) return false;
    if (!rgb) return true;
    const j = i * 4,
      r = rgb[j],
      green = rgb[j + 1],
      b = rgb[j + 2];
    return rgb[j + 3] > 0 && r + green + b > 90 && 2 * green - r - b < 0.045 * (r + green + b) && b <= r * 1.18;
  };
  for (let row = 0; row < ny; row++)
    for (let col = 0; col < nx; col++) {
      const candidates: number[] = [];
      const x0 = Math.floor((col * w) / nx),
        x1 = Math.floor(((col + 1) * w) / nx);
      const y0 = Math.floor((row * h) / ny),
        y1 = Math.floor(((row + 1) * h) / ny);
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = y * w + x;
          if (!bare(i)) continue;
          let ok = 0,
            all = 0;
          for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++)
            for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
              const k = yy * w + xx;
              all++;
              if (bare(k) && Math.abs(z[k] - z[i]) < 0.08) ok++;
            }
          if (ok >= all * 0.75) candidates.push(i);
        }
      if (candidates.length < Math.max(3, (x1 - x0) * (y1 - y0) * 0.025)) continue;
      candidates.sort((a, b) => z[a] - z[b]);
      const level = z[quantile(candidates, 0.15)];
      const cx = col === 0 ? x0 : col === nx - 1 ? x1 - 1 : (x0 + x1) / 2;
      const cy = row === 0 ? y0 : row === ny - 1 ? y1 - 1 : (y0 + y1) / 2;
      let best = -1,
        score = Infinity;
      for (const i of candidates) {
        const cost =
          (((i % w) - cx) / (x1 - x0)) ** 2 +
          ((Math.floor(i / w) - cy) / (y1 - y0)) ** 2 +
          ((z[i] - level) / 0.045) ** 2;
        if (cost < score) {
          score = cost;
          best = i;
        }
      }
      const c = Math.floor((((best % w) + 0.5) * g.width) / w),
        r = Math.floor(((Math.floor(best / w) + 0.5) * g.height) / h);
      cells.set(row * nx + col, { ...pixel(g, c, r), z: z[best] });
    }
  const points: GroundPoint[] = [];
  for (const [id, p] of cells) {
    const near: number[] = [];
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        if ((!i && !j) || (id % nx) + i < 0 || (id % nx) + i >= nx) continue;
        const other = cells.get(id + j * nx + i);
        if (other) near.push(other.z);
      }
    near.sort((a, b) => a - b);
    if (
      near.length >= 3 &&
      Math.abs(p.z - quantile(near, 0.5)) >
        Math.max(0.16, cell * 0.06, 2 * (quantile(near, 0.75) - quantile(near, 0.25)))
    )
      continue;
    points.push(p);
  }
  return { points, cell };
}

export const NODATA = -9999;
export function tin(points: GroundPoint[], cell: number) {
  const indices = Delaunator.from(
    points,
    (p) => p.x,
    (p) => p.y,
  ).triangles;
  const faces: [GroundPoint, GroundPoint, GroundPoint][] = [];
  // Link nearby samples along alleys and headlands. A triangle may span a
  // wider planted block if its corners are connected around the block.
  const parent = points.map((_, i) => i);
  function root(i: number) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < indices.length; i++) {
    const a = indices[i], b = indices[i % 3 === 2 ? i - 2 : i + 1];
    const p = points[a], q = points[b];
    if (Math.hypot(p.x - q.x, p.y - q.y) <= cell * 4) parent[root(a)] = root(b);
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    if (root(a) === root(b) && root(a) === root(c)) faces.push([points[a], points[b], points[c]]);
  }
  return faces;
}

// Remove local relief before fitting the base. Restoring it after interpolation
// keeps reviewed DSM points fixed, including manually added crest samples.
export function basePoints(g: Grid, points: GroundPoint[], relief?: Relief) {
  if (!relief) return points;
  return points.map(p => ({
    ...p,
    z: p.z - lift(relief, (p.x - g.west) / (g.width * g.dx), (g.north - p.y) / (g.height * g.dy)),
  }));
}

// Evaluate barycentric heights at pixel centers, one strip at a time.
export function terrainStrip(g: Grid, faces: ReturnType<typeof tin>, row: number, height: number, relief?: Relief) {
  const out = new Float32Array(g.width * height).fill(NODATA);
  for (const [a, b, c] of faces) {
    const y0 = Math.max(row, Math.floor((g.north - Math.max(a.y, b.y, c.y)) / g.dy));
    const y1 = Math.min(row + height - 1, Math.floor((g.north - Math.min(a.y, b.y, c.y)) / g.dy));
    if (y0 > y1) continue;
    const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - g.west) / g.dx));
    const x1 = Math.min(g.width - 1, Math.floor((Math.max(a.x, b.x, c.x) - g.west) / g.dx));
    const bx = b.x - a.x,
      by = b.y - a.y,
      cx = c.x - a.x,
      cy = c.y - a.y;
    const det = bx * cy - by * cx;
    if (!det) continue;
    for (let y = y0; y <= y1; y++) {
      const dy = g.north - (y + 0.5) * g.dy - a.y;
      for (let x = x0; x <= x1; x++) {
        const dx = g.west + (x + 0.5) * g.dx - a.x;
        const u = (dx * cy - dy * cx) / det,
          v = (dy * bx - dx * by) / det;
        if (u >= -1e-8 && v >= -1e-8 && u + v <= 1.00000001)
          out[(y - row) * g.width + x] = a.z + u * (b.z - a.z) + v * (c.z - a.z);
      }
    }
  }
  if (relief) {
    for (let y = 0; y < height; y++) {
      const v = (row + y + 0.5) / g.height;
      for (let x = 0; x < g.width; x++) {
        const i = y * g.width + x;
        if (out[i] !== NODATA) out[i] += lift(relief, (x + 0.5) / g.width, v);
      }
    }
  }
  return out;
}

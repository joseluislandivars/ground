import { expect, it } from "vitest";
import { detect, tin, terrainStrip, pixel, NODATA, type Grid } from "@/lib/terrain";
const g: Grid = { width: 120, height: 130, dx: 0.1, dy: 0.2, west: 500000, north: 3380000, epsg: 32614 };
const plane = (x: number, y: number) => 12 + (x - 500000) * 0.025 + (3380000 - y) * 0.013;
const pts = [
  [1, 1],
  [118, 1],
  [118, 128],
  [1, 128],
].map(([x, y]) => {
  const p = pixel(g, x, y);
  return { ...p, z: plane(p.x, p.y) };
});
it("interpolates a plane on non-square pixels across strip boundaries", () => {
  const mesh = tin(pts, 10);
  expect(mesh.length).toBe(2);
  for (const row of [0, 65]) {
    const data = terrainStrip(g, mesh, row, 65);
    expect(data[0]).toBe(NODATA);
    for (const x of [2, 50, 102])
      for (const y of [1, 24, 63]) {
        const p = pixel(g, x, row + y);
        expect(data[y * g.width + x]).toBeCloseTo(plane(p.x, p.y), 5);
      }
  }
});
it("leaves long gaps and collinear inputs unsupported", () => {
  expect(tin(pts, 2)).toHaveLength(0);
  expect(
    tin(
      [0, 1, 2].map((x) => ({ x, y: 2, z: 1 })),
      3,
    ),
  ).toHaveLength(0);
});
it("rejects isolated depressions, missing values and green cover", () => {
  const z = new Float32Array(g.width * g.height).fill(13);
  z[0] = -20;
  z[5] = NaN;
  const sample = { z, w: g.width, h: g.height };
  const points = detect(g, sample).points;
  expect(points.length).toBeGreaterThan(30);
  expect(points.every((p) => p.z === 13)).toBe(true);
  const rgb = new Uint8ClampedArray(z.length * 4);
  z.forEach((_, i) => rgb.set([40, 145, 40, 255], 4 * i));
  expect(detect(g, { ...sample, rgb }).points).toHaveLength(0);
});

it("uses the same DSM elevations with or without an all-soil orthomosaic", () => {
  const z = Float32Array.from({ length: g.width * g.height }, (_, i) => 12 + (i % g.width) * 0.006);
  const sample = { z, w: g.width, h: g.height };
  const rgb = new Uint8ClampedArray(z.length * 4);
  z.forEach((_, i) => rgb.set([155, 125, 100, 255], 4 * i));
  const dsm = detect(g, sample);
  expect(dsm.points.length).toBeGreaterThan(30);
  expect(detect(g, { ...sample, rgb }).points).toEqual(dsm.points);
});

it("fills a wide plot connected around its perimeter, keeping separate fields apart", () => {
  const grid = { ...g, width: 60, height: 25, dx: 1, dy: 1 };
  const points = [];
  for (let x = 2; x <= 20; x += 3)
    for (let y = 2; y <= 20; y += 3) {
      if (x !== 2 && x !== 20 && y !== 2 && y !== 20) continue;
      for (const col of [x, x + 36]) {
        const p = pixel(grid, col, y);
        points.push({ ...p, z: plane(p.x, p.y) });
      }
    }
  const data = terrainStrip(grid, tin(points, 3), 0, grid.height);
  for (let y = 0; y < grid.height; y++)
    for (let x = 0; x < grid.width; x++) {
      const p = pixel(grid, x, y);
      const inside = y >= 2 && y <= 20 && ((x >= 2 && x <= 20) || (x >= 38 && x <= 56));
      expect(data[y * grid.width + x]).toBeCloseTo(inside ? plane(p.x, p.y) : NODATA, 5);
    }
});

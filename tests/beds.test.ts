import { expect, it } from "vitest";
import { findBeds, lift } from "@/lib/beds";
import { basePoints, pixel, terrainStrip, tin, NODATA, type Grid } from "@/lib/terrain";

const g: Grid = { width: 420, height: 360, dx: 0.045, dy: 0.055, west: 500000, north: 3200000, epsg: 32614 };

function field(angle: number, spacing: number, rise: number, canopy = false) {
  const w = g.width,
    h = g.height;
  const z = new Float32Array(w * h);
  for (let i = 0; i < z.length; i++) {
    const x = ((i % w) + 0.5) * g.dx,
      y = (Math.floor(i / w) + 0.5) * g.dy;
    const q = x * Math.cos(angle) + y * Math.sin(angle);
    const wave = Math.cos((2 * Math.PI * q) / spacing);
    z[i] = 12 + x * 0.003 - y * 0.005 + (rise * (1 + wave)) / 2 + (canopy && wave > 0 ? 0.6 : 0);
  }
  return { w, h, z };
}

it.each([
  [0, 0.81, 0.08],
  [0.51, 1.2, 0.14],
  [Math.PI / 2, 1.54, 0.17],
])("recovers sloped beds at angle %s", (angle, spacing, height) => {
  const sample = field(angle, spacing, height);
  const beds = findBeds(g, sample)!;
  expect(beds.spacing).toBeCloseTo(spacing, 1);
  expect(Math.abs(beds.height - height)).toBeLessThan(0.015);
  const errors = [];
  for (let y = 60; y < 300; y += 3)
    for (let x = 60; x < 360; x += 3) {
      const base = 12 + (x + 0.5) * g.dx * 0.003 - (y + 0.5) * g.dy * 0.005;
      const prediction = base + lift(beds.relief!, (x + 0.5) / g.width, (y + 0.5) / g.height);
      errors.push(Math.abs(prediction - sample.z[y * g.width + x]));
    }
  expect(errors.reduce((a, b) => a + b, 0) / errors.length).toBeLessThan(0.01);
});

it("does not treat flat terrain, a single ridge or missing data as repeated beds", () => {
  const sample = field(0, 1, 0);
  expect(findBeds(g, sample)).toBeUndefined();
  sample.z.forEach((v, i) => {
    if (i % g.width < 30) sample.z[i] = NaN;
    else if (i % g.width === 103) sample.z[i] = v + 0.13;
  });
  expect(findBeds(g, sample)?.relief).toBeUndefined();
});

it("reports rows without applying a bed correction when only canopy is visible", () => {
  const sample = field(0, 0.9, 0, true);
  const result = findBeds(g, sample);
  expect(result?.spacing).toBeCloseTo(0.9, 1);
  expect(result?.relief).toBeUndefined();
});

it("preserves reviewed elevations and unsupported gaps when restoring relief at native resolution", () => {
  const bed = findBeds(g, field(0, 0.9, 0.1))!.relief!;
  const native = { ...g, width: g.width * 2, height: g.height * 2, dx: g.dx / 2, dy: g.dy / 2 };
  const points = [
    [102, 108],
    [225, 108],
    [225, 208],
    [102, 208],
    [188, 157],
  ].map(([x, y], i) => ({
    ...pixel(native, x, y),
    z: 12 + i * 0.01,
    manual: i === 4,
  }));
  const mesh = tin(basePoints(native, points, bed), 3);
  const out = terrainStrip(native, mesh, 100, 120, bed);
  expect(out[0]).toBe(NODATA);
  expect(out[57 * native.width + 188]).toBeCloseTo(12.04, 5);
  expect(out[8 * native.width + 102]).toBeCloseTo(12, 5);
  expect(terrainStrip(native, mesh, 157, 1, bed)).toEqual(out.slice(57 * native.width, 58 * native.width));
});

it("uses short exposed gaps instead of the crop tops to estimate bed height", () => {
  const sample = field(0, 0.9, 0.11);
  for (let i = 0; i < sample.z.length; i++) {
    const col = i % g.width;
    const y = Math.floor(i / g.width);
    if (y % 60 > 10 && Math.cos((2 * Math.PI * (col + 0.5)) / 20) > 0) sample.z[i] += 0.55;
  }
  const beds = findBeds(g, sample)!;
  expect(beds.height).toBeCloseTo(0.11, 2);
  expect(lift(beds.relief!, 100.5 / g.width, 90.5 / g.height)).toBeGreaterThan(0.09);
  expect(lift(beds.relief!, 110.5 / g.width, 90.5 / g.height)).toBeLessThan(0.02);
});

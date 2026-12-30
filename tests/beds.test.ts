import { fromFile } from "geotiff";
import { expect, it } from "vitest";
import { findBeds } from "@/lib/beds";
import { basePoints, detect, terrainStrip, tin, NODATA } from "@/lib/terrain";

it.each([false, true])("interpolates consistent Cyprus strips with RGB screening %s", async useRGB => {
  const dsm = await fromFile("public/sample/DSM.tif");
  const mosaic = await fromFile("public/sample/RGB.tif");
  try {
    const image = await dsm.getImage();
    const [west, north] = image.getOrigin();
    const [dx, dy] = image.getResolution();
    const g = { width: image.getWidth(), height: image.getHeight(), west, north, dx, dy: -dy, epsg: 32636 };
    const width = 601, height = 1100;
    const [values] = await image.readRasters({ width, height });
    const z = Float32Array.from(values, n => n === image.getGDALNoData() ? NaN : n);
    const rgb = useRGB ? new Uint8ClampedArray(width * height * 4) : undefined;
    if (rgb) {
      const [r, green, b] = await (await mosaic.getImage()).readRasters({ width, height });
      for (let i = 0; i < z.length; i++) rgb.set([r[i], green[i], b[i], 255], i * 4);
    }
    const sample = { w: width, h: height, z, rgb };
    const { points, cell } = detect(g, sample);
    expect(points.length).toBeGreaterThan(3);
    expect(points.every(p => Number.isFinite(p.z))).toBe(true);
    const beds = findBeds(g, sample);
    if (beds) {
      expect(beds.spacing).toBeGreaterThan(0);
      expect(beds.height).toBeGreaterThan(0);
    }
    const faces = tin(basePoints(g, points, beds?.relief), cell);
    const strip = (row: number, rows: number) => terrainStrip(g, faces, row, rows, beds?.relief);
    const full = strip(1250, 200);
    expect(full.some(n => n !== NODATA)).toBe(true);
    expect(full.every(Number.isFinite)).toBe(true);
    expect(strip(1250, 75).every((v, i) => v === full[i])).toBe(true);
    expect(strip(1325, 125).every((v, i) => v === full[i + 75 * g.width])).toBe(true);
  } finally { await dsm.close(); await mosaic.close(); }
});

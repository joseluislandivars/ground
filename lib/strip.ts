import type { GeoTIFFImage } from "geotiff";
import type { Relief } from "./beds";
import { terrainStrip, NODATA, type Grid, type tin } from "./terrain";
import { compress } from "./tiff";

export type StripContext = { g: Grid; w: number; h: number; faces: ReturnType<typeof tin>; relief?: Relief };
export type StripJob = { row: number; count: number; init?: { file: File; context: StripContext } };
export type StripResult = Awaited<ReturnType<typeof makeStrip>>;

export function valid(v: number, none: number | null) {
  return Number.isFinite(v) && v !== none;
}

export async function makeStrip(image: GeoTIFFImage, context: StripContext, r: number, n: number) {
  const { g, w, h, faces, relief } = context;
  const none = image.getGDALNoData();
  let total = 0, covered = 0, negative = 0;
  const raw = await image.readRasters({ window: [0, r, g.width, r + n], samples: [0], interleave: true });
  const ground = terrainStrip(g, faces, r, n, relief);
  const heights = new Float32Array(n * g.width).fill(NODATA);
  for (let i = 0; i < ground.length; i++) {
    if (!valid(raw[i], none)) {
      ground[i] = NODATA;
      continue;
    }
    total++;
    if (ground[i] === NODATA) continue;
    covered++;
    heights[i] = raw[i] - ground[i];
    if (heights[i] < 0) negative++;
  }
  // Each preview row belongs to the strip containing its center pixel.
  const sample = (py: number) => Math.floor(((py + 0.5) * g.height) / h);
  let start = 0;
  while (start < h && sample(start) < r) start++;
  let end = start;
  while (end < h && sample(end) < r + n) end++;
  const terrain = new Float32Array((end - start) * w).fill(NaN);
  const canopy = terrain.slice();
  for (let py = start; py < end; py++) {
    const offset = (sample(py) - r) * g.width;
    for (let px = 0; px < w; px++) {
      const i = offset + Math.floor(((px + 0.5) * g.width) / w);
      if (ground[i] !== NODATA) {
        terrain[(py - start) * w + px] = ground[i];
        canopy[(py - start) * w + px] = heights[i];
      }
    }
  }
  const dtm = await compress(ground);
  const chm = await compress(heights);
  return { dtm, chm, terrain, canopy, start, total, covered, negative };
}

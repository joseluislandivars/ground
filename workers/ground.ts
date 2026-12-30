import { fromBlob, type GeoTIFFImage } from "geotiff";
import { readPreview } from "@/lib/preview";
import { findBeds, type Relief } from "@/lib/beds";
import { basePoints, detect, tin, terrainStrip, pixel, NODATA, type Grid, type GroundPoint } from "@/lib/terrain";
import { compress, geoTiff } from "@/lib/tiff";

type Request =
  | { type: "detect"; dsm: File; rgb?: File }
  | { type: "add"; x: number; y: number }
  | { type: "build"; points: GroundPoint[] };
let relief: Relief | undefined;
let image: GeoTIFFImage, g: Grid, w: number, h: number, cell: number;
const send = (data: object) => self.postMessage(data);
function grid(im: GeoTIFFImage): Grid {
  const keys = im.getGeoKeys();
  const epsg = Number(keys?.ProjectedCSTypeGeoKey);
  const [west, north] = im.getOrigin(),
    [dx, sy] = im.getResolution();
  const matrix = im.fileDirectory.getValue("ModelTransformation") as ArrayLike<number> | undefined;
  if (
    !Number.isFinite(west + north + dx + sy) ||
    dx <= 0 ||
    sy >= 0 ||
    matrix?.[1] ||
    matrix?.[4] ||
    keys?.GTRasterTypeGeoKey === 2 ||
    !((epsg >= 32601 && epsg <= 32660) || (epsg >= 32701 && epsg <= 32760) || (epsg >= 26901 && epsg <= 26923)) ||
    (keys?.ProjLinearUnitsGeoKey && keys.ProjLinearUnitsGeoKey !== 9001)
  )
    throw Error("grid");
  return { width: im.getWidth(), height: im.getHeight(), west, north, dx, dy: -sy, epsg };
}
function valid(v: number, none: number | null) {
  return Number.isFinite(v) && v !== none;
}
function render(z: Float32Array) {
  const sorted = z.filter(Number.isFinite).sort();
  if (!sorted.length) throw Error("empty");
  const lo = sorted[Math.floor(sorted.length * 0.02)],
    hi = sorted[Math.floor(sorted.length * 0.98)];
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < z.length; i++) {
    if (!Number.isFinite(z[i])) continue;
    const f = Math.min(1, Math.max(0, (z[i] - lo) / (hi - lo || 1)));
    rgba.set([33 + 203 * f, 69 + 148 * f, 88 + 72 * f, 255], i * 4);
  }
  return { rgba, lo, hi };
}
async function preview(im: GeoTIFFImage, channels: number[], from: number, to: number) {
  const width = im.getWidth(),
    height = im.getHeight();
  let last = -1;
  return readPreview(
    im,
    { col: 0, row: 0, width, height },
    channels,
    Math.min(w, width),
    Math.min(h, height),
    undefined,
    (p) => {
      if (p !== last) send({ pct: Math.round(from + ((to - from) * p) / 100) });
      last = p;
    },
  );
}
async function load(dsm: File, rgb?: File) {
  image = await (await fromBlob(dsm)).getImage();
  if (image.getSamplesPerPixel() !== 1) throw Error("dsm");
  g = grid(image);
  const scale = Math.min(1, 1800 / Math.max(g.width, g.height));
  w = Math.max(1, Math.round(g.width * scale));
  h = Math.max(1, Math.round(g.height * scale));
  let photo: GeoTIFFImage | undefined;
  if (rgb) {
    photo = await (await fromBlob(rgb)).getImage();
    if (photo.getSamplesPerPixel() < 3 || photo.getBitsPerSample(0) !== 8) throw Error("rgb");
    if (grid(photo).epsg !== g.epsg) throw Error("align");
  }
  const [z] = await preview(image, [0], 0, photo ? 45 : 95);
  const none = image.getGDALNoData();
  for (let i = 0; i < z.length; i++) if (!valid(z[i], none)) z[i] = NaN;
  let pixels: Uint8ClampedArray | undefined;
  if (photo) {
    const f = grid(photo),
      pw = Math.min(w, f.width),
      ph = Math.min(h, f.height);
    const [r, bg, b, a] = await preview(photo, photo.getSamplesPerPixel() === 4 ? [0, 1, 2, 3] : [0, 1, 2], 45, 95);
    pixels = new Uint8ClampedArray(w * h * 4);
    let overlap = 0;
    for (let i = 0; i < w * h; i++) {
      const u = Math.floor(((g.west - f.west + (((i % w) + 0.5) * g.width * g.dx) / w) * pw) / (f.width * f.dx));
      const v = Math.floor(
        ((f.north - g.north + ((Math.floor(i / w) + 0.5) * g.height * g.dy) / h) * ph) / (f.height * f.dy),
      );
      const j = v * pw + u;
      if (u < 0 || v < 0 || u >= pw || v >= ph || a?.[j] === 0 || !Number.isFinite(z[i]) || !(r[j] + bg[j] + b[j]))
        continue;
      pixels.set([r[j], bg[j], b[j], 255], 4 * i);
      overlap++;
    }
    if (!overlap) throw Error("align");
  }
  const result = detect(g, { w, h, z, rgb: pixels });
  const beds = findBeds(g, { w, h, z });
  relief = beds?.relief;
  cell = result.cell;
  send({ type: "ready", beds: beds && { spacing: beds.spacing, height: beds.height }, g, w, h, points: result.points, dsm: render(z), rgb: pixels });
}
async function add(x: number, y: number) {
  const c = Math.floor((x - g.west) / g.dx),
    r = Math.floor((g.north - y) / g.dy);
  if (c < 0 || r < 0 || c >= g.width || r >= g.height) throw Error("outside");
  const [z] = await image.readRasters({ window: [c, r, c + 1, r + 1], samples: [0], interleave: true });
  if (!valid(z, image.getGDALNoData())) throw Error("outside");
  send({ type: "added", point: { ...pixel(g, c, r), z, manual: true } });
}
async function build(points: GroundPoint[]) {
  const faces = tin(basePoints(g, points, relief), cell);
  if (!faces.length) throw Error("few");
  const rows = Math.min(256, Math.max(1, Math.floor(4_000_000 / g.width)));
  const none = image.getGDALNoData(),
    dtm: Blob[] = [],
    chm: Blob[] = [];
  let total = 0,
    covered = 0,
    negative = 0,
    py = 0;
  const terrain = new Float32Array(w * h).fill(NaN),
    canopy = terrain.slice();
  for (let r = 0; r < g.height; r += rows) {
    const n = Math.min(rows, g.height - r);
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
    while (py < h && Math.floor(((py + 0.5) * g.height) / h) < r + n) {
      const offset = (Math.floor(((py + 0.5) * g.height) / h) - r) * g.width;
      for (let px = 0; px < w; px++) {
        const i = offset + Math.floor(((px + 0.5) * g.width) / w);
        if (ground[i] !== NODATA) {
          terrain[py * w + px] = ground[i];
          canopy[py * w + px] = heights[i];
        }
      }
      py++;
    }
    dtm.push(await compress(ground));
    chm.push(await compress(heights));
    send({ pct: Math.round((100 * (r + n)) / g.height) });
  }
  if (!covered) throw Error("few");
  send({
    type: "built",
    w,
    h,
    dtm: geoTiff(g, rows, dtm),
    chm: geoTiff(g, rows, chm),
    terrain: render(terrain),
    canopy: render(canopy),
    coverage: covered / total,
    negative: negative / covered,
  });
}
self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    if (data.type === "detect") await load(data.dsm, data.rgb);
    else if (data.type === "add") await add(data.x, data.y);
    else await build(data.points);
  } catch (e) {
    send({ type: "error", error: e instanceof Error ? e.message : "read" });
  }
};

import { fromBlob, type GeoTIFFImage } from "geotiff";
import { grid } from "@/lib/grid";
import { readPreview } from "@/lib/preview";
import { valid } from "@/lib/strip";

const MAX = 1800;

function pick(images: GeoTIFFImage[]) {
  const full = images[0];
  const want = Math.min(MAX, Math.max(full.getWidth(), full.getHeight()));
  let chosen = full;
  let chosenSide = Math.max(full.getWidth(), full.getHeight());
  let fallback: GeoTIFFImage | undefined;
  let fallbackSide = 0;
  for (const image of images.slice(1)) {
    if (image.getSamplesPerPixel() !== full.getSamplesPerPixel()) continue;
    if (image.getWidth() >= full.getWidth() || image.getHeight() >= full.getHeight()) continue;
    const side = Math.max(image.getWidth(), image.getHeight());
    if (side >= want && (chosen === full || side < chosenSide)) {
      chosen = image;
      chosenSide = side;
    } else if (side > fallbackSide) {
      fallback = image;
      fallbackSide = side;
    }
  }
  return chosen === full && fallback ? fallback : chosen;
}

function render(z: Float32Array, w: number, h: number) {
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

self.onmessage = async ({ data: file }: MessageEvent<File>) => {
  try {
    const tiff = await fromBlob(file);
    const full = await tiff.getImage();
    const g = grid(full);
    const count = await tiff.getImageCount();
    const images = [full];
    for (let i = 1; i < count; i++) images.push(await tiff.getImage(i));
    const image = pick(images);
    const width = image.getWidth(),
      height = image.getHeight();
    const scale = Math.min(1, MAX / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const [z] = await readPreview(image, { col: 0, row: 0, width, height }, [0], w, h);
    const none = full.getGDALNoData() ?? image.getGDALNoData();
    for (let i = 0; i < z.length; i++) if (!valid(z[i], none)) z[i] = NaN;
    const preview = render(z, w, h);
    self.postMessage({ type: "preview", g, w, h, ...preview }, [preview.rgba.buffer]);
  } catch {
    self.postMessage({ type: "error" });
  }
};

import { fromArrayBuffer, fromBlob, type GeoTIFFImage } from "geotiff";
import { grid } from "./grid";
import type { Grid } from "./terrain";

const SIGNATURES = [
  [0x49, 0x49, 0x2a, 0x00],
  [0x4d, 0x4d, 0x00, 0x2a],
  [0x49, 0x49, 0x2b, 0x00],
  [0x4d, 0x4d, 0x00, 0x2b],
];

export function isTiff(bytes: Uint8Array) {
  return bytes.length >= 4 && SIGNATURES.some((signature) => signature.every((value, i) => bytes[i] === value));
}

function numeric(image: GeoTIFFImage) {
  const format = image.getSampleFormat(0);
  return format === 1 || format === 2 || format === 3;
}

// Header-only checks. Pixel reads stay in preview and detection.
export async function inspect(file: Blob, kind: "dsm" | "rgb"): Promise<Grid> {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (!isTiff(head)) throw Error("tiff");
  let image: GeoTIFFImage;
  try {
    const tiff = typeof FileReader === "undefined" ? await fromArrayBuffer(await file.arrayBuffer()) : await fromBlob(file);
    image = await tiff.getImage();
  } catch {
    throw Error("tiff");
  }
  if (kind === "dsm") {
    if (image.getSamplesPerPixel() !== 1 || !numeric(image)) throw Error("dsm");
  } else if (image.getSamplesPerPixel() < 3 || image.getBitsPerSample(0) !== 8) throw Error("rgb");
  const projected = Number(image.getGeoKeys()?.ProjectedCSTypeGeoKey);
  if (!(projected > 0 && projected !== 32767)) throw Error("grid");
  return grid(image);
}

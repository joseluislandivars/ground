import { NODATA, type Grid } from "./terrain";

// Assemble compressed strips without allocating another full-size raster.
// Use 64-bit offsets if the output exceeds the classic TIFF address space.
export async function compress(pixels: Float32Array<ArrayBuffer>) {
  const stream = new Blob([pixels]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Response(stream).blob();
}
export function geoTiff(g: Grid, rows: number, strips: Blob[]) {
  if (strips.length !== Math.ceil(g.height / rows)) throw Error("Incomplete raster");
  const sizes = strips.map((s) => s.size);
  const big = sizes.reduce((s, n) => s + n, 0) + 4096 + 16 * strips.length >= 2 ** 32;
  const ptr = big ? 8 : 4,
    base = big ? 16 : 8,
    entry = big ? 20 : 12;
  const offsets = sizes.map(() => 0);
  const tags: [number, number, number[]][] = [
    [256, 4, [g.width]],
    [257, 4, [g.height]],
    [258, 3, [32]],
    [259, 3, [8]],
    [262, 3, [1]],
    [273, big ? 16 : 4, offsets],
    [277, 3, [1]],
    [278, 4, [rows]],
    [279, 4, sizes],
    [284, 3, [1]],
    [339, 3, [3]],
    [33550, 12, [g.dx, g.dy, 0]],
    [33922, 12, [0, 0, 0, g.west, g.north, 0]],
    [34735, 3, [1, 1, 0, 4, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, g.epsg, 3076, 0, 1, 9001]],
    [42113, 2, Array.from(String(NODATA) + "\0", (c) => c.charCodeAt(0))],
  ];
  const head = new ArrayBuffer(4096 + strips.length * 16);
  const d = new DataView(head);
  const short = (i: number, n: number) => d.setUint16(i, n, true);
  const long = (i: number, n: number) => d.setUint32(i, n, true);
  const address = (i: number, n: number) => (big ? d.setBigUint64(i, BigInt(n), true) : long(i, n));
  short(0, 0x4949);
  short(2, big ? 43 : 42);
  if (big) short(4, 8);
  address(big ? 8 : 4, base);
  if (big) address(base, tags.length);
  else short(base, tags.length);
  const first = base + (big ? 8 : 2);
  let cursor = first + entry * tags.length + ptr;
  const align = (n: number) => Math.ceil(n / 8) * 8;
  const bytes = (type: number) => (type === 2 ? 1 : type === 3 ? 2 : type === 4 ? 4 : 8);
  let start = align(cursor);
  for (const [, type, values] of tags)
    if (bytes(type) * values.length > ptr) start += align(bytes(type) * values.length);
  let pos = start;
  sizes.forEach((n, i) => {
    offsets[i] = pos;
    pos += n;
  });
  tags.forEach(([tag, type, values], index) => {
    const at = first + index * entry;
    short(at, tag);
    short(at + 2, type);
    address(at + 4, values.length);
    let data = at + 4 + ptr;
    const n = bytes(type) * values.length;
    if (n > ptr) {
      cursor = align(cursor);
      address(data, cursor);
      data = cursor;
      cursor += n;
    }
    for (const v of values) {
      if (type === 2) d.setUint8(data, v);
      else if (type === 3) short(data, v);
      else if (type === 4) long(data, v);
      else if (type === 12) d.setFloat64(data, v, true);
      else address(data, v);
      data += bytes(type);
    }
  });
  return new Blob([head.slice(0, start), ...strips], { type: "image/tiff" });
}

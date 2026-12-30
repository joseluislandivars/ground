import type { Grid, Sample } from "./terrain";

export type Relief = { w: number; h: number; offsets: Float32Array };
export type Beds = { spacing: number; height: number; relief?: Relief };

function clamp(x: number) {
  return Math.min(1, Math.max(0, x));
}

// A moving mean in two passes. The window is several rows across.
function smooth(a: Float32Array, w: number, h: number, rx: number, ry: number) {
  const tmp = new Float32Array(a.length);
  function pass(
    src: Float32Array,
    dst: Float32Array,
    n: number,
    lines: number,
    stride: number,
    step: number,
    r: number,
  ) {
    for (let line = 0; line < lines; line++) {
      const start = line * step;
      let total = 0;
      for (let i = -r; i < n; i++) {
        if (i + r < n) total += src[start + (i + r) * stride];
        if (i > r) total -= src[start + (i - r - 1) * stride];
        if (i >= 0) dst[start + i * stride] = total / (2 * r + 1);
      }
    }
  }
  pass(a, tmp, w, h, 1, w, rx);
  pass(tmp, a, h, w, w, 1, ry);
}

// A repeated rise, fall and rise in the cross-row slope identifies the pitch.
// Work in metres so non-square pixels don't rotate the estimated normal.
function pattern({ z, w, h }: Sample, dx: number, dy: number) {
  let xx = 0,
    xy = 0,
    count = 0;
  for (let y = 1; y < h - 1; y += 2)
    for (let x = 1; x < w - 1; x += 2) {
      const i = y * w + x,
        a = (z[i + 1] - z[i - 1]) / (2 * dx),
        b = (z[i + w] - z[i - w]) / (2 * dy);
      const power = a * a + b * b;
      if (!(power > 0.08 ** 2 && power < 10 ** 2)) continue;
      xx += (a * a - b * b) / power;
      xy += (2 * a * b) / power;
      count++;
    }
  if (count < 100 || Math.hypot(xx, xy) < 0.2 * count) return;
  const angle = Math.atan2(xy, xx) / 2,
    u = Math.cos(angle) / dx,
    v = Math.sin(angle) / dy;
  const step = 1 / Math.max(Math.abs(u), Math.abs(v));
  const end = Math.min(Math.ceil(2.4 / step) + 1, Math.floor(Math.min(w, h) / 4));
  const start = Math.max(8, Math.ceil(0.45 / step));
  if (start >= end) return;
  const slope = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x,
        value = ((z[i + 1] - z[i - 1]) * u + (z[i + w] - z[i - w]) * v) / 2;
      if (Number.isFinite(value) && Number.isFinite(z[i])) slope[i] = Math.max(-0.45, Math.min(0.45, value));
    }
  const corr = new Float64Array(end + 1);
  // Sample correlations on a sparse grid. Limit work on very fine rasters.
  const skip = Math.max(2, Math.ceil(Math.sqrt((w * h * end) / 12000000)));
  for (let lag = 1; lag <= end; lag++) {
    const a = Math.round(u * step * lag),
      b = Math.round(v * step * lag),
      delta = a + w * b;
    let product = 0,
      power = 0;
    for (let y = Math.max(0, -b); y < h - Math.max(0, b); y += skip)
      for (let x = Math.max(0, -a); x < w - Math.max(0, a); x += skip) {
        const i = y * w + x,
          p = slope[i],
          q = slope[i + delta];
        product += p * q;
        power += p * p + q * q;
      }
    corr[lag] = power ? (2 * product) / power : 0;
  }
  for (let i = start; i < end; i++) {
    const peak = corr[i],
      left = corr[i - 1],
      right = corr[i + 1];
    if (peak < 0.25 || peak <= left || peak < right || corr[Math.round(i / 2)] > -0.18) continue;
    const spacing = step * (i + (0.5 * (right - left)) / (2 * peak - left - right));
    return { spacing, u, v, slope };
  }
}

// Estimate bed height only where an exposed, gently rounded ridge is
// visible between two low shoulders. Tall or abrupt crowns are canopy.
export function findBeds(g: Grid, s: Sample): Beds | undefined {
  const { w, h, z } = s,
    dx = (g.width * g.dx) / w,
    dy = (g.height * g.dy) / h;
  const pat = pattern(s, dx, dy);
  if (!pat) return;
  const { spacing, u, v, slope } = pat;
  const k = (2 * Math.PI) / spacing,
    ax = k * u * dx * dx,
    ay = k * v * dy * dy;
  const re = new Float32Array(w * h),
    im = new Float32Array(w * h);
  // Estimate the local phase rather than imposing a perfectly straight grid.
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        phase = ax * x + ay * y;
      re[i] = slope[i] * Math.cos(phase);
      im[i] = slope[i] * Math.sin(phase);
      slope[i] = Math.abs(slope[i]);
    }
  for (const a of [re, im, slope])
    smooth(a, w, h, Math.round((1.5 * spacing) / dx), Math.round((1.5 * spacing) / dy));
  const offsets = new Float32Array(w * h),
    heights: number[] = [],
    gaps: number[] = [];
  const blocks = new Set<number>(),
    gapBlocks = new Set<number>();
  let inspected = 0;
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x > w - 1 || y > h - 1 ? NaN : z[Math.round(y) * w + Math.round(x)];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        strength = Math.hypot(re[i], im[i]);
      if (strength < 0.018 || strength < 0.3 * slope[i] || !Number.isFinite(z[i])) continue;
      const phase = ax * x + ay * y;
      const crest = (re[i] * Math.sin(phase) - im[i] * Math.cos(phase)) / strength;
      const weight = clamp((strength - 0.018) / 0.03) * clamp((strength / slope[i] - 0.3) / 0.22);
      offsets[i] = (weight * (1 + crest)) / 2;
      if (crest < 0.97 || weight < 0.5) continue;
      const tx = u * spacing,
        ty = v * spacing;
      const l = at(x - tx / 2, y - ty / 2),
        r = at(x + tx / 2, y + ty / 2);
      const rise = z[i] - (l + r) / 2;
      if (!Number.isFinite(rise) || Math.abs(l - r) > 0.08 * spacing) continue;
      inspected++;
      if (rise < 0.03 || rise > Math.min(0.28, 0.24 * spacing)) continue;
      const a = at(x - tx / 4, y - ty / 4) - (3 * l + r) / 4;
      const b = at(x + tx / 4, y + ty / 4) - (l + 3 * r) / 4;
      if (!(Math.min(a, b) > 0.15 * rise && Math.max(a, b) < 0.88 * rise && Math.abs(a + b - rise) < 0.38 * rise))
        continue;
      heights.push(rise);
      const block = Math.floor((y * dy) / spacing) * w + Math.floor((x * dx) / spacing);
      blocks.add(block);
      // Prefer exposed crests within a planted row over compacted headlands.
      const alongX = (-v * dy * spacing) / (2 * dx),
        alongY = (u * dx * spacing) / (2 * dy);
      if (Math.min(at(x - alongX, y - alongY), at(x + alongX, y + alongY)) > z[i] + 0.18) {
        gaps.push(rise);
        gapBlocks.add(block);
      }
    }
  if (heights.length < Math.max(30, 0.02 * inspected) || blocks.size < 12) return { spacing, height: 0 };
  const sample = gaps.length >= 30 && gapBlocks.size >= 12 ? gaps : heights;
  sample.sort((a, b) => a - b);
  const height = sample[Math.floor(sample.length / 2)];
  for (let i = 0; i < offsets.length; i++) offsets[i] *= height;
  return { spacing, height, relief: { w, h, offsets } };
}

// Bilinear sampling of the same relief at point coordinates and raster centers.
export function lift(bed: Relief, u: number, v: number) {
  const { w, h, offsets } = bed;
  const x = Math.min(w - 1, Math.max(0, u * w - 0.5)),
    y = Math.min(h - 1, Math.max(0, v * h - 0.5));
  const col = Math.floor(x),
    row = Math.floor(y),
    i = row * w + col;
  const right = col + 1 < w ? 1 : 0,
    below = row + 1 < h ? w : 0;
  const a = x - col,
    b = y - row;
  return (
    (1 - b) * ((1 - a) * offsets[i] + a * offsets[i + right]) +
    b * ((1 - a) * offsets[i + below] + a * offsets[i + right + below])
  );
}

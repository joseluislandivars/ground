// Browser hints are deliberately coarse. Limit both simultaneous jobs and
// total strip pixels. Decoded tiles, previews and compressed files cost extra.
export function stripPlan(width: number, height: number, tile: number, cores = 1, memory?: number) {
  const small = cores < 4 || (memory !== undefined && memory <= 4);
  const budget = small ? 2_000_000 : memory === undefined ? 5_000_000 : 10_000_000;
  const limit = small || width * height < 2_000_000 ? 1 : Math.min(Math.floor(cores / 2), memory === undefined ? 2 : 4);
  // Prefer whole tile rows so two workers don't decompress the same tiles.
  const block = tile >= 1 && tile <= 256 && tile * width <= budget ? tile : 1;
  const lanes = Math.max(1, Math.min(limit, Math.floor(budget / (width * block))));
  const cap = Math.min(256, Math.floor(budget / (width * lanes)));
  const rows = Math.max(1, Math.floor(cap / block) * block);
  return { rows, lanes: Math.min(lanes, Math.ceil(height / rows)) };
}

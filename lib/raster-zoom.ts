import type { Map } from "maplibre-gl";
import proj4 from "proj4";
import type { Grid } from "@/lib/terrain";

function project(grid: Grid, x: number, y: number) {
  const zone = grid.epsg % 100;
  const crs = proj4(
    "+proj=utm +zone=" +
      zone +
      (grid.epsg >= 32700 ? " +south" : "") +
      (grid.epsg < 30000 ? " +datum=NAD83" : " +datum=WGS84") +
      " +units=m +no_defs",
    "WGS84",
  );
  return crs.forward([x, y]) as [number, number];
}

// One native raster pixel may cover at most this many screen pixels.
export const MAX_RASTER_PIXELS = 16;

export function sourcePixelScreenSize(map: Map, grid: Grid) {
  const x = grid.west + grid.dx * 0.5;
  const y = grid.north - grid.dy * 0.5;
  const a = map.project(project(grid, x, y));
  const b = map.project(project(grid, x + grid.dx, y));
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function rasterMaxZoom(map: Map, grid: Grid) {
  const size = sourcePixelScreenSize(map, grid);
  if (!(size > 0)) return map.getMaxZoom();
  return map.getZoom() + Math.log2(MAX_RASTER_PIXELS / size);
}

export function rasterResampling(map: Map, grid: Grid) {
  return sourcePixelScreenSize(map, grid) > 1 ? "nearest" : "linear";
}

export function applyRasterZoom(map: Map, grid: Grid) {
  const maxZoom = rasterMaxZoom(map, grid);
  if (Math.abs(map.getMaxZoom() - maxZoom) > 1e-6) map.setMaxZoom(maxZoom);
  const resampling = rasterResampling(map, grid);
  for (const id of ["surface", "mosaic-detail"]) {
    if (map.getLayer(id)) map.setPaintProperty(id, "raster-resampling", resampling);
  }
  const root = map.getContainer();
  root.dataset.rasterScale = sourcePixelScreenSize(map, grid).toFixed(3);
  root.dataset.rasterResampling = resampling;
}

import type { GeoTIFFImage } from "geotiff";
import type { Grid } from "./terrain";

export function grid(im: GeoTIFFImage): Grid {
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

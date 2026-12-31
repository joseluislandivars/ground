"use client";
import { watchDetail } from "@/lib/detail";
import { applyRasterZoom } from "@/lib/raster-zoom";
import "maplibre-gl/dist/maplibre-gl.css";
import { Map, ScaleControl, setWorkerUrl, LngLatBounds, type MapMouseEvent } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { Layers, Plus, Minus, LocateFixed } from "lucide-react";
import { LanguageToggle, useT } from "../locale";
import { BASEMAPS } from "./basemaps";
import type { Grid, GroundPoint } from "@/lib/terrain";
import proj4 from "proj4";
setWorkerUrl("/maplibre-gl-worker.mjs");
type XY = [number, number];
export function projection(g: Grid) {
  const zone = g.epsg % 100;
  return proj4(
    "+proj=utm +zone=" +
      zone +
      (g.epsg >= 32700 ? " +south" : "") +
      (g.epsg < 30000 ? " +datum=NAD83" : " +datum=WGS84") +
      " +units=m +no_defs",
    "WGS84",
  );
}
function corners(g: Grid) {
  const east = g.west + g.dx * g.width,
    south = g.north - g.dy * g.height;
  const crs = projection(g);
  return [
    [g.west, g.north],
    [east, g.north],
    [east, south],
    [g.west, south],
  ].map((x) => crs.forward(x) as XY) as [XY, XY, XY, XY];
}
function fit(map: Map, g: Grid) {
  const pts = corners(g),
    bb = new LngLatBounds(pts[0], pts[1]);
  pts.forEach((p) => bb.extend(p));
  const mobile = innerWidth < 768;
  map.fitBounds(bb, {
    duration: 350,
    maxZoom: 22,
    padding: mobile
      ? { left: 24, right: 24, top: 112, bottom: Math.floor(innerHeight * 0.6) + 30 }
      : { left: 70, right: 510, top: 55, bottom: 60 },
  });
}
export function Field({
  detailFile,
  grid,
  url,
  points,
  edit,
  onAdd,
  onRemove,
}: {
  detailFile: File | null;
  grid?: Grid;
  url?: string;
  points: GroundPoint[];
  edit: boolean;
  onAdd: (x: number, y: number) => void;
  onRemove: (i: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<Map | null>(null);
  const [satellite, setSatellite] = useState(true);
  const t = useT();
  useEffect(() => {
    const m = new Map({
      container: ref.current!,
      style: BASEMAPS.satellite,
      center: [0, 20],
      zoom: 1.6,
      maxPitch: 0,
      bearingSnap: 0,
      attributionControl: { compact: true },
    });
    m.addControl(new ScaleControl({ unit: "metric", maxWidth: 120 }), "bottom-left");
    m.on("style.load", () => {
      m.addSource("points", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({
        id: "points",
        source: "points",
        type: "circle",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 14, 3, 21, 5],
          "circle-color": ["case", ["get", "manual"], "#ffb400", "#00d6c1"],
          "circle-stroke-width": 1.4,
          "circle-stroke-color": "#102f2c",
        },
      });
      setMap(m);
    });
    return () => {
      m.remove();
    };
  }, []);
  useEffect(() => {
    if (map && grid) fit(map, grid);
  }, [map, grid]);
  useEffect(() => {
    if (!map || !url || !grid) return;
    map.addSource("surface", { type: "image", url, coordinates: corners(grid) });
    map.addLayer({ id: "surface", type: "raster", source: "surface", paint: { "raster-fade-duration": 0 } }, "points");
    applyRasterZoom(map, grid);
    return () => {
      if (map.getStyle()?.layers) {
        if (map.getLayer("surface")) map.removeLayer("surface");
        if (map.getSource("surface")) map.removeSource("surface");
      }
    };
  }, [grid, url, map]);
  useEffect(() => {
    if (detailFile && map && grid && url) return watchDetail(map, detailFile, corners(grid), "surface", grid, url);
  }, [detailFile, grid, url, map]);
  useEffect(() => {
    if (!map || !grid) return;
    const sync = () => applyRasterZoom(map, grid);
    sync();
    map.on("zoom", sync);
    map.on("resize", sync);
    return () => {
      map.off("zoom", sync);
      map.off("resize", sync);
    };
  }, [map, grid, url]);
  useEffect(() => {
    if (!map) return;
    const crs = grid && projection(grid);
    map.getSource<import("maplibre-gl").GeoJSONSource>("points")?.setData({
      type: "FeatureCollection",
      features: crs
        ? points.map((p, i) => ({
            type: "Feature",
            properties: { i, manual: !!p.manual },
            geometry: { type: "Point", coordinates: crs.forward([p.x, p.y]) },
          }))
        : [],
    });
  }, [map, grid, points]);
  useEffect(() => {
    if (!map || !grid || !edit) return;
    const click = (e: MapMouseEvent) => {
      const p = map.queryRenderedFeatures(e.point, { layers: ["points"] })[0];
      if (p) onRemove(Number(p.properties.i));
      else {
        const [x, y] = projection(grid).inverse(e.lngLat.toArray());
        onAdd(x, y);
      }
    };
    map.getCanvas().style.cursor = "crosshair";
    map.on("click", click);
    map.doubleClickZoom.disable();
    return () => {
      map.off("click", click);
      map.getCanvas().style.cursor = "";
      map.doubleClickZoom.enable();
    };
  }, [map, grid, edit, onAdd, onRemove]);
  return (
    <>
      <div className="map-root h-full" ref={ref} />
      <div className="map-chrome">
        <div className="glass pointer-events-auto w-fit rounded-full p-[5px]">
          <LanguageToggle className="bg-transparent" />
        </div>
        <div className="map-toolbar w-fit pointer-events-auto flex gap-2">
          <div className="map-tool-group glass flex overflow-hidden">
            <button aria-label={t("Zoom in")} onClick={() => map?.zoomIn()}>
              <Plus size={16} />
            </button>
            <button aria-label={t("Zoom out")} onClick={() => map?.zoomOut()}>
              <Minus size={16} />
            </button>
            {grid && (
              <button title={t("Fit field")} onClick={() => map && fit(map, grid)}>
                <LocateFixed size={16} />
              </button>
            )}
          </div>
          <div className="map-tool-group glass flex">
            <button
              title={t("Satellite basemap")}
              aria-pressed={satellite}
              onClick={() => {
                if (!map) return;
                map.setLayoutProperty("satellite", "visibility", satellite ? "none" : "visible");
                setSatellite(!satellite);
              }}
            >
              <Layers size={16} />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

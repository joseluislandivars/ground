"use client";
import { useEffect, useState, useRef } from "react";
import { Info, X, Undo2 } from "lucide-react";
import { useDocumentLanguage, useT } from "@/components/locale";
import { LocalRun } from "@/components/local-run";
import { Field, projection } from "@/components/map/field";
import type { Grid, GroundPoint } from "@/lib/terrain";

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function FileSlot({
  label,
  hint,
  file,
  accept,
  onFile,
  onClear,
}: {
  label: string;
  hint: string;
  file: File | null;
  accept: string;
  onFile: (file: File | null) => void;
  onClear?: () => void;
}) {
  const t = useT();
  return (
    <div className="file-row">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1 sm:flex-nowrap">
        <span className="shrink-0 text-sm">{label}</span>
        <span className="inline-flex shrink-0 text-muted" title={hint} aria-label={hint} tabIndex={0}>
          <Info size={14} />
        </span>
        {file && (
          <span className="min-w-0 truncate text-xs text-muted max-sm:basis-full" title={file.name}>
            {file.name}
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {file && onClear && (
          <button
            type="button"
            onClick={onClear}
            className="rounded-full p-1 text-muted hover:bg-black/5"
            aria-label={t("Remove") + " · " + label}
          >
            <X size={14} />
          </button>
        )}
        <label>
          <input
            className="sr-only"
            type="file"
            aria-label={label}
            accept={accept}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onFile(file);
              event.target.value = "";
            }}
          />
          <span className="inline-flex h-8 cursor-pointer items-center rounded-full bg-black/5 px-3 text-[13px]">
            {file ? t("Replace") : t("Choose")}
          </span>
        </label>
      </div>
    </div>
  );
}

type Layer = { url: string; lo?: number; hi?: number };
type Result = { dtm: Blob; chm: Blob; coverage: number; negative: number };
const errors: Record<string, string> = {
  grid: "Use a north-up UTM GeoTIFF in metres.",
  dsm: "Choose a single-band DSM with elevations in metres.",
  rgb: "Choose an 8-bit RGB GeoTIFF.",
  align: "Check that both files overlap and share a UTM zone and datum.",
  outside: "Choose a valid DSM pixel.",
  empty: "No usable elevations found.",
  few: "Add points around the field and in large gaps.",
};
export default function Ground() {
  useDocumentLanguage();
  const t = useT();
  const [dsm, setDsm] = useState<File | null>(null),
    [rgb, setRgb] = useState<File | null>(null);
  const [grid, setGrid] = useState<Grid>();
  const [beds, setBeds] = useState<{ spacing: number; height: number }>();
  const [points, setPoints] = useState<GroundPoint[]>([]);
  const [past, setPast] = useState<GroundPoint[][]>([]);
  const [layers, setLayers] = useState<Record<string, Layer>>({});
  const [layer, setLayer] = useState("DSM");
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false),
    [pct, setPct] = useState(0),
    [error, setError] = useState("");
  const [visible, show] = useState(true);
  const worker = useRef<Worker | null>(null);
  const update = (next: GroundPoint[]) => {
    setPast((p) => [...p.slice(-19), points]);
    setPoints(next);
    setError("");
  };
  useEffect(() => () => worker.current?.terminate(), []);
  function clear() {
    worker.current?.terminate();
    worker.current = null;
    setGrid(undefined);
    setBeds(undefined);
    setLayers({});
    setResult(undefined);
    setPast([]);
    setPoints([]);
    setError("");
    setBusy(false);
    show(true);
  }
  function run(type: "detect" | "build" | "add", x?: number, y?: number) {
    if (!dsm || busy) return;
    if (type === "detect") {
      clear();
      worker.current = new Worker(new URL("../workers/ground.ts", import.meta.url));
    }
    const job = worker.current;
    if (!job) return;
    setBusy(true);
    setPct(0);
    setError("");
    const fail = (key: string) => {
      setBusy(false);
      setError(errors[key] ?? "Could not read or process this raster. Check the files and try again.");
    };
    job.onerror = () => {
      clear();
      fail("read");
    };
    job.onmessage = ({ data: m }) => {
      if (worker.current !== job) return;
      if (m.pct !== undefined) {
        setPct(m.pct);
        return;
      }
      if (m.type === "error") {
        fail(m.error);
        return;
      }
      setBusy(false);
      if (m.type === "added") {
        if (!points.some((p) => p.x === m.point.x && p.y === m.point.y)) update([...points, m.point]);
        return;
      }
      const img = (p: { rgba: Uint8ClampedArray; lo?: number; hi?: number }): Layer => {
        const c = document.createElement("canvas");
        c.width = m.w;
        c.height = m.h;
        c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(p.rgba), m.w, m.h), 0, 0);
        return { url: c.toDataURL(), lo: p.lo, hi: p.hi };
      };
      if (m.type === "ready") {
        setGrid(m.g);
        setBeds(m.beds);
        setPoints(m.points);
        setLayers({ DSM: img(m.dsm), ...(m.rgb ? { RGB: img({ rgba: m.rgb }) } : {}) });
        setLayer(m.rgb ? "RGB" : "DSM");
      } else {
        setLayers((prev) => ({ ...prev, DTM: img(m.terrain), CHM: img(m.canopy) }));
        setLayer("DTM");
        setResult({ dtm: m.dtm, chm: m.chm, coverage: m.coverage, negative: m.negative });
        show(false);
      }
    };
    job.postMessage(type === "detect" ? { type, dsm, rgb } : type === "add" ? { type, x, y } : { type, points });
  }
  const active = layers[layer];
  const base = (dsm?.name ?? "field").replace(/(?:_dsm)?\.tiff?$/i, "");
  function savePoints() {
    const crs = projection(grid!);
    const features = points.map(({ x, y, z, manual }, i) => ({
      type: "Feature",
      properties: { fid: i + 1, elev_m: z, source: manual ? "manual" : "auto" },
      geometry: { type: "Point", coordinates: crs.forward([x, y]) },
    }));
    downloadBlob(
      new Blob([JSON.stringify({ type: "FeatureCollection", features })], { type: "application/geo+json" }),
      base + "_ground.geojson",
    );
  }
  const edit = !!grid && !result && !busy && visible;
  return (
    <main className="relative h-dvh">
      <Field
        detailFile={layer === "RGB" && !busy ? rgb : null}
        grid={grid}
        url={active?.url}
        points={visible ? points : []}
        edit={edit}
        onAdd={(x, y) => run("add", x, y)}
        onRemove={(i) => update(points.filter((_, j) => i !== j))}
      />
      <div className="sheet-frame">
        <section className="results-sheet glass flex flex-col rounded-3xl">
          <div className="flex items-center justify-between px-4 pt-4">
            <h1 className="text-lg font-semibold tracking-tight">Ground</h1>
            <span className="text-xs text-muted">{t("Files stay in this browser.")}</span>
          </div>
          <LocalRun />
          <fieldset disabled={busy} className="grid gap-1 px-4 py-2">
            <FileSlot
              label="DSM"
              hint={t(errors.dsm)}
              file={dsm}
              accept=".tif,.tiff"
              onFile={(file) => {
                clear();
                setDsm(file);
              }}
              onClear={() => {
                clear();
                setDsm(null);
              }}
            />
            <FileSlot
              label={t("RGB orthomosaic (optional)")}
              hint={t("Use aligned imagery to exclude green vegetation.")}
              file={rgb}
              accept=".tif,.tiff"
              onFile={(file) => {
                clear();
                setRgb(file);
              }}
              onClear={() => {
                clear();
                setRgb(null);
              }}
            />
            {!grid && <p>{t("Use a UTM DSM in metres. RGB helps find and review bare soil. All elevations come from the DSM.")}</p>}
          </fieldset>
          {grid && (
            <div className="border-t border-black/5 px-4 py-3 grid gap-2">
              <div className="flex gap-1">
                {Object.keys(layers).map((k) => (
                  <button className="chip flex-1" key={k} aria-pressed={layer === k} onClick={() => setLayer(k)}>
                    {k}
                  </button>
                ))}
              </div>
              {active?.lo != null && (
                <div className="flex gap-2 items-center text-xs text-muted">
                  {active.lo.toFixed(2)} m
                  <span className="h-2 rounded-full flex-1 bg-linear-to-r from-[#214558] to-[#ecd9a0]" />
                  {active.hi?.toFixed(2)} m
                </div>
              )}
              <div className="flex items-center justify-between gap-1">
                <strong className="text-sm font-medium">
                  {points.length} {t("ground points")}
                </strong>
                <div className="flex gap-1">
                  {edit && past.length > 0 && (
                    <button
                      title={t("Undo")}
                      className="chip"
                      onClick={() => {
                        setPoints(past.at(-1)!);
                        setPast(past.slice(0, -1));
                        setError("");
                      }}
                    >
                      <Undo2 size={15} />
                    </button>
                  )}
                  <button className="chip" onClick={() => show(!visible)}>
                    {t(visible ? "Hide points" : "Show points")}
                  </button>
                </div>
              </div>
              {beds && (
                beds.height ? (
                  <p>
                    {t("Raised beds")} · {beds.spacing.toFixed(2)} {t("m apart")} · {Math.round(beds.height * 100)}{" "}
                    {t("cm high (estimated)")}
                  </p>
                ) : (
                  <p className="warn">
                    {t("Rows detected. Bed height unclear. Using point interpolation only. Check a bare-soil flight.")}
                  </p>
                )
              )}
              {!result && (
                <>
                  <p>
                    {t(
                      "Check for bare soil throughout the field and along its edges. Click a point to remove it or click the map to add one.",
                    )}
                  </p>
                  <p className="warn">
                    {t(
                      points.length < 30
                        ? "Aim for at least 30 well-distributed points."
                        : "Review the suggested points before interpolating.",
                    )}{" "}
                    {t("Water or closed canopy can hide the ground. Use a bare-soil flight if needed.")}
                  </p>
                </>
              )}
              {result && (
                <>
                  <p>
                    {(result.coverage * 100).toFixed(1)}% {t("of valid DSM pixels covered")} ·{" "}
                    {(result.negative * 100).toFixed(1)}% {t("negative heights")}
                  </p>
                  <p className="warn">
                    {t("Check wide spans between points. Areas outside the mesh stay NoData. CHM keeps negative values.")}
                  </p>
                  <div className="flex gap-1">
                    <button className="chip flex-1" onClick={() => downloadBlob(result.dtm, base + "_dtm.tif")}>
                      DTM · TIFF
                    </button>
                    <button className="chip flex-1" onClick={() => downloadBlob(result.chm, base + "_chm.tif")}>
                      CHM · TIFF
                    </button>
                  </div>
                </>
              )}
              {!!points.length && (
                <button className="text-blue text-xs text-left w-fit" onClick={savePoints}>
                  {t("Save points")} · GeoJSON
                </button>
              )}
            </div>
          )}
          {error && (
            <p role="alert" className="text-red-700 px-4 py-2">
              {t(error)}
            </p>
          )}
          <div className="px-4 pb-3 pt-1">
            {busy ? (
              <button className="primary" onClick={clear}>
                {t("Stop")} · {pct}%
              </button>
            ) : result ? (
              <button
                className="primary"
                onClick={() => {
                  setResult(undefined);
                  setLayers(({ DSM, RGB }): Record<string, Layer> => (RGB ? { DSM, RGB } : { DSM }));
                  setLayer(rgb ? "RGB" : "DSM");
                  show(true);
                }}
              >
                {t("Review points")}
              </button>
            ) : (
              <button
                className="primary"
                disabled={!dsm || (!!grid && points.length < 3)}
                onClick={() => run(grid ? "build" : "detect")}
              >
                {t(grid ? "Interpolate DTM" : "Find ground points")}
              </button>
            )}
          </div>
          <p className="border-t border-black/5 px-4 py-3">
            {t("Developed by")} <strong>Jose L. Landivar Scott</strong>.{" "}
            {t("Ground is a personal project and is not affiliated with or endorsed by Texas A&M AgriLife Research.")}
          </p>
        </section>
      </div>
    </main>
  );
}

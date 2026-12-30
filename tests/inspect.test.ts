import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { inspect, isTiff } from "@/lib/inspect";

it("accepts classic TIFF and BigTIFF signatures and rejects other files", () => {
  expect(isTiff(Uint8Array.of(0x49, 0x49, 0x2a, 0x00))).toBe(true);
  expect(isTiff(Uint8Array.of(0x4d, 0x4d, 0x00, 0x2a))).toBe(true);
  expect(isTiff(Uint8Array.of(0x49, 0x49, 0x2b, 0x00))).toBe(true);
  expect(isTiff(Uint8Array.of(0x4d, 0x4d, 0x00, 0x2b))).toBe(true);
  expect(isTiff(Uint8Array.of(0x49, 0x49, 0x2a))).toBe(false);
  expect(isTiff(new TextEncoder().encode("id,x,y\n"))).toBe(false);
});

it("accepts the sample DSM and RGB GeoTIFFs", async () => {
  const dsm = new Blob([Uint8Array.from(await readFile("public/sample/DSM.tif"))]);
  const rgb = new Blob([Uint8Array.from(await readFile("public/sample/RGB.tif"))]);
  await expect(inspect(dsm, "dsm")).resolves.toMatchObject({ epsg: 32636, width: 1616, height: 2957 });
  await expect(inspect(rgb, "rgb")).resolves.toMatchObject({ epsg: 32636, width: 1616, height: 2957 });
});

it("rejects a CSV, a truncated TIFF, and swapped DSM/RGB roles", async () => {
  await expect(inspect(new Blob(["fid,x,y\n1,0,0\n"]), "dsm")).rejects.toThrow("tiff");
  await expect(inspect(new Blob([Uint8Array.of(0x49, 0x49, 0x2a, 0x00, 0, 0, 0, 0)]), "dsm")).rejects.toThrow("tiff");
  const dsm = new Blob([Uint8Array.from(await readFile("public/sample/DSM.tif"))]);
  const rgb = new Blob([Uint8Array.from(await readFile("public/sample/RGB.tif"))]);
  await expect(inspect(rgb, "dsm")).rejects.toThrow("dsm");
  await expect(inspect(dsm, "rgb")).rejects.toThrow("rgb");
});

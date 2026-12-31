import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { inspect, isTiff } from "@/lib/inspect";

async function blob(path: string) {
  return new Blob([Uint8Array.from(await readFile(path))]);
}

it("recognises the sample GeoTIFF signatures and rejects the README", async () => {
  const dsm = await readFile("public/sample/DSM.tif");
  const rgb = await readFile("public/sample/RGB.tif");
  const readme = await readFile("README.md");
  expect(isTiff(dsm.subarray(0, 4))).toBe(true);
  expect(isTiff(rgb.subarray(0, 4))).toBe(true);
  expect(isTiff(readme.subarray(0, 4))).toBe(false);
});

it("accepts the sample DSM and RGB GeoTIFFs", async () => {
  await expect(inspect(await blob("public/sample/DSM.tif"), "dsm")).resolves.toMatchObject({
    epsg: 32636,
    width: 1616,
    height: 2957,
  });
  await expect(inspect(await blob("public/sample/RGB.tif"), "rgb")).resolves.toMatchObject({
    epsg: 32636,
    width: 1616,
    height: 2957,
  });
});

it("rejects the README and swapped DSM/RGB roles", async () => {
  await expect(inspect(await blob("README.md"), "dsm")).rejects.toThrow("tiff");
  await expect(inspect(await blob("public/sample/RGB.tif"), "dsm")).rejects.toThrow("dsm");
  await expect(inspect(await blob("public/sample/DSM.tif"), "rgb")).rejects.toThrow("rgb");
});

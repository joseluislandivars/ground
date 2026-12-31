import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: "en-US" });
  await page.route("https://**/*", (route) => route.abort());
  await page.goto(process.env.GROUND_URL || "http://127.0.0.1:4723");
  await page.locator("input[type=file]").first().setInputFiles("public/sample/DSM.tif");
  await page.getByTitle("Fit field").waitFor();
  await page.waitForTimeout(500);
  const map = page.locator(".map-root");
  const fitted = Number(await map.getAttribute("data-raster-scale"));
  assert.ok(fitted > 0 && fitted < 1, "fitted view should stay below one screen pixel per source pixel");

  const box = await map.boundingBox();
  const cursor = { x: box.x + 360, y: box.y + 420 };
  await page.mouse.move(cursor.x, cursor.y);
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(400);
  const afterWheel = Number(await map.getAttribute("data-raster-scale"));
  assert.ok(afterWheel > fitted, "wheel zoom should move closer");

  for (let i = 0; i < 40; i++) {
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(400);
  const scale = Number(await map.getAttribute("data-raster-scale"));
  assert.ok(scale > 1, "max zoom should pass one screen pixel per source pixel");
  assert.ok(scale <= 16.05, "max zoom should stop at 16 screen pixels per source pixel");
  assert.equal(await map.getAttribute("data-raster-resampling"), "nearest");
  if (process.env.OUT) await page.screenshot({ path: process.env.OUT + "/ground-zoom-16x.png" });
  console.log("Raster zoom checks passed at", scale.toFixed(2), "screen pixels per source pixel");
} finally {
  await browser.close();
}

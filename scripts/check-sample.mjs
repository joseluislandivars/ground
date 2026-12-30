import assert from "node:assert/strict";
import { chromium } from "playwright";
import { fromArrayBuffer, fromFile } from "geotiff";
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error" && !msg.text().includes("arcgisonline") && !msg.text().includes("ERR_FAILED"))
      console.log(msg.text().slice(0, 160));
  });
  await page.route("https://**/*", (r) => r.abort());
  await page.goto(process.env.GROUND_URL || "http://127.0.0.1:4723");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const inputs = page.locator("input[type=file]");
  const root = process.env.EXAMPLE || "public/sample";
  await inputs.first().setInputFiles(root + "/DSM.tif");
  if (!process.env.ONLY_DSM) await inputs.last().setInputFiles(root + "/RGB.tif");
  await page.waitForFunction(() => {
    const find = [...document.querySelectorAll("button")].find((el) => el.textContent === "Find ground points");
    return find && !find.disabled;
  });
  async function wait(name) {
    await button(name).or(page.locator("section [role=alert]")).waitFor({ timeout: 90000 });
    if (await page.locator("section [role=alert]").count())
      throw Error(await page.locator("section [role=alert]").innerText());
    await page.waitForTimeout(600);
    console.log((await page.locator("section").innerText()).slice(100, 390));
  }
  await button("Find ground points").click();
  await wait("Interpolate DTM");
  async function save(name, file) {
    const [download] = await Promise.all([page.waitForEvent("download"), button(name).click()]);
    if (process.env.OUT) await download.saveAs(process.env.OUT + "/" + file);
    const parts = [];
    for await (const p of await download.createReadStream()) parts.push(p);
    return Buffer.concat(parts);
  }
  const points = JSON.parse(await save("Save points · GeoJSON", "points.geojson"));
  assert.ok(points.features.length >= 30);
  if (process.env.OUT) await page.screenshot({ path: process.env.OUT + "/points.jpg" });
  if (!process.env.EXAMPLE) {
    await page.mouse.click(500, 440);
    await page.getByTitle("Undo").click();
    await page.getByText(points.features.length + " ground points", { exact: true }).waitFor();
  }
  await button("Interpolate DTM").click();
  await wait("Review points");
  const source = await fromFile(root + "/DSM.tif");
  const input = await source.getImage();
  for (const k of ["DTM", "CHM"]) {
    const bytes = await save(k + " · TIFF", k + ".tif");
    const im = await (await fromArrayBuffer(Uint8Array.from(bytes).buffer)).getImage();
    console.log(k, im.getWidth(), im.getHeight(), im.getOrigin(), im.getResolution(), im.getGDALNoData());
    assert.equal(im.getGDALNoData(), -9999);
    if (!process.env.EXAMPLE) {
      const [z] = await im.readRasters();
      assert.equal(im.getWidth(), input.getWidth());
      assert.equal(im.getHeight(), input.getHeight());
      assert.deepEqual(im.getOrigin().slice(0, 2), input.getOrigin().slice(0, 2));
      assert.ok(z.every(Number.isFinite));
      assert.ok(z.some((n) => n !== -9999));
    }
  }
  if (process.env.OUT) await page.screenshot({ path: process.env.OUT + "/result.jpg" });
  await source.close();
  await button("Review points").click();
  await button("Hide points").click();
  await button("Show points").click();
  await button("es").click();
  await button("Interpolar DTM").waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.locator("section").evaluate((el) => el.scrollWidth - el.clientWidth), 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { localPort } from "./port.mjs";

const port = await localPort(4731);
const url = "http://127.0.0.1:" + port;
const next = "node_modules/next/dist/bin/next";

function startServer() {
  const child = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "-p", String(port)], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  return child;
}

async function waitForServer(child) {
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error("Local server exited before it became ready.");
    const response = await fetch(url + "/api/local-health", { signal: AbortSignal.timeout(1000) }).catch(() => null);
    if (response?.ok) {
      const body = await response.json();
      assert.equal(body.ok, true);
      assert.equal(body.app, "Ground");
      assert.equal(response.headers.get("cache-control"), "no-store");
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Local server did not start.");
}

async function stopServer(child) {
  if (child.exitCode !== null || child.signalCode) return;
  child.kill("SIGTERM");
  await new Promise((resolve) => child.once("exit", resolve));
}

let server = startServer();
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  await waitForServer(server);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
  await page.route("https://**/*", (route) => route.abort());
  await page.goto(url);
  await page.getByText("Running locally").waitFor();
  await page.locator("input[type=file]").first().setInputFiles("public/sample/DSM.tif");
  await page.getByTitle("Fit field").waitFor();
  assert.equal(await page.getByText("Ground stopped running").count(), 0);

  await stopServer(server);
  await page.getByText("Ground stopped running").waitFor({ timeout: 12000 });
  const banner = page.getByRole("alert");
  assert.equal(await banner.locator("svg").count(), 1);
  assert.equal(await banner.getByRole("button", { name: "Reload page", exact: true }).evaluate((button) => getComputedStyle(button).backgroundColor), "rgb(220, 38, 38)");
  await page.getByText("Stopped", { exact: true }).first().waitFor({ timeout: 12000 });
  assert.equal(await page.getByRole("button", { name: "Stopped", exact: true }).isDisabled(), true);
  assert.equal(await page.locator("input[type=file]").first().isDisabled(), true);
  await page.screenshot({ path: process.env.OUT ? process.env.OUT + "/local-server-stopped.png" : "/tmp/ground-local-stopped.png" });

  server = startServer();
  await waitForServer(server);
  await page.getByText("Ground stopped running").waitFor({ state: "hidden", timeout: 12000 });
  await page.getByText("Running locally").waitFor();
  console.log("Local server stop and restart checks passed");
} finally {
  await browser.close();
  await stopServer(server);
}

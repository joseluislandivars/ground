import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, expect, it } from "vitest";
import { acquireFolderLock, FOLDER_OPEN } from "../scripts/lock.mjs";

const sockets: string[] = [];
const children: ReturnType<typeof spawn>[] = [];

function socketPath() {
  const path = join(tmpdir(), `setup-ground-lock-${process.pid}-${sockets.length}.sock`);
  sockets.push(path);
  return path;
}

function waitFor(child: ReturnType<typeof spawn>, text: string) {
  return new Promise<void>((resolve, reject) => {
    const onData = (chunk: Buffer) => {
      if (String(chunk).includes(text)) {
        child.stdout?.off("data", onData);
        resolve();
      }
    };
    child.stdout?.on("data", onData);
    child.once("exit", (code, signal) => reject(new Error(`helper exited ${code ?? signal}`)));
    child.once("error", reject);
  });
}

async function holdSocket(path: string) {
  const child = spawn(
    process.execPath,
    [
      "-e",
      `const { createServer } = require("node:net");
       const lock = createServer();
       lock.listen(${JSON.stringify(path)}, () => process.stdout.write("ready\\n"));
       setInterval(() => {}, 1000);`,
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  children.push(child);
  await waitFor(child, "ready");
  return child;
}

async function staleSocket(path: string) {
  const child = await holdSocket(path);
  child.kill("SIGKILL");
  await new Promise((resolve) => child.once("exit", resolve));
  expect(existsSync(path)).toBe(true);
}

afterEach(async () => {
  for (const child of children.splice(0)) {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  }
  for (const path of sockets.splice(0)) {
    try {
      const lock = await acquireFolderLock(path, false);
      lock.close();
    } catch {
      // The helper may still own a live socket; the kill above releases it.
    }
  }
});

it("reclaims a real stale Unix socket left by a killed listener", async () => {
  const path = socketPath();
  await staleSocket(path);
  const lock = await acquireFolderLock(path, false);
  expect(existsSync(path)).toBe(true);
  lock.close();
});

it("keeps the existing message when the folder lock is still held", async () => {
  const path = socketPath();
  await holdSocket(path);
  await expect(acquireFolderLock(path, false)).rejects.toThrow(FOLDER_OPEN);
});

it.each(["SIGINT", "SIGTERM", "SIGHUP"] as const)("closes the lock and child server on %s", async (signal) => {
  const path = socketPath();
  const lockUrl = pathToFileURL(join(process.cwd(), "scripts/lock.mjs")).href;
  const child = spawn(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { spawn } from "node:child_process";
       import { acquireFolderLock, closeLockOnStop } from ${JSON.stringify(lockUrl)};
       const lock = await acquireFolderLock(process.env.LOCK_SOCKET, false);
       const server = spawn("sleep", ["30"], { stdio: "ignore" });
       closeLockOnStop(lock, () => server);
       server.once("exit", () => process.exit(0));
       process.stdout.write("ready " + server.pid + "\\n");
       setInterval(() => {}, 1000);`,
    ],
    { env: { ...process.env, LOCK_SOCKET: path }, stdio: ["ignore", "pipe", "inherit"] },
  );
  children.push(child);
  const ready = await new Promise<string>((resolve, reject) => {
    child.stdout?.on("data", (chunk) => {
      const text = String(chunk);
      if (text.includes("ready")) resolve(text);
    });
    child.once("exit", (code, signal) => reject(new Error(`helper exited ${code ?? signal}`)));
    child.once("error", reject);
  });
  const pid = Number(ready.trim().split(/\s+/)[1] || 0);
  child.kill(signal);
  const [code, exited] = await new Promise<[number | null, NodeJS.Signals | null]>((resolve) =>
    child.once("exit", (exitCode, exitSignal) => resolve([exitCode, exitSignal])),
  );
  expect(code === 0 || exited === signal).toBe(true);
  expect(existsSync(path)).toBe(false);
  if (pid) expect(() => process.kill(pid, 0)).toThrow();
});

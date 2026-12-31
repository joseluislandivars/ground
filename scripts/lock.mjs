import { unlink } from "node:fs/promises";
import { connect, createServer } from "node:net";

export const FOLDER_OPEN = "This folder is already open. Check the other terminal window.";

function listen(socket) {
  const lock = createServer();
  return new Promise((resolve, reject) => {
    lock.once("error", reject);
    lock.listen(socket, () => {
      lock.unref();
      resolve(lock);
    });
  });
}

function live(socket) {
  return new Promise((resolve) => {
    const client = connect(socket);
    client.once("connect", () => {
      client.end();
      resolve(true);
    });
    client.once("error", (error) => {
      resolve(error.code !== "ECONNREFUSED" && error.code !== "ENOENT");
    });
  });
}

// A killed launcher can leave the Unix socket behind. Reclaim it only when
// nothing accepts connections. Windows named pipes stay unchanged.
export async function acquireFolderLock(socket, windows = process.platform === "win32") {
  try {
    return await listen(socket);
  } catch (error) {
    if (windows || error.code !== "EADDRINUSE") throw Error(FOLDER_OPEN);
  }
  if (await live(socket)) throw Error(FOLDER_OPEN);
  try {
    await unlink(socket);
  } catch (error) {
    if (error.code !== "ENOENT") throw Error(FOLDER_OPEN);
  }
  try {
    return await listen(socket);
  } catch {
    throw Error(FOLDER_OPEN);
  }
}

export function closeLockOnStop(lock, getServer, onStop) {
  const stop = () => {
    onStop?.();
    const server = getServer();
    if (server) server.kill();
    else lock.close();
  };
  process.once("exit", () => lock.close());
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  process.once("SIGHUP", stop);
  return stop;
}

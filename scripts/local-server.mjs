// Serves build output, plus one read-only report of the macOS clock's offset
// measured by /usr/bin/sntp. No writes, no clock changes, no npm runtime.
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { execFile } from "node:child_process";
import { realpath, stat } from "node:fs/promises";
import { resolve, sep, extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};
export const OFFSET_PATH = "/clock-offset";
// sntp prints "+0.030533 +/- 0.037408 time.apple.com 17.253.114.35".
// Offset is NTP time minus system time: positive means the Mac is behind.
export function parseSntp(output) {
  const match = /^([+-]\d+(?:\.\d+)?) \+\/- (\d+(?:\.\d+)?) (\S+)/m.exec(
    output,
  );
  if (!match) return null;
  return {
    offsetMs: Math.round(Number(match[1]) * 1000),
    uncertaintyMs: Math.round(Number(match[2]) * 1000),
    source: match[3],
  };
}
// Measures only; the result is shown, never applied to the displayed time.
// One measurement at start, then only when the app asks and the last attempt
// is old: nothing runs while no window is open.
export function createOffsetMonitor({
  measure = () =>
    new Promise((resolve, reject) =>
      execFile(
        "/usr/bin/sntp",
        ["-t", "5", "time.apple.com"],
        { timeout: 15_000 },
        (error, stdout) => (error ? reject(error) : resolve(stdout)),
      ),
    ),
  maxAgeMs = 10 * 60_000,
  retryMs = 60_000,
  now = Date.now,
} = {}) {
  let latest = null,
    lastError = null,
    attemptedAt = 0,
    pending = null;
  async function run() {
    attemptedAt = now();
    try {
      const parsed = parseSntp(await measure());
      if (!parsed) throw new Error("Unrecognized sntp output");
      latest = { ...parsed, measuredAt: now() };
      lastError = null;
    } catch (error) {
      lastError = { message: String(error?.message ?? error), at: now() };
    }
  }
  function measureOnce() {
    // Concurrent requests share one sntp run.
    pending ??= run().finally(() => (pending = null));
    return pending;
  }
  const ready = measureOnce();
  return {
    ready,
    async report() {
      const wait = lastError ? retryMs : maxAgeMs;
      if (now() - attemptedAt >= wait) await measureOnce();
      else if (pending) await pending;
      return { latest, lastError };
    },
  };
}
export async function createStaticServer(directory, offsetMonitor) {
  const root = await realpath(directory);
  const server = createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Sol-Clock", "static-v1");
    res.setHeader("X-Sol-Clock-Pid", String(process.pid));
    res.setHeader("Cache-Control", "no-cache");
    const reply = (status, text) => {
      res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(req.method === "HEAD" ? "" : text);
    };
    if (req.headers.host !== `127.0.0.1:${server.address().port}`) {
      reply(403, "Loopback host required");
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("Allow", "GET, HEAD");
      reply(405, "Read only");
      return;
    }
    let pathname;
    try {
      pathname = decodeURIComponent((req.url ?? "/").split("?")[0]);
    } catch {
      reply(400, "Invalid path");
      return;
    }
    if (offsetMonitor && pathname === OFFSET_PATH) {
      const report = await offsetMonitor.report();
      const body = JSON.stringify(report);
      res.writeHead(report.latest ? 200 : 503, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Content-Length": Buffer.byteLength(body),
      });
      res.end(req.method === "HEAD" ? "" : body);
      return;
    }
    const path = resolve(
      root,
      `.${pathname === "/" ? "/index.html" : pathname}`,
    );
    if (
      !path.startsWith(root + sep) ||
      pathname.split("/").some((part) => part.startsWith("."))
    ) {
      reply(403, "Forbidden");
      return;
    }
    try {
      const actual = await realpath(path);
      if (!actual.startsWith(root + sep)) {
        reply(403, "Forbidden");
        return;
      }
      const info = await stat(actual);
      if (!info.isFile()) {
        reply(404, "Not found");
        return;
      }
      res.writeHead(200, {
        "Content-Type": mime[extname(actual)] ?? "application/octet-stream",
        "Content-Length": info.size,
      });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      const stream = createReadStream(actual);
      stream.on("error", () => res.destroy());
      stream.pipe(res);
    } catch (error) {
      reply(
        error.code === "ENOENT" || error.code === "ENOTDIR" ? 404 : 500,
        "File unavailable",
      );
    }
  });
  return server;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const { values } = parseArgs({
    options: {
      root: {
        type: "string",
        default: fileURLToPath(new URL("../dist", import.meta.url)),
      },
      port: { type: "string", default: "4173" },
      host: { type: "string", default: "127.0.0.1" },
    },
  });
  if (
    values.host !== "127.0.0.1" ||
    !Number.isInteger(Number(values.port)) ||
    Number(values.port) < 1 ||
    Number(values.port) > 65535
  )
    throw new Error("Use 127.0.0.1 and a valid port.");
  const offsetMonitor = createOffsetMonitor();
  const server = await createStaticServer(values.root, offsetMonitor);
  server.on("error", (error) => {
    console.error(`Sol server: ${error.message}`);
    process.exit(1);
  });
  server.listen(Number(values.port), "127.0.0.1", () =>
    console.log(`Sol: http://127.0.0.1:${values.port}/ — ${values.root}`),
  );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => {
      server.close(() => process.exit(0));
      server.closeAllConnections();
    });
}

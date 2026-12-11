import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, writeFile, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request } from "node:http";
// prettier-ignore
// @ts-expect-error JavaScript host tooling has no browser TypeScript declarations.
import { createOffsetMonitor, createStaticServer, parseSntp } from "../scripts/local-server.mjs";
// prettier-ignore
// @ts-expect-error JavaScript host tooling has no browser TypeScript declarations.
import { checkBuild, launchAgentPlist, stopJob } from "../scripts/local-service.mjs";
let root: string, origin: string, server: ReturnType<typeof createStaticServer>;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "sol-static-"));
  await mkdir(join(root, "dist"));
  await mkdir(join(root, "dist", "assets"));
  await writeFile(join(root, "dist", "index.html"), "<h1>Sol</h1>");
  await writeFile(join(root, "dist", "sw.js"), "// worker");
  await writeFile(join(root, "dist", "assets", "app.js"), "const a=1");
  await writeFile(join(root, "dist", "manifest.webmanifest"), "{}");
  await writeFile(join(root, "secret.txt"), "secret");
  await symlink(join(root, "secret.txt"), join(root, "dist", "linked.txt"));
  server = await createStaticServer(join(root, "dist"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => {
  if (server) await new Promise<void>((resolve) => server.close(resolve));
  if (root) await rm(root, { recursive: true, force: true });
});
function raw(path: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; body: string }>((resolve) => {
    const req = request(origin + path, { headers }, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode!, body }));
    });
    req.end();
  });
}
describe("local dist-only server", () => {
  it("serves the built entry point at the fixed loopback interface", async () => {
    const res = await fetch(origin);
    expect(await res.text()).toBe("<h1>Sol</h1>");
    expect(res.headers.get("x-sol-clock-pid")).toBe(String(process.pid));
    expect(server.address().address).toBe("127.0.0.1");
  });
  it("supports HEAD and service-worker/manifest MIME without stale caching", async () => {
    const res = await fetch(origin + "/sw.js", { method: "HEAD" });
    expect(res.headers.get("content-type")).toContain("javascript");
    expect(res.headers.get("cache-control")).toBe("no-cache");
    expect(await res.text()).toBe("");
    expect(
      (await fetch(origin + "/manifest.webmanifest")).headers.get(
        "content-type",
      ),
    ).toContain("manifest+json");
  });
  it("serves assets but never serves arbitrary missing routes as index", async () => {
    expect(await (await fetch(origin + "/assets/app.js")).text()).toBe(
      "const a=1",
    );
    expect((await fetch(origin + "/package.json")).status).toBe(404);
    expect((await fetch(origin + "/api")).status).toBe(404);
  });
  it("rejects non-read requests", async () => {
    expect((await fetch(origin, { method: "POST" })).status).toBe(405);
  });
  it("rejects traversal, external symlinks and malformed escapes", async () => {
    expect((await raw("/%2e%2e%2fsecret.txt")).status).toBe(403);
    expect((await fetch(origin + "/linked.txt")).status).toBe(403);
    expect((await raw("/%GG")).status).toBe(400);
  });
  it("rejects untrusted Host headers", async () => {
    expect((await raw("/", { Host: "attacker.example" })).status).toBe(403);
  });
});
describe("clock offset report", () => {
  it("parses sntp output with NTP-minus-system sign in milliseconds", () => {
    expect(
      parseSntp(
        "sntp 4.2.8p10@1.3728-o\n+0.030533 +/- 0.037408 time.apple.com 17.253.114.35\n",
      ),
    ).toEqual({ offsetMs: 31, uncertaintyMs: 37, source: "time.apple.com" });
    expect(parseSntp("-1.250000 +/- 0.010000 time.apple.com 1.2.3.4")).toEqual({
      offsetMs: -1250,
      uncertaintyMs: 10,
      source: "time.apple.com",
    });
    expect(parseSntp("sntp: no response from time.apple.com")).toBeNull();
  });
  it("serves the latest measurement as uncached JSON and keeps it after a failure", async () => {
    const outputs = [
      "+0.020000 +/- 0.030000 time.apple.com 1.2.3.4",
      "garbage",
    ];
    const monitor = createOffsetMonitor({
      measure: async () => outputs.shift()!,
      now: () => 1_000,
    });
    await monitor.ready;
    const offsetServer = await createStaticServer(join(root, "dist"), monitor);
    await new Promise<void>((resolve) =>
      offsetServer.listen(0, "127.0.0.1", resolve),
    );
    const url = `http://127.0.0.1:${offsetServer.address().port}/clock-offset`;
    try {
      const res = await fetch(url);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({
        latest: {
          offsetMs: 20,
          uncertaintyMs: 30,
          source: "time.apple.com",
          measuredAt: 1_000,
        },
        lastError: null,
      });
      expect((await fetch(url, { method: "POST" })).status).toBe(405);
    } finally {
      await new Promise<void>((resolve) => offsetServer.close(resolve));
    }
  });
  it("measures only when asked and the last attempt is old", async () => {
    let clock = 0,
      calls = 0;
    const outputs = [
      "+0.010000 +/- 0.030000 time.apple.com 1.2.3.4",
      "+0.020000 +/- 0.030000 time.apple.com 1.2.3.4",
      "garbage",
      "+0.040000 +/- 0.030000 time.apple.com 1.2.3.4",
    ];
    let release = () => {};
    const monitor = createOffsetMonitor({
      measure: async () => {
        calls++;
        if (calls === 2)
          await new Promise<void>((resolve) => (release = resolve));
        return outputs.shift()!;
      },
      maxAgeMs: 600_000,
      retryMs: 60_000,
      now: () => clock,
    });
    await monitor.ready;
    expect(calls).toBe(1);
    // Nothing runs on a timer: a long quiet period costs no measurement.
    clock = 599_999;
    expect((await monitor.report()).latest.offsetMs).toBe(10);
    expect(calls).toBe(1);
    // Once stale, concurrent requests share one new measurement.
    clock = 600_000;
    const both = Promise.all([monitor.report(), monitor.report()]);
    await new Promise((resolve) => setTimeout(resolve, 10));
    release();
    const [a, b] = await both;
    expect([a.latest.offsetMs, b.latest.offsetMs, calls]).toEqual([20, 20, 2]);
    // A failure keeps the last value and is retried after retryMs, not maxAgeMs.
    clock = 1_200_000;
    expect(await monitor.report()).toMatchObject({
      latest: { offsetMs: 20 },
      lastError: { message: "Unrecognized sntp output" },
    });
    clock = 1_259_999;
    await monitor.report();
    expect(calls).toBe(3);
    clock = 1_260_000;
    expect(await monitor.report()).toMatchObject({
      latest: { offsetMs: 40 },
      lastError: null,
    });
    expect(calls).toBe(4);
  });
  it("answers 503 until a measurement succeeds and 404 without a monitor", async () => {
    const monitor = createOffsetMonitor({
      measure: async () => {
        throw new Error("offline");
      },
    });
    await monitor.ready;
    const offsetServer = await createStaticServer(join(root, "dist"), monitor);
    await new Promise<void>((resolve) =>
      offsetServer.listen(0, "127.0.0.1", resolve),
    );
    try {
      const res = await fetch(
        `http://127.0.0.1:${offsetServer.address().port}/clock-offset`,
      );
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({
        latest: null,
        lastError: { message: "offline" },
      });
    } finally {
      await new Promise<void>((resolve) => offsetServer.close(resolve));
    }
    expect((await fetch(origin + "/clock-offset")).status).toBe(404);
  });
});
it("generates launchd arguments with absolute runtime paths and escaped XML", () => {
  const xml = launchAgentPlist(
    "/opt/homebrew/bin/node",
    "/Users/test/Library/Application Support/Sol & Clock",
    "/Users/test/Library/Logs/Sol Clock",
  );
  expect(xml).toContain("127.0.0.1");
  expect(xml).toContain("Sol &amp; Clock");
  expect(xml).toContain("<key>RunAtLoad</key><true/>");
  expect(xml).toContain("<key>KeepAlive</key><true/>");
  expect(xml).toContain("<string>/opt/homebrew/bin/node</string>");
  expect(xml).not.toContain("npm");
});
describe("stopping the launchd job", () => {
  // Fake launchctl: after bootout the job stays listed for `lingers` prints.
  function fakeLaunchctl(lingers: number, bootoutStatus = 0) {
    const calls: string[] = [];
    let state: "loaded" | "stopping" | "gone" = "loaded";
    let left = lingers;
    const launch = (action: string) => {
      calls.push(action);
      if (action === "bootout") {
        state = "stopping";
        return { status: bootoutStatus, stderr: "Boot-out failed: 3" };
      }
      if (state === "stopping" && left-- <= 0) state = "gone";
      return { status: state === "gone" ? 113 : 0, stderr: "" };
    };
    return { launch, calls };
  }
  it("waits until launchd stops listing the job after bootout", async () => {
    const { launch, calls } = fakeLaunchctl(3);
    expect(await stopJob(launch, "gui/501/x", { pollMs: 1 })).toBe(true);
    expect(calls.filter((c) => c === "bootout")).toHaveLength(1);
    // A start right after this must see the job as unloaded.
    expect(launch("print").status).not.toBe(0);
  });
  it("does nothing for an unloaded job and tolerates a job that exited during bootout", async () => {
    const idle = fakeLaunchctl(0);
    idle.launch("bootout");
    idle.calls.length = 0;
    expect(await stopJob(idle.launch, "gui/501/x")).toBe(false);
    expect(idle.calls).toEqual(["print"]);
    const { launch } = fakeLaunchctl(0, 3);
    expect(await stopJob(launch, "gui/501/x", { pollMs: 1 })).toBe(true);
  });
  it("fails instead of reporting success when the job never goes away", async () => {
    const { launch } = fakeLaunchctl(Number.POSITIVE_INFINITY);
    await expect(
      stopJob(launch, "gui/501/x", { timeoutMs: 20, pollMs: 1 }),
    ).rejects.toThrow("기존 서버가 종료되지 않았습니다");
  });
});

describe("install build check", () => {
  it("explains how to build when dist is missing", async () => {
    const project = await mkdtemp(join(tmpdir(), "sol-no-dist-"));
    try {
      await expect(checkBuild(project)).rejects.toThrow(
        /npm ci[\s\S]*npm run build/,
      );
      await mkdir(join(project, "dist"));
      for (const file of ["index.html", "sw.js"])
        await writeFile(join(project, "dist", file), "x");
      await expect(checkBuild(project)).rejects.toThrow(
        "dist/manifest.webmanifest",
      );
      await writeFile(join(project, "dist", "manifest.webmanifest"), "{}");
      await expect(checkBuild(project)).resolves.toBeUndefined();
    } finally {
      await rm(project, { recursive: true, force: true });
    }
  });
});

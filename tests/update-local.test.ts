import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error JavaScript host tooling has no browser TypeScript declarations.
import { createStaticServer } from "../scripts/local-server.mjs";
// @ts-expect-error JavaScript host tooling has no browser TypeScript declarations.
import { updateLocal } from "../scripts/update-local.mjs";
// @ts-expect-error JavaScript host tooling has no browser TypeScript declarations.
import { redact } from "../scripts/redact-paths.mjs";

let root: string, project: string, runtime: string, target: string;
let origin: string, server: ReturnType<typeof createStaticServer>;

async function write(path: string, text: string) {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, text);
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "sol-update-"));
  project = join(root, "project");
  runtime = join(root, "runtime");
  target = join(runtime, "dist");
  await write(join(project, "dist", "index.html"), "<h1>new</h1>");
  await write(join(project, "dist", "sw.js"), "// new worker");
  await write(join(project, "dist", "assets", "index-new.js"), "new()");
  await write(join(project, "scripts", "local-server.mjs"), "// server v2");
  await write(join(target, "index.html"), "<h1>old</h1>");
  await write(join(target, "sw.js"), "// old worker");
  await write(join(target, "assets", "index-old.js"), "old()");
  await write(join(runtime, "server.mjs"), "// server v2");
  server = await createStaticServer(target);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  if (server) await new Promise<void>((resolve) => server.close(resolve));
  if (root) await rm(root, { recursive: true, force: true });
});

const at = (minute: number) =>
  new Date(Date.UTC(2026, 11, 11, 3, minute, 0, 0));

describe("updating the installed static files", () => {
  it("installs the build and keeps old hashed assets", async () => {
    const { record } = await updateLocal({
      project,
      target,
      origin,
      now: at(0),
    });
    expect(await readFile(join(target, "index.html"), "utf8")).toBe(
      "<h1>new</h1>",
    );
    expect(await readFile(join(target, "assets", "index-new.js"), "utf8")).toBe(
      "new()",
    );
    expect(await readFile(join(target, "assets", "index-old.js"), "utf8")).toBe(
      "old()",
    );
    expect(record.files.map((file: { path: string }) => file.path)).toEqual([
      "assets/index-new.js",
      "index.html",
      "sw.js",
    ]);
    expect(record.serverCurrent).toBe(true);
  });

  it("writes each run to its own record and backup instead of overwriting", async () => {
    const first = await updateLocal({ project, target, origin, now: at(0) });
    await write(join(project, "dist", "index.html"), "<h1>newer</h1>");
    const second = await updateLocal({ project, target, origin, now: at(1) });

    expect(first.recordPath).not.toBe(second.recordPath);
    // Committed records hold no absolute path of the project.
    expect(first.record.backup).toBe(
      ".deploy-backups/2026-12-11T03-00-00-000Z",
    );
    const records = await readdir(join(project, "verification", "deploys"));
    expect(records.sort()).toEqual([
      "2026-12-11T03-00-00-000Z.json",
      "2026-12-11T03-01-00-000Z.json",
    ]);
    const saved = JSON.parse(await readFile(first.recordPath, "utf8"));
    expect(saved.checkedAt).toBe("2026-12-11T03:00:00.000Z");

    // Each backup holds exactly what was installed before that run.
    expect(
      await readFile(join(project, first.record.backup, "index.html"), "utf8"),
    ).toBe("<h1>old</h1>");
    expect(
      await readFile(join(project, second.record.backup, "index.html"), "utf8"),
    ).toBe("<h1>new</h1>");
    expect(await readdir(join(project, first.record.backup, "assets"))).toEqual(
      ["index-old.js"],
    );
  });

  it("keeps only the newest backups", async () => {
    for (let minute = 0; minute < 4; minute++)
      await updateLocal({
        project,
        target,
        origin,
        now: at(minute),
        keepBackups: 2,
      });
    expect((await readdir(join(project, ".deploy-backups"))).sort()).toEqual([
      "2026-12-11T03-02-00-000Z",
      "2026-12-11T03-03-00-000Z",
    ]);
    expect(
      await readdir(join(project, "verification", "deploys")),
    ).toHaveLength(4);
  });

  it("reports an installed server that differs from the project", async () => {
    await writeFile(join(runtime, "server.mjs"), "// server v1");
    const { record } = await updateLocal({
      project,
      target,
      origin,
      now: at(0),
    });
    expect(record.serverCurrent).toBe(false);
    await rm(join(runtime, "server.mjs"));
    const missing = await updateLocal({ project, target, origin, now: at(1) });
    expect(missing.record.serverCurrent).toBe(false);
  });

  it("fails when the server does not return the build", async () => {
    const other = await createStaticServer(join(project, "scripts"));
    await new Promise<void>((resolve) => other.listen(0, "127.0.0.1", resolve));
    try {
      await expect(
        updateLocal({
          project,
          target,
          origin: `http://127.0.0.1:${other.address().port}`,
          now: at(0),
        }),
      ).rejects.toThrow("HTTP build mismatch");
    } finally {
      await new Promise<void>((resolve) => other.close(resolve));
    }
  });

  it("refuses to run without an existing installation", async () => {
    await rm(target, { recursive: true });
    await expect(
      updateLocal({ project, target, origin, now: at(0) }),
    ).rejects.toThrow();
    await expect(readdir(join(project, ".deploy-backups"))).rejects.toThrow();
  });
});

describe("path redaction for saved records", () => {
  it("makes project paths relative and home paths start with ~", () => {
    const project = "/Users/me/work/sol-clock/";
    const text = [
      "RUN v5 /Users/me/work/sol-clock",
      "Record: /Users/me/work/sol-clock/verification/deploys/a.json",
      '"target": "/Users/me/Library/Application Support/Sol Clock/dist"',
      "/Users/other/x stays",
    ].join("\n");
    expect(redact(text, project, "/Users/me").split("\n")).toEqual([
      "RUN v5 .",
      "Record: verification/deploys/a.json",
      '"target": "~/Library/Application Support/Sol Clock/dist"',
      "/Users/other/x stays",
    ]);
  });
});

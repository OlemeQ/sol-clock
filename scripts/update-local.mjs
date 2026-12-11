// Replace the installed static files only: the LaunchAgent and the running
// server are left alone. Old hashed assets stay so already-open documents can
// still load them.
//
// Each run backs up the installed files to its own folder under
// .deploy-backups/ (the newest few are kept) and writes its HTTP check to its
// own record under verification/deploys/, so earlier records are never
// overwritten.
import { createHash } from "node:crypto";
import {
  cp,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { redact } from "./redact-paths.mjs";

export const KEEP_BACKUPS = 5;

async function sameBytes(a, b) {
  try {
    return (await readFile(a)).equals(await readFile(b));
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

async function files(dir, relative = "") {
  const found = [];
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const path = join(relative, item.name);
    if (item.isDirectory())
      found.push(...(await files(join(dir, item.name), path)));
    else found.push(path);
  }
  return found.sort();
}

export async function updateLocal({
  project,
  target,
  origin = "http://127.0.0.1:4173",
  now = new Date(),
  keepBackups = KEEP_BACKUPS,
}) {
  const source = join(project, "dist");
  // Require the existing installation; this command never installs a LaunchAgent.
  await readFile(join(target, "index.html"));
  const stamp = now.toISOString().replace(/[:.]/g, "-");

  const backups = join(project, ".deploy-backups");
  const backup = join(backups, stamp);
  await mkdir(backups, { recursive: true });
  await cp(target, backup, {
    recursive: true,
    errorOnExist: true,
    force: false,
  });
  const kept = (await readdir(backups, { withFileTypes: true }))
    .filter((item) => item.isDirectory())
    .map((item) => item.name)
    .sort();
  for (const old of kept.slice(0, Math.max(0, kept.length - keepBackups)))
    await rm(join(backups, old), { recursive: true, force: true });

  const built = await files(source);
  for (const path of built) {
    if (path === "index.html" || path === "sw.js") continue;
    await mkdir(dirname(join(target, path)), { recursive: true });
    await cp(join(source, path), join(target, path));
  }
  // The entry points go last, each swapped in whole, so no document sees an
  // index.html or service worker that refers to assets not yet copied.
  for (const file of ["index.html", "sw.js"]) {
    await writeFile(
      join(target, file + ".update"),
      await readFile(join(source, file)),
    );
    await rename(join(target, file + ".update"), join(target, file));
  }

  const checks = [];
  for (const path of built) {
    const expected = await readFile(join(source, path));
    const response = await fetch(`${origin}/${path.split("\\").join("/")}`);
    const actual = Buffer.from(await response.arrayBuffer());
    if (!response.ok || !actual.equals(expected))
      throw new Error("HTTP build mismatch: " + path);
    checks.push({
      path,
      status: response.status,
      sha256: createHash("sha256").update(actual).digest("hex"),
    });
  }

  // dist is all this command updates; a changed server needs `service install`.
  const serverCurrent = await sameBytes(
    join(dirname(target), "server.mjs"),
    join(project, "scripts", "local-server.mjs"),
  );
  // Records are committed, so they name no absolute path of this Mac.
  const record = {
    checkedAt: now.toISOString(),
    target: redact(target, project, homedir()),
    backup: relative(project, backup),
    serverCurrent,
    files: checks,
  };
  const records = join(project, "verification", "deploys");
  const recordPath = join(records, stamp + ".json");
  await mkdir(records, { recursive: true });
  await writeFile(recordPath, JSON.stringify(record, null, 2) + "\n", {
    flag: "wx",
  });
  return { record, recordPath };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const project = fileURLToPath(new URL("../", import.meta.url));
  const target = join(
    homedir(),
    "Library",
    "Application Support",
    "Sol Clock",
    "dist",
  );
  try {
    const { record, recordPath } = await updateLocal({ project, target });
    console.log(
      `Updated existing installation; HTTP matches build for ${record.files.length} files. ` +
        "LaunchAgent and browser storage unchanged.",
    );
    console.log("Record: " + relative(project, recordPath));
    if (!record.serverCurrent)
      console.warn(
        "주의: 설치된 server.mjs가 scripts/local-server.mjs와 다릅니다. " +
          "서버 변경을 반영하려면 `npm run service -- install`을 실행하세요.",
      );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

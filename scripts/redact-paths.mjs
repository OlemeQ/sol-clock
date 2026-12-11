// Rewrites this Mac's absolute paths in saved records before they are
// committed: the project folder becomes a relative path and the home folder
// becomes ~. Usage: node scripts/redact-paths.mjs [file or folder ...]
// (default: verification/).
import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export function redact(text, project, home) {
  const root = project.replace(/\/+$/, "");
  return text
    .split(root + "/")
    .join("")
    .split(root)
    .join(".")
    .split(home.replace(/\/+$/, "") + "/")
    .join("~/");
}

async function files(path) {
  if (!(await stat(path)).isDirectory()) return [path];
  const found = [];
  for (const item of await readdir(path, { withFileTypes: true }))
    found.push(...(await files(join(path, item.name))));
  return found;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const project = fileURLToPath(new URL("../", import.meta.url));
  const targets = process.argv.slice(2);
  let changed = 0;
  for (const target of targets.length ? targets : ["verification"])
    for (const file of await files(resolve(project, target))) {
      const bytes = await readFile(file);
      // Binary files (screenshots) are left alone.
      if (bytes.includes(0)) continue;
      const text = bytes.toString("utf8");
      const next = redact(text, project, homedir());
      if (next !== text) {
        await writeFile(file, next);
        changed++;
      }
    }
  console.log(`Redacted absolute paths in ${changed} files.`);
}

// macOS per-user LaunchAgent management. Does not touch browser data or frontend code.
import {
  access,
  cp,
  mkdir,
  mkdtemp,
  rename,
  rm,
  writeFile,
  unlink,
} from "node:fs/promises";
import { constants } from "node:fs";
import { homedir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { createServer } from "node:net";
export const LABEL = "com.local.sol-clock";
const xml = (value) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
export function launchAgentPlist(node, runtime, logs) {
  const args = [
    node,
    join(runtime, "server.mjs"),
    "--root",
    join(runtime, "dist"),
    "--host",
    "127.0.0.1",
    "--port",
    "4173",
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>
<key>Label</key><string>${LABEL}</string>
<key>ProgramArguments</key><array>${args.map((arg) => `<string>${xml(arg)}</string>`).join("")}</array>
<key>WorkingDirectory</key><string>${xml(runtime)}</string>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
<key>ThrottleInterval</key><integer>30</integer>
<key>StandardOutPath</key><string>${xml(join(logs, "server.log"))}</string>
<key>StandardErrorPath</key><string>${xml(join(logs, "server.error.log"))}</string>
</dict></plist>\n`;
}
export const BUILD_FILES = ["index.html", "sw.js", "manifest.webmanifest"];

// A fresh clone has no dist/: say how to build instead of a bare ENOENT.
export async function checkBuild(project) {
  const missing = [];
  for (const file of BUILD_FILES) {
    try {
      await access(join(project, "dist", file));
    } catch {
      missing.push("dist/" + file);
    }
  }
  if (missing.length)
    throw new Error(
      [
        "빌드된 앱(dist)이 없습니다: " + missing.join(", "),
        "프로젝트 폴더에서 먼저 아래를 실행한 뒤 다시 설치하세요.",
        "  npm ci",
        "  npm run build",
        "(No build found. Run `npm ci` and `npm run build` first.)",
      ].join("\n"),
    );
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// launchctl bootout returns while launchd still lists the job for a few ms.
// A start in that window sees it "loaded", skips bootstrap and the server
// never comes back, so wait until launchd has really forgotten it.
export async function stopJob(
  launch,
  target,
  { timeoutMs = 10_000, pollMs = 50 } = {},
) {
  const loaded = () => launch("print", target).status === 0;
  if (!loaded()) return false;
  const result = launch("bootout", target);
  // A job that finished exiting during bootout may report an error; only a
  // job that is still there is a real failure.
  if (result.status !== 0 && loaded())
    throw new Error(result.stderr?.trim() || "launchctl bootout failed");
  const deadline = Date.now() + timeoutMs;
  while (loaded()) {
    if (Date.now() >= deadline)
      throw new Error(
        "기존 서버가 종료되지 않았습니다. 잠시 후 다시 시도하세요.",
      );
    await sleep(pollMs);
  }
  return true;
}
async function manage(action) {
  if (process.platform !== "darwin") throw new Error("macOS에서 실행하세요.");
  const project = fileURLToPath(new URL("../", import.meta.url));
  const runtime = join(
    homedir(),
    "Library",
    "Application Support",
    "Sol Clock",
  );
  const logs = join(homedir(), "Library", "Logs", "Sol Clock");
  const plist = join(homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
  const domain = `gui/${process.getuid()}`,
    target = `${domain}/${LABEL}`;
  const launch = (...args) =>
    spawnSync("/bin/launchctl", args, { encoding: "utf8" });
  const loaded = () => launch("print", target).status === 0;
  const checked = (...args) => {
    const r = launch(...args);
    if (r.status !== 0)
      throw new Error(r.stderr.trim() || `launchctl ${args[0]} failed`);
    return r.stdout;
  };
  const stop = () => stopJob(launch, target);
  async function freePort() {
    // The old server may still be closing its socket right after stopJob.
    const deadline = Date.now() + 3000;
    while (
      !(await new Promise((resolve) => {
        const probe = createServer();
        probe.once("error", () => resolve(false));
        probe.listen(4173, "127.0.0.1", () => probe.close(() => resolve(true)));
      }))
    ) {
      if (Date.now() >= deadline)
        throw new Error(
          "127.0.0.1:4173을 다른 프로세스가 사용 중입니다. 해당 서버를 먼저 종료하세요.",
        );
      await sleep(100);
    }
  }
  async function ready(waitMs = 5000) {
    const deadline = Date.now() + waitMs;
    while (Date.now() < deadline) {
      try {
        const response = await fetch("http://127.0.0.1:4173/", {
          signal: AbortSignal.timeout(400),
        });
        await response.body?.cancel();
        if (
          response.ok &&
          response.headers.get("x-sol-clock") === "static-v1"
        ) {
          const managedPid = launch("print", target).stdout.match(
            /\n\s*pid = (\d+)/,
          )?.[1];
          if (
            managedPid &&
            response.headers.get("x-sol-clock-pid") === managedPid
          )
            return;
        }
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(
      `서버 시작을 확인하지 못했습니다. ${join(logs, "server.error.log")}를 확인하세요.`,
    );
  }
  async function start() {
    await access(plist);
    checked("enable", target);
    const wasLoaded = loaded();
    if (!wasLoaded) {
      await freePort();
      checked("bootstrap", domain, plist);
    }
    // An already-loaded job may be waiting out launchd's crash throttle.
    await ready(wasLoaded ? 35000 : 5000);
    console.log("실행 중: http://127.0.0.1:4173/");
  }
  if (action === "install") {
    await checkBuild(project);
    if (!loaded()) await freePort();
    let node = process.execPath;
    for (const candidate of ["/opt/homebrew/bin/node", "/usr/local/bin/node"]) {
      try {
        await access(candidate, constants.X_OK);
        node = candidate;
        break;
      } catch {}
    }
    await mkdir(dirname(runtime), { recursive: true });
    await mkdir(dirname(plist), { recursive: true });
    await mkdir(logs, { recursive: true });
    const staged = await mkdtemp(join(dirname(runtime), ".sol-clock-install-"));
    try {
      await cp(join(project, "dist"), join(staged, "dist"), {
        recursive: true,
      });
      await cp(
        join(project, "scripts", "local-server.mjs"),
        join(staged, "server.mjs"),
      );
      await stop();
      // Runtime contains generated static files only; no study records are kept here.
      const previous = runtime + ".previous";
      await rm(previous, { recursive: true, force: true });
      let hadPrevious = false;
      try {
        await rename(runtime, previous);
        hadPrevious = true;
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      try {
        await rename(staged, runtime);
      } catch (error) {
        if (hadPrevious) await rename(previous, runtime);
        throw error;
      }
      await writeFile(plist, launchAgentPlist(node, runtime, logs), {
        mode: 0o644,
      });
      await start();
      await rm(previous, { recursive: true, force: true });
      console.log(
        `로그인 자동 실행 등록 완료\n설정: ${plist}\n실행 파일: ${runtime}`,
      );
    } finally {
      await rm(staged, { recursive: true, force: true });
    }
  } else if (action === "start") await start();
  else if (action === "stop") {
    await stop();
    console.log(
      "현재 서버를 종료했습니다. 다음 로그인 시에는 자동 실행됩니다.",
    );
  } else if (action === "restart") {
    // A fresh bootstrap avoids kickstart waiting on the 30s crash throttle.
    await stop();
    await start();
    console.log("서버 재시작 완료");
  } else if (action === "status") {
    if (loaded()) {
      console.log(checked("print", target));
      await ready();
      console.log("HTTP 확인: 127.0.0.1:4173 정상");
    } else console.log("서버 중지 또는 자동 실행 미등록");
  } else if (action === "uninstall") {
    await stop();
    try {
      await unlink(plist);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    console.log(
      "로그인 자동 실행을 해제했습니다. 빌드 파일·로그·브라우저 기록은 보존했습니다.",
    );
  } else if (action === "plist")
    console.log(launchAgentPlist("/opt/homebrew/bin/node", runtime, logs));
  else
    throw new Error(
      "사용법: node scripts/local-service.mjs install|start|stop|restart|status|uninstall|plist",
    );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  manage(process.argv[2]).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

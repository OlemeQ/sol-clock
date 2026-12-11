import { defineConfig } from "@playwright/test";
// The installed LaunchAgent server owns port 4173 and serves the installed
// copy of dist. Tests use their own port and always start a fresh server on
// this project's dist, so they never test the installed build by mistake.
const PORT = 4175;
export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1440, height: 900 },
  },
  projects: [
    { name: "webkit", use: { browserName: "webkit" } },
    { name: "chromium", use: { browserName: "chromium" } },
  ],
  webServer: [
    {
      command: `node scripts/local-server.mjs --root dist --port ${PORT}`,
      url: `http://127.0.0.1:${PORT}`,
      reuseExistingServer: false,
    },
    {
      command: "npm run preview -- --port 4174 --strictPort --base /sol/",
      url: "http://127.0.0.1:4174/sol/",
      reuseExistingServer: !process.env.CI,
    },
  ],
});

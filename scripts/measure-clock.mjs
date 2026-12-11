// Development-only instrument. DOM observation and rAF are NOT pixel measurements.
import { webkit } from "@playwright/test";
import { writeFile } from "node:fs/promises";
const url = process.argv[2] ?? "http://127.0.0.1:4173/";
const duration = Number(process.argv[3] ?? 610000);
const destination = process.argv[4] ?? "clock-measurement.json";
const browser = await webkit.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript(() => {
  window.clockProbe = {
    started: new Date().toISOString(),
    samples: [],
    visibility: [],
  };
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  let previous = "",
    previousSecond = null;
  document.addEventListener("visibilitychange", () =>
    window.clockProbe.visibility.push({
      at: Date.now(),
      state: document.visibilityState,
    }),
  );
  const observer = new MutationObserver(() => {
    const text = document.querySelector("#clock")?.textContent;
    if (!text || text === previous) return;
    const now = Date.now(),
      second = Math.floor(now / 1000);
    if (previous) {
      const entry = {
        wall: now,
        text,
        expected: fmt.format(now),
        domObserverDelayMs: now % 1000,
        missedSeconds: Math.max(0, second - previousSecond - 1),
        visibility: document.visibilityState,
        rafDelayMs: null,
      };
      window.clockProbe.samples.push(entry);
      requestAnimationFrame(() => {
        entry.rafDelayMs = Date.now() - second * 1000;
      });
    }
    previous = text;
    previousSecond = second;
  });
  observer.observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
  });
});
await page.goto(url);
await page.locator("#settings-open").waitFor();
console.log(
  `Started ${duration / 1000}s WebKit headless probe. Physical Safari pixels NOT measured.`,
);
const start = Date.now();
while (Date.now() - start < duration) {
  await new Promise((resolve) => setTimeout(resolve, 10000));
}
const data = await page.evaluate(() => window.clockProbe);
data.finished = new Date().toISOString();
data.engine = "Playwright WebKit headless";
data.durationMs = Date.now() - start;
const values = data.samples
    .map((s) => s.domObserverDelayMs)
    .sort((a, b) => a - b),
  raf = data.samples
    .map((s) => s.rafDelayMs)
    .filter((v) => v !== null)
    .sort((a, b) => a - b);
data.summary = {
  samples: values.length,
  domObserverMaxMs: values.at(-1),
  domObserverP95Ms: values[Math.floor(values.length * 0.95)],
  rafMaxMs: raf.at(-1),
  wrongText: data.samples.filter((s) => s.text !== s.expected).length,
  missedSeconds: data.samples.reduce((sum, s) => sum + s.missedSeconds, 0),
  hiddenSamples: data.samples.filter((s) => s.visibility !== "visible").length,
  firstMinuteMean: values.length
    ? data.samples.slice(0, 60).reduce((a, s) => a + s.domObserverDelayMs, 0) /
      60
    : null,
  lastMinuteMean: values.length
    ? data.samples.slice(-60).reduce((a, s) => a + s.domObserverDelayMs, 0) / 60
    : null,
};
await writeFile(destination, JSON.stringify(data, null, 2));
console.log(JSON.stringify(data.summary));
await browser.close();

import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
test("recorded WAV is cached offline and decodes in the browser", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(page.locator("#offline-status")).toHaveText("오프라인 준비됨");
  await page.reload();
  await expect(page.locator("#settings-open")).toBeEnabled();
  const url = await page.evaluate(async () => {
    for (const key of await caches.keys())
      for (const r of await (await caches.open(key)).keys())
        if (r.url.endsWith(".wav")) return r.url;
    throw Error("WAV missing from offline cache");
  });
  await context.setOffline(true);
  const result = await page.evaluate(async (url) => {
    const response = await fetch(url);
    const bytes = await response.arrayBuffer();
    const hash = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    )
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("");
    const context = new OfflineAudioContext(1, 2880, 48000);
    const buffer = await context.decodeAudioData(bytes);
    return {
      hash,
      duration: buffer.duration,
      rate: buffer.sampleRate,
      channels: buffer.numberOfChannels,
      peak: Math.max(...buffer.getChannelData(0).map(Math.abs)),
    };
  }, url);
  expect(result.hash).toBe(
    createHash("sha256")
      .update(readFileSync("src/assets/watch-beep.wav"))
      .digest("hex"),
  );
  expect(result.duration).toBeCloseTo(0.06, 5);
  expect(result.channels).toBe(1);
  expect(result.rate).toBe(48000);
  expect(result.peak).toBeGreaterThan(0.5);
  expect(result.peak).toBeLessThan(0.55);
  await context.setOffline(false);
});

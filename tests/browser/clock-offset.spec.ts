import { test, expect, type Page } from "@playwright/test";
// 12:00:00 KST. The page clock is fixed so the shown time can be compared
// exactly with an offset that must never be applied to it.
const now = new Date("2026-12-11T03:00:00Z");
async function serve(page: Page, offsetMs: number) {
  await page.route("**/clock-offset", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        latest: {
          offsetMs,
          uncertaintyMs: 39,
          source: "time.apple.com",
          measuredAt: now.getTime(),
        },
        lastError: null,
      }),
    }),
  );
}
// Once a WebKit page is controlled by the service worker, its fetches bypass
// page.route and would reach the real sntp report instead of the fixture.
test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: now });
});
test("shows the measured offset next to the system time without correcting it", async ({
  page,
}) => {
  await serve(page, 17);
  await page.goto("/");
  const offset = page.locator("#clock-offset");
  await expect(offset).toHaveText("표준시 대비 17ms 늦음 (±39ms)");
  await expect(offset).toHaveAttribute(
    "title",
    "time.apple.com 기준, 12:00:00 측정. 표시 시각은 보정하지 않습니다.",
  );
  await expect(offset).not.toHaveClass(/warn/);
  await expect(page.locator("#notice")).toBeHidden();
  await expect(page.locator("#clock")).toHaveText("12:00:00");
});
test("warns once beyond one second and still shows the uncorrected time", async ({
  page,
}) => {
  await serve(page, -1430);
  await page.goto("/");
  const offset = page.locator("#clock-offset");
  await expect(offset).toHaveText("표준시 대비 1.4초 빠름 (±39ms)");
  await expect(offset).toHaveClass(/warn/);
  await expect(page.locator("#notice-text")).toHaveText(
    "시스템 시계가 표준시 대비 1.4초 빠름 (±39ms)입니다. macOS 시스템 설정 → 일반 → 날짜 및 시간에서 자동 설정을 확인하세요.",
  );
  await expect(page.locator("#clock")).toHaveText("12:00:00");
  await page.locator("#notice-close").click();
  // A later refresh with the same large offset does not repeat the notice.
  await page.clock.runFor(5 * 60_000);
  await expect(page.locator("#notice")).toBeHidden();
  await expect(offset).toHaveClass(/warn/);
});
test("reports an unreachable server as unavailable", async ({ page }) => {
  await page.route("**/clock-offset", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("#clock-offset")).toHaveText(
    "표준시 오차 측정 불가",
  );
});
test("asks for the offset only while the window is visible", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/clock-offset", (route) => {
    requests++;
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        latest: {
          offsetMs: 5,
          uncertaintyMs: 30,
          source: "time.apple.com",
          measuredAt: now.getTime(),
        },
        lastError: null,
      }),
    });
  });
  await page.addInitScript(() => {
    const w = window as unknown as { pageHidden: boolean };
    w.pageHidden = false;
    Object.defineProperty(document, "hidden", { get: () => w.pageHidden });
  });
  await page.goto("/");
  await expect(page.locator("#clock-offset")).toContainText("5ms");
  expect(requests).toBe(1);
  await page.evaluate(() => {
    (window as unknown as { pageHidden: boolean }).pageHidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.runFor(16 * 60_000);
  expect(requests).toBe(1);
  await page.evaluate(() => {
    (window as unknown as { pageHidden: boolean }).pageHidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => requests).toBe(2);
  await page.clock.runFor(5 * 60_000);
  await expect.poll(() => requests).toBe(3);
});
test("stays hidden on servers without the monitor", async ({ page }) => {
  await page.goto("http://127.0.0.1:4174/sol/");
  await expect(page.locator("#clock")).toHaveText("12:00:00");
  await page.clock.runFor(1000);
  await expect(page.locator("#clock-offset")).toBeHidden();
});

import { test, expect } from "@playwright/test";
import { initialState } from "../../src/timer";
import { STORAGE_KEY } from "../../src/storage";
test("unified clock, timer, settings and input shortcut isolation", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-02T00:01:02Z") });
  await page.goto("/");
  await expect(page.locator("#clock")).toHaveText("09:01:02");
  await expect(page.locator("#settings-open")).toBeEnabled();
  await expect(page.locator("#countdown")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.locator("#toggle-timer")).toHaveText("일시정지");
  await page.clock.runFor(2100);
  await page.keyboard.press("Space");
  await expect(page.locator("#countdown")).toHaveText("49:58");
  await page.keyboard.press("s");
  await expect(page.locator("#settings")).toBeVisible();
  await page.getByLabel("집중시간 (분)").fill("25");
  await expect(page.locator("#settings")).toBeVisible();
  await page.getByLabel("초 표시").uncheck();
  await page.getByRole("button", { name: "설정 저장" }).click();
  await expect(page.locator("#clock")).toHaveText("09:01");
  await expect(page.locator("#countdown")).toHaveText("49:58");
  await page.reload();
  await expect(page.locator("#countdown")).toHaveText("49:58");
  await expect(page.locator("#toggle-timer")).toHaveText("재개");
});
test("running restore asks before credit, confirmation is idempotent", async ({
  page,
}) => {
  const now = Date.now();
  const s = initialState({ wall: now - 3600000, mono: 0 });
  s.mode = "pomodoro";
  s.timer.status = "running";
  await page.addInitScript(
    ({ key, state }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(state));
    },
    { key: STORAGE_KEY, state: s },
  );
  await page.goto("/");
  await expect(page.locator("#recovery")).toBeVisible();
  await expect(page.locator("#today-count")).toHaveText("0");
  await page.getByRole("button", { name: "경과시간 포함" }).click();
  await expect(page.locator("#today-count")).toHaveText("1");
  await expect(page.locator("#toggle-timer")).toHaveText("휴식 시작");
  await page.reload();
  await expect(page.locator("#today-count")).toHaveText("1");
});
test("reset requires confirmation and discards no completed records", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#settings-open")).toBeEnabled();
  await page.keyboard.press("Space");
  await page.keyboard.press("r");
  await expect(page.locator("#reset-dialog")).toBeVisible();
  await page.getByRole("button", { name: "계속하기" }).click();
  await expect(page.locator("#toggle-timer")).toHaveText("일시정지");
  await page.keyboard.press("r");
  await page.getByRole("button", { name: "초기화하기" }).click();
  await expect(page.locator("#countdown")).toHaveText("50:00");
});
test("offline production reload uses cached assets", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(page.locator("#offline-status")).toHaveText("오프라인 준비됨");
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("#clock")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.locator("#toggle-timer")).toHaveText("일시정지");
  await context.setOffline(false);
});
test("second tab cannot mutate writer state", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.locator("#settings-open")).toBeEnabled();
  const second = await context.newPage();
  await second.goto("/");
  await expect(second.locator("#storage-message")).toContainText("다른 창");
  await expect(second.locator("#toggle-timer")).toBeDisabled();
  await second.close();
});
test("corrupt storage is preserved and blocks edits", async ({ page }) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, "{broken"),
    STORAGE_KEY,
  );
  await page.goto("/");
  await expect(page.locator("#storage-message")).toContainText("저장");
  await expect(page.locator("#settings-open")).toBeDisabled();
  expect(
    await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY),
  ).toBe("{broken");
});
test("quota failure blocks further writes", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#settings-open")).toBeEnabled();
  await page.evaluate(() => {
    Storage.prototype.setItem = function () {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await page.keyboard.press("Space");
  await expect(page.locator("#storage-message")).toContainText(
    "저장하지 못했습니다",
  );
  await expect(page.locator("#toggle-timer")).toBeDisabled();
});
test("small viewports fit and controls remain keyboard reachable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await page.goto("/");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.clock.install();
  await page.clock.runFor(5000);
  await page.keyboard.press("Tab");
  await expect(page.locator("body")).not.toHaveClass(/controls-hidden/);
});
test("cancelling a segment does not announce completion", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#settings-open")).toBeEnabled();
  await page.keyboard.press("Space");
  await page.keyboard.press("r");
  await page.getByRole("button", { name: "초기화하기" }).click();
  await expect(page.locator("#notice")).toBeHidden();
});
test("initial storage failure retains the single-writer lock during retry", async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    (window as unknown as { restoreStorage: () => void }).restoreStorage =
      () => {
        Storage.prototype.setItem = original;
      };
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await page.goto("/");
  await expect(page.locator("#storage-message")).toContainText(
    "저장하지 못했습니다",
  );
  const second = await context.newPage();
  await second.goto("/");
  await expect(second.locator("#storage-message")).toContainText("다른 창");
  await page.evaluate(() =>
    (window as unknown as { restoreStorage: () => void }).restoreStorage(),
  );
  await page.locator("#storage-retry").click();
  await expect(page.locator("#settings-open")).toBeEnabled();
  await expect(second.locator("#settings-open")).toBeDisabled();
  await second.close();
});
test("failed completion is retried once after storage recovers", async ({
  page,
}) => {
  const now = Date.now();
  const s = initialState({ wall: now, mono: 0 });
  s.mode = "pomodoro";
  s.timer.status = "recovery";
  s.timer.recovery = { candidateMs: s.timer.durationMs, reason: "reload" };
  await page.addInitScript(
    ({ key, state }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(state));
    },
    { key: STORAGE_KEY, state: s },
  );
  await page.goto("/");
  await expect(page.locator("#recovery")).toBeVisible();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    (window as unknown as { restoreStorage: () => void }).restoreStorage =
      () => {
        Storage.prototype.setItem = original;
      };
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await page.locator("#recovery-include").click();
  await expect(page.locator("#today-count")).toHaveText("0");
  await expect(page.locator("#storage-message")).toContainText("저장");
  await page.evaluate(() =>
    (window as unknown as { restoreStorage: () => void }).restoreStorage(),
  );
  await page.locator("#storage-retry").click();
  await expect(page.locator("#recovery")).toBeVisible();
  await page.locator("#recovery-include").click();
  await expect(page.locator("#today-count")).toHaveText("1");
  await page.reload();
  await expect(page.locator("#today-count")).toHaveText("1");
});
test("retrying a failed save asks about the unsaved time, not a reopen", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#settings-open")).toBeEnabled();
  await page.keyboard.press("Space");
  await expect(page.locator("#toggle-timer")).toHaveText("일시정지");
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    (window as unknown as { restoreStorage: () => void }).restoreStorage =
      () => {
        Storage.prototype.setItem = original;
      };
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  // Pausing must save; the failure stops the timer and shows the banner.
  await page.keyboard.press("Space");
  await expect(page.locator("#storage-message")).toContainText(
    "저장하지 못했습니다",
  );
  await page.evaluate(() =>
    (window as unknown as { restoreStorage: () => void }).restoreStorage(),
  );
  await page.locator("#storage-retry").click();
  await expect(page.locator("#recovery")).toBeVisible();
  await expect(page.locator("#recovery-reason")).toHaveText(
    "저장하지 못한 동안 타이머를 멈춰 두었습니다. 그 시간에도 집중하셨나요?",
  );
  await expect(page.locator("#storage-banner")).toBeHidden();
  await page.locator("#recovery-exclude").click();
  await expect(page.locator("#toggle-timer")).toHaveText("재개");
});
test("system clock jumps update wall display and ask about timer elapsed", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-02T14:59:58Z") });
  await page.goto("/");
  await expect(page.locator("#settings-open")).toBeEnabled();
  await page.keyboard.press("Space");
  await page.clock.runFor(2000);
  await expect(page.locator("#footer-time")).toContainText("00:00:00");
  await expect(page.locator("#date")).toHaveText(/11월 3일 화요일/);
  await page.clock.setSystemTime(new Date("2026-11-03T01:00:00Z"));
  await page.clock.runFor(1000);
  await expect(page.locator("#recovery")).toBeVisible();
  await expect(page.locator("#footer-time")).toContainText("10:00:01");
  await expect(page.locator("#today-count")).toHaveText("0");
});
test("fullscreen rejection gives an actionable fallback", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#settings-open")).toBeEnabled();
  await page.evaluate(() => {
    document.documentElement.requestFullscreen = () =>
      Promise.reject(new Error("denied"));
  });
  await page.locator("#fullscreen").click();
  await expect(page.locator("#notice")).toContainText("전체화면");
});
test("PWA also cold-reloads offline when hosted at a subpath", async ({
  page,
  context,
}) => {
  await page.goto("http://127.0.0.1:4174/sol/");
  await expect(page.locator("#offline-status")).toHaveText("오프라인 준비됨");
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("#settings-open")).toBeEnabled();
  await expect(page.locator("#clock")).toHaveText(/\d{2}:\d{2}:\d{2}/);
  await context.setOffline(false);
});
test("focus and break finish into standby with durable minutes and screen alerts", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-02T01:00:00Z") });
  await page.goto("/");
  await expect(page.locator("#settings-open")).toBeEnabled();
  await page.locator("#settings-open").click();
  await page.getByLabel("집중시간 (분)").fill("1");
  await page.getByLabel("휴식시간 (분)").fill("1");
  await page.getByLabel("화면 테마").selectOption("light");
  await page.getByLabel("자동 순환", { exact: true }).uncheck();
  await page.getByRole("button", { name: "설정 저장" }).click();
  await page.locator("#toggle-timer").click();
  await page.clock.runFor(61000);
  await expect(page.locator("#toggle-timer")).toHaveText("휴식 시작");
  await expect(page.locator("#notice")).toContainText("집중을 마쳤습니다");
  await expect(page.locator("#today-minutes")).toHaveText("1");
  await page.locator("#toggle-timer").click();
  await page.clock.runFor(61000);
  await expect(page.locator("#toggle-timer")).toHaveText("집중 시작");
  await expect(page.locator("#notice")).toContainText("휴식을 마쳤습니다");
  await expect(page.locator("#today-count")).toHaveText("1");
  await page.reload();
  await expect(page.locator("#today-count")).toHaveText("1");
  await expect(page.locator("body")).toHaveAttribute("data-theme", "light");
});

import { test, expect, type Page } from "@playwright/test";
import { initialState, type State } from "../../src/timer";
import { STORAGE_KEY } from "../../src/storage";

// 12:00 KST on Friday 2026-12-11.
const now = new Date("2026-12-11T03:00:00Z");
const DAY = 86_400_000;
const records = {
  "2026-12-10": [
    { id: "a", minutes: 50, completedAt: Date.parse("2026-12-10T02:00:00Z") },
  ],
};
async function open(page: Page, change: (state: State) => void = () => {}) {
  const state = initialState({ wall: now.getTime(), mono: 0 });
  state.mode = "pomodoro";
  state.records = records;
  change(state);
  await page.clock.install({ time: now });
  await page.addInitScript(
    ({ key, state }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(state));
    },
    { key: STORAGE_KEY, state },
  );
  await page.goto("/");
  await expect(page.locator("#settings-open")).toBeEnabled();
}

test("reminds to back up until the records are exported", async ({ page }) => {
  await open(page);
  const button = page.locator("#records-open");
  await expect(button).toHaveClass(/due/);
  await expect(button).toHaveAttribute("aria-label", /백업 필요/);
  await button.click();
  const backup = page.locator("#records-backup");
  await expect(backup).toContainText("아직 기록을 내보낸 적이 없습니다");
  await expect(backup).toHaveClass(/due/);

  const download = page.waitForEvent("download");
  await page.locator("#records-export").click();
  await download;
  await expect(backup).toHaveText("마지막 백업: 오늘");
  await expect(backup).not.toHaveClass(/due/);
  await expect(button).not.toHaveClass(/due/);
  await page.reload();
  await expect(page.locator("#settings-open")).toBeEnabled();
  await expect(button).not.toHaveClass(/due/);
  const lastExportAt = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!).lastExportAt,
    STORAGE_KEY,
  );
  // The page clock keeps running from the installed time.
  expect(lastExportAt).toBeGreaterThanOrEqual(now.getTime());
  expect(lastExportAt).toBeLessThan(now.getTime() + 60_000);
});

test("an export older than a week is due again", async ({ page }) => {
  await open(page, (state) => (state.lastExportAt = now.getTime() - 8 * DAY));
  await expect(page.locator("#records-open")).toHaveClass(/due/);
  await page.keyboard.press("h");
  await expect(page.locator("#records-backup")).toHaveText(
    "마지막 백업: 8일 전. 다시 내보내 두세요.",
  );
});

test("keeps the screen on only while a timer runs in a visible window", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { wakeLog: string[]; pageHidden: boolean };
    w.wakeLog = [];
    w.pageHidden = false;
    Object.defineProperty(document, "hidden", { get: () => w.pageHidden });
    Object.defineProperty(navigator, "wakeLock", {
      value: {
        request: async (type: string) => {
          w.wakeLog.push("request:" + type);
          const lock = new EventTarget() as EventTarget & {
            release: () => Promise<void>;
          };
          lock.release = async () => {
            w.wakeLog.push("release");
            lock.dispatchEvent(new Event("release"));
          };
          return lock;
        },
      },
    });
  });
  await open(page);
  const log = () =>
    page.evaluate(() => (window as unknown as { wakeLog: string[] }).wakeLog);
  const setHidden = (hidden: boolean) =>
    page.evaluate((hidden) => {
      (window as unknown as { pageHidden: boolean }).pageHidden = hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await page.clock.runFor(2000);
  expect(await log()).toEqual([]);
  await page.keyboard.press("Space");
  await expect.poll(log).toEqual(["request:screen"]);
  await page.clock.runFor(3000);
  expect(await log()).toEqual(["request:screen"]);
  await page.keyboard.press("Space");
  await expect.poll(log).toEqual(["request:screen", "release"]);
  await page.keyboard.press("Space");
  await expect.poll(log).toHaveLength(3);
  await setHidden(true);
  await expect
    .poll(log)
    .toEqual(["request:screen", "release", "request:screen", "release"]);
  await setHidden(false);
  await expect.poll(log).toHaveLength(5);
});

test("announces today's goal once and marks the day in the calendar", async ({
  page,
}) => {
  await open(page, (state) => {
    Object.assign(state.settings, {
      focusMinutes: 1,
      goal: 1,
      sound: false,
      autoCycle: false,
    });
    state.timer.durationMs = 60_000;
  });
  await page.keyboard.press("Space");
  await page.clock.runFor(61_000);
  await expect(page.locator("#notice-text")).toHaveText(
    "오늘 목표 1분을 채웠습니다. 집중을 마쳤습니다. 준비되면 휴식을 시작하세요.",
  );
  // The break and the next focus do not repeat the goal message. Buttons are
  // clicked: Chromium keeps focus on a clicked button, where Space presses it.
  await page.locator("#toggle-timer").click();
  await page.clock.runFor(10 * 60_000 + 1000);
  await expect(page.locator("#notice-text")).toHaveText(
    "휴식을 마쳤습니다. 준비되면 다음 집중을 시작하세요.",
  );
  await page.locator("#toggle-timer").click();
  await page.clock.runFor(61_000);
  await expect(page.locator("#notice-text")).toHaveText(
    "집중을 마쳤습니다. 준비되면 휴식을 시작하세요.",
  );
  await page.keyboard.press("h");
  await expect(page.locator("#records-goal-days")).toHaveText("2일");
  await expect(
    page.locator('#records-grid button[data-day="2026-12-11"]'),
  ).toHaveAttribute("data-level", "4");
  await expect(
    page.locator('#records-grid button[data-day="2026-12-10"]'),
  ).toHaveAttribute("data-level", "4");
});

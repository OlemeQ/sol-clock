import { test, expect } from "@playwright/test";
import { initialState, type State } from "../../src/timer";
import { STORAGE_KEY } from "../../src/storage";
const wall = Date.parse("2026-11-02T00:41:20Z");
for (const mode of ["clock", "pomodoro"] as const)
  for (const status of ["ready", "running", "paused", "recovery"] as const)
    test(`legacy ${mode}/${status} retains data in the unified layout`, async ({
      page,
    }) => {
      await page.clock.install({ time: new Date(wall - 1000) });
      await page.clock.pauseAt(new Date(wall));
      const state = initialState({ wall: wall - 5000, mono: 0 });
      state.mode = mode;
      state.settings = {
        ...state.settings,
        focusMinutes: 90,
        goal: 8,
        theme: "light",
      };
      state.timer.status = status;
      state.timer.elapsedMs = status === "ready" ? 0 : 12400;
      if (status === "recovery")
        state.timer.recovery = { reason: "gap", candidateMs: 17400 };
      state.records["2026-11-02"] = [
        { id: "prior-focus", minutes: 50, completedAt: wall - 10000 },
      ];
      await page.addInitScript(
        ({ key, state }) => {
          if (!localStorage.getItem(key))
            localStorage.setItem(key, JSON.stringify(state));
        },
        { key: STORAGE_KEY, state },
      );
      await page.goto("/");
      await expect(page.locator("#settings-open")).toBeEnabled();
      await expect(page.locator("#clock")).toHaveText("09:41:20");
      await expect(page.locator("#countdown")).toHaveText(
        status === "ready" ? "50:00" : "49:48",
      );
      await expect(page.locator("#today-count")).toHaveText("1");
      await expect(page.locator("#today-minutes")).toHaveText("50");
      await expect(page.locator("#goal")).toHaveText("8");
      await expect(page.locator("body")).toHaveAttribute("data-theme", "light");
      await expect(
        page.locator("nav, #clock-mode, #pomodoro-mode, #clock-running"),
      ).toHaveCount(0);
      const saved: State = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)!),
        STORAGE_KEY,
      );
      expect(saved.version).toBe(1);
      expect(saved.mode).toBe(mode);
      expect(saved.settings).toEqual(state.settings);
      expect(saved.records).toEqual(state.records);
      expect(saved.timer.id).toBe(state.timer.id);
      expect(saved.timer.elapsedMs).toBe(state.timer.elapsedMs);
      expect(saved.timer.status).toBe(
        status === "running" ? "recovery" : status,
      );
      if (status === "recovery")
        expect(saved.timer.recovery).toEqual(state.timer.recovery);
      const before = await page.locator("main").boundingBox();
      if (status === "running" || status === "recovery") {
        await expect(page.locator("#recovery")).toBeVisible();
        await page.locator("#recovery-exclude").click();
        await expect(page.locator("#toggle-timer")).toHaveText("재개");
      }
      await page.clock.runFor(1000);
      await expect(page.locator("#clock")).toHaveText("09:41:21");
      expect(await page.locator("main").boundingBox()).toEqual(before);
      await page.reload();
      await expect(page.locator("#today-count")).toHaveText("1");
      await expect(page.locator("#clock")).toHaveText("09:41:21");
      await expect(page.locator("#countdown")).toBeVisible();
    });

test("V has no action, does not consume keys or write state", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#settings-open")).toBeEnabled();
  const raw = await page.evaluate(
    (key) => localStorage.getItem(key),
    STORAGE_KEY,
  );
  for (const key of ["v", "ㅍ"]) {
    expect(
      await page.evaluate((key) => {
        const event = new KeyboardEvent("keydown", {
          code: "KeyV",
          key,
          bubbles: true,
          cancelable: true,
        });
        document.body.dispatchEvent(event);
        return event.defaultPrevented;
      }, key),
    ).toBe(false);
    await expect(page.locator("#clock")).toBeVisible();
    await expect(page.locator("#countdown")).toBeVisible();
  }
  expect(
    await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY),
  ).toBe(raw);
  await expect(page.locator("#shortcut-hint")).not.toContainText("V");
});

test("focus, pause, break and standby retain the same panes", async ({
  page,
}) => {
  await page.clock.install({ time: new Date(wall) });
  await page.goto("/");
  await expect(page.locator("#settings-open")).toBeEnabled();
  await page.keyboard.press("s");
  await page.getByLabel("집중시간 (분)").fill("1");
  await page.getByLabel("휴식시간 (분)").fill("1");
  await page.getByLabel("자동 순환", { exact: true }).uncheck();
  await page.getByRole("button", { name: "설정 저장" }).click();
  const paneWidth = async () =>
    page
      .locator("#clock-view")
      .evaluate((el) => el.getBoundingClientRect().width);
  const width = await paneWidth();
  for (let phase = 0; phase < 2; phase++) {
    await page.locator("#toggle-timer").click();
    await page.clock.runFor(12400);
    await page.locator("#toggle-timer").click();
    await expect(page.locator("#timer-status")).toHaveText("일시정지");
    await expect(page.locator("#clock")).toBeVisible();
    expect(await paneWidth()).toBe(width);
    await page.locator("#toggle-timer").click();
    await page.clock.runFor(47600);
    await expect(page.locator("#timer-status")).toHaveText("시작 전");
    await expect(page.locator("#countdown")).toBeVisible();
    expect(await paneWidth()).toBe(width);
  }
  await expect(page.locator("#today-count")).toHaveText("1");
});

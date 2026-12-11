import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-06T00:00:00Z") });
  await page.addInitScript(() => {
    (window as any).toneRequests = [];
    class FakeAudio {
      state = "suspended";
      currentTime = 0;
      destination = {};
      async resume() {
        this.state = "running";
      }
      async decodeAudioData() {
        return { duration: 0.06 };
      }
      createBufferSource() {
        const o = {
          buffer: null,
          connect() {},
          disconnect() {},
          onended() {},
          start(at: number) {
            (window as any).toneRequests.push(at);
            o.onended();
          },
        };
        return o;
      }
    }
    (window as any).AudioContext = FakeAudio;
  });
  await page.goto("/");
  await expect(page.locator("#settings-open")).toBeEnabled();
  await page.locator("#settings-open").click();
  await page.getByLabel("집중시간 (분)").fill("1");
  await page.getByLabel("휴식시간 (분)").fill("1");
  await page.getByRole("button", { name: "설정 저장" }).click();
});
const tones = async (page: any) =>
  page.evaluate(() => (window as any).toneRequests);
test("cycles, records exactly once, chimes once per transition and previews leave timer unchanged", async ({
  page,
}) => {
  await page.locator("#toggle-timer").click();
  await page.clock.runFor(61000);
  await expect(page.locator("#phase")).toHaveText("휴식");
  await expect(page.locator("#toggle-timer")).toHaveText("일시정지");
  await expect(page.locator("#today-count")).toHaveText("1");
  expect((await tones(page)).length).toBe(2);
  await page.clock.runFor(60000);
  await expect(page.locator("#phase")).toHaveText("집중");
  expect((await tones(page)).length).toBe(5);
  await page.locator("#toggle-timer").click();
  const remaining = await page.locator("#countdown").textContent();
  await page.locator("#settings-open").click();
  await page.locator("#preview-focus").click();
  await page.locator("#preview-break").click();
  await page.clock.runFor(120000);
  expect(await page.locator("#countdown").textContent()).toBe(remaining);
  expect((await tones(page)).length).toBe(10);
  await page.getByLabel("종료 알림음").uncheck();
  await page.getByLabel("자동 순환", { exact: true }).uncheck();
  await page.getByRole("button", { name: "설정 저장" }).click();
  await page.locator("#toggle-timer").click();
  await page.clock.runFor(60000);
  await expect(page.locator("#toggle-timer")).toHaveText("휴식 시작");
  expect((await tones(page)).length).toBe(10);
  await page.reload();
  await page.locator("#settings-open").click();
  await expect(page.getByLabel("자동 순환", { exact: true })).not.toBeChecked();
});
test("manual mode also chimes and audio failure never blocks transition", async ({
  page,
}) => {
  await page.locator("#settings-open").click();
  await page.getByLabel("자동 순환", { exact: true }).uncheck();
  await page.getByRole("button", { name: "설정 저장" }).click();
  await page.locator("#toggle-timer").click();
  await page.clock.runFor(60000);
  await expect(page.locator("#toggle-timer")).toHaveText("휴식 시작");
  expect((await tones(page)).length).toBe(2);
  await page.locator("#toggle-timer").click();
  await page.clock.runFor(60000);
  await expect(page.locator("#toggle-timer")).toHaveText("집중 시작");
  expect((await tones(page)).length).toBe(5);
  // Fresh document/context whose device rejects initialization.
  await page.reload();
  await page.evaluate(() => {
    (window as any).AudioContext = class {
      constructor() {
        throw Error("device unavailable");
      }
    };
  });
  await page.locator("#settings-open").click();
  await page.getByLabel("자동 순환", { exact: true }).check();
  await page.getByRole("button", { name: "설정 저장" }).click();
  await page.locator("#toggle-timer").click();
  await page.clock.runFor(60000);
  await expect(page.locator("#phase")).toHaveText("휴식");
  await expect(page.locator("#timer-status")).toHaveText("진행 중");
});
test("delayed multiple boundaries announce only the latest and recovery never floods sounds", async ({
  page,
}) => {
  await page.locator("#toggle-timer").click();
  await page.clock.runFor(59000);
  await page.clock.fastForward(119000);
  await expect(page.locator("#phase")).toHaveText("집중");
  await expect(page.locator("#timer-status")).toHaveText("진행 중");
  expect((await tones(page)).length).toBe(3);
  await page.clock.fastForward(3600000);
  await expect(page.locator("#recovery")).toBeVisible();
  expect((await tones(page)).length).toBe(3);
  await page.getByRole("button", { name: "경과시간 포함" }).click();
  await expect(page.locator("#toggle-timer")).toHaveText("휴식 시작");
  expect((await tones(page)).length).toBe(3);
});

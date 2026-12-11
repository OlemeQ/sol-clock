import { test, expect, type Page } from "@playwright/test";
import { STORAGE_KEY } from "../../src/storage";
const base = Date.parse("2026-11-02T09:48:10Z");
async function setup(page: Page, offset: number) {
  await page.clock.install({ time: new Date(base - 1000) });
  await page.clock.pauseAt(new Date(base + offset));
  await page.goto("/");
  await expect(page.locator("#settings-open")).toBeEnabled();
}
for (const offset of [10, 500, 990])
  test(`countdown first second follows elapsed time at wall offset +${offset}ms`, async ({
    page,
  }) => {
    await setup(page, offset);
    await page.locator("#toggle-timer").click();
    await expect(page.locator("#countdown")).toHaveText("50:00");
    await page.clock.runFor(999);
    await expect(page.locator("#countdown")).toHaveText("50:00");
    await page.clock.runFor(1);
    await expect(page.locator("#countdown")).toHaveText("49:59");
    await page.clock.runFor(1000);
    await expect(page.locator("#countdown")).toHaveText("49:58");
    await expect(page.locator("#clock")).toHaveText("18:48:12");
  });
test("fractional pause/resume reaches the next elapsed second after 600ms, without cumulative rounding", async ({
  page,
}) => {
  await setup(page, 100);
  await page.locator("#settings-open").click();
  await page.getByLabel("집중시간 (분)").fill("1");
  await page.getByLabel("자동 순환", { exact: true }).uncheck();
  await page.getByRole("button", { name: "설정 저장" }).click();
  await page.locator("#toggle-timer").click();
  await page.clock.runFor(12400);
  await page.locator("#toggle-timer").click();
  await expect(page.locator("#countdown")).toHaveText("00:48");
  const elapsed = () =>
    page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).timer.elapsedMs,
      STORAGE_KEY,
    );
  expect(await elapsed()).toBe(12400);
  await page.clock.runFor(4700);
  await expect(page.locator("#countdown")).toHaveText("00:48");
  await page.locator("#toggle-timer").click();
  await page.clock.runFor(599);
  await expect(page.locator("#countdown")).toHaveText("00:48");
  await page.clock.runFor(1);
  await expect(page.locator("#countdown")).toHaveText("00:47");
  await page.locator("#toggle-timer").click();
  expect(await elapsed()).toBe(13000);
  for (let cycle = 1; cycle <= 3; cycle++) {
    await page.clock.runFor(3300);
    await page.locator("#toggle-timer").click();
    await page.clock.runFor(1400);
    await page.locator("#toggle-timer").click();
    expect(await elapsed()).toBe(13000 + (cycle - 1) * 2000 + 1400);
    await page.clock.runFor(4700);
    await page.locator("#toggle-timer").click();
    await page.clock.runFor(599);
    await page.locator("#toggle-timer").click();
    expect(await elapsed()).toBe(13000 + (cycle - 1) * 2000 + 1999);
    await page.clock.runFor(5100);
    await page.locator("#toggle-timer").click();
    await page.clock.runFor(1);
    await page.locator("#toggle-timer").click();
    expect(await elapsed()).toBe(13000 + cycle * 2000);
  }
  await page.locator("#toggle-timer").click();
  await page.clock.runFor(41000);
  await expect(page.locator("#toggle-timer")).toHaveText("휴식 시작");
  await expect(page.locator("#today-count")).toHaveText("1");
  await expect(page.locator("#today-minutes")).toHaveText("1");
  await page.reload();
  await expect(page.locator("#today-count")).toHaveText("1");
});
test("a delayed callback recovers to actual elapsed time and reschedules its fractional remainder", async ({
  page,
}) => {
  await setup(page, 500);
  await page.locator("#toggle-timer").click();
  await page.clock.fastForward(7500);
  await expect(page.locator("#countdown")).toHaveText("49:53");
  await page.clock.runFor(499);
  await expect(page.locator("#countdown")).toHaveText("49:53");
  await page.clock.runFor(1);
  await expect(page.locator("#countdown")).toHaveText("49:52");
});
// Simulate two milliseconds of synchronous rendering work without real sleeps.
async function delayOneRender(page: Page, id: string, value: string) {
  await page.evaluate(
    ({ id, value }) => {
      const wallNow = Date.now,
        monoNow = performance.now.bind(performance);
      let shift = 0,
        delayed = false;
      Date.now = () => wallNow() + shift;
      Object.defineProperty(performance, "now", {
        configurable: true,
        value: () => monoNow() + shift,
      });
      const descriptor = Object.getOwnPropertyDescriptor(
        Node.prototype,
        "textContent",
      )!;
      Object.defineProperty(Node.prototype, "textContent", {
        ...descriptor,
        set: function (this: Node, text: string | null) {
          if (
            !delayed &&
            this instanceof HTMLElement &&
            this.id === id &&
            text === value
          ) {
            shift = 2;
            delayed = true;
          }
          descriptor.set!.call(this, text);
        },
      });
    },
    { id, value },
  );
}
test("render work crossing the elapsed boundary catches up instead of skipping a countdown second", async ({
  page,
}) => {
  await setup(page, 1);
  await delayOneRender(page, "clock", "18:48:11");
  await page.locator("#toggle-timer").click();
  await page.clock.runFor(999);
  await expect(page.locator("#countdown")).toHaveText("50:00");
  await page.clock.runFor(1);
  await expect(page.locator("#countdown")).toHaveText("49:59");
});
test("render work crossing a wall boundary catches the clock up without waiting another second", async ({
  page,
}) => {
  await setup(page, 999);
  await delayOneRender(page, "countdown", "49:59");
  await page.locator("#toggle-timer").click();
  await page.clock.runFor(1000);
  await expect(page.locator("#countdown")).toHaveText("49:59");
  await expect(page.locator("#clock")).toHaveText("18:48:11");
  await page.clock.runFor(1);
  await expect(page.locator("#clock")).toHaveText("18:48:12");
});

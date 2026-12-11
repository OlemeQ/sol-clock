import { test, expect, type Page } from "@playwright/test";
async function open(page: Page) {
  await page.goto("/");
  await expect(page.locator("#settings-open")).toBeEnabled();
}
async function key(
  page: Page,
  code: string,
  value: string,
  extra: Pick<
    KeyboardEventInit,
    "isComposing" | "metaKey" | "ctrlKey" | "altKey" | "repeat"
  > = {},
) {
  return page.evaluate(
    ({ code, value, extra }) => {
      const event = new KeyboardEvent("keydown", {
        key: value,
        code,
        bubbles: true,
        cancelable: true,
        ...extra,
      });
      (document.activeElement ?? document.body).dispatchEvent(event);
      return event.defaultPrevented;
    },
    { code, value, extra },
  );
}
test("physical codes handle Korean key values for all letter shortcuts", async ({
  page,
}) => {
  await open(page);
  await expect(page.locator("#pomodoro-view")).toBeVisible();
  await key(page, "Space", " ");
  await expect(page.locator("#toggle-timer")).toHaveText("일시정지");
  await key(page, "KeyR", "ㄱ");
  await expect(page.locator("#reset-dialog")).toBeVisible();
  await page.locator("#reset-cancel").click();
  await key(page, "KeyS", "ㄴ");
  await expect(page.locator("#settings")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    document.documentElement.requestFullscreen = () =>
      Promise.reject(new Error("test rejected"));
  });
  await key(page, "KeyF", "ㄹ");
  await expect(page.locator("#notice")).toContainText("전체화면");
});
test("composition, modifier keys and key repeats do not invoke or cancel shortcuts", async ({
  page,
}) => {
  await open(page);
  for (const extra of [
    { isComposing: true },
    { metaKey: true },
    { ctrlKey: true },
    { altKey: true },
    { repeat: true },
  ]) {
    expect(await key(page, "KeyS", "ㄴ", extra)).toBe(false);
    await expect(page.locator("#settings")).toBeHidden();
  }
  // A matching character on a different physical key is not the S shortcut.
  expect(await key(page, "KeyB", "s")).toBe(false);
  await expect(page.locator("#settings")).toBeHidden();
  expect(await key(page, "KeyS", "s")).toBe(true);
  await expect(page.locator("#settings")).toBeVisible();
});
test("editable focus includes inherited, empty and plaintext-only contenteditable", async ({
  page,
}) => {
  await open(page);
  for (const attribute of ["", "true", "plaintext-only"]) {
    await page.evaluate((attribute) => {
      const host = document.createElement("div");
      host.id = "edit-test";
      host.setAttribute("contenteditable", attribute);
      host.innerHTML = '<span id="edit-child">입력</span>';
      document.body.append(host);
      host.focus();
    }, attribute);
    await page
      .locator("#edit-child")
      .dispatchEvent("keydown", {
        key: "s",
        code: "KeyS",
        bubbles: true,
        cancelable: true,
      });
    await expect(page.locator("#settings")).toBeHidden();
    await page.evaluate(() => document.querySelector("#edit-test")!.remove());
  }
  await page.locator("#settings-open").click();
  const input = page.getByLabel("집중시간 (분)");
  await input.focus();
  await key(page, "KeyS", "ㄴ");
  await key(page, "KeyR", "ㄱ");
  await key(page, "Space", " ");
  await expect(page.locator("#settings")).toBeVisible();
  await expect(input).toHaveValue("50");
  await expect(page.locator("#reset-dialog")).toBeHidden();
});
test("focused buttons keep native Space and composition text is not intercepted", async ({
  page,
}) => {
  await open(page);
  await page.locator("#settings-open").focus();
  await page.keyboard.press("Space");
  await expect(page.locator("#settings")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("#toggle-timer").focus();
  await page.keyboard.press("Space");
  await expect(page.locator("#toggle-timer")).toHaveText("일시정지");
  await page.keyboard.press("Space");
  await expect(page.locator("#toggle-timer")).toHaveText("재개");
});
test("unified screen keeps clock and fractional timer running together across settings", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-02T00:41:19Z") });
  await page.clock.pauseAt(new Date("2026-11-02T00:41:20Z"));
  await open(page);
  await expect(page.locator("#clock")).toBeVisible();
  await expect(page.locator("#clock")).toHaveText("09:41:20");
  await expect(page.locator("#date")).toBeVisible();
  expect(await page.locator("#clock").count()).toBe(1);
  await page.keyboard.press("Space");
  await page.clock.runFor(2100);
  await page.keyboard.press("s");
  await page.clock.runFor(3000);
  await page.keyboard.press("Escape");
  await expect(page.locator("#toggle-timer")).toHaveText("일시정지");
  await expect(page.locator("#countdown")).toHaveText("49:55");
  await expect(page.locator("#clock")).toHaveText("09:41:25");
  await page.keyboard.press("Space");
  await page.reload();
  await expect(page.locator("#countdown")).toHaveText("49:55");
  await expect(page.locator("#clock")).toBeVisible();
});
test("split layout fits Air displays, small windows, long minutes and both themes", async ({
  page,
}) => {
  await open(page);
  await page.locator("#settings-open").click();
  await page.getByLabel("집중시간 (분)").fill("1440");
  await page.getByRole("button", { name: "설정 저장" }).click();
  for (const size of [
    { width: 1440, height: 900 },
    { width: 1470, height: 956 },
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
    { width: 820, height: 540 },
    { width: 390, height: 640 },
    { width: 700, height: 500 },
  ]) {
    await page.setViewportSize(size);
    const geometry = await page.evaluate(() => {
      const left = document
          .querySelector("#clock-view")!
          .getBoundingClientRect(),
        right = document
          .querySelector("#pomodoro-view")!
          .getBoundingClientRect();
      return {
        left: { x: left.x, y: left.y, width: left.width, height: left.height },
        right: {
          x: right.x,
          y: right.y,
          width: right.width,
          height: right.height,
        },
        overflow: document.documentElement.scrollWidth > innerWidth,
        border: getComputedStyle(document.querySelector("#pomodoro-view")!)
          .borderLeftWidth,
      };
    });
    expect(geometry.overflow).toBe(false);
    if (size.width > 800) {
      expect(Math.abs(geometry.left.width - geometry.right.width)).toBeLessThan(
        1,
      );
      expect(geometry.right.x).toBeGreaterThan(geometry.left.x);
      expect(geometry.border).toBe("1px");
    } else
      expect(geometry.right.y).toBeGreaterThanOrEqual(
        geometry.left.y + geometry.left.height - 1,
      );
    for (const [text, pane] of [
      ["#clock", "#clock-view"],
      ["#countdown", "#pomodoro-view"],
    ]) {
      const a = (await page.locator(text).boundingBox())!,
        b = (await page.locator(pane).boundingBox())!;
      expect(a.x).toBeGreaterThanOrEqual(b.x - 1);
      expect(a.x + a.width).toBeLessThanOrEqual(b.x + b.width + 1);
      const clipped = await page
        .locator(text)
        .evaluate((el) => el.scrollWidth > el.clientWidth);
      expect(clipped).toBe(false);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator("#settings-open").click();
  await page.getByLabel("화면 테마").selectOption("light");
  await page.getByLabel("초 표시").uncheck();
  await page.getByRole("button", { name: "설정 저장" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-theme", "light");
  await expect(page.locator("#clock")).toHaveText(/^\d{2}:\d{2}$/);
  await page.reload();
  await expect(page.locator("#clock")).toBeVisible();
  await expect(page.locator("#countdown")).toHaveText("1440:00");
});
test("short wide split windows keep expanded history clear of the footer", async ({
  page,
}) => {
  await open(page);
  // Populate only the rendered history area to exercise its bounded scroll height.
  await page.evaluate(() => {
    const rows = document.querySelector("#history-rows")!;
    for (let i = 0; i < 8; i++) {
      const row = document.createElement("div");
      row.className = "history-row";
      row.textContent = `2026-11-${String(i + 1).padStart(2, "0")} · 1회 · 50분`;
      rows.append(row);
    }
  });
  await page.locator("#history").click();
  for (const size of [
    { width: 820, height: 651 },
    { width: 1024, height: 651 },
    { width: 1440, height: 651 },
    { width: 1440, height: 800 },
  ]) {
    await page.setViewportSize(size);
    const history = (await page.locator("#history").boundingBox())!,
      footer = (await page.locator("footer").boundingBox())!,
      phase = (await page.locator(".session-heading").boundingBox())!,
      header = (await page.locator("header").boundingBox())!;
    expect(phase.y).toBeGreaterThanOrEqual(header.y + header.height);
    expect(history.y + history.height).toBeLessThanOrEqual(footer.y);
  }
});

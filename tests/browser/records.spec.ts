import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { initialState } from "../../src/timer";
import { STORAGE_KEY } from "../../src/storage";

// 12:00 KST on Friday 2026-12-11.
const now = new Date("2026-12-11T03:00:00Z");
const row = (id: string, iso: string, minutes = 50) => ({
  id,
  minutes,
  completedAt: Date.parse(iso),
});
const records = {
  "2026-12-09": [row("a", "2026-12-09T01:00:00Z")],
  "2026-12-10": [
    row("b", "2026-12-10T02:00:00Z"),
    row("c", "2026-12-10T04:00:00Z", 25),
  ],
  "2026-12-11": [row("d", "2026-12-11T00:30:00Z")],
};
async function open(page: Page) {
  const state = {
    ...initialState({ wall: now.getTime(), mono: 0 }),
    mode: "pomodoro",
    records,
  };
  await page.clock.install({ time: now });
  await page.addInitScript(
    ({ key, state }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(state));
    },
    { key: STORAGE_KEY, state },
  );
  await page.goto("/");
  await expect(page.locator("#records-open")).toBeEnabled();
}
const stored = (page: Page) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!).records,
    STORAGE_KEY,
  );

test("shows twelve weeks of study and the sessions of a chosen day", async ({
  page,
}) => {
  await open(page);
  await page.keyboard.press("h");
  const dialog = page.locator("#records");
  await expect(dialog).toBeVisible();
  await expect(page.locator("#records-total")).toHaveText("2시간 55분");
  await expect(page.locator("#records-days")).toHaveText("3일");
  await expect(page.locator("#records-streak")).toHaveText("3일");
  const cells = page.locator("#records-grid button");
  await expect(cells).toHaveCount(84);
  await expect(
    page.locator('#records-grid button[aria-pressed="true"]'),
  ).toHaveAttribute("data-day", "2026-12-11");
  await expect(
    page.locator('#records-grid button[data-day="2026-12-12"]'),
  ).toBeHidden();
  await expect(page.locator("#records-day-title")).toHaveText(
    "12월 11일 (금) · 1회 · 50분",
  );
  await expect(page.locator("#records-day li")).toHaveText(["09:30 완료50분"]);

  await page.locator('#records-grid button[data-day="2026-12-10"]').click();
  await expect(page.locator("#records-day-title")).toHaveText(
    "12월 10일 (목) · 2회 · 1시간 15분",
  );
  await expect(page.locator("#records-day li")).toHaveText([
    "11:00 완료50분",
    "13:00 완료25분",
  ]);
  await page.locator('#records-grid button[data-day="2026-12-08"]').click();
  await expect(page.locator("#records-day li")).toHaveText([
    "이 날은 완료한 집중이 없습니다.",
  ]);

  // Shortcuts stay inert while the dialog is open; Escape closes it.
  await page.keyboard.press("Space");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.locator("#toggle-timer")).toHaveText("집중 시작");
  await page.locator("#history summary").click();
  await page.locator("#history-more").click();
  await expect(dialog).toBeVisible();
});

test("exports the records as a JSON file", async ({ page }) => {
  await open(page);
  await page.locator("#records-open").click();
  const download = page.waitForEvent("download");
  await page.locator("#records-export").click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("sol-clock-records-2026-12-11.json");
  const exported = JSON.parse(await readFile((await file.path())!, "utf8"));
  expect(exported).toMatchObject({
    format: "sol-clock-records",
    version: 1,
    records,
  });
  await expect(page.locator("#records-status")).toContainText(
    "기록 4회를 내보냈습니다",
  );
});

test("imports only new records and rejects other files", async ({ page }) => {
  await open(page);
  await page.locator("#records-open").click();
  const input = page.locator("#records-file");

  await input.setInputFiles({
    name: "notes.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"hello":1}'),
  });
  await expect(page.locator("#records-status")).toContainText(
    "가져오지 못했습니다. Sol 기록 파일 형식이 아닙니다.",
  );
  expect(await stored(page)).toEqual(records);

  const file = {
    format: "sol-clock-records",
    version: 1,
    records: {
      "2026-12-08": [row("e", "2026-12-08T03:00:00Z", 25)],
      "2026-12-10": [row("b", "2026-12-10T02:00:00Z", 10)],
    },
  };
  await input.setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await expect(page.locator("#records-status")).toHaveText(
    "기록 1회(25분)를 가져왔습니다. 이미 있는 1회는 건너뛰었습니다.",
  );
  await expect(page.locator("#records-days")).toHaveText("4일");
  await expect(page.locator("#records-streak")).toHaveText("4일");
  const after = await stored(page);
  expect(after["2026-12-08"]).toEqual(file.records["2026-12-08"]);
  expect(after["2026-12-10"]).toEqual(records["2026-12-10"]);

  await input.setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await expect(page.locator("#records-status")).toHaveText(
    "새로 더할 기록이 없습니다. 이미 있는 2회는 건너뛰었습니다.",
  );

  await page.reload();
  await expect(page.locator("#records-open")).toBeEnabled();
  expect((await stored(page))["2026-12-08"]).toHaveLength(1);
});

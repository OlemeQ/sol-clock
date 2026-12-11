import { describe, expect, it } from "vitest";
import {
  backupStatus,
  calendar,
  dayLabel,
  durationText,
  exportFileName,
  exportText,
  level,
  mergeRecords,
  parseImport,
  sessions,
  streak,
} from "../src/records";
import { initialState } from "../src/timer";

// 2026-12-11 is a Friday in Seoul.
const at = (iso: string) => Date.parse(iso);
const row = (id: string, iso: string, minutes = 50) => ({
  id,
  minutes,
  completedAt: at(iso),
});
const records = {
  "2026-12-09": [row("a", "2026-12-09T01:00:00Z")],
  "2026-12-10": [
    row("b", "2026-12-10T02:00:00Z"),
    row("c", "2026-12-10T04:00:00Z", 25),
  ],
  "2026-12-11": [row("d", "2026-12-11T00:30:00Z")],
};

describe("record export and import", () => {
  it("round-trips an export and names the file by Seoul date", () => {
    const now = at("2026-12-11T15:30:00Z"); // 00:30 on the 12th in Seoul
    expect(exportFileName(now)).toBe("sol-clock-records-2026-12-12.json");
    const text = exportText(records, now);
    expect(JSON.parse(text)).toMatchObject({
      format: "sol-clock-records",
      version: 1,
    });
    expect(parseImport(text)).toEqual(records);
  });

  it("accepts a whole stored document and keeps only record fields", () => {
    const state = initialState({ wall: at("2026-12-11T00:00:00Z"), mono: 0 });
    const extra = { ...row("x", "2026-12-11T01:00:00Z"), note: "<b>" };
    const text = JSON.stringify({
      ...state,
      records: { "2026-12-11": [extra] },
    });
    expect(parseImport(text)).toEqual({
      "2026-12-11": [row("x", "2026-12-11T01:00:00Z")],
    });
  });

  it("rejects files that are not record files", () => {
    expect(() => parseImport("{broken")).toThrow("JSON 파일이 아닙니다");
    expect(() => parseImport("[]")).toThrow("Sol 기록 파일 형식");
    expect(() =>
      parseImport(
        '{"records":{"2026-12-11":[{"id":"a","minutes":0,"completedAt":1}]}}',
      ),
    ).toThrow();
    // A record filed under the wrong Seoul day.
    const wrongDay = {
      records: { "2026-12-10": [row("a", "2026-12-11T01:00:00Z")] },
    };
    expect(() => parseImport(JSON.stringify(wrongDay))).toThrow();
    const duplicate = {
      records: {
        "2026-12-11": [
          row("a", "2026-12-11T01:00:00Z"),
          row("a", "2026-12-11T02:00:00Z"),
        ],
      },
    };
    expect(() => parseImport(JSON.stringify(duplicate))).toThrow();
  });

  it("adds only unknown records and never changes stored ones", () => {
    const current = { "2026-12-10": [row("b", "2026-12-10T02:00:00Z")] };
    const incoming = {
      "2026-12-10": [
        row("b", "2026-12-10T02:00:00Z", 10),
        row("c", "2026-12-10T01:00:00Z", 25),
      ],
      "2026-12-11": [row("d", "2026-12-11T00:30:00Z")],
      "2026-12-12": [],
    };
    const merged = mergeRecords(current, incoming);
    expect(merged).toMatchObject({ added: 2, skipped: 1, minutes: 75 });
    expect(merged.records["2026-12-10"].map((r) => [r.id, r.minutes])).toEqual([
      ["c", 25],
      ["b", 50],
    ]);
    expect(merged.records["2026-12-12"]).toBeUndefined();
    expect(current["2026-12-10"]).toHaveLength(1);
    expect(mergeRecords(merged.records, incoming)).toMatchObject({
      added: 0,
      skipped: 3,
    });
  });
});

describe("study history view", () => {
  it("lays out Monday-first weeks ending with this week", () => {
    const cells = calendar(records, "2026-12-11", 600, 2);
    expect(cells).toHaveLength(14);
    expect(cells[0].day).toBe("2026-11-30"); // Monday of the previous week
    expect(cells[13].day).toBe("2026-12-13");
    expect(cells.filter((c) => c.future).map((c) => c.day)).toEqual([
      "2026-12-12",
      "2026-12-13",
    ]);
    expect(cells.find((c) => c.day === "2026-12-10")).toMatchObject({
      count: 2,
      minutes: 75,
      level: 1,
    });
  });

  it("grades a day against the daily goal", () => {
    expect([0, 100, 200, 400, 600, 900].map((m) => level(m, 600))).toEqual([
      0, 1, 2, 3, 4, 4,
    ]);
  });

  it("counts the current streak, even before today's first focus", () => {
    expect(streak(records, "2026-12-11")).toBe(3);
    expect(streak(records, "2026-12-12")).toBe(3);
    expect(streak(records, "2026-12-13")).toBe(0);
  });

  it("formats durations, day labels and session times in Seoul time", () => {
    expect([25, 60, 150].map(durationText)).toEqual([
      "25분",
      "1시간",
      "2시간 30분",
    ]);
    expect(dayLabel("2026-12-11")).toBe("12월 11일 (금)");
    expect(sessions(records["2026-12-10"])).toEqual([
      { time: "11:00", minutes: 50 },
      { time: "13:00", minutes: 25 },
    ]);
  });
});

describe("backup reminder", () => {
  const now = at("2026-12-11T03:00:00Z"); // 12:00 in Seoul
  it("asks for a first export only when there is something to keep", () => {
    expect(backupStatus(undefined, now, false)).toEqual({
      text: "",
      due: false,
    });
    expect(backupStatus(undefined, now, true)).toMatchObject({ due: true });
    expect(backupStatus(undefined, now, true).text).toContain(
      "내보낸 적이 없습니다",
    );
  });
  it("counts Seoul days since the last export and is due after a week", () => {
    expect(backupStatus(at("2026-12-10T16:00:00Z"), now, true)).toEqual({
      text: "마지막 백업: 오늘",
      due: false,
    });
    // 23:00 on the 10th in Seoul is the previous day, though under a day ago.
    expect(backupStatus(at("2026-12-10T14:00:00Z"), now, true).text).toBe(
      "마지막 백업: 1일 전",
    );
    expect(backupStatus(at("2026-12-05T03:00:00Z"), now, true)).toMatchObject({
      due: false,
    });
    expect(backupStatus(at("2026-12-04T03:00:00Z"), now, true)).toEqual({
      text: "마지막 백업: 7일 전. 다시 내보내 두세요.",
      due: true,
    });
    expect(backupStatus(at("2026-12-04T03:00:00Z"), now, false).due).toBe(
      false,
    );
  });
});

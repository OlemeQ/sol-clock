import { describe, expect, it } from "vitest";
import { offsetView, parseReport, STALE_MS } from "../src/offset";
const measuredAt = Date.UTC(2026, 11, 11, 3, 0, 0); // 12:00:00 KST
const report = (offsetMs: number, uncertaintyMs = 37) => ({
  latest: { offsetMs, uncertaintyMs, source: "time.apple.com", measuredAt },
  lastError: null,
});
describe("clock offset display", () => {
  it("says which way the Mac is off and never claims a correction", () => {
    const view = offsetView(report(31), measuredAt + 1000);
    expect(view).toMatchObject({
      text: "표준시 대비 31ms 늦음 (±37ms)",
      warn: false,
    });
    expect(view.title).toBe(
      "time.apple.com 기준, 12:00:00 측정. 표시 시각은 보정하지 않습니다.",
    );
    expect(offsetView(report(-12), measuredAt).text).toBe(
      "표준시 대비 12ms 빠름 (±37ms)",
    );
    expect(offsetView(report(0), measuredAt).text).toBe(
      "표준시 대비 일치 (±37ms)",
    );
  });
  it("warns only beyond one second and switches to seconds", () => {
    expect(offsetView(report(1000), measuredAt).warn).toBe(false);
    const view = offsetView(report(-1430, 20), measuredAt);
    expect(view).toMatchObject({
      text: "표준시 대비 1.4초 빠름 (±20ms)",
      warn: true,
    });
  });
  it("marks stale measurements and reports unavailable ones", () => {
    expect(offsetView(report(31), measuredAt + STALE_MS + 60_000).text).toBe(
      "표준시 대비 31ms 늦음 (±37ms) · 31분 전 측정",
    );
    expect(
      offsetView(
        { latest: null, lastError: { message: "timeout", at: measuredAt } },
        measuredAt,
      ),
    ).toEqual({
      text: "표준시 오차 측정 불가",
      title: "sntp 측정 실패: timeout",
      warn: false,
    });
    expect(offsetView(null, measuredAt).text).toBe("표준시 오차 측정 불가");
  });
  it("accepts only the server's report shape", () => {
    expect(parseReport(report(31))).toEqual(report(31));
    expect(parseReport({ latest: null, lastError: null })).toEqual({
      latest: null,
      lastError: null,
    });
    expect(parseReport("<html>")).toBeNull();
    expect(
      parseReport({ latest: { offsetMs: "x" }, lastError: null }),
    ).toBeNull();
  });
});

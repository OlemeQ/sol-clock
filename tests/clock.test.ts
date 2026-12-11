import { describe, it, expect } from "vitest";
import {
  clockText,
  dateText,
  dayKey,
  boundaryDelay,
  countdownText,
} from "../src/clock";
describe("KST system clock", () => {
  it("formats 24h including seconds and zero-padded midnight", () => {
    expect(clockText(Date.parse("2026-11-01T15:00:00Z"), true)).toBe(
      "00:00:00",
    );
    expect(clockText(Date.parse("2026-11-02T04:05:06Z"), false)).toBe("13:05");
  });
  it("calculates Seoul date and weekday across midnight", () => {
    expect(dayKey(Date.parse("2026-11-01T14:59:59Z"))).toBe("2026-11-01");
    expect(dayKey(Date.parse("2026-11-01T15:00:00Z"))).toBe("2026-11-02");
    expect(dateText(Date.parse("2026-11-01T15:00:00Z"))).toContain("월요일");
  });
  it("reanchors every callback including forward/backward wall jumps", () => {
    expect(boundaryDelay(1999)).toBe(1);
    expect(boundaryDelay(2000)).toBe(1000);
    expect(boundaryDelay(7342)).toBe(658);
    expect(boundaryDelay(1342)).toBe(658);
    expect(boundaryDelay(60001, false)).toBe(59999);
  });
  it("rounds countdown up without clipping long sessions", () => {
    expect(countdownText(1)).toBe("00:01");
    expect(countdownText(0)).toBe("00:00");
    expect(countdownText(120 * 60000)).toBe("120:00");
  });
});

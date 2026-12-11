import { describe, it, expect } from "vitest";
import { initialState, start } from "../src/timer";
import { decode, load, save, STORAGE_KEY } from "../src/storage";
const now = { wall: Date.parse("2026-11-02T00:00:00Z"), mono: 0 };
const fresh = () => initialState(now);
describe("atomic local document", () => {
  it("round trips settings, running state and records", () => {
    const s = start(fresh(), now);
    s.settings.theme = "light";
    expect(decode(JSON.stringify(s))).toEqual(s);
  });
  it.each(["{", "{}", JSON.stringify({ ...fresh(), version: 99 })])(
    "rejects invalid schema without silent reset (%s)",
    (raw) => {
      expect(() => decode(raw)).toThrow();
    },
  );
  it.each([0, -1, 1441, NaN, Infinity])(
    "rejects invalid focus duration %s",
    (value) => {
      const s = fresh();
      s.settings.focusMinutes = value;
      expect(() => decode(JSON.stringify(s))).toThrow();
    },
  );
  it("rejects invalid state combinations and anchors", () => {
    const s = fresh();
    s.timer.status = "recovery";
    expect(() => decode(JSON.stringify(s))).toThrow();
    s.timer.status = "running";
    s.timer.anchor.mono = -1;
    expect(() => decode(JSON.stringify(s))).toThrow();
  });
  it("keeps every recovery reason and rejects unknown ones", () => {
    const s = start(fresh(), now);
    s.timer.status = "recovery";
    for (const reason of ["gap", "clock", "reload", "storage"] as const) {
      s.timer.recovery = { candidateMs: 1000, reason };
      expect(decode(JSON.stringify(s)).timer.recovery?.reason).toBe(reason);
    }
    expect(() =>
      decode(
        JSON.stringify({
          ...s,
          timer: {
            ...s.timer,
            recovery: { candidateMs: 1000, reason: "other" },
          },
        }),
      ),
    ).toThrow();
  });
  it("keeps the last export time and rejects a malformed one", () => {
    const s = { ...fresh(), lastExportAt: now.wall };
    expect(decode(JSON.stringify(s)).lastExportAt).toBe(now.wall);
    expect(decode(JSON.stringify(fresh())).lastExportAt).toBeUndefined();
    expect(() =>
      decode(JSON.stringify({ ...s, lastExportAt: "yesterday" })),
    ).toThrow();
  });
  it("rejects duplicate record IDs across days", () => {
    const s = fresh();
    s.records["2026-11-02"] = [
      { id: "same", minutes: 50, completedAt: now.wall },
    ];
    s.records["2026-11-03"] = [
      { id: "same", minutes: 50, completedAt: now.wall + 86400000 },
    ];
    expect(() => decode(JSON.stringify(s))).toThrow();
  });
  it("rejects wrong day keys and invalid minute records", () => {
    const s = fresh();
    s.records["2026-11-01"] = [
      { id: "id", minutes: 50, completedAt: now.wall },
    ];
    expect(() => decode(JSON.stringify(s))).toThrow();
  });
  it("loads defaults only for an absent key", () => {
    const store = { getItem: () => null };
    expect(load(store, now).settings.focusMinutes).toBe(50);
    expect(() => load({ getItem: () => "{bad" }, now)).toThrow();
  });
  it("does not overwrite malformed data", () => {
    let raw = "{bad";
    const store = {
      getItem: () => raw,
      setItem: (_: string, v: string) => {
        raw = v;
      },
    };
    expect(() => load(store, now)).toThrow();
    expect(raw).toBe("{bad");
  });
  it("surfaces unavailable storage", () => {
    expect(() =>
      load(
        {
          getItem: () => {
            throw new Error("blocked");
          },
        },
        now,
      ),
    ).toThrow("blocked");
  });
  it("uses one setItem for state and completion records", () => {
    const calls: string[][] = [];
    save(
      {
        setItem: (...args: string[]) => {
          calls.push(args);
        },
      },
      fresh(),
    );
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe(STORAGE_KEY);
    expect(decode(calls[0][1])).toEqual(
      expect.objectContaining({ version: 1 }),
    );
  });
  it("does not swallow quota errors", () => {
    expect(() =>
      save(
        {
          setItem: () => {
            throw new Error("quota");
          },
        },
        fresh(),
      ),
    ).toThrow("quota");
  });
});

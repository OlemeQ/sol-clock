import { describe, it, expect } from "vitest";
import {
  initialState,
  start,
  pause,
  advance,
  reset,
  restore,
  resolveRecovery,
  applySettings,
  type Sample,
} from "../src/timer";
const base = Date.parse("2026-11-02T00:00:00Z");
const at = (ms: number, wall = ms): Sample => ({ wall: base + wall, mono: ms });
function running() {
  const s = initialState(at(0));
  s.settings.autoCycle = false;
  return start(s, at(0));
}
function finish(s = running(), from = 0) {
  for (let t = from + 60000; t <= 50 * 60000; t += 60000) s = advance(s, at(t));
  return s;
}
describe("elapsed-time Pomodoro", () => {
  it("starts focus at 50 min and never autostarts the break", () => {
    const s = finish();
    expect(s.timer.phase).toBe("break");
    expect(s.timer.status).toBe("ready");
    expect(s.timer.durationMs).toBe(10 * 60000);
    expect(s.records["2026-11-02"]).toHaveLength(1);
    expect(s.records["2026-11-02"][0].minutes).toBe(50);
  });
  it("excludes paused time on resume", () => {
    let s = pause(running(), at(30000));
    expect(s.timer.elapsedMs).toBe(30000);
    s = start(s, at(600000));
    s = advance(s, at(620000));
    expect(s.timer.elapsedMs).toBe(50000);
  });
  it("uses elapsed time after delayed callbacks, including ordinary background", () => {
    let s = advance(running(), at(65000));
    expect(s.timer.elapsedMs).toBe(65000);
    s = advance(s, at(120000));
    expect(s.timer.status).toBe("running");
    expect(s.timer.elapsedMs).toBe(120000);
  });
  it("does not reset a timer across mode or calendar changes", () => {
    let s = running();
    s.mode = "clock";
    s = advance(s, at(60000));
    expect(s.timer.elapsedMs).toBe(60000);
  });
  it("requires recovery for ambiguous gaps, retaining confirmed work", () => {
    let s = advance(running(), at(60000));
    s = advance(s, at(360000));
    expect(s.timer.status).toBe("recovery");
    expect(s.timer.elapsedMs).toBe(60000);
    expect(s.timer.recovery?.candidateMs).toBe(360000);
    s = resolveRecovery(s, false, at(361000));
    expect(s.timer.status).toBe("paused");
    expect(s.timer.elapsedMs).toBe(60000);
  });
  it("does not auto-complete through sleep with frozen monotonic clock", () => {
    const s = advance(running(), at(1000, 3600000));
    expect(s.timer.status).toBe("recovery");
    expect(Object.keys(s.records)).toHaveLength(0);
  });
  it.each([3600000, -3600000])(
    "detects wall clock jump %i without corrupting elapsed",
    (jump) => {
      const s = advance(running(), at(1000, 1000 + jump));
      expect(s.timer.status).toBe("recovery");
      expect(s.timer.elapsedMs).toBe(0);
    },
  );
  it("restores running state for confirmation, even when wall goes backwards", () => {
    const s = restore(advance(running(), at(60000)), at(0, -60000));
    expect(s.timer.status).toBe("recovery");
    expect(s.timer.elapsedMs).toBe(60000);
  });
  it("names why the running time needs confirmation", () => {
    expect(restore(running(), at(60000)).timer.recovery?.reason).toBe("reload");
    const retried = restore(running(), at(60000), "storage");
    expect(retried.timer.recovery).toEqual({
      candidateMs: 60000,
      reason: "storage",
    });
    // A timer that is not running is left as it is.
    const paused = {
      ...running(),
      timer: { ...running().timer, status: "paused" as const },
    };
    expect(restore(paused, at(60000), "storage")).toBe(paused);
  });
  it("accepts uncertain completion exactly once", () => {
    let s = restore(running(), at(3600000));
    s = resolveRecovery(s, true, at(3600000));
    expect(s.records["2026-11-02"]).toHaveLength(1);
    s = resolveRecovery(s, true, at(3600001));
    s = advance(s, at(3600002));
    expect(s.records["2026-11-02"]).toHaveLength(1);
  });
  it("does not duplicate an already recorded session ID", () => {
    let s = running();
    const id = s.timer.id;
    s.records["2026-11-02"] = [{ id, minutes: 50, completedAt: base }];
    s = finish(s);
    expect(s.records["2026-11-02"]).toHaveLength(1);
  });
  it("records in the KST date of actual completion, not callback date", () => {
    const b = Date.parse("2026-11-02T14:09:59Z");
    let s = start(initialState({ wall: b, mono: 0 }), { wall: b, mono: 0 });
    for (let t = 60000; t < 3000000; t += 60000)
      s = advance(s, { wall: b + t, mono: t });
    s = advance(s, { wall: b + 3002000, mono: 3002000 });
    expect(s.records["2026-11-02"]).toHaveLength(1);
    expect(s.records["2026-11-03"]).toBeUndefined();
  });
  it("preserves the running segment when settings change", () => {
    let s = advance(running(), at(10000));
    s = applySettings(s, { ...s.settings, focusMinutes: 25, breakMinutes: 5 });
    expect(s.timer.durationMs).toBe(3000000);
    s = finish(s, 10000); // complete explicitly with small callbacks below
    for (
      let t = s.timer.anchor.wall - base + 1000;
      s.timer.phase === "focus" && t <= 3100000;
      t += 1000
    )
      s = advance(s, at(t));
    expect(s.timer.durationMs).toBe(300000);
  });
  it("resets cancelled work without recording it", () => {
    let s = advance(running(), at(60000));
    s = reset(s, at(60000));
    expect(s.timer.status).toBe("ready");
    expect(s.timer.elapsedMs).toBe(0);
    expect(Object.keys(s.records)).toHaveLength(0);
  });
  it("finishes a break into manual focus standby with no credit", () => {
    let s = start(finish(), at(3000000));
    for (let t = 3060000; t <= 3600000; t += 60000) s = advance(s, at(t));
    expect(s.timer.phase).toBe("focus");
    expect(s.timer.status).toBe("ready");
    expect(s.records["2026-11-02"]).toHaveLength(1);
  });
});
it("owns its timestamp instead of mutating caller input", () => {
  const sample = at(0);
  const s = initialState(sample);
  s.timer.anchor.mono = 12;
  expect(sample.mono).toBe(0);
});
it("keeps a running session across Seoul midnight and credits the new day", () => {
  const wall = Date.parse("2026-11-02T14:10:01Z");
  let s = start(initialState({ wall, mono: 0 }), { wall, mono: 0 });
  for (let elapsed = 60000; elapsed <= 3000000; elapsed += 60000)
    s = advance(s, { wall: wall + elapsed, mono: elapsed });
  expect(s.records["2026-11-03"]).toHaveLength(1);
  expect(s.records["2026-11-02"]).toBeUndefined();
  expect(s.records["2026-11-03"][0].completedAt).toBe(wall + 3000000);
});

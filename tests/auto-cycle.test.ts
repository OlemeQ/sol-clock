import { expect, it } from "vitest";
import {
  advance,
  applySettings,
  initialState,
  pause,
  reset,
  restore,
  resolveRecovery,
  start,
} from "../src/timer";
import { decode } from "../src/storage";
const at = (mono: number) => ({
  mono,
  wall: Date.parse("2026-11-06T14:59:00Z") + mono,
});
function running() {
  const s = initialState(at(0));
  s.settings.focusMinutes = 1;
  s.settings.breakMinutes = 1;
  s.settings.goal = 1;
  return start(applySettings(s, s.settings), at(0));
}
it("defaults auto and sound on; migrates old settings preserving muted sound", () => {
  const s = initialState(at(0));
  expect(s.settings.autoCycle).toBe(true);
  expect(s.settings.sound).toBe(true);
  const raw = JSON.parse(JSON.stringify(s));
  delete raw.settings.autoCycle;
  raw.settings.sound = false;
  expect(decode(JSON.stringify(raw)).settings).toMatchObject({
    autoCycle: true,
    sound: false,
  });
  expect(() =>
    decode(
      JSON.stringify({
        ...raw,
        settings: { ...raw.settings, autoCycle: "yes" },
      }),
    ),
  ).toThrow();
});
it("carries callback lateness and never duplicates completed records, past goal and midnight", () => {
  let s = advance(running(), at(61000));
  expect(s.timer).toMatchObject({
    phase: "break",
    status: "running",
    elapsedMs: 1000,
  });
  expect(s.records["2026-11-07"][0].completedAt).toBe(at(60000).wall);
  s = advance(s, at(121500));
  expect(s.timer).toMatchObject({ phase: "focus", elapsedMs: 1500 });
  s = advance(s, at(181000));
  s = advance(s, at(181000));
  expect(s.records["2026-11-07"]).toHaveLength(2);
  expect(s.records["2026-11-07"].reduce((n, r) => n + r.minutes, 0)).toBe(2);
  expect(s.timer.status).toBe("running");
  expect(decode(JSON.stringify(s)).settings.autoCycle).toBe(true);
});
it("catches multiple known boundaries without deadline drift", () => {
  let s = advance(running(), at(59000));
  s = advance(s, at(179000));
  expect(s.timer).toMatchObject({
    phase: "focus",
    status: "running",
    elapsedMs: 59000,
  });
  s = advance(s, at(180000));
  expect(s.records["2026-11-07"]).toHaveLength(2);
});
it("applies toggles at the boundary and does not start standby", () => {
  let s = advance(running(), at(30000));
  const before = s.timer;
  s = applySettings(s, { ...s.settings, autoCycle: false });
  expect(s.timer).toBe(before);
  s = advance(s, at(60000));
  expect(s.timer.status).toBe("ready");
  s = applySettings(s, { ...s.settings, autoCycle: true });
  expect(s.timer.status).toBe("ready");
  s = start(s, at(70000));
  s = applySettings(s, { ...s.settings, autoCycle: false });
  s = applySettings(s, { ...s.settings, autoCycle: true });
  s = advance(s, at(130000));
  expect(s.timer).toMatchObject({ phase: "focus", status: "running" });
});
it("excludes paused time, cancels current segment but retains records on reset", () => {
  let s = pause(running(), at(30000));
  const id = s.timer.id;
  s = advance(s, at(600000));
  expect(s.timer.id).toBe(id);
  expect(s.timer.elapsedMs).toBe(30000);
  s = start(s, at(600000));
  s = advance(s, at(630000));
  expect(s.records["2026-11-07"]).toHaveLength(1);
  s = reset(s, at(640000));
  expect(s.timer.status).toBe("ready");
  expect(s.records["2026-11-07"]).toHaveLength(1);
});
it("stops cycling for sleep/reload recovery and never catches up uncertain sessions", () => {
  for (const s of [
    advance(running(), at(3600000)),
    restore(running(), at(3600000)),
  ]) {
    expect(s.timer.status).toBe("recovery");
    expect(Object.keys(s.records)).toHaveLength(0);
    const resolved = resolveRecovery(s, true, at(3600000));
    expect(resolved.timer.status).toBe("ready");
    expect(resolved.records["2026-11-07"]).toHaveLength(1);
    expect(advance(resolved, at(7200000))).toBe(resolved);
  }
});

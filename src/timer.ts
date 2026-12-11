import { dayKey } from "./clock";
export type Sample = { wall: number; mono: number };
export type Settings = {
  focusMinutes: number;
  breakMinutes: number;
  goal: number;
  theme: "dark" | "light";
  seconds: boolean;
  sound: boolean;
  autoCycle: boolean;
};
export type Timer = {
  id: string;
  phase: "focus" | "break";
  status: "ready" | "running" | "paused" | "recovery";
  durationMs: number;
  elapsedMs: number;
  anchor: Sample;
  recovery: {
    candidateMs: number;
    // reload: the app was reopened; storage: saving failed and was retried.
    reason: "gap" | "clock" | "reload" | "storage";
  } | null;
};
export type FocusRecord = { id: string; minutes: number; completedAt: number };
export type State = {
  version: 1;
  settings: Settings;
  // Legacy v1 storage compatibility only; the UI always shows both panes.
  mode: "clock" | "pomodoro";
  timer: Timer;
  records: Record<string, FocusRecord[]>;
  // When the records were last exported; absent until the first export.
  lastExportAt?: number;
};
export const defaultSettings: Settings = {
  focusMinutes: 50,
  breakMinutes: 10,
  goal: 12,
  theme: "dark",
  seconds: true,
  sound: true,
  autoCycle: true,
};
function newTimer(
  phase: Timer["phase"],
  settings: Settings,
  now: Sample,
): Timer {
  return {
    id: crypto.randomUUID(),
    phase,
    status: "ready",
    durationMs:
      settings[phase === "focus" ? "focusMinutes" : "breakMinutes"] * 60_000,
    elapsedMs: 0,
    anchor: { ...now },
    recovery: null,
  };
}
export function initialState(now: Sample): State {
  return {
    version: 1,
    settings: { ...defaultSettings },
    mode: "clock",
    timer: newTimer("focus", defaultSettings, now),
    records: {},
  };
}
function complete(
  state: State,
  now: Sample,
  completedAt: number,
  automatic = false,
): State {
  const records = { ...state.records };
  const t = state.timer;
  if (
    t.phase === "focus" &&
    !Object.values(records).some((rows) => rows.some((row) => row.id === t.id))
  ) {
    const day = dayKey(completedAt);
    records[day] = [
      ...(records[day] ?? []),
      { id: t.id, minutes: t.durationMs / 60_000, completedAt },
    ];
  }
  return {
    ...state,
    records,
    timer: {
      ...newTimer(t.phase === "focus" ? "break" : "focus", state.settings, now),
      status: automatic ? "running" : "ready",
    },
  };
}
export function advance(state: State, now: Sample): State {
  const t = state.timer;
  if (t.status !== "running") return state;
  const wall = now.wall - t.anchor.wall;
  const mono = now.mono - t.anchor.mono;
  const mismatch = mono < 0 || Math.abs(wall - mono) > 2000;
  if (mismatch || Math.max(wall, mono) > 120_000) {
    return {
      ...state,
      timer: {
        ...t,
        status: "recovery",
        recovery: {
          candidateMs: Math.min(
            t.durationMs,
            t.elapsedMs + Math.max(0, wall, mono),
          ),
          reason: mismatch ? "clock" : "gap",
        },
      },
    };
  }
  const elapsedMs = t.elapsedMs + mono;
  if (elapsedMs >= t.durationMs) {
    const overflow = elapsedMs - t.durationMs;
    const boundary = { wall: now.wall - overflow, mono: now.mono - overflow };
    const next = complete(
      state,
      boundary,
      boundary.wall,
      state.settings.autoCycle,
    );
    // Carry callback lateness into the next segment, without shifting its deadline.
    return next.timer.status === "running" ? advance(next, now) : next;
  }
  return { ...state, timer: { ...t, elapsedMs, anchor: now } };
}
export function start(state: State, now: Sample): State {
  if (state.timer.status !== "ready" && state.timer.status !== "paused")
    return state;
  return {
    ...state,
    timer: { ...state.timer, status: "running", anchor: now },
  };
}
export function pause(state: State, now: Sample): State {
  const next = advance(state, now);
  return next.timer.status === "running"
    ? { ...next, timer: { ...next.timer, status: "paused" } }
    : next;
}
export function reset(state: State, now: Sample): State {
  return { ...state, timer: newTimer(state.timer.phase, state.settings, now) };
}
export function restore(
  state: State,
  now: Sample,
  reason: "reload" | "storage" = "reload",
): State {
  const t = state.timer;
  if (t.status !== "running") return state;
  return {
    ...state,
    timer: {
      ...t,
      status: "recovery",
      recovery: {
        candidateMs: Math.min(
          t.durationMs,
          t.elapsedMs + Math.max(0, now.wall - t.anchor.wall),
        ),
        reason,
      },
    },
  };
}
export function resolveRecovery(
  state: State,
  include: boolean,
  now: Sample,
): State {
  const t = state.timer;
  if (t.status !== "recovery" || !t.recovery) return state;
  const elapsedMs = include ? t.recovery.candidateMs : t.elapsedMs;
  // Ambiguous intervals are credited only after user confirmation, on that date.
  if (elapsedMs >= t.durationMs) return complete(state, now, now.wall);
  return {
    ...state,
    timer: { ...t, status: "paused", elapsedMs, anchor: now, recovery: null },
  };
}
export function applySettings(state: State, settings: Settings): State {
  return {
    ...state,
    settings,
    timer:
      state.timer.status === "ready"
        ? {
            ...state.timer,
            durationMs:
              settings[
                state.timer.phase === "focus" ? "focusMinutes" : "breakMinutes"
              ] * 60_000,
          }
        : state.timer,
  };
}

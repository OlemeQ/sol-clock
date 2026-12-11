import { dayKey } from "./clock";
import { initialState, type Sample, type State } from "./timer";
export const STORAGE_KEY = "sol-clock-v1";
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const number = (v: unknown, min = 0, max = 8e15): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const integer = (v: unknown, min: number, max: number) =>
  number(v, min, max) && Number.isInteger(v);
const id = (v: unknown) =>
  typeof v === "string" && v.length > 0 && v.length <= 100;
export function decode(raw: string): State {
  const v: unknown = JSON.parse(raw);
  const invalid = () => {
    throw new Error(
      "저장 데이터 형식이 올바르지 않습니다. 원본은 보존되어 있습니다.",
    );
  };
  if (
    !object(v) ||
    v.version !== 1 ||
    !object(v.settings) ||
    !object(v.timer) ||
    !object(v.records) ||
    !["clock", "pomodoro"].includes(String(v.mode))
  )
    return invalid();
  const s = v.settings,
    t = v.timer;
  if (
    !integer(s.focusMinutes, 1, 1440) ||
    !integer(s.breakMinutes, 1, 180) ||
    !integer(s.goal, 1, 100) ||
    !["dark", "light"].includes(String(s.theme)) ||
    typeof s.seconds !== "boolean" ||
    typeof s.sound !== "boolean" ||
    (s.autoCycle !== undefined && typeof s.autoCycle !== "boolean")
  )
    return invalid();
  if (
    !id(t.id) ||
    !["focus", "break"].includes(String(t.phase)) ||
    !["ready", "running", "paused", "recovery"].includes(String(t.status)) ||
    !number(t.durationMs, 60000, 86400000) ||
    t.durationMs % 60000 !== 0 ||
    !number(t.elapsedMs, 0, t.durationMs - 0.000001) ||
    !object(t.anchor) ||
    !number(t.anchor.wall) ||
    !number(t.anchor.mono)
  )
    return invalid();
  if (t.status === "ready" && t.elapsedMs !== 0) return invalid();
  if (t.status === "recovery") {
    if (
      !object(t.recovery) ||
      !number(t.recovery.candidateMs, t.elapsedMs, t.durationMs) ||
      !["gap", "clock", "reload", "storage"].includes(String(t.recovery.reason))
    )
      return invalid();
  } else if (t.recovery !== null) return invalid();
  if (!decodeRecords(v.records)) return invalid();
  if (v.lastExportAt !== undefined && !number(v.lastExportAt)) return invalid();
  return { ...v, settings: { ...s, autoCycle: s.autoCycle ?? true } } as State;
}
// Completed focus records by Seoul day. Shared by the stored document and
// imported record files; null when anything is out of shape.
export function decodeRecords(value: unknown): State["records"] | null {
  if (!object(value)) return null;
  const ids = new Set<string>();
  for (const [day, rows] of Object.entries(value)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Array.isArray(rows)) return null;
    for (const row of rows) {
      if (
        !object(row) ||
        !id(row.id) ||
        !integer(row.minutes, 1, 1440) ||
        !number(row.completedAt) ||
        dayKey(row.completedAt) !== day ||
        ids.has(row.id as string)
      )
        return null;
      ids.add(row.id as string);
    }
  }
  return value as State["records"];
}
export function load(storage: Pick<Storage, "getItem">, now: Sample): State {
  const raw = storage.getItem(STORAGE_KEY);
  return raw === null ? initialState(now) : decode(raw);
}
export function save(storage: Pick<Storage, "setItem">, state: State): void {
  // One replacement commits the record and the next timer together, or throws.
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
}

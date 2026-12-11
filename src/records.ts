// Record export/import and the small study-history view. Pure functions only;
// main.ts owns the DOM and the single writer.
import { clockText, dayKey } from "./clock";
import { decodeRecords } from "./storage";
import type { FocusRecord, State } from "./timer";

export type Records = State["records"];
export const EXPORT_FORMAT = "sol-clock-records";
export const WEEKS = 12;
const DAY_MS = 86_400_000;

export function exportText(records: Records, now: number): string {
  return JSON.stringify(
    {
      format: EXPORT_FORMAT,
      version: 1,
      exportedAt: new Date(now).toISOString(),
      records,
    },
    null,
    2,
  );
}
export const BACKUP_DAYS = 7;
// Records live only in this browser's storage; remind to export them.
export function backupStatus(
  lastExportAt: number | undefined,
  now: number,
  hasRecords: boolean,
): { text: string; due: boolean } {
  if (lastExportAt === undefined)
    return hasRecords
      ? {
          text: "아직 기록을 내보낸 적이 없습니다. 한 번 내보내 백업해 두세요.",
          due: true,
        }
      : { text: "", due: false };
  const days = Math.max(0, dayNumber(now) - dayNumber(lastExportAt));
  const when = days === 0 ? "오늘" : `${days}일 전`;
  return days >= BACKUP_DAYS
    ? { text: `마지막 백업: ${when}. 다시 내보내 두세요.`, due: hasRecords }
    : { text: `마지막 백업: ${when}`, due: false };
}
const dayNumber = (ms: number) => Math.floor(utc(dayKey(ms)) / DAY_MS);
export function exportFileName(now: number): string {
  return `sol-clock-records-${dayKey(now)}.json`;
}

// Accepts an exported record file or a whole stored document; both carry
// `records`. Only the three record fields are kept.
export function parseImport(text: string): Records {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("JSON 파일이 아닙니다.");
  }
  const records =
    typeof value === "object" && value !== null && "records" in value
      ? decodeRecords((value as { records: unknown }).records)
      : null;
  if (!records) throw new Error("Sol 기록 파일 형식이 아닙니다.");
  return Object.fromEntries(
    Object.entries(records).map(([day, rows]) => [
      day,
      rows.map(({ id, minutes, completedAt }) => ({
        id,
        minutes,
        completedAt,
      })),
    ]),
  );
}

// Adds records whose id is not stored yet. Nothing already stored is changed.
export function mergeRecords(current: Records, incoming: Records) {
  const ids = new Set(
    Object.values(current).flatMap((rows) => rows.map((r) => r.id)),
  );
  const records: Records = { ...current };
  let added = 0,
    skipped = 0,
    minutes = 0;
  for (const [day, rows] of Object.entries(incoming)) {
    const fresh = rows.filter((row) => !ids.has(row.id));
    skipped += rows.length - fresh.length;
    if (fresh.length === 0) continue;
    records[day] = [...(records[day] ?? []), ...fresh].sort(
      (a, b) => a.completedAt - b.completedAt,
    );
    added += fresh.length;
    minutes += total(fresh);
  }
  return { records, added, skipped, minutes };
}

export const total = (rows: FocusRecord[]) =>
  rows.reduce((sum, row) => sum + row.minutes, 0);

export function durationText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${minutes}분`;
  return minutes % 60 === 0 ? `${hours}시간` : `${hours}시간 ${minutes % 60}분`;
}

// Day keys are calendar dates, so date arithmetic runs in UTC.
const utc = (day: string) => Date.parse(day + "T00:00:00Z");
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "UTC",
  month: "long",
  day: "numeric",
  weekday: "short",
});
export const dayLabel = (day: string) => dayFormat.format(utc(day));

export type Cell = {
  day: string;
  count: number;
  minutes: number;
  level: 0 | 1 | 2 | 3 | 4;
  future: boolean;
};
export function level(minutes: number, goalMinutes: number): Cell["level"] {
  if (minutes <= 0) return 0;
  const ratio = minutes / Math.max(1, goalMinutes);
  return ratio < 0.25 ? 1 : ratio < 0.5 ? 2 : ratio < 1 ? 3 : 4;
}
// Monday-first weeks, oldest first, ending with the week that holds today.
export function calendar(
  records: Records,
  today: string,
  goalMinutes: number,
  weeks = WEEKS,
): Cell[] {
  const end = utc(today);
  const monday = (new Date(end).getUTCDay() + 6) % 7;
  const start = end - (monday + 7 * (weeks - 1)) * DAY_MS;
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const day = fromUtc(start + i * DAY_MS);
    const rows = records[day] ?? [];
    const minutes = total(rows);
    return {
      day,
      count: rows.length,
      minutes,
      level: level(minutes, goalMinutes),
      future: day > today,
    };
  });
}
// Consecutive days with a completed focus, ending today, or yesterday while
// today has none yet.
export function streak(records: Records, today: string): number {
  let at = utc(today);
  if (!records[today]?.length) at -= DAY_MS;
  let days = 0;
  while (records[fromUtc(at)]?.length) {
    days++;
    at -= DAY_MS;
  }
  return days;
}
export function sessions(rows: FocusRecord[]) {
  return [...rows]
    .sort((a, b) => a.completedAt - b.completedAt)
    .map((row) => ({
      time: clockText(row.completedAt, false),
      minutes: row.minutes,
    }));
}

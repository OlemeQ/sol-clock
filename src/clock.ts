const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Seoul",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "long",
});
export function clockText(now: number, seconds = true): string {
  const text = timeFormat.format(now);
  return seconds ? text : text.slice(0, 5);
}
export function dateText(now: number): string {
  return dateFormat.format(now);
}
export function dayKey(now: number): string {
  // Seoul is UTC+09 year round; UTC conversion is independent of the device timezone.
  return new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
}
export function boundaryDelay(now: number, seconds = true): number {
  const period = seconds ? 1000 : 60_000;
  return period - (((now % period) + period) % period);
}
export function countdownText(ms: number): string {
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

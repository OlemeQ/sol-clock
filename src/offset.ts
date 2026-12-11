// Display-only: the measured offset is never applied to the shown time.
import { clockText } from "./clock";
export const WARN_MS = 1000;
export const STALE_MS = 30 * 60_000;
export interface OffsetReport {
  latest: {
    offsetMs: number;
    uncertaintyMs: number;
    source: string;
    measuredAt: number;
  } | null;
  lastError: { message: string; at: number } | null;
}
export interface OffsetView {
  text: string;
  title: string;
  warn: boolean;
}
const amount = (ms: number) =>
  Math.abs(ms) < 1000
    ? `${Math.abs(ms)}ms`
    : `${(Math.abs(ms) / 1000).toFixed(1)}초`;
// offsetMs is NTP time minus system time: positive means the Mac is behind.
export function direction(offsetMs: number): string {
  if (offsetMs === 0) return "일치";
  return `${amount(offsetMs)} ${offsetMs > 0 ? "늦음" : "빠름"}`;
}
export function offsetView(
  report: OffsetReport | null,
  now: number,
): OffsetView {
  const latest = report?.latest;
  if (!latest)
    return {
      text: "표준시 오차 측정 불가",
      title: report?.lastError
        ? `sntp 측정 실패: ${report.lastError.message}`
        : "로컬 서버에 연결할 수 없습니다",
      warn: false,
    };
  const age = now - latest.measuredAt;
  const stale = age > STALE_MS;
  return {
    text:
      `표준시 대비 ${direction(latest.offsetMs)} (±${amount(latest.uncertaintyMs)})` +
      (stale ? ` · ${Math.floor(age / 60_000)}분 전 측정` : ""),
    title: `${latest.source} 기준, ${clockText(latest.measuredAt)} 측정. 표시 시각은 보정하지 않습니다.`,
    warn: Math.abs(latest.offsetMs) > WARN_MS,
  };
}
export function parseReport(value: unknown): OffsetReport | null {
  if (!value || typeof value !== "object") return null;
  const { latest, lastError } = value as Partial<OffsetReport>;
  if (latest === undefined || lastError === undefined) return null;
  if (
    latest !== null &&
    !(
      Number.isFinite(latest.offsetMs) &&
      Number.isFinite(latest.uncertaintyMs) &&
      Number.isFinite(latest.measuredAt) &&
      typeof latest.source === "string"
    )
  )
    return null;
  return { latest, lastError };
}

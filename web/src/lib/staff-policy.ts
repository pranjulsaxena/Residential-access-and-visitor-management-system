export type TimeWindow = {
  start: string;
  end: string;
};

export const DEFAULT_STAFF_WINDOW: TimeWindow = {
  start: "06:00",
  end: "22:00",
};

const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Parses an allowedTimeWindow JSON field safely, falling back to DEFAULT_STAFF_WINDOW.
 */
export function normalizeTimeWindow(raw: unknown): TimeWindow {
  if (raw && typeof raw === "object") {
    const candidate = raw as { start?: unknown; end?: unknown };
    if (
      typeof candidate.start === "string" &&
      typeof candidate.end === "string" &&
      HHMM_REGEX.test(candidate.start) &&
      HHMM_REGEX.test(candidate.end)
    ) {
      return { start: candidate.start, end: candidate.end };
    }
  }
  return DEFAULT_STAFF_WINDOW;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Returns true if `now` falls within the configured [start, end] time window.
 * Supports both daytime windows (e.g. 06:00-22:00) and overnight windows (e.g. 22:00-06:00).
 */
export function isWithinAllowedTimeWindow(rawWindow: unknown, now: Date = new Date()): boolean {
  const { start, end } = normalizeTimeWindow(rawWindow);
  const startMin = toMinutes(start);
  const endMin = toMinutes(end);
  const currentMin = now.getHours() * 60 + now.getMinutes();

  if (startMin === endMin) {
    return true; // 24-hour window
  }
  if (startMin < endMin) {
    return currentMin >= startMin && currentMin <= endMin;
  }
  // Overnight shift (e.g. 22:00 -> 06:00)
  return currentMin >= startMin || currentMin <= endMin;
}

export function formatTimeWindow(rawWindow: unknown): string {
  const { start, end } = normalizeTimeWindow(rawWindow);
  return `${start} – ${end}`;
}

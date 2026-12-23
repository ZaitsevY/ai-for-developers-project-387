export const MOSCOW_TIME_ZONE = "Europe/Moscow";

interface ZonedParts {
  date: string;
  hour: number;
  minute: number;
  second: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

function partValue(parts: Intl.DateTimeFormatPart[], type: string): string {
  const part = parts.find((item) => item.type === type);
  if (!part) {
    throw new Error(`Не удалось определить часть даты: ${type}`);
  }
  return part.value;
}

export function getZonedParts(date: Date, timeZone = MOSCOW_TIME_ZONE): ZonedParts {
  const parts = getFormatter(timeZone).formatToParts(date);
  return {
    date: `${partValue(parts, "year")}-${partValue(parts, "month")}-${partValue(parts, "day")}`,
    hour: Number(partValue(parts, "hour")),
    minute: Number(partValue(parts, "minute")),
    second: Number(partValue(parts, "second")),
  };
}

export function toMoscowDate(date: Date, timeZone = MOSCOW_TIME_ZONE): string {
  return getZonedParts(date, timeZone).date;
}

function parseDate(date: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) {
    throw new Error(`Некорректная дата: ${date}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

export function addDays(date: string, days: number): string {
  const { year, month, day } = parseDate(date);
  const value = new Date(Date.UTC(year, month - 1, day));
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function todayInMoscow(now = new Date(), timeZone = MOSCOW_TIME_ZONE): string {
  return toMoscowDate(now, timeZone);
}

function offsetAt(date: Date, timeZone: string): number {
  const parts = getZonedParts(date, timeZone);
  const { year, month, day } = parseDate(parts.date);
  const wallClockAsUtc = Date.UTC(
    year,
    month - 1,
    day,
    parts.hour,
    parts.minute,
    parts.second,
    date.getUTCMilliseconds(),
  );
  return wallClockAsUtc - date.getTime();
}

export function zonedDateTimeToUtc(
  date: string,
  hour: number,
  minute: number,
  timeZone = MOSCOW_TIME_ZONE,
  second = 0,
  millisecond = 0,
): Date {
  const { year, month, day } = parseDate(date);
  const wallClockAsUtc = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);

  const firstOffset = offsetAt(new Date(wallClockAsUtc), timeZone);
  let timestamp = wallClockAsUtc - firstOffset;

  const secondOffset = offsetAt(new Date(timestamp), timeZone);
  if (secondOffset !== firstOffset) {
    timestamp = wallClockAsUtc - secondOffset;
  }

  return new Date(timestamp);
}

export interface BookingWindow {
  from: string;
  to: string;
}

export function bookingWindow(
  now = new Date(),
  windowDays = 14,
  timeZone = MOSCOW_TIME_ZONE,
): BookingWindow {
  const today = todayInMoscow(now, timeZone);
  return {
    from: addDays(today, 1),
    to: addDays(today, windowDays),
  };
}

export function isDateInWindow(
  date: string,
  now = new Date(),
  windowDays = 14,
  timeZone = MOSCOW_TIME_ZONE,
): boolean {
  const { from, to } = bookingWindow(now, windowDays, timeZone);
  return date >= from && date <= to;
}

export function eachDate(from: string, to: string): string[] {
  const dates: string[] = [];
  let current = from;
  while (current <= to) {
    dates.push(current);
    current = addDays(current, 1);
  }
  return dates;
}

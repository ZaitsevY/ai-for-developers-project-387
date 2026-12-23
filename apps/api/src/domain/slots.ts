import { MOSCOW_TIME_ZONE, zonedDateTimeToUtc } from "./time.js";

const WORKDAY_START_MINUTES = 9 * 60;
const WORKDAY_END_MINUTES = 18 * 60;

export interface Slot {
  start: Date;
  end: Date;
}

export function generateDaySlots(
  date: string,
  durationMinutes: number,
  timeZone = MOSCOW_TIME_ZONE,
): Slot[] {
  const slots: Slot[] = [];

  for (
    let minute = WORKDAY_START_MINUTES;
    minute + durationMinutes <= WORKDAY_END_MINUTES;
    minute += durationMinutes
  ) {
    const start = zonedDateTimeToUtc(date, Math.floor(minute / 60), minute % 60, timeZone);
    const end = new Date(start.getTime() + durationMinutes * 60_000);
    slots.push({ start, end });
  }

  return slots;
}

export function rangesOverlap(
  firstStart: Date,
  firstEnd: Date,
  secondStart: Date,
  secondEnd: Date,
): boolean {
  return firstStart.getTime() < secondEnd.getTime() && secondStart.getTime() < firstEnd.getTime();
}

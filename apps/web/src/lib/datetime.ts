import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { ru } from "date-fns/locale";

const MOSCOW_TIME_ZONE = "Europe/Moscow";

function toMoscow(date: Date | string): TZDate {
  return new TZDate(typeof date === "string" ? new Date(date) : date, MOSCOW_TIME_ZONE);
}

export function formatMoscowDateTime(value: string): string {
  return format(toMoscow(value), "d MMMM yyyy, HH:mm", { locale: ru });
}

export function toMoscowDateKey(value: string): string {
  return format(toMoscow(value), "yyyy-MM-dd");
}

export function formatMoscowTime(value: string): string {
  return format(toMoscow(value), "HH:mm", { locale: ru });
}

export function formatMoscowTimeRange(start: string, end: string): string {
  return `${formatMoscowTime(start)}–${formatMoscowTime(end)}`;
}

export function formatDateFull(date: string): string {
  return format(toMoscow(`${date}T12:00:00.000Z`), "d MMMM yyyy", { locale: ru });
}

export interface DateLabel {
  weekday: string;
  day: string;
  month: string;
  full: string;
  isWeekend: boolean;
}

export function getDateLabel(date: string): DateLabel {
  const value = toMoscow(`${date}T12:00:00.000Z`);
  const dayOfWeek = value.getDay();

  return {
    weekday: format(value, "EEEEEE", { locale: ru }),
    day: format(value, "d", { locale: ru }),
    month: format(value, "LLL", { locale: ru }),
    full: format(value, "d MMMM yyyy", { locale: ru }),
    isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
  };
}

export function pluralizeMinutes(minutes: number): string {
  const mod10 = minutes % 10;
  const mod100 = minutes % 100;

  if (mod10 === 1 && mod100 !== 11) {
    return `${minutes} минута`;
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${minutes} минуты`;
  }
  return `${minutes} минут`;
}

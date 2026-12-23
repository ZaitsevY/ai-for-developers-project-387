import { describe, expect, it } from "vitest";
import {
  formatDateFull,
  formatMoscowTime,
  formatMoscowTimeRange,
  getDateLabel,
  pluralizeMinutes,
  toMoscowDateKey,
} from "./datetime";

describe("formatMoscowTime", () => {
  it("переводит UTC в московское время", () => {
    expect(formatMoscowTime("2026-06-01T06:00:00.000Z")).toBe("09:00");
    expect(formatMoscowTime("2026-06-01T15:00:00.000Z")).toBe("18:00");
  });

  it("показывает диапазон времени", () => {
    expect(formatMoscowTimeRange("2026-06-01T06:00:00.000Z", "2026-06-01T06:30:00.000Z")).toBe(
      "09:00–09:30",
    );
  });
});

describe("getDateLabel", () => {
  it("определяет будний день", () => {
    const label = getDateLabel("2026-06-01");
    expect(label.weekday).toBe("пн");
    expect(label.day).toBe("1");
    expect(label.month).toBe("июнь");
    expect(label.isWeekend).toBe(false);
  });

  it("определяет выходной день", () => {
    expect(getDateLabel("2026-06-06").isWeekend).toBe(true);
  });
});

describe("toMoscowDateKey", () => {
  it("определяет московскую дату около полуночи, а не UTC-срез", () => {
    expect(toMoscowDateKey("2026-06-11T21:30:00.000Z")).toBe("2026-06-12");
    expect(toMoscowDateKey("2026-06-11T20:59:59.999Z")).toBe("2026-06-11");
  });
});

describe("formatDateFull", () => {
  it("выводит дату по-русски", () => {
    expect(formatDateFull("2026-06-01")).toContain("1 июня 2026");
  });
});

describe("pluralizeMinutes", () => {
  it("склоняет минуты", () => {
    expect(pluralizeMinutes(1)).toBe("1 минута");
    expect(pluralizeMinutes(2)).toBe("2 минуты");
    expect(pluralizeMinutes(15)).toBe("15 минут");
    expect(pluralizeMinutes(30)).toBe("30 минут");
    expect(pluralizeMinutes(60)).toBe("60 минут");
  });
});

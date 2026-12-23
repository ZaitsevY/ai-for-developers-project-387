import { describe, expect, it } from "vitest";
import { generateDaySlots, rangesOverlap } from "../src/domain/slots.js";
import { addDays, bookingWindow, isDateInWindow, zonedDateTimeToUtc } from "../src/domain/time.js";

describe("generateDaySlots", () => {
  it("делит рабочий день на слоты 15/30/60 минут", () => {
    expect(generateDaySlots("2026-06-11", 15)).toHaveLength(36);
    expect(generateDaySlots("2026-06-11", 30)).toHaveLength(18);
    expect(generateDaySlots("2026-06-11", 60)).toHaveLength(9);
  });

  it("начинает в 09:00 и заканчивает ровно в 18:00 по Москве", () => {
    const slots = generateDaySlots("2026-06-11", 60);

    expect(slots[0]?.start.toISOString()).toBe(
      zonedDateTimeToUtc("2026-06-11", 9, 0).toISOString(),
    );
    expect(slots.at(-1)?.end.toISOString()).toBe(
      zonedDateTimeToUtc("2026-06-11", 18, 0).toISOString(),
    );
  });
});

describe("bookingWindow", () => {
  it("начинается завтра и длится 14 календарных дней", () => {
    const now = new Date("2026-06-10T12:00:00.000Z");
    expect(bookingWindow(now)).toEqual({ from: "2026-06-11", to: "2026-06-24" });
  });

  it("включает границы окна", () => {
    const now = new Date("2026-06-10T12:00:00.000Z");

    expect(isDateInWindow("2026-06-11", now)).toBe(true);
    expect(isDateInWindow("2026-06-24", now)).toBe(true);
    expect(isDateInWindow("2026-06-10", now)).toBe(false);
    expect(isDateInWindow("2026-06-25", now)).toBe(false);
  });

  it("определяет завтра по московскому дню около полуночи", () => {
    const now = new Date("2026-06-10T21:30:00.000Z");
    expect(bookingWindow(now)).toEqual({ from: "2026-06-12", to: "2026-06-25" });
  });

  it("корректно переходит через границу месяца", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("rangesOverlap", () => {
  const at = (hour: number, minute = 0) => new Date(Date.UTC(2026, 5, 11, hour, minute));

  it("разрешает записи встык", () => {
    expect(rangesOverlap(at(10), at(10, 30), at(10, 30), at(11))).toBe(false);
  });

  it("запрещает частичное и полное пересечение", () => {
    expect(rangesOverlap(at(10), at(11), at(10, 30), at(11, 30))).toBe(true);
    expect(rangesOverlap(at(10), at(11), at(10, 15), at(10, 45))).toBe(true);
    expect(rangesOverlap(at(10), at(11), at(10), at(11))).toBe(true);
  });
});

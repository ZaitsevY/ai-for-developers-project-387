import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Booking, MeetingType } from "../src/domain/schemas.js";
import {
  addDays,
  bookingWindow,
  eachDate,
  todayInMoscow,
  zonedDateTimeToUtc,
} from "../src/domain/time.js";
import { createTestApp, getAvailability, type TestContext } from "./helpers.js";

interface ProblemResponse {
  code: string;
  status: number;
  title: string;
  type: string;
}

let context: TestContext;

beforeEach(async () => {
  context = await createTestApp();
});

afterEach(async () => {
  await context.cleanup();
});

async function createBooking(meetingTypeId: string, start: string, topic?: string) {
  const payload: Record<string, string> = { meetingTypeId, start };
  if (topic !== undefined) {
    payload.topic = topic;
  }

  return context.app.inject({
    method: "POST",
    url: "/api/bookings",
    payload,
  });
}

function startAt(date: string, hour: number, minute = 0): string {
  return zonedDateTimeToUtc(date, hour, minute).toISOString();
}

async function getUpcoming(): Promise<Booking[]> {
  const response = await context.app.inject({
    method: "GET",
    url: "/api/owner/bookings/upcoming",
  });
  expect(response.statusCode).toBe(200);
  return response.json<Booking[]>();
}

describe("служебные маршруты", () => {
  it("отдаёт health, организатора и типы звонков", async () => {
    const health = await context.app.inject({ method: "GET", url: "/api/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toMatchObject({ status: "ok" });

    const owner = await context.app.inject({ method: "GET", url: "/api/owner" });
    expect(owner.statusCode).toBe(200);
    expect(owner.json()).toMatchObject({ id: "owner-1", timeZone: "Europe/Moscow" });

    const types = await context.app.inject({ method: "GET", url: "/api/meeting-types" });
    expect(types.statusCode).toBe(200);
    expect(types.json<MeetingType[]>()).toHaveLength(4);
  });

  it("возвращает Problem Details для неизвестного API-маршрута", async () => {
    const response = await context.app.inject({ method: "GET", url: "/api/nope" });

    expect(response.statusCode).toBe(404);
    expect(response.headers["content-type"]).toContain("application/problem+json");
    expect(response.json<ProblemResponse>().code).toBe("NOT_FOUND");
  });
});

describe("создание типа звонка", () => {
  it("создаёт тип с длительностью 15, 30 или 60 минут", async () => {
    const response = await context.app.inject({
      method: "POST",
      url: "/api/meeting-types",
      payload: {
        title: "Разбор кода",
        description: "Смотрим код и обсуждаем улучшения",
        durationMinutes: 60,
      },
    });

    expect(response.statusCode).toBe(201);
    const created = response.json<MeetingType>();
    expect(created).toMatchObject({
      title: "Разбор кода",
      durationMinutes: 60,
    });

    const list = await context.app.inject({ method: "GET", url: "/api/meeting-types" });
    expect(list.json<MeetingType[]>().some((item) => item.id === created.id)).toBe(true);
  });

  it("отклоняет длительность 45 минут", async () => {
    const response = await context.app.inject({
      method: "POST",
      url: "/api/meeting-types",
      payload: { title: "Некорректный тип", description: "", durationMinutes: 45 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json<ProblemResponse>().code).toBe("VALIDATION_ERROR");
  });

  it("отклоняет пустое название", async () => {
    const response = await context.app.inject({
      method: "POST",
      url: "/api/meeting-types",
      payload: { title: "   ", description: "", durationMinutes: 30 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json<ProblemResponse>().code).toBe("VALIDATION_ERROR");
  });

  it("возвращает 404 для неизвестного типа звонка", async () => {
    const response = await context.app.inject({
      method: "GET",
      url: "/api/meeting-types/unknown/availability",
    });

    expect(response.statusCode).toBe(404);
    expect(response.json<ProblemResponse>().code).toBe("MEETING_TYPE_NOT_FOUND");
  });
});

describe("создание записи", () => {
  it("создаёт запись и возвращает её по id", async () => {
    const slot = await getAvailability(context.app, "mt-intro-30");
    const start = startAt(slot.days[0]!.date, 10, 0);

    const response = await createBooking("mt-intro-30", start);
    expect(response.statusCode).toBe(201);

    const booking = response.json<Booking>();
    expect(booking).toMatchObject({
      meetingTypeId: "mt-intro-30",
      meetingTypeTitle: "Знакомство",
      durationMinutes: 30,
      start,
    });
    expect(booking.end).toBe(new Date(Date.parse(start) + 30 * 60_000).toISOString());

    const byId = await context.app.inject({
      method: "GET",
      url: `/api/bookings/${booking.id}`,
    });
    expect(byId.statusCode).toBe(200);
    expect(byId.json<Booking>().id).toBe(booking.id);

    const upcoming = await context.app.inject({
      method: "GET",
      url: "/api/owner/bookings/upcoming",
    });
    expect(upcoming.statusCode).toBe(200);
    expect(upcoming.json<Booking[]>().some((item) => item.id === booking.id)).toBe(true);
  });

  it("не показывает занятый слот в доступности", async () => {
    const slot = await getAvailability(context.app, "mt-intro-30");
    const start = startAt(slot.days[0]!.date, 10, 0);

    const response = await createBooking("mt-intro-30", start);
    expect(response.statusCode).toBe(201);

    const updated = await getAvailability(context.app, "mt-intro-30");
    const day = updated.days.find((item) => item.date === slot.days[0]!.date);
    expect(day?.slots.some((item) => item.start === start)).toBe(false);
  });

  it("скрывает в доступности слоты, частично пересекающиеся с записью другого типа", async () => {
    const slot = await getAvailability(context.app, "mt-consult-60");
    const date = slot.days[0]!.date;

    expect((await createBooking("mt-consult-60", startAt(date, 10, 0))).statusCode).toBe(201);

    const updated = await getAvailability(context.app, "mt-intro-30");
    const day = updated.days.find((item) => item.date === date);
    const starts = day?.slots.map((item) => item.start) ?? [];

    expect(starts).not.toContain(startAt(date, 10, 0));
    expect(starts).not.toContain(startAt(date, 10, 30));
    expect(starts).toContain(startAt(date, 9, 0));
    expect(starts).toContain(startAt(date, 11, 0));
  });

  it("возвращает окно на 14 дней и сохраняет день без свободных слотов", async () => {
    const window = bookingWindow();
    const availability = await getAvailability(context.app, "mt-consult-60");

    expect(availability).toMatchObject({
      timeZone: "Europe/Moscow",
      from: window.from,
      to: window.to,
    });
    expect(availability.days.map((day) => day.date)).toEqual(eachDate(window.from, window.to));
    expect(availability.days).toHaveLength(14);

    const lastDate = availability.days.at(-1)!.date;
    for (let hour = 9; hour < 18; hour += 1) {
      expect((await createBooking("mt-consult-60", startAt(lastDate, hour))).statusCode).toBe(201);
    }

    const updated = await getAvailability(context.app, "mt-consult-60");
    expect(updated.days.find((day) => day.date === lastDate)?.slots).toEqual([]);
  });

  it("не позволяет записаться дважды на один слот", async () => {
    const slot = await getAvailability(context.app, "mt-intro-30");
    const start = startAt(slot.days[0]!.date, 10, 0);

    expect((await createBooking("mt-intro-30", start)).statusCode).toBe(201);

    const second = await createBooking("mt-intro-30", start);
    expect(second.statusCode).toBe(409);
    expect(second.json<ProblemResponse>().code).toBe("SLOT_TAKEN");
  });

  it("запрещает частичное пересечение между разными типами", async () => {
    const slot = await getAvailability(context.app, "mt-consult-60");
    const date = slot.days[0]!.date;

    expect((await createBooking("mt-consult-60", startAt(date, 10, 0))).statusCode).toBe(201);

    const overlapping = await createBooking("mt-intro-30", startAt(date, 10, 30));
    expect(overlapping.statusCode).toBe(409);
    expect(overlapping.json<ProblemResponse>().code).toBe("SLOT_TAKEN");
  });

  it("разрешает записи встык", async () => {
    const slot = await getAvailability(context.app, "mt-intro-30");
    const date = slot.days[0]!.date;

    expect((await createBooking("mt-intro-30", startAt(date, 10, 0))).statusCode).toBe(201);
    expect((await createBooking("mt-project-30", startAt(date, 10, 30))).statusCode).toBe(201);
  });

  it("запрещает полное пересечение разных типов", async () => {
    const slot = await getAvailability(context.app, "mt-consult-60");
    const date = slot.days[0]!.date;

    expect((await createBooking("mt-consult-60", startAt(date, 10, 0))).statusCode).toBe(201);

    const conflict = await createBooking("mt-project-30", startAt(date, 10, 0));
    expect(conflict.statusCode).toBe(409);
  });

  it("отклоняет даты вне 14-дневного окна", async () => {
    const window = bookingWindow();
    const today = todayInMoscow();

    const past = await createBooking("mt-intro-30", startAt(addDays(today, -1), 10, 0));
    expect(past.statusCode).toBe(400);
    expect(past.json<ProblemResponse>().code).toBe("OUTSIDE_WINDOW");

    const currentDay = await createBooking("mt-intro-30", startAt(today, 10, 0));
    expect(currentDay.statusCode).toBe(400);
    expect(currentDay.json<ProblemResponse>().code).toBe("OUTSIDE_WINDOW");

    const tooFar = await createBooking("mt-intro-30", startAt(addDays(window.to, 1), 10, 0));
    expect(tooFar.statusCode).toBe(400);
    expect(tooFar.json<ProblemResponse>().code).toBe("OUTSIDE_WINDOW");
  });

  it("принимает граничные даты окна from и to", async () => {
    const window = bookingWindow();

    const first = await createBooking("mt-intro-30", startAt(window.from, 10, 0));
    expect(first.statusCode).toBe(201);

    const last = await createBooking("mt-intro-30", startAt(window.to, 10, 0));
    expect(last.statusCode).toBe(201);
  });

  it("отклоняет начало без явного UTC-смещения и невозможные даты", async () => {
    for (const start of [
      "2026-06-11T17:00:00",
      "2026-06-11",
      "2026-06-11T17:00:00+03:00",
      "2026-02-30T10:00:00.000Z",
    ]) {
      const response = await context.app.inject({
        method: "POST",
        url: "/api/bookings",
        payload: { meetingTypeId: "mt-intro-30", start },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json<ProblemResponse>().code).toBe("VALIDATION_ERROR");
    }

    expect(await getUpcoming()).toHaveLength(0);
  });

  it("отклоняет время вне рабочих часов", async () => {
    const date = bookingWindow().from;

    const beforeWork = await createBooking("mt-intro-30", startAt(date, 8, 0));
    expect(beforeWork.statusCode).toBe(400);
    expect(beforeWork.json<ProblemResponse>().code).toBe("OUTSIDE_WORKING_HOURS");

    const afterWork = await createBooking("mt-quick-15", startAt(date, 17, 50));
    expect(afterWork.statusCode).toBe(400);
    expect(afterWork.json<ProblemResponse>().code).toBe("OUTSIDE_WORKING_HOURS");

    const withSeconds = new Date(zonedDateTimeToUtc(date, 17, 45).getTime() + 30_000).toISOString();
    const afterWorkWithSeconds = await createBooking("mt-quick-15", withSeconds);
    expect(afterWorkWithSeconds.statusCode).toBe(400);
    expect(afterWorkWithSeconds.json<ProblemResponse>().code).toBe("OUTSIDE_WORKING_HOURS");
  });

  it("не создаёт запись ни при одной ошибке валидации", async () => {
    const date = bookingWindow().from;
    expect((await createBooking("mt-intro-30", startAt(date, 10, 0))).statusCode).toBe(201);

    const rejected = [
      {
        start: startAt(todayInMoscow(), 10, 0),
        code: "OUTSIDE_WINDOW",
      },
      {
        start: startAt(date, 8, 0),
        code: "OUTSIDE_WORKING_HOURS",
      },
      {
        start: startAt(date, 9, 7),
        code: "INVALID_SLOT_ALIGNMENT",
      },
      {
        start: startAt(date, 10, 0),
        code: "SLOT_TAKEN",
      },
    ];

    for (const item of rejected) {
      const response = await createBooking("mt-intro-30", item.start);
      expect(response.statusCode).toBe(item.code === "SLOT_TAKEN" ? 409 : 400);
      expect(response.json<ProblemResponse>().code).toBe(item.code);
      expect(await getUpcoming()).toHaveLength(1);
    }
  });

  it("сохраняет снимки названия, длительности и конца после изменения типа звонка", async () => {
    const date = bookingWindow().from;
    const response = await createBooking("mt-intro-30", startAt(date, 10, 0));
    expect(response.statusCode).toBe(201);
    const created = response.json<Booking>();

    const meetingType = context.db.data.meetingTypes.find((item) => item.id === "mt-intro-30");
    if (!meetingType) {
      throw new Error("Seed-тип звонка не найден");
    }
    meetingType.title = "Изменённое название";
    meetingType.durationMinutes = 60;

    const byId = await context.app.inject({
      method: "GET",
      url: `/api/bookings/${created.id}`,
    });
    expect(byId.json<Booking>()).toMatchObject({
      meetingTypeTitle: "Знакомство",
      durationMinutes: 30,
      start: created.start,
      end: created.end,
    });

    const upcoming = await getUpcoming();
    expect(upcoming.find((item) => item.id === created.id)).toMatchObject({
      meetingTypeTitle: "Знакомство",
      durationMinutes: 30,
      end: created.end,
    });
  });

  it("сортирует предстоящие по началу и включает запись с end == now", async () => {
    const date = bookingWindow().from;
    const late = await createBooking("mt-intro-30", startAt(date, 11, 0));
    const early = await createBooking("mt-intro-30", startAt(date, 9, 0));
    expect(late.statusCode).toBe(201);
    expect(early.statusCode).toBe(201);

    const upcoming = await getUpcoming();
    expect(upcoming.map((item) => item.start)).toEqual([startAt(date, 9, 0), startAt(date, 11, 0)]);

    const earlyBooking = early.json<Booking>();
    const atEnd = context.service.getUpcomingBookings(new Date(earlyBooking.end));
    expect(atEnd.map((item) => item.id)).toContain(earlyBooking.id);

    const afterEnd = context.service.getUpcomingBookings(
      new Date(Date.parse(earlyBooking.end) + 1),
    );
    expect(afterEnd.map((item) => item.id)).not.toContain(earlyBooking.id);
  });

  it("разрешает слот, который заканчивается ровно в 18:00", async () => {
    const date = bookingWindow().from;
    const response = await createBooking("mt-quick-15", startAt(date, 17, 45));
    expect(response.statusCode).toBe(201);
  });

  it("требует выравнивание начала по сетке слотов", async () => {
    const date = bookingWindow().from;

    const misaligned = await createBooking("mt-quick-15", startAt(date, 9, 7));
    expect(misaligned.statusCode).toBe(400);
    expect(misaligned.json<ProblemResponse>().code).toBe("INVALID_SLOT_ALIGNMENT");

    const sixtyMinuteSlot = await createBooking("mt-consult-60", startAt(date, 9, 30));
    expect(sixtyMinuteSlot.statusCode).toBe(400);
    expect(sixtyMinuteSlot.json<ProblemResponse>().code).toBe("INVALID_SLOT_ALIGNMENT");
  });

  it("возвращает 404 для неизвестной записи", async () => {
    const response = await context.app.inject({
      method: "GET",
      url: "/api/bookings/unknown",
    });

    expect(response.statusCode).toBe(404);
    expect(response.json<ProblemResponse>().code).toBe("BOOKING_NOT_FOUND");
  });

  it("не создаёт две записи на один слот при параллельных запросах", async () => {
    await context.app.listen({ host: "127.0.0.1", port: 0 });
    const address = context.app.server.address();
    if (!address || typeof address === "string") {
      throw new Error("Не удалось получить адрес тестового сервера");
    }
    const url = `http://127.0.0.1:${address.port}/api/bookings`;
    const start = startAt(bookingWindow().from, 11, 0);

    const [first, second] = await Promise.all([
      fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ meetingTypeId: "mt-intro-30", start }),
      }),
      fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ meetingTypeId: "mt-project-30", start }),
      }),
    ]);

    expect([first.status, second.status].sort()).toEqual([201, 409]);
    const conflict = first.status === 409 ? first : second;
    const problem = (await conflict.json()) as ProblemResponse;
    expect(problem.code).toBe("SLOT_TAKEN");
  });
});

describe("настраиваемый часовой пояс", () => {
  it("согласованно применяет timeZone в окне, сетке и ответе availability", async () => {
    const utcContext = await createTestApp({ timeZone: "UTC" });
    try {
      const availability = utcContext.service.getAvailability(
        "mt-intro-30",
        new Date("2026-06-10T21:30:00.000Z"),
      );

      expect(availability.timeZone).toBe("UTC");
      expect(availability.from).toBe("2026-06-11");
      expect(availability.to).toBe("2026-06-24");
      expect(availability.days[0]?.slots[0]?.start).toBe("2026-06-11T09:00:00.000Z");
    } finally {
      await utcContext.cleanup();
    }
  });
});

describe("тема звонка", () => {
  it("сохраняет тему после обрезки и возвращает её в записи и списке предстоящих", async () => {
    const slot = await getAvailability(context.app, "mt-intro-30");
    const start = startAt(slot.days[0]!.date, 10, 0);

    const response = await createBooking("mt-intro-30", start, "  Обсудить проект  ");
    expect(response.statusCode).toBe(201);
    const created = response.json<Booking>();
    expect(created.topic).toBe("Обсудить проект");

    const byId = await context.app.inject({
      method: "GET",
      url: `/api/bookings/${created.id}`,
    });
    expect(byId.statusCode).toBe(200);
    expect(byId.json<Booking>().topic).toBe("Обсудить проект");

    const upcoming = await context.app.inject({
      method: "GET",
      url: "/api/owner/bookings/upcoming",
    });
    expect(upcoming.statusCode).toBe(200);
    expect(upcoming.json<Booking[]>().find((item) => item.id === created.id)?.topic).toBe(
      "Обсудить проект",
    );
  });

  it("создаёт запись без темы с пустой темой", async () => {
    const slot = await getAvailability(context.app, "mt-intro-30");
    const start = startAt(slot.days[0]!.date, 10, 0);

    const response = await createBooking("mt-intro-30", start);
    expect(response.statusCode).toBe(201);
    expect(response.json<Booking>().topic).toBe("");
  });

  it("считает тему из одних пробелов неуказанной", async () => {
    const slot = await getAvailability(context.app, "mt-intro-30");
    const start = startAt(slot.days[0]!.date, 10, 0);

    const response = await createBooking("mt-intro-30", start, "   ");
    expect(response.statusCode).toBe(201);
    expect(response.json<Booking>().topic).toBe("");
  });

  it("принимает тему ровно из 200 символов после обрезки", async () => {
    const slot = await getAvailability(context.app, "mt-intro-30");
    const start = startAt(slot.days[0]!.date, 10, 0);
    const topic = "а".repeat(200);

    const response = await createBooking("mt-intro-30", start, ` ${topic} `);
    expect(response.statusCode).toBe(201);
    expect(response.json<Booking>().topic).toBe(topic);
  });

  it("отклоняет тему длиннее 200 символов после обрезки и не создаёт запись", async () => {
    const slot = await getAvailability(context.app, "mt-intro-30");
    const start = startAt(slot.days[0]!.date, 10, 0);

    const response = await createBooking("mt-intro-30", start, ` ${"а".repeat(201)} `);
    expect(response.statusCode).toBe(400);
    expect(response.headers["content-type"]).toContain("application/problem+json");
    expect(response.json<ProblemResponse>().code).toBe("VALIDATION_ERROR");

    const upcoming = await context.app.inject({
      method: "GET",
      url: "/api/owner/bookings/upcoming",
    });
    expect(upcoming.json<Booking[]>()).toHaveLength(0);
  });

  it("принимает тему из 101 эмодзи и отклоняет из 201 эмодзи", async () => {
    const slot = await getAvailability(context.app, "mt-intro-30");
    const start = startAt(slot.days[0]!.date, 10, 0);
    const acceptedTopic = "😀".repeat(101);

    const accepted = await createBooking("mt-intro-30", start, acceptedTopic);
    expect(accepted.statusCode).toBe(201);
    expect(accepted.json<Booking>().topic).toBe(acceptedTopic);

    const rejected = await createBooking("mt-intro-30", start, "😀".repeat(201));
    expect(rejected.statusCode).toBe(400);
    expect(rejected.headers["content-type"]).toContain("application/problem+json");
    expect(rejected.json<ProblemResponse>().code).toBe("VALIDATION_ERROR");

    const byId = await context.app.inject({
      method: "GET",
      url: `/api/bookings/${accepted.json<Booking>().id}`,
    });
    expect(byId.json<Booking>().topic).toBe(acceptedTopic);

    const upcoming = await context.app.inject({
      method: "GET",
      url: "/api/owner/bookings/upcoming",
    });
    expect(upcoming.json<Booking[]>()).toHaveLength(1);
  });

  it("отклоняет тему с переводом строки, включая края, и не создаёт запись", async () => {
    const slot = await getAvailability(context.app, "mt-intro-30");
    const start = startAt(slot.days[0]!.date, 10, 0);

    for (const topic of [
      "Обсудить\nпроект",
      "Обсудить\rпроект",
      "\nОбсудить",
      "Обсудить\n",
      "\r\n",
    ]) {
      const response = await createBooking("mt-intro-30", start, topic);
      expect(response.statusCode).toBe(400);
      expect(response.headers["content-type"]).toContain("application/problem+json");
      expect(response.json<ProblemResponse>().code).toBe("VALIDATION_ERROR");
    }

    const upcoming = await context.app.inject({
      method: "GET",
      url: "/api/owner/bookings/upcoming",
    });
    expect(upcoming.json<Booking[]>()).toHaveLength(0);
  });
});

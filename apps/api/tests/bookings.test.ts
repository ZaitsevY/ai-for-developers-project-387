import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Booking, MeetingType } from "../src/domain/schemas.js";
import { addDays, bookingWindow, todayInMoscow, zonedDateTimeToUtc } from "../src/domain/time.js";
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

    const today = await createBooking("mt-intro-30", startAt(todayInMoscow(), 10, 0));
    expect(today.statusCode).toBe(400);
    expect(today.json<ProblemResponse>().code).toBe("OUTSIDE_WINDOW");

    const tooFar = await createBooking("mt-intro-30", startAt(addDays(window.to, 1), 10, 0));
    expect(tooFar.statusCode).toBe(400);
    expect(tooFar.json<ProblemResponse>().code).toBe("OUTSIDE_WINDOW");
  });

  it("отклоняет время вне рабочих часов", async () => {
    const date = bookingWindow().from;

    const beforeWork = await createBooking("mt-intro-30", startAt(date, 8, 0));
    expect(beforeWork.statusCode).toBe(400);
    expect(beforeWork.json<ProblemResponse>().code).toBe("OUTSIDE_WORKING_HOURS");

    const afterWork = await createBooking("mt-quick-15", startAt(date, 17, 50));
    expect(afterWork.statusCode).toBe(400);
    expect(afterWork.json<ProblemResponse>().code).toBe("OUTSIDE_WORKING_HOURS");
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

import type { Availability, CreateBookingInput } from "@booking/api-client";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BookingPage } from "./booking-page";
import { availability, makeBooking, meetingType } from "../test/fixtures";
import { jsonResponse, renderRoute, stubFetch } from "../test/harness";

const ROUTE = "/book/:meetingTypeId";
const PATH = "/book/mt-intro-30";

function mockBookingApi(onCreate: (body: CreateBookingInput) => Response) {
  return stubFetch(async (request) => {
    const url = new URL(request.url);
    if (url.pathname === "/api/meeting-types/mt-intro-30") {
      return jsonResponse(meetingType);
    }
    if (url.pathname === "/api/meeting-types/mt-intro-30/availability") {
      return jsonResponse(availability);
    }
    if (url.pathname === "/api/bookings" && request.method === "POST") {
      return onCreate((await request.json()) as CreateBookingInput);
    }
    throw new Error(`Неожиданный запрос: ${request.method} ${url.pathname}`);
  });
}

function renderBookingPage() {
  renderRoute(PATH, ROUTE, <BookingPage />);
}

describe("страница бронирования: тема звонка", () => {
  it("показывает необязательное поле с подсказкой и примером", async () => {
    mockBookingApi(() => jsonResponse(makeBooking(), 201));
    renderBookingPage();

    const input = await screen.findByLabelText("Тема звонка");
    expect(input).toHaveAttribute("placeholder", "Например, обсудить проект");
    const hint = screen.getByText("Необязательно");
    expect(hint.id).toBeTruthy();
    expect(input).toHaveAttribute("aria-describedby", hint.id);
  });

  it("подтверждает запись с пустой темой и не отправляет topic", async () => {
    const bodies: CreateBookingInput[] = [];
    mockBookingApi((body) => {
      bodies.push(body);
      return jsonResponse(makeBooking(), 201);
    });
    renderBookingPage();

    fireEvent.click(await screen.findByRole("button", { name: /^10:00/ }));
    fireEvent.click(screen.getByRole("button", { name: "Подтвердить запись" }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({
      meetingTypeId: "mt-intro-30",
      start: "2026-12-21T07:00:00.000Z",
    });
  });

  it("отправляет тему после обрезки пробелов по краям", async () => {
    const bodies: CreateBookingInput[] = [];
    mockBookingApi((body) => {
      bodies.push(body);
      return jsonResponse(makeBooking({ topic: "Обсудить проект" }), 201);
    });
    renderBookingPage();

    const input = await screen.findByLabelText("Тема звонка");
    fireEvent.change(input, { target: { value: "  Обсудить проект  " } });
    fireEvent.click(await screen.findByRole("button", { name: /^10:00/ }));
    fireEvent.click(screen.getByRole("button", { name: "Подтвердить запись" }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({
      meetingTypeId: "mt-intro-30",
      start: "2026-12-21T07:00:00.000Z",
      topic: "Обсудить проект",
    });
  });

  it("показывает ошибку для темы длиннее 200 символов и не отправляет запрос", async () => {
    const fetchMock = mockBookingApi(() => jsonResponse(makeBooking(), 201));
    renderBookingPage();

    const input = await screen.findByLabelText("Тема звонка");
    fireEvent.change(input, { target: { value: "а".repeat(201) } });

    expect(screen.getByText("Не больше 200 символов")).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: /^10:00/ }));
    const confirm = screen.getByRole("button", { name: "Подтвердить запись" });
    expect(confirm).toBeDisabled();

    fireEvent.click(confirm);
    await Promise.resolve();
    const bookingRequests = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes("/api/bookings"),
    );
    expect(bookingRequests).toHaveLength(0);
  });

  it("считает лимит темы в пользовательских символах и связывает подсказку с ошибкой", async () => {
    const fetchMock = mockBookingApi(() => jsonResponse(makeBooking(), 201));
    renderBookingPage();

    const input = await screen.findByLabelText("Тема звонка");
    const hint = screen.getByText("Необязательно");

    fireEvent.change(input, { target: { value: "😀".repeat(101) } });
    expect(screen.queryByText("Не больше 200 символов")).not.toBeInTheDocument();
    expect(input).toHaveAttribute("aria-describedby", hint.id);

    fireEvent.click(await screen.findByRole("button", { name: /^10:00/ }));
    const confirm = screen.getByRole("button", { name: "Подтвердить запись" });
    expect(confirm).toBeEnabled();

    fireEvent.change(input, { target: { value: "😀".repeat(201) } });
    const error = screen.getByText("Не больше 200 символов");
    expect(error.id).toBeTruthy();
    expect(input).toHaveAttribute("aria-describedby", `${hint.id} ${error.id}`);
    expect(confirm).toBeDisabled();

    fireEvent.click(confirm);
    await Promise.resolve();
    const bookingRequests = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes("/api/bookings"),
    );
    expect(bookingRequests).toHaveLength(0);
  });

  it("сохраняет тему при смене слота и дня", async () => {
    mockBookingApi(() => jsonResponse(makeBooking(), 201));
    renderBookingPage();

    const input = await screen.findByLabelText("Тема звонка");
    fireEvent.change(input, { target: { value: "Обсудить проект" } });

    fireEvent.click(await screen.findByRole("button", { name: /^10:00/ }));
    fireEvent.click(screen.getByRole("button", { name: /^10:30/ }));
    expect(input).toHaveValue("Обсудить проект");

    fireEvent.click(screen.getByRole("button", { name: /22 декабря 2026/ }));
    expect(input).toHaveValue("Обсудить проект");
  });

  it("сохраняет тему после ошибки занятого слота", async () => {
    const withoutFirstSlot: Availability = {
      ...availability,
      days: availability.days.map((day, index) =>
        index === 0 ? { ...day, slots: day.slots.slice(1) } : day,
      ),
    };
    let availabilityCalls = 0;

    stubFetch((request) => {
      const url = new URL(request.url);
      if (url.pathname === "/api/meeting-types/mt-intro-30") {
        return jsonResponse(meetingType);
      }
      if (url.pathname === "/api/meeting-types/mt-intro-30/availability") {
        availabilityCalls += 1;
        return jsonResponse(availabilityCalls === 1 ? availability : withoutFirstSlot);
      }
      if (url.pathname === "/api/bookings" && request.method === "POST") {
        return jsonResponse(
          {
            type: "https://call-booking.local/problems/slot-taken",
            title: "Слот уже занят",
            status: 409,
            code: "SLOT_TAKEN",
          },
          409,
        );
      }
      throw new Error(`Неожиданный запрос: ${request.method} ${url.pathname}`);
    });

    renderBookingPage();

    const input = await screen.findByLabelText("Тема звонка");
    fireEvent.change(input, { target: { value: "Обсудить проект" } });
    fireEvent.click(await screen.findByRole("button", { name: /^10:00/ }));
    fireEvent.click(screen.getByRole("button", { name: "Подтвердить запись" }));

    await waitFor(() => expect(availabilityCalls).toBe(2));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /^10:00/ })).not.toBeInTheDocument(),
    );
    expect(input).toHaveValue("Обсудить проект");
  });
});

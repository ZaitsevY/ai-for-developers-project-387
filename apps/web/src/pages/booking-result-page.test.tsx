import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BookingResultPage } from "./booking-result-page";
import { makeBooking } from "../test/fixtures";
import { jsonResponse, renderRoute, stubFetch } from "../test/harness";

function mockBookingRequest(booking: ReturnType<typeof makeBooking>) {
  stubFetch((request) => {
    const url = new URL(request.url);
    if (url.pathname === "/api/bookings/bk-1") {
      return jsonResponse(booking);
    }
    throw new Error(`Неожиданный запрос: ${request.method} ${url.pathname}`);
  });
}

function renderResultPage() {
  renderRoute("/booking/bk-1", "/booking/:bookingId", <BookingResultPage />);
}

describe("страница результата записи: тема звонка", () => {
  it("показывает строку «Тема звонка» при непустой теме", async () => {
    mockBookingRequest(makeBooking({ topic: "Обсудить проект" }));
    renderResultPage();

    expect(await screen.findByText("Тема звонка")).toBeInTheDocument();
    expect(screen.getByText("Обсудить проект")).toBeInTheDocument();
  });

  it("не показывает строку «Тема звонка» при пустой теме", async () => {
    mockBookingRequest(makeBooking({ topic: "" }));
    renderResultPage();

    expect(await screen.findByText("Вы записаны!")).toBeInTheDocument();
    expect(screen.queryByText("Тема звонка")).not.toBeInTheDocument();
  });

  it("показывает дату записи по московскому дню около полуночи", async () => {
    mockBookingRequest(
      makeBooking({
        topic: "",
        start: "2026-06-11T21:30:00.000Z",
        end: "2026-06-11T22:00:00.000Z",
      }),
    );
    renderResultPage();

    expect(await screen.findByText(/12 июня 2026/)).toBeInTheDocument();
    expect(screen.getByText("00:30–01:00")).toBeInTheDocument();
    expect(screen.queryByText(/11 июня 2026/)).not.toBeInTheDocument();
  });
});

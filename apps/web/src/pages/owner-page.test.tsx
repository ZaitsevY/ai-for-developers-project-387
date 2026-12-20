import type { Booking } from "@booking/api-client";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OwnerPage } from "./owner-page";
import { makeBooking, meetingType, owner } from "../test/fixtures";
import { jsonResponse, renderRoute, stubFetch } from "../test/harness";

function mockOwnerApi(bookings: Booking[]) {
  stubFetch((request) => {
    const url = new URL(request.url);
    if (url.pathname === "/api/owner") {
      return jsonResponse(owner);
    }
    if (url.pathname === "/api/meeting-types") {
      return jsonResponse([meetingType]);
    }
    if (url.pathname === "/api/owner/bookings/upcoming") {
      return jsonResponse(bookings);
    }
    throw new Error(`Неожиданный запрос: ${request.method} ${url.pathname}`);
  });
}

function renderOwnerPage() {
  renderRoute("/owner", "/owner", <OwnerPage />);
}

describe("кабинет организатора: тема звонка", () => {
  it("показывает строку «Тема: …» под названием типа звонка", async () => {
    mockOwnerApi([makeBooking({ topic: "Обсудить проект" })]);
    renderOwnerPage();

    expect(await screen.findByText("Тема: Обсудить проект")).toBeInTheDocument();
  });

  it("не показывает строку темы у записи без темы", async () => {
    mockOwnerApi([makeBooking({ topic: "" })]);
    renderOwnerPage();

    expect(await screen.findByText("Знакомство")).toBeInTheDocument();
    expect(screen.queryByText(/^Тема:/)).not.toBeInTheDocument();
  });
});

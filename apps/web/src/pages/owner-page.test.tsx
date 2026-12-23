import type { Booking } from "@booking/api-client";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { OwnerPage } from "./owner-page";
import { makeBooking, meetingType, owner } from "../test/fixtures";
import { jsonResponse, renderRoute, stubFetch } from "../test/harness";

function mockOwnerApi(bookings: Booking[], meetingTypeData = meetingType) {
  stubFetch((request) => {
    const url = new URL(request.url);
    if (url.pathname === "/api/owner") {
      return jsonResponse(owner);
    }
    if (url.pathname === "/api/meeting-types") {
      return jsonResponse([meetingTypeData]);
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

  it("выводит дату типа звонка по московскому дню около полуночи", async () => {
    const user = userEvent.setup();
    mockOwnerApi([], { ...meetingType, createdAt: "2026-06-11T21:30:00.000Z" });
    renderOwnerPage();

    await user.click(screen.getByRole("tab", { name: /Типы звонков/ }));

    const matches = await screen.findAllByText(/12 июня 2026/);
    expect(matches.length).toBeGreaterThan(0);
    expect(screen.queryByText(/11 июня 2026/)).not.toBeInTheDocument();
  });
});

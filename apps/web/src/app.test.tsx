import type { MeetingType } from "@booking/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { AppRoutes } from "./app";
import { availability, meetingType, owner } from "./test/fixtures";
import { jsonResponse, stubFetch } from "./test/harness";

const demoType: MeetingType = {
  id: "mt-demo-30",
  title: "Демо",
  description: "Показ готового решения",
  durationMinutes: 30,
  createdAt: "2026-01-01T09:30:00.000Z",
};

const meetingTypes = [meetingType, demoType];

function stubApi() {
  const routes = new Map<string, unknown>([
    ["/api/owner", owner],
    ["/api/meeting-types", meetingTypes],
    [`/api/meeting-types/${meetingType.id}`, meetingType],
    [`/api/meeting-types/${meetingType.id}/availability`, availability],
  ]);

  stubFetch((request) => {
    const url = new URL(request.url);
    if (routes.has(url.pathname)) {
      return jsonResponse(routes.get(url.pathname));
    }

    return jsonResponse(
      {
        type: "about:blank",
        title: "Not Found",
        status: 404,
        code: "NOT_FOUND",
      },
      404,
    );
  });
}

function LocationProbe() {
  return <span data-testid="location">{useLocation().pathname}</span>;
}

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  stubApi();
});

describe("Главная и переход к записи", () => {
  it("Главная показывает типы звонков со ссылками на запись", async () => {
    renderApp();

    expect(
      await screen.findByRole(
        "heading",
        {
          level: 1,
          name: "Выберите тип звонка и удобное время",
        },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();

    expect(await screen.findByText(meetingType.title, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText(demoType.title)).toBeInTheDocument();

    const links = screen.getAllByRole("link", { name: "Выбрать время" });
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      `/book/${meetingType.id}`,
      `/book/${demoType.id}`,
    ]);
  });

  it("Переход по «Выбрать время» открывает запись выбранного типа", async () => {
    const user = userEvent.setup();
    renderApp();

    const introLink = (
      await screen.findAllByRole("link", { name: "Выбрать время" }, { timeout: 5000 })
    ).find((link) => link.getAttribute("href") === `/book/${meetingType.id}`);
    if (!introLink) {
      throw new Error(`На главной нет ссылки на запись к типу звонка «${meetingType.title}»`);
    }

    await user.click(introLink);

    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent(`/book/${meetingType.id}`);
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: meetingType.title }, { timeout: 5000 }),
    ).toBeInTheDocument();
    const slotGrid = await screen.findByRole("group", { name: "Свободные слоты" });
    expect(within(slotGrid).getByRole("button", { name: /10:00/ })).toHaveTextContent("до 10:30");
  });
});

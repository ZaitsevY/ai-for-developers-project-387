import type { Availability, Booking, MeetingType, Owner } from "@booking/api-client";

export const owner: Owner = {
  id: "owner-1",
  name: "Анна Орлова",
  timeZone: "Europe/Moscow",
};

export const meetingType: MeetingType = {
  id: "mt-intro-30",
  title: "Знакомство",
  description: "Короткий созвон, чтобы познакомиться.",
  durationMinutes: 30,
  createdAt: "2026-01-01T09:00:00.000Z",
};

export const availability: Availability = {
  meetingTypeId: "mt-intro-30",
  timeZone: "Europe/Moscow",
  from: "2026-12-21",
  to: "2027-01-03",
  days: [
    {
      date: "2026-12-21",
      slots: [
        { start: "2026-12-21T07:00:00.000Z", end: "2026-12-21T07:30:00.000Z" },
        { start: "2026-12-21T07:30:00.000Z", end: "2026-12-21T08:00:00.000Z" },
      ],
    },
    {
      date: "2026-12-22",
      slots: [{ start: "2026-12-22T07:00:00.000Z", end: "2026-12-22T07:30:00.000Z" }],
    },
  ],
};

export function makeBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: "bk-1",
    meetingTypeId: "mt-intro-30",
    meetingTypeTitle: "Знакомство",
    topic: "",
    durationMinutes: 30,
    start: "2026-12-21T07:00:00.000Z",
    end: "2026-12-21T07:30:00.000Z",
    createdAt: "2026-12-20T09:00:00.000Z",
    ...overrides,
  };
}

import { randomUUID } from "node:crypto";
import type { Database } from "../db/database.js";
import { ApiProblem } from "../domain/errors.js";
import { generateDaySlots, rangesOverlap } from "../domain/slots.js";
import {
  bookingWindow,
  eachDate,
  getZonedParts,
  isDateInWindow,
  toMoscowDate,
  zonedDateTimeToUtc,
} from "../domain/time.js";
import type {
  Booking,
  CreateBookingInput,
  DurationMinutes,
  MeetingType,
  MeetingTypeInput,
  Owner,
} from "../domain/schemas.js";

interface SlotDto {
  start: string;
  end: string;
}

interface DayAvailabilityDto {
  date: string;
  slots: SlotDto[];
}

export interface AvailabilityDto {
  meetingTypeId: string;
  timeZone: string;
  from: string;
  to: string;
  days: DayAvailabilityDto[];
}

interface BookingServiceOptions {
  timeZone: string;
  windowDays: number;
}

export class BookingService {
  constructor(
    private readonly db: Database,
    private readonly options: BookingServiceOptions,
  ) {}

  getOwner(): Owner {
    return this.db.data.owner;
  }

  listMeetingTypes(): MeetingType[] {
    return [...this.db.data.meetingTypes].sort((first, second) =>
      first.createdAt.localeCompare(second.createdAt),
    );
  }

  getMeetingType(id: string): MeetingType {
    const meetingType = this.db.data.meetingTypes.find((item) => item.id === id);
    if (!meetingType) {
      throw ApiProblem.meetingTypeNotFound(id);
    }
    return meetingType;
  }

  async createMeetingType(input: MeetingTypeInput): Promise<MeetingType> {
    return this.db.runExclusive(async () => {
      const meetingType: MeetingType = {
        id: `mt-${randomUUID()}`,
        title: input.title,
        description: input.description,
        durationMinutes: input.durationMinutes,
        createdAt: new Date().toISOString(),
      };

      await this.db.mutate((data) => {
        data.meetingTypes.push(meetingType);
      });

      return meetingType;
    });
  }

  getAvailability(meetingTypeId: string, now = new Date()): AvailabilityDto {
    const meetingType = this.getMeetingType(meetingTypeId);
    const { from, to } = bookingWindow(now, this.options.windowDays, this.options.timeZone);
    const bookings = this.db.data.bookings;

    const days = eachDate(from, to).map((date) => {
      const slots = generateDaySlots(date, meetingType.durationMinutes, this.options.timeZone)
        .filter((slot) => {
          return !bookings.some((booking) =>
            rangesOverlap(slot.start, slot.end, new Date(booking.start), new Date(booking.end)),
          );
        })
        .map((slot) => ({
          start: slot.start.toISOString(),
          end: slot.end.toISOString(),
        }));

      return { date, slots };
    });

    return {
      meetingTypeId,
      timeZone: this.options.timeZone,
      from,
      to,
      days,
    };
  }

  async createBooking(input: CreateBookingInput, now = new Date()): Promise<Booking> {
    return this.db.runExclusive(async () => {
      const meetingType = this.getMeetingType(input.meetingTypeId);
      const durationMinutes = this.ensureDuration(meetingType.durationMinutes);
      const start = new Date(input.start);

      const moscowDate = toMoscowDate(start, this.options.timeZone);
      const window = bookingWindow(now, this.options.windowDays, this.options.timeZone);
      if (!isDateInWindow(moscowDate, now, this.options.windowDays, this.options.timeZone)) {
        throw ApiProblem.outsideWindow(window.from, window.to);
      }

      const end = new Date(start.getTime() + durationMinutes * 60_000);
      this.ensureWorkingHours(start, end);

      const alignedSlot = generateDaySlots(moscowDate, durationMinutes, this.options.timeZone).find(
        (slot) => slot.start.getTime() === start.getTime(),
      );
      if (!alignedSlot) {
        throw ApiProblem.invalidSlotAlignment();
      }

      const conflict = this.db.data.bookings.some((booking) =>
        rangesOverlap(start, end, new Date(booking.start), new Date(booking.end)),
      );
      if (conflict) {
        throw ApiProblem.slotTaken();
      }

      const booking: Booking = {
        id: `bk-${randomUUID()}`,
        meetingTypeId: meetingType.id,
        meetingTypeTitle: meetingType.title,
        topic: input.topic,
        durationMinutes,
        start: start.toISOString(),
        end: end.toISOString(),
        createdAt: new Date().toISOString(),
      };

      await this.db.mutate((data) => {
        data.bookings.push(booking);
      });

      return booking;
    });
  }

  getBooking(id: string): Booking {
    const booking = this.db.data.bookings.find((item) => item.id === id);
    if (!booking) {
      throw ApiProblem.bookingNotFound(id);
    }
    return booking;
  }

  getUpcomingBookings(now = new Date()): Booking[] {
    return this.db.data.bookings
      .filter((booking) => new Date(booking.end).getTime() >= now.getTime())
      .sort((first, second) => first.start.localeCompare(second.start));
  }

  private ensureDuration(value: number): DurationMinutes {
    if (value !== 15 && value !== 30 && value !== 60) {
      throw ApiProblem.invalidDuration();
    }
    return value;
  }

  private ensureWorkingHours(start: Date, end: Date): void {
    const startParts = getZonedParts(start, this.options.timeZone);
    const endParts = getZonedParts(end, this.options.timeZone);
    const workdayStart = zonedDateTimeToUtc(startParts.date, 9, 0, this.options.timeZone);
    const workdayEnd = zonedDateTimeToUtc(startParts.date, 18, 0, this.options.timeZone);

    const outside =
      start.getTime() < workdayStart.getTime() ||
      end.getTime() > workdayEnd.getTime() ||
      startParts.date !== endParts.date;

    if (outside) {
      throw ApiProblem.outsideWorkingHours();
    }
  }
}

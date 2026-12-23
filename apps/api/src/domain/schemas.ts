import { z } from "zod";

const durationMinutesSchema = z.union([z.literal(15), z.literal(30), z.literal(60)]);
export type DurationMinutes = z.infer<typeof durationMinutesSchema>;

const ownerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  timeZone: z.string().min(1),
});
export type Owner = z.infer<typeof ownerSchema>;

const meetingTypeSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(100),
  description: z.string().max(500),
  durationMinutes: durationMinutesSchema,
  createdAt: z.string().min(1),
});
export type MeetingType = z.infer<typeof meetingTypeSchema>;

const bookingSchema = z.object({
  id: z.string().min(1),
  meetingTypeId: z.string().min(1),
  meetingTypeTitle: z.string().min(1),
  topic: z.string().default(""),
  durationMinutes: durationMinutesSchema,
  start: z.string().min(1),
  end: z.string().min(1),
  createdAt: z.string().min(1),
});
export type Booking = z.infer<typeof bookingSchema>;

export const databaseSchema = z.object({
  owner: ownerSchema,
  meetingTypes: z.array(meetingTypeSchema),
  bookings: z.array(bookingSchema),
});
export type DatabaseShape = z.infer<typeof databaseSchema>;

export const meetingTypeInputSchema = z
  .object({
    title: z.string().trim().min(1, "Название обязательно").max(100, "Не больше 100 символов"),
    description: z.string().trim().max(500, "Не больше 500 символов").default(""),
    durationMinutes: durationMinutesSchema,
  })
  .strict();

export type MeetingTypeInput = z.infer<typeof meetingTypeInputSchema>;

const UTC_DATE_TIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/;

function isUtcDateTime(value: string): boolean {
  const match = UTC_DATE_TIME_PATTERN.exec(value);
  if (!match) {
    return false;
  }

  const [, yearText, monthText, dayText, hourText, minuteText, secondText, fractionText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const millisecond = Number((fractionText ?? "").padEnd(3, "0") || "0");

  const candidate = new Date(0);
  candidate.setUTCFullYear(year, month - 1, day);
  candidate.setUTCHours(hour, minute, second, millisecond);

  return (
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() === month - 1 &&
    candidate.getUTCDate() === day &&
    candidate.getUTCHours() === hour &&
    candidate.getUTCMinutes() === minute &&
    candidate.getUTCSeconds() === second &&
    candidate.getUTCMilliseconds() === millisecond
  );
}

const TOPIC_MAX_LENGTH = 200;

const bookingTopicSchema = z
  .string()
  .superRefine((value, context) => {
    if (/[\r\n]/.test(value)) {
      context.addIssue({
        code: "custom",
        message: "Тема звонка должна быть одной строкой",
      });
    }
  })
  .transform((value) => value.trim())
  .refine((value) => [...value].length <= TOPIC_MAX_LENGTH, "Не больше 200 символов")
  .default("");

export const createBookingInputSchema = z
  .object({
    meetingTypeId: z.string().min(1),
    start: z.string().refine(isUtcDateTime, "Некорректная дата и время начала"),
    topic: bookingTopicSchema,
  })
  .strict();

export type CreateBookingInput = z.infer<typeof createBookingInputSchema>;

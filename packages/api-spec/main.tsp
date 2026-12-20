import "@typespec/http";
import "@typespec/openapi";
import "@typespec/openapi3";

using TypeSpec.Http;
using TypeSpec.OpenAPI;

@service(#{ title: "Call Booking API" })
@info(#{ version: "1.0.0" })
@server("http://localhost:3000", "Local development")
namespace CallBooking;

enum DurationMinutes {
  m15: 15,
  m30: 30,
  m60: 60,
}

model Owner {
  id: string;
  name: string;
  timeZone: string;
}

model MeetingType {
  id: string;
  title: string;
  description: string;
  durationMinutes: DurationMinutes;
  createdAt: utcDateTime;
}

model MeetingTypeInput {
  @minLength(1)
  @maxLength(100)
  title: string;

  @maxLength(500)
  description: string;

  durationMinutes: DurationMinutes;
}

model Slot {
  start: utcDateTime;
  end: utcDateTime;
}

model DayAvailability {
  date: plainDate;
  slots: Slot[];
}

model Availability {
  meetingTypeId: string;
  timeZone: string;
  from: plainDate;
  to: plainDate;
  days: DayAvailability[];
}

model CreateBookingInput {
  meetingTypeId: string;
  start: utcDateTime;

  @maxLength(200)
  topic?: string;
}

model Booking {
  id: string;
  meetingTypeId: string;
  meetingTypeTitle: string;
  topic: string;
  durationMinutes: DurationMinutes;
  start: utcDateTime;
  end: utcDateTime;
  createdAt: utcDateTime;
}

enum ProblemCode {
  VALIDATION_ERROR,
  MEETING_TYPE_NOT_FOUND,
  BOOKING_NOT_FOUND,
  SLOT_TAKEN,
  OUTSIDE_WINDOW,
  OUTSIDE_WORKING_HOURS,
  INVALID_SLOT_ALIGNMENT,
  INVALID_DURATION,
  NOT_FOUND,
  INTERNAL_ERROR,
}

model ProblemDetails {
  type: string;
  title: string;
  status: int32;
  detail?: string;
  code: ProblemCode;
}

@error
model BadRequestProblem {
  @statusCode statusCode: 400;
  @header contentType: "application/problem+json";
  ...ProblemDetails;
}

@error
model NotFoundProblem {
  @statusCode statusCode: 404;
  @header contentType: "application/problem+json";
  ...ProblemDetails;
}

@error
model ConflictProblem {
  @statusCode statusCode: 409;
  @header contentType: "application/problem+json";
  ...ProblemDetails;
}

model CreatedMeetingType {
  @statusCode statusCode: 201;
  ...MeetingType;
}

model CreatedBooking {
  @statusCode statusCode: 201;
  ...Booking;
}

model HealthStatus {
  status: "ok";
  timestamp: utcDateTime;
}

@route("/api")
namespace Api {
  @summary("Проверка живости сервиса")
  @operationId("getHealth")
  @route("/health")
  @get
  op getHealth(): HealthStatus;

  @summary("Профиль организатора календаря")
  @operationId("getOwner")
  @route("/owner")
  @get
  op getOwner(): Owner;

  @summary("Список типов звонков")
  @operationId("getMeetingTypes")
  @route("/meeting-types")
  @get
  op getMeetingTypes(): MeetingType[];

  @summary("Создать тип звонка")
  @operationId("createMeetingType")
  @route("/meeting-types")
  @post
  op createMeetingType(@body input: MeetingTypeInput): CreatedMeetingType | BadRequestProblem;

  @summary("Тип звонка по id")
  @operationId("getMeetingType")
  @route("/meeting-types/{id}")
  @get
  op getMeetingType(@path id: string): MeetingType | NotFoundProblem;

  @summary("Свободные слоты на ближайшие 14 дней")
  @operationId("getAvailability")
  @route("/meeting-types/{id}/availability")
  @get
  op getAvailability(@path id: string): Availability | NotFoundProblem;

  @summary("Записаться на звонок")
  @operationId("createBooking")
  @route("/bookings")
  @post
  op createBooking(@body input: CreateBookingInput): CreatedBooking | BadRequestProblem | NotFoundProblem | ConflictProblem;

  @summary("Запись по id")
  @operationId("getBooking")
  @route("/bookings/{id}")
  @get
  op getBooking(@path id: string): Booking | NotFoundProblem;

  @summary("Предстоящие записи организатора")
  @operationId("getUpcomingBookings")
  @route("/owner/bookings/upcoming")
  @get
  op getUpcomingBookings(): Booking[];
}

import type { FastifyInstance } from "fastify";
import type { ZodType } from "zod";
import { ApiProblem } from "./domain/errors.js";
import { createBookingInputSchema, meetingTypeInputSchema } from "./domain/schemas.js";
import type { BookingService } from "./services/booking-service.js";

function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    const detail = result.error.issues
      .map((issue) => {
        const path = issue.path.join(".");
        return path ? `${path}: ${issue.message}` : issue.message;
      })
      .join("; ");
    throw ApiProblem.validation(detail || "Тело запроса не соответствует схеме");
  }
  return result.data;
}

export function registerRoutes(app: FastifyInstance, service: BookingService): void {
  app.get("/api/health", async () => ({
    status: "ok" as const,
    timestamp: new Date().toISOString(),
  }));

  app.get("/api/owner", async () => service.getOwner());

  app.get("/api/meeting-types", async () => service.listMeetingTypes());

  app.post("/api/meeting-types", async (request, reply) => {
    const input = parseBody(meetingTypeInputSchema, request.body);
    const meetingType = await service.createMeetingType(input);
    return reply.status(201).send(meetingType);
  });

  app.get<{ Params: { id: string } }>("/api/meeting-types/:id", async (request) => {
    return service.getMeetingType(request.params.id);
  });

  app.get<{ Params: { id: string } }>("/api/meeting-types/:id/availability", async (request) => {
    return service.getAvailability(request.params.id);
  });

  app.post("/api/bookings", async (request, reply) => {
    const input = parseBody(createBookingInputSchema, request.body);
    const booking = await service.createBooking(input);
    return reply.status(201).send(booking);
  });

  app.get<{ Params: { id: string } }>("/api/bookings/:id", async (request) => {
    return service.getBooking(request.params.id);
  });

  app.get("/api/owner/bookings/upcoming", async () => service.getUpcomingBookings());
}

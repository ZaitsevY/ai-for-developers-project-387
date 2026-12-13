import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appModule = await import(
  new URL(`../apps/api/dist/app.js?smoke=${Date.now()}`, import.meta.url)
);

const dataDir = await mkdtemp(path.join(os.tmpdir(), "call-booking-smoke-"));
const { app } = await appModule.buildApp({
  logger: false,
  config: {
    host: "127.0.0.1",
    port: 0,
    dataDir,
    seedFile: path.join(root, "apps/api/seed/db.seed.json"),
    webDistDir: path.join(root, "apps/web/dist"),
    logLevel: "silent",
  },
});

let baseUrl = "";
let failures = 0;

function step(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      console.log(`✓ ${name}`);
    })
    .catch((error) => {
      failures += 1;
      console.error(`✗ ${name}`);
      console.error(`  ${error instanceof Error ? error.message : String(error)}`);
    });
}

async function request(pathname, init) {
  const response = await fetch(`${baseUrl}${pathname}`, init);
  const contentType = response.headers.get("content-type") ?? "";
  const body = contentType.includes("json") ? await response.json() : await response.text();
  return { response, body, contentType };
}

function postJson(pathname, payload) {
  return request(pathname, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/problem+json" },
    body: JSON.stringify(payload),
  });
}

try {
  await app.listen({ host: "127.0.0.1", port: 0 });
  const address = app.server.address();
  assert.ok(address && typeof address === "object", "сервер не сообщил адрес");
  baseUrl = `http://127.0.0.1:${address.port}`;
  console.log(`Smoke-проверка API на ${baseUrl}\n`);

  let meetingType;
  let availability;
  let booking;

  await step("GET /api/health отвечает ok", async () => {
    const { response, body } = await request("/api/health");
    assert.equal(response.status, 200);
    assert.equal(body.status, "ok");
    assert.ok(Date.parse(body.timestamp));
  });

  await step("GET /api/owner возвращает организатора", async () => {
    const { response, body } = await request("/api/owner");
    assert.equal(response.status, 200);
    assert.ok(body.id && body.name && body.timeZone);
  });

  await step("GET /api/meeting-types возвращает типы звонков", async () => {
    const { response, body } = await request("/api/meeting-types");
    assert.equal(response.status, 200);
    assert.ok(Array.isArray(body) && body.length > 0, "нет ни одного типа звонка");
    meetingType = body[0];
    assert.ok([15, 30, 60].includes(meetingType.durationMinutes));
  });

  await step("GET availability отдаёт 14 дней слотов", async () => {
    const { response, body } = await request(
      `/api/meeting-types/${encodeURIComponent(meetingType.id)}/availability`,
    );
    assert.equal(response.status, 200);
    assert.equal(body.meetingTypeId, meetingType.id);
    assert.equal(body.timeZone, "Europe/Moscow");
    assert.equal(body.days.length, 14);
    availability = body;
  });

  await step("POST /api/bookings создаёт запись на свободный слот", async () => {
    const day = availability.days.find((candidate) => candidate.slots.length > 0);
    assert.ok(day, "в календаре нет свободных слотов");
    const slot = day.slots[0];
    const { response, body } = await postJson("/api/bookings", {
      meetingTypeId: meetingType.id,
      start: slot.start,
    });
    assert.equal(response.status, 201, JSON.stringify(body));
    assert.equal(body.meetingTypeId, meetingType.id);
    assert.equal(body.meetingTypeTitle, meetingType.title);
    assert.equal(body.durationMinutes, meetingType.durationMinutes);
    assert.equal(body.start, slot.start);
    assert.equal(body.end, slot.end);
    booking = body;
  });

  await step("повторная запись на тот же слот отклоняется с SLOT_TAKEN", async () => {
    const { response, body } = await postJson("/api/bookings", {
      meetingTypeId: meetingType.id,
      start: booking.start,
    });
    assert.equal(response.status, 409, JSON.stringify(body));
    assert.equal(body.code, "SLOT_TAKEN");
  });

  await step("запись вне окна бронирования отклоняется", async () => {
    const { response, body } = await postJson("/api/bookings", {
      meetingTypeId: meetingType.id,
      start: "2000-01-01T06:00:00.000Z",
    });
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal(body.code, "OUTSIDE_WINDOW");
  });

  await step("GET /api/bookings/:id возвращает созданную запись", async () => {
    const { response, body } = await request(`/api/bookings/${encodeURIComponent(booking.id)}`);
    assert.equal(response.status, 200);
    assert.equal(body.id, booking.id);
  });

  await step("GET /api/owner/bookings/upcoming содержит запись", async () => {
    const { response, body } = await request("/api/owner/bookings/upcoming");
    assert.equal(response.status, 200);
    assert.ok(body.some((item) => item.id === booking.id));
  });

  await step("SPA отдаётся с корневого маршрута", async () => {
    const { response, body } = await request("/", { headers: { Accept: "text/html" } });
    assert.equal(response.status, 200);
    assert.ok(String(body).includes('<div id="root">'));
  });

  await step("неизвестный API-маршрут отвечает Problem Details", async () => {
    const { response, body } = await request("/api/unknown-route");
    assert.equal(response.status, 404);
    assert.equal(body.code, "NOT_FOUND");
  });
} finally {
  await app.close();
  await rm(dataDir, { recursive: true, force: true });
}

if (failures > 0) {
  console.error(`\nSmoke-проверка провалена: ${failures}.`);
  process.exitCode = 1;
} else {
  console.log("\nSmoke-проверка пройдена.");
}

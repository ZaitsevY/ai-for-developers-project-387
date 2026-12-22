import assert from "node:assert/strict";
import { chromium } from "playwright";
import { openBuiltApp } from "./lib/built-app.mjs";

function formatMoscowTime(value) {
  const parts = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(value));
  const pick = (type) => parts.find((part) => part.type === type)?.value;
  return `${pick("hour")}:${pick("minute")}`;
}

let browser;
let server;

try {
  server = await openBuiltApp("browser");
  const baseUrl = server.baseUrl;
  console.log(`Браузерный E2E-сценарий на ${baseUrl}\n`);

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    locale: "ru-RU",
    timezoneId: "UTC",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);

  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("heading", { level: 1, name: "Выберите тип звонка и удобное время" })
    .waitFor();

  const chooseMeetingTypeLink = page.getByRole("link", { name: "Выбрать время" }).first();
  await chooseMeetingTypeLink.click();
  await page.waitForURL(/\/book\/[^/]+$/);

  const meetingTypeId = decodeURIComponent(new URL(page.url()).pathname.split("/").pop());
  const availabilityResponse = await fetch(
    `${baseUrl}/api/meeting-types/${encodeURIComponent(meetingTypeId)}/availability`,
  );
  assert.ok(availabilityResponse.ok, `availability ответил ${availabilityResponse.status}`);
  const availability = await availabilityResponse.json();
  const availableDay = availability.days.find((day) => day.slots.length > 0);
  assert.ok(availableDay, "в календаре нет свободных слотов");
  const selectedSlot = availableDay.slots[0];
  const startTime = formatMoscowTime(selectedSlot.start);
  const expectedRange = `${startTime}–${formatMoscowTime(selectedSlot.end)}`;

  const slotGrid = page.getByRole("group", { name: "Свободные слоты" });
  await slotGrid.waitFor();

  const meetingTypeHeading = page.locator("main h1").first();
  await meetingTypeHeading.waitFor();
  const meetingTypeTitle = (await meetingTypeHeading.textContent())?.trim();
  assert.ok(meetingTypeTitle, "на экране записи нет названия типа звонка");

  const firstSlot = slotGrid.getByRole("button").first();
  const slotStartLabel = (await firstSlot.locator("span").nth(0).textContent())?.trim();
  const slotEndLabel = (await firstSlot.locator("span").nth(1).textContent())?.trim();
  assert.equal(slotStartLabel, startTime, "время начала слота не совпало с МСК");
  assert.equal(
    slotEndLabel,
    `до ${formatMoscowTime(selectedSlot.end)}`,
    "время конца слота не совпало с МСК",
  );

  await firstSlot.click();
  await page.getByRole("button", { name: "Подтвердить запись" }).click();
  await page.waitForURL(/\/booking\/bk-[^/]+$/);
  await page.getByRole("heading", { level: 1, name: "Вы записаны!" }).waitFor();
  await page.getByText(`Запись «${meetingTypeTitle}» создана.`).waitFor();
  await page.getByText(expectedRange, { exact: false }).first().waitFor();

  const bookingId = new URL(page.url()).pathname.split("/").pop();
  assert.ok(bookingId?.startsWith("bk-"), "не удалось определить id созданной записи");
  console.log(`✓ Гость подтвердил запись ${bookingId} на «${meetingTypeTitle}» (${startTime} МСК)`);

  const ownerLink = page
    .locator("main")
    .getByRole("link", { name: "Кабинет организатора" })
    .first();
  await ownerLink.click();
  await page.waitForURL(/\/owner$/);
  await page.getByRole("tab", { name: "Предстоящие" }).waitFor();

  const ownerBooking = page
    .locator("main li")
    .filter({ hasText: meetingTypeTitle })
    .filter({ hasText: expectedRange });
  await ownerBooking.first().waitFor();
  const ownerBookingText = (await ownerBooking.first().textContent()) ?? "";
  assert.match(ownerBookingText, /МСК/, "в записи организатора не указано московское время");
  assert.ok(
    ownerBookingText.includes(expectedRange),
    "время записи у организатора не совпало с МСК",
  );
  console.log(`✓ Запись ${bookingId} видна организатору в предстоящих`);
  console.log("\nБраузерный E2E-сценарий пройден.");
} catch (error) {
  console.error("Браузерный E2E-сценарий провален.");
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server?.close();
}

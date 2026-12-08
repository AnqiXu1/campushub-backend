import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";

import type { ErrorResponse, SuccessResponse } from "../src/types/api.ts";
import { adminHeaders, seedTokenScript } from "./auth.ts";
import type { Reservation } from "../src/types/reservation.ts";
import type { Resource } from "../src/types/resource.ts";

/** The client acts as this fixed student (see client/src/App.tsx). */
const CURRENT_STUDENT_ID: string = "user-456";
const OTHER_STUDENT_ID: string = "user-789";
const STUDENT_IDS: readonly string[] = [CURRENT_STUDENT_ID, OTHER_STUDENT_ID];

const DOUBLE_BOOKING_MESSAGE: string =
  "This resource is already reserved for the selected time window.";

/** Formats a local date and clock time as a datetime-local input value. */
const toDateTimeLocal = (day: Date, hour: number): string => {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}T${pad(hour)}:00`;
};

const tomorrow = (): Date => {
  const day: Date = new Date();
  day.setDate(day.getDate() + 1);
  return day;
};

const resourceCard = (page: Page, name: string): Locator => {
  return page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
};

const selectResource = async (page: Page, name: string): Promise<void> => {
  await resourceCard(page, name).getByRole("button", { name: "Book" }).click();
  await expect(page.getByRole("heading", { name: "Book a resource" })).toBeVisible();
  await expect(page.getByText(name, { exact: true }).last()).toBeVisible();
};

const submitReservation = async (page: Page, startHour: number, endHour: number): Promise<void> => {
  const day: Date = tomorrow();
  await page.getByLabel("Start time").fill(toDateTimeLocal(day, startHour));
  await page.getByLabel("End time").fill(toDateTimeLocal(day, endHour));
  await page.getByRole("button", { name: "Submit booking" }).click();
};

const findResourceId = async (request: APIRequestContext, name: string): Promise<string> => {
  const response = await request.get("/api/v1/resources");
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as SuccessResponse<readonly Resource[]>;
  const resource: Resource | undefined = body.data.find((item: Resource) => item.name === name);
  if (resource === undefined) {
    throw new Error(`Seeded resource not found: ${name}`);
  }
  return resource.id;
};

const reserveViaApi = async (
  request: APIRequestContext,
  resourceName: string,
  userId: string,
  startHour: number,
  endHour: number,
): Promise<void> => {
  const day: Date = tomorrow();
  const response = await request.post("/api/v1/reservations", {
    headers: adminHeaders(),
    data: {
      resourceId: await findResourceId(request, resourceName),
      userId,
      startTime: new Date(toDateTimeLocal(day, startHour)).toISOString(),
      endTime: new Date(toDateTimeLocal(day, endHour)).toISOString(),
    },
  });
  expect(response.status()).toBe(201);
};

/** Cancels every active reservation so each scenario starts from a clean slate. */
const cancelAllReservations = async (request: APIRequestContext): Promise<void> => {
  for (const userId of STUDENT_IDS) {
    const listResponse = await request.get(`/api/v1/reservations/user/${userId}`, {
      headers: adminHeaders(),
    });
    const body = (await listResponse.json()) as SuccessResponse<readonly Reservation[]>;
    for (const reservation of body.data) {
      const cancelResponse = await request.patch(`/api/v1/reservations/${reservation.id}/cancel`, {
        headers: adminHeaders(),
      });
      expect(cancelResponse.ok()).toBe(true);
    }
  }
};

test.describe("Feature: Campus Resource Reservation Engine", () => {
  test.beforeEach(async ({ page, request }) => {
    // The client acts as the current student and sends this token on every call.
    await page.addInitScript({ content: seedTokenScript(CURRENT_STUDENT_ID) });
    await cancelAllReservations(request);
  });

  test.afterEach(async ({ request }) => {
    await cancelAllReservations(request);
  });

  test("Scenario: Student successfully reserves an available study room", async ({ page }) => {
    // Given a student is on the CampusHub home page
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "CampusHub", level: 1 })).toBeVisible();

    // When they filter resources by type "ROOM"
    await page.getByLabel("Type").selectOption("ROOM");
    await expect(resourceCard(page, "Study Room 302")).toBeVisible();
    await expect(page.getByRole("heading", { name: "3D Printer A" })).toHaveCount(0);

    // And they select "Study Room 302"
    await selectResource(page, "Study Room 302");

    // And they submit a reservation for tomorrow from "10:00 AM" to "11:00 AM"
    await submitReservation(page, 10, 11);

    // Then they should see a "Booked Study Room 302." success message
    await expect(page.getByRole("status")).toHaveText("Booked Study Room 302.");

    // And the reservation should appear in their "My bookings" list
    const myBookings: Locator = page.getByRole("region", { name: "My bookings" });
    const bookings: Locator = myBookings.getByRole("listitem");
    await expect(bookings).toHaveCount(1);
    await expect(bookings.first()).toContainText(/10:00:00\s?AM/);
    await expect(bookings.first()).toContainText("PENDING");
    await expect(myBookings.getByText("You have no active reservations.")).toHaveCount(0);
  });

  test("Scenario: Student receives conflict alert on double-booking", async ({ page, request }) => {
    // Given a resource "3D Printer A" is already reserved tomorrow from "2:00 PM" to "3:00 PM"
    await reserveViaApi(request, "3D Printer A", OTHER_STUDENT_ID, 14, 15);

    // And a student is on the CampusHub home page
    await page.goto("/");

    // When they select "3D Printer A"
    await selectResource(page, "3D Printer A");

    // And they submit a reservation for tomorrow from "2:00 PM" to "3:00 PM"
    await submitReservation(page, 14, 15);

    // Then the system should display a conflict alert
    const alert: Locator = page.getByRole("alert");
    await expect(alert).toContainText("Booking conflict");
    await expect(alert).toContainText(DOUBLE_BOOKING_MESSAGE);

    // And the reservation request should not be created
    await expect(page.getByRole("status")).toHaveCount(0);
    const myBookings: Locator = page.getByRole("region", { name: "My bookings" });
    await expect(myBookings.getByText("You have no active reservations.")).toBeVisible();
    const response = await request.get(`/api/v1/reservations/user/${CURRENT_STUDENT_ID}`, {
      headers: adminHeaders(),
    });
    const body = (await response.json()) as SuccessResponse<readonly Reservation[]> | ErrorResponse;
    expect(body.success).toBe(true);
    if (body.success) {
      expect(body.data).toHaveLength(0);
    }
  });
});

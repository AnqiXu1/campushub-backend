/**
 * Shared constants and helpers for the test suites.
 */
import type { Express } from "express";
import jsonwebtoken from "jsonwebtoken";
import request from "supertest";
import type { Test } from "supertest";

import type { AuthenticatedUser } from "../types/auth.ts";
import type { UserRole } from "../types/user.ts";
import { seedResources } from "../services/resource.service.ts";

/** Seeded, available ROOM. */
export const ROOM_ID: string = "65f000000000000000000101";
/** Second seeded, available ROOM. */
export const OTHER_ROOM_ID: string = "65f000000000000000000102";
/** Seeded EQUIPMENT with isAvailable=false. */
export const UNAVAILABLE_RESOURCE_ID: string = "65f000000000000000000202";
/** Well-formed ObjectId that matches nothing. */
export const MISSING_ID: string = "65f0000000000000000009ff";

export const USER_ID: string = "user-1";

export const BASE_START: string = "2030-01-01T10:00:00.000Z";
export const BASE_END: string = "2030-01-01T11:00:00.000Z";

/** ISO string `offsetMs` milliseconds away from the base start. */
export const shiftFromStart = (offsetMs: number): string => {
  return new Date(Date.parse(BASE_START) + offsetMs).toISOString();
};

/** Inserts the starter catalogue; the global setup wipes it after each test. */
export const seedCatalogue = async (): Promise<void> => {
  await seedResources();
};

/** Signs a bearer token with the suite secret set in src/test/setup.ts. */
export const signTestToken = (userId: string, role: UserRole, expiresIn: number = 3600): string => {
  const secret: string = process.env["JWT_SECRET"] ?? "";
  return jsonwebtoken.sign({ role }, secret, { subject: userId, expiresIn, algorithm: "HS256" });
};

/** Identity used by tests that exercise business rules rather than ownership. */
export const ADMIN_ACTOR: AuthenticatedUser = { userId: "admin-1", role: "ADMIN" };

export interface AuthedRequests {
  post: (url: string) => Test;
  get: (url: string) => Test;
  patch: (url: string) => Test;
}

/** Supertest helpers that attach a bearer token for the given identity. */
export const authedAs = (app: Express, userId: string, role: UserRole): AuthedRequests => {
  const header: string = `Bearer ${signTestToken(userId, role)}`;
  return {
    post: (url: string): Test => request(app).post(url).set("Authorization", header),
    get: (url: string): Test => request(app).get(url).set("Authorization", header),
    patch: (url: string): Test => request(app).patch(url).set("Authorization", header),
  };
};

/**
 * Authentication helpers for the e2e suite.
 * The API verifies bearer tokens but does not issue them, so the suite mints its
 * own with a throwaway secret that playwright.config.ts also hands to the API
 * server it boots. The secret is for the in-memory test server only.
 */
import jsonwebtoken from "jsonwebtoken";

import type { UserRole } from "../src/types/user.ts";

/** At least 32 characters, as the API requires. Never used outside the e2e run. */
export const E2E_JWT_SECRET: string = "e2e-only-secret-0123456789abcdef0123456789";

/** Must match ACCESS_TOKEN_STORAGE_KEY in client/src/utils/auth-token.ts. */
export const ACCESS_TOKEN_STORAGE_KEY: string = "campushub.accessToken";

export const signToken = (subject: string, role: UserRole): string => {
  return jsonwebtoken.sign({ sub: subject, role }, E2E_JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: "1h",
  });
};

/** Header set for helper calls that must act on behalf of any student. */
export const adminHeaders = (): Record<string, string> => {
  return { Authorization: `Bearer ${signToken("e2e-admin", "ADMIN")}` };
};

/**
 * Script that seeds the browser's localStorage before any page script runs, so
 * the client sends the token from its very first request.
 */
export const seedTokenScript = (subject: string): string => {
  return `window.localStorage.setItem(${JSON.stringify(ACCESS_TOKEN_STORAGE_KEY)}, ${JSON.stringify(
    signToken(subject, "STUDENT"),
  )});`;
};

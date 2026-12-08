import { defineConfig, devices } from "@playwright/test";

import { E2E_JWT_SECRET } from "./e2e/auth.ts";

const FRONTEND_URL: string = "http://localhost:5173";
const BACKEND_HEALTH_URL: string = "http://localhost:3000/api/v1/health";
/** WebKit is opt-in (E2E_WEBKIT=true) because its macOS builds are not usable on every host. */
const INCLUDE_WEBKIT: boolean = process.env["E2E_WEBKIT"] === "true";
const IS_CI: boolean = process.env["CI"] !== undefined && process.env["CI"] !== "";

/**
 * E2E configuration. The webServer entries boot the Express API (against a
 * throwaway in-memory MongoDB seeded with the starter catalogue) and the Vite
 * dev server, which proxies /api to the API, before any test runs.
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  // Specs share one in-memory database and one fixed student, so run them serially.
  fullyParallel: false,
  workers: 1,
  forbidOnly: IS_CI,
  retries: IS_CI ? 2 : 0,
  reporter: IS_CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: FRONTEND_URL,
    locale: "en-US",
    trace: "on-first-retry",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    ...(INCLUDE_WEBKIT ? [{ name: "webkit", use: { ...devices["Desktop Safari"] } }] : []),
  ],
  webServer: [
    {
      command: "npm run dev:memory",
      url: BACKEND_HEALTH_URL,
      env: {
        USE_IN_MEMORY_DB: "true",
        NODE_ENV: "development",
        PORT: "3000",
        JWT_SECRET: E2E_JWT_SECRET,
      },
      reuseExistingServer: !IS_CI,
      timeout: 120_000,
    },
    {
      command: "npm --prefix client run dev -- --port 5173 --strictPort",
      url: FRONTEND_URL,
      reuseExistingServer: !IS_CI,
      timeout: 60_000,
    },
  ],
});

import { defineConfig, devices } from "@playwright/test";

// Isolated stack: API :4100 + web :3100 against the mixmatch_test database. Web runs as a production build behind the internal key.
const TEST_DB = "postgres://mixmatch:mixmatch_dev@localhost:5439/mixmatch_test";
const KEY = "e2e-internal-key-0123456789abcdef";
export default defineConfig({
  testDir: "./e2e", timeout: 60_000, fullyParallel: false, workers: 1, retries: 0, reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: "http://localhost:3100", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{ name: "desktop", grepInvert: /@mobile/, use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } }, { name: "mobile", grep: /@mobile/, use: { ...devices["Pixel 5"] } }],
  webServer: [
    { command: "pnpm --filter @mixmatch/api dev", port: 4100, reuseExistingServer: false, timeout: 60_000,
      env: { NODE_ENV: "development", API_PORT: "4100", DATABASE_URL: TEST_DB, WEB_ORIGIN: "http://localhost:3100", INTERNAL_PROXY_KEY: KEY, DEMO_DATA: "true", STAFF_MFA_REQUIRED: "true", EMAIL_NOTIFICATIONS: "true" } },
    { command: "pnpm --filter @mixmatch/web build && pnpm --filter @mixmatch/web exec next start -p 3100", port: 3100, reuseExistingServer: false, timeout: 240_000,
      env: { API_URL: "http://localhost:4100", INTERNAL_PROXY_KEY: KEY } },
  ],
});

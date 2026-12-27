import { defineConfig } from "@playwright/test";
import { randomUUID } from "node:crypto";
import path from "node:path";

// The tests run as if this computer were far from Eastern time, so a time that follows the computer's own clock would show.
process.env.TZ = "Asia/Tokyo";

const frontendMode = process.env.JOURNEYOS_E2E_FRONTEND_MODE === "dev" ? "dev" : "start";
// Every test process reads this file again, and a test that changes a record itself needs the same database.
const testDatabase = process.env.JOURNEYOS_TEST_DATABASE ??= path.resolve(process.cwd(), "../.cache", `browser-${randomUUID()}.sqlite3`).replaceAll("\\", "/");

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 20000,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3000",
    browserName: "chromium",
    channel: "msedge",
    headless: true,
    launchOptions: { args: ["--disable-background-networking"] },
    viewport: { width: 1280, height: 900 },
  },
  webServer: [
    {
      command: "powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File ../scripts/Start-Backend.ps1",
      url: "http://127.0.0.1:8000/api/v1/health",
      reuseExistingServer: false,
      timeout: 15000,
      env: { JOURNEYOS_MODEL_MODE: "mock", OPENAI_API_KEY: "", DATABASE_URL: `sqlite:///${testDatabase}` },
    },
    {
      command: `powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File ../scripts/Start-Frontend.ps1 -Mode ${frontendMode}`,
      url: "http://127.0.0.1:3000",
      reuseExistingServer: false,
      timeout: frontendMode === "dev" ? 60000 : 20000,
      env: { NEXT_TELEMETRY_DISABLED: "1" },
    },
  ],
});

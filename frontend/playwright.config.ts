import { defineConfig } from "@playwright/test";

const frontendMode = process.env.JOURNEYOS_E2E_FRONTEND_MODE === "dev" ? "dev" : "start";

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
      env: { JOURNEYOS_MODEL_MODE: "mock", OPENAI_API_KEY: "" },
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

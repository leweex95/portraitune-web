import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";

const coreDirectory = resolve(
  process.env.PORTRAITUNE_CORE_DIR || "../portraitune-m3-core",
);

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.mjs",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
    browserName: "chromium",
    headless: true,
    permissions: ["local-network-access"],
  },
  webServer: [
    {
      command: "npm run dev",
      url: "http://127.0.0.1:4173",
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: { PORT: "4173" },
    },
    {
      command: "uv run python -m tests.fixture_api_server",
      cwd: coreDirectory,
      url: "http://127.0.0.1:8766/api/v1/contracts",
      reuseExistingServer: false,
      timeout: 30_000,
      env: { PORTRAITUNE_FIXTURE_PORT: "8766" },
    },
  ],
});

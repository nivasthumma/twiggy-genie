import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  workers: 1,
  timeout: 90000,
  expect: { timeout: 15000 },
  use: {
    baseURL: process.env.TWIGGY_LIVE_URL || "http://127.0.0.1:3100",
    channel: process.env.UI_BROWSER || "chrome",
    screenshot: "only-on-failure",
  },
  webServer: process.env.TWIGGY_LIVE_URL ? undefined : [
    { command: "node tests/server.ts", port: Number(process.env.TWIGGY_TEST_PORT || 3001), timeout: 90000 },
    { command: "npm run web -- -p 3100", url: "http://127.0.0.1:3100" },
  ],
});

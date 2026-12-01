import { defineConfig, devices } from "@playwright/test";

const headed = process.env.CHAT_QA_HEADED === "1";
const baseURL = process.env.CHAT_QA_WEB_URL ?? "http://127.0.0.1:5173";

/**
 * Chat QA Playwright config.
 * Visible:  CHAT_QA_HEADED=1 npx playwright test
 * Background / CI: omit CHAT_QA_HEADED (still records video + trace on retry/fail).
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "../tmp/chat-qa/playwright-report" }],
  ],
  outputDir: "../tmp/chat-qa/playwright-artifacts",
  use: {
    baseURL,
    headless: !headed,
    viewport: { width: 1280, height: 800 },
    screenshot: "on",
    video: "on",
    trace: "on",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: process.env.CHAT_QA_SKIP_WEBSERVER
    ? undefined
    : {
        command: "bun run dev -- --host 127.0.0.1 --port 5173",
        url: baseURL,
        reuseExistingServer: true,
        timeout: 120_000,
      },
});

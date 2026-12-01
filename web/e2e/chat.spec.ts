import { expect, test, type Page } from "@playwright/test";

/**
 * Web chat smoke against local Vite.
 * Unlocks the developer preview gate, then asserts login / chat routing.
 * Auth for QA Alice still requires Better Auth against a live API — that step
 * is asserted only when a session cookie exists.
 */
test.describe.configure({ mode: "serial" });

const DEV_PASSWORD =
  process.env.CHAT_QA_DEV_PASSWORD?.trim() ||
  process.env.VITE_DEVELOPER_PASSWORD?.trim() ||
  "Ft0230013.";

async function unlockDeveloperPreview(page: Page) {
  await page.goto("/");
  const gate = page.getByRole("heading", { name: "Enter the preview" });
  if (await gate.isVisible({ timeout: 3_000 }).catch(() => false)) {
    await page.locator("#developer-password").fill(DEV_PASSWORD);
    await page.getByRole("button", { name: /Continue to Alenio/i }).click();
    await expect(gate).toBeHidden({ timeout: 10_000 });
  }
}

test("developer preview unlocks and login screen is reachable", async ({
  page,
}) => {
  await unlockDeveloperPreview(page);
  await page.goto("/login");
  await expect(page.getByTestId("login-screen")).toBeVisible({
    timeout: 20_000,
  });
  await page.screenshot({
    path: "../tmp/chat-qa/playwright-login.png",
    fullPage: true,
  });
});

test("unauthenticated /chat redirects or shows auth", async ({ page }) => {
  await unlockDeveloperPreview(page);
  await page.goto("/chat");
  const login = page.getByTestId("login-screen");
  const chat = page
    .getByTestId("chat-dock")
    .or(page.getByText(/Chat|Messages|Start a conversation/i));
  await expect(login.or(chat).first()).toBeVisible({ timeout: 20_000 });
  await page.screenshot({
    path: "../tmp/chat-qa/playwright-chat-route.png",
    fullPage: true,
  });
});

test("login form fields are interactive", async ({ page }) => {
  await unlockDeveloperPreview(page);
  await page.goto("/login");
  await expect(page.getByTestId("login-email")).toBeVisible();
  await page.getByTestId("login-email").fill("qa.alice@alenio-chat-qa.invalid");
  await page.getByTestId("login-password").fill("not-a-real-password");
  await expect(page.getByTestId("login-submit")).toBeEnabled();
});

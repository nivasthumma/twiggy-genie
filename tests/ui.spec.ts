import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready.then(() => true));
});
test("MCP, cart revisions, confirmation, tracking and history", async ({
  page,
}) => {
  const click = (name: RegExp) => page.getByRole("button", { name }).click();
  await page.screenshot({ path: "test-results/desktop.png" });
  await click(/Masala dosa/);
  await expect(page.locator(".choices")).toBeVisible();
  await page.locator("summary").click();
  await expect(page.locator(".trace")).toContainText("get_menu");
  await page.screenshot({ path: "test-results/trace.png" });
  await click(/Increase/);
  await expect(page.locator(".count")).toHaveText("2");
  await expect(page.locator(".choices")).toHaveCount(0);
  await click(/Decrease/);
  await click(/Review order/);
  const events = page.waitForResponse((r) =>
    r.url().endsWith("/orders/events"),
  );
  await click(/Confirm order/);
  expect((await events).headers()["content-type"]).toContain(
    "text/event-stream",
  );
  await expect(page.locator(".now")).toHaveText("Order placed");
  await expect(page.locator(".now")).toHaveText("Accepted", { timeout: 42000 });
  await expect(page.locator(".thread [aria-live]").last()).toHaveText(
    "Accepted",
  );
  await page.getByText("My usual").click();
  await expect(page.locator(".response").last()).toContainText(
    "From your past orders",
  );
  await page.reload();
  await click(/My orders/);
  await page.locator(".row").click();
  await click(/^Cancel order$/);
  await click(/Yes, cancel order/);
  await expect(page.locator(".track")).toContainText("Cancelled");
});
test("mobile preferences, chat and cart", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: "test-results/mobile.png" });
  await page.getByText("Preferences", { exact: true }).click();
  await page.getByLabel("Delivery city").selectOption("Mumbai");
  await page.getByLabel("peanut").check();
  await page.getByText("Save preferences").click();
  await expect(page.locator(".city")).toHaveText("Mumbai");
  await page.locator("textarea").fill("Order a masala dosa");
  await page.locator("textarea").press("Enter");
  await expect(page.locator(".mobileBag small")).toHaveText("1");
  await page.locator(".mobileBag").click();
  await expect(page.locator("dialog .pref").last()).toContainText("peanut");
  await page.locator("dialog button[aria-label^=Remove]").click();
  await expect(page.locator("dialog .count")).toHaveText("0");
  await page.getByLabel("Close", { exact: true }).click();
  await page.getByLabel("Toggle theme").click();
  await page.reload();
  await expect(page.locator(".dark")).toBeVisible();
  await expect(page.locator(".city")).toHaveText("Mumbai");
});
test("account and isolated history", async ({ page }) => {
  await page.locator(".account").click();
  await page.getByText("Create an account").click();
  await page.getByLabel("Email").fill(`demo-${crypto.randomUUID()}@example.org`);
  await page.getByLabel("Password").fill(crypto.randomUUID());
  await page.getByText("Create account", { exact: true }).click();
  await expect(page.locator(".account")).toHaveText("Account");
  await page.getByText("My orders").click();
  await expect(page.getByText("No orders yet")).toBeVisible();
  await page.locator(".account").click();
  await page.getByText("Sign out").click();
  await expect(page.locator(".account")).toHaveText("Sign in");
});
test("high value needs two approvals and chat reset preserves orders", async ({
  page,
}) => {
  await page.locator("textarea").fill("Order 30 masala dosa");
  await page.locator("textarea").press("Enter");
  await page
    .getByRole("button", { name: /Confirm order/ })
    .click({ timeout: 15000 });
  await expect(page.locator(".track")).toHaveCount(0);
  await page
    .getByRole("button", { name: /Confirm again/ })
    .click({ timeout: 15000 });
  await expect(page.locator(".track")).toBeVisible();
  await page.getByText("New chat").click();
  await page.getByText("Clear and start over").click();
  await expect(page.locator(".welcome")).toBeVisible();
  await expect(page.locator(".track")).toBeVisible();
});
test("composer fits phone, tablet and laptop screens", async ({ page }) => {
  for (const [width, height] of [
    [360, 640],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1280, 720],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator(".send")).toBeInViewport({
      ratio: 1,
      timeout: 2500,
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});

test("changing preferences invalidates a substitute offer", async ({
  page,
}) => {
  const city = async (name: string) => {
    await page.getByText("Preferences", { exact: true }).click();
    await page.getByLabel("Delivery city").selectOption(name);
    await page.getByText("Save preferences").click();
    await expect(page.locator(".city")).toHaveText(name);
  };
  const send = async (message: string) => {
    await page.locator("textarea").fill(message);
    await page.locator("textarea").press("Enter");
  };
  await city("Pune");
  await send("order 10 paneer biryanis");
  await expect(page.getByText("Add suggestion")).toBeVisible();
  await city("Delhi");
  await send("choose alternative");
  await expect(page.locator(".response").last()).toContainText(
    "preferences changed",
  );
  await expect(page.locator(".count")).toHaveText("0");
});
test("group link works in a separate browser context", async ({
  page,
  browser,
}) => {
  await page.getByText("Masala dosa", { exact: true }).click();
  await expect(page.locator(".choices")).toBeVisible();
  await page.getByText("Group", { exact: true }).click();
  await page.getByText("Create group link").click();
  const url = await page.getByLabel("Group link").inputValue();
  await page.getByLabel("Close", { exact: true }).click();
  const friend = await browser.newPage();
  try {
    await friend.goto(url);
    await friend.getByText("View group menu").click({ timeout: 12000 });
    await friend.locator(".groupItem").first().click({ timeout: 10000 });
    await expect(friend.locator("dialog [role=status]")).toContainText("Added");
    await expect(page.locator(".count")).toHaveText("2");
    await expect(page.locator(".choices")).toHaveCount(0);
  } finally {
    await friend.close();
  }
});
test("speech adapter drafts text and reads a response only when opted in", async ({
  page,
}) => {
  await page.evaluate(() => {
    Object.defineProperty(window, "SpeechRecognition", {
      value: class {
        onresult: any;
        onend: any;
        start() {
          this.onresult({
            results: [[{ transcript: "mujhe do masala dosa order karo" }]],
          });
          this.onend();
        }
        abort() {}
      },
    });
    Object.defineProperty(window.speechSynthesis, "speak", {
      value: (u: SpeechSynthesisUtterance) =>
        (document.body.dataset.said = u.text),
    });
  });
  await page.getByLabel("Dictate message").click();
  await expect(page.locator("textarea")).toHaveValue(
    "mujhe do masala dosa order karo",
  );
  await expect(page.locator(".count")).toHaveText("0");
  await page.getByLabel("Read replies aloud").click();
  await page.getByLabel("Send message").click();
  await expect(page.locator(".count")).toHaveText("2");
  await expect(page.locator("body")).toHaveAttribute(
    "data-said",
    /Order confirm karein/,
  );
  await page.getByText("For now", { exact: true }).click();
  await expect(page.locator(".response").last()).toContainText("India time");
});

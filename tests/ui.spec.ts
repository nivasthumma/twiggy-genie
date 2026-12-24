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
  await expect(page.locator(".journey")).toHaveAttribute("data-stage", "1");
  await page.screenshot({ path: "test-results/route.png" });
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
  await expect(page.locator(".journey")).toHaveCount(0);
});
test("mobile preferences, chat and cart", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: "test-results/mobile.png" });
  await page.getByText("Preferences", { exact: true }).click();
  await page.getByLabel("Delivery city").selectOption("Mumbai");
  await page.getByLabel("peanut").check();
  await page.getByText("Save preferences").click();
  await expect(page.locator(".city")).toHaveText("Mumbai");
  await expect(page.locator(".myHome")).toContainText("Mumbai");
  await page.locator("textarea").fill("Order a masala dosa");
  await page.locator("textarea").press("Enter");
  await expect(page.locator(".mobileBag small")).toHaveText("1");
  await page.locator(".mobileBag").click();
  await expect(page.locator("dialog .pref").last()).toContainText("peanut");
  await page.locator("dialog button[aria-label^=Remove]").click();
  await expect(page.locator("dialog .count")).toHaveText("0");
  await page.getByLabel("Close", { exact: true }).click();
  const wasDark = await page
    .locator(".shell")
    .evaluate((el) => el.classList.contains("dark"));
  await page.getByLabel("Toggle theme").click();
  await expect
    .poll(() =>
      page.locator(".shell").evaluate((el) => el.classList.contains("dark")),
    )
    .toBe(!wasDark);
  await page.reload();
  await expect(page.locator(".city")).toHaveText("Mumbai");
  await expect(page.locator(".myHome")).toContainText("Mumbai");
  expect(
    await page
      .locator(".shell")
      .evaluate((el) => el.classList.contains("dark")),
  ).toBe(!wasDark);
});
test("account and isolated history", async ({ page }) => {
  await page.locator(".account").click();
  await page.getByText("Create an account").click();
  await page
    .getByLabel("Email")
    .fill(`demo-${crypto.randomUUID()}@example.org`);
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
  await expect(page.locator(".again")).toContainText(/masala dosa/i);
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
test("discover searches live menus and hands off to confirmed chat checkout", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Discover" }).click();
  await page.getByLabel("Search menu").fill("masala dosa");
  await page.getByLabel("Sort results").selectOption("price");
  await page.getByText(/Within ₹500/).click();
  await page.getByText("30 min or less").click();
  await expect(page.locator(".place").first()).toContainText("South Indian");
  await page.screenshot({ path: "test-results/discover.png" });
  await page.locator(".place").first().click();
  await expect(page.locator(".place").first()).toContainText(/dosa/i);
  await page.getByLabel("Search menu").fill("unavailable xyz");
  await page.getByText("Reset filters").click();
  await page.getByLabel("Search menu").fill("masala dosa");
  await page
    .getByRole("button", { name: /Add .*dosa/i })
    .first()
    .click();
  await expect(page.locator(".count")).toHaveText("1");
  await expect(page.locator(".meter")).toContainText("remaining");
  await page.screenshot({ path: "test-results/meal.png" });
  await page.getByText("Review order").click();
  await expect(page.locator(".choices")).toBeVisible();
  await page.getByRole("button", { name: /Confirm order/ }).click();
  await expect(page.locator(".now")).toHaveText("Order placed");
  await page.screenshot({ path: "test-results/tracking.png" });
});
test("discover fits mobile and respects cart changes", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByRole("button", { name: "Discover" }).click();
  await page.locator(".place").first().click();
  await page.locator(".place .primary").first().click();
  await expect(page.locator(".mobileBag small")).toHaveText("1");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.locator(".mobileBag").click();
  await expect(page.locator("dialog .meter")).toBeVisible();
  await page.locator("dialog button[aria-label^=Remove]").click();
  await expect(page.locator("dialog .count")).toHaveText("0");
});
test("compare two dishes and add only the chosen dish", async ({ page }) => {
  await page.getByText("Explore menus").click();
  await expect(page.locator(".place").first()).toBeVisible();
  await page.screenshot({ path: "test-results/restaurants.png" });
  await page.getByLabel("Search menu").fill("masala dosa");
  await page.locator(".place").first().click();
  const picks = page.locator(".comparePick");
  await picks.nth(0).click();
  await picks.nth(1).click();
  await page
    .getByRole("button", { name: "Compare dishes", exact: true })
    .click();
  await expect(page.locator(".pairing h3")).toHaveCount(2);
  await page.screenshot({ path: "test-results/compare.png" });
  const dish = await page.locator(".pairing h3").nth(1).innerText();
  await page.getByText("Add dish", { exact: true }).nth(1).click();
  await expect(page.locator(".count")).toHaveText("1");
  await expect(page.locator(".item b")).toHaveText(dish);
  await page.getByText("Review in chat").click();
  await expect(page.locator(".choices")).toBeVisible();
  await page.getByText("Not now").click();
  await expect(page.locator(".track")).toHaveCount(0);
});

test("signed-in memory survives a fresh login and can be forgotten", async ({
  page,
}) => {
  const email = crypto.randomUUID() + "@example.org",
    password = crypto.randomUUID();
  async function login(create: boolean) {
    await page.locator(".account").click();
    if (create) await page.getByText("Create an account").click();
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.locator("dialog .primary").click();
    await expect(page.locator(".account")).toHaveText("Account");
  }
  async function say(text: string, answer: string) {
    const input = page.getByLabel("Message Genie");
    await input.fill(text);
    // The account label changes before the authenticated profile finishes loading.
    await expect(page.getByRole("button", { name: "Send message" })).toBeEnabled();
    await input.press("Enter");
    await expect(page.locator(".response").last()).toContainText(answer);
    await expect(page.getByText("For now", { exact: true })).toBeEnabled();
  }
  await login(true);
  await say("Remember I like South Indian", "Saved South Indian");
  await page.locator(".account").click();
  await page.getByText("Sign out").click();
  await expect(page.locator(".account")).toHaveText("Sign in");
  await say("What do you remember?", "Sign in to remember");
  await login(false);
  await say("What do you remember?", "You prefer South Indian");
  await say("Suggest for now", "your saved South Indian preference");
  await expect(page.locator(".count")).toHaveText("0");
  await page.screenshot({ path: "test-results/memory.png" });
  await say("Forget my preference", "cleared");
  await say("What do you remember?", "No favorite cuisine");
});
test("menu loading feedback and restaurant highlights", async ({ page }) => {
  await page.route("**/api/restaurants**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.continue();
  });
  await page.getByText("Explore menus").click();
  await expect(page.locator(".shimmer")).toBeVisible();
  await expect(page.locator(".venue .perks").first()).toContainText(/budget/i);
  await expect(page.locator(".shimmer")).toHaveCount(0);
  await page.screenshot({ path: "test-results/venues.png" });
});

test("keyboard tour, focus return and reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.keyboard.press("Tab");
  await expect(page.locator(".skipMain")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  const tour = page.getByRole("button", { name: "Quick tour" });
  await tour.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".guide")).toHaveCSS("animation-name", "none");
  await page.getByText("Next", { exact: true }).click();
  await expect(page.locator("dialog")).toContainText("Find a meal");
  await page.screenshot({ path: "test-results/tour.png" });
  await page.getByText("Next", { exact: true }).click();
  await page.getByText("Start exploring").click();
  await expect(tour).toBeFocused();
  await tour.click();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog")).toHaveCount(0);
});
test("restaurant artwork loads locally on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: "Discover" }).click();
  const art = page.locator(".storefront").first();
  await expect(art).toBeVisible();
  await expect
    .poll(() => art.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await expect(art).toHaveAttribute("alt", "");
  await page.screenshot({ path: "test-results/stores.png" });
});

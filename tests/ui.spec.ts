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
  await page.getByLabel("Optional shared cart cap").fill("1500");
  await page.getByText("Create group link").click();
  const url = await page.getByLabel("Group link").inputValue();
  await page.getByLabel("Close", { exact: true }).click();
  const friend = await browser.newPage();
  try {
    await friend.goto(url);
    await friend.getByText("View group menu").click({ timeout: 12000 });
    await friend.locator(".groupItem").first().click({ timeout: 10000 });
    await expect(friend.locator("dialog [role=status]")).toContainText("Added");
    await expect(friend.locator(".memberBill")).toHaveCount(2);
    await expect(friend.locator(".splitBill")).toContainText("Guest 1 (you)");
    await expect(friend.locator(".splitBill")).toContainText("hard limit");
    await expect(friend.getByText("Review group checkout")).toHaveCount(0);
    await expect(page.locator(".count")).toHaveText("2");
    await expect(page.locator(".choices")).toHaveCount(0);
    await page.getByText("Group", { exact: true }).click();
    await expect(page.locator(".memberBill")).toHaveCount(2);
    await page
      .locator(".splitBill")
      .screenshot({ path: "test-results/group29.png" });
    await page.getByText("Review group checkout").click();
    await page.getByRole("button", { name: /^Confirm order/ }).click();
    await expect(friend.getByText("Sharing closed or expired.")).toBeVisible();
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
    await expect(
      page.getByRole("button", { name: "Send message" }),
    ).toBeEnabled();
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

test("replacement reasoning and consent before checkout", async ({ page }) => {
  const send = async (message: string) => {
    const input = page.getByLabel("Message Genie");
    await input.fill(message);
    await page.getByRole("button", { name: "Send message" }).click();
  };
  await send("Order Mysore Masala Dosa");
  await expect(
    page.getByRole("button", { name: /^Confirm order/ }),
  ).toBeVisible();
  const old = await page.locator(".count").innerText();
  await send("Make it less spicy");
  await expect(page.getByText("Review replacement")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^Confirm order/ }),
  ).toHaveCount(0);
  await expect(page.locator(".count")).toHaveText(old);
  await page.getByRole("button", { name: "Why this one?" }).click();
  await expect(page.locator(".response").last()).toContainText(
    "Projected total",
  );
  await expect(page.getByText("Review replacement")).toBeVisible();
  await page.screenshot({ path: "test-results/phase19.png" });
  await page.getByText("Review replacement").click();
  await expect(
    page.getByRole("button", { name: /^Confirm order/ }),
  ).toBeVisible();
  await expect(page.locator(".track")).toHaveCount(0);
  await send("Keep everything under 500");
  await expect(page.locator(".response").last()).toContainText("499 INR");
  await expect(
    page.getByRole("button", { name: /^Confirm order/ }),
  ).toHaveCount(0);
});

test("compare meal plans and review the selected per-diner breakdown", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Plan meal" }).click();
  await page.getByLabel("Diners").selectOption("3");
  await page.getByLabel("Total budget (INR)").fill("1200");
  await page.getByLabel("Diet for diner 2").selectOption("jain");
  await page.locator(".mealForm summary").first().click();
  await page
    .locator(".mealForm")
    .getByLabel("peanut", { exact: true })
    .first()
    .check();
  await page.getByText("Compare meals", { exact: true }).click();
  const cards = page.locator(".mealGrid button");
  await expect(cards.nth(1)).toBeVisible({ timeout: 35000 });
  await expect(page.locator(".count")).toHaveText("0");
  await cards.nth(1).click();
  await expect(cards.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".portion")).toHaveCount(3);
  await expect(page.locator(".portion").nth(1)).toContainText("Jain");
  const price = await cards.nth(1).locator("b").innerText();
  await page.screenshot({ path: "test-results/meal-plans.png" });
  await page.getByRole("button", { name: "Review meal 2" }).click();
  await expect(page.locator(".count")).toHaveText("3");
  await expect(
    page.getByRole("button", { name: /^Confirm order/ }),
  ).toContainText(price);
  await expect(page.locator(".track")).toHaveCount(0);
});
test("mobile meal planner and unfunded group leave cart empty", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByRole("button", { name: "Plan meal" }).click();
  await page.getByLabel("Diners").selectOption("4");
  await page.getByLabel("Total budget (INR)").fill("10");
  await page.getByText("Compare meals", { exact: true }).click();
  await expect(page.locator(".response").last()).toContainText(
    "No single open restaurant",
  );
  await expect(page.locator(".mobileBag small")).toHaveText("0");
  await page.locator("textarea").fill("Plan a meal for 4 under 1000");
  await page.getByLabel("Send message").click();
  await expect(page.locator(".mealDetail")).toBeVisible({ timeout: 35000 });
  await expect(page.locator(".mealGrid button").first()).toBeInViewport();
  await page.screenshot({ path: "test-results/meal-phone.png" });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});

test("personal dashboard, saved menu dishes and reorder with review", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await page.getByLabel("Search menu").fill("masala dosa");
  await page.locator(".venue").first().click();
  await expect(page.locator(".venueHero")).toBeVisible();
  const first = page.locator(".menuTile").first();
  await expect(first).toContainText(/dosa/i);
  await expect(first.locator(".foodPhoto")).toHaveCSS(
    "background-image",
    /menu-0/,
  );
  const name = await first.locator(".name b").innerText();
  await first.locator(".love").click();
  await expect(first.locator(".love")).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: "test-results/venue21.png" });
  await page.reload();
  await expect(page.getByText("For now", { exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "For you" }).click();
  await page.getByRole("button", { name: "Favorites", exact: true }).click();
  await expect(page.locator(".dishTile h3")).toHaveText(name);
  await page.locator(".dishTile .primary").click();
  await page.getByText(/Review cart in chat/).click();
  await page.getByRole("button", { name: /^Confirm order/ }).click();
  await expect(page.locator(".track")).toBeVisible();
  await page.getByRole("button", { name: "For you" }).click();
  await page.getByText("Trending", { exact: true }).click();
  await expect(
    page.locator(".dishTile").filter({ hasText: name }).first(),
  ).toBeVisible();
  await page.getByText("Your picks", { exact: true }).click();
  await expect(page.locator(".dishTile").first()).toBeVisible();
  await page.screenshot({ path: "test-results/for-you.png" });
  await page.getByRole("button", { name: "Reorder", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /^Confirm order/ }),
  ).toBeVisible();
  await expect(page.locator(".item b")).toHaveText(name);
  await page.getByText("Not now", { exact: true }).click();
  await page.getByRole("button", { name: "My orders" }).click();
  await expect(page.locator(".history .row")).toHaveCount(1);
});
test("mobile bottom navigation and favorites", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByRole("button", { name: "For you" }).click();
  const nav = page.getByRole("navigation");
  expect((await nav.boundingBox())!.y).toBeGreaterThan(640);
  await page.locator(".dishTile .love").first().click();
  await expect(page.locator(".love[aria-pressed=true]").first()).toBeVisible();
  await page.screenshot({ path: "test-results/dashboard-mobile.png" });
  await page.getByText("Favorites", { exact: true }).click();
  await expect(page.locator(".dishTile")).toHaveCount(1);
  await page.locator(".love").click();
  await expect(page.getByText("No matching favorites yet")).toBeVisible();
  await page.getByRole("button", { name: "Genie chat", exact: true }).click();
  await expect(page.locator(".send")).toBeInViewport({ ratio: 1 });
});

test("Explain, inspect, verify, track and compare spending", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.getByRole("button", { name: /Masala dosa/ }).click();
  await expect(page.locator(".choices")).toBeVisible();
  await page.getByText("Why this match?", { exact: false }).click();
  await expect(page.locator(".thread")).toContainText("ranked options");
  await page.locator("summary").click();
  await expect(page.locator(".execution").first()).toContainText("ms");
  await expect(page.locator(".execution").last()).toContainText("Cart INR");
  await page.getByRole("button", { name: /Safety checks/ }).click();
  await expect(page.getByText("Listed allergens")).toBeVisible();
  await page.screenshot({ path: "test-results/inspector22.png" });
  await page.getByRole("button", { name: /^Confirm order/ }).click();
  await expect(page.locator(".now")).toHaveText("Order placed");
  await page.locator(".timeline button").nth(2).click();
  await expect(page.locator(".track")).toContainText("Upcoming");
  await expect(page.locator(".now")).toHaveText("Order placed");
  await button("For you").click();
  await page.getByRole("button", { name: /Genie spending/ }).click();
  await button("7 days").click();
  await expect(page.locator(".spending")).toContainText("Average order");
  await expect(page.locator(".meter")).toHaveCount(1);
  await page.screenshot({ path: "test-results/spending22.png" });
});

test("compact phone inspector, safety controls and spending report", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByRole("button", { name: /Masala dosa/ }).click();
  await expect(page.locator(".choices")).toBeVisible();
  await page.getByRole("button", { name: "Why this match?" }).click();
  await page.locator("summary").click();
  await expect(page.locator(".execution").last()).toContainText("Cart INR");
  await page.locator(".mobileBag").click();
  const checks = page
    .locator("dialog")
    .getByRole("button", { name: /Safety checks/ });
  await checks.click();
  expect((await checks.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await expect(page.locator("dialog .gate")).toHaveCount(5);
  await page.screenshot({ path: "test-results/safety23.png" });
  await page.getByLabel("Close", { exact: true }).click();
  await page.getByRole("button", { name: /^Confirm order/ }).click();
  await expect(page.locator(".thread")).toContainText(
    /order placed|placed your order/i,
  );
  await page.getByRole("button", { name: "For you" }).click();
  await page.getByRole("button", { name: "Genie spending insights" }).click();
  await page.getByRole("button", { name: "7 days" }).click();
  await expect(page.locator(".spendStats strong").nth(1)).toHaveText("1");
  await page.locator(".spendStats").scrollIntoViewIfNeeded();
  expect(
    await page
      .locator(".spending")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: "test-results/phone23.png" });
});

test("Hinglish builder preserves drafts and applies price and ETA without auto-ordering", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.locator("textarea").fill("existing");
  await page.locator(".buildOrder").click();
  await button("Hinglish").click();
  await page.getByLabel("Delivery within").selectOption("60");
  await page.getByLabel("Cart total under").fill("400");
  await expect(button("Use draft")).toBeDisabled();
  await page.getByLabel("Replace my unsent message").check();
  await page
    .locator(".builder")
    .screenshot({ path: "test-results/builder.png" });
  await button("Use draft").click();
  await expect(page.locator("textarea")).toHaveValue(
    "Mujhe masala dosa 400 rupaye se kam 60 minute mein chahiye",
  );
  await expect(page.locator(".mobileBag small")).toHaveText("0");
  const response = page.waitForResponse((r) => r.url().endsWith("/api/chat"));
  await button("Send message").click();
  await expect(page.locator(".choices")).toBeVisible();
  const stream = await (await response).text();
  expect(stream).toContain('"max_total":399');
  expect(stream).toContain('"max_eta":60');
});

test("ranked substitutes require selection and checkout consent", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Preferences");
  await page.getByLabel("Delivery city").selectOption("Pune");
  await click("Save preferences");
  await expect(page.locator(".city")).toHaveText("Pune");
  await page
    .locator("textarea")
    .fill("order 10 paneer biryanis for the office");
  await click("Send message");
  const cards = page.locator(".swapOption");
  await expect(cards.nth(1)).toBeVisible();
  await expect(page.locator(".mobileBag small")).toHaveText("0");
  await expect(page.locator(".substitutes")).toContainText(
    "compared with option 1",
  );
  await page
    .locator(".substitutes")
    .screenshot({ path: "test-results/ranked27.png" });
  const selected = (await cards.nth(1).locator("strong").innerText()).slice(3);
  await cards.nth(1).getByRole("button").click();
  await expect(page.locator(".response").last()).toContainText(selected);
  await expect(
    page.getByRole("button", { name: /^Confirm order/ }),
  ).toBeVisible();
  await expect(page.locator(".mobileBag small")).toHaveText("10");
  await click("Not now");
  await expect(page.locator(".response").last()).toContainText("unchanged");
});
test("dessert alternatives need permission to widen the search", async ({
  page,
}) => {
  await page.getByText("Preferences", { exact: true }).click();
  await page.getByLabel("Delivery city").selectOption("Mumbai");
  await page.getByText("Save preferences").click();
  await expect(page.locator(".city")).toHaveText("Mumbai");
  await page.locator("textarea").fill("a dessert under 150");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator(".swapOption")).toHaveCount(0);
  await page.getByRole("button", { name: /Compare other foods.*149/ }).click();
  await expect(page.locator(".swapOption").first()).toBeVisible();
  await page.getByText("Keep my cart unchanged").click();
  await expect(page.locator(".response").last()).toContainText("unchanged");
});
test("restaurant map radius and mobile menu handoff", async ({ page }) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Discover").click();
  await page.getByLabel("Sort results").selectOption("distance");
  await expect(page.locator(".venue").first()).toContainText("km");
  await button("Map").click();
  await expect(page.locator(".venuePin").first()).toBeVisible();
  await button("Next restaurant").click();
  await expect(page.locator(".geoCard small")).toContainText("2 /");
  await page.getByLabel("Delivery radius").selectOption("10");
  await expect(page.locator(".deliveryRing")).toBeAttached();
  await button("Fit all restaurants").click();
  await page.screenshot({ path: "test-results/map28.png" });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.locator(".venuePin[aria-pressed=true]").press("Enter");
  await page.locator(".geoPanel").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/phone28.png" });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button("View menu").click();
  await expect(page.locator(".menuTile").first()).toBeVisible();
  await button("Restaurants").click();
  await expect(page.locator(".streetMap")).toBeVisible();
  await button("List").click();
  await expect(page.getByLabel("Delivery radius")).toHaveValue("10");
});

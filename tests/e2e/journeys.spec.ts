import { expect, test } from "@playwright/test";
import { signIn, unique } from "./helpers";

test("find a player, filter, open the profile and change season", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Beyond The Game");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Players" }).click();
  await expect(page.getByRole("heading", { name: "Players", level: 1 })).toBeVisible();

  const first = page.locator("article h3").first();
  const name = (await first.textContent())!.trim();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await expect(page).toHaveURL(/q=/);
  await expect(page.locator("article h3").first()).toHaveText(name);

  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByLabel("Position").selectOption("FORWARD");
  await expect(page.getByRole("status").filter({ hasText: "32 players" })).toBeVisible();

  await page.locator("article h3 a").first().click();
  await expect(page).toHaveURL(/\/players\/[a-z-]+/);
  const season = page.getByLabel("Season", { exact: true });
  const value = await season.locator("option").nth(1).getAttribute("value");
  await season.selectOption(value!);
  await expect(page).toHaveURL(new RegExp(`season=${value}`));
  await expect(page.getByRole("heading", { name: /^Statistics: / })).not.toContainText("Career");

  // The table, the match log and the goals must all describe the chosen season.
  const goals = Number(await page.getByRole("row", { name: /^Goals \d/ }).getByRole("cell").first().textContent());
  await page.getByRole("link", { name: "Matches and goals" }).click();
  await expect(page.getByRole("region", { name: "Match log" }).or(page.getByText("No match log"))).toBeVisible();
  const scored = goals ? await page.getByRole("region", { name: "Goals", exact: true }).locator("tbody tr").count() : 0;
  expect(scored).toBe(goals);
});

test("the 3D card draws, flips and leaves no errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/players");
  await page.locator("article h3 a").first().click();
  const card = page.getByRole("img", { name: /^3D card for/ }).locator("canvas");
  await expect(card).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1_500);
  const front = await card.screenshot();
  await card.click();
  await page.waitForTimeout(1_500);
  expect(front.equals(await card.screenshot())).toBe(false);
  expect(errors).toEqual([]);
});

test("reduced motion keeps the flat card", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/players");
  await page.locator("article h3 a").first().click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForTimeout(1_000);
  await expect(page.locator("canvas")).toHaveCount(0);
  await context.close();
});

test("catalogue cards tilt without WebGL", async ({ page }) => {
  await page.goto("/players");
  const card = page.locator(".tilt").first();
  await card.hover({ position: { x: 20, y: 20 } });
  await expect(card).toHaveAttribute("data-active", "");
  expect(await card.evaluate((el) => el.style.getPropertyValue("--ry"))).toMatch(/^-/);
  await expect(page.locator("canvas")).toHaveCount(0);
});

test("compare two players through search", async ({ page }) => {
  await page.goto("/players?position=FORWARD");
  const names = await page.locator("article h3").allTextContents();
  await page.goto("/compare");
  for (const name of names.slice(0, 2)) {
    await page.getByRole("combobox", { name: "Add a player to compare" }).fill(name.trim());
    await page.getByRole("option", { name: name.trim() }).first().click();
    await expect(page.getByRole("button", { name: `Remove ${name.trim()}` })).toBeVisible();
  }
  await expect(page.getByRole("region", { name: "Player comparison" })).toContainText("per 90");
  await expect(page.getByRole("img", { name: /^Percentile radar/ })).toBeVisible();
});

test("watch a player, then find them on the watchlist", async ({ page }) => {
  await signIn(page, unique("fan"), "/players");
  const card = page.locator("article").first();
  const name = (await card.locator("h3").textContent())!.trim();
  await card.getByRole("button", { name: `Watch ${name}` }).click();
  await expect(page.getByText(`${name} added to your watchlist.`)).toBeVisible();
  await page.goto("/watchlist");
  await expect(page.locator("article h3")).toHaveText([name]);
});

test("open the replayed match and read its events", async ({ page }) => {
  await page.goto("/live");
  await expect(page.getByText("No live score provider is connected")).toBeVisible();
  await page.getByRole("link", { name: /Replay, not live/ }).first().click();
  await expect(page.getByText(/Replay, 62'/)).toBeVisible();
  await expect(page.getByText(/It is not live football/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Match events" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Starting eleven" })).toHaveCount(2);
});

test("a finished match without coordinates says so", async ({ page }) => {
  await page.goto("/competitions/demo-league?tab=results");
  await page.getByRole("main").locator('a[href^="/matches/"]').first().click();
  await expect(page.getByText(/^No location data for/)).toBeVisible();
  await expect(page.getByText("Demo data").first()).toBeVisible();
});

test("post, react, vote and reply", async ({ page }) => {
  await signIn(page, unique("poster"), "/community");
  const text = `The derby decided it, ${unique("take ")}`;
  await page.getByLabel("Your post").fill(text);
  await page.getByRole("button", { name: "Post", exact: true }).click();
  const post = page.locator("article").filter({ hasText: text });
  await expect(post).toBeVisible();
  await post.getByRole("button", { name: /^Fire/ }).click();
  await expect(post.getByRole("button", { name: "Fire, 1" })).toHaveAttribute("aria-pressed", "true");
  await post.getByRole("link", { name: "Reply" }).click();
  await page.getByLabel("Your reply").fill("<img src=x onerror=alert(1)> agreed");
  await page.getByRole("button", { name: "Reply", exact: true }).click();
  // Markup is shown as typed, never run.
  await expect(page.getByText("<img src=x onerror=alert(1)> agreed")).toBeVisible();

  await page.goto("/community");
  await page.getByRole("radio", { name: "Poll" }).click();
  const question = `Who wins the league? ${unique("q")}`;
  await page.getByLabel("Question").fill(question);
  await page.getByLabel("Option 1").fill("Ember Hill");
  await page.getByLabel("Option 2").fill("Copper Vale");
  await page.getByRole("button", { name: "Post", exact: true }).click();
  const poll = page.locator("article").filter({ hasText: question });
  await poll.getByRole("button", { name: "Copper Vale" }).click();
  await expect(poll.getByText("100%")).toBeVisible();
});

test("build a fantasy team and start a league", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, unique("boss"), "/fantasy");
  for (const [position, count] of [["goalkeeper", 2], ["defender", 5], ["midfielder", 5], ["forward", 3]] as const) {
    for (let i = 0; i < count; i++) {
      await page.getByRole("button", { name: `Add a ${position}` }).first().click();
      const dialog = page.getByRole("dialog");
      // From the cheap end, so the budget always holds. Full clubs are disabled.
      await dialog.locator("li button:enabled").last().click();
      await expect(dialog).toBeHidden();
    }
  }
  const save = page.getByRole("button", { name: "Enter team" });
  await expect(save).toBeDisabled();
  await page.getByLabel("Team name").fill("Playwright Rovers");
  await save.click();
  await expect(page.getByText("Your team is in.")).toBeVisible();
  await page.getByLabel("Formation").selectOption("3-5-2");
  await page.getByRole("button", { name: "Save team" }).click();
  await expect(page.getByText(/^Saved for gameweek/)).toBeVisible();
  await page.getByRole("link", { name: "Leagues" }).click();
  await page.getByLabel("League name").fill("Office league");
  await page.getByRole("button", { name: "Start league" }).click();
  await expect(page.getByRole("link", { name: "Office league" })).toBeVisible();
});

test("signed-out, missing and empty states", async ({ page }) => {
  await page.goto("/watchlist");
  await expect(page.getByRole("main").getByRole("link", { name: "Sign in" })).toBeVisible();
  expect((await page.goto("/players/nobody-at-all"))?.status()).toBe(404);
  await expect(page.getByText("That page is out of play")).toBeVisible();
  await page.goto("/players?q=zzzzqqq");
  await expect(page.getByText("No players match")).toBeVisible();
  expect((await page.goto("/admin/moderation"))?.status()).toBe(404);
});

test("the footer names its developer", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(footer).toContainText("Built with passion for the beautiful game.");
  await expect(footer).toContainText("© 2026 Footlander. All rights reserved.");
  await expect(footer.getByRole("link", { name: "Designed & developed by Ayush Srivastava." })).toHaveAttribute("href", "https://ayushsrivastava.dev");
  for (const [label, href] of [["GitHub", "https://github.com/axxyushh"], ["LinkedIn", "https://linkedin.com/in/ayush-srivastava-279a64287"], ["Instagram", "https://instagram.com/axxyushh"], ["Medium", "https://medium.com/@flamedeveloper2021"]]) {
    await expect(footer.getByRole("link", { name: `Ayush Srivastava on ${label}` })).toHaveAttribute("href", href!);
  }
});

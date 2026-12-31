import { expect, test } from "@playwright/test";

test("every section is reachable by touch", async ({ page }) => {
  await page.goto("/");
  const bar = page.getByRole("navigation", { name: "Main" });
  await bar.getByRole("link", { name: "Players" }).tap();
  await expect(page.getByRole("heading", { name: "Players", level: 1 })).toBeVisible();
  await bar.getByRole("button", { name: "Menu" }).tap();
  const menu = page.getByRole("navigation", { name: "All sections" });
  await expect(menu.getByRole("link")).toHaveCount(14);
  await menu.getByRole("link", { name: "Transfers" }).tap();
  await expect(page.getByRole("heading", { name: "Transfers", level: 1 })).toBeVisible();
  await expect(menu).toBeHidden();
});

test("filters work in a sheet", async ({ page }) => {
  await page.goto("/players");
  await page.getByRole("button", { name: "Filters" }).tap();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Position").selectOption("GOALKEEPER");
  await sheet.getByRole("button", { name: "Show 16 players" }).tap();
  await expect(sheet).toBeHidden();
  await expect(page.locator("article").first()).toContainText("Goalkeeper");
});

test("controls are big enough to tap", async ({ page }) => {
  for (const path of ["/", "/players", "/live", "/fantasy", "/community"]) {
    await page.goto(path);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("main button, header button, nav a, main select, main input:not([type=checkbox])")]
        .filter((el) => el.offsetParent && !el.closest("footer") && !el.closest(".sr-only"))
        .map((el) => ({ box: el.getBoundingClientRect(), text: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40) }))
        .filter(({ box }) => box.height < 40)
        .map(({ box, text }) => `${text} ${Math.round(box.height)}px`),
    );
    expect.soft(small, path).toEqual([]);
  }
});

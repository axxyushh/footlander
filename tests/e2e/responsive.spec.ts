import { expect, test } from "./helpers";

const WIDTHS = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920];
const PAGES = ["/", "/live", "/competitions", "/competitions/demo-league", "/competitions/demo-league?tab=stats", "/teams", "/teams/ember-hill", "/teams/ember-hill?tab=about", "/teams/ember-hill?tab=squad", "/players", "/compare", "/analytics", "/goals", "/transfers", "/community", "/fantasy", "/fantasy?tab=rules", "/watchlist", "/notifications", "/profile", "/settings", "/data-sources"];

for (const width of WIDTHS) {
  test(`nothing overflows at ${width}px`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/players");
    const player = await page.locator("article h3 a").first().getAttribute("href");
    const second = await page.locator("article h3 a").nth(1).getAttribute("href");
    await page.goto("/live");
    const match = await page.locator('main a[href^="/matches/"]').first().getAttribute("href");
    const slug = (h: string | null) => h!.split("/").at(-1);
    for (const path of [...PAGES, player!, `${player}?tab=pitch`, `${player}?tab=matches`, `${player}?tab=career`, match!, `/compare?players=${slug(player)},${slug(second)}`]) {
      await page.goto(path);
      const report = await page.evaluate(() => {
        const limit = document.documentElement.clientWidth;
        const outside = [...document.querySelectorAll("main *, header *, footer *")].filter((el) => {
          const box = el.getBoundingClientRect();
          if (box.width === 0 || box.right <= limit + 1) return false;
          // Content inside its own scroll area, or clipped on purpose, is fine.
          for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX) && p !== document.body) return false;
          return !el.closest("[data-radix-popper-content-wrapper], .sr-only");
        });
        return { scroll: document.documentElement.scrollWidth - limit, outside: outside.slice(0, 3).map((e) => `${e.tagName}.${String(e.className).slice(0, 80)}`) };
      });
      expect.soft(report, `${path} at ${width}px`).toEqual({ scroll: 0, outside: [] });
    }
  });
}

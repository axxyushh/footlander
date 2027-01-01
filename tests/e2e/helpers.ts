import { test as base, type Page } from "@playwright/test";

export { expect } from "@playwright/test";

export const unique = (prefix: string) => `${prefix}${Math.random().toString(36).slice(2, 8)}`;

export async function signIn(page: Page, name: string, next = "/") {
  await page.context().clearCookies();
  await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => u.pathname === next.split("?")[0]);
}

/** Most of the site needs an account, so tests start signed in. `test.use({ member: false })` starts as a visitor. */
export const test = base.extend<{ member: boolean; account: void }>({
  member: [true, { option: true }],
  account: [
    async ({ member, context, baseURL }, run) => {
      if (member) await context.request.post("/api/v1/dev-session", { data: { name: unique("reader") }, headers: { origin: baseURL! } });
      await run();
    },
    { auto: true },
  ],
});

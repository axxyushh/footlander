import type { Page } from "@playwright/test";

export async function signIn(page: Page, name: string, next = "/") {
  await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => u.pathname === next.split("?")[0]);
}

export const unique = (prefix: string) => `${prefix}${Math.random().toString(36).slice(2, 8)}`;

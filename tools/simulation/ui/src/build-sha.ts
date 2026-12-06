import { expect, type Page } from "@playwright/test";

export async function assertBuildSha(
  page: Page,
  expectedSha: string,
  options?: { timeout: number },
): Promise<void> {
  await expect.poll(
    () => page.evaluate(() => document.querySelector("#root")?.getAttribute("data-build-sha") ?? "<missing>"),
    { ...options, message: "Served SPA build SHA must match the capture checkout" },
  ).toBe(expectedSha);
}

import { expect, test } from "@playwright/test"

import { gradientPng } from "./png"

test("app shell renders with seeded models", async ({ page }) => {
  await page.goto("./")
  await expect(
    page.getByRole("heading", { name: "What should we classify?" })
  ).toBeVisible()
  await page.getByRole("link", { name: "Models" }).click()
  for (const name of [
    "Falconsai NSFW (int8)",
    "AdamCodd ViT NSFW (int8)",
    "Toxic BERT (int8)",
    "DistilBERT SST-2 sentiment (int8)",
  ]) {
    await expect(page.getByText(name, { exact: true })).toBeVisible()
  }
})

test("page is cross-origin isolated for multi-threaded WASM", async ({
  page,
}) => {
  await page.goto("./")
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true)
})

test("classifies an image with Falconsai NSFW int8 entirely in the browser", async ({
  page,
}) => {
  await page.goto("./")
  await page.locator('input[type="file"][accept="image/*"]').setInputFiles({
    name: "landscape.png",
    mimeType: "image/png",
    buffer: gradientPng(),
  })
  await expect(page.getByRole("img", { name: "landscape.png" })).toBeVisible()
  await page.getByRole("button", { name: "Send" }).click()

  await expect(page).toHaveURL(/#\/c\//)
  // Chat title in the sidebar comes from the first input.
  await expect(page.getByRole("link", { name: "landscape.png" })).toBeVisible()

  const card = page
    .locator('[data-slot="card"]')
    .filter({ hasText: "Falconsai NSFW (int8)" })
  // Both labels are scored and a latency badge appears once inference finishes.
  await expect(card.getByText("normal", { exact: true }).first()).toBeVisible()
  await expect(card.getByText("nsfw", { exact: true })).toBeVisible()
  await expect(card.getByText(/^\d+(\.\d+)? (ms|s)$/).first()).toBeVisible()
  await expect(card.getByText("int8", { exact: true })).toBeVisible()
})

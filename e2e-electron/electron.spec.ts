import { _electron as electron, expect, test } from "@playwright/test"

import { gradientPng } from "../e2e/png"

// Runs against the production renderer served over the app:// protocol.
// Requires `npm run build:electron` first.
test("desktop app boots, is cross-origin isolated, and classifies offline-bundled WASM", async () => {
  const app = await electron.launch({ args: ["."] })
  try {
    const page = await app.firstWindow()
    await expect(
      page.getByRole("heading", { name: "What should we classify?" })
    ).toBeVisible()
    expect(page.url()).toMatch(/^app:\/\/bundle\//)
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(true)
    expect(await page.evaluate(() => window.desktop?.platform)).toBe(
      process.platform
    )

    await page.locator('input[type="file"][accept="image/*"]').setInputFiles({
      name: "landscape.png",
      mimeType: "image/png",
      buffer: gradientPng(),
    })
    await page.getByRole("button", { name: "Send" }).click()
    const card = page
      .locator('[data-slot="card"]')
      .filter({ hasText: "Falconsai NSFW (int8)" })
    await expect(card.getByText("int8", { exact: true })).toBeVisible({
      timeout: 120_000,
    })
    await expect(card.getByText("nsfw", { exact: true })).toBeVisible()
  } finally {
    await app.close()
  }
})

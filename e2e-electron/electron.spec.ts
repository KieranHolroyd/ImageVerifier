import { expect, test } from "@playwright/test"

import { gradientPng, noisePng } from "../e2e/png"
import { withApp } from "./launch"

// Runs against the production renderer served over the app:// protocol.
// Requires `npm run build:electron` first.
test("desktop app boots, is cross-origin isolated, and verifies an image with bundled WASM", async () => {
  await withApp(async (page) => {
    await expect(
      page.getByRole("heading", { name: "Verify images" })
    ).toBeVisible()
    expect(page.url()).toMatch(/^app:\/\/bundle\//)
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(true)
    expect(await page.evaluate(() => window.desktop?.platform)).toBe(
      process.platform
    )

    await page.locator('input[type="file"][accept="image/*"]').setInputFiles([
      { name: "landscape.png", mimeType: "image/png", buffer: gradientPng() },
      { name: "noise.png", mimeType: "image/png", buffer: noisePng() },
    ])
    await page.getByRole("button", { name: "Verify 2 images" }).click()
    const card = page.getByRole("article", { name: "landscape.png" })
    await expect(card.locator("[data-verdict]").first()).toHaveAttribute(
      "data-verdict",
      /^(pass|review|fail)$/,
      { timeout: 120_000 }
    )
    await expect(card.getByText(/^nsfw \d+%$/)).toBeVisible()

    // Different images must score differently. (A broken GPU canvas readback
    // once fed every image to the model as a black square.)
    const risk = (name: string) =>
      page
        .getByRole("article", { name })
        .getByText(/^artificial \d+%$/)
        .textContent({ timeout: 120_000 })
    expect(await risk("landscape.png")).not.toBe(await risk("noise.png"))
  })
})

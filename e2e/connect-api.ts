import { expect, type Page } from "@playwright/test"

import { MOCK_KEY } from "./mock-api"
import { gradientPng, noisePng } from "./png"

/** Connect the mock API as a detector, then verify two images with it. */
export async function connectAndVerifyWithApi(page: Page, endpoint: string) {
  await page.getByRole("link", { name: "Models" }).click()
  await page.getByRole("button", { name: "Connect an API" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("combobox", { name: "Provider" }).click()
  await page.getByRole("option", { name: "Custom HTTP API" }).click()
  await dialog.getByLabel("Display name").fill("Mock detector")
  await dialog.getByLabel("Endpoint URL").fill(endpoint)

  // A wrong key surfaces the API's own error.
  await dialog.getByLabel(/API key/).fill("wrong")
  await dialog.getByRole("button", { name: "Test", exact: true }).click()
  await expect(dialog.getByText(/401.*Invalid API key/)).toBeVisible()

  await dialog.getByLabel(/API key/).fill(MOCK_KEY)
  await dialog.getByRole("button", { name: "Test", exact: true }).click()
  await expect(dialog.getByTestId("api-test-result")).toContainText("fake")
  await dialog.getByRole("button", { name: "Add detector" }).click()
  await expect(dialog).toBeHidden()

  await expect(
    page.getByRole("button", { name: "Delete Mock detector" })
  ).toBeVisible()

  await page.getByRole("link", { name: "New verification" }).click()
  await page.getByRole("switch", { name: "Enable Mock detector" }).click()
  await page.locator('input[type="file"][accept="image/*"]').setInputFiles([
    { name: "landscape.png", mimeType: "image/png", buffer: gradientPng() },
    { name: "noise.png", mimeType: "image/png", buffer: noisePng() },
  ])
  await page.getByRole("button", { name: "Verify 2 images" }).click()
  const score = (name: string) =>
    page
      .getByRole("article", { name })
      .getByText(/^fake \d+%$/)
      .textContent({ timeout: 120_000 })
  const [a, b] = [await score("landscape.png"), await score("noise.png")]
  expect(a).not.toBe(b)
}

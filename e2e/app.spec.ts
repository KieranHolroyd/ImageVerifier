import { expect, test } from "@playwright/test"

import { gradientPng, noisePng } from "./png"

test("app shell renders with seeded verification models", async ({ page }) => {
  await page.goto("./")
  await expect(
    page.getByRole("heading", { name: "Verify images" })
  ).toBeVisible()
  await page.getByRole("link", { name: "Models" }).click()
  for (const name of [
    "Falconsai NSFW",
    "AdamCodd ViT NSFW",
    "SMOGY AI-image detector",
    "Deepfake detector v2",
  ]) {
    await expect(page.getByText(name, { exact: true })).toBeVisible()
  }
  await expect(
    page.getByRole("heading", { name: "Content safety" })
  ).toBeVisible()
  await expect(
    page.getByRole("heading", { name: "Authenticity" })
  ).toBeVisible()
})

test("page is cross-origin isolated for multi-threaded WASM", async ({
  page,
}) => {
  await page.goto("./")
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true)
})

test("verifies an image against safety and authenticity checks in the browser", async ({
  page,
}) => {
  await page.goto("./")
  await page.locator('input[type="file"][accept="image/*"]').setInputFiles({
    name: "landscape.png",
    mimeType: "image/png",
    buffer: gradientPng(),
  })
  await expect(page.getByRole("img", { name: "landscape.png" })).toBeVisible()
  await page.getByRole("button", { name: "Verify image" }).click()

  await expect(page).toHaveURL(/#\/c\//)
  // The verification is titled after the first image in the sidebar.
  await expect(page.getByRole("link", { name: "landscape.png" })).toBeVisible()

  const card = page.getByRole("article", { name: "landscape.png" })
  await expect(card.getByText("Falconsai NSFW")).toBeVisible()
  await expect(card.getByText("SMOGY AI-image detector")).toBeVisible()
  // Both checks finish and the image gets a final verdict.
  await expect(card.locator("[data-verdict]").first()).toHaveAttribute(
    "data-verdict",
    /^(pass|review|fail)$/,
    { timeout: 120_000 }
  )
  await expect(card.getByText(/^nsfw \d+%$/)).toBeVisible()

  // The detail sheet shows every check with label scores and timings.
  await card.getByRole("button", { name: "Open landscape.png" }).click()
  const sheet = page.getByRole("dialog")
  const falconsai = sheet
    .locator('[data-slot="card"]')
    .filter({ hasText: "Falconsai NSFW" })
  await expect(falconsai.getByText("normal", { exact: true })).toBeVisible()
  await expect(
    falconsai.getByText(/^\d+(\.\d+)? (ms|s)$/).first()
  ).toBeVisible()
  await expect(falconsai.getByText("int8", { exact: true })).toBeVisible()
  await expect(
    sheet.locator('[data-slot="card"]').filter({ hasText: "artificial" })
  ).toBeVisible()
})

test("enables and disables detectors, and backfills earlier images", async ({
  page,
}) => {
  await page.goto("./")
  const smogy = page.getByRole("switch", {
    name: "Enable SMOGY AI-image detector",
  })
  await expect(smogy).toBeChecked()
  await smogy.click()
  await expect(smogy).not.toBeChecked()
  await expect(page.getByText("1 of 4 enabled")).toBeVisible()

  await page.locator('input[type="file"][accept="image/*"]').setInputFiles({
    name: "landscape.png",
    mimeType: "image/png",
    buffer: gradientPng(),
  })
  await page.getByRole("button", { name: "Verify image" }).click()
  const card = page.getByRole("article", { name: "landscape.png" })
  await expect(card.getByText(/^nsfw \d+%$/)).toBeVisible()
  await expect(card.getByText("SMOGY AI-image detector")).toHaveCount(0)

  // Turn the detector back on for this verification only.
  await page.getByRole("button", { name: "Select detectors" }).click()
  await page.getByRole("option", { name: /SMOGY AI-image detector/ }).click()
  await page.keyboard.press("Escape")
  await expect(
    page.getByText("SMOGY AI-image detector hasn't run on 1 earlier image")
  ).toBeVisible()
  await page.getByRole("button", { name: "Run now" }).click()
  await expect(card.getByText(/^artificial \d+%$/)).toBeVisible()
  await expect(page.getByText(/hasn't run on/)).toHaveCount(0)

  // Re-run: turn the safety detector off for this verification and redo
  // everything; only the remaining detector's result is left.
  await page.getByRole("button", { name: "Select detectors" }).click()
  await page.getByRole("option", { name: /Falconsai NSFW/ }).click()
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Re-run all" }).click()
  await expect(card.getByText(/^artificial \d+%$/)).toBeVisible()
  await expect(card.getByText("Falconsai NSFW")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Re-run all" })).toBeEnabled()

  // The home page default is still off.
  await page.getByRole("link", { name: "New verification" }).click()
  await expect(smogy).not.toBeChecked()

  // The Models page switch controls the same setting.
  await page.getByRole("link", { name: "Models" }).click()
  await page.locator("#enabled-smogy-ai-image-int8").click()
  await page.getByRole("link", { name: "New verification" }).click()
  await expect(smogy).toBeChecked()
})

test("the whole window is a drop target", async ({ page }) => {
  await page.goto("./#/models")
  const drop = async (name: string, png: Buffer) => {
    const dt = await page.evaluateHandle(
      ({ name, b64 }) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
        const dt = new DataTransfer()
        dt.items.add(new File([bytes], name, { type: "image/png" }))
        return dt
      },
      { name, b64: png.toString("base64") }
    )
    await page.dispatchEvent("body", "dragenter", { dataTransfer: dt })
    await expect(page.getByTestId("window-drop")).toHaveAttribute(
      "aria-hidden",
      "false"
    )
    await page.dispatchEvent("body", "drop", { dataTransfer: dt })
    await expect(page.getByTestId("window-drop")).toHaveAttribute(
      "aria-hidden",
      "true"
    )
  }

  // Off the verify pages, a drop starts a new verification.
  await drop("dropped.png", gradientPng())
  await expect(page).toHaveURL(/#\/c\//)
  const url = page.url()
  await expect(
    page.getByRole("article", { name: "dropped.png" }).getByText(/^nsfw \d+%$/)
  ).toBeVisible()

  // On a verification, a drop adds to it.
  await drop("noise.png", noisePng())
  await expect(
    page.getByRole("article", { name: "noise.png" }).getByText(/^nsfw \d+%$/)
  ).toBeVisible()
  expect(page.url()).toBe(url)
})

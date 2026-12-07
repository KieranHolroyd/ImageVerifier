import { expect, test } from "@playwright/test"

import { gradientPng } from "../e2e/png"
import { withApp } from "./launch"

// Installs PyTorch (GBs; fast when uv's cache is warm) and downloads models,
// so it only runs when asked: PYTHON_E2E=1 npm run test:e2e:electron
test.skip(!process.env.PYTHON_E2E, "set PYTHON_E2E=1 to run")

test("installs the Python runtime and verifies with PyTorch-only models", async () => {
  test.setTimeout(30 * 60_000)
  await withApp(
    async (page) => {
      await page.getByRole("link", { name: "Policy & settings" }).click()
      await page.getByRole("button", { name: "Install", exact: true }).click()
      await expect(page.getByTestId("python-state")).toHaveText("Running", {
        timeout: 25 * 60_000,
      })

      await page.getByRole("link", { name: "Models" }).click()
      for (const repo of [
        "Marqo/nsfw-image-detection-384", // timm
        "Ateeqq/ai-vs-human-image-detector", // Transformers SigLIP, no ONNX
      ]) {
        await page
          .getByRole("button", { name: "Add from Hugging Face" })
          .click()
        const dialog = page.getByRole("dialog")
        await dialog.getByPlaceholder(/Search image classifiers/).fill(repo)
        await dialog.getByPlaceholder(/Search image classifiers/).press("Enter")
        await expect(dialog.getByRole("combobox").first()).toHaveText(
          "Python (PyTorch)"
        )
        await dialog.getByRole("button", { name: "Add model" }).click()
        await expect(dialog).toBeHidden()
      }

      await page.getByRole("link", { name: "New verification" }).click()
      for (const name of [
        "nsfw-image-detection-384",
        "ai-vs-human-image-detector",
      ])
        await page.getByRole("switch", { name: `Enable ${name}` }).click()
      await page.locator('input[type="file"][accept="image/*"]').setInputFiles({
        name: "landscape.png",
        mimeType: "image/png",
        buffer: gradientPng(),
      })
      await page.getByRole("button", { name: "Verify image" }).click()
      const card = page.getByRole("article", { name: "landscape.png" })
      await expect(card.getByText(/^NSFW \d+%$/)).toBeVisible({
        timeout: 10 * 60_000,
      })
      await expect(card.getByText(/^ai \d+%$/)).toBeVisible({
        timeout: 10 * 60_000,
      })
    },
    { onHomeDisk: true }
  )
})

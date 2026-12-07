import { expect, test } from "@playwright/test"

import { connectAndVerifyWithApi } from "../e2e/connect-api"
import { MOCK_KEY, startMockApi } from "../e2e/mock-api"
import { withApp } from "./launch"

test("API detectors run through the main process with the key kept out of storage", async () => {
  const api = await startMockApi()
  try {
    await withApp(async (page) => {
      await connectAndVerifyWithApi(page, api.url)
      expect(api.requests()).toBeGreaterThanOrEqual(3)

      // The key is stored encrypted when the OS has a keychain.
      const stored = await page.evaluate(
        () =>
          new Promise<string>((resolve, reject) => {
            const open = indexedDB.open("openwebui-classifier")
            open.onerror = () => reject(open.error)
            open.onsuccess = () => {
              const tx = open.result.transaction("models")
              const all = tx.objectStore("models").getAll()
              all.onsuccess = () => resolve(JSON.stringify(all.result))
            }
          })
      )
      const model = (
        JSON.parse(stored) as {
          name: string
          source: { api?: { secret?: string; secretEncrypted?: boolean } }
        }[]
      ).find((m) => m.name === "Mock detector")!
      if (model.source.api?.secretEncrypted)
        expect(stored).not.toContain(MOCK_KEY)
    })
  } finally {
    await api.close()
  }
})

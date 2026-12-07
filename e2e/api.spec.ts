import { test } from "@playwright/test"

import { connectAndVerifyWithApi } from "./connect-api"
import { startMockApi } from "./mock-api"

test("connects an external API as a detector and verifies with it", async ({
  page,
}) => {
  const api = await startMockApi()
  try {
    await page.goto("./")
    await connectAndVerifyWithApi(page, api.url)
  } finally {
    await api.close()
  }
})

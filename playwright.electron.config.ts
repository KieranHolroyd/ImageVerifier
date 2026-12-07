import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "e2e-electron",
  timeout: 180_000,
  // One app at a time: windows a tiling/Wayland compositor doesn't show stop
  // producing frames, so Playwright never sees their elements as stable.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { trace: "retain-on-failure" },
})

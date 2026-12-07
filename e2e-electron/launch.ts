import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { _electron as electron, type Page } from "@playwright/test"

/**
 * Launch the built desktop app on a throwaway profile, so runs never touch
 * the real app's history, settings or Python runtime.
 *
 * `onHomeDisk` puts the profile inside the repo instead of the temp dir: uv
 * hard-links packages from its cache only within one filesystem, and copying
 * PyTorch's GPU libraries into a tmpfs /tmp is slow and can exhaust it.
 */
export async function withApp(
  run: (page: Page) => Promise<void>,
  { onHomeDisk = false } = {}
) {
  const base = onHomeDisk ? path.resolve(".e2e-profiles") : tmpdir()
  mkdirSync(base, { recursive: true })
  const profile = mkdtempSync(path.join(base, "image-verifier-e2e-"))
  const app = await electron.launch({
    args: [".", `--user-data-dir=${profile}`],
  })
  try {
    await run(await app.firstWindow())
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
}

// Usage:
//   node scripts/electron.mjs build   → compile electron/*.ts to dist-electron/
//   node scripts/electron.mjs dev     → Vite dev server + Electron pointed at it
import { spawn } from "node:child_process"
import { createRequire } from "node:module"
import { build } from "esbuild"

const mode = process.argv[2] ?? "build"

async function buildMain() {
  await build({
    entryPoints: ["electron/main.ts", "electron/preload.ts"],
    outdir: "dist-electron",
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    outExtension: { ".js": ".cjs" },
    external: ["electron"],
    sourcemap: mode === "dev" ? "inline" : false,
    logLevel: "info",
  })
}

await buildMain()

if (mode === "dev") {
  const { createServer } = await import("vite")
  const server = await createServer()
  await server.listen()
  const url = server.resolvedUrls?.local[0]
  if (!url) throw new Error("Vite dev server did not report a URL")
  server.printUrls()

  const electronPath = createRequire(import.meta.url)("electron")
  const child = spawn(electronPath, ["."], {
    stdio: "inherit",
    env: { ...process.env, VITE_DEV_SERVER_URL: url },
  })
  child.on("exit", async (code) => {
    await server.close()
    process.exit(code ?? 0)
  })
}

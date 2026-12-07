/// <reference types="vitest/config" />
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import { tanstackRouter } from "@tanstack/router-plugin/vite"
import react from "@vitejs/plugin-react"
import { defaultClientConditions, defineConfig, type Plugin } from "vite"

/**
 * Cross-origin isolation enables SharedArrayBuffer, which ONNX Runtime Web
 * needs for multi-threaded WASM. Electron's app:// handler sets the same headers.
 */
const isolationHeaders = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
}

/**
 * Serve/emit the ONNX Runtime WASM binaries from our own origin instead of
 * jsDelivr, so the app works offline (Electron) and the version always matches
 * the one transformers.js was built against.
 */
function onnxRuntimeAssets(): Plugin {
  const requireFromTransformers = createRequire(
    createRequire(import.meta.url).resolve("@huggingface/transformers")
  )
  const distDir = dirname(requireFromTransformers.resolve("onnxruntime-web"))
  const files = [
    "ort-wasm-simd-threaded.asyncify.mjs",
    "ort-wasm-simd-threaded.asyncify.wasm",
  ]
  return {
    name: "onnxruntime-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split("?")[0].replace(/^.*\/ort\//, "")
        if (!req.url?.includes("/ort/") || !name || !files.includes(name))
          return next()
        res.setHeader(
          "Content-Type",
          name.endsWith(".wasm") ? "application/wasm" : "text/javascript"
        )
        res.setHeader("Cross-Origin-Resource-Policy", "same-origin")
        res.end(readFileSync(join(distDir, name)))
      })
    },
    generateBundle() {
      for (const name of files) {
        this.emitFile({
          type: "asset",
          fileName: `ort/${name}`,
          source: readFileSync(join(distDir, name)),
        })
      }
    },
  }
}

const { version } = JSON.parse(readFileSync("package.json", "utf8")) as {
  version: string
}

// https://vite.dev/config/
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  // Relative base: the same build runs from GitHub Pages sub-paths and Electron.
  base: "./",
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    onnxRuntimeAssets(),
  ],
  resolve: {
    // Use ORT's build without an embedded .wasm; we serve the binaries ourselves.
    conditions: ["onnxruntime-web-use-extern-wasm", ...defaultClientConditions],
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@huggingface/transformers"] },
  server: { headers: isolationHeaders },
  preview: { headers: isolationHeaders },
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
})

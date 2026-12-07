import {
  app,
  BrowserWindow,
  ipcMain,
  net,
  protocol,
  safeStorage,
  session,
  shell,
  type IpcMainInvokeEvent,
} from "electron"
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"

import type {
  ApiRequest,
  ApiResponse,
  PythonAccelerator,
  PythonEvent,
} from "../src/lib/desktop-api"
import { PythonRuntime } from "./python-runtime"

/**
 * The renderer is the same Vite build that ships to the web. It is served from
 * a privileged `app://` scheme (rather than file://) so that it is a secure
 * context with a real origin: IndexedDB, Cache Storage, module workers and
 * WASM all behave exactly like they do in a browser.
 */
const SCHEME = "app"
const HOST = "bundle"
const DIST = path.join(__dirname, "../dist")
const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL

/**
 * WebGPU on Linux: Chromium ships with WebGPU blocklisted and Vulkan off there,
 * so `navigator.gpu.requestAdapter()` resolves to null (or, with only
 * --enable-unsafe-webgpu, to the SwiftShader CPU emulator). Enabling Vulkan
 * lets Dawn find the real GPU (Mesa RADV, NVIDIA, Intel ANV). Windows (D3D12)
 * and macOS (Metal) already expose WebGPU by default and need nothing here.
 *
 * Vulkan is only turned on under Wayland: on X11 it finds no adapter and drops
 * GPU compositing to software. Set IMAGE_VERIFIER_VULKAN=1 to force it (or =0
 * to disable it). Must run before the app is ready.
 */
if (process.platform === "linux") {
  const ozone = app.commandLine.getSwitchValue("ozone-platform")
  const wayland = ozone ? ozone === "wayland" : !!process.env.WAYLAND_DISPLAY
  const force = process.env.IMAGE_VERIFIER_VULKAN
  if (force === "1" || (force !== "0" && wayland)) {
    app.commandLine.appendSwitch("enable-unsafe-webgpu")
    app.commandLine.appendSwitch("enable-features", "Vulkan")
    // With Vulkan on, GPU-accelerated 2D canvas reads back as all zeros, and
    // transformers.js decodes/resizes every image through getImageData: every
    // image would reach the model as a black square. Keep 2D canvas on the CPU.
    app.commandLine.appendSwitch("disable-accelerated-2d-canvas")
  }
}

/** Data folder names used before the app was renamed to Image Verifier. */
const LEGACY_NAMES = ["Classifier UI", "openwebui-classifier"]

/** Whether a Chromium profile folder is in use by a running app. */
function profileInUse(dir: string) {
  try {
    // SingletonLock is a symlink to "<host>-<pid>" on Linux and macOS.
    const pid = Number(
      fs.readlinkSync(path.join(dir, "SingletonLock")).split("-").pop()
    )
    if (!pid) return false
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/**
 * Move history, models and the Python runtime from a pre-rename data folder
 * the first time the renamed app starts. Must run before anything (such as
 * the single-instance lock) writes to userData.
 */
function migrateUserData() {
  if (app.commandLine.hasSwitch("user-data-dir")) return
  const current = app.getPath("userData")
  const hasData = (dir: string) =>
    fs.existsSync(path.join(dir, "IndexedDB")) ||
    fs.existsSync(path.join(dir, "python-env"))
  if (hasData(current)) return
  for (const name of LEGACY_NAMES) {
    const legacy = path.join(app.getPath("appData"), name)
    if (legacy === current || !hasData(legacy)) continue
    try {
      if (profileInUse(legacy)) throw new Error("in use")
      if (fs.existsSync(current)) fs.rmSync(current, { recursive: true })
      fs.renameSync(legacy, current)
    } catch {
      app.setPath("userData", legacy) // keep using it where it is
    }
    return
  }
}
migrateUserData()

protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      codeCache: true,
    },
  },
])

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
}

/**
 * The packaged renderer's Content-Security-Policy. ONNX Runtime needs WASM
 * compilation and blob: workers; models and labels come from Hugging Face over
 * https. (External API calls go through the main process, not the renderer.)
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' blob:",
  "worker-src 'self' blob:",
  "connect-src 'self' https: blob: data:",
  "img-src 'self' blob: data:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
].join("; ")

function serveDist() {
  protocol.handle(SCHEME, async (request) => {
    const { pathname } = new URL(request.url)
    const relative =
      decodeURIComponent(pathname).replace(/^\/+/, "") || "index.html"
    const filePath = path.normalize(path.join(DIST, relative))
    if (!filePath.startsWith(DIST + path.sep)) {
      return new Response("Forbidden", { status: 403 })
    }
    try {
      const res = await net.fetch(pathToFileURL(filePath).toString())
      const headers = new Headers(res.headers)
      const type = MIME[path.extname(filePath).toLowerCase()]
      if (type) headers.set("Content-Type", type)
      // Cross-origin isolation → SharedArrayBuffer → multi-threaded ONNX Runtime.
      headers.set("Cross-Origin-Opener-Policy", "same-origin")
      headers.set("Cross-Origin-Embedder-Policy", "require-corp")
      headers.set("Cross-Origin-Resource-Policy", "same-origin")
      headers.set("Content-Security-Policy", CSP)
      headers.set("X-Content-Type-Options", "nosniff")
      return new Response(res.body, { status: res.status, headers })
    } catch {
      return new Response("Not found", { status: 404 })
    }
  })
}

/**
 * Whether a URL is one of the app's own pages. (Node gives custom schemes an
 * opaque "null" origin, so app:// is matched by scheme and host.)
 */
function isAppUrl(url: string | undefined) {
  if (!url) return false
  try {
    const u = new URL(url)
    return DEV_SERVER_URL
      ? u.origin === new URL(DEV_SERVER_URL).origin
      : u.protocol === `${SCHEME}:` && u.host === HOST
  } catch {
    return false
  }
}

/** IPC is only for the app's own pages, never anything navigated to. */
function fromApp(event: IpcMainInvokeEvent) {
  if (!isAppUrl(event.senderFrame?.url)) {
    throw new Error("IPC from an unexpected origin")
  }
}

function handle<A extends unknown[], R>(
  channel: string,
  fn: (...args: A) => R | Promise<R>
) {
  ipcMain.handle(channel, (event, ...args) => {
    fromApp(event)
    return fn(...(args as A))
  })
}

const python = new PythonRuntime((event: PythonEvent) => {
  for (const win of BrowserWindow.getAllWindows())
    win.webContents.send("python:event", event)
})

/**
 * API keys are encrypted with the OS keychain (safeStorage) before the
 * renderer stores them and are only decrypted here, when a request is sent.
 * Linux without a keyring falls back to a hard-coded key ("basic_text"):
 * report that as unavailable rather than pretend it's protected.
 */
function canEncrypt() {
  if (!safeStorage.isEncryptionAvailable()) return false
  return !(
    process.platform === "linux" &&
    safeStorage.getSelectedStorageBackend() === "basic_text"
  )
}

async function apiFetch(req: ApiRequest): Promise<ApiResponse> {
  const secret = req.secret
    ? safeStorage.decryptString(Buffer.from(req.secret, "base64"))
    : ""
  const fill = (s: string) => s.replaceAll("{{secret}}", secret)
  const url = new URL(fill(req.url))
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Only http(s) APIs are supported")
  }
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) headers.set(k, fill(v))

  let body: BodyInit | undefined
  const b = req.body
  if (b?.kind === "binary") {
    body = new Uint8Array(b.data)
    if (!headers.has("content-type")) headers.set("content-type", b.type)
  } else if (b?.kind === "text") {
    body = fill(b.text)
  } else if (b?.kind === "form") {
    const form = new FormData()
    for (const f of b.fields) {
      if (f.file)
        form.append(
          f.name,
          new Blob([f.file.data], { type: f.file.type }),
          f.file.filename
        )
      else form.append(f.name, fill(f.value ?? ""))
    }
    // Serialise here so the multipart boundary header is exact.
    const encoded = new Response(form)
    headers.set("content-type", encoded.headers.get("content-type")!)
    body = new Uint8Array(await encoded.arrayBuffer())
  }

  const res = await net.fetch(url.toString(), {
    method: req.method,
    headers,
    body,
    signal: AbortSignal.timeout(req.timeoutMs ?? 60_000),
  })
  return {
    status: res.status,
    statusText: res.statusText,
    contentType: res.headers.get("content-type") ?? "",
    text: await res.text(),
  }
}

function registerIpc() {
  handle("python:status", () => python.status())
  handle("python:install-uv", () => python.installUv())
  handle("python:install", (accel: PythonAccelerator) => python.install(accel))
  handle("python:install-packages", (packages: string[]) =>
    python.installPackages(packages)
  )
  handle("python:remove", () => python.remove())
  handle("python:stop", () => python.stop())
  handle("python:request", (message: Record<string, unknown>) =>
    python.request(message)
  )
  handle("api:fetch", (req: ApiRequest) => apiFetch(req))
  handle("secrets:encrypt", (plain: string) =>
    canEncrypt() ? safeStorage.encryptString(plain).toString("base64") : null
  )
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 720,
    minHeight: 520,
    title: "Image Verifier",
    backgroundColor: "#0a0a0a",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })

  // Hugging Face links etc. open in the user's browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: "deny" }
  })
  win.webContents.on("will-navigate", (event, url) => {
    if (!isAppUrl(url)) {
      event.preventDefault()
      if (/^https?:/.test(url)) void shell.openExternal(url)
    }
  })

  void win.loadURL(DEV_SERVER_URL ?? `${SCHEME}://${HOST}/index.html`)
  if (DEV_SERVER_URL) win.webContents.openDevTools({ mode: "detach" })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on("second-instance", () => {
    const [win] = BrowserWindow.getAllWindows()
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  void app.whenReady().then(() => {
    serveDist()
    // The app needs no camera, microphone, notifications, geolocation…
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, done) =>
      done(false)
    )
    registerIpc()
    createWindow()
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on("will-quit", () => python.dispose())

  // Never host <webview>s.
  app.on("web-contents-created", (_, contents) => {
    contents.on("will-attach-webview", (event) => event.preventDefault())
  })

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit()
  })
}

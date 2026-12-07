import { app, BrowserWindow, net, protocol, shell } from "electron"
import path from "node:path"
import { pathToFileURL } from "node:url"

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
      return new Response(res.body, { status: res.status, headers })
    } catch {
      return new Response("Not found", { status: 404 })
    }
  })
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 720,
    minHeight: 520,
    title: "Classifier UI",
    backgroundColor: "#0a0a0a",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })

  const appOrigin = DEV_SERVER_URL
    ? new URL(DEV_SERVER_URL).origin
    : `${SCHEME}://${HOST}`

  // Hugging Face links etc. open in the user's browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: "deny" }
  })
  win.webContents.on("will-navigate", (event, url) => {
    if (new URL(url).origin !== appOrigin) {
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
    createWindow()
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit()
  })
}

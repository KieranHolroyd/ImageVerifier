import { contextBridge, ipcRenderer } from "electron"

import type { DesktopApi, PythonEvent } from "../src/lib/desktop-api"

// A narrow, typed surface. The renderer never gets Node or raw IPC: ONNX
// inference stays in a web worker; only the Python runtime, API requests
// (no CORS, keys decrypted in main) and key encryption cross over.
const desktop: DesktopApi = {
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
  python: {
    status: () => ipcRenderer.invoke("python:status"),
    installUv: () => ipcRenderer.invoke("python:install-uv"),
    install: (accelerator) => ipcRenderer.invoke("python:install", accelerator),
    installPackages: (packages) =>
      ipcRenderer.invoke("python:install-packages", packages),
    remove: () => ipcRenderer.invoke("python:remove"),
    stop: () => ipcRenderer.invoke("python:stop"),
    request: (message) => ipcRenderer.invoke("python:request", message),
    onEvent: (listener) => {
      const handler = (_: unknown, event: PythonEvent) => listener(event)
      ipcRenderer.on("python:event", handler)
      return () => ipcRenderer.removeListener("python:event", handler)
    },
  },
  api: {
    fetch: (request) => ipcRenderer.invoke("api:fetch", request),
  },
  secrets: {
    encrypt: (plain) => ipcRenderer.invoke("secrets:encrypt", plain),
  },
}

contextBridge.exposeInMainWorld("desktop", desktop)

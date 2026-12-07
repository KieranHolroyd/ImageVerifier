import { contextBridge } from "electron"

// Minimal, read-only surface. The renderer never gets Node or IPC access:
// all inference happens in a web worker exactly as in the browser build.
contextBridge.exposeInMainWorld("desktop", {
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
})

import { useSyncExternalStore } from "react"

import type { PythonStatus } from "@/lib/desktop-api"

/** Live Python runtime status and install log, shared by every component. */
class PythonStore {
  status: PythonStatus | null = null
  log: string[] = []
  private listeners = new Set<() => void>()
  private started = false

  private start() {
    const python = window.desktop?.python
    if (this.started || !python) return
    this.started = true
    python.onEvent((e) => {
      if (e.event === "status") this.setStatus(e.status)
      else if (e.event === "log") {
        this.log = [...this.log.slice(-499), e.line]
        this.notify()
      }
    })
    void python.status().then((s) => this.setStatus(s))
  }

  setStatus(status: PythonStatus) {
    this.status = status
    this.notify()
  }

  clearLog() {
    this.log = []
    this.notify()
  }

  private notify() {
    for (const l of this.listeners) l()
  }

  subscribe = (listener: () => void) => {
    this.start()
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
}

export const pythonStore = new PythonStore()

/** null outside the desktop app (or before the first status arrives). */
export function usePythonStatus(): PythonStatus | null {
  return useSyncExternalStore(pythonStore.subscribe, () => pythonStore.status)
}

export function usePythonLog(): string[] {
  return useSyncExternalStore(pythonStore.subscribe, () => pythonStore.log)
}

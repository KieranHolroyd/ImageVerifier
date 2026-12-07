import { useCallback, useSyncExternalStore } from "react"

import { DEFAULT_MODEL_IDS } from "@/lib/default-models"
import type { Policy } from "@/lib/verdict"

export interface Settings extends Policy {
  /** Blur images that failed verification until clicked. */
  blurFailed: boolean
  /** Checks preselected for a new verification. */
  defaultModelIds: string[]
}

// Pre-rename key, kept so existing settings survive.
const KEY = "owc.settings"
const DEFAULTS: Settings = {
  failThreshold: 0.5,
  reviewThreshold: 0.25,
  blurFailed: true,
  defaultModelIds: DEFAULT_MODEL_IDS,
}

const listeners = new Set<() => void>()
let cache: Settings | null = null

function read(): Settings {
  if (cache) return cache
  try {
    const raw = localStorage.getItem(KEY)
    const stored = (raw ? JSON.parse(raw) : {}) as Partial<Settings> & {
      flagThreshold?: number
    }
    cache = {
      ...DEFAULTS,
      // v1 called the fail threshold "flagThreshold".
      ...(stored.flagThreshold !== undefined
        ? { failThreshold: stored.flagThreshold }
        : {}),
      ...stored,
    }
  } catch {
    cache = DEFAULTS
  }
  return cache
}

function write(next: Settings) {
  cache = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* storage unavailable: keep in memory */
  }
  for (const l of listeners) l()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useSettings() {
  const settings = useSyncExternalStore(subscribe, read)
  const update = useCallback(
    (patch: Partial<Settings>) => write({ ...read(), ...patch }),
    []
  )
  return [settings, update] as const
}

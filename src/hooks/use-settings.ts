import { useCallback, useSyncExternalStore } from "react"

import { DEFAULT_MODEL_ID } from "@/lib/default-models"

export interface Settings {
  /** Scores at/above this on a "flag" label are highlighted as a hit. */
  flagThreshold: number
  /** Comma-separated labels treated as positive/unsafe classes. */
  flagLabels: string
  /** Models preselected for a new chat. */
  defaultModelIds: string[]
}

const KEY = "owc.settings"
const DEFAULTS: Settings = {
  flagThreshold: 0.5,
  flagLabels:
    "nsfw, porn, hentai, sexy, toxic, severe_toxic, obscene, threat, insult, identity_hate, negative",
  defaultModelIds: [DEFAULT_MODEL_ID],
}

const listeners = new Set<() => void>()
let cache: Settings | null = null

function read(): Settings {
  if (cache) return cache
  try {
    const raw = localStorage.getItem(KEY)
    cache = {
      ...DEFAULTS,
      ...(raw ? (JSON.parse(raw) as Partial<Settings>) : {}),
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

export function parseFlagLabels(flagLabels: string): Set<string> {
  return new Set(
    flagLabels
      .split(",")
      .map((l) => l.trim().toLowerCase())
      .filter(Boolean)
  )
}

export function isFlagged(
  label: string,
  score: number,
  settings: Pick<Settings, "flagLabels" | "flagThreshold">
) {
  return (
    score >= settings.flagThreshold &&
    parseFlagLabels(settings.flagLabels).has(label.toLowerCase())
  )
}

export const formatPercent = (score: number, digits = 1) =>
  `${(score * 100).toFixed(digits)}%`

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—"
  if (ms < 1) return `${ms.toFixed(2)} ms`
  if (ms < 1000) return `${ms.toFixed(0)} ms`
  return `${(ms / 1000).toFixed(2)} s`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB"]
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`
}

export function formatCount(n: number): string {
  return new Intl.NumberFormat(undefined, { notation: "compact" }).format(n)
}

export function relativeDay(ts: number, now = Date.now()): string {
  const day = 24 * 60 * 60 * 1000
  const startOfToday = new Date(now).setHours(0, 0, 0, 0)
  if (ts >= startOfToday) return "Today"
  if (ts >= startOfToday - day) return "Yesterday"
  if (ts >= startOfToday - 7 * day) return "Previous 7 days"
  if (ts >= startOfToday - 30 * day) return "Previous 30 days"
  return "Older"
}

import type { Message } from "@/lib/types"
import type { CheckOutcome, Verdict } from "@/lib/verdict"

const cell = (v: string | number | null | undefined) => {
  const s = v === null || v === undefined ? "" : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/**
 * One row per image: the overall verdict, then verdict / risk / driving label
 * for each check, in the order the checks ran.
 */
export function verificationCsv(
  messages: Message[],
  verdicts: Map<
    string,
    { verdict: Verdict; checks: (CheckOutcome & { modelId: string })[] }
  >
): string {
  const checks = new Map<string, string>()
  for (const m of messages)
    for (const r of m.results)
      if (!checks.has(r.modelId)) checks.set(r.modelId, r.modelName)

  const header = ["file", "verified_at", "verdict"]
  for (const name of checks.values())
    header.push(`${name} verdict`, `${name} risk`, `${name} label`)

  const rows = messages.map((m) => {
    const v = verdicts.get(m.id)
    const row: (string | number | null)[] = [
      m.input.name,
      new Date(m.createdAt).toISOString(),
      v?.verdict ?? "",
    ]
    for (const modelId of checks.keys()) {
      const c = v?.checks.find((x) => x.modelId === modelId)
      row.push(
        c?.verdict ?? "",
        c?.risk === null || c?.risk === undefined ? null : c.risk.toFixed(4),
        c?.label ?? null
      )
    }
    return row
  })
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\n")
}

export function downloadText(text: string, fileName: string, type: string) {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = fileName.replace(/[^\w.-]+/g, "_")
  a.click()
  URL.revokeObjectURL(a.href)
}

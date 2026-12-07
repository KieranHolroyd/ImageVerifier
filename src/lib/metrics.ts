import type { LabelScore } from "@/lib/types"

export interface EvalRow {
  id: string
  name: string
  /** Ground truth from the parent folder name, if any. */
  expected: string | null
  predicted: string | null
  score: number | null
  labels: LabelScore[]
  inferenceMs: number | null
  error: string | null
}

export interface LabelStats {
  label: string
  support: number
  precision: number | null
  recall: number | null
  f1: number | null
}

export interface EvalSummary {
  total: number
  completed: number
  errors: number
  labelled: number
  correct: number
  accuracy: number | null
  meanMs: number | null
  p95Ms: number | null
  perLabel: LabelStats[]
  /** confusion[expected][predicted] = count */
  confusion: Record<string, Record<string, number>>
  labels: string[]
}

export const normalizeLabel = (label: string) =>
  label
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, " ")

/**
 * The folder name of a batch file is treated as its expected label, so a
 * dataset laid out as `nsfw/…jpg`, `normal/…jpg` evaluates automatically.
 */
export function expectedFromPath(
  path: string,
  modelLabels: string[]
): string | null {
  const segments = path.split("/").filter(Boolean)
  if (segments.length < 2) return null
  const folders = segments.slice(0, -1).reverse()
  for (const folder of folders) {
    const match = modelLabels.find(
      (l) => normalizeLabel(l) === normalizeLabel(folder)
    )
    if (match) return match
  }
  return null
}

export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(
    sorted.length - 1,
    Math.ceil((p / 100) * sorted.length) - 1
  )
  return sorted[Math.max(0, idx)]
}

export function summarize(rows: EvalRow[]): EvalSummary {
  const done = rows.filter((r) => r.predicted !== null)
  const labelled = done.filter((r) => r.expected !== null)
  const correct = labelled.filter((r) => r.expected === r.predicted).length
  const times = done
    .map((r) => r.inferenceMs)
    .filter((t): t is number => t !== null)

  const labelSet = new Set<string>()
  for (const r of labelled) {
    labelSet.add(r.expected!)
    labelSet.add(r.predicted!)
  }
  const labels = [...labelSet].sort()

  const confusion: Record<string, Record<string, number>> = {}
  for (const e of labels) {
    confusion[e] = {}
    for (const p of labels) confusion[e][p] = 0
  }
  for (const r of labelled) confusion[r.expected!][r.predicted!] += 1

  const perLabel = labels.map((label): LabelStats => {
    const tp = confusion[label][label]
    const predictedAs = labels.reduce((s, e) => s + confusion[e][label], 0)
    const support = labels.reduce((s, p) => s + confusion[label][p], 0)
    const precision = predictedAs ? tp / predictedAs : null
    const recall = support ? tp / support : null
    const f1 =
      precision !== null && recall !== null && precision + recall > 0
        ? (2 * precision * recall) / (precision + recall)
        : null
    return { label, support, precision, recall, f1 }
  })

  return {
    total: rows.length,
    completed: done.length,
    errors: rows.filter((r) => r.error !== null).length,
    labelled: labelled.length,
    correct,
    accuracy: labelled.length ? correct / labelled.length : null,
    meanMs: times.length
      ? times.reduce((a, b) => a + b, 0) / times.length
      : null,
    p95Ms: percentile(times, 95),
    perLabel,
    confusion,
    labels,
  }
}

const csvCell = (value: unknown) => {
  const s = value === null || value === undefined ? "" : String(value)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(rows: EvalRow[]): string {
  const header = [
    "file",
    "expected",
    "predicted",
    "score",
    "correct",
    "inference_ms",
    "all_scores",
    "error",
  ]
  const lines = rows.map((r) =>
    [
      r.name,
      r.expected,
      r.predicted,
      r.score?.toFixed(6),
      r.expected && r.predicted ? r.expected === r.predicted : "",
      r.inferenceMs?.toFixed(2),
      r.labels.map((l) => `${l.label}=${l.score.toFixed(6)}`).join(";"),
      r.error,
    ]
      .map(csvCell)
      .join(",")
  )
  return [header.join(","), ...lines].join("\n")
}

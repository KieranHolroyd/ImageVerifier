import type {
  LabelScore,
  ModelCategory,
  ModelConfig,
  RunResult,
} from "@/lib/types"

/**
 * - fail: a failing label scored at/above the fail threshold
 * - review: a failing label landed in the review band
 * - pass: every failing label scored below the review threshold
 * - unscored: the model has no failing labels, so it can't pass or fail
 */
export type Verdict =
  "fail" | "review" | "pass" | "error" | "pending" | "unscored"

export interface Policy {
  /** Risk at or above this fails the image. */
  failThreshold: number
  /** Risk at or above this (but below fail) sends the image to review. */
  reviewThreshold: number
}

/** Worst first. An image's verdict is the worst of its checks. */
const SEVERITY: Verdict[] = [
  "fail",
  "review",
  "error",
  "pending",
  "pass",
  "unscored",
]

export const VERDICT_LABELS: Record<Verdict, string> = {
  fail: "Failed",
  review: "Needs review",
  pass: "Passed",
  error: "Error",
  pending: "Verifying",
  unscored: "No policy",
}

const SAFETY_LABELS = [
  "nsfw",
  "porn",
  "hentai",
  "sexy",
  "explicit",
  "unsafe",
  "nudity",
  "nude",
  "gore",
  "violence",
  "violent",
  "weapon",
  "drugs",
]

const AUTHENTICITY_LABELS = [
  "artificial",
  "fake",
  "deepfake",
  "ai",
  "ai generated",
  "generated",
  "synthetic",
  "manipulated",
  "tampered",
]

const norm = (label: string) =>
  label
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, " ")

/** Pick the labels that should fail verification from a model's label set. */
export function guessFailLabels(labels: string[]): string[] {
  const known = new Set([...SAFETY_LABELS, ...AUTHENTICITY_LABELS])
  return labels.filter((l) => known.has(norm(l)))
}

export function guessCategory(failLabels: string[]): ModelCategory {
  const fail = failLabels.map(norm)
  if (fail.some((l) => AUTHENTICITY_LABELS.includes(l))) return "authenticity"
  if (fail.some((l) => SAFETY_LABELS.includes(l))) return "safety"
  return "custom"
}

/** The model's configured failing labels, else a guess from the output. */
export function effectiveFailLabels(
  model: Pick<ModelConfig, "failLabels"> | undefined,
  outputLabels: string[]
): string[] {
  return model?.failLabels ?? guessFailLabels(outputLabels)
}

export function categoryOf(
  model: Pick<ModelConfig, "category" | "failLabels">,
  outputLabels: string[] = []
): ModelCategory {
  return (
    model.category ?? guessCategory(effectiveFailLabels(model, outputLabels))
  )
}

/**
 * Highest score among the failing labels. Labels cut off by top-k count as 0:
 * they scored lower than everything returned.
 */
export function riskScore(
  labels: LabelScore[],
  failLabels: string[]
): { risk: number; label: string | null } {
  const fail = new Set(failLabels.map(norm))
  let best: LabelScore | null = null
  for (const l of labels)
    if (fail.has(norm(l.label)) && (!best || l.score > best.score)) best = l
  return { risk: best?.score ?? 0, label: best?.label ?? null }
}

export function verdictForRisk(risk: number, policy: Policy): Verdict {
  if (risk >= policy.failThreshold) return "fail"
  if (risk >= policy.reviewThreshold) return "review"
  return "pass"
}

export interface CheckOutcome {
  verdict: Verdict
  risk: number | null
  /** The failing label that drove the risk score. */
  label: string | null
  failLabels: string[]
}

export function checkOutcome(
  result: RunResult,
  model: Pick<ModelConfig, "failLabels"> | undefined,
  policy: Policy
): CheckOutcome {
  const labels = result.labels ?? []
  const failLabels = effectiveFailLabels(
    model,
    labels.map((l) => l.label)
  )
  if (result.status === "error")
    return { verdict: "error", risk: null, label: null, failLabels }
  if (result.status !== "done")
    return { verdict: "pending", risk: null, label: null, failLabels }
  if (failLabels.length === 0)
    return { verdict: "unscored", risk: null, label: null, failLabels }
  const { risk, label } = riskScore(labels, failLabels)
  return { verdict: verdictForRisk(risk, policy), risk, label, failLabels }
}

export function overallVerdict(verdicts: Verdict[]): Verdict {
  if (verdicts.length === 0) return "unscored"
  return verdicts.reduce((worst, v) =>
    SEVERITY.indexOf(v) < SEVERITY.indexOf(worst) ? v : worst
  )
}

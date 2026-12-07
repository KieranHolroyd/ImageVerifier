import {
  AlertTriangleIcon,
  CircleDashedIcon,
  CircleHelpIcon,
  FingerprintIcon,
  Loader2Icon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  ShieldIcon,
  ShieldQuestionIcon,
  TagIcon,
  type LucideIcon,
} from "lucide-react"
import { useMemo } from "react"

import { useSettings } from "@/hooks/use-settings"
import { cn } from "@/lib/utils"
import {
  checkOutcome,
  overallVerdict,
  VERDICT_LABELS,
  type CheckOutcome,
  type Verdict,
} from "@/lib/verdict"
import type { Message, ModelCategory, ModelConfig } from "@/lib/types"

export const VERDICT_STYLE: Record<
  Verdict,
  { icon: LucideIcon; text: string; chip: string; ring: string; bar: string }
> = {
  fail: {
    icon: ShieldAlertIcon,
    text: "text-destructive",
    chip: "bg-destructive/10 text-destructive dark:bg-destructive/20",
    ring: "ring-destructive/60",
    bar: "bg-destructive",
  },
  review: {
    icon: ShieldQuestionIcon,
    text: "text-amber-600 dark:text-amber-400",
    chip: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    ring: "ring-amber-500/60",
    bar: "bg-amber-500",
  },
  pass: {
    icon: ShieldCheckIcon,
    text: "text-emerald-600 dark:text-emerald-400",
    chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    ring: "ring-emerald-500/40",
    bar: "bg-emerald-500",
  },
  error: {
    icon: AlertTriangleIcon,
    text: "text-destructive",
    chip: "bg-muted text-destructive",
    ring: "ring-border",
    bar: "bg-muted-foreground",
  },
  pending: {
    icon: Loader2Icon,
    text: "text-muted-foreground",
    chip: "bg-muted text-muted-foreground",
    ring: "ring-border",
    bar: "bg-muted-foreground/40",
  },
  unscored: {
    icon: CircleHelpIcon,
    text: "text-muted-foreground",
    chip: "bg-muted text-muted-foreground",
    ring: "ring-border",
    bar: "bg-muted-foreground/40",
  },
}

export const CATEGORY_META: Record<
  ModelCategory,
  { label: string; short: string; description: string; icon: LucideIcon }
> = {
  safety: {
    label: "Content safety",
    short: "Safety",
    description: "Nudity, sexual content and other material unsafe to publish.",
    icon: ShieldIcon,
  },
  authenticity: {
    label: "Authenticity",
    short: "Authenticity",
    description: "AI-generated images, deepfakes and manipulated media.",
    icon: FingerprintIcon,
  },
  custom: {
    label: "Custom detectors",
    short: "Custom",
    description: "Any other image classifier, with your own failing labels.",
    icon: TagIcon,
  },
}

export const CATEGORY_ORDER: ModelCategory[] = [
  "safety",
  "authenticity",
  "custom",
]

export function VerdictBadge({
  verdict,
  className,
  size = "sm",
}: {
  verdict: Verdict
  className?: string
  size?: "sm" | "lg"
}) {
  const style = VERDICT_STYLE[verdict]
  const Icon = style.icon
  return (
    <span
      data-verdict={verdict}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full font-medium whitespace-nowrap",
        size === "sm" ? "h-5 px-2 text-xs" : "h-7 px-3 text-sm",
        style.chip,
        className
      )}
    >
      <Icon
        className={cn(
          size === "sm" ? "size-3" : "size-4",
          verdict === "pending" && "animate-spin"
        )}
      />
      {VERDICT_LABELS[verdict]}
    </span>
  )
}

export function VerdictIcon({
  verdict,
  className,
}: {
  verdict: Verdict
  className?: string
}) {
  const Icon =
    verdict === "unscored" ? CircleDashedIcon : VERDICT_STYLE[verdict].icon
  return (
    <Icon
      aria-label={VERDICT_LABELS[verdict]}
      className={cn(
        "size-4 shrink-0",
        VERDICT_STYLE[verdict].text,
        verdict === "pending" && "animate-spin",
        className
      )}
    />
  )
}

export interface MessageVerdict {
  verdict: Verdict
  checks: (CheckOutcome & { modelId: string })[]
}

export function messageVerdict(
  message: Message,
  models: Map<string, ModelConfig>,
  policy: { failThreshold: number; reviewThreshold: number }
): MessageVerdict {
  const checks = message.results.map((r) => ({
    modelId: r.modelId,
    ...checkOutcome(r, models.get(r.modelId), policy),
  }))
  return { verdict: overallVerdict(checks.map((c) => c.verdict)), checks }
}

/** Live verdicts for a list of images, re-evaluated when the policy changes. */
export function useVerdicts(
  messages: Message[],
  models: Map<string, ModelConfig>
) {
  const [{ failThreshold, reviewThreshold }] = useSettings()
  return useMemo(
    () =>
      new Map(
        messages.map((m) => [
          m.id,
          messageVerdict(m, models, { failThreshold, reviewThreshold }),
        ])
      ),
    [messages, models, failThreshold, reviewThreshold]
  )
}

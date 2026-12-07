import { AlertTriangleIcon } from "lucide-react"

import { ModelStatusBadge } from "@/components/models/model-status"
import {
  CATEGORY_META,
  VERDICT_STYLE,
  VerdictBadge,
} from "@/components/verify/verdict"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useSettings } from "@/hooks/use-settings"
import { formatMs, formatPercent } from "@/lib/format"
import { cn } from "@/lib/utils"
import { categoryOf, verdictForRisk, type CheckOutcome } from "@/lib/verdict"
import type { ModelConfig, RunResult } from "@/lib/types"

const norm = (l: string) => l.trim().toLowerCase()

/** Score bars; failing labels are coloured by the band they land in. */
export function LabelBars({
  labels,
  failLabels,
  className,
}: {
  labels: NonNullable<RunResult["labels"]>
  failLabels: string[]
  className?: string
}) {
  const [policy] = useSettings()
  const failing = new Set(failLabels.map(norm))
  return (
    <ul className={cn("flex flex-col gap-2", className)}>
      {labels.map(({ label, score }, i) => {
        const isFail = failing.has(norm(label))
        const verdict = isFail ? verdictForRisk(score, policy) : null
        return (
          <li key={label} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span
                className={cn(
                  "flex min-w-0 items-center gap-1.5",
                  i === 0 && "font-medium"
                )}
              >
                <span className="truncate">{label}</span>
                {isFail && (
                  <span className="text-[10px] tracking-wide text-muted-foreground uppercase">
                    fails
                  </span>
                )}
              </span>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {formatPercent(score, 2)}
              </span>
            </div>
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-500",
                  verdict && verdict !== "pass"
                    ? VERDICT_STYLE[verdict].bar
                    : i === 0
                      ? "bg-primary"
                      : "bg-primary/40"
                )}
                style={{ width: `${Math.max(0.5, score * 100)}%` }}
              />
              {isFail && (
                <>
                  <Tick at={policy.reviewThreshold} />
                  <Tick at={policy.failThreshold} />
                </>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function Tick({ at }: { at: number }) {
  return (
    <span
      aria-hidden
      className="absolute inset-y-0 w-px bg-foreground/40"
      style={{ left: `${at * 100}%` }}
    />
  )
}

/** One check (model) applied to one image. */
export function CheckResult({
  result,
  outcome,
  model,
}: {
  result: RunResult
  outcome: CheckOutcome
  model: ModelConfig | undefined
}) {
  const category =
    CATEGORY_META[model ? categoryOf(model, outcome.failLabels) : "custom"]
  const CategoryIcon = category.icon

  return (
    <Card
      size="sm"
      className={cn(
        "min-w-0",
        (outcome.verdict === "fail" || outcome.verdict === "review") &&
          VERDICT_STYLE[outcome.verdict].ring
      )}
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2 truncate">
          <CategoryIcon className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{result.modelName}</span>
        </CardTitle>
        <CardDescription className="truncate">
          {category.label}
          {outcome.failLabels.length > 0 &&
            ` · fails on ${outcome.failLabels.join(", ")}`}
        </CardDescription>
        <CardAction>
          <VerdictBadge verdict={outcome.verdict} />
        </CardAction>
      </CardHeader>
      <CardContent>
        {(result.status === "pending" || result.status === "running") && (
          <div className="flex flex-col gap-3">
            {model && result.status === "running" && (
              <ModelStatusBadge model={model} />
            )}
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        )}
        {result.status === "done" && result.labels && (
          <LabelBars labels={result.labels} failLabels={outcome.failLabels} />
        )}
        {result.status === "error" && (
          <p className="flex items-start gap-2 text-sm text-destructive">
            <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
            <span className="break-words">{result.error}</span>
          </p>
        )}
      </CardContent>
      {result.status === "done" && (
        <CardFooter className="flex-wrap gap-1.5 text-xs text-muted-foreground">
          {outcome.risk !== null && (
            <Badge variant="outline">
              risk {formatPercent(outcome.risk, 1)}
            </Badge>
          )}
          <Badge variant="outline">{formatMs(result.inferenceMs)}</Badge>
          {result.loadMs !== undefined && (
            <Badge variant="outline">load {formatMs(result.loadMs)}</Badge>
          )}
          <Badge variant="outline">{result.dtype}</Badge>
          <Badge variant="outline">{result.device}</Badge>
        </CardFooter>
      )}
    </Card>
  )
}

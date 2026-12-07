import {
  AlertTriangleIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
} from "lucide-react"

import { ModelStatusBadge } from "@/components/models/model-status"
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
import { Spinner } from "@/components/ui/spinner"
import { isFlagged, useSettings } from "@/hooks/use-settings"
import { formatMs, formatPercent } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { ModelConfig, RunResult } from "@/lib/types"

export function LabelBars({
  labels,
  className,
}: {
  labels: NonNullable<RunResult["labels"]>
  className?: string
}) {
  const [settings] = useSettings()
  return (
    <ul className={cn("flex flex-col gap-2", className)}>
      {labels.map(({ label, score }, i) => {
        const flagged = isFlagged(label, score, settings)
        return (
          <li key={label} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className={cn("truncate", i === 0 && "font-medium")}>
                {label}
              </span>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {formatPercent(score, 2)}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-500",
                  flagged
                    ? "bg-destructive"
                    : i === 0
                      ? "bg-primary"
                      : "bg-primary/40"
                )}
                style={{ width: `${Math.max(0.5, score * 100)}%` }}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export function ResultCard({
  result,
  model,
}: {
  result: RunResult
  model: ModelConfig | undefined
}) {
  const [settings] = useSettings()
  const top = result.labels?.[0]
  const flagged = result.labels?.some((l) =>
    isFlagged(l.label, l.score, settings)
  )

  return (
    <Card size="sm" className={cn("min-w-0", flagged && "ring-destructive/50")}>
      <CardHeader>
        <CardTitle className="truncate">{result.modelName}</CardTitle>
        <CardDescription className="truncate">
          {model?.source.kind === "hub"
            ? model.source.repo
            : model
              ? `Local · ${model.source.folderName}`
              : "Model removed"}
        </CardDescription>
        <CardAction>
          {result.status === "done" && top && (
            <Badge
              variant={flagged ? "destructive" : "secondary"}
              className="gap-1"
            >
              {flagged ? <ShieldAlertIcon /> : <ShieldCheckIcon />}
              {top.label}
            </Badge>
          )}
          {result.status === "running" && <Spinner />}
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
          <LabelBars labels={result.labels} />
        )}
        {(result.status === "error" || result.status === "skipped") && (
          <p
            className={cn(
              "flex items-start gap-2 text-sm",
              result.status === "error"
                ? "text-destructive"
                : "text-muted-foreground"
            )}
          >
            {result.status === "error" && (
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
            )}
            <span className="break-words">{result.error}</span>
          </p>
        )}
      </CardContent>
      {result.status === "done" && (
        <CardFooter className="flex-wrap gap-1.5 text-xs text-muted-foreground">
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

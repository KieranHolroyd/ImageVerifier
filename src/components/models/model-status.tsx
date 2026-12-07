import { CircleIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { useModelStatus } from "@/inference/client"
import { specFor } from "@/inference/protocol"
import { cn } from "@/lib/utils"
import { formatBytes, formatMs } from "@/lib/format"
import type { ModelConfig } from "@/lib/types"

export function ModelStatusDot({ model }: { model: ModelConfig }) {
  const status = useModelStatus(specFor(model).key)
  return (
    <CircleIcon
      aria-label={status.state}
      className={cn(
        "size-2 shrink-0 fill-current",
        status.state === "ready" && "text-emerald-500",
        status.state === "loading" && "animate-pulse text-amber-500",
        status.state === "error" && "text-destructive",
        status.state === "idle" && "text-muted-foreground/40"
      )}
    />
  )
}

export function ModelStatusBadge({ model }: { model: ModelConfig }) {
  const status = useModelStatus(specFor(model).key)
  switch (status.state) {
    case "ready":
      return (
        <Badge variant="secondary" className="gap-1.5">
          <ModelStatusDot model={model} />
          Loaded{status.loadMs ? ` in ${formatMs(status.loadMs)}` : ""}
        </Badge>
      )
    case "loading":
      return (
        <div className="flex min-w-40 flex-col gap-1">
          <span className="text-xs text-muted-foreground">
            Loading{" "}
            {status.total
              ? `${formatBytes(status.loaded)} / ${formatBytes(status.total)}`
              : "…"}
          </span>
          <Progress value={status.progress} />
        </div>
      )
    case "error":
      return (
        <Badge variant="destructive" title={status.error}>
          Load failed
        </Badge>
      )
    default:
      return <Badge variant="outline">Not loaded</Badge>
  }
}

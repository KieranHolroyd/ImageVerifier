import { EyeIcon, EyeOffIcon } from "lucide-react"
import { useState, type ReactNode } from "react"

import { BlobImage } from "@/components/blob-image"
import {
  VERDICT_STYLE,
  VerdictBadge,
  VerdictIcon,
  type MessageVerdict,
} from "@/components/verify/verdict"
import { Button } from "@/components/ui/button"
import { formatPercent } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Message } from "@/lib/types"

/** Blur failed images until the reviewer opts in. */
export function useReveal(verdict: MessageVerdict["verdict"], blur: boolean) {
  const [revealed, setRevealed] = useState(false)
  return {
    hidden: blur && verdict === "fail" && !revealed,
    revealed,
    toggle: () => setRevealed((r) => !r),
  }
}

export function VerifiedImage({
  message,
  hidden,
  onToggle,
  canToggle,
  className,
  children,
}: {
  message: Message
  hidden: boolean
  onToggle: () => void
  canToggle: boolean
  className?: string
  /** Overlays drawn above the image and below the reveal toggle. */
  children?: ReactNode
}) {
  return (
    <div className={cn("relative overflow-hidden bg-muted", className)}>
      <BlobImage
        blob={message.input.blob}
        alt={message.input.name}
        className={cn(
          "size-full object-contain transition-[filter,scale] duration-300",
          hidden && "scale-110 blur-2xl"
        )}
      />
      {children}
      {canToggle && (
        <Button
          type="button"
          size="xs"
          variant="secondary"
          className="absolute right-2 bottom-2 z-10 shadow-sm"
          onClick={(e) => {
            e.stopPropagation()
            onToggle()
          }}
        >
          {hidden ? <EyeIcon /> : <EyeOffIcon />}
          {hidden ? "Reveal" : "Hide"}
        </Button>
      )}
    </div>
  )
}

export function VerificationCard({
  message,
  verdict,
  blur,
  onOpen,
}: {
  message: Message
  verdict: MessageVerdict
  blur: boolean
  onOpen: () => void
}) {
  const reveal = useReveal(verdict.verdict, blur)
  return (
    <article
      data-testid="verification"
      aria-label={message.input.name}
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-xl bg-card text-card-foreground ring-1 ring-border transition-shadow hover:shadow-md",
        (verdict.verdict === "fail" || verdict.verdict === "review") &&
          cn("ring-2", VERDICT_STYLE[verdict.verdict].ring)
      )}
    >
      <VerifiedImage
        message={message}
        hidden={reveal.hidden}
        canToggle={blur && verdict.verdict === "fail"}
        onToggle={reveal.toggle}
        className="aspect-[4/3]"
      >
        <button
          type="button"
          onClick={onOpen}
          className="absolute inset-0 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
          aria-label={`Open ${message.input.name}`}
        />
        <VerdictBadge
          verdict={verdict.verdict}
          size="lg"
          className="pointer-events-none absolute top-2 left-2 shadow-sm backdrop-blur"
        />
      </VerifiedImage>
      <div className="flex flex-col gap-2.5 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-sm font-medium">
            {message.input.name}
          </span>
          <time className="shrink-0 text-xs text-muted-foreground">
            {new Date(message.createdAt).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </time>
        </div>
        <ul className="flex flex-col gap-2">
          {message.results.map((r, i) => {
            const check = verdict.checks[i]
            return (
              <li key={r.modelId} className="flex flex-col gap-1">
                <div className="flex items-center gap-2 text-xs">
                  <VerdictIcon verdict={check.verdict} className="size-3.5" />
                  <span className="min-w-0 flex-1 truncate">{r.modelName}</span>
                  <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
                    {check.risk !== null
                      ? `${check.label ?? "risk"} ${formatPercent(check.risk, 0)}`
                      : check.verdict === "error"
                        ? "error"
                        : check.verdict === "unscored"
                          ? (r.labels?.[0]?.label ?? "—")
                          : "…"}
                  </span>
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      "h-full rounded-full transition-[width] duration-500",
                      VERDICT_STYLE[check.verdict].bar
                    )}
                    style={{
                      width: `${check.risk === null ? 0 : Math.max(2, check.risk * 100)}%`,
                    }}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </article>
  )
}

import { ChevronLeftIcon, ChevronRightIcon, RotateCcwIcon } from "lucide-react"
import { useEffect } from "react"

import { CheckResult } from "@/components/verify/check-result"
import { useReveal, VerifiedImage } from "@/components/verify/verification-card"
import { VerdictBadge, type MessageVerdict } from "@/components/verify/verdict"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { formatBytes } from "@/lib/format"
import type { Message, ModelConfig } from "@/lib/types"

interface DetailProps {
  message: Message | null
  verdict: MessageVerdict | undefined
  models: Map<string, ModelConfig>
  blur: boolean
  onClose: () => void
  onPrev?: () => void
  onNext?: () => void
  /** Re-run every detector on this image. Undefined while busy. */
  onRerun?: () => void
}

/** Full breakdown of one image: every detector with its scores and timings. */
export function VerificationDetail(props: DetailProps) {
  return (
    <Sheet open={!!props.message} onOpenChange={(o) => !o && props.onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl data-[side=right]:sm:max-w-xl">
        {props.message && props.verdict && (
          <DetailBody
            key={props.message.id}
            {...props}
            message={props.message}
            verdict={props.verdict}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

function DetailBody({
  message,
  verdict,
  models,
  blur,
  onPrev,
  onNext,
  onRerun,
}: DetailProps & { message: Message; verdict: MessageVerdict }) {
  const reveal = useReveal(verdict.verdict, blur)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") onPrev?.()
      if (e.key === "ArrowRight") onNext?.()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onPrev, onNext])

  return (
    <>
      <SheetHeader className="pr-12">
        <div className="flex items-center gap-2">
          <VerdictBadge verdict={verdict.verdict} size="lg" />
          <div className="ml-auto flex gap-1">
            <Button
              variant="outline"
              size="sm"
              disabled={!onRerun}
              onClick={onRerun}
            >
              <RotateCcwIcon />
              Re-run
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              disabled={!onPrev}
              onClick={onPrev}
              aria-label="Previous image"
            >
              <ChevronLeftIcon />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              disabled={!onNext}
              onClick={onNext}
              aria-label="Next image"
            >
              <ChevronRightIcon />
            </Button>
          </div>
        </div>
        <SheetTitle className="truncate pt-2">{message.input.name}</SheetTitle>
        <SheetDescription>
          {new Date(message.createdAt).toLocaleString()} ·{" "}
          {formatBytes(message.input.blob.size)} · {message.results.length}{" "}
          detector{message.results.length === 1 ? "" : "s"}
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-4 px-4 pb-6">
        <VerifiedImage
          message={message}
          hidden={reveal.hidden}
          canToggle={blur && verdict.verdict === "fail"}
          onToggle={reveal.toggle}
          className="aspect-[4/3] rounded-xl border"
        />
        {message.results.map((r, i) => (
          <CheckResult
            key={r.modelId}
            result={r}
            outcome={verdict.checks[i]}
            model={models.get(r.modelId)}
          />
        ))}
      </div>
    </>
  )
}

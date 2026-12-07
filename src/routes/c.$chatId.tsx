import { createFileRoute, notFound } from "@tanstack/react-router"
import {
  DownloadIcon,
  PlayIcon,
  RotateCcwIcon,
  ScanSearchIcon,
} from "lucide-react"
import { useMemo, useState } from "react"

import { PageHeader } from "@/components/page-header"
import { CheckPicker } from "@/components/verify/check-picker"
import { Dropzone } from "@/components/verify/dropzone"
import { useVerdicts, VERDICT_STYLE } from "@/components/verify/verdict"
import { VerificationCard } from "@/components/verify/verification-card"
import { VerificationDetail } from "@/components/verify/verification-detail"
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useChat, useMessages, useModels } from "@/hooks/use-data"
import { useSettings } from "@/hooks/use-settings"
import { reverify, verifyImages, verifyMissing } from "@/inference/runner"
import { db } from "@/lib/db"
import { missingDetectors } from "@/lib/detectors"
import { downloadText, verificationCsv } from "@/lib/report"
import { cn } from "@/lib/utils"
import { VERDICT_LABELS, type Verdict } from "@/lib/verdict"

export const Route = createFileRoute("/c/$chatId")({
  loader: async ({ params }) => {
    const chat = await db.chats.get(params.chatId)
    if (!chat) throw notFound()
  },
  component: VerificationPage,
})

type Filter = "all" | Verdict

const FILTERS: Verdict[] = ["fail", "review", "pass", "pending", "error"]

function VerificationPage() {
  const { chatId } = Route.useParams()
  const chat = useChat(chatId)
  const messages = useMessages(chatId)
  const models = useModels()
  const [settings] = useSettings()
  const modelMap = useMemo(
    () => new Map(models.map((m) => [m.id, m])),
    [models]
  )
  const verdicts = useVerdicts(messages, modelMap)
  const [filter, setFilter] = useState<Filter>("all")
  const [openId, setOpenId] = useState<string | null>(null)

  const selected = models.filter((m) => chat?.modelIds.includes(m.id))

  // Detectors enabled after some images were already verified.
  const [backfilling, setBackfilling] = useState(false)
  const backfill = useMemo(() => {
    const names = new Set<string>()
    let images = 0
    for (const m of messages) {
      const missing = missingDetectors(m, selected)
      if (missing.length) images++
      for (const d of missing) names.add(d.name)
    }
    return { images, names: [...names] }
  }, [messages, selected])

  async function runBackfill() {
    setBackfilling(true)
    try {
      await verifyMissing(messages, selected)
    } finally {
      setBackfilling(false)
    }
  }

  // Re-roll: redo results with this verification's current detectors.
  const [rerunning, setRerunning] = useState(false)
  const inFlight = messages.some((m) =>
    m.results.some((r) => r.status === "pending" || r.status === "running")
  )
  const busy = rerunning || backfilling || inFlight
  async function rerun(target: typeof messages) {
    setRerunning(true)
    try {
      await reverify(target, selected)
    } finally {
      setRerunning(false)
    }
  }

  const counts = useMemo(() => {
    const c: Partial<Record<Verdict, number>> = {}
    for (const v of verdicts.values()) c[v.verdict] = (c[v.verdict] ?? 0) + 1
    return c
  }, [verdicts])

  // Newest first, so freshly dropped images appear at the top.
  const visible = useMemo(
    () =>
      [...messages]
        .reverse()
        .filter(
          (m) => filter === "all" || verdicts.get(m.id)?.verdict === filter
        ),
    [messages, verdicts, filter]
  )
  const openIndex = visible.findIndex((m) => m.id === openId)
  const open = openIndex === -1 ? null : visible[openIndex]

  function exportCsv() {
    downloadText(
      verificationCsv(messages, verdicts),
      `${chat?.title ?? "verification"}-report.csv`,
      "text/csv"
    )
  }

  return (
    <>
      <PageHeader
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={messages.length === 0 || selected.length === 0 || busy}
              onClick={() => void rerun(messages)}
              title="Run every image through the enabled detectors again"
            >
              {rerunning ? <Spinner /> : <RotateCcwIcon />}
              <span className="hidden sm:inline">Re-run all</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={messages.length === 0}
              onClick={exportCsv}
            >
              <DownloadIcon />
              <span className="hidden sm:inline">Export report</span>
            </Button>
          </>
        }
      >
        <CheckPicker
          value={chat?.modelIds ?? []}
          onChange={(ids) => void db.chats.update(chatId, { modelIds: ids })}
        />
      </PageHeader>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Tile label="Images" value={messages.length} />
            {(["fail", "review", "pass"] as const).map((v) => (
              <Tile
                key={v}
                label={VERDICT_LABELS[v]}
                value={counts[v] ?? 0}
                className={VERDICT_STYLE[v].text}
                onClick={() => setFilter(filter === v ? "all" : v)}
                active={filter === v}
              />
            ))}
          </div>

          <Dropzone
            variant="compact"
            onVerify={(inputs) => void verifyImages(chatId, inputs, selected)}
            disabled={selected.length === 0}
            disabledReason="Enable at least one detector in the menu above"
          />

          {backfill.images > 0 && (
            <Alert>
              <ScanSearchIcon />
              <AlertTitle>
                {backfill.names.join(", ")}{" "}
                {backfill.names.length === 1 ? "hasn't" : "haven't"} run on{" "}
                {backfill.images} earlier image
                {backfill.images === 1 ? "" : "s"}
              </AlertTitle>
              <AlertDescription>
                New images use the enabled detectors automatically. Run them on
                the earlier images to update their verdicts.
              </AlertDescription>
              <AlertAction>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void runBackfill()}
                >
                  {backfilling ? <Spinner /> : <PlayIcon />}
                  Run now
                </Button>
              </AlertAction>
            </Alert>
          )}

          {messages.length > 0 && (
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              spacing={0}
              value={filter}
              onValueChange={(v) => setFilter((v || "all") as Filter)}
              aria-label="Filter by verdict"
              className="flex-wrap"
            >
              <ToggleGroupItem value="all">
                All {messages.length}
              </ToggleGroupItem>
              {FILTERS.filter((v) => counts[v]).map((v) => (
                <ToggleGroupItem key={v} value={v}>
                  {VERDICT_LABELS[v]} {counts[v]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}

          {visible.length === 0 && messages.length > 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No images match this filter.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((m) => (
                <VerificationCard
                  key={m.id}
                  message={m}
                  verdict={verdicts.get(m.id)!}
                  blur={settings.blurFailed}
                  onOpen={() => setOpenId(m.id)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
      <VerificationDetail
        message={open}
        verdict={open ? verdicts.get(open.id) : undefined}
        models={modelMap}
        blur={settings.blurFailed}
        onClose={() => setOpenId(null)}
        onRerun={
          open && selected.length > 0 && !busy
            ? () => void rerun([open])
            : undefined
        }
        onPrev={
          openIndex > 0 ? () => setOpenId(visible[openIndex - 1].id) : undefined
        }
        onNext={
          openIndex !== -1 && openIndex < visible.length - 1
            ? () => setOpenId(visible[openIndex + 1].id)
            : undefined
        }
      />
    </>
  )
}

function Tile({
  label,
  value,
  className,
  onClick,
  active,
}: {
  label: string
  value: number
  className?: string
  onClick?: () => void
  active?: boolean
}) {
  const Comp = onClick ? "button" : "div"
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      aria-pressed={onClick ? active : undefined}
      className={cn(
        "flex flex-col gap-1 rounded-xl border bg-card p-4 text-left",
        onClick && "transition-colors hover:bg-muted/50",
        active && "ring-2 ring-ring/50"
      )}
    >
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn("text-2xl font-semibold tabular-nums", className)}>
        {value}
      </span>
    </Comp>
  )
}

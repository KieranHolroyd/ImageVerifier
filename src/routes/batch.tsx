import { createFileRoute } from "@tanstack/react-router"
import {
  DownloadIcon,
  FlaskConicalIcon,
  FolderOpenIcon,
  ImagesIcon,
  PlayIcon,
  SquareIcon,
} from "lucide-react"
import { useMemo, useRef, useState } from "react"

import { ResultsTable } from "@/components/batch/results-table"
import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldLabel } from "@/components/ui/field"
import { Progress } from "@/components/ui/progress"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { CATEGORY_META, CATEGORY_ORDER } from "@/components/verify/verdict"
import { useModels } from "@/hooks/use-data"
import { useModelLabels } from "@/hooks/use-model-labels"
import { inference } from "@/inference/client"
import { imageItems, type BatchItem } from "@/lib/batch-input"
import { formatMs, formatPercent } from "@/lib/format"
import { expectedFromPath, summarize, toCsv, type EvalRow } from "@/lib/metrics"
import { downloadText } from "@/lib/report"
import { cn } from "@/lib/utils"
import { categoryOf } from "@/lib/verdict"

export const Route = createFileRoute("/batch")({ component: BatchPage })

function BatchPage() {
  const models = useModels()
  const [modelId, setModelId] = useState<string>("")
  const model = models.find((m) => m.id === modelId) ?? models[0]
  const labels = useModelLabels(model)
  const [items, setItems] = useState<BatchItem[]>([])
  const [results, setResults] = useState<Record<string, Partial<EvalRow>>>({})
  const [running, setRunning] = useState(false)
  const stop = useRef(false)
  const folderInput = useRef<HTMLInputElement>(null)
  const filesInput = useRef<HTMLInputElement>(null)

  const modelLabels = useMemo(() => labels.data ?? [], [labels.data])

  const rows: EvalRow[] = useMemo(
    () =>
      items.map((item) => ({
        id: item.id,
        name: item.name,
        expected: expectedFromPath(item.name, modelLabels),
        predicted: null,
        score: null,
        labels: [],
        inferenceMs: null,
        error: null,
        ...results[item.id],
      })),
    [items, results, modelLabels]
  )
  const summary = useMemo(() => summarize(rows), [rows])

  function load(next: BatchItem[]) {
    setItems(next)
    setResults({})
  }

  async function run() {
    if (!model) return
    setResults({})
    setRunning(true)
    stop.current = false
    for (const item of items) {
      if (stop.current) break
      try {
        const out = await inference.classify(model, {
          kind: "image",
          blob: item.input.blob,
          name: item.input.name,
        })
        const top = out.labels[0]
        setResults((r) => ({
          ...r,
          [item.id]: {
            predicted: top?.label ?? null,
            score: top?.score ?? null,
            labels: out.labels,
            inferenceMs: out.inferenceMs,
          },
        }))
      } catch (err) {
        setResults((r) => ({
          ...r,
          [item.id]: {
            error: err instanceof Error ? err.message : String(err),
          },
        }))
      }
    }
    setRunning(false)
  }

  function exportCsv() {
    downloadText(
      toCsv(rows),
      `${model?.name ?? "evaluation"}-results.csv`,
      "text/csv"
    )
  }

  const progress = items.length
    ? (summary.completed + summary.errors) / items.length
    : 0

  return (
    <>
      <PageHeader
        actions={
          <Button
            variant="outline"
            size="sm"
            disabled={!summary.completed}
            onClick={exportCsv}
          >
            <DownloadIcon />
            Export CSV
          </Button>
        }
      >
        <h1 className="font-medium">Evaluate a model</h1>
      </PageHeader>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
          <Card>
            <CardHeader>
              <CardTitle>Labelled image set</CardTitle>
              <CardDescription>
                Measure how well a detector performs before you rely on it. Pick
                a folder whose sub-folders are named after the model's labels
                (e.g. <code>dataset/nsfw/*.jpg</code>,{" "}
                <code>dataset/normal/*.jpg</code>) to get accuracy, per-label
                precision/recall and a confusion matrix. Unlabelled images still
                get predictions and latency stats.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-wrap items-end gap-3">
                <Field className="w-72">
                  <FieldLabel>Model</FieldLabel>
                  <Select
                    value={model?.id ?? ""}
                    onValueChange={(v) => {
                      setModelId(v)
                      setResults({})
                    }}
                    disabled={running}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select a model" />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORY_ORDER.map((category) => {
                        const items = models.filter(
                          (m) => categoryOf(m) === category
                        )
                        if (items.length === 0) return null
                        return (
                          <SelectGroup key={category}>
                            <SelectLabel>
                              {CATEGORY_META[category].label}
                            </SelectLabel>
                            {items.map((m) => (
                              <SelectItem key={m.id} value={m.id}>
                                {m.name}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        )
                      })}
                    </SelectContent>
                  </Select>
                </Field>
                <input
                  ref={folderInput}
                  type="file"
                  hidden
                  multiple
                  {...{ webkitdirectory: "", directory: "" }}
                  onChange={(e) => {
                    load(imageItems([...(e.target.files ?? [])]))
                    e.target.value = ""
                  }}
                />
                <input
                  ref={filesInput}
                  type="file"
                  hidden
                  multiple
                  accept="image/*"
                  onChange={(e) => {
                    load(imageItems([...(e.target.files ?? [])]))
                    e.target.value = ""
                  }}
                />
                <Button
                  variant="outline"
                  disabled={running}
                  onClick={() => folderInput.current?.click()}
                >
                  <FolderOpenIcon />
                  Choose folder
                </Button>
                <Button
                  variant="outline"
                  disabled={running}
                  onClick={() => filesInput.current?.click()}
                >
                  <ImagesIcon />
                  Choose images
                </Button>
                <div className="ml-auto flex gap-2">
                  {running ? (
                    <Button
                      variant="destructive"
                      onClick={() => (stop.current = true)}
                    >
                      <SquareIcon />
                      Stop
                    </Button>
                  ) : (
                    <Button
                      disabled={!model || items.length === 0}
                      onClick={() => void run()}
                    >
                      <PlayIcon />
                      Run {items.length ? `${items.length} images` : ""}
                    </Button>
                  )}
                </div>
              </div>
              {items.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>
                      {summary.completed + summary.errors} / {items.length}{" "}
                      processed
                      {summary.labelled > 0 &&
                        ` · ${summary.labelled} with ground truth`}
                    </span>
                    {modelLabels.length > 0 && (
                      <span>Model labels: {modelLabels.join(", ")}</span>
                    )}
                  </div>
                  <Progress value={progress * 100} />
                </div>
              )}
            </CardContent>
          </Card>

          {items.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FlaskConicalIcon />
                </EmptyMedia>
                <EmptyTitle>No dataset loaded</EmptyTitle>
                <EmptyDescription>
                  Choose a model and a dataset above, then press Run. Everything
                  stays on this device.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat
                  label="Accuracy"
                  value={
                    summary.accuracy === null
                      ? "—"
                      : formatPercent(summary.accuracy)
                  }
                  hint={
                    summary.labelled
                      ? `${summary.correct}/${summary.labelled} correct`
                      : "No labelled inputs"
                  }
                />
                <Stat label="Mean latency" value={formatMs(summary.meanMs)} />
                <Stat label="p95 latency" value={formatMs(summary.p95Ms)} />
                <Stat
                  label="Errors"
                  value={String(summary.errors)}
                  hint={`${summary.completed} succeeded`}
                />
              </div>

              {summary.labels.length > 0 && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <Card size="sm">
                    <CardHeader>
                      <CardTitle>Per-label metrics</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <table className="w-full text-sm">
                        <thead className="text-muted-foreground">
                          <tr>
                            <th className="text-left font-medium">Label</th>
                            <th className="text-right font-medium">
                              Precision
                            </th>
                            <th className="text-right font-medium">Recall</th>
                            <th className="text-right font-medium">F1</th>
                            <th className="text-right font-medium">Support</th>
                          </tr>
                        </thead>
                        <tbody className="font-mono tabular-nums">
                          {summary.perLabel.map((s) => (
                            <tr key={s.label} className="border-t">
                              <td className="py-1.5 font-sans">{s.label}</td>
                              <td className="text-right">
                                {s.precision === null
                                  ? "—"
                                  : formatPercent(s.precision)}
                              </td>
                              <td className="text-right">
                                {s.recall === null
                                  ? "—"
                                  : formatPercent(s.recall)}
                              </td>
                              <td className="text-right">
                                {s.f1 === null ? "—" : formatPercent(s.f1)}
                              </td>
                              <td className="text-right">{s.support}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </CardContent>
                  </Card>
                  <Card size="sm">
                    <CardHeader>
                      <CardTitle>Confusion matrix</CardTitle>
                      <CardDescription>
                        Rows: expected · Columns: predicted
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="overflow-x-auto">
                      <ConfusionMatrix
                        labels={summary.labels}
                        confusion={summary.confusion}
                      />
                    </CardContent>
                  </Card>
                </div>
              )}

              <ResultsTable rows={rows} />
            </>
          )}
        </div>
      </div>
    </>
  )
}

function Stat({
  label,
  value,
  hint,
}: {
  label: string
  value: string
  hint?: string
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">{value}</CardTitle>
        {hint && <CardDescription className="text-xs">{hint}</CardDescription>}
      </CardHeader>
    </Card>
  )
}

function ConfusionMatrix({
  labels,
  confusion,
}: {
  labels: string[]
  confusion: Record<string, Record<string, number>>
}) {
  const max = Math.max(
    1,
    ...labels.flatMap((e) => labels.map((p) => confusion[e][p]))
  )
  return (
    <table className="text-sm">
      <thead>
        <tr>
          <th />
          {labels.map((p) => (
            <th
              key={p}
              className="px-2 pb-1 text-center text-xs font-medium text-muted-foreground"
            >
              {p}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {labels.map((e) => (
          <tr key={e}>
            <th className="pr-2 text-right text-xs font-medium text-muted-foreground">
              {e}
            </th>
            {labels.map((p) => {
              const v = confusion[e][p]
              return (
                <td key={p} className="p-0.5">
                  <div
                    className={cn(
                      "flex size-12 items-center justify-center rounded-md font-mono text-sm tabular-nums",
                      e === p
                        ? "text-primary-foreground"
                        : v
                          ? "text-destructive-foreground"
                          : "text-muted-foreground"
                    )}
                    style={{
                      backgroundColor:
                        v === 0
                          ? "var(--muted)"
                          : `color-mix(in oklch, ${e === p ? "var(--primary)" : "var(--destructive)"} ${20 + (v / max) * 80}%, transparent)`,
                    }}
                  >
                    {v}
                  </div>
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

import { useForm } from "@tanstack/react-form"
import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import {
  CodeIcon,
  CpuIcon,
  DownloadIcon,
  GlobeIcon,
  HeartIcon,
  LockIcon,
  PlusIcon,
  SearchIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { useDeferredValue, useEffect, useState } from "react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { CATEGORY_META } from "@/components/verify/verdict"
import { usePythonStatus } from "@/hooks/use-python"
import { db, newId } from "@/lib/db"
import { DTYPE_LABELS, preferredDtype } from "@/lib/dtypes"
import { formatCount } from "@/lib/format"
import {
  discoverHubModels,
  fetchHubLabels,
  fetchHubModelInfo,
  searchHubModels,
  type HubCompatibility,
  type HubSearchResult,
} from "@/lib/hf"
import type {
  ModelConfig,
  ModelDevice,
  ModelDtype,
  ModelRuntime,
  ModelTask,
} from "@/lib/types"
import { guessCategory, guessFailLabels } from "@/lib/verdict"

const EMPTY: ModelDtype[] = []
const PAGE = 60

interface FormValue {
  name: string
  runtime: Exclude<ModelRuntime, "api">
  dtype: ModelDtype
  device: ModelDevice
  topK: number
  trustRemoteCode: boolean
}

function hubModelConfig(
  repo: string,
  task: ModelTask,
  availableDtypes: ModelDtype[],
  labels: string[] | undefined,
  value: FormValue
): ModelConfig {
  const failLabels = labels ? guessFailLabels(labels) : undefined
  return {
    id: newId(),
    name: value.name.trim() || repo.split("/").pop()!,
    task,
    ...(failLabels?.length
      ? { failLabels, category: guessCategory(failLabels) }
      : {}),
    source: { kind: "hub", repo },
    runtime: value.runtime,
    ...(value.runtime === "python" && value.trustRemoteCode
      ? { trustRemoteCode: true }
      : {}),
    dtype: value.dtype,
    device: value.device,
    topK: value.topK,
    availableDtypes:
      value.runtime === "python" ? ["fp16", "fp32"] : availableDtypes,
    createdAt: Date.now(),
  }
}

/** Where a repo can run, as badges. */
export function CompatBadges({
  compat,
  gated,
}: {
  compat: HubCompatibility
  gated?: boolean
}) {
  return (
    <span className="flex flex-wrap gap-1">
      {compat.onnx && (
        <Badge variant="secondary" className="gap-1">
          <GlobeIcon />
          Browser
        </Badge>
      )}
      {compat.python && (
        <Badge variant="secondary" className="gap-1">
          <CpuIcon />
          Python
        </Badge>
      )}
      {compat.customCode && (
        <Badge variant="outline" className="gap-1">
          <CodeIcon />
          Custom code
        </Badge>
      )}
      {gated && (
        <Badge variant="outline" className="gap-1">
          <LockIcon />
          Gated
        </Badge>
      )}
      {compat.reason && (
        <Badge variant="outline" className="text-muted-foreground">
          {compat.reason}
        </Badge>
      )}
    </span>
  )
}

function ResultRow({
  model,
  onChoose,
}: {
  model: HubSearchResult
  onChoose: (id: string) => void
}) {
  const runnable = model.compat.onnx || model.compat.python
  return (
    <Item size="sm" asChild>
      <button
        type="button"
        onClick={() => onChoose(model.id)}
        className="text-left"
        disabled={!runnable}
      >
        <ItemContent className="min-w-0">
          <ItemTitle className="w-full truncate">{model.id}</ItemTitle>
          <ItemDescription className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <DownloadIcon className="size-3" />
              {formatCount(model.downloads)}
            </span>
            <span className="inline-flex items-center gap-1">
              <HeartIcon className="size-3" />
              {formatCount(model.likes)}
            </span>
            <CompatBadges compat={model.compat} gated={model.gated} />
          </ItemDescription>
        </ItemContent>
        {runnable && (
          <ItemActions>
            <PlusIcon className="size-4 text-muted-foreground" />
          </ItemActions>
        )}
      </button>
    </Item>
  )
}

export function AddHubModelDialog() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const deferredQuery = useDeferredValue(query)
  const [repo, setRepo] = useState<string | null>(null)
  const [filter, setFilter] = useState<"runnable" | "browser" | "all">(
    "runnable"
  )
  const [limit, setLimit] = useState(PAGE)
  const python = usePythonStatus()
  const desktop = !!window.desktop

  const searching = deferredQuery.trim().length > 0
  const search = useQuery({
    queryKey: ["hub-search", deferredQuery],
    queryFn: ({ signal }) => searchHubModels(deferredQuery, signal),
    enabled: open && !repo && searching,
  })
  const discover = useQuery({
    queryKey: ["hub-discover"],
    queryFn: ({ signal }) => discoverHubModels(signal),
    enabled: open && !repo,
    staleTime: 60 * 60 * 1000,
  })
  const list = searching ? search : discover
  const results = (list.data ?? []).filter((m) =>
    filter === "all"
      ? true
      : filter === "browser"
        ? m.compat.onnx
        : m.compat.onnx || m.compat.python
  )

  const info = useQuery({
    queryKey: ["hub-model", repo],
    queryFn: ({ signal }) => fetchHubModelInfo(repo!, signal),
    enabled: !!repo,
  })

  const labels = useQuery({
    queryKey: ["hub-labels", repo],
    queryFn: ({ signal }) => fetchHubLabels(repo!, "main", signal),
    enabled: !!repo,
    retry: false,
  })
  const guessed = labels.data ? guessFailLabels(labels.data) : []

  const form = useForm({
    defaultValues: {
      name: "",
      runtime: "onnx",
      dtype: "int8",
      device: "wasm",
      topK: 5,
      trustRemoteCode: false,
    } as FormValue,
    onSubmit: async ({ value }) => {
      if (!repo || !info.data?.task) return
      const config = hubModelConfig(
        repo,
        info.data.task,
        info.data.dtypes,
        labels.data,
        value
      )
      await db.models.add(config)
      toast.success(`Added ${config.name}`)
      reset(false)
    },
  })

  function choose(id: string) {
    setRepo(id)
    form.reset()
    form.setFieldValue("name", id.split("/").pop() ?? id)
  }

  // Once we know what the repo ships, default to the best runtime for it.
  const dtypes = info.data?.dtypes ?? EMPTY
  const compat = info.data?.compat
  useEffect(() => {
    if (!compat) return
    if (compat.onnx && dtypes.length) {
      form.setFieldValue("runtime", "onnx")
      form.setFieldValue("dtype", preferredDtype(dtypes))
      form.setFieldValue("device", "wasm")
    } else if (compat.python) {
      form.setFieldValue("runtime", "python")
      form.setFieldValue("dtype", "fp16")
      form.setFieldValue("device", "gpu")
    }
  }, [compat, dtypes, form])

  function reset(keepOpen: boolean) {
    setRepo(null)
    setQuery("")
    setLimit(PAGE)
    form.reset()
    setOpen(keepOpen)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => (o ? setOpen(true) : reset(false))}
    >
      <DialogTrigger asChild>
        <Button>
          <PlusIcon />
          Add from Hugging Face
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add a verification model</DialogTitle>
          <DialogDescription>
            Any Hugging Face image classifier. Models with ONNX weights run in
            the browser; PyTorch models (Transformers, timm, custom code) run in
            the desktop app's Python runtime.
          </DialogDescription>
        </DialogHeader>

        {!repo ? (
          <div className="flex min-w-0 flex-col gap-3">
            <InputGroup>
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                autoFocus
                placeholder="Search image classifiers, or paste a repo id"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setLimit(PAGE)
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    /^[\w.-]+\/[\w.-]+$/.test(query.trim())
                  )
                    choose(query.trim())
                }}
              />
              {list.isFetching && (
                <InputGroupAddon align="inline-end">
                  <Spinner />
                </InputGroupAddon>
              )}
            </InputGroup>
            <div className="flex flex-wrap items-center gap-2">
              <ToggleGroup
                type="single"
                size="sm"
                variant="outline"
                value={filter}
                onValueChange={(v) => {
                  if (v) setFilter(v as typeof filter)
                  setLimit(PAGE)
                }}
              >
                <ToggleGroupItem value="runnable">
                  {desktop ? "Runs here" : "Browser or desktop"}
                </ToggleGroupItem>
                <ToggleGroupItem value="browser">
                  Browser (ONNX)
                </ToggleGroupItem>
                <ToggleGroupItem value="all">All</ToggleGroupItem>
              </ToggleGroup>
              <span className="ml-auto text-xs text-muted-foreground">
                {list.data
                  ? `${results.length} ${searching ? "matching" : "verification"} model${results.length === 1 ? "" : "s"}`
                  : ""}
              </span>
            </div>
            <ScrollArea className="h-96 rounded-md border">
              <div className="flex flex-col p-1">
                {!searching && (
                  <p className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                    NSFW, violence, AI-generated and deepfake classifiers on
                    Hugging Face, most downloaded first
                  </p>
                )}
                {list.isLoading && (
                  <p className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
                    <Spinner /> Searching Hugging Face…
                  </p>
                )}
                {list.error && (
                  <p className="p-3 text-sm text-destructive">
                    {list.error.message}
                  </p>
                )}
                {list.data && results.length === 0 && (
                  <p className="p-3 text-sm text-muted-foreground">
                    No models match. Press Enter to try a repo id directly.
                  </p>
                )}
                {results.slice(0, limit).map((m) => (
                  <ResultRow key={m.id} model={m} onChoose={choose} />
                ))}
                {results.length > limit && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="m-1"
                    onClick={() => setLimit((n) => n + PAGE)}
                  >
                    Show more ({results.length - limit} left)
                  </Button>
                )}
              </div>
            </ScrollArea>
          </div>
        ) : (
          <form
            id="add-hub-model"
            onSubmit={(e) => {
              e.preventDefault()
              void form.handleSubmit()
            }}
          >
            <FieldGroup>
              <div className="flex flex-wrap items-center gap-2">
                <code className="truncate rounded bg-muted px-2 py-1 text-sm">
                  {repo}
                </code>
                {info.isLoading && <Spinner />}
                {compat && (
                  <CompatBadges compat={compat} gated={info.data?.gated} />
                )}
                {guessed.length > 0 && (
                  <Badge variant="secondary">
                    {CATEGORY_META[guessCategory(guessed)].label}
                  </Badge>
                )}
              </div>
              {labels.data && (
                <FieldDescription>
                  Labels: {labels.data.join(", ") || "none"}.{" "}
                  {guessed.length
                    ? `Images fail on ${guessed.join(", ")}.`
                    : "No failing label was recognised; pick one on the Models page after adding."}
                </FieldDescription>
              )}
              {info.error && <FieldError>{info.error.message}</FieldError>}
              {info.data && !info.data.task && (
                <FieldError>
                  This repo isn't tagged as image-classification, so it can't
                  verify images.
                </FieldError>
              )}
              {compat?.reason && <FieldError>{compat.reason}.</FieldError>}

              <form.Field name="name">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor={field.name}>Display name</FieldLabel>
                    <Input
                      id={field.name}
                      value={field.state.value}
                      onChange={(e) => field.handleChange(e.target.value)}
                      onBlur={field.handleBlur}
                    />
                  </Field>
                )}
              </form.Field>

              <form.Subscribe selector={(s) => s.values}>
                {(values) => (
                  <>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                      <form.Field name="runtime">
                        {(field) => (
                          <Field>
                            <FieldLabel>Runs in</FieldLabel>
                            <Select
                              value={field.state.value}
                              onValueChange={(v) => {
                                const runtime = v as FormValue["runtime"]
                                field.handleChange(runtime)
                                if (runtime === "python") {
                                  form.setFieldValue("dtype", "fp16")
                                  form.setFieldValue("device", "gpu")
                                } else {
                                  form.setFieldValue(
                                    "dtype",
                                    preferredDtype(dtypes)
                                  )
                                  form.setFieldValue("device", "wasm")
                                }
                              }}
                            >
                              <SelectTrigger className="w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem
                                  value="onnx"
                                  disabled={!compat?.onnx}
                                >
                                  Browser (ONNX)
                                </SelectItem>
                                <SelectItem
                                  value="python"
                                  disabled={!compat?.python || !desktop}
                                >
                                  Python (PyTorch)
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </Field>
                        )}
                      </form.Field>
                      {values.runtime === "onnx" ? (
                        <>
                          <form.Field name="dtype">
                            {(field) => (
                              <Field>
                                <FieldLabel>Weights</FieldLabel>
                                <Select
                                  value={field.state.value}
                                  onValueChange={(v) =>
                                    field.handleChange(v as ModelDtype)
                                  }
                                  disabled={dtypes.length === 0}
                                >
                                  <SelectTrigger className="w-full">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {dtypes.map((d) => (
                                      <SelectItem key={d} value={d}>
                                        {DTYPE_LABELS[d]}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </Field>
                            )}
                          </form.Field>
                          <form.Field name="device">
                            {(field) => (
                              <Field>
                                <FieldLabel>Device</FieldLabel>
                                <Select
                                  value={field.state.value}
                                  onValueChange={(v) =>
                                    field.handleChange(v as ModelDevice)
                                  }
                                >
                                  <SelectTrigger className="w-full">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="wasm">
                                      WASM (CPU)
                                    </SelectItem>
                                    <SelectItem value="webgpu">
                                      WebGPU
                                    </SelectItem>
                                  </SelectContent>
                                </Select>
                              </Field>
                            )}
                          </form.Field>
                        </>
                      ) : (
                        <>
                          <form.Field name="dtype">
                            {(field) => (
                              <Field>
                                <FieldLabel>Precision</FieldLabel>
                                <Select
                                  value={field.state.value}
                                  onValueChange={(v) =>
                                    field.handleChange(v as ModelDtype)
                                  }
                                >
                                  <SelectTrigger className="w-full">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="fp16">fp16</SelectItem>
                                    <SelectItem value="fp32">fp32</SelectItem>
                                  </SelectContent>
                                </Select>
                              </Field>
                            )}
                          </form.Field>
                          <form.Field name="device">
                            {(field) => (
                              <Field>
                                <FieldLabel>Device</FieldLabel>
                                <Select
                                  value={field.state.value}
                                  onValueChange={(v) =>
                                    field.handleChange(v as ModelDevice)
                                  }
                                >
                                  <SelectTrigger className="w-full">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="gpu">GPU</SelectItem>
                                    <SelectItem value="cpu">CPU</SelectItem>
                                  </SelectContent>
                                </Select>
                              </Field>
                            )}
                          </form.Field>
                        </>
                      )}
                      <form.Field
                        name="topK"
                        validators={{
                          onChange: ({ value }) =>
                            value < 1 || value > 100
                              ? "Between 1 and 100"
                              : undefined,
                        }}
                      >
                        {(field) => (
                          <Field
                            data-invalid={field.state.meta.errors.length > 0}
                          >
                            <FieldLabel htmlFor={field.name}>Top K</FieldLabel>
                            <Input
                              id={field.name}
                              type="number"
                              min={1}
                              max={100}
                              value={field.state.value}
                              onChange={(e) =>
                                field.handleChange(e.target.valueAsNumber || 0)
                              }
                              aria-invalid={field.state.meta.errors.length > 0}
                            />
                            <FieldError>
                              {field.state.meta.errors.join(", ")}
                            </FieldError>
                          </Field>
                        )}
                      </form.Field>
                    </div>

                    {values.runtime === "onnx" ? (
                      <FieldDescription>
                        int8 / q8 weights are ~4× smaller than fp32 and usually
                        the fastest on CPU, but they fall back to the CPU on
                        WebGPU. Use fp16 (or fp32) with WebGPU.
                      </FieldDescription>
                    ) : (
                      <FieldDescription>
                        Weights download to the Hugging Face cache on first use.
                        {python &&
                          python.state !== "running" &&
                          python.state !== "installed" &&
                          python.state !== "starting" && (
                            <>
                              {" "}
                              The Python runtime isn't installed yet: set it up
                              in{" "}
                              <Link
                                to="/settings"
                                className="underline underline-offset-4"
                              >
                                Policy & settings
                              </Link>
                              .
                            </>
                          )}
                      </FieldDescription>
                    )}
                    {!desktop && compat?.python && !compat.onnx && (
                      <FieldError>
                        This model has PyTorch weights only, so it runs in the
                        desktop app's Python runtime, not the browser.
                      </FieldError>
                    )}

                    {values.runtime === "python" && compat?.customCode && (
                      <Alert variant="destructive">
                        <TriangleAlertIcon />
                        <AlertTitle>This model runs its own code</AlertTitle>
                        <AlertDescription>
                          <p>
                            Loading it executes Python files from{" "}
                            <code>{repo}</code> on this computer with your
                            user's permissions. Only allow repos you trust.
                          </p>
                          <form.Field name="trustRemoteCode">
                            {(field) => (
                              <label className="mt-2 flex items-center gap-2 text-foreground">
                                <Checkbox
                                  checked={field.state.value}
                                  onCheckedChange={(v) =>
                                    field.handleChange(v === true)
                                  }
                                />
                                Allow code from this repo to run
                              </label>
                            )}
                          </form.Field>
                        </AlertDescription>
                      </Alert>
                    )}
                  </>
                )}
              </form.Subscribe>
            </FieldGroup>
          </form>
        )}

        {repo && (
          <DialogFooter>
            {repo && (
              <Button variant="outline" onClick={() => setRepo(null)}>
                Back
              </Button>
            )}
            {repo && (
              <form.Subscribe
                selector={(s) =>
                  [s.canSubmit, s.isSubmitting, s.values] as const
                }
              >
                {([canSubmit, isSubmitting, values]) => {
                  const runnable =
                    values.runtime === "onnx"
                      ? !!compat?.onnx && dtypes.length > 0
                      : !!compat?.python &&
                        desktop &&
                        (!compat.customCode || values.trustRemoteCode)
                  return (
                    <Button
                      type="submit"
                      form="add-hub-model"
                      disabled={
                        !canSubmit ||
                        isSubmitting ||
                        !info.data?.task ||
                        !runnable
                      }
                    >
                      {isSubmitting && <Spinner />}
                      Add model
                    </Button>
                  )
                }}
              </form.Subscribe>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}

import { useForm } from "@tanstack/react-form"
import { useQuery } from "@tanstack/react-query"
import { DownloadIcon, HeartIcon, PlusIcon, SearchIcon } from "lucide-react"
import { useDeferredValue, useEffect, useState } from "react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { db, newId } from "@/lib/db"
import { DTYPE_LABELS, preferredDtype } from "@/lib/dtypes"
import { formatCount } from "@/lib/format"
import { fetchHubModelInfo, searchHubModels } from "@/lib/hf"
import type {
  ModelConfig,
  ModelDevice,
  ModelDtype,
  ModelTask,
} from "@/lib/types"

const EMPTY: ModelDtype[] = []

function hubModelConfig(
  repo: string,
  task: ModelTask,
  availableDtypes: ModelDtype[],
  value: { name: string; dtype: ModelDtype; device: ModelDevice; topK: number }
): ModelConfig {
  return {
    id: newId(),
    name: value.name.trim() || repo.split("/").pop()!,
    task,
    source: { kind: "hub", repo },
    dtype: value.dtype,
    device: value.device,
    topK: value.topK,
    availableDtypes,
    createdAt: Date.now(),
  }
}

export function AddHubModelDialog() {
  const [open, setOpen] = useState(false)
  const [task, setTask] = useState<ModelTask>("image-classification")
  const [query, setQuery] = useState("")
  const deferredQuery = useDeferredValue(query)
  const [repo, setRepo] = useState<string | null>(null)

  const search = useQuery({
    queryKey: ["hub-search", task, deferredQuery],
    queryFn: ({ signal }) => searchHubModels(deferredQuery, task, signal),
    enabled: open && !repo,
  })

  const info = useQuery({
    queryKey: ["hub-model", repo],
    queryFn: ({ signal }) => fetchHubModelInfo(repo!, signal),
    enabled: !!repo,
  })

  const form = useForm({
    defaultValues: {
      name: "",
      dtype: "int8" as ModelDtype,
      device: "wasm" as ModelDevice,
      topK: 5,
    },
    onSubmit: async ({ value }) => {
      if (!repo || !info.data?.task) return
      const config = hubModelConfig(
        repo,
        info.data.task,
        info.data.dtypes,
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

  // Once we know the dtypes the repo ships, default to the preferred one.
  const dtypes = info.data?.dtypes ?? EMPTY
  useEffect(() => {
    if (dtypes.length) form.setFieldValue("dtype", preferredDtype(dtypes))
  }, [dtypes, form])

  function reset(keepOpen: boolean) {
    setRepo(null)
    setQuery("")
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
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add a Hugging Face model</DialogTitle>
          <DialogDescription>
            Any repo with transformers.js-style ONNX weights (
            <code>onnx/model_*.onnx</code>) works. Weights download once and are
            cached in the browser.
          </DialogDescription>
        </DialogHeader>

        {!repo ? (
          <div className="flex min-w-0 flex-col gap-3">
            <Tabs value={task} onValueChange={(v) => setTask(v as ModelTask)}>
              <TabsList className="w-full">
                <TabsTrigger value="image-classification">Image</TabsTrigger>
                <TabsTrigger value="text-classification">Text</TabsTrigger>
              </TabsList>
            </Tabs>
            <InputGroup>
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                autoFocus
                placeholder="Search, or paste a repo id like onnx-community/nsfw_image_detection-ONNX"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    /^[\w.-]+\/[\w.-]+$/.test(query.trim())
                  )
                    choose(query.trim())
                }}
              />
              {search.isFetching && (
                <InputGroupAddon align="inline-end">
                  <Spinner />
                </InputGroupAddon>
              )}
            </InputGroup>
            <ScrollArea className="h-72 rounded-md border">
              <div className="flex flex-col p-1">
                {search.error && (
                  <p className="p-3 text-sm text-destructive">
                    {search.error.message}
                  </p>
                )}
                {search.data?.length === 0 && (
                  <p className="p-3 text-sm text-muted-foreground">
                    No transformers.js models match. Press Enter to try the repo
                    id directly.
                  </p>
                )}
                {search.data?.map((m) => (
                  <Item key={m.id} size="sm" asChild>
                    <button
                      type="button"
                      onClick={() => choose(m.id)}
                      className="text-left"
                    >
                      <ItemContent className="min-w-0">
                        <ItemTitle className="truncate">{m.id}</ItemTitle>
                        <ItemDescription className="flex gap-3">
                          <span className="inline-flex items-center gap-1">
                            <DownloadIcon className="size-3" />
                            {formatCount(m.downloads)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <HeartIcon className="size-3" />
                            {formatCount(m.likes)}
                          </span>
                        </ItemDescription>
                      </ItemContent>
                      <ItemActions>
                        <PlusIcon className="size-4 text-muted-foreground" />
                      </ItemActions>
                    </button>
                  </Item>
                ))}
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
                {info.data?.task && (
                  <Badge variant="secondary">{info.data.task}</Badge>
                )}
              </div>
              {info.error && <FieldError>{info.error.message}</FieldError>}
              {info.data && !info.data.task && (
                <FieldError>
                  This repo isn't tagged as image- or text-classification, so it
                  can't be tested here.
                </FieldError>
              )}
              {info.data?.task && dtypes.length === 0 && (
                <FieldError>
                  No ONNX weights found under onnx/. Look for an "-ONNX" port of
                  this model.
                </FieldError>
              )}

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

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <form.Field name="dtype">
                  {(field) => (
                    <Field>
                      <FieldLabel>Weights (dtype)</FieldLabel>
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
                          <SelectItem value="wasm">WASM (CPU)</SelectItem>
                          <SelectItem value="webgpu">WebGPU</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                </form.Field>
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
                    <Field data-invalid={field.state.meta.errors.length > 0}>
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
              <FieldDescription>
                int8 / q8 weights are ~4× smaller than fp32 and usually the
                fastest on CPU. fp16 is a good fit for WebGPU.
              </FieldDescription>
            </FieldGroup>
          </form>
        )}

        <DialogFooter>
          {repo && (
            <Button variant="outline" onClick={() => setRepo(null)}>
              Back
            </Button>
          )}
          {repo && (
            <form.Subscribe
              selector={(s) => [s.canSubmit, s.isSubmitting] as const}
            >
              {([canSubmit, isSubmitting]) => (
                <Button
                  type="submit"
                  form="add-hub-model"
                  disabled={
                    !canSubmit ||
                    isSubmitting ||
                    !info.data?.task ||
                    dtypes.length === 0
                  }
                >
                  {isSubmitting && <Spinner />}
                  Add model
                </Button>
              )}
            </form.Subscribe>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

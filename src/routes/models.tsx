import { createFileRoute } from "@tanstack/react-router"
import {
  BoxesIcon,
  CloudIcon,
  CodeIcon,
  HardDriveIcon,
  PackagePlusIcon,
  PlayIcon,
  PowerOffIcon,
  Trash2Icon,
} from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import { AddHubModelDialog } from "@/components/models/add-hub-model-dialog"
import { ConnectApiDialog } from "@/components/models/connect-api-dialog"
import { ImportLocalModelDialog } from "@/components/models/import-local-model-dialog"
import {
  CategorySelect,
  FailLabelsPicker,
} from "@/components/models/model-policy"
import { ModelStatusBadge } from "@/components/models/model-status"
import { PageHeader } from "@/components/page-header"
import { CATEGORY_META, CATEGORY_ORDER } from "@/components/verify/verdict"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { useModelFileStats, useModels } from "@/hooks/use-data"
import { useSettings } from "@/hooks/use-settings"
import {
  inference,
  missingPackagesFrom,
  useModelStatus,
} from "@/inference/client"
import { runtimeOf } from "@/inference/protocol"
import { apiSummary } from "@/lib/api-providers"
import { db, deleteModel } from "@/lib/db"
import { toggleDetector } from "@/lib/detectors"
import { DTYPE_LABELS, slowOnWebGpu, webGpuDtype } from "@/lib/dtypes"
import { formatBytes } from "@/lib/format"
import { categoryOf } from "@/lib/verdict"
import type { ModelConfig, ModelDevice, ModelDtype } from "@/lib/types"

export const Route = createFileRoute("/models")({ component: ModelsPage })

function ModelsPage() {
  const models = useModels()
  return (
    <>
      <PageHeader actions={<ImportLocalModelDialog />}>
        <h1 className="font-medium">Models</h1>
      </PageHeader>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold">Verification models</h2>
              <p className="text-sm text-muted-foreground">
                Each model or API is a detector. Enable the ones new
                verifications should run, choose which labels fail an image, and
                pick where it runs.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <ConnectApiDialog />
              <AddHubModelDialog />
            </div>
          </div>
          {models.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BoxesIcon />
                </EmptyMedia>
                <EmptyTitle>No models</EmptyTitle>
                <EmptyDescription>
                  Add one from Hugging Face, import a folder from disk, or
                  connect an API.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            CATEGORY_ORDER.map((category) => {
              const items = models.filter((m) => categoryOf(m) === category)
              if (items.length === 0) return null
              const meta = CATEGORY_META[category]
              const Icon = meta.icon
              return (
                <section key={category} className="flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Icon className="size-4 text-muted-foreground" />
                    <h3 className="text-sm font-medium">{meta.label}</h3>
                    <span className="truncate text-xs text-muted-foreground">
                      {meta.description}
                    </span>
                  </div>
                  <ItemGroup>
                    {items.map((m) => (
                      <ModelRow key={m.id} model={m} />
                    ))}
                  </ItemGroup>
                </section>
              )
            })
          )}
        </div>
      </div>
    </>
  )
}

function ModelRow({ model }: { model: ModelConfig }) {
  const runtime = runtimeOf(model)
  const status = useModelStatus(model)
  const missing = missingPackagesFrom(status.error)
  const [installing, setInstalling] = useState(false)
  const files = useModelFileStats(model.id)
  const models = useModels()
  const [settings, updateSettings] = useSettings()
  const enabled = settings.defaultModelIds.includes(model.id)
  const TaskIcon = CATEGORY_META[categoryOf(model)].icon

  async function change(patch: Partial<Pick<ModelConfig, "dtype" | "device">>) {
    // 8-bit weights run on the CPU under WebGPU, so moving a quantized model to
    // the GPU as-is would make it slower. Pick GPU-friendly weights instead.
    if (patch.device === "webgpu" && slowOnWebGpu(model.dtype)) {
      const dtype = webGpuDtype(model.availableDtypes)
      if (dtype) {
        patch = { ...patch, dtype }
        toast.info(
          `Switched ${model.name} to ${dtype} weights: ${model.dtype} runs on the CPU under WebGPU.`
        )
      }
    }
    // The old session is keyed by dtype/device; free it before switching.
    await inference.unload(model)
    await db.models.update(model.id, patch)
  }

  async function load() {
    try {
      await inference.load(model)
      toast.success(`${model.name} is ready`)
    } catch (err) {
      toast.error(
        `${model.name}: ${err instanceof Error ? err.message : String(err)}`
      )
    }
  }

  async function installMissing() {
    const desktop = window.desktop
    if (!desktop) return
    setInstalling(true)
    const status = await desktop.python.installPackages(missing)
    setInstalling(false)
    if (status.error) toast.error(status.error)
    else {
      toast.success(`Installed ${missing.join(", ")}`)
      void load()
    }
  }

  return (
    <Item variant="outline">
      <ItemMedia variant="icon">
        <TaskIcon />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="flex-wrap">
          {model.name}
          {model.source.kind === "local" && (
            <Badge variant="secondary" className="gap-1">
              <HardDriveIcon />
              Local{files ? ` · ${formatBytes(files.bytes)}` : ""}
            </Badge>
          )}
          {runtime === "python" && (
            <Badge variant="secondary">Python · PyTorch</Badge>
          )}
          {runtime === "api" && (
            <Badge variant="secondary" className="gap-1">
              <CloudIcon />
              API
            </Badge>
          )}
          {model.trustRemoteCode && (
            <Badge variant="outline" className="gap-1">
              <CodeIcon />
              Custom code
            </Badge>
          )}
        </ItemTitle>
        <ItemDescription className="truncate">
          {model.source.kind === "hub" ? (
            <a
              href={`https://huggingface.co/${model.source.repo}`}
              target="_blank"
              rel="noreferrer"
              className="underline-offset-4 hover:underline"
            >
              {model.source.repo}
            </a>
          ) : model.source.kind === "local" ? (
            model.source.folderName
          ) : (
            apiSummary(model.source.api)
          )}
          {model.description ? ` — ${model.description}` : ""}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <ModelStatusBadge model={model} />
        <div className="flex items-center gap-2">
          <Switch
            id={`enabled-${model.id}`}
            checked={enabled}
            onCheckedChange={(v) =>
              updateSettings({
                defaultModelIds: toggleDetector(
                  settings.defaultModelIds,
                  model.id,
                  v,
                  models
                ),
              })
            }
          />
          <Label
            htmlFor={`enabled-${model.id}`}
            className="w-14 text-xs font-normal text-muted-foreground"
          >
            {enabled ? "Enabled" : "Disabled"}
          </Label>
        </div>
      </ItemActions>
      <ItemFooter className="flex-wrap justify-start gap-2">
        <FailLabelsPicker model={model} />
        <CategorySelect model={model} />
        {runtime === "onnx" && (
          <>
            <Select
              value={model.dtype}
              onValueChange={(v) => void change({ dtype: v as ModelDtype })}
            >
              <SelectTrigger size="sm" className="w-48" aria-label="Weights">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {model.availableDtypes.map((d) => (
                  <SelectItem key={d} value={d}>
                    {DTYPE_LABELS[d]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={model.device}
              onValueChange={(v) => void change({ device: v as ModelDevice })}
            >
              <SelectTrigger size="sm" className="w-36" aria-label="Device">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="wasm">WASM (CPU)</SelectItem>
                <SelectItem value="webgpu">WebGPU</SelectItem>
              </SelectContent>
            </Select>
            {model.device === "webgpu" && slowOnWebGpu(model.dtype) && (
              <span className="text-xs text-muted-foreground">
                {model.dtype} falls back to the CPU on WebGPU. Use fp16 or fp32
                for GPU speed.
              </span>
            )}
          </>
        )}
        {runtime === "python" && (
          <>
            <Select
              value={model.dtype === "fp32" ? "fp32" : "fp16"}
              onValueChange={(v) => void change({ dtype: v as ModelDtype })}
            >
              <SelectTrigger size="sm" className="w-44" aria-label="Precision">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="fp16">fp16 (GPU)</SelectItem>
                <SelectItem value="fp32">fp32 (full precision)</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={model.device === "cpu" ? "cpu" : "gpu"}
              onValueChange={(v) => void change({ device: v as ModelDevice })}
            >
              <SelectTrigger size="sm" className="w-36" aria-label="Device">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="gpu">GPU</SelectItem>
                <SelectItem value="cpu">CPU</SelectItem>
              </SelectContent>
            </Select>
          </>
        )}
        {runtime === "api" && <ConnectApiDialog model={model} />}
        <div className="ml-auto flex gap-1">
          {runtime === "api" ? null : status.state === "ready" ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void inference.unload(model)}
            >
              <PowerOffIcon />
              Unload
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              disabled={status.state === "loading"}
              onClick={() => void load()}
            >
              <PlayIcon />
              Load
            </Button>
          )}
          <AlertDialog>
            <Tooltip>
              <TooltipTrigger asChild>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete ${model.name}`}
                  >
                    <Trash2Icon />
                  </Button>
                </AlertDialogTrigger>
              </TooltipTrigger>
              <TooltipContent>Remove model</TooltipContent>
            </Tooltip>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Remove {model.name}?</AlertDialogTitle>
                <AlertDialogDescription>
                  {model.source.kind === "local"
                    ? "The imported files will be deleted from this browser."
                    : runtime === "api"
                      ? "Its saved key is deleted with it."
                      : runtime === "python"
                        ? "Downloaded weights stay in the Hugging Face cache and can be re-added later."
                        : "Downloaded weights stay in the browser cache and can be re-added later."}{" "}
                  Past verification results are kept.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={async () => {
                    await inference.unload(model)
                    await deleteModel(model.id)
                  }}
                >
                  Remove
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </ItemFooter>
      {status.state === "error" && (
        <div className="flex basis-full flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 text-sm break-words whitespace-pre-line text-destructive">
            {status.error}
          </p>
          {missing.length > 0 && window.desktop && (
            <Button
              size="sm"
              variant="outline"
              disabled={installing}
              onClick={() => void installMissing()}
            >
              <PackagePlusIcon />
              {installing ? "Installing…" : `Install ${missing.join(", ")}`}
            </Button>
          )}
        </div>
      )}
    </Item>
  )
}

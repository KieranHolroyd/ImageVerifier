import { createFileRoute } from "@tanstack/react-router"
import {
  BoxesIcon,
  HardDriveIcon,
  ImageIcon,
  PlayIcon,
  PowerOffIcon,
  Trash2Icon,
  TypeIcon,
} from "lucide-react"
import { toast } from "sonner"

import { AddHubModelDialog } from "@/components/models/add-hub-model-dialog"
import { ImportLocalModelDialog } from "@/components/models/import-local-model-dialog"
import { ModelStatusBadge } from "@/components/models/model-status"
import { PageHeader } from "@/components/page-header"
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
import { useModelFileStats, useModels } from "@/hooks/use-data"
import { inference, useModelStatus } from "@/inference/client"
import { specFor } from "@/inference/protocol"
import { db, deleteModel } from "@/lib/db"
import { DTYPE_LABELS } from "@/lib/dtypes"
import { formatBytes } from "@/lib/format"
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
              <h2 className="text-lg font-semibold">Classifier models</h2>
              <p className="text-sm text-muted-foreground">
                Choose weights and a backend per model. Changing either loads a
                fresh session on the next run.
              </p>
            </div>
            <AddHubModelDialog />
          </div>
          {models.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BoxesIcon />
                </EmptyMedia>
                <EmptyTitle>No models</EmptyTitle>
                <EmptyDescription>
                  Add one from Hugging Face or import a folder from disk.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ItemGroup>
              {models.map((m) => (
                <ModelRow key={m.id} model={m} />
              ))}
            </ItemGroup>
          )}
        </div>
      </div>
    </>
  )
}

function ModelRow({ model }: { model: ModelConfig }) {
  const spec = specFor(model)
  const status = useModelStatus(spec.key)
  const files = useModelFileStats(model.id)
  const TaskIcon = model.task === "image-classification" ? ImageIcon : TypeIcon

  async function change(patch: Partial<Pick<ModelConfig, "dtype" | "device">>) {
    // The old session is keyed by dtype/device; free it before switching.
    await inference.unload(spec.key)
    await db.models.update(model.id, patch)
  }

  async function load() {
    try {
      await inference.load(spec)
      toast.success(`${model.name} is ready`)
    } catch (err) {
      toast.error(
        `${model.name}: ${err instanceof Error ? err.message : String(err)}`
      )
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
          ) : (
            model.source.folderName
          )}
          {model.description ? ` — ${model.description}` : ""}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <ModelStatusBadge model={model} />
      </ItemActions>
      <ItemFooter className="flex-wrap justify-start gap-2">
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
        <div className="ml-auto flex gap-1">
          {status.state === "ready" ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void inference.unload(spec.key)}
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
                    : "Downloaded weights stay in the browser cache and can be re-added later."}{" "}
                  Past chat results are kept.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={async () => {
                    await inference.unload(spec.key)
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
        <p className="basis-full text-sm text-destructive">{status.error}</p>
      )}
    </Item>
  )
}

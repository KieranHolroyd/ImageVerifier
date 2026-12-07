import { FolderOpenIcon, FolderUpIcon } from "lucide-react"
import { useRef, useState } from "react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { CATEGORY_META } from "@/components/verify/verdict"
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
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { newId, saveLocalModel } from "@/lib/db"
import { DTYPE_LABELS, preferredDtype } from "@/lib/dtypes"
import { formatBytes } from "@/lib/format"
import { guessCategory, guessFailLabels } from "@/lib/verdict"
import { analyzeLocalModel, type LocalModelAnalysis } from "@/lib/local-model"
import type { ModelDtype } from "@/lib/types"

export function ImportLocalModelDialog() {
  const [open, setOpen] = useState(false)
  const [analysis, setAnalysis] = useState<LocalModelAnalysis | null>(null)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState("")
  const [dtype, setDtype] = useState<ModelDtype>("int8")
  const picker = useRef<HTMLInputElement>(null)

  async function onPick(files: FileList | null) {
    if (!files?.length) return
    setBusy(true)
    try {
      const result = await analyzeLocalModel(
        [...files].map((f) => ({
          path: f.webkitRelativePath || f.name,
          blob: f,
        }))
      )
      setAnalysis(result)
      setName(result.folderName)
      setDtype(preferredDtype(result.dtypes))
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    if (!analysis?.task) return
    setBusy(true)
    const failLabels = guessFailLabels(analysis.labels)
    try {
      await saveLocalModel(
        {
          id: newId(),
          name: name.trim() || analysis.folderName,
          task: analysis.task,
          ...(failLabels.length
            ? { failLabels, category: guessCategory(failLabels) }
            : {}),
          source: { kind: "local", folderName: analysis.folderName },
          dtype,
          device: "wasm",
          topK: Math.max(2, Math.min(10, analysis.labels.length || 5)),
          availableDtypes: analysis.dtypes,
          description: analysis.labels.length
            ? `Labels: ${analysis.labels.join(", ")}`
            : undefined,
          createdAt: Date.now(),
        },
        analysis.files
      )
      toast.success(`Imported ${name}`)
      close()
    } catch (err) {
      toast.error(
        `Import failed: ${err instanceof Error ? err.message : String(err)}`
      )
    } finally {
      setBusy(false)
    }
  }

  function close() {
    setOpen(false)
    setAnalysis(null)
  }

  const totalBytes = analysis?.files.reduce((s, f) => s + f.blob.size, 0) ?? 0

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <FolderUpIcon />
          Import local folder
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import a local model</DialogTitle>
          <DialogDescription>
            Pick a folder exported with 🤗 Optimum / transformers.js:{" "}
            <code>config.json</code>, a preprocessor or tokenizer config, and{" "}
            <code>onnx/model*.onnx</code>. Files are copied into this browser's
            storage and never uploaded.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={picker}
          type="file"
          hidden
          multiple
          // Directory picking is non-standard but supported by Chromium, Firefox, Safari and Electron.
          {...{ webkitdirectory: "", directory: "" }}
          onChange={(e) => {
            void onPick(e.target.files)
            e.target.value = ""
          }}
        />

        {!analysis ? (
          <Button
            variant="outline"
            className="h-28 flex-col border-dashed"
            onClick={() => picker.current?.click()}
            disabled={busy}
          >
            {busy ? <Spinner /> : <FolderOpenIcon className="size-6" />}
            Choose model folder…
          </Button>
        ) : (
          <FieldGroup>
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="secondary">
                {analysis.task
                  ? CATEGORY_META[
                      guessCategory(guessFailLabels(analysis.labels))
                    ].label
                  : "unsupported model"}
              </Badge>
              <Badge variant="outline">{analysis.files.length} files</Badge>
              <Badge variant="outline">{formatBytes(totalBytes)}</Badge>
              {analysis.labels.slice(0, 6).map((l) => (
                <Badge key={l} variant="outline">
                  {l}
                </Badge>
              ))}
            </div>
            {analysis.errors.length > 0 && (
              <Alert variant="destructive">
                <AlertTitle>This folder can't be loaded</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc pl-4">
                    {analysis.errors.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            {analysis.warnings.length > 0 && (
              <Alert>
                <AlertTitle>Heads up</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc pl-4">
                    {analysis.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            <Field>
              <FieldLabel htmlFor="local-name">Display name</FieldLabel>
              <Input
                id="local-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel>Weights (dtype)</FieldLabel>
              <Select
                value={dtype}
                onValueChange={(v) => setDtype(v as ModelDtype)}
              >
                <SelectTrigger
                  className="w-full"
                  disabled={analysis.dtypes.length === 0}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {analysis.dtypes.map((d) => (
                    <SelectItem key={d} value={d}>
                      {DTYPE_LABELS[d]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </FieldGroup>
        )}

        <DialogFooter>
          {analysis && (
            <Button variant="outline" onClick={() => setAnalysis(null)}>
              Choose another
            </Button>
          )}
          <Button
            onClick={() => void save()}
            disabled={!analysis || analysis.errors.length > 0 || busy}
          >
            {busy && analysis && <Spinner />}
            Import
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

import { detectDtypes } from "@/lib/dtypes"
import type { ModelDtype, ModelTask } from "@/lib/types"

export interface PickedFile {
  /** Path relative to the picked folder, e.g. `my-model/onnx/model_int8.onnx`. */
  path: string
  blob: Blob
}

export interface LocalModelAnalysis {
  folderName: string
  files: PickedFile[]
  task: ModelTask | null
  dtypes: ModelDtype[]
  labels: string[]
  errors: string[]
  warnings: string[]
}

interface HFConfig {
  architectures?: string[]
  id2label?: Record<string, string>
}

const KEEP = /\.(json|onnx|onnx_data|txt|model)$/i

/** Strip the shared top-level folder and drop files transformers.js won't use. */
export function normalizePaths(files: PickedFile[]): {
  folderName: string
  files: PickedFile[]
} {
  const parts = files.map((f) => f.path.split("/").filter(Boolean))
  const first = parts[0]?.[0]
  const shared =
    first !== undefined && parts.every((p) => p.length > 1 && p[0] === first)
  const normalized = files
    .map((f, i) => ({
      blob: f.blob,
      path: (shared ? parts[i].slice(1) : parts[i]).join("/"),
    }))
    .filter(
      (f) =>
        KEEP.test(f.path) && !f.path.split("/").some((s) => s.startsWith("."))
    )
    // transformers.js looks for weights under onnx/; accept them at the root too.
    .map((f) =>
      /^[^/]+\.onnx(_data)?$/i.test(f.path)
        ? { ...f, path: `onnx/${f.path}` }
        : f
    )
  return { folderName: shared ? first : "model", files: normalized }
}

export function taskFromArchitectures(
  architectures: string[] | undefined
): ModelTask | null {
  const arch = architectures?.[0] ?? ""
  if (/ForImageClassification$/.test(arch)) return "image-classification"
  if (/ForSequenceClassification$/.test(arch)) return "text-classification"
  return null
}

export async function analyzeLocalModel(
  picked: PickedFile[]
): Promise<LocalModelAnalysis> {
  const { folderName, files } = normalizePaths(picked)
  const errors: string[] = []
  const warnings: string[] = []
  const byPath = new Map(files.map((f) => [f.path, f]))

  let config: HFConfig = {}
  const configFile = byPath.get("config.json")
  if (!configFile) {
    errors.push(
      "config.json is missing. Export the model with 🤗 Optimum (optimum-cli export onnx) so the folder has config.json and onnx/model*.onnx."
    )
  } else {
    try {
      config = JSON.parse(await configFile.blob.text()) as HFConfig
    } catch {
      errors.push("config.json is not valid JSON.")
    }
  }

  const dtypes = detectDtypes(files.map((f) => f.path))
  if (dtypes.length === 0)
    errors.push(
      "No ONNX weights found. Expected onnx/model.onnx or a variant such as onnx/model_int8.onnx."
    )

  const task = taskFromArchitectures(config.architectures)
  if (configFile && !task)
    errors.push(
      `Unsupported architecture "${config.architectures?.[0] ?? "unknown"}". Supported: *ForImageClassification, *ForSequenceClassification.`
    )

  if (
    task === "image-classification" &&
    !byPath.has("preprocessor_config.json")
  )
    warnings.push(
      "preprocessor_config.json not found; image preprocessing may fail."
    )
  if (task === "text-classification" && !byPath.has("tokenizer.json"))
    warnings.push("tokenizer.json not found; tokenization may fail.")

  const labels = Object.entries(config.id2label ?? {})
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, label]) => label)

  return { folderName, files, task, dtypes, labels, errors, warnings }
}

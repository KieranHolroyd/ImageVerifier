import type {
  LabelScore,
  ModelConfig,
  ModelDevice,
  ModelDtype,
  ModelRuntime,
  ModelTask,
} from "@/lib/types"

export const runtimeOf = (
  model: Pick<ModelConfig, "runtime" | "source">
): ModelRuntime =>
  model.source.kind === "api" ? "api" : (model.runtime ?? "onnx")

/** Path prefix that the worker serves from IndexedDB instead of the network. */
export const LOCAL_MODEL_PREFIX = "/__local_models__/"

export interface WorkerModelSpec {
  /** Identifies one loaded pipeline: same model with another dtype/device is a different key. */
  key: string
  modelId: string
  task: ModelTask
  /** Hub repo id, or `local/<modelId>` for imported folders. */
  ref: string
  local: boolean
  revision?: string
  dtype: ModelDtype
  device: ModelDevice
  topK: number
}

export interface WorkerInput {
  kind: "image"
  blob: Blob
}

export interface ClassifyOutput {
  labels: LabelScore[]
  inferenceMs: number
  loadMs: number | null
}

export type WorkerRequest =
  | { type: "init"; id: number; ortBaseUrl: string }
  | { type: "load"; id: number; spec: WorkerModelSpec }
  | { type: "classify"; id: number; spec: WorkerModelSpec; input: WorkerInput }
  | { type: "unload"; id: number; key?: string }

export type ModelLoadState = "idle" | "loading" | "ready" | "error"

export type WorkerEvent =
  | { type: "ok"; id: number; data?: unknown }
  | { type: "error"; id: number; message: string }
  | {
      type: "status"
      key: string
      state: ModelLoadState
      error?: string
      loadMs?: number
    }
  | {
      type: "progress"
      key: string
      file?: string
      loaded: number
      total: number
      progress: number
    }

export function specFor(model: ModelConfig): WorkerModelSpec {
  const local = model.source.kind === "local"
  const ref = local
    ? `local/${model.id}`
    : (model.source as { repo: string }).repo
  const revision =
    model.source.kind === "hub" ? model.source.revision : undefined
  return {
    key: [model.id, ref, revision ?? "main", model.dtype, model.device].join(
      "|"
    ),
    modelId: model.id,
    task: model.task,
    ref,
    local,
    revision,
    dtype: model.dtype,
    device: model.device,
    topK: model.topK,
  }
}

/**
 * Identifies one loaded model instance (and its load status): the same model
 * with another dtype/device/runtime is a different key.
 */
export function modelKey(model: ModelConfig): string {
  switch (runtimeOf(model)) {
    case "api":
      return `api|${model.id}`
    case "python": {
      const src = model.source as { repo?: string; revision?: string }
      return [
        "py",
        model.id,
        src.repo,
        src.revision ?? "main",
        model.dtype,
        model.device,
        model.trustRemoteCode ? "code" : "",
      ].join("|")
    }
    default:
      return specFor(model).key
  }
}

/** Flatten transformers.js classifier output into a sorted label list. */
export function normalizeOutput(raw: unknown): LabelScore[] {
  const flat: unknown[] = Array.isArray(raw) ? raw.flat(2) : [raw]
  return flat
    .filter(
      (x): x is LabelScore =>
        typeof x === "object" &&
        x !== null &&
        typeof (x as LabelScore).label === "string" &&
        typeof (x as LabelScore).score === "number"
    )
    .map(({ label, score }) => ({ label, score }))
    .sort((a, b) => b.score - a.score)
}

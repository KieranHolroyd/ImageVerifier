/** Classifier tasks the app knows how to run and render. */
export type ModelTask = "image-classification" | "text-classification"

/** ONNX weight variants transformers.js can select via `dtype`. */
export type ModelDtype =
  "fp32" | "fp16" | "q8" | "int8" | "uint8" | "q4" | "bnb4" | "q4f16"

export type ModelDevice = "wasm" | "webgpu"

export type ModelSource =
  /** A Hugging Face Hub repo laid out for transformers.js (config.json + onnx/). */
  | { kind: "hub"; repo: string; revision?: string }
  /** A model folder imported from disk; files live in IndexedDB. */
  | { kind: "local"; folderName: string }

export interface ModelConfig {
  id: string
  name: string
  task: ModelTask
  source: ModelSource
  dtype: ModelDtype
  device: ModelDevice
  /** Number of labels to return, highest score first. */
  topK: number
  /** dtypes detected in the repo/folder (for the dtype picker). */
  availableDtypes: ModelDtype[]
  description?: string
  createdAt: number
}

export interface Chat {
  id: string
  title: string
  modelIds: string[]
  createdAt: number
  updatedAt: number
}

export type MessageInput =
  { kind: "image"; blob: Blob; name: string } | { kind: "text"; text: string }

export interface LabelScore {
  label: string
  score: number
}

export type RunStatus = "pending" | "running" | "done" | "error" | "skipped"

export interface RunResult {
  modelId: string
  modelName: string
  status: RunStatus
  labels?: LabelScore[]
  /** Pure inference time, excluding model load. */
  inferenceMs?: number
  /** Model load time if this run triggered the load. */
  loadMs?: number
  device?: ModelDevice
  dtype?: ModelDtype
  error?: string
}

export interface Message {
  id: string
  chatId: string
  createdAt: number
  input: MessageInput
  results: RunResult[]
}

export interface ModelFile {
  /** `${modelId}/${relativePath}` */
  key: string
  modelId: string
  path: string
  blob: Blob
}

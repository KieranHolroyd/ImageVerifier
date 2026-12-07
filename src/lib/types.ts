/** The transformers.js pipeline every verification model runs through. */
export type ModelTask = "image-classification"

/** What a model verifies. Drives grouping and iconography only. */
export type ModelCategory = "safety" | "authenticity" | "custom"

/** ONNX weight variants transformers.js can select via `dtype`. */
export type ModelDtype =
  "fp32" | "fp16" | "q8" | "int8" | "uint8" | "q4" | "bnb4" | "q4f16"

/**
 * Where a model runs:
 * - onnx: ONNX Runtime Web in the browser worker (WASM or WebGPU)
 * - python: PyTorch in the desktop app's local Python runtime
 * - api: an external HTTP API
 */
export type ModelRuntime = "onnx" | "python" | "api"

/** onnx: wasm/webgpu. python: cpu/gpu. Unused for api. */
export type ModelDevice = "wasm" | "webgpu" | "cpu" | "gpu"

export type ApiProviderId =
  "huggingface" | "openai" | "sightengine" | "azure" | "hive" | "custom"

export interface ApiConfig {
  provider: ApiProviderId
  /** Endpoint URL (custom, Azure resource, HF Inference Endpoint). */
  endpoint?: string
  /** Provider model / model list, e.g. HF repo or Sightengine models. */
  model?: string
  /** Second credential where a provider needs two (Sightengine api_user). */
  user?: string
  /**
   * API key. In the desktop app this is ciphertext from the OS keychain
   * (safeStorage) and only the main process can read it.
   */
  secret?: string
  secretEncrypted?: boolean
  /** custom: how the image is sent. */
  requestFormat?: "binary" | "multipart" | "json-base64" | "json-data-url"
  /** custom: multipart field / JSON property holding the image. */
  imageField?: string
  /** custom: header name for the key ("Authorization" sends "Bearer <key>"). */
  authHeader?: string
  /** custom: dot path to the scores in the JSON response; empty = auto. */
  resultPath?: string
}

export type ModelSource =
  /** A Hugging Face Hub repo laid out for transformers.js (config.json + onnx/). */
  | { kind: "hub"; repo: string; revision?: string }
  /** A model folder imported from disk; files live in IndexedDB. */
  | { kind: "local"; folderName: string }
  /** An external API. */
  | { kind: "api"; api: ApiConfig }

export interface ModelConfig {
  id: string
  name: string
  task: ModelTask
  source: ModelSource
  /** Unset: onnx. */
  runtime?: ModelRuntime
  /**
   * Labels known without config.json: API detectors learn them from their
   * first responses.
   */
  knownLabels?: string[]
  /** python: allow the repo's own Python code (auto_map) to run. */
  trustRemoteCode?: boolean
  dtype: ModelDtype
  device: ModelDevice
  /** Number of labels to return, highest score first. */
  topK: number
  /** Unset: guessed from the model's labels. */
  category?: ModelCategory
  /**
   * Labels that fail verification when they score at or above the policy
   * thresholds. Unset: guessed from the model's labels (see lib/verdict).
   */
  failLabels?: string[]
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

export interface MessageInput {
  kind: "image"
  blob: Blob
  name: string
}

export interface LabelScore {
  label: string
  score: number
}

export type RunStatus = "pending" | "running" | "done" | "error"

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

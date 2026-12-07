/// <reference lib="webworker" />
import {
  env,
  pipeline,
  RawImage,
  type ProgressInfo,
} from "@huggingface/transformers"

import {
  LOCAL_MODEL_PREFIX,
  normalizeOutput,
  type ClassifyOutput,
  type WorkerEvent,
  type WorkerModelSpec,
  type WorkerRequest,
} from "@/inference/protocol"
import { assertDecoded } from "@/lib/decode"
import { db } from "@/lib/db"

declare const self: DedicatedWorkerGlobalScope

type Classifier = ((input: unknown, options?: unknown) => Promise<unknown>) & {
  dispose?: () => Promise<void>
}

const post = (event: WorkerEvent) => self.postMessage(event)

const pipelines = new Map<string, Promise<Classifier>>()

// transformers.js reads env flags globally, so every load/run goes through one
// queue. WASM inference is single-stream anyway.
let queue: Promise<unknown> = Promise.resolve()
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task)
  queue = next.catch(() => undefined)
  return next
}

// Serve imported model folders straight out of IndexedDB.
const networkFetch = env.fetch
env.localModelPath = LOCAL_MODEL_PREFIX
env.fetch = async (input: string | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input.href
  const at = url.indexOf(LOCAL_MODEL_PREFIX)
  if (at === -1) return networkFetch(input, init)
  // `${prefix}local/<modelId>/<path>`
  const rest = decodeURIComponent(url.slice(at + LOCAL_MODEL_PREFIX.length))
  const [, modelId, ...pathParts] = rest.split("/")
  const file = await db.modelFiles.get(`${modelId}/${pathParts.join("/")}`)
  if (!file) return new Response(null, { status: 404, statusText: "Not Found" })
  return new Response(file.blob, {
    status: 200,
    headers: { "content-length": String(file.blob.size) },
  })
}

function configureFor(spec: WorkerModelSpec) {
  env.allowLocalModels = spec.local
  env.allowRemoteModels = !spec.local
  // Local files already live in IndexedDB; don't duplicate them in Cache Storage.
  env.useBrowserCache = !spec.local
}

type GpuNavigator = WorkerNavigator & {
  gpu?: { requestAdapter(opts?: object): Promise<object | null> }
}

/**
 * `navigator.gpu` exists in every Chromium build, but on Linux the adapter
 * request resolves to null unless WebGPU and Vulkan are enabled. Check up
 * front so the user gets an actionable error instead of an ORT stack trace.
 */
async function ensureWebGpu() {
  const gpu = (navigator as GpuNavigator).gpu
  const adapter = await gpu
    ?.requestAdapter({ powerPreference: "high-performance" })
    .catch(() => null)
  if (adapter) return
  const linux = /linux/i.test(navigator.userAgent)
  throw new Error(
    !gpu
      ? "WebGPU is not supported in this browser. Switch the model to WASM."
      : linux
        ? "No WebGPU adapter. On Linux, enable chrome://flags/#enable-unsafe-webgpu and #enable-vulkan, or use the desktop app."
        : "No WebGPU adapter (GPU blocklisted or unavailable). Switch the model to WASM."
  )
}

function loadPipeline(spec: WorkerModelSpec): Promise<Classifier> {
  const existing = pipelines.get(spec.key)
  if (existing) return existing

  post({ type: "status", key: spec.key, state: "loading" })
  const started = performance.now()
  configureFor(spec)

  const promise = (async () => {
    if (spec.device === "webgpu") await ensureWebGpu()
    const classifier = (await pipeline(spec.task, spec.ref, {
      dtype: spec.dtype,
      device: spec.device,
      revision: spec.revision,
      progress_callback: (info: ProgressInfo) => {
        if (info.status === "progress_total") {
          post({
            type: "progress",
            key: spec.key,
            loaded: info.loaded,
            total: info.total,
            progress: info.progress,
          })
        } else if (info.status === "progress") {
          post({
            type: "progress",
            key: spec.key,
            file: info.file,
            loaded: info.loaded,
            total: info.total,
            progress: info.progress,
          })
        }
      },
    })) as unknown as Classifier
    post({
      type: "status",
      key: spec.key,
      state: "ready",
      loadMs: performance.now() - started,
    })
    return classifier
  })()

  pipelines.set(spec.key, promise)
  promise.catch((err: unknown) => {
    pipelines.delete(spec.key)
    post({
      type: "status",
      key: spec.key,
      state: "error",
      error: errorMessage(err),
    })
  })
  return promise
}

async function classify(
  spec: WorkerModelSpec,
  input: Extract<WorkerRequest, { type: "classify" }>["input"]
): Promise<ClassifyOutput> {
  const wasLoaded = pipelines.has(spec.key)
  const loadStart = performance.now()
  const classifier = await loadPipeline(spec)
  const loadMs = wasLoaded ? null : performance.now() - loadStart

  const value = await RawImage.fromBlob(input.blob)
  assertDecoded(value.data)
  const started = performance.now()
  const raw = await classifier(value, { top_k: spec.topK })
  const inferenceMs = performance.now() - started
  return { labels: normalizeOutput(raw), inferenceMs, loadMs }
}

async function unload(key?: string) {
  const keys = key ? [key] : [...pipelines.keys()]
  for (const k of keys) {
    const p = pipelines.get(k)
    pipelines.delete(k)
    try {
      await (await p)?.dispose?.()
    } catch {
      /* failed loads have nothing to dispose */
    }
    post({ type: "status", key: k, state: "idle" })
  }
}

function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data
  try {
    switch (req.type) {
      case "init": {
        // The Cache API only accepts http(s) requests, so under Electron's
        // app:// scheme every attempt to cache the ORT binaries just warns.
        // They are bundled with the app anyway.
        if (!self.location.protocol.startsWith("http")) env.useWasmCache = false
        const wasm = env.backends.onnx.wasm
        if (wasm) {
          wasm.wasmPaths = {
            mjs: new URL("ort-wasm-simd-threaded.asyncify.mjs", req.ortBaseUrl)
              .href,
            wasm: new URL(
              "ort-wasm-simd-threaded.asyncify.wasm",
              req.ortBaseUrl
            ).href,
          }
        }
        post({ type: "ok", id: req.id, data: { crossOriginIsolated } })
        break
      }
      case "load":
        await enqueue(() => loadPipeline(req.spec))
        post({ type: "ok", id: req.id })
        break
      case "classify": {
        const data = await enqueue(() => classify(req.spec, req.input))
        post({ type: "ok", id: req.id, data })
        break
      }
      case "unload":
        await enqueue(() => unload(req.key))
        post({ type: "ok", id: req.id })
        break
    }
  } catch (err) {
    post({ type: "error", id: req.id, message: errorMessage(err) })
  }
}

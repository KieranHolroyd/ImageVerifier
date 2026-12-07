import { useSyncExternalStore } from "react"

import { apiImage, classifyWithApi } from "@/inference/api-client"
import {
  modelKey,
  runtimeOf,
  specFor,
  type ClassifyOutput,
  type ModelLoadState,
  type WorkerEvent,
  type WorkerInput,
  type WorkerModelSpec,
  type WorkerRequest,
} from "@/inference/protocol"
import type { PythonEvent, PythonResponse } from "@/lib/desktop-api"
import type { LabelScore, ModelConfig } from "@/lib/types"

export interface ModelRuntimeStatus {
  state: ModelLoadState
  /** 0–100 download progress while loading. */
  progress: number
  loaded: number
  total: number
  file?: string
  error?: string
  loadMs?: number
}

const IDLE: ModelRuntimeStatus = {
  state: "idle",
  progress: 0,
  loaded: 0,
  total: 0,
}

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void }

const MISSING_PREFIX = "Needs Python packages: "

/** Packages a failed Python load reported missing (from its error text). */
export function missingPackagesFrom(error: string | undefined): string[] {
  const line = error?.split("\n").find((l) => l.startsWith(MISSING_PREFIX))
  return line
    ? line
        .slice(MISSING_PREFIX.length)
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean)
    : []
}

function pythonError(r: PythonResponse): string {
  const message = r.error ?? "Python runtime error"
  return r.missing?.length
    ? `${message}\n${MISSING_PREFIX}${r.missing.join(", ")}`
    : message
}

/**
 * Runs detectors wherever they live: ONNX models in the inference worker,
 * PyTorch models in the desktop app's Python runtime, and external APIs.
 * Tracks per-model load status for all of them.
 */
class InferenceClient {
  private worker: Worker | null = null
  private nextId = 1
  private pending = new Map<number, Pending>()
  private statuses = new Map<string, ModelRuntimeStatus>()
  private listeners = new Set<() => void>()
  private ready: Promise<{ crossOriginIsolated: boolean }> | null = null
  private pyLoaded = new Set<string>()
  private pyLoading = new Map<string, Promise<number>>()
  private pyListening = false

  private ensureWorker() {
    if (this.worker) return this.ready!
    this.worker = new Worker(
      new URL("./classifier.worker.ts", import.meta.url),
      { type: "module", name: "classifier" }
    )
    this.worker.onmessage = (e: MessageEvent<WorkerEvent>) =>
      this.onEvent(e.data)
    this.worker.onerror = (e) => {
      const err = new Error(e.message || "Inference worker crashed")
      for (const p of this.pending.values()) p.reject(err)
      this.pending.clear()
    }
    const ortBaseUrl = new URL("ort/", document.baseURI).href
    this.ready = this.send<{ crossOriginIsolated: boolean }>({
      type: "init",
      id: 0,
      ortBaseUrl,
    })
    return this.ready
  }

  private send<T>(req: WorkerRequest): Promise<T> {
    const id = this.nextId++
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject })
      this.worker!.postMessage({ ...req, id })
    })
  }

  private onEvent(event: WorkerEvent) {
    switch (event.type) {
      case "ok":
      case "error": {
        const p = this.pending.get(event.id)
        if (!p) return
        this.pending.delete(event.id)
        if (event.type === "ok") p.resolve(event.data)
        else p.reject(new Error(event.message))
        return
      }
      case "status":
        this.setStatus(event.key, {
          ...(event.state === "loading" ? IDLE : this.getStatus(event.key)),
          state: event.state,
          error: event.error,
          loadMs: event.loadMs,
          ...(event.state === "ready" ? { progress: 100 } : {}),
        })
        return
      case "progress": {
        const prev = this.getStatus(event.key)
        // Per-file events are noisy; prefer aggregate totals when present.
        if (event.file && prev.total > 0 && !prev.file) return
        this.setStatus(event.key, {
          ...prev,
          state: "loading",
          progress: event.progress,
          loaded: event.loaded,
          total: event.total,
          file: event.file,
        })
      }
    }
  }

  private setStatus(key: string, status: ModelRuntimeStatus) {
    this.statuses.set(key, status)
    for (const l of this.listeners) l()
  }

  getStatus = (key: string): ModelRuntimeStatus =>
    this.statuses.get(key) ?? IDLE

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async info() {
    return this.ensureWorker()
  }

  // ── Python runtime ──────────────────────────────────────────────────────

  private python() {
    const desktop = window.desktop
    if (!desktop)
      throw new Error(
        "PyTorch models run in the desktop app's Python runtime. Use the desktop app, or pick a model with ONNX weights."
      )
    if (!this.pyListening) {
      this.pyListening = true
      desktop.python.onEvent((e) => this.onPythonEvent(e))
    }
    return desktop.python
  }

  private onPythonEvent(event: PythonEvent) {
    if (event.event === "progress") {
      const prev = this.getStatus(event.key)
      if (prev.state !== "loading") return
      this.setStatus(event.key, {
        ...prev,
        progress: event.total ? (event.loaded / event.total) * 100 : 0,
        loaded: event.loaded,
        total: event.total,
      })
    } else if (event.event === "status" && event.status.state !== "running") {
      // The sidecar stopped: everything it had loaded is gone.
      for (const key of this.pyLoaded) this.setStatus(key, IDLE)
      this.pyLoaded.clear()
    }
  }

  /** Load a Python model; resolves to the load time (0 if already loaded). */
  private pyLoad(model: ModelConfig): Promise<number> {
    const key = modelKey(model)
    if (this.pyLoaded.has(key)) return Promise.resolve(0)
    const inflight = this.pyLoading.get(key)
    if (inflight) return inflight
    const python = this.python()
    if (model.source.kind !== "hub")
      return Promise.reject(
        new Error("Only Hugging Face repos run in the Python runtime")
      )
    const { repo, revision } = model.source
    const load = (async () => {
      this.setStatus(key, { ...IDLE, state: "loading" })
      const started = performance.now()
      const r = await python.request({
        type: "load",
        key,
        repo,
        revision,
        device: model.device === "cpu" ? "cpu" : "gpu",
        dtype: model.dtype === "fp32" ? "fp32" : "fp16",
        trustRemoteCode: !!model.trustRemoteCode,
      })
      if (!r.ok) {
        const error = pythonError(r)
        this.setStatus(key, { ...IDLE, state: "error", error })
        throw new Error(error)
      }
      const loadMs = performance.now() - started
      this.pyLoaded.add(key)
      this.setStatus(key, { ...IDLE, state: "ready", progress: 100, loadMs })
      return loadMs
    })()
    this.pyLoading.set(key, load)
    void load.catch(() => {}).finally(() => this.pyLoading.delete(key))
    return load
  }

  private async pyClassify(
    model: ModelConfig,
    input: WorkerInput
  ): Promise<ClassifyOutput> {
    const loadMs = await this.pyLoad(model)
    const key = modelKey(model)
    const { base64 } = await apiImage(input.blob, "image")
    const request = () =>
      this.python().request<{ labels: LabelScore[]; inferenceMs: number }>({
        type: "classify",
        key,
        image: base64,
        topK: model.topK,
      })
    let r = await request()
    if (!r.ok && /not loaded/i.test(r.error ?? "")) {
      // The runtime restarted since we loaded it.
      this.pyLoaded.delete(key)
      await this.pyLoad(model)
      r = await request()
    }
    if (!r.ok || !r.data) throw new Error(pythonError(r))
    return {
      labels: r.data.labels,
      inferenceMs: r.data.inferenceMs,
      loadMs: loadMs || null,
    }
  }

  // ── public API, by model ────────────────────────────────────────────────

  async load(model: ModelConfig) {
    switch (runtimeOf(model)) {
      case "python":
        await this.pyLoad(model)
        return
      case "api":
        return
      default:
        await this.ensureWorker()
        await this.send({ type: "load", id: 0, spec: specFor(model) })
    }
  }

  async classify(
    model: ModelConfig,
    input: WorkerInput & { name?: string }
  ): Promise<ClassifyOutput> {
    switch (runtimeOf(model)) {
      case "python":
        return this.pyClassify(model, input)
      case "api":
        return classifyWithApi(model, input.blob, input.name ?? "image")
      default: {
        await this.ensureWorker()
        const spec: WorkerModelSpec = specFor(model)
        return this.send<ClassifyOutput>({
          type: "classify",
          id: 0,
          spec,
          input: { kind: "image", blob: input.blob },
        })
      }
    }
  }

  /** Free one model, or every model in every runtime. */
  async unload(model?: ModelConfig) {
    if (!model) {
      if (this.worker) await this.send({ type: "unload", id: 0 })
      if (window.desktop && this.pyLoaded.size) {
        await window.desktop.python.request({ type: "unload" })
        for (const key of this.pyLoaded) this.setStatus(key, IDLE)
        this.pyLoaded.clear()
      }
      return
    }
    const key = modelKey(model)
    switch (runtimeOf(model)) {
      case "python":
        if (this.pyLoaded.delete(key)) {
          await this.python().request({ type: "unload", key })
          this.setStatus(key, IDLE)
        }
        return
      case "api":
        return
      default:
        if (this.worker) await this.send({ type: "unload", id: 0, key })
    }
  }
}

export const inference = new InferenceClient()

export function useModelStatus(
  model: ModelConfig | undefined
): ModelRuntimeStatus {
  const key = model ? modelKey(model) : undefined
  return useSyncExternalStore(inference.subscribe, () =>
    key ? inference.getStatus(key) : IDLE
  )
}

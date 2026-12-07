import { useSyncExternalStore } from "react"

import type {
  ClassifyOutput,
  ModelLoadState,
  WorkerEvent,
  WorkerInput,
  WorkerModelSpec,
  WorkerRequest,
} from "@/inference/protocol"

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

/** Distributes a request over the worker and tracks per-model load status. */
class InferenceClient {
  private worker: Worker | null = null
  private nextId = 1
  private pending = new Map<number, Pending>()
  private statuses = new Map<string, ModelRuntimeStatus>()
  private listeners = new Set<() => void>()
  private ready: Promise<{ crossOriginIsolated: boolean }> | null = null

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

  async load(spec: WorkerModelSpec) {
    await this.ensureWorker()
    await this.send({ type: "load", id: 0, spec })
  }

  async classify(
    spec: WorkerModelSpec,
    input: WorkerInput
  ): Promise<ClassifyOutput> {
    await this.ensureWorker()
    return this.send<ClassifyOutput>({ type: "classify", id: 0, spec, input })
  }

  async unload(key?: string) {
    if (!this.worker) return
    await this.send({ type: "unload", id: 0, key })
  }
}

export const inference = new InferenceClient()

export function useModelStatus(key: string | undefined): ModelRuntimeStatus {
  return useSyncExternalStore(inference.subscribe, () =>
    key ? inference.getStatus(key) : IDLE
  )
}

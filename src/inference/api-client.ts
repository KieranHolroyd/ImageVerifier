import type { ClassifyOutput } from "@/inference/protocol"
import {
  API_PROVIDERS,
  apiErrorMessage,
  guessApiFailLabels,
  SECRET,
  type ApiImage,
} from "@/lib/api-providers"
import { db } from "@/lib/db"
import type { ApiRequest, ApiResponse } from "@/lib/desktop-api"
import type { ApiConfig, ModelConfig } from "@/lib/types"

function toBase64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes)
  let binary = ""
  for (let i = 0; i < view.length; i += 0x8000)
    binary += String.fromCharCode(...view.subarray(i, i + 0x8000))
  return btoa(binary)
}

export async function apiImage(blob: Blob, name: string): Promise<ApiImage> {
  const bytes = await blob.arrayBuffer()
  return {
    bytes,
    type: blob.type || "image/png",
    name: name.split("/").pop() || "image",
    base64: toBase64(bytes),
  }
}

const fillSecret = (s: string, secret: string) => s.replaceAll(SECRET, secret)

/** The browser build: plain fetch, so the API must allow CORS. */
async function browserFetch(
  req: ApiRequest,
  secret: string
): Promise<ApiResponse> {
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers))
    headers.set(k, fillSecret(v, secret))
  let body: BodyInit | undefined
  const b = req.body
  if (b?.kind === "binary") {
    body = new Blob([b.data], { type: b.type })
    if (!headers.has("content-type")) headers.set("content-type", b.type)
  } else if (b?.kind === "text") {
    body = fillSecret(b.text, secret)
  } else if (b?.kind === "form") {
    const form = new FormData()
    for (const f of b.fields) {
      if (f.file)
        form.append(
          f.name,
          new Blob([f.file.data], { type: f.file.type }),
          f.file.filename
        )
      else form.append(f.name, fillSecret(f.value ?? "", secret))
    }
    body = form
  }
  let res: Response
  try {
    res = await fetch(fillSecret(req.url, secret), {
      method: req.method,
      headers,
      body,
      signal: AbortSignal.timeout(req.timeoutMs ?? 60_000),
    })
  } catch (err) {
    throw new Error(
      `${err instanceof Error ? err.message : String(err)}. In the browser the API must allow cross-origin requests; the desktop app has no such limit.`,
      { cause: err }
    )
  }
  return {
    status: res.status,
    statusText: res.statusText,
    contentType: res.headers.get("content-type") ?? "",
    text: await res.text(),
  }
}

/** Send a provider request: through the main process in the desktop app. */
async function send(req: ApiRequest, api: ApiConfig): Promise<ApiResponse> {
  const desktop = window.desktop
  if (desktop && api.secretEncrypted) {
    return desktop.api.fetch({ ...req, secret: api.secret })
  }
  const plain = api.secretEncrypted ? "" : (api.secret ?? "")
  if (desktop) {
    // Plaintext key (no OS keychain): fill it in here, send from main.
    const fill = (s: string) => fillSecret(s, plain)
    return desktop.api.fetch({
      ...req,
      url: fill(req.url),
      headers: Object.fromEntries(
        Object.entries(req.headers).map(([k, v]) => [k, fill(v)])
      ),
      body:
        req.body?.kind === "text"
          ? { kind: "text", text: fill(req.body.text) }
          : req.body?.kind === "form"
            ? {
                kind: "form",
                fields: req.body.fields.map((f) =>
                  f.value === undefined ? f : { ...f, value: fill(f.value) }
                ),
              }
            : req.body,
    })
  }
  return browserFetch(req, plain)
}

/** Call an API once and return its scores (used by Test and by detectors). */
export async function callApi(api: ApiConfig, image: ApiImage) {
  const provider = API_PROVIDERS[api.provider]
  const started = performance.now()
  const res = await send(provider.build(api, image), api)
  const inferenceMs = performance.now() - started
  if (res.status >= 400) {
    throw new Error(
      `${provider.name} returned ${res.status} ${res.statusText}: ${apiErrorMessage(res.text)}`
    )
  }
  let json: unknown
  try {
    json = JSON.parse(res.text)
  } catch {
    throw new Error(
      `${provider.name} didn't return JSON: ${res.text.slice(0, 120)}`
    )
  }
  const labels = provider.parse(json, api)
  if (labels.length === 0)
    throw new Error(`No scores found in the ${provider.name} response`)
  return { labels, inferenceMs }
}

/**
 * Remember labels an API has returned, so the fail-label picker can offer
 * them, and pick failing labels the first time if none are set.
 */
async function learnLabels(model: ModelConfig, labels: string[]) {
  const known = new Set(model.knownLabels ?? [])
  const fresh = labels.filter((l) => !known.has(l))
  if (fresh.length === 0) return
  const all = [...known, ...fresh]
  await db.models.update(model.id, {
    knownLabels: all,
    ...(model.failLabels ? {} : { failLabels: guessApiFailLabels(all) }),
  })
}

export async function classifyWithApi(
  model: ModelConfig,
  blob: Blob,
  name: string
): Promise<ClassifyOutput> {
  if (model.source.kind !== "api") throw new Error("Not an API detector")
  const { labels, inferenceMs } = await callApi(
    model.source.api,
    await apiImage(blob, name)
  )
  // Read the stored model: the in-memory one may predate earlier learning.
  const stored = await db.models.get(model.id)
  if (stored)
    await learnLabels(
      stored,
      labels.map((l) => l.label)
    )
  return { labels, inferenceMs, loadMs: null }
}
